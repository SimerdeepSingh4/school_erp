const inputClassName =
  "h-11 rounded-md border border-input bg-background px-3 font-normal";

export function AdmissionFormFields({ disabled = false }) {
  return (
    <>
      <label className="grid gap-2 font-semibold">
        School code
        <input
          className={inputClassName}
          name="schoolCode"
          placeholder="e.g. SCH001"
          autoCapitalize="characters"
          spellCheck={false}
          required
          disabled={disabled}
        />
      </label>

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
      </div>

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