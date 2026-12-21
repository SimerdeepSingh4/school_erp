import { useState } from "react";
import { apiRequest } from "@/api/client.js";
const inputClassName = "h-11 rounded-md border border-input bg-background px-3 font-normal";

export function AdmissionFormFields({ disabled = false, walkIn = false, intakes = [] }) {
  const [publicOptions, setOptions] = useState([]);
  const [choice, setChoice] = useState("");
  const [error, setError] = useState("");
  const choices = walkIn ? intakes : publicOptions;
  const selected = choices.find((row) => JSON.stringify([row.session, row.class]) === choice);
  return (
    <>
      {!walkIn && (
        <label className="grid gap-2 font-semibold">
          School code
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

      <label className="grid gap-2 font-semibold">
        Student full name
        <input
          className={inputClassName}
          name="studentName"
          autoComplete="name"
          required
          disabled={disabled}
        />
      </label>

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="grid gap-2 font-semibold">Student mobile <span className="font-normal text-muted-foreground">Optional</span>
          <input className={inputClassName} name="studentMobile" type="tel" autoComplete="tel" disabled={disabled} />
        </label>
        <label className="grid gap-2 font-semibold">Student email <span className="font-normal text-muted-foreground">Optional</span>
          <input className={inputClassName} name="studentEmail" type="email" autoComplete="email" disabled={disabled} />
        </label>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="grid gap-2 font-semibold">
          Date of birth
          <input
            className={inputClassName}
            name="dateOfBirth"
            type="date"
            max={new Date().toISOString().slice(0, 10)}
            required
            disabled={disabled}
          />
        </label>

        <label className="grid gap-2 font-semibold">
          Gender
          <select className={inputClassName} name="gender" defaultValue="" required disabled={disabled}>
            <option value="" disabled>
              Select gender
            </option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
            <option value="prefer-not-to-say">Prefer not to say</option>
          </select>
        </label>
      </div>

      <section className="grid gap-3 rounded-lg border p-3 sm:col-span-2">
        <h3 className="font-semibold">Parent details <span className="font-normal text-muted-foreground">Optional</span></h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm">Father name<input className={inputClassName} name="fatherName" disabled={disabled} /></label>
          <label className="grid gap-1 text-sm">Father phone<input className={inputClassName} name="fatherPhone" type="tel" disabled={disabled} /></label>
          <label className="grid gap-1 text-sm">Father occupation<input className={inputClassName} name="fatherOccupation" disabled={disabled} /></label>
          <label className="grid gap-1 text-sm">Mother name<input className={inputClassName} name="motherName" disabled={disabled} /></label>
          <label className="grid gap-1 text-sm">Mother phone<input className={inputClassName} name="motherPhone" type="tel" disabled={disabled} /></label>
          <label className="grid gap-1 text-sm">Mother occupation<input className={inputClassName} name="motherOccupation" disabled={disabled} /></label>
        </div>
      </section>

      {error && <p role="alert">{error}</p>}
      {choices.length ? (
        <label className="grid gap-2 font-semibold">
          Intake session and class
          <select
            required
            disabled={disabled}
            className={inputClassName}
            value={choice}
            onChange={(e) => setChoice(e.target.value)}
          >
            <option value="">Choose a session and class</option>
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
          {selected && (
            <span>
              Documents · {selected.required_documents || "None"} ·{" "}
              {selected.payment_required ? "Payment required" : "No payment required"} ·{" "}
              {selected.test_required ? "Test required" : "No test required"}
            </span>
          )}
        </label>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          <label className="grid gap-2 font-semibold">
            Applying for class
            <input
              className={inputClassName}
              name="applyingClass"
              placeholder="e.g. Class 6"
              required
              disabled={disabled}
            />
          </label>

          <label className="grid gap-2 font-semibold">
            Academic session
            <input
              className={inputClassName}
              name="academicSession"
              placeholder="e.g. 2026-27"
              required
              disabled={disabled}
            />
          </label>
        </div>
      )}

      <label className="grid gap-2 font-semibold">
        Guardian full name
        <input
          className={inputClassName}
          name="guardianName"
          autoComplete="name"
          required
          disabled={disabled}
        />
      </label>

      <label className="grid gap-2 font-semibold">
        Guardian relationship
        <input
          className={inputClassName}
          name="guardianRelationship"
          placeholder="e.g. Father, Mother, Guardian"
          required
          disabled={disabled}
        />
      </label>

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="grid gap-2 font-semibold">
          Guardian email
          <input
            className={inputClassName}
            name="guardianEmail"
            type="email"
            autoComplete="email"
            disabled={disabled}
          />
        </label>

        <label className="grid gap-2 font-semibold">
          Guardian phone
          <input
            className={inputClassName}
            name="guardianPhone"
            type="tel"
            autoComplete="tel"
            required
            disabled={disabled}
          />
        </label>
      </div>
      <label className="grid gap-2 font-semibold">Guardian occupation <span className="font-normal text-muted-foreground">Optional</span>
        <input className={inputClassName} name="guardianOccupation" disabled={disabled} />
      </label>

      <label className="grid gap-2 font-semibold">
        Address
        <textarea
          className="min-h-24 rounded-md border border-input bg-background px-3 py-2 font-normal"
          name="address"
          autoComplete="street-address"
          required
          disabled={disabled}
        />
      </label>

      <label className="grid gap-2 font-semibold">Permanent address <span className="font-normal text-muted-foreground">Optional; leave blank if same as current address</span>
        <textarea className="min-h-20 rounded-md border border-input bg-background px-3 py-2 font-normal" name="permanentAddress" disabled={disabled} />
      </label>

      <label className="grid gap-2 font-semibold">Previous school <span className="font-normal text-muted-foreground">Optional</span>
        <input className={inputClassName} name="previousSchool" disabled={disabled} />
      </label>

      <label className="grid gap-2 font-semibold">
        Additional notes
        <textarea
          className="min-h-20 rounded-md border border-input bg-background px-3 py-2 font-normal"
          name="notes"
          disabled={disabled}
        />
      </label>
    </>
  );
}
