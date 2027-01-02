import { useCallback, useEffect, useState } from "react";
import { Award, BadgeIndianRupee, Plus, RefreshCw, ShieldCheck, Trash2, Users } from "lucide-react";
import {
  createScholarshipAward,
  createScholarshipTier,
  deleteScholarshipTier,
  fetchScholarshipStudents,
  fetchScholarshipSummary,
  updateScholarshipAward,
  updateScholarshipTier,
} from "@/api/scholarships.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, KpiTile, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";

const inr = (v) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(
    Number(v) || 0,
  );

const STATUS_TONE = {
  active: "success",
  renewed: "success",
  pending_renewal: "warning",
  suspended: "danger",
  expired: "neutral",
};

const EMPTY_TIER = {
  name: "",
  code: "",
  type: "merit",
  discountType: "percentage",
  discountValue: 25,
  annualBudget: 100000,
  sponsorName: "",
  sponsorContact: "",
  applicableTo: "Tuition Fee",
  minAttendancePercent: 80,
  minExamPercent: 75,
  reviewFrequency: "annual",
};

export function ScholarshipsPage({ token, roles = [] }) {
  const canManage = roles.some((r) => ["admin", "principal", "accounts"].includes(r));
  const [tab, setTab] = useState("tiers");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [summary, setSummary] = useState({ kpis: {}, tiers: [], awards: [] });
  const [students, setStudents] = useState([]);

  const [tierForm, setTierForm] = useState(EMPTY_TIER);
  const [awardBusy, setAwardBusy] = useState(false);
  const [awardForm, setAwardForm] = useState({
    tierId: "",
    studentId: "",
    annualAwardAmount: "",
    sponsorName: "",
    validFrom: new Date().toISOString().slice(0, 10),
    validTo: `${new Date().getFullYear() + 1}-03-31`,
    renewalNotes: "",
  });

  const loadAll = useCallback(
    async (signal) => {
      setLoading(true);
      setError("");
      try {
        const [sumRes, stdRes] = await Promise.all([
          fetchScholarshipSummary(token, signal),
          fetchScholarshipStudents(token, "", signal),
        ]);
        if (signal?.aborted) return;
        setSummary(sumRes);
        setStudents(stdRes.students || []);
      } catch (err) {
        if (!signal?.aborted) setError(err?.message || "Could not load scholarships.");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => loadAll(controller.signal), 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadAll]);

  const handleCreateTier = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    try {
      await createScholarshipTier(token, {
        ...tierForm,
        discountValue: Number(tierForm.discountValue),
        annualBudget: Number(tierForm.annualBudget) || 0,
        renewalCriteria: {
          minAttendancePercent: Number(tierForm.minAttendancePercent) || 0,
          minExamPercent: Number(tierForm.minExamPercent) || 0,
          requireNoDisciplinaryAction: true,
          reviewFrequency: tierForm.reviewFrequency,
        },
      });
      setTierForm(EMPTY_TIER);
      setNotice("Scholarship tier created.");
      loadAll();
    } catch (err) {
      setError(err?.message || "Failed to create tier.");
    }
  };

  const handleCreateAward = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    setAwardBusy(true);
    try {
      await createScholarshipAward(token, {
        ...awardForm,
        annualAwardAmount: Number(awardForm.annualAwardAmount),
      });
      setAwardForm((p) => ({ ...p, studentId: "", annualAwardAmount: "", renewalNotes: "" }));
      setNotice("Scholarship awarded to student.");
      loadAll();
    } catch (err) {
      setError(err?.message || "Failed to award scholarship.");
    } finally {
      setAwardBusy(false);
    }
  };

  const handleAwardStatus = async (id, status) => {
    setError("");
    try {
      await updateScholarshipAward(token, id, { status });
      setNotice(`Award marked as ${status.replace("_", " ")}.`);
      loadAll();
    } catch (err) {
      setError(err?.message || "Could not update award.");
    }
  };

  if (loading && !summary.tiers.length && !summary.awards.length) {
    return <DataState loading loadingLabel="Loading scholarships & financial aid..." />;
  }

  const { kpis, tiers, awards } = summary;
  const activeAwardCounts = new Map();
  for (const award of awards) {
    if (!["active", "renewed"].includes(award.status)) continue;
    const key = `${award.studentId}:${award.tierId}:${award.sessionId || ""}`;
    activeAwardCounts.set(key, (activeAwardCounts.get(key) || 0) + 1);
  }
  const duplicateAwardIds = new Set(awards.filter((award) => ["active", "renewed"].includes(award.status)
    && activeAwardCounts.get(`${award.studentId}:${award.tierId}:${award.sessionId || ""}`) > 1).map((award) => award.id));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Scholarships & Financial Aid"
        context="Structured scholarship tiers, sponsor budgets, renewal criteria, and student award tracking."
        actions={
          <Button type="button" variant="outline" size="sm" onClick={() => loadAll()}>
            <RefreshCw size={14} /> Refresh
          </Button>
        }
      />

      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile tone="indigo" label="Active Tiers" value={kpis.activeTiers ?? 0} meta="Structured programs" icon={Award} />
        <KpiTile tone="emerald" label="Awarded Students" value={kpis.awardedStudents ?? 0} meta="Active & renewed" icon={Users} />
        <KpiTile
          tone="navy"
          label="Annual Aid Committed"
          value={inr(kpis.committedAmount)}
          meta={kpis.totalBudget ? `of ${inr(kpis.totalBudget)} budget` : "No budget cap set"}
          icon={BadgeIndianRupee}
        />
        <KpiTile tone="amber" label="Pending Renewals" value={kpis.pendingRenewals ?? 0} meta="Awaiting review" icon={ShieldCheck} />
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-border bg-card p-1.5 w-fit">
        {[
          ["tiers", `Scholarship Tiers (${tiers.length})`],
          ["awards", `Student Awards & Renewals (${awards.length})`],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
              tab === id ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "tiers" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
          <Panel title="Configured Scholarship Tiers">
            {tiers.length ? (
              <WorkspaceTable>
                <thead>
                  <tr>
                    <th>Tier</th>
                    <th>Discount</th>
                    <th>Sponsor & Budget</th>
                    <th>Renewal Criteria</th>
                    <th>Status</th>
                    {canManage && <th className="text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {tiers.map((t) => {
                    const pct = t.annualBudget > 0 ? Math.min(100, Math.round(((t.utilizedAmount || 0) / t.annualBudget) * 100)) : 0;
                    return (
                      <tr key={t.id}>
                        <td>
                          <p className="font-semibold">{t.name}</p>
                          <p className="text-xs text-muted-foreground">{t.code} · {t.type.replace("_", " ")}</p>
                        </td>
                        <td className="tabular-nums font-semibold">
                          {t.discountType === "percentage" ? `${t.discountValue}%` : inr(t.discountValue)}
                          <p className="text-[11px] font-normal text-muted-foreground">{t.applicableTo}</p>
                        </td>
                        <td>
                          <p className="font-medium">{t.sponsorName || "School Fund"}</p>
                          {t.annualBudget > 0 ? (
                            <div className="mt-1 space-y-0.5">
                              <div className="h-1.5 w-32 overflow-hidden rounded-full bg-muted">
                                <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                              </div>
                              <p className="text-[10px] text-muted-foreground tabular-nums">
                                {inr(t.utilizedAmount)} / {inr(t.annualBudget)} ({pct}%)
                              </p>
                            </div>
                          ) : (
                            <p className="text-[11px] text-muted-foreground">Unlimited</p>
                          )}
                        </td>
                        <td className="text-xs">
                          <p>Att ≥ {t.renewalCriteria?.minAttendancePercent ?? 75}% · Marks ≥ {t.renewalCriteria?.minExamPercent ?? 60}%</p>
                          <p className="capitalize text-muted-foreground">{(t.renewalCriteria?.reviewFrequency || "annual").replace("_", " ")} review</p>
                        </td>
                        <td>
                          <StatusPill tone={t.isActive ? "success" : "neutral"}>
                            {t.isActive ? "Active" : "Paused"}
                          </StatusPill>
                        </td>
                        {canManage && (
                          <td className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={async () => {
                                  await updateScholarshipTier(token, t.id, { isActive: !t.isActive });
                                  loadAll();
                                }}
                              >
                                {t.isActive ? "Pause" : "Enable"}
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={async () => {
                                  try {
                                    await deleteScholarshipTier(token, t.id);
                                    loadAll();
                                  } catch (err) {
                                    setError(err?.message || "Cannot delete tier.");
                                  }
                                }}
                              >
                                <Trash2 size={13} />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </WorkspaceTable>
            ) : (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No scholarship tiers yet. Create your first merit, need, sports, or sponsored tier.
              </div>
            )}
          </Panel>

          {canManage && (
            <Panel title="New Scholarship Tier">
              <form onSubmit={handleCreateTier} className="management space-y-2.5 p-4 text-xs">
                <label className="block">
                  Tier name *
                  <input required value={tierForm.name} onChange={(e) => setTierForm({ ...tierForm, name: e.target.value })} placeholder="e.g. Merit Gold" />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    Code
                    <input value={tierForm.code} onChange={(e) => setTierForm({ ...tierForm, code: e.target.value })} placeholder="MERIT-G" />
                  </label>
                  <label className="block">
                    Category
                    <select value={tierForm.type} onChange={(e) => setTierForm({ ...tierForm, type: e.target.value })}>
                      <option value="merit">Merit</option>
                      <option value="need">Need-based</option>
                      <option value="sports">Sports</option>
                      <option value="sibling">Sibling</option>
                      <option value="staff_ward">Staff ward</option>
                      <option value="sponsored">Sponsored</option>
                      <option value="government">Government</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    Discount type
                    <select value={tierForm.discountType} onChange={(e) => setTierForm({ ...tierForm, discountType: e.target.value })}>
                      <option value="percentage">Percentage (%)</option>
                      <option value="fixed">Fixed (₹)</option>
                    </select>
                  </label>
                  <label className="block">
                    Value *
                    <input type="number" min={1} required value={tierForm.discountValue} onChange={(e) => setTierForm({ ...tierForm, discountValue: e.target.value })} />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    Sponsor name
                    <input value={tierForm.sponsorName} onChange={(e) => setTierForm({ ...tierForm, sponsorName: e.target.value })} placeholder="School Fund / Trust" />
                  </label>
                  <label className="block">
                    Annual budget (₹)
                    <input type="number" min={0} value={tierForm.annualBudget} onChange={(e) => setTierForm({ ...tierForm, annualBudget: e.target.value })} />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    Min attendance %
                    <input type="number" min={0} max={100} value={tierForm.minAttendancePercent} onChange={(e) => setTierForm({ ...tierForm, minAttendancePercent: e.target.value })} />
                  </label>
                  <label className="block">
                    Min exam %
                    <input type="number" min={0} max={100} value={tierForm.minExamPercent} onChange={(e) => setTierForm({ ...tierForm, minExamPercent: e.target.value })} />
                  </label>
                </div>
                <label className="block">
                  Review frequency
                  <select value={tierForm.reviewFrequency} onChange={(e) => setTierForm({ ...tierForm, reviewFrequency: e.target.value })}>
                    <option value="annual">Annual</option>
                    <option value="semi_annual">Semi-annual</option>
                    <option value="termly">Termly</option>
                  </select>
                </label>
                <Button type="submit" className="w-full">
                  <Plus size={14} /> Create tier
                </Button>
              </form>
            </Panel>
          )}
        </div>
      )}

      {tab === "awards" && (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
          <Panel title="Student Awards & Renewal Tracker">
            {duplicateAwardIds.size > 0 && <p role="alert" className="m-4 rounded-lg border border-amber-500/40 bg-amber-50 px-3 py-2 text-sm text-amber-900">Some students have more than one active or renewed award for the same tier and session. Review the marked rows and suspend any accidental duplicate. New duplicate awards are now blocked.</p>}
            {awards.length ? (
              <WorkspaceTable>
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Tier & Sponsor</th>
                    <th>Annual Aid</th>
                    <th>Validity</th>
                    <th>Status</th>
                    {canManage && <th className="text-right">Review</th>}
                  </tr>
                </thead>
                <tbody>
                  {awards.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <p className="font-semibold">{a.studentName}</p>
                        <p className="text-xs text-muted-foreground">
                          {a.admissionNumber} {a.className ? `· ${a.className}-${a.sectionName}` : ""}
                        </p>
                      </td>
                      <td>
                        <p className="font-medium">{a.tierName}</p>
                        <p className="text-xs text-muted-foreground">{a.sponsorName || "School Fund"}</p>
                        {duplicateAwardIds.has(a.id) && <p className="mt-1 text-xs font-semibold text-amber-800">Possible duplicate</p>}
                      </td>
                      <td className="font-bold tabular-nums">{inr(a.annualAwardAmount)}</td>
                      <td className="text-xs tabular-nums">
                        {a.validFrom} → {a.validTo}
                      </td>
                      <td>
                        <StatusPill tone={STATUS_TONE[a.status] || "neutral"}>
                          {a.status.replace("_", " ")}
                        </StatusPill>
                      </td>
                      {canManage && (
                        <td className="text-right">
                          <div className="flex flex-wrap justify-end gap-1">
                            {a.status !== "renewed" && (
                              <Button type="button" variant="outline" size="sm" onClick={() => handleAwardStatus(a.id, "renewed")}>
                                Renew
                              </Button>
                            )}
                            {a.status === "active" && (
                              <Button type="button" variant="outline" size="sm" onClick={() => handleAwardStatus(a.id, "pending_renewal")}>
                                Flag review
                              </Button>
                            )}
                            {a.status !== "suspended" && (
                              <Button type="button" variant="outline" size="sm" onClick={() => handleAwardStatus(a.id, "suspended")}>
                                Suspend
                              </Button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </WorkspaceTable>
            ) : (
              <div className="p-8 text-center text-sm text-muted-foreground">
                No students awarded scholarships yet.
              </div>
            )}
          </Panel>

          {canManage && (
            <Panel title="Award Scholarship">
              <form onSubmit={handleCreateAward} className="management space-y-2.5 p-4 text-xs">
                <label className="block">
                  Scholarship tier *
                  <select required value={awardForm.tierId} onChange={(e) => setAwardForm({ ...awardForm, tierId: e.target.value })}>
                    <option value="">Select tier…</option>
                    {tiers.filter((t) => t.isActive).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.discountType === "percentage" ? `${t.discountValue}%` : inr(t.discountValue)})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  Student *
                  <select required value={awardForm.studentId} onChange={(e) => setAwardForm({ ...awardForm, studentId: e.target.value })}>
                    <option value="">Select student…</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.admissionNumber})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  Annual award amount (₹) *
                  <input type="number" min={1} required value={awardForm.annualAwardAmount} onChange={(e) => setAwardForm({ ...awardForm, annualAwardAmount: e.target.value })} />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    Valid from
                    <input type="date" required value={awardForm.validFrom} onChange={(e) => setAwardForm({ ...awardForm, validFrom: e.target.value })} />
                  </label>
                  <label className="block">
                    Valid to
                    <input type="date" required value={awardForm.validTo} onChange={(e) => setAwardForm({ ...awardForm, validTo: e.target.value })} />
                  </label>
                </div>
                <label className="block">
                  Sponsor override (optional)
                  <input value={awardForm.sponsorName} onChange={(e) => setAwardForm({ ...awardForm, sponsorName: e.target.value })} />
                </label>
                <label className="block">
                  Notes
                  <textarea rows={2} value={awardForm.renewalNotes} onChange={(e) => setAwardForm({ ...awardForm, renewalNotes: e.target.value })} />
                </label>
                <Button type="submit" className="w-full" disabled={awardBusy}>
                  <Plus size={14} /> {awardBusy ? "Granting…" : "Grant award"}
                </Button>
              </form>
            </Panel>
          )}
        </div>
      )}
    </div>
  );
}
