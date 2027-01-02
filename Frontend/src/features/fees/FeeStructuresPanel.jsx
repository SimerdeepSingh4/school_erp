import { useState } from "react";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { assignClassFees, createFeeHead, saveFeeStructure, updateFeeHead } from "@/api/fees.api.js";

const money = (paise) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format((Number(paise) || 0) / 100);
const toPaise = (rupees) => Math.round(Number(rupees) * 100);
const today = () => new Date().toISOString().slice(0, 10);
const frequencies = ["one-time", "monthly", "quarterly", "half-yearly", "yearly"];
const commonFeeHeads = ["Admission Fee", "Tuition Fee", "Annual Fee", "Development Fee", "Examination Fee", "Computer Fee", "Transport Fee", "Library Fee", "Sports Fee", "Laboratory Fee", "Late Fee", "Other Fee"];
const exampleFeeAmounts = {};
const emptyItem = (dueDate = today(), feeHeadId = "") => ({ feeHeadId, frequency: "yearly", sessionAmount: "", installments: [{ name: "Annual fee", amount: "", dueDate }] });
const monthsPerCharge = { monthly: 1, quarterly: 3, "half-yearly": 6, yearly: 12, "one-time": 0 };
function makeInstallments({ amount: rupees, frequency, startDate, endDate }) {
  const totalPaise = toPaise(rupees || 0);
  const [year, month, day] = (startDate || today()).split("-").map(Number);
  const [endYear, endMonth] = (endDate || startDate || today()).split("-").map(Number);
  const sessionMonths = Math.max(1, (endYear - year) * 12 + endMonth - month + 1);
  const interval = monthsPerCharge[frequency] || 12;
  const count = frequency === "one-time" ? 1 : Math.min(24, Math.ceil(sessionMonths / interval));
  const regular = Math.floor(totalPaise / count);
  const remainder = totalPaise - regular * count;
  return Array.from({ length: count }, (_, index) => {
    const dueMonth = month - 1 + index * interval;
    const due = new Date(Date.UTC(year, dueMonth, Math.min(day, new Date(Date.UTC(year, dueMonth + 1, 0)).getUTCDate())));
    const name = frequency === "one-time" ? "Admission fee" : count === 1 ? "Annual fee" : `${frequency === "monthly" ? "Month" : frequency === "quarterly" ? "Quarter" : frequency === "half-yearly" ? "Half-year" : "Year"} ${index + 1}`;
    return { name, amount: String((regular + (index < remainder ? 1 : 0)) / 100), dueDate: due.toISOString().slice(0, 10) };
  });
}
const installmentTotal = (item) => item.installments.reduce((sum, row) => sum + toPaise(row.amount), 0);

function displayItems(structure) {
  if (structure.feeItems?.length) return structure.feeItems;
  return [{ ...structure, installments: structure.installments || [] }];
}

export function FeeStructuresPanel({ token, canWrite, canAssign, busy, data, sessionId, act }) {
  const [headName, setHeadName] = useState("");
  const [editingId, setEditingId] = useState("");
  const [editingHasDues, setEditingHasDues] = useState(false);
  const [form, setForm] = useState({ name: "", classIds: [], sectionId: "", effectiveDate: data.session?.startDate || today(), description: "", feeItems: [emptyItem(data.session?.startDate || today())] });
  const [showSchedule, setShowSchedule] = useState(false);
  const [customSchedule, setCustomSchedule] = useState(false);
  const totalFor = (items) => items.reduce((sum, item) => sum + installmentTotal(item), 0);
  const scheduleMatchesFor = (item) => toPaise(item.sessionAmount || 0) === installmentTotal(item);
  const updateItem = (itemIndex, update) => setForm((current) => ({ ...current, feeItems: current.feeItems.map((item, index) => index === itemIndex ? { ...item, ...update } : item) }));
  const updateInstallment = (itemIndex, installmentIndex, update) => setForm((current) => ({ ...current, feeItems: current.feeItems.map((item, index) => index === itemIndex ? { ...item, installments: item.installments.map((row, rowIndex) => rowIndex === installmentIndex ? { ...row, ...update } : row) } : item) }));
  const reset = () => { const dueDate = data.session?.startDate || today(); setEditingId(""); setEditingHasDues(false); setShowSchedule(false); setCustomSchedule(false); setForm({ name: "", classIds: [], sectionId: "", effectiveDate: dueDate, description: "", feeItems: [emptyItem(dueDate)] }); };
  const selectHead = (itemIndex, feeHeadId) => {
    const head = data.heads.find((row) => row.id === feeHeadId);
    const frequency = head?.name.toLowerCase().includes("admission") ? "one-time" : "yearly";
    const item = form.feeItems[itemIndex];
    const sessionAmount = item.sessionAmount || String(exampleFeeAmounts[head?.name] || "");
    updateItem(itemIndex, { feeHeadId, frequency, sessionAmount, installments: makeInstallments({ amount: sessionAmount, frequency, startDate: form.effectiveDate, endDate: data.session?.endDate }) });
  };

  async function submit(event, status) {
    event.preventDefault();
    if (editingHasDues && !window.confirm("Update the fee schedule for students already assigned to this fee list? Unpaid dues will be replaced with the new schedule and kept in history. Any fee list with a recorded payment cannot be rescheduled.")) return;
    const result = await act(() => {
      const feeItems = form.feeItems.map((item) => {
        const installments = item.installments.map((row) => ({ ...row, amount: toPaise(row.amount) }));
        return { feeHeadId: item.feeHeadId, frequency: item.frequency, amount: installments.reduce((sum, row) => sum + row.amount, 0), installments };
      });
      return saveFeeStructure(token, { sessionId, classIds: form.classIds, sectionId: form.sectionId || null, name: form.name, effectiveDate: form.effectiveDate || null, description: form.description, scheduleMode: customSchedule ? "custom" : "frequency", feeItems, status }, editingId || undefined);
    }, editingHasDues ? "Fee list updated. Unpaid student dues now follow the new schedule; previous dues remain in history." : status === "active" ? "Fee structure activated." : "Fee structure saved as draft.");
    if (result) reset();
  }

  function edit(structure) {
    setEditingId(structure.id);
    const structureIds = new Set(displayItems(structure).map((item) => item.id).filter(Boolean));
    setEditingHasDues(data.obligations.some((obligation) => (obligation.structureGroupId === structure.id || structureIds.has(obligation.structureId)) && obligation.status !== "superseded"));
    setShowSchedule(true);
    setCustomSchedule(true);
    setForm({
      name: structure.name || (data.heads.find((head) => head.id === structure.feeHeadId)?.name || "Fee") + " Structure",
      classIds: structure.classIds?.length ? structure.classIds : [structure.classId], sectionId: structure.sectionId || "", effectiveDate: structure.effectiveDate || today(), description: structure.description || "",
      feeItems: displayItems(structure).map((item) => ({ feeHeadId: item.feeHeadId, frequency: item.frequency, sessionAmount: String(item.amount / 100), installments: item.installments.map((row) => ({ ...row, amount: String(row.amount / 100) })) })),
    });
  }

  async function changeStatus(structure, status) {
    const feeItems = displayItems(structure).map((item) => ({ feeHeadId: item.feeHeadId, frequency: item.frequency, amount: item.amount, installments: item.installments }));
    await act(() => saveFeeStructure(token, { sessionId: structure.sessionId, classIds: structure.classIds?.length ? structure.classIds : [structure.classId], sectionId: structure.sectionId, name: structure.name || (data.heads.find((head) => head.id === structure.feeHeadId)?.name || "Fee") + " Structure", effectiveDate: structure.effectiveDate || null, description: structure.description || "", scheduleMode: "custom", feeItems, status }, structure.id), status === "active" ? "Fee structure activated." : "Fee structure deactivated.");
  }

  return <div className="grid gap-4 xl:grid-cols-2">
    <Panel title="Fee heads" description="School-wide categories. New heads and changes require principal approval." className={!canWrite ? "xl:col-span-2" : undefined}>
      {canWrite && <><div className="flex gap-2 p-4"><input aria-label="Fee head name" className="h-10 min-w-0 flex-1 rounded-md border bg-background px-3" value={headName} onChange={(event) => setHeadName(event.target.value)} placeholder="e.g. Tuition Fee" disabled={!canWrite} /><Button disabled={!canWrite || busy || !headName.trim()} onClick={() => act(async () => { const result = await createFeeHead(token, { name: headName }); setHeadName(""); return result; }, "Fee head saved.")}>Add fee head</Button></div>
      <div className="flex flex-wrap gap-2 px-4 pb-3"><Button type="button" size="sm" variant="outline" disabled={!canWrite || busy || commonFeeHeads.every((name) => data.heads.some((head) => head.name.toLowerCase() === name.toLowerCase()))} onClick={() => act(async () => { const existing = new Set(data.heads.map((head) => head.name.toLowerCase())); for (const name of commonFeeHeads) if (!existing.has(name.toLowerCase())) await createFeeHead(token, { name }); return true; }, "Common fee heads submitted for approval.")}>Add common fee heads</Button>{commonFeeHeads.filter((name) => !data.heads.some((head) => head.name.toLowerCase() === name.toLowerCase())).slice(0, 3).map((name) => <Button key={name} type="button" size="sm" variant="ghost" disabled={!canWrite || busy} onClick={() => act(() => createFeeHead(token, { name }), `${name} added.`)}>+ {name}</Button>)}</div>
      </>}
      <ul className="divide-y px-4">{data.heads.map((head) => <li key={head.id} className="flex items-center justify-between gap-2 py-2">{head.name}<div className="flex items-center gap-2"><StatusPill tone={head.isActive ? "success" : "muted"}>{head.isActive ? "Active" : "Inactive"}</StatusPill>{canWrite && <Button size="sm" variant="outline" disabled={busy} onClick={() => {
        const name = window.prompt("Submit a new name for principal approval", head.name);
        if (name?.trim() && name.trim() !== head.name) act(() => updateFeeHead(token, head.id, { name }));
      }}>Rename</Button>}{canWrite && <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => updateFeeHead(token, head.id, { isActive: !head.isActive }), head.isActive ? "Fee head deactivated." : "Fee head activated.")}>{head.isActive ? "Deactivate" : "Activate"}</Button>}</div></li>)}</ul>
    </Panel>

    {canWrite && <Panel title={editingId ? "Edit fee structure" : "Create class fee list"} description="Choose classes, add each fee head once, set its charge amount and frequency, then assign the complete list to those classes.">
      <form className="grid gap-3 p-4" onSubmit={(event) => submit(event, event.nativeEvent.submitter?.value || "draft")}>
        <label className="grid gap-1 text-sm">Fee list name<input required maxLength="120" className="h-10 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Common Annual Fees" disabled={!canWrite} /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <fieldset className="grid gap-2 rounded-md border p-3 sm:col-span-2" disabled={!canWrite}><legend className="px-1 text-sm font-medium">Select every class that uses this fee list</legend><div className="grid gap-2 sm:grid-cols-3">{data.classes.map((klass) => <label key={klass.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.classIds.includes(klass.id)} onChange={(event) => setForm((current) => ({ ...current, classIds: event.target.checked ? [...current.classIds, klass.id] : current.classIds.filter((id) => id !== klass.id), sectionId: "" }))} />{klass.name}</label>)}</div></fieldset>
          <label className="grid gap-1 text-sm">Applies to section (optional)<select className="h-10 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring" value={form.sectionId} onChange={(event) => setForm({ ...form, sectionId: event.target.value })} disabled={!canWrite || form.classIds.length !== 1}><option value="">Entire selected class(es)</option>{data.sections.filter((section) => section.classId === form.classIds[0]).map((section) => <option key={section.id} value={section.id}>{section.name}</option>)}</select>{form.classIds.length > 1 && <span className="text-xs text-muted-foreground">Section targeting is available when one class is selected.</span>}</label>
          <label className="grid gap-1 text-sm">First due date<input type="date" className="h-10 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring" value={form.effectiveDate} onChange={(event) => setForm({ ...form, effectiveDate: event.target.value })} disabled={!canWrite} /></label>
          <label className="grid gap-1 text-sm">Description<input maxLength="500" className="h-10 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} disabled={!canWrite} /></label>
        </div>
        <div className="space-y-3 border-t pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Session fee · total {money(totalFor(form.feeItems))}</h3><div className="flex gap-2"><Button type="button" size="sm" variant="outline" disabled={!canWrite || !form.classIds.length || form.feeItems.length + data.heads.filter((head) => head.isActive && !form.feeItems.some((item) => item.feeHeadId === head.id)).length > 24} onClick={() => setForm((current) => ({ ...current, name: current.name || "Common Fee List", feeItems: [...current.feeItems.filter((item) => item.feeHeadId), ...data.heads.filter((head) => head.isActive && !current.feeItems.some((item) => item.feeHeadId === head.id)).map((head) => { const frequency = head.name.toLowerCase().includes("admission") ? "one-time" : "yearly"; const sessionAmount = ""; return { feeHeadId: head.id, frequency, sessionAmount, installments: makeInstallments({ amount: sessionAmount, frequency, startDate: current.effectiveDate, endDate: data.session?.endDate }) }; })] }))}>Add all school fee heads</Button><Button type="button" size="sm" variant="outline" disabled={!canWrite || form.feeItems.length >= 24} onClick={() => setForm((current) => ({ ...current, feeItems: [...current.feeItems, emptyItem(form.effectiveDate || today())] }))}>Add fee head</Button></div></div>
        <p className="text-sm text-muted-foreground">Enter the total fee for each head for this session. Quarterly divides it into 4 dues; One-time creates one due. The academic session sets due dates.</p>
          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,8rem)_minmax(0,9rem)_auto] gap-2 px-3 text-xs font-semibold text-muted-foreground"><span>Fee Head</span><span className="text-right">Session amount</span><span>Charge frequency</span><span /></div>
          {form.feeItems.map((item, itemIndex) => {
            const itemTotal = installmentTotal(item);
            const expectedAmount = toPaise(item.sessionAmount || 0);
            const scheduleMatches = scheduleMatchesFor(item);
            return <section key={itemIndex} className="space-y-2 rounded-lg border p-3" aria-label={`Fee head ${itemIndex + 1}`}>
              <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,8rem)_minmax(0,9rem)_auto] items-center gap-2">
                <label className="grid min-w-0 gap-1 text-sm"><span className="sr-only">Fee head</span><select required aria-label="Fee head" className="h-10 w-full min-w-0 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring" value={item.feeHeadId} onChange={(event) => selectHead(itemIndex, event.target.value)} disabled={!canWrite}><option value="">Select fee head</option>{data.heads.filter((head) => head.isActive && (!form.feeItems.some((other, index) => index !== itemIndex && other.feeHeadId === head.id) || head.id === item.feeHeadId)).map((head) => <option key={head.id} value={head.id}>{head.name}</option>)}</select></label>
                <label className="grid min-w-0 gap-1 text-sm"><span className="sr-only">Total amount for this academic session in rupees</span><input aria-label="Total amount for this academic session in rupees" type="number" min="0.01" step="0.01" required className="h-10 w-full min-w-0 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring text-right" placeholder="₹ 0.00" value={item.sessionAmount} onChange={(event) => { const sessionAmount = event.target.value; updateItem(itemIndex, { sessionAmount, installments: makeInstallments({ amount: sessionAmount, frequency: item.frequency, startDate: form.effectiveDate, endDate: data.session?.endDate }) }); }} disabled={!canWrite} /></label>
                <select aria-label="How often to charge this fee" className="h-10 w-full min-w-0 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring text-sm" value={item.frequency} onChange={(event) => { const frequency = event.target.value; setCustomSchedule(false); updateItem(itemIndex, { frequency, installments: makeInstallments({ amount: item.sessionAmount, frequency, startDate: form.effectiveDate, endDate: data.session?.endDate }) }); }} disabled={!canWrite}>{frequencies.map((frequency) => <option key={frequency} value={frequency}>{frequency === "one-time" ? "One-time" : frequency === "yearly" ? "Once a year" : frequency}</option>)}</select>
                {form.feeItems.length > 1 && <Button type="button" size="sm" variant="outline" disabled={!canWrite} onClick={() => setForm((current) => ({ ...current, feeItems: current.feeItems.filter((_, index) => index !== itemIndex) }))}>Remove</Button>}
              </div>
              <p className="col-span-4 text-right text-xs text-muted-foreground">Session total {money(itemTotal)} · {item.installments.length} {item.frequency} {item.installments.length === 1 ? "charge" : "charges"} · due {item.installments[0]?.dueDate || "set schedule"}</p>
              {showSchedule && <div className="space-y-2 rounded-md bg-muted/40 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-medium">{item.frequency === "one-time" ? "One-time due" : `${item.frequency} schedule`} · {money(itemTotal)}</span><div className="flex gap-2"><Button type="button" size="sm" variant="outline" disabled={!canWrite || item.installments.length >= 24} onClick={() => { setCustomSchedule(true); updateItem(itemIndex, { installments: [...item.installments, { name: `Installment ${item.installments.length + 1}`, amount: "", dueDate: form.effectiveDate || today() }] }); }}>Add custom installment</Button></div></div>
                {!scheduleMatches && <p role="alert" className="text-sm text-destructive">Installment total must equal the fee head’s session amount of {money(expectedAmount)}.</p>}
                {item.installments.map((installment, installmentIndex) => <div key={installmentIndex} className="grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]"><input required maxLength="80" aria-label="Installment name" className="h-10 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring" value={installment.name} onChange={(event) => updateInstallment(itemIndex, installmentIndex, { name: event.target.value })} disabled={!canWrite} /><input required type="number" min="0.01" step="0.01" aria-label="Installment amount in rupees" placeholder="Amount ₹" className="h-10 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring" value={installment.amount} onChange={(event) => updateInstallment(itemIndex, installmentIndex, { amount: event.target.value })} disabled={!canWrite} /><input required type="date" aria-label="Installment due date" className="h-10 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring" value={installment.dueDate} onChange={(event) => updateInstallment(itemIndex, installmentIndex, { dueDate: event.target.value })} disabled={!canWrite} />{item.installments.length > 1 && <Button type="button" size="sm" variant="outline" disabled={!canWrite} onClick={() => updateItem(itemIndex, { installments: item.installments.filter((_, index) => index !== installmentIndex) })}>Remove</Button>}</div>)}</div>}
            </section>;
          })}
          {!showSchedule && <Button type="button" variant="ghost" size="sm" onClick={() => setShowSchedule(true)}>View generated installments</Button>}
          {showSchedule && !customSchedule && <p className="text-xs text-muted-foreground">These installments are generated from each fee head’s frequency and the academic session. Choose “Add custom installment” only if you want to define the schedule yourself.</p>}
        </div>
        {canWrite && <div className="flex flex-wrap justify-end gap-2 border-t pt-3"><Button type="submit" value="draft" variant="outline" disabled={busy || !sessionId || !form.name.trim() || !form.classIds.length || form.feeItems.some((item) => !item.feeHeadId || !item.installments.length || item.installments.some((row) => !(Number(row.amount) > 0) || !row.dueDate) || (showSchedule && !scheduleMatchesFor(item)))}>Submit draft</Button><Button type="submit" value="active" disabled={busy || !sessionId || !form.name.trim() || !form.classIds.length || form.feeItems.some((item) => !item.feeHeadId || !item.installments.length || item.installments.some((row) => !(Number(row.amount) > 0) || !row.dueDate) || (showSchedule && !scheduleMatchesFor(item)))}>{editingId ? "Submit changes" : "Request activation"}</Button>{editingId && <Button type="button" variant="outline" onClick={reset}>Cancel</Button>}</div>}
      </form>
    </Panel>}

    <Panel title="Configured fee lists" className="xl:col-span-2"><WorkspaceTable caption="Fee structures" columns={[{ label: "Fee list" }, { label: "Class / section" }, { label: "Fee head · amount per charge" }, { label: "Schedule" }, { label: "Session total", numeric: true }, { label: "Students assigned" }, { label: "Status" }, { label: "Actions" }]} empty="No fee structures configured.">
      {data.structures.map((structure) => {
        const items = displayItems(structure);
        const itemIds = items.map((item) => item.id).filter(Boolean);
        const assigned = new Set(data.obligations.filter((obligation) => itemIds.includes(obligation.structureId)).map((obligation) => obligation.studentId)).size;
        const status = structure.status || (structure.isActive ? "active" : "inactive");
        const targetClassIds = structure.classIds?.length ? structure.classIds : [structure.classId];
        return <tr key={structure.id}>
          <td><span className="font-medium">{structure.name || (data.heads.find((head) => head.id === structure.feeHeadId)?.name || "Fee") + " Structure"}</span>{structure.description && <span className="block text-xs text-muted-foreground">{structure.description}</span>}</td>
          <td>{targetClassIds.map((id) => data.classes.find((klass) => klass.id === id)?.name || "Class").join(", ")}{structure.sectionId ? ` · ${data.sections.find((section) => section.id === structure.sectionId)?.name || ""}` : " · Entire selected classes"}</td>
          <td>{items.map((item) => <span className="block" key={item.id}>{data.heads.find((head) => head.id === item.feeHeadId)?.name || "Fee"} · {money(item.amount)} session amount</span>)}</td>
          <td>{items.map((item) => <span className="block capitalize" key={item.id}>{item.frequency} · {item.installments.length} {item.installments.length === 1 ? "installment" : "installments"}</span>)}</td>
          <td className="text-right">{money(structure.amount ?? items.reduce((sum, item) => sum + item.amount, 0))}</td>
          <td>{assigned}</td>
          <td><StatusPill tone={status === "active" ? "success" : "muted"}>{status}</StatusPill></td>
          <td><div className="flex flex-wrap gap-1">{canAssign && status === "active" && <Button size="sm" variant="outline" disabled={busy} onClick={() => { const confirmed = window.confirm(`Assign ${money(structure.amount ?? items.reduce((sum, item) => sum + item.amount, 0))} total session fees to every currently enrolled student in the selected classes? Existing unpaid per-head dues from this fee list will be combined by due date. Paid installments will be kept unchanged.`); if (confirmed) act(() => assignClassFees(token, { sessionId, structureId: structure.id }), (result) => result.assigned === 0 && result.existing === 0 && result.consolidated === 0 ? "No students matched this class and section." : `Class fee list processed: ${result.assigned} combined installments assigned; ${result.consolidated} old fee-head dues consolidated; ${result.existing} installments were already current.`); }}>Assign selected classes</Button>}{canWrite && <Button size="sm" variant="outline" disabled={busy} onClick={() => edit(structure)}>Edit</Button>}{canWrite && <Button size="sm" variant="outline" disabled={busy} onClick={() => changeStatus(structure, status === "active" ? "inactive" : "active")}>{status === "active" ? "Deactivate" : "Activate"}</Button>}</div></td>
        </tr>;
      })}
    </WorkspaceTable></Panel>
    {!data.structures.length && <DataState>No fee structures available in this session.</DataState>}
  </div>;
}
