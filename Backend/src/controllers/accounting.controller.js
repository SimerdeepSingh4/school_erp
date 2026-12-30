import { randomUUID } from "node:crypto";
import { AppError } from "../middleware/requestContext.js";
import {
  BankStatementLine,
  JournalVoucher,      
  LedgerAccount,
} from "../models/index.js";
import { DEFAULT_CHART_OF_ACCOUNTS } from "../models/Accounting.js";

const ACCOUNT_TYPES = ["asset", "liability", "equity", "income", "expense"];
const VOUCHER_TYPES = ["journal", "receipt", "payment", "contra"];
const GST_TYPES = ["none", "input_gst", "output_gst"];

function cleanStr(v, max = 240) {
  return v === undefined || v === null ? "" : String(v).trim().slice(0, max);
}

function round2(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

async function ensureDefaultAccounts(schoolId) {
  const count = await LedgerAccount.countDocuments({ schoolId });
  if (count > 0) return;
  const docs = DEFAULT_CHART_OF_ACCOUNTS.map((a) => ({
    id: randomUUID(),
    schoolId,
    code: a.code,
    name: a.name,
    type: a.type,
    openingBalance: 0,
    isBankAccount: a.isBankAccount,
    isSystem: a.isSystem,
    isActive: true,
  }));
  await LedgerAccount.insertMany(docs, { ordered: false }).catch(() => {});
}

export async function listAccounts(req, res) {
  const schoolId = req.actor.schoolId;
  await ensureDefaultAccounts(schoolId);
  const [accounts, vouchers] = await Promise.all([
    LedgerAccount.find({ schoolId }).sort({ code: 1 }).lean(),
    JournalVoucher.find({ schoolId, status: "posted" }).select({ lines: 1 }).lean(),
  ]);

  const movement = new Map();
  for (const v of vouchers) {
    for (const l of v.lines || []) {
      const cur = movement.get(l.accountId) || { debit: 0, credit: 0 };
      cur.debit += Number(l.debit) || 0;
      cur.credit += Number(l.credit) || 0;
      movement.set(l.accountId, cur);
    }
  }

  const enriched = accounts.map((a) => {
    const m = movement.get(a.id) || { debit: 0, credit: 0 };
    const debitNormal = a.type === "asset" || a.type === "expense";
    const netMovement = debitNormal ? m.debit - m.credit : m.credit - m.debit;
    return {
      ...a,
      totalDebit: round2(m.debit),
      totalCredit: round2(m.credit),
      currentBalance: round2((Number(a.openingBalance) || 0) + netMovement),
    };
  });

  res.json({ accounts: enriched });
}

export async function createAccount(req, res) {
  const schoolId = req.actor.schoolId;
  const b = req.body ?? {};
  const code = cleanStr(b.code, 20).toUpperCase();
  const name = cleanStr(b.name, 120);
  const type = b.type;

  if (!code || !name) throw new AppError(400, "VALIDATION_ERROR", "Account code and name are required.");
  if (!ACCOUNT_TYPES.includes(type)) throw new AppError(400, "VALIDATION_ERROR", "Choose a valid account type.");

  const account = await LedgerAccount.create({
    id: randomUUID(),
    schoolId,
    code,
    name,
    type,
    openingBalance: round2(b.openingBalance),
    isBankAccount: Boolean(b.isBankAccount),
    bankName: cleanStr(b.bankName, 100),
    accountNumberLast4: cleanStr(b.accountNumberLast4, 4),
    isSystem: false,
    isActive: true,
  });

  res.status(201).json({ account });
}

export async function listVouchers(req, res) {
  const schoolId = req.actor.schoolId;
  const vouchers = await JournalVoucher.find({ schoolId })
    .sort({ voucherDate: -1, createdAt: -1 })
    .limit(200)
    .lean();
  res.json({ vouchers });
}

export async function createVoucher(req, res) {
  const schoolId = req.actor.schoolId;
  await ensureDefaultAccounts(schoolId);
  const b = req.body ?? {};
  const voucherType = VOUCHER_TYPES.includes(b.voucherType) ? b.voucherType : "journal";
  const voucherDate = cleanStr(b.voucherDate, 20) || new Date().toISOString().slice(0, 10);
  const rawLines = Array.isArray(b.lines) ? b.lines : [];

  if (rawLines.length < 2) {
    throw new AppError(400, "VALIDATION_ERROR", "A double-entry voucher requires at least 2 lines.");
  }

  const accounts = await LedgerAccount.find({ schoolId }).lean();
  const accountMap = new Map(accounts.map((a) => [a.id, a]));

  const lines = rawLines
    .map((l) => {
      const account = accountMap.get(String(l.accountId || ""));
      if (!account) {
        throw new AppError(400, "ACCOUNT_NOT_FOUND", "One or more selected ledger accounts were not found.");
      }
      const debit = Math.max(0, round2(l.debit));
      const credit = Math.max(0, round2(l.credit));
      if (debit > 0 && credit > 0) {
        throw new AppError(400, "VALIDATION_ERROR", `Line for "${account.name}" cannot have both debit and credit.`);
      }
      return {
        accountId: account.id,
        accountCode: account.code,
        accountName: account.name,
        accountType: account.type,
        debit,
        credit,
        lineNote: cleanStr(l.lineNote, 160),
      };
    })
    .filter((l) => l.debit > 0 || l.credit > 0);

  if (lines.length < 2) {
    throw new AppError(400, "VALIDATION_ERROR", "Enter positive debit and credit amounts on at least 2 lines.");
  }

  const totalDebit = round2(lines.reduce((s, l) => s + l.debit, 0));
  const totalCredit = round2(lines.reduce((s, l) => s + l.credit, 0));
  if (totalDebit <= 0 || Math.abs(totalDebit - totalCredit) > 0.01) {
    throw new AppError(
      400,
      "UNBALANCED_VOUCHER",
      `Voucher is unbalanced: Debit ₹${totalDebit.toFixed(2)} must equal Credit ₹${totalCredit.toFixed(2)}.`,
    );
  }

  const prefix = { journal: "JV", receipt: "RV", payment: "PV", contra: "CV" }[voucherType] || "JV";
  const year = voucherDate.slice(0, 4) || String(new Date().getFullYear());
  const seq = (await JournalVoucher.countDocuments({ schoolId })) + 1;
  const voucherNumber = `${prefix}-${year}-${String(seq).padStart(4, "0")}`;

  const gstType = GST_TYPES.includes(b.gstType) ? b.gstType : "none";
  const gstRate = gstType === "none" ? 0 : Math.min(100, Math.max(0, round2(b.gstRate)));
  const taxableAmount = gstType === "none" ? 0 : Math.max(0, round2(b.taxableAmount));
  const gstAmount = gstType === "none" ? 0 : Math.max(0, round2(b.gstAmount || (taxableAmount * gstRate) / 100));

  const voucher = await JournalVoucher.create({
    id: randomUUID(),
    schoolId,
    voucherNumber,
    voucherType,
    voucherDate,
    reference: cleanStr(b.reference, 100),
    narration: cleanStr(b.narration, 400),
    partyName: cleanStr(b.partyName, 120),
    partyGstin: cleanStr(b.partyGstin, 20).toUpperCase(),
    gstType,
    gstRate,
    taxableAmount,
    gstAmount,
    totalDebit,
    totalCredit,
    status: "posted",
    lines,
    createdBy: req.actor.appUserId,
  });

  res.status(201).json({ voucher });
}

export async function reverseVoucher(req, res) {
  const schoolId = req.actor.schoolId;
  const original = await JournalVoucher.findOne({ schoolId, id: req.params.id }).lean();
  if (!original) throw new AppError(404, "VOUCHER_NOT_FOUND", "Voucher not found.");
  if (original.status === "reversed") {
    throw new AppError(409, "ALREADY_REVERSED", "This voucher has already been reversed.");
  }

  const seq = (await JournalVoucher.countDocuments({ schoolId })) + 1;
  const today = new Date().toISOString().slice(0, 10);
  const reversalId = randomUUID();
  const reversalNumber = `REV-${today.slice(0, 4)}-${String(seq).padStart(4, "0")}`;

  const reversalLines = (original.lines || []).map((l) => ({
    ...l,
    debit: l.credit,
    credit: l.debit,
    lineNote: `Reversal of ${original.voucherNumber}`,
  }));

  const reversal = await JournalVoucher.create({
    id: reversalId,
    schoolId,
    voucherNumber: reversalNumber,
    voucherType: "journal",
    voucherDate: today,
    reference: original.voucherNumber,
    narration: cleanStr(req.body?.reason, 300) || `Reversal of ${original.voucherNumber}`,
    partyName: original.partyName,
    partyGstin: original.partyGstin,
    gstType: "none",
    totalDebit: original.totalCredit,
    totalCredit: original.totalDebit,
    status: "posted",
    reversalOfId: original.id,
    lines: reversalLines,
    createdBy: req.actor.appUserId,
  });

  await JournalVoucher.updateOne(
    { schoolId, id: original.id },
    { $set: { status: "reversed", reversedById: reversalId } },
  );

  res.status(201).json({ reversal });
}

export async function getTrialBalance(req, res) {
  const schoolId = req.actor.schoolId;
  await ensureDefaultAccounts(schoolId);
  const [accounts, vouchers] = await Promise.all([
    LedgerAccount.find({ schoolId }).sort({ code: 1 }).lean(),
    JournalVoucher.find({ schoolId }).select({ lines: 1 }).lean(),
  ]);

  const totals = new Map();
  for (const v of vouchers) {
    for (const l of v.lines || []) {
      const cur = totals.get(l.accountId) || { debit: 0, credit: 0 };
      cur.debit += Number(l.debit) || 0;
      cur.credit += Number(l.credit) || 0;
      totals.set(l.accountId, cur);
    }
  }

  let grandDebit = 0;
  let grandCredit = 0;
  const rows = accounts.map((a) => {
    const t = totals.get(a.id) || { debit: 0, credit: 0 };
    const debitNormal = a.type === "asset" || a.type === "expense";
    const open = Number(a.openingBalance) || 0;
    const net = (debitNormal ? open : -open) + (t.debit - t.credit);
    const debitBal = net > 0 ? round2(net) : 0;
    const creditBal = net < 0 ? round2(Math.abs(net)) : 0;
    grandDebit += debitBal;
    grandCredit += creditBal;
    return {
      accountId: a.id,
      code: a.code,
      name: a.name,
      type: a.type,
      openingBalance: round2(open),
      periodDebit: round2(t.debit),
      periodCredit: round2(t.credit),
      debitBalance: debitBal,
      creditBalance: creditBal,
    };
  });

  grandDebit = round2(grandDebit);
  grandCredit = round2(grandCredit);

  res.json({
    rows,
    totals: {
      debit: grandDebit,
      credit: grandCredit,
      difference: round2(Math.abs(grandDebit - grandCredit)),
      isBalanced: Math.abs(grandDebit - grandCredit) <= 0.01,
    },
  });
}

export async function getGstReport(req, res) {
  const schoolId = req.actor.schoolId;
  const vouchers = await JournalVoucher.find({
    schoolId,
    status: "posted",
    gstType: { $in: ["input_gst", "output_gst"] },
  })
    .sort({ voucherDate: -1 })
    .lean();

  let outputTaxable = 0;
  let outputGst = 0;
  let inputTaxable = 0;
  let inputGst = 0;

  for (const v of vouchers) {
    if (v.gstType === "output_gst") {
      outputTaxable += Number(v.taxableAmount) || 0;
      outputGst += Number(v.gstAmount) || 0;
    } else if (v.gstType === "input_gst") {
      inputTaxable += Number(v.taxableAmount) || 0;
      inputGst += Number(v.gstAmount) || 0;
    }
  }

  res.json({
    summary: {
      outputTaxable: round2(outputTaxable),
      outputGst: round2(outputGst),
      inputTaxable: round2(inputTaxable),
      inputGst: round2(inputGst),
      netPayable: round2(outputGst - inputGst),
    },
    entries: vouchers,
  });
}

export async function getReconciliation(req, res) {
  const schoolId = req.actor.schoolId;
  await ensureDefaultAccounts(schoolId);
  const bankAccountId = cleanStr(req.query.bankAccountId, 80);

  const bankAccounts = await LedgerAccount.find({ schoolId, isBankAccount: true }).sort({ code: 1 }).lean();
  const activeBankId = bankAccountId || bankAccounts[0]?.id || "";

  const [lines, vouchers] = await Promise.all([
    activeBankId
      ? BankStatementLine.find({ schoolId, bankAccountId: activeBankId })
          .sort({ statementDate: -1, createdAt: -1 })
          .lean()
      : [],
    JournalVoucher.find({ schoolId, status: "posted" }).sort({ voucherDate: -1 }).limit(200).lean(),
  ]);

  const matchedVoucherIds = new Set(lines.filter((l) => l.status === "matched").map((l) => l.matchedVoucherId));
  const bankVouchers = vouchers.filter((v) =>
    activeBankId ? (v.lines || []).some((ln) => ln.accountId === activeBankId) : true,
  );

  // Suggest matches by exact amount on unmatched lines
  const enrichedLines = lines.map((ln) => {
    if (ln.status !== "unmatched") return { ...ln, suggestedVoucher: null };
    const lineAmount = round2(ln.credit > 0 ? ln.credit : ln.debit);
    const suggestion = bankVouchers.find((v) => {
      if (matchedVoucherIds.has(v.id)) return false;
      const bankLine = (v.lines || []).find((vl) => vl.accountId === activeBankId);
      if (!bankLine) return false;
      const voucherAmt = round2(ln.credit > 0 ? bankLine.debit : bankLine.credit);
      return Math.abs(voucherAmt - lineAmount) <= 0.01;
    });
    return {
      ...ln,
      suggestedVoucher: suggestion
        ? { id: suggestion.id, voucherNumber: suggestion.voucherNumber, voucherDate: suggestion.voucherDate, narration: suggestion.narration }
        : null,
    };
  });

  res.json({
    bankAccounts,
    activeBankId,
    lines: enrichedLines,
    vouchers: bankVouchers,
    summary: {
      unmatched: lines.filter((l) => l.status === "unmatched").length,
      matched: lines.filter((l) => l.status === "matched").length,
      ignored: lines.filter((l) => l.status === "ignored").length,
    },
  });
}

export async function importBankStatementLines(req, res) {
  const schoolId = req.actor.schoolId;
  const bankAccountId = cleanStr(req.body?.bankAccountId, 80);
  const rawLines = Array.isArray(req.body?.lines) ? req.body.lines : [];
  if (!bankAccountId) throw new AppError(400, "VALIDATION_ERROR", "Select a bank account.");
  if (!rawLines.length) throw new AppError(400, "VALIDATION_ERROR", "Provide at least one statement line.");

  const account = await LedgerAccount.findOne({ schoolId, id: bankAccountId }).lean();
  if (!account) throw new AppError(404, "ACCOUNT_NOT_FOUND", "Bank account not found.");

  const docs = rawLines.slice(0, 200).map((row) => ({
    id: randomUUID(),
    schoolId,
    bankAccountId,
    statementDate: cleanStr(row.statementDate, 20) || new Date().toISOString().slice(0, 10),
    description: cleanStr(row.description, 240) || "Bank transaction",
    reference: cleanStr(row.reference, 100),
    debit: Math.max(0, round2(row.debit)),
    credit: Math.max(0, round2(row.credit)),
    balance: row.balance === "" || row.balance === undefined || row.balance === null ? null : round2(row.balance),
    status: "unmatched",
    createdBy: req.actor.appUserId,
  }));

  await BankStatementLine.insertMany(docs);
  res.status(201).json({ imported: docs.length });
}

export async function matchStatementLine(req, res) {
  const schoolId = req.actor.schoolId;
  const voucherId = cleanStr(req.body?.voucherId, 80);
  if (!voucherId) throw new AppError(400, "VALIDATION_ERROR", "Select a voucher to match.");
  const voucher = await JournalVoucher.findOne({ schoolId, id: voucherId }).lean();
  if (!voucher) throw new AppError(404, "VOUCHER_NOT_FOUND", "Voucher not found.");

  const updated = await BankStatementLine.findOneAndUpdate(
    { schoolId, id: req.params.id },
    {
      $set: {
        status: "matched",
        matchedVoucherId: voucher.id,
        matchedVoucherNumber: voucher.voucherNumber,
        matchedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "LINE_NOT_FOUND", "Statement line not found.");
  res.json({ line: updated });
}

export async function updateStatementLineStatus(req, res) {
  const schoolId = req.actor.schoolId;
  const action = req.body?.action;
  if (!["unmatch", "ignore", "restore"].includes(action)) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid reconciliation action.");
  }
  const updates =
    action === "ignore"
      ? { status: "ignored", matchedVoucherId: null, matchedVoucherNumber: "", matchedAt: null }
      : { status: "unmatched", matchedVoucherId: null, matchedVoucherNumber: "", matchedAt: null };

  const updated = await BankStatementLine.findOneAndUpdate(
    { schoolId, id: req.params.id },
    { $set: updates },
    { returnDocument: "after" },
  ).lean();
  if (!updated) throw new AppError(404, "LINE_NOT_FOUND", "Statement line not found.");
  res.json({ line: updated });
}
