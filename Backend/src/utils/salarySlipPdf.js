function escapeText(value) {
  return String(value ?? "-").replace(/[^\x20-\x7E]/g, " ").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export function buildSalarySlipPdf(slip) {
  const ops = [];
  const text = (value, x, y, size = 10, bold = false, color = "0.08 0.16 0.16") => {
    ops.push(color + " rg BT /" + (bold ? "F2" : "F1") + " " + size + " Tf " + x + " " + y + " Td (" + escapeText(value) + ") Tj ET");
  };
  const box = (x, y, w, h, fill, stroke = "0.82 0.88 0.88", weight = 0.7) => {
    ops.push(fill + " rg " + x + " " + y + " " + w + " " + h + " re f " + stroke + " RG " + weight + " w " + x + " " + y + " " + w + " " + h + " re S");
  };
  const line = (x1, y, x2) => ops.push("0.84 0.88 0.88 RG 0.5 w " + x1 + " " + y + " m " + x2 + " " + y + " l S");
  const vline = (x, y1, y2, color = "0.75 0.82 0.82") => ops.push(color + " RG 0.7 w " + x + " " + y1 + " m " + x + " " + y2 + " l S");
  const money = (amount) => "Rs. " + Number(amount ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const school = [slip.school?.name, slip.school?.code ? "(" + slip.school.code + ")" : ""].filter(Boolean).join(" ") || "School ERP";
  const teal = "0.02 0.58 0.58";
  const darkTeal = "0.02 0.34 0.35";
  const gold = "0.72 0.53 0.08";
  const pale = "0.91 0.97 0.97";
  const paleGold = "1 0.97 0.84";
  const white = "1 1 1";
  const gray = "0.35 0.43 0.43";
  const left = 38;
  const right = 574;
  const initials = school.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  // Branded school header and payslip title.
  box(left, 704, 536, 88, white, "0.82 0.88 0.88");
  box(52, 720, 56, 56, teal, teal);
  text(initials || "S", 65, 742, 19, true, white);
  text(school.slice(0, 54), 122, 759, 16, true, darkTeal);
  const contact = [slip.school?.address, slip.school?.phone, slip.school?.email].filter(Boolean).join("  |  ");
  text(contact.slice(0, 84) || "Official school payroll document", 122, 741, 7.5, false, gray);
  text(slip.school?.code ? "School code: " + slip.school.code : "SALARY & PAYROLL", 122, 724, 7.5, true, gray);
  box(38, 674, 536, 22, gold, gold);
  text("SALARY SLIP", 238, 681, 13, true, white);
  text(String(slip.paymentStatus || "pending").toUpperCase(), 474, 682, 8, true, white);

  // Employee and pay period details.
  box(left, 549, 536, 114, pale, "0.72 0.86 0.86", 1.2);
  vline(306, 560, 652, teal);
  const details = [
    ["Employee name", slip.employeeName, 54, 643],
    ["Employee ID", slip.employeeCode, 54, 623],
    ["Designation", slip.designation, 54, 603],
    ["Department", slip.department, 54, 583],
    ["Joining date", slip.joiningDate, 54, 563],
    ["Salary month", slip.salaryMonth, 326, 643],
    ["Payment date", slip.paymentDate, 326, 623],
    ["Financial year", slip.financialYear, 326, 603],
    ["Bank account", [slip.bankName, slip.bankAccountMasked].filter(Boolean).join(" "), 326, 583],
  ];
  details.forEach(([label, value, x, y]) => {
    text(label + ":", x, y, 8, true, darkTeal);
    text(String(value || "-").slice(0, 32), x + 91, y, 8.5);
  });

  // Side-by-side earnings and deductions tables.
  const section = (x, title, rows, totalLabel, total) => {
    const width = 260;
    const top = 539;
    const bottom = 354;
    box(x, bottom, width, top - bottom, white, "0.02 0.42 0.48", 1);
    box(x, 511, width, 28, darkTeal, darkTeal);
    text(title, x + 14, 521, 11, true, white);
    box(x, 487, width, 24, paleGold, "0.88 0.77 0.40");
    text("PARTICULARS", x + 12, 496, 7.5, true, darkTeal);
    text("AMOUNT (INR)", x + 175, 496, 7.5, true, darkTeal);
    vline(x + 163, bottom + 25, 511, "0.75 0.82 0.82");
    const rowTop = 475;
    const rowStep = rows.length > 5 ? 16 : 20;
    rows.forEach(([label, amount], index) => {
      const y = rowTop - (index * rowStep);
      text(String(label).slice(0, 27), x + 12, y, 7.5);
      text(money(amount), x + 170, y, 7.2);
      line(x + 1, y - 7, x + width - 1);
    });
    box(x + 1, bottom + 1, width - 2, 24, pale, pale);
    text(totalLabel, x + 12, bottom + 9, 7.5, true, darkTeal);
    text(money(total), x + 170, bottom + 9, 7.5, true, darkTeal);
  };
  section(38, "EARNINGS", [
    ["Basic salary", slip.earnings.basicSalary], ["HRA", slip.earnings.hra], ["DA", slip.earnings.da],
    ["Other allowances", slip.earnings.otherAllowances], ["Arrears / extra", slip.earnings.additionalEarnings || slip.arrears],
  ], "GROSS EARNINGS", slip.grossEarnings);
  section(314, "DEDUCTIONS", [
    ["Provident Fund (PF)", slip.deductions.providentFund], ["ESI", slip.deductions.esi],
    ["Professional Tax", slip.deductions.professionalTax], ["TDS", slip.deductions.tds],
    ["LOP deduction", slip.deductions.lopDeduction], ["Other deductions", slip.deductions.otherDeductions],
  ], "TOTAL DEDUCTIONS", slip.totalDeductions);

  // Summary block emphasizes take-home pay and payment details.
  box(left, 236, 536, 100, white, darkTeal, 1.2);
  box(left + 1, 237, 137, 98, darkTeal, darkTeal);
  text("SALARY", 77, 295, 13, true, white);
  text("SUMMARY", 72, 276, 13, true, white);
  text("Gross salary", 196, 313, 8.5, true);
  text(money(slip.grossEarnings), 448, 313, 8.5, true);
  text("Total deductions", 196, 290, 8.5);
  text(money(slip.totalDeductions), 448, 290, 8.5);
  box(176, 258, 397, 22, pale, pale);
  text("NET PAYABLE SALARY", 196, 266, 9, true, darkTeal);
  text(money(slip.netSalary), 448, 266, 9, true, darkTeal);
  if (slip.amountInWords) text(String(slip.amountInWords).slice(0, 84), 196, 245, 7.2, false, gray);

  box(left, 158, 356, 59, paleGold, "0.88 0.77 0.40");
  text("NOTE", 52, 201, 8.5, true, darkTeal);
  text("System generated salary slip.", 52, 184, 7.5);
  text("For questions, contact the Accounts Department.", 52, 168, 7.5);
  text("Authorized signature", 430, 192, 8, true, darkTeal);
  line(418, 169, right);
  text(school.slice(0, 30), 418, 156, 7, false, gray);

  box(0, 0, 612, 29, darkTeal, darkTeal);
  box(0, 29, 612, 4, teal, teal);
  text("School ERP  |  Official payroll record", 38, 11, 7.5, false, white);
  text(String(slip.salaryMonth || ""), 510, 11, 7.5, false, white);

  const stream = ops.join("\n");
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n",
    "4 0 obj\n<< /Length " + Buffer.byteLength(stream, "utf8") + " >>\nstream\n" + stream + "\nendstream\nendobj\n",
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    "6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) { offsets.push(Buffer.byteLength(pdf, "utf8")); pdf += object; }
  const xref = Buffer.byteLength(pdf, "utf8");
  pdf += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  pdf += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return Buffer.from(pdf, "utf8");
}
