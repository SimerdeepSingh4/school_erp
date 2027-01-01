import { useEffect, useState } from "react";
import { BookOpen, ClipboardList, Megaphone, Search } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { ModuleNavigation } from "@/components/layout/ModuleNavigation.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { Button } from "@/components/ui/button.jsx";
import { ModalDialog } from "@/components/ui/ModalDialog.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";

export function PrincipalTeachingOversightPage({ token }) {
  const [tab, setTab] = useState("work");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/admin/principal-oversight/teaching", { token, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setData(res);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load teaching oversight records.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  const query = search.trim().toLowerCase();
  const summary = data?.summary ?? { homework: 0, assignments: 0, notices: 0, published: 0, drafts: 0, lessonPlans: 0 };

  const workItems = (data?.publications ?? []).filter((item) => {
    if (item.contentType === "notice") return false;
    if (statusFilter !== "all" && item.status !== statusFilter) return false;
    if (query && !`${item.title} ${item.teacherName} ${item.audienceLabel}`.toLowerCase().includes(query)) return false;
    return true;
  });

  const noticeItems = (data?.publications ?? []).filter((item) => {
    if (item.contentType !== "notice") return false;
    if (statusFilter !== "all" && item.status !== statusFilter) return false;
    if (query && !`${item.title} ${item.teacherName} ${item.audienceLabel}`.toLowerCase().includes(query)) return false;
    return true;
  });

  const lessonPlans = (data?.lessonPlans ?? []).filter((plan) => {
    if (!query) return true;
    return `${plan.title} ${plan.teacherName} ${plan.className} ${plan.sectionName} ${plan.subjectName}`.toLowerCase().includes(query);
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Teaching oversight"
        context="Read-only view of teacher homework, assignments, academic notices, and lesson plans across the school"
      />

      {error && <DataState kind="error">{error}</DataState>}

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl bg-[#057878] p-4 text-white shadow-xs">
          <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">Homework &amp; assignments</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{summary.homework + summary.assignments}</p>
          <p className="mt-0.5 text-xs text-white/80">{summary.homework} homework · {summary.assignments} assignments</p>
        </div>
        <div className="rounded-2xl bg-[#B8860B] p-4 text-white shadow-xs">
          <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">Academic notices</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{summary.notices}</p>
          <p className="mt-0.5 text-xs text-white/80">Class &amp; subject notices</p>
        </div>
        <div className="rounded-2xl bg-[#1B6B4F] p-4 text-white shadow-xs">
          <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">Published vs drafts</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{summary.published} / {summary.drafts}</p>
          <p className="mt-0.5 text-xs text-white/80">Across all academic content</p>
        </div>
        <div className="rounded-2xl bg-[#1E4D6B] p-4 text-white shadow-xs">
          <p className="text-[11px] font-bold tracking-wider text-white/85 uppercase">Lesson plans</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{summary.lessonPlans}</p>
          <p className="mt-0.5 text-xs text-white/80">Submitted across sections</p>
        </div>
      </div>

      <ModuleNavigation
        label="Teaching oversight sections"
        items={[
          { id: "work", label: `Homework & assignments (${workItems.length})`, icon: ClipboardList },
          { id: "notices", label: `Academic notices (${noticeItems.length})`, icon: Megaphone },
          { id: "lessons", label: `Lesson plans (${lessonPlans.length})`, icon: BookOpen },
        ]}
        current={tab}
        onSelect={setTab}
      />

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#d5e0e0] border-t-[3px] border-t-[#B8860B] bg-[#f8fbfb] p-3.5 shadow-2xs">
        <label className="relative min-w-60 flex-1">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[#057878]" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by title, teacher, class, or subject…"
            className="h-10 w-full rounded-lg border border-[#b9cfcf] bg-white pr-3 pl-9 text-sm text-[#142020] focus:border-[#057878] focus:ring-2 focus:ring-[#057878]/15 focus:outline-none"
          />
        </label>
        {tab !== "lessons" && (
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="h-10 rounded-lg border border-[#b9cfcf] bg-white px-3 text-sm font-semibold text-[#142020] focus:border-[#057878] focus:outline-none"
          >
            <option value="all">All statuses</option>
            <option value="published">Published only</option>
            <option value="draft">Drafts only</option>
          </select>
        )}
      </div>

      {loading ? (
        <Panel><DataState kind="loading">Loading teaching records…</DataState></Panel>
      ) : tab === "work" ? (
        <Panel title="Homework & assignments" description="Read-only monitoring of published and draft teacher coursework.">
          <WorkspaceTable
            caption="Homework and assignments"
            columns={[
              { label: "Title" },
              { label: "Teacher" },
              { label: "Audience" },
              { label: "Due date" },
              { label: "Submissions", numeric: true },
              { label: "Status" },
              { label: "View" },
            ]}
            empty="No homework or assignments match your filter."
          >
            {workItems.map((item) => (
              <tr key={item.id}>
                <td>
                  <span className="font-semibold">{item.title}</span>
                  <span className="block text-xs capitalize text-muted-foreground">{item.contentType}{item.maxMarks ? ` · ${item.maxMarks} marks` : ""}</span>
                </td>
                <td>{item.teacherName}</td>
                <td>{item.audienceLabel || "—"}</td>
                <td className="whitespace-nowrap">{item.dueDate || "—"}</td>
                <td className="text-right tabular-nums">{item.submissionCount} ({item.gradedCount} graded)</td>
                <td><StatusPill tone={item.status === "published" ? "success" : "warning"}>{item.status}</StatusPill></td>
                <td><Button type="button" size="sm" variant="outline" onClick={() => setSelected({ kind: "publication", item })}>Preview</Button></td>
              </tr>
            ))}
          </WorkspaceTable>
        </Panel>
      ) : tab === "notices" ? (
        <Panel title="Academic notices" description="Read-only overview of class and subject notices posted by teachers.">
          <WorkspaceTable
            caption="Academic notices"
            columns={[
              { label: "Title" },
              { label: "Teacher" },
              { label: "Audience" },
              { label: "Date" },
              { label: "Status" },
              { label: "View" },
            ]}
            empty="No academic notices match your filter."
          >
            {noticeItems.map((item) => (
              <tr key={item.id}>
                <td className="font-semibold">{item.title}</td>
                <td>{item.teacherName}</td>
                <td>{item.audienceLabel || "—"}</td>
                <td className="whitespace-nowrap">{item.publicationDate || "—"}</td>
                <td><StatusPill tone={item.status === "published" ? "success" : "warning"}>{item.status}</StatusPill></td>
                <td><Button type="button" size="sm" variant="outline" onClick={() => setSelected({ kind: "publication", item })}>Preview</Button></td>
              </tr>
            ))}
          </WorkspaceTable>
        </Panel>
      ) : (
        <Panel title="Lesson plans" description="Read-only oversight of lesson plans and attached teaching materials.">
          <WorkspaceTable
            caption="Lesson plans"
            columns={[
              { label: "Lesson" },
              { label: "Teacher" },
              { label: "Class / Subject" },
              { label: "Date" },
              { label: "Materials", numeric: true },
              { label: "View" },
            ]}
            empty="No lesson plans match your search."
          >
            {lessonPlans.map((plan) => (
              <tr key={plan.id}>
                <td className="font-semibold">{plan.title}</td>
                <td>{plan.teacherName}</td>
                <td>{[plan.className, plan.sectionName, plan.subjectName].filter(Boolean).join(" · ") || "—"}</td>
                <td className="whitespace-nowrap">{plan.lessonDate || "—"}</td>
                <td className="text-right tabular-nums">{plan.materialCount}</td>
                <td><Button type="button" size="sm" variant="outline" onClick={() => setSelected({ kind: "plan", item: plan })}>Preview</Button></td>
              </tr>
            ))}
          </WorkspaceTable>
        </Panel>
      )}

      {selected && (
        <ModalDialog
          title={selected.item?.title || "Details"}
          onClose={() => setSelected(null)}
        >
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
              <span>Teacher: <strong className="text-foreground">{selected.item.teacherName}</strong></span>
              <span>·</span>
              <span>
                {selected.kind === "plan"
                  ? [selected.item.className, selected.item.sectionName, selected.item.subjectName].filter(Boolean).join(" · ")
                  : selected.item.audienceLabel}
              </span>
              {selected.item.publicationDate && <><span>·</span><span>Date: {selected.item.publicationDate}</span></>}
              {selected.item.dueDate && <><span>·</span><span>Due: {selected.item.dueDate}</span></>}
              {selected.item.lessonDate && <><span>·</span><span>Lesson date: {selected.item.lessonDate}</span></>}
            </div>
            <div className="rounded-md border border-border bg-muted/30 p-3 whitespace-pre-wrap">
              {selected.kind === "plan"
                ? (selected.item.summary || "No summary provided.")
                : (selected.item.body || "No content provided.")}
            </div>
            {selected.kind === "publication" && selected.item.contentType !== "notice" && (
              <p className="text-xs text-muted-foreground">
                Submissions: {selected.item.submissionCount} · Graded: {selected.item.gradedCount}
                {selected.item.hasAttachment ? " · Includes teacher attachment" : ""}
              </p>
            )}
            <div className="flex justify-end">
              <Button type="button" variant="outline" data-initial-focus onClick={() => setSelected(null)}>Close</Button>
            </div>
          </div>
        </ModalDialog>
      )}
    </div>
  );
}
