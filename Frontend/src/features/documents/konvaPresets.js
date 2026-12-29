export const KONVA_FONTS = [
  "Source Sans 3, sans-serif",
  "Georgia, serif",
  "Arial, sans-serif",
  "Trebuchet MS, sans-serif",
  "Verdana, sans-serif",
  "Courier New, monospace",
];

export const KONVA_DYNAMIC_FIELDS = [
  { key: "studentName", label: "Student Name", sample: "Aarav Sharma", fontSize: 22, bold: true },
  { key: "admissionNumber", label: "Admission No.", sample: "ADM-2026-001", fontSize: 13, bold: true },
  { key: "classSection", label: "Class / Section", sample: "Class 6 - A", fontSize: 14, bold: true },
  { key: "dob", label: "Date of Birth", sample: "2014-05-12", fontSize: 13, bold: false },
  { key: "guardianName", label: "Guardian Name", sample: "Rajesh Sharma", fontSize: 13, bold: false },
  { key: "motherName", label: "Mother Name", sample: "Priya Sharma", fontSize: 13, bold: false },
  { key: "guardianPhone", label: "Phone", sample: "9876543210", fontSize: 13, bold: false },
  { key: "bloodGroup", label: "Blood Group", sample: "O+", fontSize: 13, bold: true },
  { key: "address", label: "Address", sample: "12 Park Road, New Delhi", fontSize: 11, bold: false },
  { key: "sessionName", label: "Academic Session", sample: "2026-2027", fontSize: 12, bold: true },
  { key: "attendanceSummary", label: "Attendance", sample: "162/170 (95.3%)", fontSize: 12, bold: false },
  { key: "overallPercent", label: "Overall %", sample: "87.6%", fontSize: 16, bold: true },
  { key: "overallGrade", label: "Overall Grade", sample: "A2", fontSize: 16, bold: true },
  { key: "issueDate", label: "Issue Date", sample: "2026-12-29", fontSize: 12, bold: false },
  { key: "certNumber", label: "Cert / TC No.", sample: "TC-2026-0001", fontSize: 12, bold: true },
];

export const KONVA_COLORS = [
  "#141533",
  "#5c6bff",
  "#0f172a",
  "#2563eb",
  "#059669",
  "#dc2626",
  "#d97706",
  "#7c3aed",
  "#ec4899",
  "#ffffff",
  "#f1f5f9",
  "#fef3c7",
  "#e0e7ff",
  "#dcfce7",
];

export function getCanvasDimensions(docType, orientation = "portrait") {
  if (docType === "id_card") {
    return orientation === "landscape"
      ? { width: 540, height: 340 }
      : { width: 340, height: 540 };
  }
  // A4 aspect ratio (210 x 297)
  return { width: 595, height: 842 };
}

export function buildKonvaPreset(presetId, docType, orientation, branding = {}, side = "front") {
  const { width, height } = getCanvasDimensions(docType, orientation);
  const primary = branding.primaryColor || "#141533";
  const accent = branding.accentColor || "#5c6bff";
  const schoolName = branding.schoolName || "SCHOOL NAME";
  const id = (p) => `${p}-${crypto.randomUUID().slice(0, 6)}`;

  // ID Card Back Side
  if (docType === "id_card" && side === "back") {
    return {
      width,
      height,
      bgColor: "#ffffff",
      bgImage: "",
      elements: [
        { id: id("hdr"), kind: "rect", x: 0, y: 0, width, height: orientation === "landscape" ? 54 : 68, fill: primary, cornerRadius: 0 },
        { id: id("acc"), kind: "rect", x: 0, y: orientation === "landscape" ? 54 : 68, width, height: 6, fill: accent, cornerRadius: 0 },
        {
          id: id("ttl"),
          kind: "text",
          text: "RULES & RETURN INFORMATION",
          x: 16,
          y: orientation === "landscape" ? 18 : 24,
          width: width - 32,
          height: 28,
          fontSize: 13,
          fontStyle: "bold",
          fill: "#ffffff",
          align: "center",
        },
        {
          id: id("rules"),
          kind: "field",
          fieldKey: "backContent",
          label: "Rules / Instructions",
          text: "1. Carry this card daily inside the school campus.\n2. Loss of card must be reported immediately.\n3. If found, please return to the school office.",
          x: 24,
          y: orientation === "landscape" ? 78 : 96,
          width: width - 48,
          height: 110,
          fontSize: 11,
          fill: "#334155",
          align: "left",
        },
        { id: id("div"), kind: "line", x: 24, y: height - 150, width: width - 48, height: 2, stroke: "#e2e8f0", strokeWidth: 1.5, fill: "#e2e8f0" },
        { id: id("adr"), kind: "field", fieldKey: "address", label: "Address", x: 24, y: height - 134, width: width - 48, height: 34, fontSize: 11, fill: "#475569", align: "center", showLabel: true },
        { id: id("phn"), kind: "field", fieldKey: "guardianPhone", label: "Emergency Phone", x: 24, y: height - 92, width: width - 48, height: 24, fontSize: 13, fontStyle: "bold", fill: primary, align: "center", showLabel: true },
        { id: id("ftr"), kind: "rect", x: 0, y: height - 46, width, height: 46, fill: "#f8fafc", stroke: "#e2e8f0", strokeWidth: 1 },
        { id: id("sch"), kind: "text", text: schoolName, x: 16, y: height - 30, width: width - 32, height: 22, fontSize: 12, fontStyle: "bold", fill: primary, align: "center" },
      ],
    };
  }

  // Landscape ID Card Presets
  if (docType === "id_card" && orientation === "landscape") {
    const isWave = presetId === "wave";
    const isSunset = presetId === "sunset";
    const hdrColor = isSunset ? "#f59e0b" : presetId === "minimal" ? "#ffffff" : primary;
    const hdrText = presetId === "minimal" ? primary : "#ffffff";
    return {
      width,
      height,
      bgColor: isSunset ? "#fffbeb" : "#ffffff",
      bgImage: "",
      elements: [
        { id: id("hdr"), kind: "rect", x: 0, y: 0, width, height: 74, fill: hdrColor, cornerRadius: isWave ? 24 : 0 },
        { id: id("acc"), kind: "rect", x: 0, y: 74, width, height: 6, fill: isSunset ? "#ea580c" : accent },
        { id: id("sch"), kind: "text", text: schoolName.toUpperCase(), x: 76, y: 18, width: 340, height: 26, fontSize: 17, fontStyle: "bold", fill: hdrText, align: "left" },
        { id: id("sub"), kind: "text", text: "STUDENT IDENTITY CARD", x: 76, y: 44, width: 300, height: 18, fontSize: 10, fontStyle: "bold", fill: presetId === "minimal" ? "#64748b" : "#e2e8f0", align: "left" },
        { id: id("ses"), kind: "field", fieldKey: "sessionName", label: "Session", x: 420, y: 24, width: 100, height: 26, fontSize: 11, fontStyle: "bold", fill: hdrText, align: "right" },
        { id: id("lgo"), kind: "image", fieldKey: "schoolLogo", label: "School Logo", src: branding.logoDataUrl || "", x: 18, y: 12, width: 50, height: 50 },
        { id: id("pht"), kind: "photo", label: "PHOTO", x: 24, y: 104, width: 110, height: 136, fill: "#f1f5f9", stroke: isSunset ? "#ea580c" : accent, strokeWidth: 3, cornerRadius: isWave ? 55 : 10 },
        { id: id("nam"), kind: "field", fieldKey: "studentName", label: "Student Name", x: 158, y: 102, width: 356, height: 32, fontSize: 23, fontStyle: "bold", fill: primary, align: "left" },
        { id: id("cls"), kind: "field", fieldKey: "classSection", label: "Class / Section", x: 158, y: 136, width: 300, height: 22, fontSize: 14, fontStyle: "bold", fill: isSunset ? "#ea580c" : accent, align: "left", showLabel: true },
        { id: id("adm"), kind: "field", fieldKey: "admissionNumber", label: "Admission No.", x: 158, y: 164, width: 300, height: 20, fontSize: 13, fontStyle: "bold", fill: "#1e293b", align: "left", showLabel: true },
        { id: id("dob"), kind: "field", fieldKey: "dob", label: "DOB", x: 158, y: 188, width: 180, height: 20, fontSize: 12, fill: "#475569", align: "left", showLabel: true },
        { id: id("bld"), kind: "field", fieldKey: "bloodGroup", label: "Blood Group", x: 350, y: 188, width: 150, height: 20, fontSize: 12, fontStyle: "bold", fill: "#dc2626", align: "left", showLabel: true },
        { id: id("phn"), kind: "field", fieldKey: "guardianPhone", label: "Phone", x: 158, y: 212, width: 300, height: 20, fontSize: 12, fill: "#475569", align: "left", showLabel: true },
        { id: id("ftr"), kind: "rect", x: 0, y: 274, width, height: 66, fill: "#f8fafc", stroke: "#e2e8f0", strokeWidth: 1 },
        { id: id("brc"), kind: "barcode", fieldKey: "barcode", label: "Barcode", x: 24, y: 288, width: 210, height: 34, fill: primary },
        { id: id("sig"), kind: "image", fieldKey: "principalSignature", label: "Principal Sign", src: branding.principalSignatureDataUrl || "", x: 400, y: 280, width: 110, height: 34 },
        { id: id("sgl"), kind: "text", text: branding.principalTitle || "Principal", x: 390, y: 314, width: 130, height: 18, fontSize: 10, fontStyle: "bold", fill: "#475569", align: "center" },
      ],
    };
  }

  // Portrait ID Card Presets
  if (docType === "id_card") {
    const isWave = presetId === "wave";
    const isSunset = presetId === "sunset";
    const isMinimal = presetId === "minimal";
    const hdrColor = isSunset ? "#ea580c" : isMinimal ? "#ffffff" : primary;
    const hdrText = isMinimal ? primary : "#ffffff";
    return {
      width,
      height,
      bgColor: isSunset ? "#fffbeb" : "#ffffff",
      bgImage: "",
      elements: [
        ...(isWave
          ? [
              { id: id("hdr"), kind: "circle", x: -45, y: -115, width: 430, height: 265, fill: primary },
              { id: id("acc"), kind: "circle", x: -30, y: -102, width: 400, height: 240, fill: accent, opacity: 0.25 },
            ]
          : [
              { id: id("hdr"), kind: "rect", x: 0, y: 0, width, height: 122, fill: hdrColor },
              { id: id("acc"), kind: "rect", x: 0, y: 122, width, height: 7, fill: isSunset ? "#f59e0b" : accent },
            ]),
        { id: id("lgo"), kind: "image", fieldKey: "schoolLogo", label: "School Logo", src: branding.logoDataUrl || "", x: 145, y: 14, width: 50, height: 50 },
        { id: id("sch"), kind: "text", text: schoolName.toUpperCase(), x: 16, y: 70, width: width - 32, height: 24, fontSize: 15, fontStyle: "bold", fill: hdrText, align: "center" },
        { id: id("sub"), kind: "text", text: "STUDENT IDENTITY CARD", x: 16, y: 94, width: width - 32, height: 18, fontSize: 9, fontStyle: "bold", fill: isMinimal ? "#64748b" : "#e2e8f0", align: "center" },
        { id: id("pht"), kind: "photo", label: "PHOTO", x: 112, y: 144, width: 116, height: 138, fill: "#f1f5f9", stroke: isSunset ? "#f59e0b" : accent, strokeWidth: 3, cornerRadius: isWave ? 58 : 12 },
        { id: id("nam"), kind: "field", fieldKey: "studentName", label: "Student Name", x: 18, y: 294, width: width - 36, height: 30, fontSize: 21, fontStyle: "bold", fill: primary, align: "center" },
        { id: id("cls"), kind: "field", fieldKey: "classSection", label: "Class / Section", x: 24, y: 326, width: width - 48, height: 22, fontSize: 13, fontStyle: "bold", fill: isSunset ? "#ea580c" : accent, align: "center" },
        { id: id("div"), kind: "line", x: 32, y: 356, width: width - 64, height: 2, stroke: "#e2e8f0", strokeWidth: 1.5, fill: "#e2e8f0" },
        { id: id("adm"), kind: "field", fieldKey: "admissionNumber", label: "Admission No.", x: 28, y: 368, width: width - 56, height: 20, fontSize: 12, fontStyle: "bold", fill: "#1e293b", align: "center", showLabel: true },
        { id: id("dob"), kind: "field", fieldKey: "dob", label: "DOB", x: 28, y: 392, width: 145, height: 18, fontSize: 11, fill: "#475569", align: "left", showLabel: true },
        { id: id("bld"), kind: "field", fieldKey: "bloodGroup", label: "Blood", x: 180, y: 392, width: 132, height: 18, fontSize: 11, fontStyle: "bold", fill: "#dc2626", align: "right", showLabel: true },
        { id: id("phn"), kind: "field", fieldKey: "guardianPhone", label: "Phone", x: 28, y: 414, width: width - 56, height: 18, fontSize: 11, fill: "#475569", align: "center", showLabel: true },
        { id: id("ses"), kind: "field", fieldKey: "sessionName", label: "Session", x: 28, y: 436, width: width - 56, height: 18, fontSize: 11, fontStyle: "bold", fill: primary, align: "center", showLabel: true },
        { id: id("ftr"), kind: "rect", x: 0, y: 472, width, height: 68, fill: "#f8fafc", stroke: "#e2e8f0", strokeWidth: 1 },
        { id: id("brc"), kind: "barcode", fieldKey: "barcode", label: "Barcode", x: 18, y: 490, width: 180, height: 32, fill: primary },
        { id: id("sig"), kind: "image", fieldKey: "principalSignature", label: "Principal Sign", src: branding.principalSignatureDataUrl || "", x: 222, y: 480, width: 96, height: 32 },
        { id: id("sgl"), kind: "text", text: branding.principalTitle || "Principal", x: 214, y: 514, width: 112, height: 16, fontSize: 10, fontStyle: "bold", fill: "#475569", align: "center" },
      ],
    };
  }

  // A4 Documents (Report Card / TC / Bonafide)
  const isPlayful = presetId === "playful";
  const isFormal = presetId === "formal";
  const docTitle =
    docType === "report_card"
      ? "PROGRESS REPORT CARD"
      : docType === "transfer"
        ? "TRANSFER CERTIFICATE"
        : "BONAFIDE CERTIFICATE";
  const hdrBg = isPlayful ? "#3b82f6" : isFormal ? "#ffffff" : primary;
  const hdrText = isFormal ? primary : "#ffffff";

  return {
    width,
    height,
    bgColor: isPlayful ? "#fffdf5" : "#ffffff",
    bgImage: "",
    elements: [
      { id: id("frm"), kind: "rect", x: 18, y: 18, width: width - 36, height: height - 36, fill: "transparent", stroke: isPlayful ? "#f59e0b" : primary, strokeWidth: isFormal ? 5 : 2, cornerRadius: isPlayful ? 20 : 4 },
      { id: id("hdr"), kind: "rect", x: 20, y: 20, width: width - 40, height: 120, fill: hdrBg, cornerRadius: isPlayful ? 16 : 0 },
      { id: id("lgo"), kind: "image", fieldKey: "schoolLogo", label: "School Logo", src: branding.logoDataUrl || "", x: 38, y: 42, width: 72, height: 72 },
      { id: id("sch"), kind: "text", text: schoolName.toUpperCase(), x: 118, y: 44, width: width - 160, height: 32, fontSize: 22, fontStyle: "bold", fill: hdrText, align: "center" },
      { id: id("ttl"), kind: "text", text: docTitle, x: 118, y: 82, width: width - 160, height: 26, fontSize: 15, fontStyle: "bold", fill: isPlayful ? "#fef08a" : isFormal ? accent : "#e2e8f0", align: "center" },
      { id: id("crd"), kind: "rect", x: 40, y: 170, width: width - 80, height: 130, fill: isPlayful ? "#fef3c7" : "#f8fafc", stroke: isPlayful ? "#f59e0b" : "#cbd5e1", strokeWidth: 1, cornerRadius: isPlayful ? 16 : 6 },
      { id: id("nam"), kind: "field", fieldKey: "studentName", label: "Student Name", x: 58, y: 188, width: 300, height: 28, fontSize: 18, fontStyle: "bold", fill: primary, align: "left", showLabel: false },
      { id: id("adm"), kind: "field", fieldKey: "admissionNumber", label: "Admission No.", x: 370, y: 192, width: 165, height: 22, fontSize: 13, fontStyle: "bold", fill: "#1e293b", align: "right", showLabel: true },
      { id: id("cls"), kind: "field", fieldKey: "classSection", label: "Class / Section", x: 58, y: 224, width: 240, height: 22, fontSize: 13, fill: "#334155", align: "left", showLabel: true },
      { id: id("dob"), kind: "field", fieldKey: "dob", label: "DOB", x: 370, y: 224, width: 165, height: 22, fontSize: 13, fill: "#334155", align: "right", showLabel: true },
      { id: id("grd"), kind: "field", fieldKey: "guardianName", label: "Guardian Name", x: 58, y: 254, width: 260, height: 22, fontSize: 13, fill: "#334155", align: "left", showLabel: true },
      { id: id("ses"), kind: "field", fieldKey: "sessionName", label: "Session", x: 370, y: 254, width: 165, height: 22, fontSize: 13, fontStyle: "bold", fill: primary, align: "right", showLabel: true },
      ...(docType === "report_card"
        ? [
            { id: id("att"), kind: "field", fieldKey: "attendanceSummary", label: "Attendance", x: 48, y: 560, width: 260, height: 24, fontSize: 13, fill: "#334155", align: "left", showLabel: true },
            { id: id("pct"), kind: "field", fieldKey: "overallPercent", label: "Overall %", x: 340, y: 556, width: 100, height: 28, fontSize: 18, fontStyle: "bold", fill: accent, align: "center", showLabel: true },
            { id: id("ovg"), kind: "field", fieldKey: "overallGrade", label: "Grade", x: 455, y: 556, width: 90, height: 28, fontSize: 18, fontStyle: "bold", fill: primary, align: "center", showLabel: true },
          ]
        : [
            { id: id("crt"), kind: "field", fieldKey: "certNumber", label: "Cert No.", x: 48, y: 332, width: 220, height: 22, fontSize: 13, fontStyle: "bold", fill: primary, align: "left", showLabel: true },
            { id: id("bdy"), kind: "text", text: "This is to certify that the above named student is/was a bonafide student of this institution and bears a good moral character.", x: 48, y: 390, width: width - 96, height: 110, fontSize: 15, fill: "#1e293b", align: "left" },
          ]),
      { id: id("iss"), kind: "field", fieldKey: "issueDate", label: "Issue Date", x: 48, y: 746, width: 180, height: 22, fontSize: 12, fill: "#475569", align: "left", showLabel: true },
      { id: id("sig"), kind: "image", fieldKey: "principalSignature", label: "Principal Sign", src: branding.principalSignatureDataUrl || "", x: 392, y: 696, width: 140, height: 48 },
      { id: id("sgl"), kind: "text", text: branding.principalTitle || "Principal", x: 382, y: 750, width: 160, height: 20, fontSize: 12, fontStyle: "bold", fill: "#1e293b", align: "center" },
    ],
  };
}
