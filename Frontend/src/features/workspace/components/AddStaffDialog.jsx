import { useRef, useState } from "react";
import { createAdminUser } from "@/api/admin.api.js";
import { Button } from "@/components/ui/button.jsx";
import { ModalDialog } from "@/components/ui/ModalDialog.jsx";

const ROLE_OPTIONS = [
  { id: "teacher", label: "Teacher" },
  { id: "admissions", label: "Admissions" },
  { id: "admin", label: "Administrator" },
  { id:"principal",label:"Principal" },
  { id:"registrar",label:"Registrar" },
  { id:"librarian",label:"Librarian" },
  { id: "accounts", label: "Accounts" },
];

const inputStyle =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-base font-normal text-foreground focus-visible:outline-2 focus-visible:outline-ring";

export function AddStaffDialog({
  open,
  onClose,
  token,
  onCreated,
  requireStaffProfile = true,
  title = "Add staff member",
}) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [employeeCode, setEmployeeCode] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [department, setDepartment] = useState("");
  const [roles, setRoles] = useState(requireStaffProfile ? ["teacher"] : []);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const fullNameRef = useRef(null);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const employeeCodeRef = useRef(null);

  if (!open) return null;

  function toggleRole(roleId) {
    setRoles((current) =>
      current.includes(roleId)
        ? current.filter((item) => item !== roleId)
        : [...current, roleId],
    );
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setFieldErrors({});
    try {
      const result = await createAdminUser(token, {
        fullName,
        email,
        password,
        roles,
        employeeCode: employeeCode.trim() || undefined,
        jobTitle: jobTitle.trim() || undefined,
        department: department.trim() || undefined,
      });
      onCreated(result.user);
      onClose();
    } catch (failure) {
      const nextErrors = {};
      for (const item of failure.fields ?? []) {
        if (item.field && !nextErrors[item.field]) {
          nextErrors[item.field] = item.message;
        }
      }
      setFieldErrors(nextErrors);
      setError(failure.message || "Could not create staff account.");
      if (nextErrors.fullName) fullNameRef.current?.focus();
      else if (nextErrors.email) emailRef.current?.focus();
      else if (nextErrors.password) passwordRef.current?.focus();
      else if (nextErrors.employeeCode) employeeCodeRef.current?.focus();
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModalDialog
      title={title}
      description="Create a sign-in account, staff profile, and initial role grants."
      error={error}
      onClose={() => !saving && onClose()}
    >
      <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <label htmlFor="new-staff-name" className="text-sm font-semibold">
              Full name
            </label>
            <input
              id="new-staff-name"
              ref={fullNameRef}
              data-initial-focus
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              aria-invalid={Boolean(fieldErrors.fullName)}
              maxLength={120}
              required
              placeholder="e.g. Priya Nair"
              className={inputStyle}
            />
            {fieldErrors.fullName && (
              <p className="text-xs font-medium text-destructive">{fieldErrors.fullName}</p>
            )}
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="new-staff-code" className="text-sm font-semibold">
              Employee code{requireStaffProfile ? "" : " (optional)"}
            </label>
            <input
              id="new-staff-code"
              ref={employeeCodeRef}
              value={employeeCode}
              onChange={(event) => setEmployeeCode(event.target.value)}
              aria-invalid={Boolean(fieldErrors.employeeCode)}
              maxLength={40}
              required={requireStaffProfile}
              placeholder="e.g. EMP-105"
              className={inputStyle}
            />
            {fieldErrors.employeeCode && (
              <p className="text-xs font-medium text-destructive">{fieldErrors.employeeCode}</p>
            )}
          </div>
        </div>

        <div className="grid gap-1.5">
          <label htmlFor="new-staff-email" className="text-sm font-semibold">
            Work email
          </label>
          <input
            id="new-staff-email"
            ref={emailRef}
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
            required
            placeholder="name@school.edu"
            className={inputStyle}
          />
          {fieldErrors.email && (
            <p className="text-xs font-medium text-destructive">{fieldErrors.email}</p>
          )}
        </div>

        <div className="grid gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="new-staff-password" className="text-sm font-semibold">
              Temporary password
            </label>
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="text-xs font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              {showPassword ? "Hide" : "Show"}
            </button>
          </div>
          <input
            id="new-staff-password"
            ref={passwordRef}
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(fieldErrors.password)}
            minLength={8}
            maxLength={128}
            required
            placeholder="Minimum 8 characters"
            className={inputStyle}
          />
          {fieldErrors.password && (
            <p className="text-xs font-medium text-destructive">{fieldErrors.password}</p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <label htmlFor="new-staff-title" className="text-sm font-semibold">
              Job title (optional)
            </label>
            <input
              id="new-staff-title"
              value={jobTitle}
              onChange={(event) => setJobTitle(event.target.value)}
              maxLength={120}
              placeholder="e.g. Science Teacher"
              className={inputStyle}
            />
          </div>

          <div className="grid gap-1.5">
            <label htmlFor="new-staff-dept" className="text-sm font-semibold">
              Department (optional)
            </label>
            <input
              id="new-staff-dept"
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              maxLength={120}
              placeholder="e.g. Academics"
              className={inputStyle}
            />
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Roles</legend>
          <div className="grid grid-cols-2 gap-2">
            {ROLE_OPTIONS.map((role) => {
              const checked = roles.includes(role.id);
              return (
                <label
                  key={role.id}
                  className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm font-medium has-checked:border-primary has-checked:bg-accent"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleRole(role.id)}
                    className="size-4 accent-primary"
                  />
                  {role.label}
                </label>
              );
            })}
          </div>
          {fieldErrors.roles && (
            <p className="text-xs font-medium text-destructive">{fieldErrors.roles}</p>
          )}
        </fieldset>

        <div className="mt-2 flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Creating…" : "Create staff member"}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
