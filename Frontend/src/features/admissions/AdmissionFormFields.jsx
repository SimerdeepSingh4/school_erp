import { useState } from "react";
import { apiRequest } from "@/api/client.js";

const inputClassName =
  "h-10 w-full rounded-lg border border-[#b9cfcf] bg-white px-3 text-sm font-normal text-[#142020] placeholder:text-[#7a8f8f] transition-colors focus:border-[#057878] focus:ring-2 focus:ring-[#057878]/15 focus:outline-none disabled:bg-[#f1f5f5] disabled:opacity-65";
const textareaClassName =
  "min-h-20 w-full rounded-lg border border-[#b9cfcf] bg-white px-3 py-2 text-sm font-normal text-[#142020] placeholder:text-[#7a8f8f] transition-colors focus:border-[#057878] focus:ring-2 focus:ring-[#057878]/15 focus:outline-none disabled:bg-[#f1f5f5] disabled:opacity-65";

function FieldLabel({ children, optional = false, required = false }) {
  return (
    <span className="flex items-center justify-between gap-2 text-xs font-bold tracking-wide text-[#057878] uppercase">
      <span>
        {children}
        {required && <span className="ml-0.5 text-[#B0435F]">*</span>}
      </span>
      {optional && (
        <span className="rounded bg-[#e4f2f2] px-1.5 py-0.5 text-[10px] font-semibold tracking-normal text-[#4c5e5e] normal-case">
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
      <section className="rounded-xl border border-[#d5e0e0] border-t-[3px] border-t-[#057878] bg-[#f8fbfb] p-4">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#e2ecec] pb-2">
          <h3 className="text-xs font-extrabold tracking-wider text-[#057878] uppercase">
            Student Information
          </h3>
          <span className="text-[11px] font-medium text-[#4c5e5e]">Required fields marked *</span>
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
          <p role="alert" className="mt-3 rounded-lg border border-[#B0435F]/35 bg-[#fcebef] px-3 py-2 text-xs font-semibold text-[#8F2D3E]">
            {error}
          </p>
        )}

        {selected && (
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-[#d5e0e0] bg-white px-2.5 py-1 font-semibold text-[#057878]">
              Documents: {selected.required_documents || "None"}
            </span>
            <span className="rounded-full border border-[#e5d292] bg-[#fff6dc] px-2.5 py-1 font-semibold text-[#8F6800]">
              {selected.payment_required ? "Payment required" : "No payment required"}
            </span>
            <span className="rounded-full border border-[#c2d5e3] bg-[#e8f0f6] px-2.5 py-1 font-semibold text-[#1E4D6B]">
              {selected.test_required ? "Entrance test required" : "No entrance test"}
            </span>
          </div>
        )}
      </section>

      {/* Section 2: Parent Details */}
      <section className="rounded-xl border border-[#d5e0e0] border-t-[3px] border-t-[#B8860B] bg-white p-4">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#edf1f1] pb-2">
          <h3 className="text-xs font-extrabold tracking-wider text-[#8F6800] uppercase">
            Parent Details
          </h3>
          <span className="rounded bg-[#fff6dc] px-2 py-0.5 text-[10px] font-bold text-[#8F6800]">
            Optional
          </span>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <label className="grid gap-1.5">
            <span className="text-xs font-semibold text-[#4c5e5e]">Father name</span>
            <input className={inputClassName} name="fatherName" placeholder="Full name" disabled={disabled} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-semibold text-[#4c5e5e]">Father phone</span>
            <input className={inputClassName} name="fatherPhone" type="tel" placeholder="10-digit number" disabled={disabled} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-semibold text-[#4c5e5e]">Father occupation</span>
            <input className={inputClassName} name="fatherOccupation" placeholder="e.g. Business" disabled={disabled} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-semibold text-[#4c5e5e]">Mother name</span>
            <input className={inputClassName} name="motherName" placeholder="Full name" disabled={disabled} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-semibold text-[#4c5e5e]">Mother phone</span>
            <input className={inputClassName} name="motherPhone" type="tel" placeholder="10-digit number" disabled={disabled} />
          </label>
          <label className="grid gap-1.5">
            <span className="text-xs font-semibold text-[#4c5e5e]">Mother occupation</span>
            <input className={inputClassName} name="motherOccupation" placeholder="e.g. Homemaker" disabled={disabled} />
          </label>
        </div>
      </section>

      {/* Section 3: Guardian & Contact */}
      <section className="rounded-xl border border-[#d5e0e0] border-t-[3px] border-t-[#1B6B4F] bg-[#f8fbfb] p-4">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#e2ecec] pb-2">
          <h3 className="text-xs font-extrabold tracking-wider text-[#1B6B4F] uppercase">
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
      <section className="rounded-xl border border-[#d5e0e0] border-t-[3px] border-t-[#1E4D6B] bg-white p-4">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#edf1f1] pb-2">
          <h3 className="text-xs font-extrabold tracking-wider text-[#1E4D6B] uppercase">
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
