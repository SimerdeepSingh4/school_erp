import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { createAdminUser } from "@/api/admin.api.js";
import { Button } from "@/components/ui/button.jsx";
import { ModalDialog } from "@/components/ui/ModalDialog.jsx";

function generateEmployeeCode() {
  const num = 1000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 9000);
  return `EMP-${num}`;
}

function buildWorkEmail(name) {
  const slug = String(name || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s]+/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .join(".");
  return slug ? `${slug}@school.com` : "";
}

const ROLE_OPTIONS = [
  { id: "teacher", label: "Teacher" },
  { id: "admissions", label: "Admissions" },
  { id: "admin", label: "Administrator" },
  { id: "principal", label: "Principal" },
  { id: "registrar", label: "Registrar" },
  { id: "librarian", label: "Librarian" },
  { id: "accounts", label: "Accountant" },
  { id: "hr", label: "HR Manager" },
];

const inputStyle =
  "h-11 w-full rounded-lg border border-input bg-card px-3 text-base font-normal text-foreground focus-visible:outline-2 focus-visible:outline-ring";

export function AddStaffForm({
  token,
  onCreated,
  onCancel,
  requireStaffProfile = true,
  fullPage = false,
}) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [emailEdited, setEmailEdited] = useState(false);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [employeeCode, setEmployeeCode] = useState(() => generateEmployeeCode());
  const [jobTitle, setJobTitle] = useState("");
  const [department, setDepartment] = useState("");
  const [phone, setPhone] = useState("");
  const [joiningDate, setJoiningDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [employmentType, setEmploymentType] = useState("full_time");
  const [qualification, setQualification] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [roles, setRoles] = useState(requireStaffProfile ? ["teacher"] : []);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const fullNameRef = useRef(null);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const employeeCodeRef = useRef(null);

  function handleNameChange(value) {
    setFullName(value);
    if (!emailEdited) {
      setEmail(buildWorkEmail(value));
    }
  }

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
        phone: phone.trim() || undefined,
        joiningDate: joiningDate || undefined,
        employmentType: employmentType || undefined,
        qualification: qualification.trim() || undefined,
        address: address.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setFullName("");
      setEmail("");
      setEmailEdited(false);
      setPassword("");
      setPhone("");
      setQualification("");
      setAddress("");
      setNotes("");
      setEmployeeCode(generateEmployeeCode());
      onCreated(result.user);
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
    <form onSubmit={handleSubmit} className="grid gap-6" noValidate>
      {error && (
        <p role="alert" className="rounded-lg bg-error-surface px-3 py-2 text-sm font-medium text-destructive">
          {error}
        </p>
      )}

      <section className="space-y-4">
        <div className="border-b border-border pb-2">
          <h2 className="text-sm font-bold tracking-wide uppercase text-muted-foreground">
            Personal &amp; contact details
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="grid gap-1.5">
            <label htmlFor="new-staff-name" className="text-sm font-semibold">
              Full name
            </label>
            <input
              id="new-staff-name"
              ref={fullNameRef}
              data-initial-focus
              value={fullName}
              onChange={(event) => handleNameChange(event.target.value)}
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
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="new-staff-code" className="text-sm font-semibold">
                Employee code{requireStaffProfile ? "" : " (optional)"}
              </label>
              <button
                type="button"
                onClick={() => setEmployeeCode(generateEmployeeCode())}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              >
                <RefreshCw size={12} aria-hidden="true" /> Generate
              </button>
            </div>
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

          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="new-staff-email" className="text-sm font-semibold">
                Work email
              </label>
              {emailEdited && fullName.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    setEmailEdited(false);
                    setEmail(buildWorkEmail(fullName));
                  }}
                  className="text-xs font-semibold text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  Auto-fill from name
                </button>
              )}
            </div>
            <input
              id="new-staff-email"
              ref={emailRef}
              type="email"
              value={email}
              onChange={(event) => {
                const nextVal = event.target.value;
                setEmail(nextVal);
                setEmailEdited(nextVal.trim().length > 0);
              }}
              aria-invalid={Boolean(fieldErrors.email)}
              required
              placeholder="name@school.com"
              className={inputStyle}
            />
            {fieldErrors.email && (
              <p className="text-xs font-medium text-destructive">{fieldErrors.email}</p>
            )}
          </div>

          {fullPage && (
            <>
              <div className="grid gap-1.5">
                <label htmlFor="new-staff-phone" className="text-sm font-semibold">
                  Phone number (optional)
                </label>
                <input
                  id="new-staff-phone"
                  type="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  maxLength={30}
                  placeholder="e.g. +91 98765 43210"
                  className={inputStyle}
                />
              </div>

              <div className="grid gap-1.5">
                <label htmlFor="new-staff-joining" className="text-sm font-semibold">
                  Joining date
                </label>
                <input
                  id="new-staff-joining"
                  type="date"
                  value={joiningDate}
                  onChange={(event) => setJoiningDate(event.target.value)}
                  className={inputStyle}
                />
              </div>
            </>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <div className="border-b border-border pb-2">
          <h2 className="text-sm font-bold tracking-wide uppercase text-muted-foreground">
            Employment &amp; department
          </h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

          {fullPage && (
            <>
              <div className="grid gap-1.5">
                <label htmlFor="new-staff-type" className="text-sm font-semibold">
                  Employment type
                </label>
                <select
                  id="new-staff-type"
                  value={employmentType}
                  onChange={(event) => setEmploymentType(event.target.value)}
                  className={inputStyle}
                >
                  <option value="full_time">Full-time</option>
                  <option value="part_time">Part-time</option>
                  <option value="contract">Contract</option>
                </select>
              </div>

              <div className="grid gap-1.5 sm:col-span-2 lg:col-span-3">
                <label htmlFor="new-staff-qual" className="text-sm font-semibold">
                  Qualification &amp; specialization (optional)
                </label>
                <input
                  id="new-staff-qual"
                  value={qualification}
                  onChange={(event) => setQualification(event.target.value)}
                  maxLength={200}
                  placeholder="e.g. M.Sc. Physics, B.Ed."
                  className={inputStyle}
                />
              </div>
            </>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <div className="border-b border-border pb-2">
          <h2 className="text-sm font-bold tracking-wide uppercase text-muted-foreground">
            Account &amp; role grants
          </h2>
        </div>

        <div className="grid gap-1.5 sm:max-w-md">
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

        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Roles</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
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
      </section>

      {fullPage && (
        <section className="space-y-4">
          <div className="border-b border-border pb-2">
            <h2 className="text-sm font-bold tracking-wide uppercase text-muted-foreground">
              Address &amp; notes
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <label htmlFor="new-staff-address" className="text-sm font-semibold">
                Residential address (optional)
              </label>
              <textarea
                id="new-staff-address"
                rows={3}
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                maxLength={300}
                placeholder="Street, city, postal code"
                className="w-full rounded-lg border border-input bg-card p-3 text-base font-normal text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>

            <div className="grid gap-1.5">
              <label htmlFor="new-staff-notes" className="text-sm font-semibold">
                Administrative notes (optional)
              </label>
              <textarea
                id="new-staff-notes"
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={500}
                placeholder="Additional onboarding or shift notes"
                className="w-full rounded-lg border border-input bg-card p-3 text-base font-normal text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              />
            </div>
          </div>
        </section>
      )}

      <div className="mt-2 flex flex-wrap justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Creating…" : "Create staff member"}
        </Button>
      </div>
    </form>
  );
}

export function AddStaffDialog({
  open,
  onClose,
  token,
  onCreated,
  requireStaffProfile = true,
  title = "Add staff member",
}) {
  if (!open) return null;

  return (
    <ModalDialog
      title={title}
      description="Create a sign-in account, staff profile, and initial role grants."
      onClose={onClose}
    >
      <AddStaffForm
        token={token}
        requireStaffProfile={requireStaffProfile}
        onCancel={onClose}
        onCreated={(user) => {
          onCreated(user);
          onClose();
        }}
      />
    </ModalDialog>
  );
}
