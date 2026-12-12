import { Search, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";

const columns = [{ label: "Staff member" }, { label: "Employee code" }, { label: "Roles" }, { label: "Status" }];
const roleNames = { admin: "Administrator", teacher: "Teacher", admissions: "Admissions", accounts: "Accounts" };
const isActive = (person) => person.isActive && person.isAccountActive;

function StaffPreview({ person }) {
  return person ? (
    <>
      <div>
        <h2 className="text-lg font-bold wrap-break-word">{person.name}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground break-all">{person.email}</p>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
        {[
          ["Employee code", person.employeeCode],
          ["Role", person.roles.map((role) => roleNames[role] ?? role).join(", ")],
          ["Title", person.jobTitle],
          ["Department", person.department],
          ["Staff record", person.isActive ? "Active" : "Inactive"],
          ["School account", person.isAccountActive ? "Active" : "Inactive"],
        ].filter(([, value]) => value).map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt><dd className="font-semibold wrap-break-word">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  ) : <DataState>Select a staff member to view their details.</DataState>;
}

export function StaffDirectory({ staff, canLinkStaff, filters, onFilter, selectedId, onSelect, onNavigate }) {
  const search = filters.query.trim().toLowerCase();
  const visible = staff.filter((person) => {
    const matchesQuery = `${person.name} ${person.email} ${person.employeeCode}`.toLowerCase().includes(search);
    return matchesQuery && (filters.status === "all" || isActive(person) === (filters.status === "active"));
  });
  const selected = staff.find(({ id }) => id === selectedId) ?? visible[0];

  return (
    <div className="space-y-4">
      <PageHeader title="Staff directory" context={`${staff.length} staff ${staff.length === 1 ? "record" : "records"}`}
        actions={canLinkStaff && <Button onClick={() => onNavigate({ page: "setup", tab: "staff", create: true })}><UserPlus size={16} aria-hidden="true" /> Link staff account</Button>} />
      <WorkspaceColumns label="Staff record" detail={<StaffPreview person={selected} />}>
        <Panel>
          <div className="flex flex-wrap gap-2 border-b border-border p-3">
            <label className="flex min-w-40 flex-1 items-center gap-2 rounded-lg border border-input bg-card px-3 focus-within:outline-2 focus-within:outline-ring">
              <Search size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
              <input type="search" aria-label="Search staff" placeholder="Name, email, or employee code" value={filters.query}
                onChange={(event) => onFilter({ ...filters, query: event.target.value })} className="h-11 min-w-0 w-full outline-none md:h-9" />
            </label>
            <SelectField
              size="compact"
              aria-label="Staff status"
              value={filters.status}
              onChange={(event) => onFilter({ ...filters, status: event.target.value })}
              wrapperClassName="w-full sm:w-40"
            >
              <option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
            </SelectField>
          </div>
          <WorkspaceTable caption="School staff" columns={columns} empty={staff.length ? "No staff match these filters." : "No staff records yet."}>
            {visible.length ? visible.map((person) => (
              <tr key={person.id} className={selected?.id === person.id ? "bg-accent" : "hover:bg-muted"}>
                <td><button type="button" aria-pressed={selected?.id === person.id} className="min-h-11 rounded text-left font-semibold text-primary focus-visible:outline-2 focus-visible:outline-ring md:min-h-7" onClick={() => onSelect(person.id)}>{person.name}</button></td>
                <td className="whitespace-nowrap tabular-nums">{person.employeeCode}</td>
                <td>{person.roles.map((role) => roleNames[role] ?? role).join(", ") || "Unassigned"}</td>
                <td className={isActive(person) ? "text-success" : "text-muted-foreground"}>{isActive(person) ? "Active" : "Inactive"}</td>
              </tr>
            )) : null}
          </WorkspaceTable>
        </Panel>
      </WorkspaceColumns>
    </div>
  );
}
