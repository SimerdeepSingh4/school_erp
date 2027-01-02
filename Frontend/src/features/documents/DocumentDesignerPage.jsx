import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileBadge2,
  FileCheck2,
  FileSpreadsheet,
  Palette,
  Plus,
  Printer,
  Save,
  SlidersHorizontal,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import {
  approveDocumentTemplate,
  fetchDocumentBatchData,
  saveDocumentTemplate,
} from "@/api/documentTemplates.api.js";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";
import { PageHeader } from "@/components/layout/PageHeader.jsx";
import {
  BonafideCertDoc,
  CustomCanvasDoc,
  DocumentBackDoc,
  IdCardDoc,
  ReportCardDoc,
  TransferCertDoc,
} from "@/features/documents/DocumentPreview.jsx";
import { KonvaDocumentEditor } from "@/features/documents/KonvaDocumentEditor.jsx";
import { Sparkles } from "lucide-react";

function getAutoLayoutFields(docType, side, orientation = "portrait", color = "#141533") {
  const make = (key, label, x, y, width, fontSize, bold = false, align = "left", visible = true) => ({
    id: `fld-${key}-${side}`,
    key,
    label,
    customText: key === "customText" ? "Custom label" : "",
    x,
    y,
    width,
    fontSize,
    color,
    bold,
    align,
    visible,
  });

  if (docType === "id_card" && side === "front") {
    if (orientation === "landscape") {
      return [
        make("schoolLogo", "School Logo", 4, 5, 14, 10, false, "left", true),
        make("studentName", "Student Name", 34, 34, 60, 12, true, "left", true),
        make("classSection", "Class / Section", 34, 46, 56, 9, true, "left", true),
        make("admissionNumber", "Admission No.", 34, 56, 56, 9, false, "left", true),
        make("dob", "DOB", 34, 66, 36, 8, false, "left", true),
        make("bloodGroup", "Blood Group", 72, 66, 22, 8, true, "left", true),
        make("guardianPhone", "Phone", 34, 75, 56, 8, false, "left", true),
        make("barcode", "Barcode", 6, 84, 48, 8, false, "left", true),
        make("principalSignature", "Principal Sign", 64, 82, 28, 8, false, "center", true),
        make("guardianName", "Guardian Name", 34, 24, 56, 8, false, "left", false),
        make("motherName", "Mother Name", 34, 29, 56, 8, false, "left", false),
        make("address", "Address", 6, 70, 86, 7, false, "left", false),
        make("sessionName", "Session", 70, 6, 26, 8, true, "right", false),
      ];
    }
    return [
      make("schoolLogo", "School Logo", 38, 4, 24, 10, false, "center", true),
      make("studentName", "Student Name", 6, 48, 88, 12, true, "center", true),
      make("classSection", "Class / Section", 6, 56, 88, 9, true, "center", true),
      make("admissionNumber", "Admission No.", 8, 64, 84, 8, true, "center", true),
      make("dob", "DOB", 8, 70, 42, 7.5, false, "left", true),
      make("bloodGroup", "Blood Group", 54, 70, 38, 7.5, true, "right", true),
      make("guardianPhone", "Phone", 8, 76, 84, 7.5, false, "center", true),
      make("sessionName", "Session", 8, 81, 84, 7.5, false, "center", false),
      make("guardianName", "Guardian Name", 8, 60, 84, 7.5, false, "center", false),
      make("address", "Address", 8, 74, 84, 6.5, false, "center", false),
      make("barcode", "Barcode", 18, 85, 64, 8, false, "center", true),
      make("principalSignature", "Principal Sign", 56, 92, 36, 7, false, "center", true),
    ];
  }

  if (docType === "id_card" && side === "back") {
    return [
      make("backTitle", "Back Heading", 8, 8, 84, 9, true, "center", true),
      make("backContent", "Rules / Instructions", 8, 19, 84, 6.5, false, "left", true),
      make("address", "Address", 8, 48, 84, 7.5, false, "center", true),
      make("guardianName", "Guardian Name", 8, 60, 84, 7.5, false, "center", true),
      make("guardianPhone", "Emergency Phone", 8, 68, 84, 8.5, true, "center", true),
      make("bloodGroup", "Blood Group", 8, 76, 84, 7.5, true, "center", false),
      make("sessionName", "Valid Session", 8, 78, 84, 7.5, false, "center", true),
      make("principalSignature", "Principal Sign", 32, 85, 36, 7.5, false, "center", true),
    ];
  }

  if (docType === "report_card") {
    if (side === "back") {
      return [
        make("studentName", "Student Name", 10, 14, 48, 12, true, "left", true),
        make("admissionNumber", "Admission No.", 62, 14, 30, 11, false, "right", true),
        make("sessionName", "Session", 10, 20, 40, 10, false, "left", true),
        make("issueDate", "Issue Date", 62, 20, 30, 10, false, "right", true),
        make("principalSignature", "Principal Sign", 65, 84, 24, 10, false, "center", true),
      ];
    }
    return [
      make("schoolLogo", "School Logo", 6, 4, 13, 10, false, "left", true),
      make("studentName", "Student Name", 10, 24, 45, 13, true, "left", true),
      make("admissionNumber", "Admission No.", 62, 24, 30, 12, true, "right", true),
      make("classSection", "Class / Section", 10, 29, 40, 11, false, "left", true),
      make("dob", "DOB", 62, 29, 30, 11, false, "right", true),
      make("guardianName", "Guardian Name", 10, 34, 45, 11, false, "left", true),
      make("motherName", "Mother Name", 62, 34, 30, 11, false, "right", false),
      make("sessionName", "Session", 10, 39, 40, 11, false, "left", true),
      make("attendanceSummary", "Attendance", 10, 72, 48, 11, false, "left", true),
      make("overallPercent", "Overall %", 62, 72, 16, 12, true, "center", true),
      make("overallGrade", "Overall Grade", 80, 72, 12, 12, true, "center", true),
      make("issueDate", "Issue Date", 10, 88, 30, 10, false, "left", true),
      make("principalSignature", "Principal Sign", 68, 84, 24, 10, false, "center", true),
    ];
  }

  // Transfer & Bonafide Certificates
  if (side === "back") {
    return [
      make("certNumber", "Cert No.", 10, 12, 35, 11, true, "left", true),
      make("issueDate", "Issue Date", 62, 12, 28, 11, false, "right", true),
      make("studentName", "Student Name", 10, 20, 50, 12, true, "left", true),
      make("principalSignature", "Principal Sign", 66, 84, 24, 10, false, "center", true),
    ];
  }
  return [
    make("schoolLogo", "School Logo", 6, 5, 14, 10, false, "left", true),
    make("certNumber", "Cert No.", 10, 24, 36, 11, true, "left", true),
    make("issueDate", "Issue Date", 62, 24, 28, 11, false, "right", true),
    make("studentName", "Student Name", 10, 42, 60, 14, true, "left", true),
    make("guardianName", "Guardian Name", 10, 49, 55, 11, false, "left", true),
    make("motherName", "Mother Name", 10, 54, 55, 11, false, "left", false),
    make("admissionNumber", "Admission No.", 10, 59, 45, 11, true, "left", true),
    make("classSection", "Class / Section", 58, 59, 34, 11, false, "left", true),
    make("dob", "DOB", 10, 64, 40, 11, false, "left", true),
    make("sessionName", "Session", 58, 64, 34, 11, false, "left", true),
    make("address", "Address", 10, 70, 78, 10, false, "left", false),
    make("principalSignature", "Principal Sign", 66, 83, 24, 10, false, "center", true),
  ];
}

function reflowVisibleFields(currentFields, docType, side, orientation = "portrait") {
  const isId = docType === "id_card";
  const isLandscape = isId && orientation === "landscape";
  const visibleFields = currentFields.filter((f) => f.visible !== false);
  if (!visibleFields.length) return currentFields;

  // Define clean safe zones & spacing by document type
  const headerKeys = new Set(["schoolLogo"]);
  const footerKeys = new Set(["barcode", "principalSignature"]);
  const bodyFields = visibleFields.filter((f) => !headerKeys.has(f.key) && !footerKeys.has(f.key));

  const topStart = isId ? (isLandscape ? 26 : 36) : side === "back" ? 18 : 26;
  const bottomEnd = isId ? (isLandscape ? 78 : 80) : 78;
  const availableH = Math.max(20, bottomEnd - topStart);

  // Assign weighted heights so multi-line blocks (rules/address) get extra breathing room
  const weightOf = (f) => {
    if (f.key === "backContent") return 2.8;
    if (f.key === "address") return 1.5;
    if (f.key === "studentName" || f.key === "backTitle") return 1.25;
    return 1;
  };
  const totalWeight = bodyFields.reduce((sum, f) => sum + weightOf(f), 0) || 1;
  const unitH = availableH / totalWeight;

  const placed = new Map();

  // Header items
  const logo = visibleFields.find((f) => f.key === "schoolLogo");
  if (logo) {
    placed.set(logo.id, isId && !isLandscape ? { x: 38, y: 4, width: 24, align: "center" } : { x: 5, y: 4, width: isId ? 14 : 13, align: "left" });
  }

  // Body items stacked cleanly with zero overlap
  let cursorY = topStart;
  for (const f of bodyFields) {
    const x = isId && isLandscape ? 32 : 8;
    const width = isId && isLandscape ? 62 : 84;
    const align = isId && !isLandscape ? "center" : f.align || "left";
    placed.set(f.id, {
      x,
      y: Math.round(cursorY * 10) / 10,
      width,
      align,
    });
    cursorY += weightOf(f) * unitH;
  }

  // Footer items
  const barcode = visibleFields.find((f) => f.key === "barcode");
  const sig = visibleFields.find((f) => f.key === "principalSignature");
  if (barcode && sig) {
    placed.set(barcode.id, isId && !isLandscape ? { x: 10, y: 84, width: 46, align: "left" } : { x: 6, y: 83, width: 46, align: "left" });
    placed.set(sig.id, isId && !isLandscape ? { x: 60, y: 84, width: 32, align: "center" } : { x: 64, y: 82, width: 28, align: "center" });
  } else if (barcode) {
    placed.set(barcode.id, { x: 18, y: 84, width: 64, align: "center" });
  } else if (sig) {
    placed.set(sig.id, isId && !isLandscape ? { x: 32, y: 84, width: 36, align: "center" } : { x: 66, y: 82, width: 26, align: "center" });
  }

  return currentFields.map((f) => {
    const next = placed.get(f.id);
    return next ? { ...f, ...next } : f;
  });
}

const CANVAS_FIELD_PRESETS = [
  { key: "studentName", label: "Student Name", width: 65, fontSize: 13, bold: true },
  { key: "admissionNumber", label: "Admission No.", width: 45, fontSize: 11, bold: true },
  { key: "classSection", label: "Class / Section", width: 45, fontSize: 11, bold: false },
  { key: "dob", label: "DOB", width: 40, fontSize: 10, bold: false },
  { key: "guardianName", label: "Guardian Name", width: 55, fontSize: 10, bold: false },
  { key: "motherName", label: "Mother Name", width: 55, fontSize: 10, bold: false },
  { key: "guardianPhone", label: "Phone", width: 45, fontSize: 10, bold: false },
  { key: "bloodGroup", label: "Blood Group", width: 25, fontSize: 10, bold: true },
  { key: "address", label: "Address", width: 70, fontSize: 9, bold: false },
  { key: "sessionName", label: "Session", width: 40, fontSize: 10, bold: false },
  { key: "issueDate", label: "Issue Date", width: 35, fontSize: 10, bold: false },
  { key: "certNumber", label: "Cert No.", width: 35, fontSize: 10, bold: true },
  { key: "attendanceSummary", label: "Attendance", width: 45, fontSize: 10, bold: false },
  { key: "overallPercent", label: "Overall %", width: 30, fontSize: 12, bold: true },
  { key: "overallGrade", label: "Overall Grade", width: 25, fontSize: 12, bold: true },
  { key: "barcode", label: "Barcode", width: 50, fontSize: 10, bold: false },
  { key: "schoolLogo", label: "School Logo", width: 18, fontSize: 10, bold: false },
  { key: "principalSignature", label: "Principal Sign", width: 25, fontSize: 10, bold: false },
  { key: "customText", label: "Custom Text", width: 50, fontSize: 11, bold: false },
];

const DOC_TYPES = [
  { id: "report_card", label: "Report Card", icon: FileSpreadsheet },
  { id: "transfer", label: "Transfer Cert (TC)", icon: FileCheck2 },
  { id: "bonafide", label: "Bonafide", icon: FileBadge2 },
  { id: "id_card", label: "ID Card", icon: CreditCard },
];

const CONTROL_TABS = [
  { id: "branding", label: "Branding", icon: Palette },
  { id: "template", label: "Template", icon: SlidersHorizontal },
  { id: "students", label: "Students", icon: Users },
];

const TEMPLATE_TOKENS = [
  "{studentName}",
  "{admissionNumber}",
  "{guardianName}",
  "{className}",
  "{sectionName}",
  "{sessionName}",
  "{dob}",
  "{purpose}",
  "{conduct}",
  "{reason}",
  "{issueDate}",
];

const SAMPLE_STUDENT = {
  id: "sample",
  fullName: "Aarav Sharma",
  admissionNumber: "ADM-2026-001",
  dateOfBirth: "2014-05-12",
  guardianName: "Rajesh Sharma",
  motherName: "Priya Sharma",
  guardianPhone: "9876543210",
  address: "12 Park Road, New Delhi",
  bloodGroup: "O+",
  admissionDate: "2022-04-04",
  className: "Class 6",
  sectionName: "A",
  sessionName: "2026-2027",
  attendance: { present: 162, absent: 8, total: 170, percent: 95.3 },
  examResult: {
    examTitle: "Mid-Term Examination",
    totalObtained: 438,
    totalMax: 500,
    percent: 87.6,
    grade: "A2",
    resultStatus: "PASS",
    subjects: [
      { subjectId: "1", subjectName: "English", maxMarks: 100, passingMarks: 33, marksObtained: 88, grade: "A2", gradePoint: 9, remark: "Excellent" },
      { subjectId: "2", subjectName: "Mathematics", maxMarks: 100, passingMarks: 33, marksObtained: 94, grade: "A1", gradePoint: 10, remark: "Outstanding" },
      { subjectId: "3", subjectName: "Science", maxMarks: 100, passingMarks: 33, marksObtained: 86, grade: "A2", gradePoint: 9, remark: "Excellent" },
      { subjectId: "4", subjectName: "Social Studies", maxMarks: 100, passingMarks: 33, marksObtained: 82, grade: "A2", gradePoint: 9, remark: "Very Good" },
      { subjectId: "5", subjectName: "Hindi", maxMarks: 100, passingMarks: 33, marksObtained: 88, grade: "A2", gradePoint: 9, remark: "Excellent" },
    ],
  },
};

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

export function DocumentDesignerPage({ token, workspaceSessionId, roles = [] }) {
  const canEdit = roles.some((r) =>
    ["admin", "principal", "academic_coordinator", "registrar"].includes(r),
  );
  const canApprove = roles.some((r) => ["admin", "principal"].includes(r));

  const [docType, setDocType] = useState("report_card");
  const [designSide, setDesignSide] = useState("front");
  const [controlTab, setControlTab] = useState("branding");
  const [zoom, setZoom] = useState(1);
  const [studioOpen, setStudioOpen] = useState(false);
  const [selectedFieldId, setSelectedFieldId] = useState(null);
  const [approving, setApproving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [config, setConfig] = useState(null);
  const [filters, setFilters] = useState({ sessions: [], classes: [], sections: [], exams: [] });
  const [sessionId, setSessionId] = useState(workspaceSessionId || "");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");
  const [examId, setExamId] = useState("");
  const [students, setStudents] = useState([]);
  const [selectedIds, setSelectedIds] = useState([]);
  const [search, setSearch] = useState("");
  const [previewIndex, setPreviewIndex] = useState(0);

  const [issueDate, setIssueDate] = useState(todayIso);
  const [purpose, setPurpose] = useState("");
  const [tcReason, setTcReason] = useState("");
  const [tcConduct, setTcConduct] = useState("");

  const loadBatch = useCallback(
    async (opts = {}, signal) => {
      setLoading(true);
      setError("");
      try {
        const res = await fetchDocumentBatchData(
          token,
          {
            sessionId: opts.sessionId ?? sessionId,
            classId: opts.classId ?? classId,
            sectionId: opts.sectionId ?? sectionId,
            examId: opts.examId ?? examId,
          },
          signal,
        );
        if (signal?.aborted) return;
        setFilters(res.filters || { sessions: [], classes: [], sections: [], exams: [] });
        if (!sessionId && res.activeSessionId) setSessionId(res.activeSessionId);
        setConfig((prev) => (opts.preserveConfig && prev ? prev : res.template));
        const list = res.students || [];
        setStudents(list);
        setSelectedIds(list.slice(0, Math.min(list.length, 20)).map((s) => s.id));
        setPreviewIndex(0);
      } catch (err) {
        if (!signal?.aborted) {
          setError(err?.message || "Could not load document designer data.");
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [token, sessionId, classId, sectionId, examId],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      loadBatch({ preserveConfig: Boolean(config) }, controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [sessionId, classId, sectionId, examId]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredSections = useMemo(
    () => (classId ? filters.sections.filter((s) => s.classId === classId) : filters.sections),
    [filters.sections, classId],
  );

  const visibleStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.admissionNumber.toLowerCase().includes(q),
    );
  }, [students, search]);

  const exportStudents = useMemo(() => {
    const chosen = students.filter((s) => selectedIds.includes(s.id));
    return chosen.length ? chosen : [SAMPLE_STUDENT];
  }, [students, selectedIds]);

  const activeStudent = exportStudents[Math.min(previewIndex, exportStudents.length - 1)] || SAMPLE_STUDENT;

  const updateBranding = (key, value) => {
    setConfig((prev) => ({ ...prev, branding: { ...prev.branding, [key]: value } }));
  };

  const updateTemplate = (type, key, value) => {
    setConfig((prev) => ({
      ...prev,
      templates: {
        ...prev.templates,
        [type]: { ...prev.templates[type], [key]: value },
      },
    }));
  };

  const handleImageUpload = async (field, event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 240_000) {
      setError("Please choose an image smaller than 240 KB.");
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      updateBranding(field, dataUrl);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  };

  const handleSave = async () => {
    if (!config || !canEdit) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await saveDocumentTemplate(token, {
        branding: config.branding,
        gradingScale: config.gradingScale,
        templates: config.templates,
      });
      setConfig(saved);
      setNotice("Template settings saved.");
    } catch (err) {
      setError(err?.message || "Failed to save template settings.");
    } finally {
      setSaving(false);
    }
  };

  const updateGradeBand = (idx, field, value) => {
    setConfig((prev) => {
      const next = prev.gradingScale.map((row, i) =>
        i === idx ? { ...row, [field]: value } : row,
      );
      return { ...prev, gradingScale: next };
    });
  };

  const toggleStudent = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const isBackSide = designSide === "back";
  const bgFieldKey = isBackSide ? "backBackgroundDataUrl" : "backgroundDataUrl";
  const fieldsFieldKey = isBackSide ? "backCanvasFields" : "canvasFields";

  const handleBackgroundUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 1_000_000) {
      setError("Please upload a template image smaller than 1 MB.");
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setConfig((prev) => {
        const curTpl = prev.templates[docType] || {};
        const currentFields = curTpl[fieldsFieldKey] || [];
        const nextFields = currentFields.length
          ? currentFields
          : getAutoLayoutFields(
              docType,
              designSide,
              curTpl.orientation || "portrait",
              prev.branding?.primaryColor || "#141533",
            );
        return {
          ...prev,
          templates: {
            ...prev.templates,
            [docType]: {
              ...curTpl,
              [bgFieldKey]: dataUrl,
              [fieldsFieldKey]: nextFields,
              useCustomTemplate: true,
              ...(isBackSide ? { enableBackSide: true } : {}),
              status: "draft",
            },
          },
        };
      });
      setNotice(`Template uploaded & all fields auto-placed! Toggle what to show/hide and drag any field to fine-tune.`);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  };

  const addCanvasField = (preset) => {
    const id = `fld-${crypto.randomUUID().slice(0, 8)}`;
    const existing = config?.templates?.[docType]?.[fieldsFieldKey] || [];
    const offset = (existing.length % 7) * 8;
    const nextField = {
      id,
      key: preset.key,
      label: preset.label,
      customText: preset.key === "customText" ? "Custom label" : "",
      x: 10,
      y: Math.min(82, 18 + offset),
      width: preset.width,
      fontSize: preset.fontSize,
      color: config?.branding?.primaryColor || "#141533",
      bold: preset.bold,
      align: "left",
    };
    updateTemplate(docType, fieldsFieldKey, [...existing, nextField]);
    setSelectedFieldId(id);
  };

  const moveCanvasField = (fieldId, x, y) => {
    setConfig((prev) => {
      const list = prev.templates[docType]?.[fieldsFieldKey] || [];
      return {
        ...prev,
        templates: {
          ...prev.templates,
          [docType]: {
            ...prev.templates[docType],
            [fieldsFieldKey]: list.map((f) => (f.id === fieldId ? { ...f, x, y } : f)),
          },
        },
      };
    });
  };

  const updateCanvasField = (fieldId, patch) => {
    setConfig((prev) => {
      const list = prev.templates[docType]?.[fieldsFieldKey] || [];
      return {
        ...prev,
        templates: {
          ...prev.templates,
          [docType]: {
            ...prev.templates[docType],
            [fieldsFieldKey]: list.map((f) => (f.id === fieldId ? { ...f, ...patch } : f)),
          },
        },
      };
    });
  };

  const removeCanvasField = (fieldId) => {
    const list = config?.templates?.[docType]?.[fieldsFieldKey] || [];
    updateTemplate(docType, fieldsFieldKey, list.filter((f) => f.id !== fieldId));
    if (selectedFieldId === fieldId) setSelectedFieldId(null);
  };

  const handleApprove = async () => {
    if (!config || !canApprove) return;
    setApproving(true);
    setError("");
    setNotice("");
    try {
      await saveDocumentTemplate(token, {
        branding: config.branding,
        gradingScale: config.gradingScale,
        templates: config.templates,
      });
      const updated = await approveDocumentTemplate(token, docType);
      setConfig(updated);
      setNotice(
        docType === "id_card"
          ? "ID Card design approved and published! Every student can now view and print their ID card in their profile."
          : "Template approved and published.",
      );
    } catch (err) {
      setError(err?.message || "Failed to approve template.");
    } finally {
      setApproving(false);
    }
  };

  const renderDocument = (student, idx, interactive = false, side = designSide) => {
    if (!config) return null;
    const tpl = config.templates?.[docType] || {};
    const year = String(issueDate || "").slice(0, 4) || new Date().getFullYear();
    const certNumber = `${tpl.numberPrefix || docType.toUpperCase()}-${year}-${String(idx + 1).padStart(4, "0")}`;
    if (side === "back") {
      return (
        <DocumentBackDoc
          docType={docType}
          student={student}
          config={config}
          issueDate={issueDate}
          certNumber={certNumber}
          interactive={interactive}
          selectedFieldId={selectedFieldId}
          onSelectField={setSelectedFieldId}
          onMoveField={moveCanvasField}
        />
      );
    }
    if (tpl.useCustomTemplate && tpl.backgroundDataUrl) {
      return (
        <CustomCanvasDoc
          docType={docType}
          side="front"
          student={student}
          config={config}
          issueDate={issueDate}
          certNumber={certNumber}
          interactive={interactive}
          selectedFieldId={selectedFieldId}
          onSelectField={setSelectedFieldId}
          onMoveField={moveCanvasField}
        />
      );
    }
    if (docType === "report_card") {
      return <ReportCardDoc student={student} config={config} issueDate={issueDate} />;
    }
    if (docType === "transfer") {
      return (
        <TransferCertDoc
          student={student}
          config={config}
          issueDate={issueDate}
          index={idx + 1}
          reason={tcReason}
          conduct={tcConduct}
        />
      );
    }
    if (docType === "bonafide") {
      return (
        <BonafideCertDoc
          student={student}
          config={config}
          issueDate={issueDate}
          index={idx + 1}
          purpose={purpose}
        />
      );
    }
    return <IdCardDoc student={student} config={config} />;
  };

  const activeTpl = config?.templates?.[docType] || {};
  const isApproved = activeTpl.status === "approved";
  const activeBgUrl = isBackSide ? activeTpl.backBackgroundDataUrl : activeTpl.backgroundDataUrl;
  const selectedField = (activeTpl[fieldsFieldKey] || []).find((f) => f.id === selectedFieldId) || null;

  // Arrow-key nudging for exact placement of the selected field
  useEffect(() => {
    if (!selectedFieldId || !canEdit || !activeTpl.useCustomTemplate || !activeBgUrl) return undefined;
    const onKeyDown = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const step = e.shiftKey ? 2 : 0.5;
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      setConfig((prev) => {
        const list = prev.templates[docType]?.[fieldsFieldKey] || [];
        return {
          ...prev,
          templates: {
            ...prev.templates,
            [docType]: {
              ...prev.templates[docType],
              [fieldsFieldKey]: list.map((f) => {
                if (f.id !== selectedFieldId) return f;
                const nx = e.key === "ArrowLeft" ? f.x - step : e.key === "ArrowRight" ? f.x + step : f.x;
                const ny = e.key === "ArrowUp" ? f.y - step : e.key === "ArrowDown" ? f.y + step : f.y;
                return {
                  ...f,
                  x: Math.min(95, Math.max(0, Math.round(nx * 10) / 10)),
                  y: Math.min(95, Math.max(0, Math.round(ny * 10) / 10)),
                };
              }),
            },
          },
        };
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedFieldId, canEdit, activeTpl.useCustomTemplate, activeBgUrl, docType, fieldsFieldKey]);

  if (loading && !config) {
    return <DataState loading loadingLabel="Loading document designer..." />;
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Document & ID Designer"
        description="Upload custom Canva/Figma templates or use built-in layouts. Approve the ID card design to publish it live to every student's profile."
        actions={
          <StatusPill tone={isApproved ? "success" : "warning"}>
            {isApproved ? (docType === "id_card" ? "Approved · Live for Students" : "Approved") : "Draft"}
          </StatusPill>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2E8F0] bg-white px-4 py-3 shadow-[0_3px_14px_rgba(11,31,73,0.05)] sm:px-5">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#64748B]">
          <StatusPill tone={isApproved ? "success" : "warning"}>
            {isApproved ? (docType === "id_card" ? "Published Live" : "Approved") : "Draft"}
          </StatusPill>
          <span>Template workspace actions</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && (
            <Button
              type="button"
              size="sm"
              onClick={() => setStudioOpen(true)}
              className="rounded-full bg-[#873BE8] px-4 font-bold text-white shadow-xs hover:bg-[#6E27CA]"
            >
              <Sparkles size={15} /> Open Canvas Studio
            </Button>
          )}
          {canEdit && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSave}
              disabled={saving}
              className="rounded-full border-[#CBD5E1] bg-white px-4 font-bold text-[#0B1F49] hover:border-[#94A3B8] hover:bg-[#F8FAFC] hover:text-[#0B1F49]"
            >
              <Save size={15} /> {saving ? "Saving..." : "Save template"}
            </Button>
          )}
          {canApprove && (
            <Button
              type="button"
              size="sm"
              onClick={handleApprove}
              disabled={approving}
              className="rounded-full bg-[#08A66C] px-4 font-bold text-white shadow-xs hover:bg-[#068A59]"
            >
              <CheckCircle2 size={15} /> {approving ? "Approving..." : "Approve & Publish"}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            onClick={() => window.print()}
            className="rounded-full bg-[#1769E8] px-4 font-bold text-white shadow-xs hover:bg-[#1255C2]"
          >
            <Printer size={15} /> Export PDF ({exportStudents.length})
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      {/* Document Type Switcher */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-border bg-card p-1.5">
        {DOC_TYPES.map(({ id, label, icon: Icon }) => {
          const active = docType === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setDocType(id)}
              className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Split Designer */}
      {config && (
        <div className="grid gap-4 xl:grid-cols-[24rem_minmax(0,1fr)] xl:items-start">
          {/* Left Control Panel */}
          <Panel
            title="Design Controls"
            action={
              <div className="flex gap-1 rounded-lg bg-muted p-0.5">
                {CONTROL_TABS.map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setControlTab(id)}
                    className={`rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
                      controlTab === id
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            }
          >
            <div className="management space-y-3 p-4 text-xs">
              {controlTab === "branding" && (
                <>
                  <label className="block">
                    School name
                    <input
                      value={config.branding.schoolName}
                      onChange={(e) => updateBranding("schoolName", e.target.value)}
                      disabled={!canEdit}
                    />
                  </label>
                  <label className="block">
                    Tagline / motto
                    <input
                      value={config.branding.tagline}
                      onChange={(e) => updateBranding("tagline", e.target.value)}
                      disabled={!canEdit}
                    />
                  </label>
                  <label className="block">
                    Address
                    <input
                      value={config.branding.address}
                      onChange={(e) => updateBranding("address", e.target.value)}
                      disabled={!canEdit}
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      Phone
                      <input
                        value={config.branding.phone}
                        onChange={(e) => updateBranding("phone", e.target.value)}
                        disabled={!canEdit}
                      />
                    </label>
                    <label className="block">
                      Affiliation / Code
                      <input
                        value={config.branding.affiliationCode}
                        onChange={(e) => updateBranding("affiliationCode", e.target.value)}
                        disabled={!canEdit}
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      Primary color
                      <input
                        type="color"
                        value={config.branding.primaryColor}
                        onChange={(e) => updateBranding("primaryColor", e.target.value)}
                        disabled={!canEdit}
                        className="h-9 p-1"
                      />
                    </label>
                    <label className="block">
                      Accent color
                      <input
                        type="color"
                        value={config.branding.accentColor}
                        onChange={(e) => updateBranding("accentColor", e.target.value)}
                        disabled={!canEdit}
                        className="h-9 p-1"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      Principal name
                      <input
                        value={config.branding.principalName}
                        onChange={(e) => updateBranding("principalName", e.target.value)}
                        disabled={!canEdit}
                      />
                    </label>
                    <label className="block">
                      Stamp / seal text
                      <input
                        value={config.branding.stampText}
                        onChange={(e) => updateBranding("stampText", e.target.value)}
                        disabled={!canEdit}
                      />
                    </label>
                  </div>

                  {/* Uploads */}
                  <div className="space-y-2 border-t border-border pt-3">
                    <p className="font-semibold text-foreground">Logo & Signatures (max 240 KB each)</p>
                    {[
                      ["logoDataUrl", "School logo"],
                      ["principalSignatureDataUrl", "Principal signature"],
                      ["controllerSignatureDataUrl", "Controller signature"],
                    ].map(([key, label]) => (
                      <div key={key} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-2">
                        <span className="truncate font-medium">{label}</span>
                        <div className="flex items-center gap-1.5">
                          {canEdit && (
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-semibold hover:bg-accent">
                              <Upload size={12} /> Upload
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                                style={{ display: "none" }}
                                onChange={(e) => handleImageUpload(key, e)}
                              />
                            </label>
                          )}
                          {config.branding[key] && canEdit && (
                            <button
                              type="button"
                              onClick={() => updateBranding(key, "")}
                              className="rounded p-1 text-destructive hover:bg-destructive/10"
                              title={`Remove ${label}`}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {controlTab === "template" && (
                <>
                  {/* Built-in Style Preset Gallery */}
                  <div className="space-y-1.5 rounded-xl border border-border bg-muted/30 p-2.5">
                    <span className="text-[11px] font-semibold text-foreground">Built-in Design Theme</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(docType === "id_card"
                        ? [
                            ["classic", "Classic Header"],
                            ["wave", "Curved Wave"],
                            ["modern", "Modern Accent"],
                            ["minimal", "Clean Minimal"],
                          ]
                        : [
                            ["classic", "Classic Clean"],
                            ["formal", "Formal Border"],
                            ["playful", "Playful Kids"],
                            ["warm", "Warm Paper"],
                          ]
                      ).map(([id, label]) => {
                        const active = (activeTpl.stylePreset || "classic") === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            disabled={!canEdit}
                            onClick={() => updateTemplate(docType, "stylePreset", id)}
                            className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-card text-foreground hover:border-primary/50"
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Custom Template Upload & Field Mapper */}
                  <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        Custom Template ({isBackSide ? "Back Side" : "Front Side"})
                      </span>
                      <label className="flex items-center gap-1 text-[11px] font-medium">
                        <input
                          type="checkbox"
                          checked={Boolean(activeTpl.useCustomTemplate)}
                          onChange={(e) => updateTemplate(docType, "useCustomTemplate", e.target.checked)}
                          disabled={!canEdit || !activeBgUrl}
                        />
                        Use
                      </label>
                    </div>
                    <label className="flex items-center gap-1.5 text-[11px] font-medium text-foreground">
                      <input
                        type="checkbox"
                        checked={Boolean(activeTpl.enableBackSide)}
                        onChange={(e) => updateTemplate(docType, "enableBackSide", e.target.checked)}
                        disabled={!canEdit}
                      />
                      Enable back side (prints Front + Back)
                    </label>
                    <div className="flex items-center gap-1.5">
                      {canEdit && (
                        <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-primary/40 bg-card px-2.5 py-2 text-[11px] font-semibold text-primary hover:bg-accent">
                          <Upload size={13} />
                          {activeBgUrl ? `Replace ${designSide} image` : `Upload ${designSide} PNG / JPG / SVG`}
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/svg+xml"
                            style={{ display: "none" }}
                            onChange={handleBackgroundUpload}
                          />
                        </label>
                      )}
                      {activeBgUrl && canEdit && (
                        <button
                          type="button"
                          onClick={() => updateTemplate(docType, bgFieldKey, "")}
                          className="rounded-lg border border-border bg-card p-2 text-destructive hover:bg-destructive/10"
                          title="Remove uploaded template"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>

                    {isBackSide && (
                      <div className="space-y-1.5 border-t border-primary/15 pt-2">
                        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                          <input
                            type="checkbox"
                            checked={activeTpl.showBackRules !== false}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setConfig((prev) => {
                                const cur = prev.templates[docType] || {};
                                let backFields = Array.isArray(cur.backCanvasFields) ? [...cur.backCanvasFields] : [];
                                if (checked) {
                                  if (!backFields.some((f) => f.key === "backTitle")) {
                                    backFields.unshift({
                                      id: "fld-backTitle-back",
                                      key: "backTitle",
                                      label: "Back Heading",
                                      customText: "",
                                      x: 8,
                                      y: docType === "id_card" ? 22 : 10,
                                      width: 84,
                                      fontSize: docType === "id_card" ? 8.5 : 14,
                                      color: prev.branding?.primaryColor || "#141533",
                                      bold: true,
                                      align: "center",
                                      visible: true,
                                    });
                                  }
                                  if (!backFields.some((f) => f.key === "backContent")) {
                                    backFields.splice(1, 0, {
                                      id: "fld-backContent-back",
                                      key: "backContent",
                                      label: "Rules / Instructions",
                                      customText: "",
                                      x: 8,
                                      y: docType === "id_card" ? 30 : 18,
                                      width: 84,
                                      fontSize: docType === "id_card" ? 6.5 : 11,
                                      color: "#334155",
                                      bold: false,
                                      align: "left",
                                      visible: true,
                                    });
                                  }
                                }
                                backFields = backFields.map((f) =>
                                  f.key === "backTitle" || f.key === "backContent"
                                    ? { ...f, visible: checked }
                                    : f,
                                );
                                return {
                                  ...prev,
                                  templates: {
                                    ...prev.templates,
                                    [docType]: { ...cur, showBackRules: checked, backCanvasFields: backFields },
                                  },
                                };
                              });
                            }}
                            disabled={!canEdit}
                          />
                          Show heading & rules on back side
                        </label>
                        {activeTpl.showBackRules !== false && (
                          <>
                            <label className="block text-[10px]">
                              Back-side heading
                              <input
                                value={activeTpl.backTitle || ""}
                                onChange={(e) => updateTemplate(docType, "backTitle", e.target.value)}
                                disabled={!canEdit}
                              />
                            </label>
                            <label className="block text-[10px]">
                              Back-side instructions / rules
                              <textarea
                                rows={3}
                                value={activeTpl.backContent || ""}
                                onChange={(e) => updateTemplate(docType, "backContent", e.target.value)}
                                disabled={!canEdit}
                              />
                            </label>
                          </>
                        )}
                      </div>
                    )}

                    {activeTpl.useCustomTemplate && activeBgUrl && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-semibold text-foreground">
                            Show / hide fields (drag on preview to move)
                          </span>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                const current = activeTpl[fieldsFieldKey] || [];
                                const next = current.length
                                  ? reflowVisibleFields(current, docType, designSide, activeTpl.orientation || "portrait")
                                  : getAutoLayoutFields(
                                      docType,
                                      designSide,
                                      activeTpl.orientation || "portrait",
                                      config.branding?.primaryColor || "#141533",
                                    );
                                updateTemplate(docType, fieldsFieldKey, next);
                                setSelectedFieldId(null);
                                setNotice("Selected fields arranged cleanly without changing your selection.");
                              }}
                              className="text-[10px] font-semibold text-primary hover:underline"
                            >
                              Auto-place all
                            </button>
                          )}
                        </div>
                        <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
                          {(activeTpl[fieldsFieldKey] || []).map((field) => {
                            const visible = field.visible !== false;
                            const isSel = selectedFieldId === field.id;
                            return (
                              <div
                                key={field.id}
                                className={`flex items-center justify-between rounded-md border px-2 py-1 text-[11px] ${
                                  isSel
                                    ? "border-primary bg-primary/10 font-semibold"
                                    : "border-border bg-card"
                                }`}
                              >
                                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5">
                                  <input
                                    type="checkbox"
                                    checked={visible}
                                    disabled={!canEdit}
                                    onChange={(e) =>
                                      updateCanvasField(field.id, { visible: e.target.checked })
                                    }
                                  />
                                  <span className={`truncate ${visible ? "text-foreground" : "text-muted-foreground line-through"}`}>
                                    {field.label}
                                  </span>
                                </label>
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedFieldId(field.id)}
                                    className="ml-2 text-[10px] font-semibold text-primary hover:underline"
                                  >
                                    Style
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() =>
                              addCanvasField(
                                CANVAS_FIELD_PRESETS.find((p) => p.key === "customText") ||
                                  CANVAS_FIELD_PRESETS[0],
                              )
                            }
                            className="w-full rounded-md border border-dashed border-border bg-card py-1 text-[10px] font-semibold text-muted-foreground hover:border-primary hover:text-primary"
                          >
                            + Add extra custom text
                          </button>
                        )}
                        {selectedField && canEdit && (
                          <div className="space-y-1.5 rounded-lg border border-border bg-card p-2">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-foreground">{selectedField.label}</span>
                              <button
                                type="button"
                                onClick={() => removeCanvasField(selectedField.id)}
                                className="text-destructive hover:underline text-[10px] font-semibold"
                              >
                                Remove
                              </button>
                            </div>
                            {selectedField.key === "customText" && (
                              <input
                                value={selectedField.customText || ""}
                                onChange={(e) => updateCanvasField(selectedField.id, { customText: e.target.value })}
                                placeholder="Text value"
                              />
                            )}
                            <div className="grid grid-cols-3 gap-1.5">
                              <label className="block text-[10px]">
                                Size px
                                <input
                                  type="number"
                                  min={6}
                                  max={48}
                                  value={selectedField.fontSize}
                                  onChange={(e) => updateCanvasField(selectedField.id, { fontSize: Number(e.target.value) || 10 })}
                                />
                              </label>
                              <label className="block text-[10px]">
                                Width %
                                <input
                                  type="number"
                                  min={6}
                                  max={95}
                                  value={selectedField.width}
                                  onChange={(e) => updateCanvasField(selectedField.id, { width: Number(e.target.value) || 40 })}
                                />
                              </label>
                              <label className="block text-[10px]">
                                Color
                                <input
                                  type="color"
                                  value={selectedField.color}
                                  onChange={(e) => updateCanvasField(selectedField.id, { color: e.target.value })}
                                  className="h-8 p-0.5"
                                />
                              </label>
                            </div>
                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <label className="flex items-center gap-1 text-[10px] font-medium">
                                <input
                                  type="checkbox"
                                  checked={Boolean(selectedField.bold)}
                                  onChange={(e) => updateCanvasField(selectedField.id, { bold: e.target.checked })}
                                />
                                Bold
                              </label>
                              <select
                                className="h-7 w-24 text-[10px]"
                                value={selectedField.align || "left"}
                                onChange={(e) => updateCanvasField(selectedField.id, { align: e.target.value })}
                              >
                                <option value="left">Left</option>
                                <option value="center">Center</option>
                                <option value="right">Right</option>
                              </select>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <label className="block">
                    Document title
                    <input
                      value={config.templates[docType]?.title || ""}
                      onChange={(e) => updateTemplate(docType, "title", e.target.value)}
                      disabled={!canEdit}
                    />
                  </label>
                  {docType !== "id_card" && (
                    <label className="block">
                      Subtitle
                      <input
                        value={config.templates[docType]?.subtitle || ""}
                        onChange={(e) => updateTemplate(docType, "subtitle", e.target.value)}
                        disabled={!canEdit}
                      />
                    </label>
                  )}

                  {docType === "report_card" && (
                    <>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        {[
                          ["showLogo", "Show logo"],
                          ["showAttendance", "Show attendance"],
                          ["showGradingScale", "Show grading scale"],
                          ["showGradePoint", "Show grade point"],
                          ["showRemarks", "Show remarks"],
                          ["showResultStatus", "Show result status"],
                          ["showWatermark", "Show watermark"],
                        ].map(([k, lbl]) => (
                          <label key={k} className="flex items-center gap-1.5 font-medium">
                            <input
                              type="checkbox"
                              checked={Boolean(config.templates.report_card[k])}
                              onChange={(e) => updateTemplate("report_card", k, e.target.checked)}
                              disabled={!canEdit}
                            />
                            {lbl}
                          </label>
                        ))}
                      </div>
                      <label className="block">
                        Footer note
                        <input
                          value={config.templates.report_card.footerNote || ""}
                          onChange={(e) => updateTemplate("report_card", "footerNote", e.target.value)}
                          disabled={!canEdit}
                        />
                      </label>
                      <div className="space-y-1.5 border-t border-border pt-3">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-foreground">Grading Scale</span>
                          {canEdit && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setConfig((prev) => ({
                                  ...prev,
                                  gradingScale: [
                                    ...prev.gradingScale,
                                    { grade: "X", minPercent: 0, maxPercent: 0, gradePoint: 0, remark: "" },
                                  ],
                                }))
                              }
                            >
                              <Plus size={12} /> Add band
                            </Button>
                          )}
                        </div>
                        <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                          {config.gradingScale.map((band, idx) => (
                            <div key={idx} className="grid grid-cols-[3rem_3.2rem_3.2rem_1fr_auto] items-center gap-1">
                              <input
                                value={band.grade}
                                onChange={(e) => updateGradeBand(idx, "grade", e.target.value)}
                                disabled={!canEdit}
                                aria-label="Grade"
                              />
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={band.minPercent}
                                onChange={(e) => updateGradeBand(idx, "minPercent", Number(e.target.value))}
                                disabled={!canEdit}
                                aria-label="Min percent"
                              />
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={band.maxPercent}
                                onChange={(e) => updateGradeBand(idx, "maxPercent", Number(e.target.value))}
                                disabled={!canEdit}
                                aria-label="Max percent"
                              />
                              <input
                                value={band.remark}
                                onChange={(e) => updateGradeBand(idx, "remark", e.target.value)}
                                disabled={!canEdit}
                                placeholder="Remark"
                              />
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfig((prev) => ({
                                      ...prev,
                                      gradingScale: prev.gradingScale.filter((_, i) => i !== idx),
                                    }))
                                  }
                                  className="p-1 text-destructive hover:bg-destructive/10 rounded"
                                  title="Delete band"
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {(docType === "transfer" || docType === "bonafide") && (
                    <>
                      <label className="block">
                        Number prefix
                        <input
                          value={config.templates[docType].numberPrefix || ""}
                          onChange={(e) => updateTemplate(docType, "numberPrefix", e.target.value)}
                          disabled={!canEdit}
                        />
                      </label>
                      <label className="block">
                        Body text
                        <textarea
                          rows={5}
                          value={config.templates[docType].bodyText || ""}
                          onChange={(e) => updateTemplate(docType, "bodyText", e.target.value)}
                          disabled={!canEdit}
                        />
                      </label>
                      <div className="flex flex-wrap gap-1">
                        {TEMPLATE_TOKENS.map((tok) => (
                          <button
                            key={tok}
                            type="button"
                            disabled={!canEdit}
                            onClick={() =>
                              updateTemplate(
                                docType,
                                "bodyText",
                                `${config.templates[docType].bodyText || ""} ${tok}`,
                              )
                            }
                            className="rounded border border-border bg-muted px-1.5 py-0.5 text-[10px] font-medium hover:bg-accent"
                          >
                            {tok}
                          </button>
                        ))}
                      </div>
                      <label className="flex items-center gap-1.5 font-medium">
                        <input
                          type="checkbox"
                          checked={Boolean(config.templates[docType].showLogo)}
                          onChange={(e) => updateTemplate(docType, "showLogo", e.target.checked)}
                          disabled={!canEdit}
                        />
                        Show logo
                      </label>
                      <label className="flex items-center gap-1.5 font-medium">
                        <input
                          type="checkbox"
                          checked={Boolean(config.templates[docType].showWatermark)}
                          onChange={(e) => updateTemplate(docType, "showWatermark", e.target.checked)}
                          disabled={!canEdit}
                        />
                        Show watermark
                      </label>
                      <label className="block">
                        Footer note
                        <input
                          value={config.templates[docType].footerNote || ""}
                          onChange={(e) => updateTemplate(docType, "footerNote", e.target.value)}
                          disabled={!canEdit}
                        />
                      </label>
                    </>
                  )}

                  {docType === "id_card" && (
                    <>
                      <label className="block">
                        Card orientation (CR80 · 85.6 × 54 mm)
                        <select
                          value={config.templates.id_card.orientation || "portrait"}
                          onChange={(e) => updateTemplate("id_card", "orientation", e.target.value)}
                          disabled={!canEdit}
                        >
                          <option value="portrait">Portrait (vertical)</option>
                          <option value="landscape">Landscape (horizontal)</option>
                        </select>
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="block">
                          Valid upto
                          <input
                            placeholder="e.g. Mar 2027"
                            value={config.templates.id_card.validUpto || ""}
                            onChange={(e) => updateTemplate("id_card", "validUpto", e.target.value)}
                            disabled={!canEdit}
                          />
                        </label>
                        <label className="block">
                          Emergency contact
                          <input
                            value={config.templates.id_card.emergencyContact || ""}
                            onChange={(e) => updateTemplate("id_card", "emergencyContact", e.target.value)}
                            disabled={!canEdit}
                          />
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        {[
                          ["showLogo", "Show logo"],
                          ["showDob", "Show DOB"],
                          ["showBloodGroup", "Show blood group"],
                          ["showGuardianPhone", "Show phone"],
                          ["showAddress", "Show address"],
                          ["showSignature", "Show signature"],
                          ["showBarcode", "Show barcode"],
                        ].map(([k, lbl]) => (
                          <label key={k} className="flex items-center gap-1.5 font-medium">
                            <input
                              type="checkbox"
                              checked={Boolean(config.templates.id_card[k])}
                              onChange={(e) => updateTemplate("id_card", k, e.target.checked)}
                              disabled={!canEdit}
                            />
                            {lbl}
                          </label>
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}

              {controlTab === "students" && (
                <>
                  <label className="block">
                    Academic session
                    <select value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
                      <option value="">All / latest</option>
                      {filters.sessions.map((s) => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      Class
                      <select value={classId} onChange={(e) => { setClassId(e.target.value); setSectionId(""); }}>
                        <option value="">All classes</option>
                        {filters.classes.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      Section
                      <select value={sectionId} onChange={(e) => setSectionId(e.target.value)}>
                        <option value="">All sections</option>
                        {filteredSections.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {docType === "report_card" && (
                    <label className="block">
                      Exam (for marks)
                      <select value={examId} onChange={(e) => setExamId(e.target.value)}>
                        <option value="">Select exam…</option>
                        {filters.exams.map((ex) => (
                          <option key={ex.id} value={ex.id}>{ex.title}</option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="block">
                    Issue date
                    <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
                  </label>

                  {docType === "bonafide" && (
                    <label className="block">
                      Purpose override
                      <input
                        placeholder={config.templates.bonafide.defaultPurpose}
                        value={purpose}
                        onChange={(e) => setPurpose(e.target.value)}
                      />
                    </label>
                  )}
                  {docType === "transfer" && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        Conduct
                        <input
                          placeholder={config.templates.transfer.defaultConduct}
                          value={tcConduct}
                          onChange={(e) => setTcConduct(e.target.value)}
                        />
                      </label>
                      <label className="block">
                        Reason
                        <input
                          placeholder="Leaving reason"
                          value={tcReason}
                          onChange={(e) => setTcReason(e.target.value)}
                        />
                      </label>
                    </div>
                  )}

                  <div className="space-y-1.5 border-t border-border pt-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">
                        Selected: {selectedIds.length} / {students.length}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedIds(visibleStudents.map((s) => s.id))}
                          className="font-semibold text-primary hover:underline"
                        >
                          Select all
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedIds([])}
                          className="font-semibold text-muted-foreground hover:underline"
                        >
                          Clear
                        </button>
                      </div>
                    </div>
                    <input
                      type="search"
                      placeholder="Search student or admission no…"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                    <div className="max-h-60 space-y-1 overflow-y-auto pr-1">
                      {visibleStudents.length ? (
                        visibleStudents.map((st) => (
                          <label
                            key={st.id}
                            className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-2.5 py-1.5 hover:bg-muted/50"
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <input
                                type="checkbox"
                                checked={selectedIds.includes(st.id)}
                                onChange={() => toggleStudent(st.id)}
                              />
                              <span className="truncate font-medium">{st.fullName}</span>
                            </span>
                            <span className="shrink-0 text-[10px] text-muted-foreground">
                              {st.className}-{st.sectionName}
                            </span>
                          </label>
                        ))
                      ) : (
                        <p className="py-3 text-center text-muted-foreground">
                          No students found — live preview uses sample data.
                        </p>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </Panel>

          {/* Right Live Preview */}
          <Panel
            title={`Live Preview · ${activeStudent.fullName} (${isBackSide ? "Back" : "Front"})${activeStudent.id === "sample" ? " (Sample)" : ""}`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                {docType === "id_card" && (
                  <div className="flex rounded-lg bg-muted p-0.5 text-xs">
                    {[1, 1.5, 2].map((z) => (
                      <button
                        key={z}
                        type="button"
                        onClick={() => setZoom(z)}
                        className={`rounded-md px-2 py-1 font-semibold transition-colors ${
                          zoom === z
                            ? "bg-card text-foreground shadow-xs"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {Math.round(z * 100)}%
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex rounded-lg bg-muted p-0.5 text-xs">
                  {[["front", "Front Side"], ["back", "Back Side"]].map(([sideKey, label]) => (
                    <button
                      key={sideKey}
                      type="button"
                      onClick={() => {
                        setDesignSide(sideKey);
                        setSelectedFieldId(null);
                        setControlTab("template");
                      }}
                      className={`rounded-md px-2.5 py-1 font-semibold transition-colors ${
                        designSide === sideKey
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {exportStudents.length > 1 && (
                  <div className="flex items-center gap-1.5 text-xs">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
                      disabled={previewIndex === 0}
                    >
                      <ChevronLeft size={14} />
                    </Button>
                    <span className="tabular-nums font-medium">
                      {previewIndex + 1} / {exportStudents.length}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPreviewIndex((i) => Math.min(exportStudents.length - 1, i + 1))}
                      disabled={previewIndex >= exportStudents.length - 1}
                    >
                      <ChevronRight size={14} />
                    </Button>
                  </div>
                )}
              </div>
            }
          >
            {/* Floating inline toolbar when a custom field is selected */}
            {selectedField && canEdit && activeTpl.useCustomTemplate && activeBgUrl && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 border-b border-border bg-primary/5 px-3 py-2 text-xs">
                <span className="mr-1 font-bold text-primary">{selectedField.label}</span>
                <button
                  type="button"
                  onClick={() => updateCanvasField(selectedField.id, { fontSize: Math.max(6, (Number(selectedField.fontSize) || 10) - 1) })}
                  className="rounded border border-border bg-card px-2 py-0.5 font-bold hover:bg-accent"
                  title="Smaller font"
                >
                  −
                </button>
                <span className="w-8 text-center tabular-nums font-semibold">{selectedField.fontSize}px</span>
                <button
                  type="button"
                  onClick={() => updateCanvasField(selectedField.id, { fontSize: Math.min(48, (Number(selectedField.fontSize) || 10) + 1) })}
                  className="rounded border border-border bg-card px-2 py-0.5 font-bold hover:bg-accent"
                  title="Larger font"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => updateCanvasField(selectedField.id, { bold: !selectedField.bold })}
                  className={`rounded border px-2 py-0.5 font-extrabold ${
                    selectedField.bold ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent"
                  }`}
                  title="Toggle bold"
                >
                  B
                </button>
                <input
                  type="color"
                  aria-label="Text color"
                  value={selectedField.color || "#141533"}
                  onChange={(e) => updateCanvasField(selectedField.id, { color: e.target.value })}
                  className="h-6 w-7 cursor-pointer rounded border border-border bg-card p-0.5"
                />
                {["left", "center", "right"].map((al) => (
                  <button
                    key={al}
                    type="button"
                    onClick={() => updateCanvasField(selectedField.id, { align: al })}
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                      (selectedField.align || "left") === al
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card hover:bg-accent"
                    }`}
                  >
                    {al[0]}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => updateCanvasField(selectedField.id, { showLabel: !selectedField.showLabel })}
                  className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                    selectedField.showLabel ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-accent"
                  }`}
                  title="Show prefix label like DOB:, Ph:, Adm:"
                >
                  Label:
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateCanvasField(selectedField.id, {
                      x: Math.round((50 - (Number(selectedField.width) || 40) / 2) * 10) / 10,
                    })
                  }
                  className="rounded border border-border bg-card px-2 py-0.5 text-[10px] font-semibold hover:bg-accent"
                  title="Center horizontally"
                >
                  Center
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateCanvasField(selectedField.id, { visible: false });
                    setSelectedFieldId(null);
                  }}
                  className="rounded border border-destructive/30 bg-card px-2 py-0.5 text-[10px] font-semibold text-destructive hover:bg-destructive/10"
                  title="Hide field"
                >
                  Hide ×
                </button>
                <span className="ml-1 hidden text-[10px] text-muted-foreground lg:inline">
                  (Arrow keys to nudge)
                </span>
              </div>
            )}
            <div className="flex justify-center overflow-x-auto bg-muted/35 p-6">
              <div
                className={docType === "id_card" ? "origin-top py-4 transition-transform" : "w-full max-w-[210mm]"}
                style={docType === "id_card" ? { transform: `scale(${zoom})`, marginBottom: zoom > 1 ? `${(zoom - 1) * 140}px` : undefined } : undefined}
              >
                {renderDocument(activeStudent, previewIndex, canEdit && activeTpl.useCustomTemplate && Boolean(activeBgUrl), designSide)}
              </div>
            </div>
          </Panel>
        </div>
      )}

      {/* Full-screen Konva Canva-style Studio */}
      {studioOpen && config && (
        <KonvaDocumentEditor
          docType={docType}
          orientation={activeTpl.orientation || "portrait"}
          branding={config.branding}
          initialSide={designSide}
          initialFrontDesign={activeTpl.konvaFront || null}
          initialBackDesign={activeTpl.konvaBack || null}
          onClose={() => setStudioOpen(false)}
          onSave={({ side: savedSide, backgroundDataUrl, canvasFields, konvaFront, konvaBack }) => {
            const isBack = savedSide === "back";
            setConfig((prev) => ({
              ...prev,
              templates: {
                ...prev.templates,
                [docType]: {
                  ...prev.templates[docType],
                  useCustomTemplate: true,
                  ...(isBack ? { enableBackSide: true } : {}),
                  [isBack ? "backBackgroundDataUrl" : "backgroundDataUrl"]: backgroundDataUrl,
                  [isBack ? "backCanvasFields" : "canvasFields"]: canvasFields,
                  konvaFront,
                  konvaBack,
                  status: "draft",
                },
              },
            }));
            setDesignSide(savedSide);
            setStudioOpen(false);
            setNotice(
              `Canvas Studio design applied to ${savedSide} side! Click "Save template" (or "Approve & Publish") to save it permanently.`,
            );
          }}
        />
      )}

      {/* Bulk Print Output (hidden on screen, rendered cleanly for PDF export) */}
      {config && (
        <div
          id="document-designer-print"
          data-print="document-designer"
          className="hidden print:block"
        >
          {docType === "id_card" ? (
            <div className="grid grid-cols-2 place-items-center gap-5 p-2">
              {exportStudents.flatMap((st, idx) => [
                <div key={`${st.id || idx}-front`} className="break-inside-avoid">
                  {renderDocument(st, idx, false, "front")}
                </div>,
                ...(activeTpl.enableBackSide
                  ? [
                      <div key={`${st.id || idx}-back`} className="break-inside-avoid">
                        {renderDocument(st, idx, false, "back")}
                      </div>,
                    ]
                  : []),
              ])}
            </div>
          ) : (
            exportStudents.flatMap((st, idx) => [
              <div
                key={`${st.id || idx}-front`}
                className={activeTpl.enableBackSide || idx < exportStudents.length - 1 ? "print-page-break" : ""}
              >
                {renderDocument(st, idx, false, "front")}
              </div>,
              ...(activeTpl.enableBackSide
                ? [
                    <div
                      key={`${st.id || idx}-back`}
                      className={idx < exportStudents.length - 1 ? "print-page-break" : ""}
                    >
                      {renderDocument(st, idx, false, "back")}
                    </div>,
                  ]
                : []),
            ])
          )}
        </div>
      )}
    </div>
  );
}
