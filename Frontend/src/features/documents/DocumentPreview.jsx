import { useRef } from "react";

function initialsOf(name) {
  return (
    String(name || "S")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0] || "")
      .join("")
      .toUpperCase() || "S"
  );
}

function interpolateTemplate(text, vars = {}) {
  return String(text || "").replace(/\{(\w+)\}/g, (_match, key) =>
    vars[key] !== undefined && vars[key] !== null && vars[key] !== ""
      ? String(vars[key])
      : "—",
  );
}

function BarcodeStrip({ value, color = "#141533", height = 24 }) {
  const str = String(value || "STD-000");
  const bars = [];
  let seed = 0;
  for (let i = 0; i < str.length; i += 1) {
    seed = (seed * 31 + str.charCodeAt(i)) % 1000003;
  }
  let x = 0;
  for (let i = 0; i < 42; i += 1) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const width = (seed % 3) + 1;
    if (i % 2 === 0) {
      bars.push(<rect key={i} x={x} y={0} width={width} height={height} fill={color} />);
    }
    x += width + 1.2;
  }
  return (
    <svg
      viewBox={`0 0 ${Math.max(x, 60)} ${height}`}
      className="w-full max-w-[140px]"
      style={{ height }}
      aria-hidden="true"
    >
      {bars}
    </svg>
  );
}

function SchoolHeader({ branding, showLogo, title, subtitle }) {
  const contactLine = [branding.phone, branding.email, branding.website].filter(Boolean).join(" · ");
  return (
    <div
      className="flex items-center gap-4 border-b-2 pb-3"
      style={{ borderColor: branding.primaryColor }}
    >
      {showLogo && (
        <div
          className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-white"
          style={{ borderColor: `${branding.primaryColor}33` }}
        >
          {branding.logoDataUrl ? (
            <img
              src={branding.logoDataUrl}
              alt="School logo"
              className="size-full object-contain p-1"
            />
          ) : (
            <span
              className="text-lg font-extrabold tracking-tight"
              style={{ color: branding.primaryColor }}
            >
              {initialsOf(branding.schoolName)}
            </span>
          )}
        </div>
      )}
      <div className="min-w-0 flex-1 text-center">
        <h2
          className="text-xl font-extrabold uppercase tracking-wide leading-tight"
          style={{ color: branding.primaryColor }}
        >
          {branding.schoolName || "School Name"}
        </h2>
        {branding.tagline && (
          <p className="mt-0.5 text-xs font-medium italic text-slate-600">{branding.tagline}</p>
        )}
        {branding.address && (
          <p className="mt-0.5 text-[11px] text-slate-600">{branding.address}</p>
        )}
        {(contactLine || branding.affiliationCode) && (
          <p className="mt-0.5 text-[10px] text-slate-500">
            {[
              branding.affiliationCode ? `Code/Aff: ${branding.affiliationCode}` : "",
              contactLine,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </div>
      {showLogo && <div className="hidden size-16 shrink-0 sm:block" aria-hidden="true" />}
      {(title || subtitle) && <span className="sr-only">{title} {subtitle}</span>}
    </div>
  );
}

function SignatureRow({ branding, showController = false, showClassTeacher = true }) {
  return (
    <div className="mt-8 grid grid-cols-3 items-end gap-6 pt-4 text-center text-[11px] text-slate-700">
      <div>
        {showClassTeacher ? (
          <>
            <div className="mx-auto mb-1 h-9 w-32 border-b border-slate-400" />
            <p className="font-semibold">{branding.classTeacherTitle || "Class Teacher"}</p>
          </>
        ) : (
          <>
            <div className="mx-auto flex size-14 items-center justify-center rounded-full border border-dashed border-slate-400 text-[8px] font-semibold uppercase tracking-wide text-slate-400">
              {branding.stampText || "SEAL"}
            </div>
          </>
        )}
      </div>
      <div>
        {showController ? (
          <>
            <div className="mx-auto mb-1 flex h-9 w-32 items-end justify-center border-b border-slate-400 pb-0.5">
              {branding.controllerSignatureDataUrl && (
                <img
                  src={branding.controllerSignatureDataUrl}
                  alt="Controller signature"
                  className="max-h-8 max-w-full object-contain"
                />
              )}
            </div>
            <p className="font-semibold">{branding.controllerTitle || "Controller of Examinations"}</p>
          </>
        ) : (
          <div className="mx-auto flex size-14 items-center justify-center rounded-full border border-dashed border-slate-400 text-[8px] font-semibold uppercase tracking-wide text-slate-400">
            {branding.stampText || "SEAL"}
          </div>
        )}
      </div>
      <div>
        <div className="mx-auto mb-1 flex h-9 w-32 items-end justify-center border-b border-slate-400 pb-0.5">
          {branding.principalSignatureDataUrl && (
            <img
              src={branding.principalSignatureDataUrl}
              alt="Principal signature"
              className="max-h-8 max-w-full object-contain"
            />
          )}
        </div>
        <p className="font-semibold">{branding.principalTitle || "Principal"}</p>
        {branding.principalName && branding.principalName !== branding.principalTitle && (
          <p className="text-[10px] text-slate-500">{branding.principalName}</p>
        )}
      </div>
    </div>
  );
}

export function ReportCardDoc({ student, config, issueDate }) {
  const { branding, gradingScale, templates } = config;
  const tpl = templates.report_card || {};
  const preset = tpl.stylePreset || "classic";
  const exam = student?.examResult;
  const subjects = exam?.subjects || [];
  const frameClass =
    preset === "formal"
      ? "border-4 border-double bg-white"
      : preset === "playful"
        ? "rounded-2xl border-4 bg-white"
        : preset === "warm"
          ? "border-2 bg-[#fdf8f0]"
          : "border-2 bg-white";

  return (
    <div
      className={`relative overflow-hidden rounded-lg p-6 text-slate-900 shadow-sm print:rounded-none print:shadow-none ${frameClass}`}
      style={{ borderColor: preset === "playful" ? branding.accentColor : branding.primaryColor }}
    >
      {tpl.showWatermark && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.04]">
          <span
            className="rotate-[-28deg] text-6xl font-black uppercase tracking-widest"
            style={{ color: branding.primaryColor }}
          >
            {branding.schoolName}
          </span>
        </div>
      )}
      <div className="relative z-10 space-y-4">
        <SchoolHeader branding={branding} showLogo={tpl.showLogo} />

        <div
          className="rounded-md px-3 py-2 text-center text-white"
          style={{ backgroundColor: branding.primaryColor }}
        >
          <h3 className="text-sm font-bold uppercase tracking-widest">{tpl.title || "Progress Report Card"}</h3>
          <p className="text-[11px] opacity-85">
            {[tpl.subtitle, exam?.examTitle, student?.sessionName].filter(Boolean).join(" · ")}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 rounded-md border border-slate-200 bg-slate-50/70 p-3 text-xs">
          <p><span className="font-semibold text-slate-500">Student Name:</span> <b className="text-slate-900">{student.fullName}</b></p>
          <p><span className="font-semibold text-slate-500">Admission No.:</span> <b className="tabular-nums">{student.admissionNumber}</b></p>
          <p><span className="font-semibold text-slate-500">Class / Section:</span> <b>{student.className} - {student.sectionName}</b></p>
          <p><span className="font-semibold text-slate-500">Date of Birth:</span> <b>{student.dateOfBirth || "—"}</b></p>
          <p><span className="font-semibold text-slate-500">Father / Guardian:</span> <b>{student.guardianName || "—"}</b></p>
          <p><span className="font-semibold text-slate-500">Academic Session:</span> <b>{student.sessionName}</b></p>
        </div>

        <div className="overflow-hidden rounded-md border border-slate-300">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr style={{ backgroundColor: `${branding.accentColor}18`, color: branding.primaryColor }}>
                <th className="border-b border-r border-slate-300 px-3 py-2 text-left font-bold">Subject</th>
                <th className="border-b border-r border-slate-300 px-2 py-2 text-center font-bold">Max Marks</th>
                <th className="border-b border-r border-slate-300 px-2 py-2 text-center font-bold">Pass Marks</th>
                <th className="border-b border-r border-slate-300 px-2 py-2 text-center font-bold">Obtained</th>
                <th className="border-b border-r border-slate-300 px-2 py-2 text-center font-bold">Grade</th>
                {tpl.showGradePoint && (
                  <th className="border-b border-r border-slate-300 px-2 py-2 text-center font-bold">GP</th>
                )}
                {tpl.showRemarks && (
                  <th className="border-b border-slate-300 px-3 py-2 text-left font-bold">Remarks</th>
                )}
              </tr>
            </thead>
            <tbody>
              {subjects.length ? (
                subjects.map((sub) => (
                  <tr key={sub.subjectId} className="border-b border-slate-200 last:border-b-0">
                    <td className="border-r border-slate-200 px-3 py-1.5 font-medium">{sub.subjectName}</td>
                    <td className="border-r border-slate-200 px-2 py-1.5 text-center tabular-nums">{sub.maxMarks}</td>
                    <td className="border-r border-slate-200 px-2 py-1.5 text-center tabular-nums">{sub.passingMarks}</td>
                    <td className="border-r border-slate-200 px-2 py-1.5 text-center font-semibold tabular-nums">
                      {sub.isAbsent ? "AB" : sub.marksObtained ?? "—"}
                    </td>
                    <td className="border-r border-slate-200 px-2 py-1.5 text-center font-bold">{sub.grade}</td>
                    {tpl.showGradePoint && (
                      <td className="border-r border-slate-200 px-2 py-1.5 text-center tabular-nums">
                        {sub.gradePoint ?? "—"}
                      </td>
                    )}
                    {tpl.showRemarks && (
                      <td className="px-3 py-1.5 text-slate-600">{sub.remark || "—"}</td>
                    )}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={tpl.showGradePoint ? (tpl.showRemarks ? 7 : 6) : 5} className="px-3 py-4 text-center text-slate-500">
                    Select an exam with recorded marks to populate subject scores.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-3 gap-3 text-xs">
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-[10px] font-semibold uppercase text-slate-500">Total Marks</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums">
              {exam?.totalMax ? `${exam.totalObtained} / ${exam.totalMax}` : "—"}
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-[10px] font-semibold uppercase text-slate-500">Percentage / Grade</p>
            <p className="mt-0.5 text-sm font-bold tabular-nums">
              {exam?.percent !== null && exam?.percent !== undefined ? `${exam.percent}% (${exam.grade})` : "—"}
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-[10px] font-semibold uppercase text-slate-500">
              {tpl.showResultStatus ? "Result Status" : "Date Issued"}
            </p>
            <p className="mt-0.5 text-sm font-bold" style={{ color: branding.accentColor }}>
              {tpl.showResultStatus ? exam?.resultStatus || "PENDING" : issueDate}
            </p>
          </div>
        </div>

        {tpl.showAttendance && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-xs">
            <span>
              <b>Attendance Summary:</b>{" "}
              {student.attendance?.total
                ? `${student.attendance.present} present / ${student.attendance.total} school days (${student.attendance.percent}%)`
                : "No attendance recorded for this session"}
            </span>
            <span className="text-slate-500">Issue Date: {issueDate}</span>
          </div>
        )}

        {tpl.showGradingScale && gradingScale?.length > 0 && (
          <div className="rounded-md border border-slate-200 p-2">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              Grading Scale Reference
            </p>
            <div className="flex flex-wrap gap-1.5 text-[10px]">
              {gradingScale.map((b) => (
                <span key={b.grade} className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 tabular-nums">
                  <b>{b.grade}</b>: {b.minPercent}–{b.maxPercent}%{b.remark ? ` (${b.remark})` : ""}
                </span>
              ))}
            </div>
          </div>
        )}

        <SignatureRow branding={branding} showController showClassTeacher />

        {tpl.footerNote && (
          <p className="border-t border-slate-200 pt-2 text-center text-[10px] italic text-slate-500">
            {tpl.footerNote}
          </p>
        )}
      </div>
    </div>
  );
}

export function TransferCertDoc({ student, config, issueDate, index = 1, reason, conduct }) {
  const { branding, templates } = config;
  const tpl = templates.transfer || {};
  const year = String(issueDate || "").slice(0, 4) || new Date().getFullYear();
  const certNumber = `${tpl.numberPrefix || "TC"}-${year}-${String(index).padStart(4, "0")}`;
  const body = interpolateTemplate(tpl.bodyText, {
    studentName: student.fullName,
    admissionNumber: student.admissionNumber,
    guardianName: student.guardianName,
    motherName: student.motherName || "—",
    className: student.className,
    sectionName: student.sectionName,
    sessionName: student.sessionName,
    dob: student.dateOfBirth,
    issueDate,
    reason: reason || tpl.defaultReason || "Parent's request",
    conduct: conduct || tpl.defaultConduct || "Good",
  });

  const rows = [
    ["1. Name of the Student", student.fullName],
    ["2. Father's / Guardian's Name", student.guardianName],
    ["3. Mother's Name", student.motherName || "—"],
    ["4. Admission Number", student.admissionNumber],
    ["5. Date of Birth (as per records)", student.dateOfBirth || "—"],
    ["6. Date of Admission", student.admissionDate || "—"],
    ["7. Class & Section Last Studied", `${student.className} - Section ${student.sectionName}`],
    ["8. Academic Session", student.sessionName],
    ["9. General Conduct & Character", conduct || tpl.defaultConduct || "Good"],
    ["10. Reason for Leaving School", reason || tpl.defaultReason || "Parent's transfer / personal request"],
    ["11. Date of Issue of Certificate", issueDate],
  ];

  return (
    <div
      className="relative overflow-hidden rounded-lg border-4 border-double bg-white p-7 text-slate-900 shadow-sm print:rounded-none print:shadow-none"
      style={{ borderColor: branding.primaryColor }}
    >
      {tpl.showWatermark && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.04]">
          <span
            className="rotate-[-28deg] text-6xl font-black uppercase tracking-widest"
            style={{ color: branding.primaryColor }}
          >
            {branding.schoolName}
          </span>
        </div>
      )}
      <div className="relative z-10 space-y-5">
        <SchoolHeader branding={branding} showLogo={tpl.showLogo} />

        <div className="flex items-center justify-between text-xs font-semibold">
          <span>TC No.: <b className="tabular-nums">{certNumber}</b></span>
          <span>Admission No.: <b className="tabular-nums">{student.admissionNumber}</b></span>
        </div>

        <div className="text-center">
          <h3
            className="inline-block border-b-2 pb-1 text-lg font-extrabold uppercase tracking-widest"
            style={{ color: branding.primaryColor, borderColor: branding.accentColor }}
          >
            {tpl.title || "Transfer Certificate"}
          </h3>
          {tpl.subtitle && <p className="mt-1 text-xs text-slate-500">{tpl.subtitle}</p>}
        </div>

        <p className="text-justify text-[13px] leading-relaxed text-slate-800">{body}</p>

        <table className="w-full border-collapse text-xs">
          <tbody>
            {rows.map(([label, value]) => (
              <tr key={label} className="border-b border-slate-200">
                <td className="w-1/2 py-2 pr-3 font-semibold text-slate-600">{label}</td>
                <td className="py-2 font-bold text-slate-900">{value}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <SignatureRow branding={branding} showController={false} showClassTeacher={false} />

        {tpl.footerNote && (
          <p className="border-t border-slate-200 pt-2 text-center text-[10px] italic text-slate-500">
            {tpl.footerNote}
          </p>
        )}
      </div>
    </div>
  );
}

export function BonafideCertDoc({ student, config, issueDate, index = 1, purpose }) {
  const { branding, templates } = config;
  const tpl = templates.bonafide || {};
  const year = String(issueDate || "").slice(0, 4) || new Date().getFullYear();
  const certNumber = `${tpl.numberPrefix || "BON"}-${year}-${String(index).padStart(4, "0")}`;
  const finalPurpose = purpose || tpl.defaultPurpose || "official verification";
  const body = interpolateTemplate(tpl.bodyText, {
    studentName: student.fullName,
    admissionNumber: student.admissionNumber,
    guardianName: student.guardianName,
    motherName: student.motherName || "—",
    className: student.className,
    sectionName: student.sectionName,
    sessionName: student.sessionName,
    dob: student.dateOfBirth,
    issueDate,
    purpose: finalPurpose,
  });

  return (
    <div
      className="relative overflow-hidden rounded-lg border-4 border-double bg-white p-8 text-slate-900 shadow-sm print:rounded-none print:shadow-none"
      style={{ borderColor: branding.primaryColor }}
    >
      {tpl.showWatermark && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.045]">
          <span
            className="rotate-[-26deg] text-6xl font-black uppercase tracking-widest"
            style={{ color: branding.primaryColor }}
          >
            BONAFIDE
          </span>
        </div>
      )}
      <div className="relative z-10 space-y-6">
        <SchoolHeader branding={branding} showLogo={tpl.showLogo} />

        <div className="flex items-center justify-between text-xs font-semibold">
          <span>Ref No.: <b className="tabular-nums">{certNumber}</b></span>
          <span>Date: <b className="tabular-nums">{issueDate}</b></span>
        </div>

        <div className="py-2 text-center">
          <h3
            className="inline-block border-b-2 pb-1 text-xl font-extrabold uppercase tracking-widest"
            style={{ color: branding.primaryColor, borderColor: branding.accentColor }}
          >
            {tpl.title || "Bonafide Certificate"}
          </h3>
          {tpl.subtitle && <p className="mt-1.5 text-xs uppercase tracking-wider text-slate-500">{tpl.subtitle}</p>}
        </div>

        <p className="px-2 text-justify text-sm leading-8 text-slate-800">{body}</p>

        <div className="mx-2 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-xs">
          <p><span className="text-slate-500">Admission No.:</span> <b className="tabular-nums">{student.admissionNumber}</b></p>
          <p><span className="text-slate-500">Date of Birth:</span> <b className="tabular-nums">{student.dateOfBirth || "—"}</b></p>
          <p><span className="text-slate-500">Class / Section:</span> <b>{student.className} - {student.sectionName}</b></p>
          <p><span className="text-slate-500">Session:</span> <b>{student.sessionName}</b></p>
          <p className="col-span-2"><span className="text-slate-500">Purpose:</span> <b>{finalPurpose}</b></p>
        </div>

        <p className="px-2 text-xs text-slate-700">
          We wish {student.fullName} every success in future endeavours.
        </p>

        <SignatureRow branding={branding} showController={false} showClassTeacher={false} />

        {tpl.footerNote && (
          <p className="border-t border-slate-200 pt-2 text-center text-[10px] italic text-slate-500">
            {tpl.footerNote}
          </p>
        )}
      </div>
    </div>
  );
}

const FIELD_PREFIX = {
  admissionNumber: "Adm: ",
  classSection: "Class: ",
  dob: "DOB: ",
  guardianName: "Guardian: ",
  motherName: "Mother: ",
  guardianPhone: "Ph: ",
  bloodGroup: "Blood: ",
  address: "Addr: ",
  sessionName: "Session: ",
  issueDate: "Date: ",
  certNumber: "No: ",
  attendanceSummary: "Att: ",
  overallPercent: "Score: ",
  overallGrade: "Grade: ",
};

function resolveFieldValue(field, student, config, { issueDate, certNumber } = {}) {
  const { branding } = config || {};
  let value;
  switch (field.key) {
    case "studentName":
      value = student?.fullName || "Student Name";
      break;
    case "admissionNumber":
      value = student?.admissionNumber || "ADM-000";
      break;
    case "classSection":
      value = [student?.className, student?.sectionName].filter(Boolean).join(" - ") || "—";
      break;
    case "dob":
      value = student?.dateOfBirth || "—";
      break;
    case "guardianName":
      value = student?.guardianName || "—";
      break;
    case "motherName":
      value = student?.motherName || "—";
      break;
    case "guardianPhone":
      value = student?.guardianPhone || "—";
      break;
    case "bloodGroup":
      value = student?.bloodGroup || "—";
      break;
    case "address":
      value = student?.address || "—";
      break;
    case "sessionName":
      value = student?.sessionName || "—";
      break;
    case "issueDate":
      value = issueDate || new Date().toISOString().slice(0, 10);
      break;
    case "certNumber":
      value = certNumber || "CERT-0001";
      break;
    case "attendanceSummary":
      value = student?.attendance?.total
        ? `${student.attendance.present}/${student.attendance.total} (${student.attendance.percent}%)`
        : "—";
      break;
    case "overallPercent":
      value =
        student?.examResult?.percent !== null && student?.examResult?.percent !== undefined
          ? `${student.examResult.percent}%`
          : "—";
      break;
    case "overallGrade":
      value = student?.examResult?.grade || "—";
      break;
    case "backTitle":
      return config?.templates?.[field._docType || "id_card"]?.backTitle || "Rules & Return Information";
    case "backContent":
      return config?.templates?.[field._docType || "id_card"]?.backContent || "";
    case "customText":
      return field.customText || "Custom text";
    case "schoolLogo":
      return branding?.logoDataUrl || "";
    case "principalSignature":
      return branding?.principalSignatureDataUrl || "";
    default:
      return "";
  }
  return field.showLabel && FIELD_PREFIX[field.key] ? `${FIELD_PREFIX[field.key]}${value}` : value;
}

export function CustomCanvasDoc({
  docType,
  student,
  config,
  issueDate,
  certNumber,
  side = "front",
  interactive = false,
  selectedFieldId = null,
  onSelectField,
  onMoveField,
}) {
  const containerRef = useRef(null);
  const tpl = config?.templates?.[docType] || {};
  const isIdCard = docType === "id_card";
  const isLandscape = isIdCard && tpl.orientation === "landscape";
  const isBack = side === "back";
  const bgUrl = isBack ? tpl.backBackgroundDataUrl : tpl.backgroundDataUrl;
  const fields = Array.isArray(isBack ? tpl.backCanvasFields : tpl.canvasFields)
    ? isBack
      ? tpl.backCanvasFields
      : tpl.canvasFields
    : [];
  const effectiveFields = [...fields];
  if (isBack && tpl.showBackRules !== false) {
    if (!effectiveFields.some((f) => f.key === "backTitle")) {
      effectiveFields.push({
        id: "auto-backTitle",
        key: "backTitle",
        label: "Back Heading",
        x: 8,
        y: isIdCard ? 22 : 10,
        width: 84,
        fontSize: isIdCard ? 8.5 : 14,
        color: config?.branding?.primaryColor || "#141533",
        bold: true,
        align: "center",
        visible: true,
      });
    }
    if (!effectiveFields.some((f) => f.key === "backContent")) {
      effectiveFields.push({
        id: "auto-backContent",
        key: "backContent",
        label: "Rules / Instructions",
        x: 8,
        y: isIdCard ? 30 : 18,
        width: 84,
        fontSize: isIdCard ? 6.5 : 11,
        color: "#334155",
        bold: false,
        align: "left",
        visible: true,
      });
    }
  }

  const handlePointerDown = (event, field) => {
    if (!interactive || !onMoveField) return;
    event.preventDefault();
    event.stopPropagation();
    onSelectField?.(field.id);
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = Number(field.x) || 0;
    const originY = Number(field.y) || 0;

    const handleMove = (moveEvent) => {
      const dxPct = ((moveEvent.clientX - startX) / rect.width) * 100;
      const dyPct = ((moveEvent.clientY - startY) / rect.height) * 100;
      let nextX = Math.min(95, Math.max(0, Math.round((originX + dxPct) * 10) / 10));
      const nextY = Math.min(95, Math.max(0, Math.round((originY + dyPct) * 10) / 10));
      // Snap field horizontal center to 50% when close
      const center = nextX + (Number(field.width) || 40) / 2;
      if (Math.abs(center - 50) < 2) {
        nextX = Math.round((50 - (Number(field.width) || 40) / 2) * 10) / 10;
      }
      onMoveField(field.id, nextX, nextY);
    };
    const handleUp = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
  };

  const sizeClass = isIdCard
    ? isLandscape
      ? "h-[54mm] w-[85.6mm]"
      : "h-[85.6mm] w-[54mm]"
    : "aspect-[210/297] w-full";

  return (
    <div
      ref={containerRef}
      onClick={() => interactive && onSelectField?.(null)}
      className={`relative overflow-hidden rounded-lg border border-slate-300 bg-white shadow-sm print:rounded-none print:border-0 print:shadow-none ${sizeClass}`}
      style={{ breakInside: "avoid", userSelect: interactive ? "none" : "auto" }}
    >
      {bgUrl && (
        <img
          src={bgUrl}
          alt=""
          className="pointer-events-none absolute inset-0 size-full object-fill"
          draggable={false}
        />
      )}
      {interactive && selectedFieldId && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 border-l border-dashed border-primary/50"
        />
      )}
      {effectiveFields
        .filter((field) => field.visible !== false && (!isBack || tpl.showBackRules !== false || (field.key !== "backTitle" && field.key !== "backContent")))
        .map((field) => {
        const selected = interactive && selectedFieldId === field.id;
        const val = resolveFieldValue({ ...field, _docType: docType }, student, config, { issueDate, certNumber });
        return (
          <div
            key={field.id}
            onPointerDown={(e) => handlePointerDown(e, field)}
            onClick={(e) => e.stopPropagation()}
            className={`absolute ${interactive ? "cursor-move" : ""} ${
              selected ? "ring-2 ring-primary ring-offset-1 bg-primary/10 rounded-xs" : ""
            }`}
            style={{
              left: `${field.x}%`,
              top: `${field.y}%`,
              width: `${field.width}%`,
              fontSize: `${field.fontSize}px`,
              color: field.color || "#141533",
              fontWeight: field.bold ? 700 : 500,
              textAlign: field.align || "left",
              lineHeight: 1.2,
              zIndex: selected ? 20 : 10,
            }}
          >
            {field.key === "barcode" ? (
              <BarcodeStrip
                value={student?.admissionNumber}
                color={field.color || config?.branding?.primaryColor || "#141533"}
                height={Math.max(12, Math.round(field.fontSize * 1.6))}
              />
            ) : field.key === "schoolLogo" || field.key === "principalSignature" ? (
              val ? (
                <img src={val} alt={field.label} className="max-h-16 w-full object-contain" draggable={false} />
              ) : interactive ? (
                <span className="inline-block rounded border border-dashed border-slate-400 bg-white/75 px-1.5 py-0.5 text-[9px] text-slate-600">
                  {field.label}
                </span>
              ) : null
            ) : (
              <span className="block whitespace-pre-line break-words">{val}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function IdCardBackDoc({ student, config, interactive = false, selectedFieldId = null, onSelectField, onMoveField }) {
  const { branding, templates } = config;
  const tpl = templates.id_card || {};
  if (tpl.useCustomTemplate && tpl.backBackgroundDataUrl) {
    return (
      <CustomCanvasDoc
        docType="id_card"
        side="back"
        student={student}
        config={config}
        interactive={interactive}
        selectedFieldId={selectedFieldId}
        onSelectField={onSelectField}
        onMoveField={onMoveField}
      />
    );
  }
  const isLandscape = tpl.orientation === "landscape";
  const showRules = tpl.showBackRules !== false;
  const rulesText = tpl.backContent || tpl.instructions || "If found, please return to the school office.";
  return (
    <div
      className={`flex flex-col justify-between overflow-hidden rounded-lg border border-slate-300 bg-white text-slate-900 shadow-sm print:shadow-none ${
        isLandscape ? "h-[54mm] w-[85.6mm]" : "h-[85.6mm] w-[54mm]"
      }`}
      style={{ breakInside: "avoid" }}
    >
      {showRules && (
        <div className="px-3 py-2 text-center text-white" style={{ backgroundColor: branding.primaryColor }}>
          <p className="text-[8.5px] font-extrabold uppercase tracking-wider">{tpl.backTitle || "Rules & Return Information"}</p>
        </div>
      )}
      <div className="flex-1 space-y-1.5 px-3 py-2 text-[7px] leading-relaxed">
        {showRules && <p className="whitespace-pre-line text-slate-700">{rulesText}</p>}
        <div className={`space-y-0.5 ${showRules ? "border-t border-slate-200 pt-1.5" : ""}`}>
          {student?.address && (
            <p><span className="font-semibold text-slate-500">Address:</span> {student.address}</p>
          )}
          <p><span className="font-semibold text-slate-500">Emergency:</span> {tpl.emergencyContact || branding.phone || student?.guardianPhone || "—"}</p>
          {branding.email && <p><span className="font-semibold text-slate-500">Email:</span> {branding.email}</p>}
          {branding.website && <p><span className="font-semibold text-slate-500">Web:</span> {branding.website}</p>}
        </div>
      </div>
      <div className="border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-center">
        <p className="text-[7px] font-bold" style={{ color: branding.primaryColor }}>{branding.schoolName}</p>
        {branding.address && <p className="truncate text-[6px] text-slate-500">{branding.address}</p>}
      </div>
    </div>
  );
}

export function DocumentBackDoc({ docType, student, config, issueDate, certNumber, interactive = false, selectedFieldId = null, onSelectField, onMoveField }) {
  const { branding, templates } = config;
  const tpl = templates?.[docType] || {};
  if (docType === "id_card") {
    return (
      <IdCardBackDoc
        student={student}
        config={config}
        interactive={interactive}
        selectedFieldId={selectedFieldId}
        onSelectField={onSelectField}
        onMoveField={onMoveField}
      />
    );
  }
  if (tpl.useCustomTemplate && tpl.backBackgroundDataUrl) {
    return (
      <CustomCanvasDoc
        docType={docType}
        side="back"
        student={student}
        config={config}
        issueDate={issueDate}
        certNumber={certNumber}
        interactive={interactive}
        selectedFieldId={selectedFieldId}
        onSelectField={onSelectField}
        onMoveField={onMoveField}
      />
    );
  }
  return (
    <div
      className="flex aspect-[210/297] w-full flex-col justify-between rounded-lg border-2 bg-white p-8 text-slate-900 shadow-sm print:rounded-none print:shadow-none"
      style={{ borderColor: branding.primaryColor }}
    >
      <div className="space-y-4">
        <div className="border-b-2 pb-3 text-center" style={{ borderColor: branding.primaryColor }}>
          <h3 className="text-lg font-extrabold uppercase tracking-wider" style={{ color: branding.primaryColor }}>
            {tpl.backTitle || "Instructions & Notes"}
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">{branding.schoolName}</p>
        </div>
        {tpl.showBackRules !== false && (
          <div className="whitespace-pre-line rounded-lg border border-slate-200 bg-slate-50/70 p-5 text-sm leading-relaxed text-slate-700">
            {tpl.backContent || "Please retain this document for official school records."}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3 text-xs text-slate-600">
          <p><b>Student:</b> {student?.fullName}</p>
          <p><b>Admission No.:</b> {student?.admissionNumber}</p>
          <p><b>Session:</b> {student?.sessionName}</p>
          <p><b>Issued:</b> {issueDate || "—"}</p>
        </div>
      </div>
      <div className="border-t border-slate-200 pt-3 text-center text-[10px] text-slate-500">
        {[branding.schoolName, branding.address, branding.phone, branding.email].filter(Boolean).join(" · ")}
      </div>
    </div>
  );
}

export function IdCardDoc({ student, config, interactive = false, selectedFieldId = null, onSelectField, onMoveField }) {
  const { branding, templates } = config;
  const tpl = templates.id_card || {};
  if (tpl.useCustomTemplate && tpl.backgroundDataUrl) {
    return (
      <CustomCanvasDoc
        docType="id_card"
        student={student}
        config={config}
        interactive={interactive}
        selectedFieldId={selectedFieldId}
        onSelectField={onSelectField}
        onMoveField={onMoveField}
      />
    );
  }
  const isLandscape = tpl.orientation === "landscape";
  const preset = tpl.stylePreset || "classic";
  const validLabel = tpl.validUpto || student.sessionName || "—";

  if (isLandscape) {
    return (
      <div
        className={`relative flex h-[54mm] w-[85.6mm] flex-col overflow-hidden rounded-lg border bg-white text-slate-900 shadow-sm print:shadow-none ${
          preset === "minimal" ? "border-l-[6px] border-slate-200" : "border-slate-300"
        }`}
        style={{
          breakInside: "avoid",
          borderLeftColor: preset === "minimal" ? branding.primaryColor : undefined,
        }}
      >
        {preset === "modern" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 -right-8 size-28 rotate-12 rounded-2xl opacity-15"
            style={{ backgroundColor: branding.accentColor }}
          />
        )}
        <div
          className={`flex items-center gap-2 px-3 py-1.5 ${
            preset === "minimal" ? "border-b border-slate-200 bg-white text-slate-900" : "text-white"
          }`}
          style={{
            background:
              preset === "minimal"
                ? "#ffffff"
                : preset === "modern"
                  ? `linear-gradient(135deg, ${branding.primaryColor}, ${branding.accentColor})`
                  : branding.primaryColor,
          }}
        >
          {tpl.showLogo && (
            <div className="flex size-7 shrink-0 items-center justify-center overflow-hidden rounded bg-white text-[10px] font-bold" style={{ color: branding.primaryColor }}>
              {branding.logoDataUrl ? (
                <img src={branding.logoDataUrl} alt="" className="size-full object-contain p-0.5" />
              ) : (
                initialsOf(branding.schoolName)
              )}
            </div>
          )}
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate text-[10px] font-extrabold uppercase tracking-wide">{branding.schoolName}</p>
            <p className="truncate text-[7px] opacity-80">{tpl.title || "STUDENT IDENTITY CARD"}</p>
          </div>
          <span className="shrink-0 rounded px-1.5 py-0.5 text-[7px] font-bold text-white" style={{ backgroundColor: branding.accentColor }}>
            {validLabel}
          </span>
        </div>

        <div className="flex flex-1 items-center gap-2.5 px-3 py-2">
          <div
            className="flex h-[24mm] w-[20mm] shrink-0 items-center justify-center rounded-md border-2 bg-slate-100 text-sm font-extrabold"
            style={{ borderColor: branding.accentColor, color: branding.primaryColor }}
          >
            {initialsOf(student.fullName)}
          </div>
          <div className="min-w-0 flex-1 space-y-0.5 text-[7.5px] leading-tight">
            <p className="truncate text-[10px] font-extrabold" style={{ color: branding.primaryColor }}>
              {student.fullName}
            </p>
            <p><span className="text-slate-500">Adm No.:</span> <b className="tabular-nums">{student.admissionNumber}</b></p>
            <p><span className="text-slate-500">Class:</span> <b>{student.className} - {student.sectionName}</b></p>
            {tpl.showDob && <p><span className="text-slate-500">DOB:</span> {student.dateOfBirth || "—"}</p>}
            {tpl.showBloodGroup && student.bloodGroup && (
              <p><span className="text-slate-500">Blood:</span> <b className="text-red-700">{student.bloodGroup}</b></p>
            )}
            {tpl.showGuardianPhone && (
              <p><span className="text-slate-500">Phone:</span> {student.guardianPhone || "—"}</p>
            )}
            {tpl.showAddress && student.address && (
              <p className="truncate text-[6.5px] text-slate-500">{student.address}</p>
            )}
          </div>
        </div>

        <div className="flex items-end justify-between border-t border-slate-200 bg-slate-50 px-3 py-1">
          <div className="max-w-[44mm]">
            {tpl.showBarcode && <BarcodeStrip value={student.admissionNumber} color={branding.primaryColor} height={14} />}
          </div>
          {tpl.showSignature && (
            <div className="text-center text-[6px] font-semibold text-slate-600">
              {branding.principalSignatureDataUrl && (
                <img src={branding.principalSignatureDataUrl} alt="" className="mx-auto mb-0.5 max-h-3.5 object-contain" />
              )}
              <span className="border-t border-slate-400 px-1 pt-0.5">{branding.principalTitle || "Principal"}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Portrait CR80 (54mm x 85.6mm)
  return (
    <div
      className={`relative flex h-[85.6mm] w-[54mm] flex-col overflow-hidden rounded-lg border bg-white text-slate-900 shadow-sm print:shadow-none ${
        preset === "minimal"
          ? "border-t-[6px] border-slate-200"
          : preset === "modern"
            ? "border-l-[5px] border-slate-200"
            : "border-slate-300"
      }`}
      style={{
        breakInside: "avoid",
        borderTopColor: preset === "minimal" ? branding.primaryColor : undefined,
        borderLeftColor: preset === "modern" ? branding.accentColor : undefined,
      }}
    >
      {preset === "modern" && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 -right-10 size-28 rotate-45 rounded-2xl opacity-20"
          style={{ backgroundColor: branding.accentColor }}
        />
      )}
      <div
        className={`relative z-10 flex flex-col items-center px-2.5 pt-2.5 pb-2 text-center ${
          preset === "minimal"
            ? "border-b border-slate-200 bg-white text-slate-900"
            : preset === "wave"
              ? "rounded-b-[28px] text-white"
              : "text-white"
        }`}
        style={{
          background:
            preset === "minimal"
              ? "#ffffff"
              : preset === "modern"
                ? `linear-gradient(135deg, ${branding.primaryColor}, ${branding.accentColor})`
                : branding.primaryColor,
        }}
      >
        {tpl.showLogo && (
          <div className="mb-1 flex size-8 items-center justify-center overflow-hidden rounded-md bg-white text-[10px] font-bold" style={{ color: branding.primaryColor }}>
            {branding.logoDataUrl ? (
              <img src={branding.logoDataUrl} alt="" className="size-full object-contain p-0.5" />
            ) : (
              initialsOf(branding.schoolName)
            )}
          </div>
        )}
        <p className="line-clamp-1 text-[9.5px] font-extrabold uppercase tracking-wide">{branding.schoolName}</p>
        <p className="text-[6.5px] font-semibold tracking-wider opacity-85">{tpl.title || "STUDENT IDENTITY CARD"}</p>
      </div>
      {preset !== "wave" && preset !== "minimal" && preset !== "modern" && (
        <div className="h-1 w-full" style={{ backgroundColor: branding.accentColor }} />
      )}

      <div className="flex min-h-0 flex-1 flex-col items-center px-3 py-1.5 text-center">
        <div
          className={`mb-1 flex h-[19mm] w-[16mm] shrink-0 items-center justify-center border-2 bg-slate-100 text-sm font-extrabold ${
            preset === "wave" ? "rounded-full" : preset === "modern" ? "rounded-xl" : "rounded-md"
          }`}
          style={{ borderColor: branding.accentColor, color: branding.primaryColor }}
        >
          {initialsOf(student.fullName)}
        </div>
        <p className="line-clamp-1 text-[10px] font-extrabold leading-tight" style={{ color: branding.primaryColor }}>
          {student.fullName}
        </p>
        <p
          className={`mb-1 text-[7.5px] font-semibold ${
            preset === "modern" ? "rounded-full px-2 py-0.5 text-white" : ""
          }`}
          style={{
            color: preset === "modern" ? "#ffffff" : branding.accentColor,
            backgroundColor: preset === "modern" ? branding.accentColor : undefined,
          }}
        >
          {student.className} - Sec {student.sectionName}
        </p>

        <div className="w-full space-y-0.5 border-t border-slate-200 pt-1 text-left text-[6.8px] leading-tight">
          <p className="flex justify-between gap-1"><span className="text-slate-500">Adm No.:</span> <b className="tabular-nums">{student.admissionNumber}</b></p>
          {tpl.showDob && <p className="flex justify-between gap-1"><span className="text-slate-500">DOB:</span> <b className="tabular-nums">{student.dateOfBirth || "—"}</b></p>}
          {tpl.showBloodGroup && student.bloodGroup && (
            <p className="flex justify-between gap-1"><span className="text-slate-500">Blood Grp:</span> <b className="text-red-700">{student.bloodGroup}</b></p>
          )}
          {tpl.showGuardianPhone && (
            <p className="flex justify-between gap-1"><span className="text-slate-500">Guardian:</span> <b className="tabular-nums">{student.guardianPhone || "—"}</b></p>
          )}
          <p className="flex justify-between gap-1"><span className="text-slate-500">Valid:</span> <b>{validLabel}</b></p>
          {tpl.showAddress && student.address && (
            <p className="line-clamp-1 pt-0.5 text-[6px] text-slate-500">{student.address}</p>
          )}
        </div>
      </div>

      <div className="mt-auto flex shrink-0 items-end justify-between gap-2 border-t border-slate-200 bg-slate-50 px-2.5 py-1.5">
        <div className="min-w-0 flex-1">
          {tpl.showBarcode && (
            <BarcodeStrip value={student.admissionNumber} color={branding.primaryColor} height={13} />
          )}
        </div>
        {tpl.showSignature && (
          <div className="shrink-0 text-center text-[6px] font-semibold text-slate-600 leading-none">
            {branding.principalSignatureDataUrl && (
              <img
                src={branding.principalSignatureDataUrl}
                alt=""
                className="mx-auto mb-0.5 max-h-3.5 max-w-[16mm] object-contain"
              />
            )}
            <span className="block border-t border-slate-400 px-1 pt-0.5">
              {branding.principalTitle || "Principal"}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
