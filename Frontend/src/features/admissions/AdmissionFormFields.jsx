import { useState } from "react";
import { apiRequest } from "@/api/client.js";

const inputClassName =
  "h-10 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-normal text-[#15264B] placeholder:text-[#7a8f8f] transition-colors focus:border-[#1769E8] focus:ring-2 focus:ring-[#1769E8]/15 focus:outline-none disabled:bg-[#f1f5f5] disabled:opacity-65";
const textareaClassName =
  "min-h-20 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-sm font-normal text-[#15264B] placeholder:text-[#7a8f8f] transition-colors focus:border-[#1769E8] focus:ring-2 focus:ring-[#1769E8]/15 focus:outline-none disabled:bg-[#f1f5f5] disabled:opacity-65";

function FieldLabel({ children, optional = false, required = false }) {
  return (
    <span className="flex items-center justify-between gap-2 text-xs font-bold tracking-wide text-[#1769E8] uppercase">
      <span>
        {children}
        {required && <span className="ml-0.5 text-[#E5484D]">*</span>}
      </span>
      {optional && (
        <span className="rounded bg-[#EAF2FF] px-1.5 py-0.5 text-[10px] font-semibold tracking-normal text-[#64748B] normal-case">
          Optional
        </span>
      )}
    </span>
  );
}

export function AdmissionFormFields({ disabled = false, walkIn = false, intakes = [] }) {
  const [publicOptions, setOptions] = useState([]);
  const [choice, setChoice] = useState("");
  const [error, setError] = useState("");
  const choices = walkIn ? intakes : publicOptions;
  const selected = choices.find((row) => JSON.stringify([row.session, row.class]) === choice);
  return (
    <div className="space-y-4 sm:col-span-2">
      {/* Section 1: Student Details */}
      <section className="rounded-xl border border-[#E2E8F0] border-t-[3px] border-t-[#1769E8] bg-[#F8FAFC] p-4">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#e2ecec] pb-2">
          <h3 className="text-xs font-extrabold tracking-wider text-[#1769E8] uppercase">
            Student Information
          </h3>
          <span className="text-[11px] font-medium text-[#64748B]">Required fields marked *</span>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {!walkIn && (
            <label className="grid gap-1.5">
              <FieldLabel required>School code</FieldLabel>
              <input
                className={inputClassName}
                name="schoolCode"
                onChange={() => {
                  setOptions([]);
                  setChoice("");
                }}
                onBlur={async (e) => {
                  const field = e.currentTarget;
                  const schoolCode = field.value;
                  if (!schoolCode.trim()) return;
                  try {
                    const result = await apiRequest("/api/v1/admissions/public/intakes", {
                      method: "POST",
                      body: JSON.stringify({ schoolCode }),
                    });
                    if (field.value === schoolCode) {
                      setOptions(result.intakes);
                      setError("");
                    }
                  } catch (err) {
                    setError(err.message);
                  }
                }}
                placeholder="e.g. SCH001"
                autoCapitalize="characters"
                spellCheck={false}
                required
                disabled={disabled}
              />
            </label>
          )}

          <label className={`grid gap-1.5 ${walkIn ? "sm:col-span-2 lg:col-span-1" : ""}`}>
            <FieldLabel required>Student full name</FieldLabel>
            <input
              className={inputClassName}
              name="studentName"
              placeholder="Enter full name"
              autoComplete="name"
              required
              disabled={disabled}
            />
          </label>

          <label className="grid gap-1.5">
            <FieldLabel optional>Student mobile</FieldLabel>
            <input
              className={inputClassName}
              name="studentMobile"
              type="tel"
              placeholder="10-digit number"
              autoComplete="tel"
              disabled={disabled}
            />
          </label>

          <label className="grid gap-1.5">
            <FieldLabel optional>Student email</FieldLabel>
            <input
              className={inputClassName}
              name="studentEmail"
              type="email"
              placeholder="name@example.com"
              autoComplete="email"
              disabled={disabled}
            />
          </label>

          <label className="grid gap-1.5">
            <FieldLabel required>Date of birth</FieldLabel>
            <input
              className={inputClassName}
              name="dateOfBirth"
              type="date"
              max={new Date().toISOString().slice(0, 10)}
              required
              disabled={disabled}
            />
          </label>

          <label className="grid gap-1.5">
            <FieldLabel required>Gender</FieldLabel>
            <select
              className={inputClassName}
              name="gender"
              defaultValue=""
              required
              disabled={disabled}
            >
              <option value="" disabled>
                Select gender
              </option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
              <option value="prefer-not-to-say">Prefer not to say</option>
            </select>
          </label>

          {!choices.length ? (
            <>
              <label className="grid gap-1.5">
                <FieldLabel required>Applying for class</FieldLabel>
                <input
                  className={inputClassName}
                  name="applyingClass"
                  placeholder="e.g. Class 6"
                  required
                  disabled={disabled}
                />
              </label>

              <label className="grid gap-1.5 sm:col-span-2 lg:col-span-1">
                <FieldLabel required>Academic session</FieldLabel>
                <input
                  className={inputClassName}
                  name="academicSession"
                  placeholder="e.g. 2026-27"
                  required
                  disabled={disabled}
                />
              </label>
            </>
          ) : (
            <label className="grid gap-1.5">
              <FieldLabel required>Intake session &amp; class</FieldLabel>
              <select
                required
                disabled={disabled}
                className={inputClassName}
                value={choice}
                onChange={(e) => setChoice(e.target.value)}
              >
                <option value="">Choose session &amp; class</option>
                {choices.map((row) => (
                  <option
                    key={JSON.stringify([row.session, row.class])}
                    value={JSON.stringify([row.session, row.class])}
                  >
                    {row.session} · {row.class}
                  </option>
                ))}
              </select>
              <input type="hidden" name="applyingClass" value={selected?.class || ""} />
              <input type="hidden" name="academicSession" value={selected?.session || ""} />
            </label>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-[#E5484D]/35 bg-[#fcebef] px-3 py-2 text-xs font-semibold text-[#E5484D]">
            {error}
          </p>
        )}

        {selected && (
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-[#E2E8F0] bg-white px-2.5 py-1 font-semibold text-[#1769E8]">
              Documents: {selected.required_documents || "None"}
            </span>
            <span className="rounded-full border border-[#e5d292] bg-[#fff6dc] px-2.5 py-1 font-semibold text-[#C97A00]">
              {selected.payment_required ? "Payment required" : "No payment required"}
            </span>
            <span className="rounded-full border border-[#c2d5e3] bg-[#e8f0f6] px-2.5 py-1 font-semibold text-[#0B1F49]">
              {selected.test_required ? "Entrance test required" : "No entrance test"}
            </span>
          </div>
        )}
      </section>

      {/* Section 2: Parent Details */}
      <section className="rounded-xl border border-[#E2E8F0] border-t-[3px] border-t-[#F08A16] bg-white p-4">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#edf1f1] pb-2">
          <h3 className="text-xs font-extrabold tracking-wider text-[#C97A00] uppercase">
            Parent Details
          </h3>
          <span className="rounded bg-[#fff6dc] px-2 py-0.5 text-[10px] font-bold text-[#C97A00]">
            Optional
          </span>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <label className="grid gap-1.5">
            <span className="text-xs font-semibold text-[#64748B]">Father name</span>
            <input className={inputClassName} name="fatherName" placeholder="Full name" disabled={disabled} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-semibold text-[#64748B]">Father phone</span>
            <input className={inputClassName} name="fatherPhone" type="tel" placeholder="10-digit number" disabled={disabled} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-semibold text-[#64748B]">Father occupation</span>
            <input className={inputClassName} name="fatherOccupation" placeholder="e.g. Business" disabled={disabled} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-semibold text-[#64748B]">Mother name</span>
            <input className={inputClassName} name="motherName" placeholder="Full name" disabled={disabled} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-semibold text-[#64748B]">Mother phone</span>
            <input className={inputClassName} name="motherPhone" type="tel" placeholder="10-digit number" disabled={disabled} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-semibold text-[#64748B]">Mother occupation</span>
            <input className={inputClassName} name="motherOccupation" placeholder="e.g. Homemaker" disabled={disabled} />
          </label>
        </div>
      </section>

      {/* Section 3: Guardian & Contact */}
      <section className="rounded-xl border border-[#E2E8F0] border-t-[3px] border-t-[#08A66C] bg-[#F8FAFC] p-4">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#e2ecec] pb-2">
          <h3 className="text-xs font-extrabold tracking-wider text-[#08A66C] uppercase">
            Primary Guardian &amp; Contact
          </h3>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <label className="grid gap-1.5">
            <FieldLabel required>Guardian full name</FieldLabel>
            <input
              className={inputClassName}
              name="guardianName"
              placeholder="Primary contact name"
              autoComplete="name"
              required
              disabled={disabled}
            />
          </label>
          <label className="grid gap-1.5">
            <FieldLabel required>Relationship</FieldLabel>
            <input
              className={inputClassName}
              name="guardianRelationship"
              placeholder="Father, Mother, Guardian"
              required
              disabled={disabled}
            />
          </label>
          <label className="grid gap-1.5">
            <FieldLabel required>Guardian phone</FieldLabel>
            <input
              className={inputClassName}
              name="guardianPhone"
              type="tel"
              placeholder="10-digit number"
              autoComplete="tel"
              required
              disabled={disabled}
            />
          </label>
          <label className="grid gap-1.5">
            <FieldLabel optional>Guardian email</FieldLabel>
            <input
              className={inputClassName}
              name="guardianEmail"
              type="email"
              placeholder="name@example.com"
              autoComplete="email"
              disabled={disabled}
            />
          </label>
          <label className="grid gap-1.5 sm:col-span-2 lg:col-span-2">
            <FieldLabel optional>Guardian occupation</FieldLabel>
            <input
              className={inputClassName}
              name="guardianOccupation"
              placeholder="e.g. Service, Business"
              disabled={disabled}
            />
          </label>
        </div>
      </section>

      {/* Section 4: Address & Previous School */}
      <section className="rounded-xl border border-[#E2E8F0] border-t-[3px] border-t-[#0B1F49] bg-white p-4">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#edf1f1] pb-2">
          <h3 className="text-xs font-extrabold tracking-wider text-[#0B1F49] uppercase">
            Address &amp; Additional Information
          </h3>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <label className="grid gap-1.5">
            <FieldLabel required>Current address</FieldLabel>
            <textarea
              className={textareaClassName}
              name="address"
              placeholder="House no., street, area, city, PIN"
              autoComplete="street-address"
              required
              disabled={disabled}
            />
          </label>
          <label className="grid gap-1.5">
            <FieldLabel optional>Permanent address</FieldLabel>
            <textarea
              className={textareaClassName}
              name="permanentAddress"
              placeholder="Leave blank if same as current address"
              disabled={disabled}
            />
          </label>
          <label className="grid gap-1.5">
            <FieldLabel optional>Previous school</FieldLabel>
            <input
              className={inputClassName}
              name="previousSchool"
              placeholder="Last attended school name"
              disabled={disabled}
            />
          </label>
          <label className="grid gap-1.5">
            <FieldLabel optional>Additional notes</FieldLabel>
            <textarea
              className={textareaClassName}
              name="notes"
              placeholder="Any remarks or special request"
              disabled={disabled}
            />
          </label>
        </div>
      </section>
    </div>
  );
}
