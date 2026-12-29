import { useEffect, useMemo, useRef, useState } from "react";
import {
  Circle,
  Group,
  Image as KonvaImage,
  Layer,
  Line,
  Rect,
  Stage,
  Star,
  Text,
  Transformer,
} from "react-konva";
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Copy,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  Italic,
  Layers,
  LayoutTemplate,
  Lock,
  Minus,
  Palette,
  Plus,
  Redo2,
  Save,
  Shapes,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Unlock,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import {
  KONVA_COLORS,
  KONVA_DYNAMIC_FIELDS,
  KONVA_FONTS,
  buildKonvaPreset,
  getCanvasDimensions,
} from "@/features/documents/konvaPresets.js";

function useHtmlImage(src) {
  const [loaded, setLoaded] = useState({ src: "", img: null });
  useEffect(() => {
    if (!src) return undefined;
    let active = true;
    const image = new window.Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (active) setLoaded({ src, img: image });
    };
    image.onerror = () => {
      if (active) setLoaded({ src, img: null });
    };
    image.src = src;
    return () => {
      active = false;
    };
  }, [src]);
  return src && loaded.src === src ? loaded.img : null;
}

function ImageNode({ el, commonProps, onSelect, onChange }) {
  const img = useHtmlImage(el.src);
  if (!img) {
    return (
      <Group
        {...commonProps}
        x={el.x}
        y={el.y}
        rotation={el.rotation || 0}
        onClick={onSelect}
        onTap={onSelect}
        onDragEnd={(e) => onChange({ x: Math.round(e.target.x()), y: Math.round(e.target.y()) })}
      >
        <Rect
          width={el.width}
          height={el.height}
          fill="#f1f5f9"
          stroke="#94a3b8"
          strokeWidth={1.5}
          dash={[4, 4]}
          cornerRadius={6}
        />
        <Text
          text={el.label || "IMAGE"}
          width={el.width}
          height={el.height}
          align="center"
          verticalAlign="middle"
          fontSize={10}
          fill="#475569"
        />
      </Group>
    );
  }
  return (
    <KonvaImage
      {...commonProps}
      image={img}
      x={el.x}
      y={el.y}
      width={el.width}
      height={el.height}
      rotation={el.rotation || 0}
      opacity={el.opacity ?? 1}
      onClick={onSelect}
      onTap={onSelect}
      onDragEnd={(e) => onChange({ x: Math.round(e.target.x()), y: Math.round(e.target.y()) })}
    />
  );
}

function BarcodeNode({ el, commonProps, onSelect, onChange }) {
  const bars = useMemo(() => {
    const out = [];
    let seed = 4219;
    let x = 0;
    const count = 34;
    const scale = el.width / 150;
    for (let i = 0; i < count; i += 1) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const bw = ((seed % 3) + 1) * scale;
      if (i % 2 === 0) out.push({ x, width: bw });
      x += bw + 1.5 * scale;
    }
    return out;
  }, [el.width]);

  return (
    <Group
      {...commonProps}
      x={el.x}
      y={el.y}
      rotation={el.rotation || 0}
      onClick={onSelect}
      onTap={onSelect}
      onDragEnd={(e) => onChange({ x: Math.round(e.target.x()), y: Math.round(e.target.y()) })}
    >
      <Rect width={el.width} height={el.height} fill="transparent" />
      {bars.map((b, i) => (
        <Rect key={i} x={b.x} y={0} width={b.width} height={el.height} fill={el.fill || "#141533"} />
      ))}
    </Group>
  );
}

function BgImageNode({ src, width, height }) {
  const img = useHtmlImage(src);
  if (!img) return null;
  return <KonvaImage image={img} x={0} y={0} width={width} height={height} listening={false} />;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });
}

function getSampleText(el) {
  if (el.kind === "text") return el.text || "Text";
  const match = KONVA_DYNAMIC_FIELDS.find((f) => f.key === el.fieldKey);
  const val = el.text || match?.sample || el.label || "Field";
  if (!el.showLabel || !match) return val;
  const prefixes = {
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
  return `${prefixes[el.fieldKey] || ""}${val}`;
}

export function KonvaDocumentEditor({
  docType,
  orientation = "portrait",
  branding,
  initialSide = "front",
  initialFrontDesign,
  initialBackDesign,
  onSave,
  onClose,
}) {
  const stageRef = useRef(null);
  const trRef = useRef(null);
  const shapeRefs = useRef(new Map());

  const [side, setSide] = useState(initialSide);
  const [railTab, setRailTab] = useState("templates");
  const [zoom, setZoom] = useState(docType === "id_card" ? 1.1 : 0.72);
  const [selectedId, setSelectedId] = useState(null);
  const [showCenterGuide, setShowCenterGuide] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [hideDynamicForExport, setHideDynamicForExport] = useState(false);

  const dims = getCanvasDimensions(docType, orientation);

  const [designs, setDesigns] = useState(() => ({
    front:
      initialFrontDesign ||
      buildKonvaPreset("classic", docType, orientation, branding, "front"),
    back:
      initialBackDesign ||
      buildKonvaPreset("classic", docType, orientation, branding, "back"),
  }));

  const [history, setHistory] = useState({ past: [], future: [] });

  const active = designs[side];
  const selectedEl = active.elements.find((e) => e.id === selectedId) || null;

  const commitActive = (updater) => {
    setHistory((h) => ({ past: [...h.past.slice(-24), designs], future: [] }));
    setDesigns((prev) => ({
      ...prev,
      [side]: typeof updater === "function" ? updater(prev[side]) : updater,
    }));
  };

  const undo = () => {
    setHistory((h) => {
      if (!h.past.length) return h;
      const previous = h.past[h.past.length - 1];
      setDesigns(previous);
      return { past: h.past.slice(0, -1), future: [designs, ...h.future.slice(0, 24)] };
    });
  };

  const redo = () => {
    setHistory((h) => {
      if (!h.future.length) return h;
      const next = h.future[0];
      setDesigns(next);
      return { past: [...h.past, designs], future: h.future.slice(1) };
    });
  };

  const updateElement = (id, patch) => {
    commitActive((cur) => ({
      ...cur,
      elements: cur.elements.map((el) => (el.id === id ? { ...el, ...patch } : el)),
    }));
  };

  const addElement = (el) => {
    const newEl = { ...el, id: `${el.kind}-${crypto.randomUUID().slice(0, 6)}` };
    commitActive((cur) => ({ ...cur, elements: [...cur.elements, newEl] }));
    setSelectedId(newEl.id);
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    commitActive((cur) => ({
      ...cur,
      elements: cur.elements.filter((el) => el.id !== selectedId),
    }));
    setSelectedId(null);
  };

  const duplicateSelected = () => {
    if (!selectedEl) return;
    addElement({ ...selectedEl, x: selectedEl.x + 16, y: selectedEl.y + 16 });
  };

  const moveLayer = (dir, targetId = selectedId) => {
    if (!targetId) return;
    commitActive((cur) => {
      const idx = cur.elements.findIndex((e) => e.id === targetId);
      if (idx === -1) return cur;
      const copy = [...cur.elements];
      const [item] = copy.splice(idx, 1);
      if (dir === "front") {
        copy.push(item);
      } else if (dir === "back") {
        copy.unshift(item);
      } else if (dir === "up") {
        copy.splice(Math.min(copy.length, idx + 1), 0, item);
      } else {
        copy.splice(Math.max(0, idx - 1), 0, item);
      }
      return { ...cur, elements: copy };
    });
  };

  // Sync Konva internal z-order & attach Transformer whenever elements or selection change
  useEffect(() => {
    const tr = trRef.current;
    const layer = tr?.getLayer() || stageRef.current?.getLayers()?.[0];
    if (layer) {
      for (const el of active.elements) {
        const node = shapeRefs.current.get(el.id);
        if (node && typeof node.moveToTop === "function") {
          node.moveToTop();
        }
      }
      if (tr && typeof tr.moveToTop === "function") {
        tr.moveToTop();
      }
      layer.batchDraw();
    }
    if (!tr) return;
    const selectedObj = active.elements.find((e) => e.id === selectedId);
    const node = selectedId && !selectedObj?.locked && !selectedObj?.hidden
      ? shapeRefs.current.get(selectedId)
      : null;
    if (node) {
      tr.nodes([node]);
      tr.getLayer()?.batchDraw();
    } else {
      tr.nodes([]);
      tr.getLayer()?.batchDraw();
    }
  }, [selectedId, active.elements]);

  // Keyboard shortcuts: Delete, Arrow nudge, Undo/Redo
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (!selectedId) return;
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        deleteSelected();
        return;
      }
      const step = e.shiftKey ? 10 : 2;
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        const cur = active.elements.find((x) => x.id === selectedId);
        if (!cur) return;
        updateElement(selectedId, {
          x: e.key === "ArrowLeft" ? cur.x - step : e.key === "ArrowRight" ? cur.x + step : cur.x,
          y: e.key === "ArrowUp" ? cur.y - step : e.key === "ArrowDown" ? cur.y + step : cur.y,
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const handleUploadBg = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 1_000_000) return;
    const dataUrl = await readFileAsDataUrl(file);
    commitActive((cur) => ({ ...cur, bgImage: dataUrl }));
  };

  const handleUploadImageElement = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 600_000) return;
    const dataUrl = await readFileAsDataUrl(file);
    addElement({
      kind: "image",
      label: file.name.slice(0, 20),
      src: dataUrl,
      x: 40,
      y: 40,
      width: 110,
      height: 110,
    });
  };

  const handleDownloadPng = () => {
    const prevSel = selectedId;
    setSelectedId(null);
    setTimeout(() => {
      const uri = stageRef.current?.toDataURL({ pixelRatio: 3 });
      if (uri) {
        const a = document.createElement("a");
        a.href = uri;
        a.download = `${docType}-${side}-design.png`;
        a.click();
      }
      setSelectedId(prevSel);
    }, 40);
  };

  const handleApplyToTemplate = () => {
    setExporting(true);
    setSelectedId(null);
    setHideDynamicForExport(true);

    setTimeout(() => {
      try {
        const stage = stageRef.current;
        const staticPng = stage ? stage.toDataURL({ pixelRatio: 2 }) : "";

        // Convert dynamic Konva elements on BOTH sides into % canvasFields
        const toCanvasFields = (design) =>
          (design?.elements || [])
            .filter((el) => el.kind === "field" || el.kind === "barcode" || el.fieldKey === "schoolLogo" || el.fieldKey === "principalSignature")
            .map((el) => ({
              id: el.id,
              key: el.kind === "barcode" ? "barcode" : el.fieldKey || "studentName",
              label: el.label || el.fieldKey || "Field",
              customText: el.text || "",
              x: Math.min(96, Math.max(0, Math.round((el.x / design.width) * 1000) / 10)),
              y: Math.min(96, Math.max(0, Math.round((el.y / design.height) * 1000) / 10)),
              width: Math.min(95, Math.max(6, Math.round((el.width / design.width) * 1000) / 10)),
              fontSize: Math.max(6, Math.round((el.fontSize || 14) * (docType === "id_card" ? 0.62 : 0.85))),
              color: el.fill || "#141533",
              bold: String(el.fontStyle || "").includes("bold"),
              align: el.align || "left",
              visible: true,
              showLabel: Boolean(el.showLabel),
            }));

        onSave?.({
          side,
          backgroundDataUrl: staticPng,
          canvasFields: toCanvasFields(active),
          konvaFront: designs.front,
          konvaBack: designs.back,
        });
      } finally {
        setHideDynamicForExport(false);
        setExporting(false);
      }
    }, 80);
  };

  const presetList =
    docType === "id_card"
      ? [
          ["classic", "Classic Header"],
          ["wave", "Curved Wave"],
          ["minimal", "Clean Minimal"],
          ["sunset", "Sunset Playful"],
        ]
      : [
          ["classic", "Modern Banner"],
          ["formal", "Formal CBSE"],
          ["playful", "Playful Kids"],
        ];

  const isDynamic = (el) =>
    el.kind === "field" || el.kind === "barcode" || el.fieldKey === "schoolLogo" || el.fieldKey === "principalSignature";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#f1f3fc] text-foreground">
      {/* Top Studio Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-[#141533] px-4 py-2.5 text-white">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 font-bold">
            <Sparkles size={17} className="text-indigo-300" />
            <span>Canvas Studio · {docType.replace("_", " ").toUpperCase()}</span>
          </div>
          <div className="flex rounded-lg bg-white/10 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => { setSide("front"); setSelectedId(null); }}
              className={`rounded-md px-3 py-1 font-semibold transition-colors ${
                side === "front" ? "bg-white text-[#141533]" : "text-white/75 hover:text-white"
              }`}
            >
              Front Side
            </button>
            <button
              type="button"
              onClick={() => { setSide("back"); setSelectedId(null); }}
              className={`rounded-md px-3 py-1 font-semibold transition-colors ${
                side === "back" ? "bg-white text-[#141533]" : "text-white/75 hover:text-white"
              }`}
            >
              Back Side
            </button>
          </div>
          <div className="hidden items-center gap-1 sm:flex">
            <button type="button" onClick={undo} disabled={!history.past.length} className="rounded p-1.5 hover:bg-white/10 disabled:opacity-35" title="Undo (Ctrl+Z)">
              <Undo2 size={15} />
            </button>
            <button type="button" onClick={redo} disabled={!history.future.length} className="rounded p-1.5 hover:bg-white/10 disabled:opacity-35" title="Redo (Ctrl+Y)">
              <Redo2 size={15} />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="hidden items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-xs md:flex">
            <button type="button" onClick={() => setZoom((z) => Math.max(0.4, Math.round((z - 0.15) * 100) / 100))}><Minus size={13} /></button>
            <span className="w-11 text-center tabular-nums font-semibold">{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.15) * 100) / 100))}><Plus size={13} /></button>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleDownloadPng} className="border-white/20 bg-white/10 text-white hover:bg-white/20">
            <Download size={14} /> PNG
          </Button>
          <Button type="button" size="sm" onClick={handleApplyToTemplate} disabled={exporting} className="bg-[#5c6bff] text-white hover:bg-[#4957e6]">
            <Save size={14} /> {exporting ? "Applying..." : "Apply to Template"}
          </Button>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/10" title="Close Studio">
            <X size={18} />
          </button>
        </div>
      </div>

      {/* Contextual Property Bar */}
      <div className="flex min-h-11 flex-wrap items-center gap-2 border-b border-border bg-white px-4 py-1.5 text-xs">
        {selectedEl ? (
          <>
            <span className="font-bold text-[#141533]">{selectedEl.label || selectedEl.kind.toUpperCase()}</span>
            {(selectedEl.kind === "text" || selectedEl.kind === "field") && (
              <>
                <select
                  className="h-7 rounded border border-border bg-card px-1.5 text-xs"
                  value={selectedEl.fontFamily || KONVA_FONTS[0]}
                  onChange={(e) => updateElement(selectedEl.id, { fontFamily: e.target.value })}
                >
                  {KONVA_FONTS.map((f) => (
                    <option key={f} value={f}>{f.split(",")[0]}</option>
                  ))}
                </select>
                <div className="flex items-center rounded border border-border">
                  <button type="button" className="px-1.5 py-0.5 font-bold hover:bg-muted" onClick={() => updateElement(selectedEl.id, { fontSize: Math.max(6, (selectedEl.fontSize || 14) - 1) })}>−</button>
                  <span className="w-8 text-center tabular-nums font-semibold">{selectedEl.fontSize || 14}</span>
                  <button type="button" className="px-1.5 py-0.5 font-bold hover:bg-muted" onClick={() => updateElement(selectedEl.id, { fontSize: Math.min(96, (selectedEl.fontSize || 14) + 1) })}>+</button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const cur = String(selectedEl.fontStyle || "normal");
                    const isBold = cur.includes("bold");
                    const isItalic = cur.includes("italic");
                    const next = `${isBold ? "" : "bold "}${isItalic ? "italic" : ""}`.trim() || "normal";
                    updateElement(selectedEl.id, { fontStyle: next });
                  }}
                  className={`rounded border px-2 py-0.5 font-extrabold ${String(selectedEl.fontStyle || "").includes("bold") ? "border-primary bg-primary text-white" : "border-border"}`}
                  title="Bold"
                >
                  B
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cur = String(selectedEl.fontStyle || "normal");
                    const isBold = cur.includes("bold");
                    const isItalic = cur.includes("italic");
                    const next = `${isBold ? "bold " : ""}${isItalic ? "" : "italic"}`.trim() || "normal";
                    updateElement(selectedEl.id, { fontStyle: next });
                  }}
                  className={`rounded border px-2 py-0.5 ${String(selectedEl.fontStyle || "").includes("italic") ? "border-primary bg-primary text-white" : "border-border"}`}
                  title="Italic"
                >
                  <Italic size={12} />
                </button>
                {["left", "center", "right"].map((a) => (
                  <button
                    key={a}
                    type="button"
                    onClick={() => updateElement(selectedEl.id, { align: a })}
                    className={`rounded border px-1.5 py-0.5 font-semibold uppercase ${selectedEl.align === a ? "border-primary bg-primary text-white" : "border-border"}`}
                  >
                    {a[0]}
                  </button>
                ))}
                {selectedEl.kind === "field" && (
                  <button
                    type="button"
                    onClick={() => updateElement(selectedEl.id, { showLabel: !selectedEl.showLabel })}
                    className={`rounded border px-2 py-0.5 font-semibold ${selectedEl.showLabel ? "border-primary bg-primary text-white" : "border-border"}`}
                    title="Show prefix label like DOB:, Ph:, Adm:"
                  >
                    Label:
                  </button>
                )}
                <input
                  value={selectedEl.text || ""}
                  onChange={(e) => updateElement(selectedEl.id, { text: e.target.value })}
                  placeholder={selectedEl.kind === "field" ? "Sample text" : "Edit text"}
                  className="h-7 w-40 rounded border border-border px-2 text-xs"
                />
              </>
            )}

            <label className="flex items-center gap-1 font-medium">
              Fill
              <input
                type="color"
                value={selectedEl.fill && selectedEl.fill !== "transparent" ? selectedEl.fill : "#141533"}
                onChange={(e) => updateElement(selectedEl.id, { fill: e.target.value })}
                className="h-6 w-7 cursor-pointer rounded border border-border p-0.5"
              />
            </label>

            {(selectedEl.kind === "rect" || selectedEl.kind === "circle" || selectedEl.kind === "photo") && (
              <>
                <label className="flex items-center gap-1 font-medium">
                  Border
                  <input
                    type="color"
                    value={selectedEl.stroke || "#141533"}
                    onChange={(e) => updateElement(selectedEl.id, { stroke: e.target.value, strokeWidth: Math.max(1, selectedEl.strokeWidth || 2) })}
                    className="h-6 w-7 cursor-pointer rounded border border-border p-0.5"
                  />
                </label>
                <label className="flex items-center gap-1 font-medium">
                  Stroke
                  <input
                    type="number"
                    min={0}
                    max={16}
                    value={selectedEl.strokeWidth || 0}
                    onChange={(e) => updateElement(selectedEl.id, { strokeWidth: Number(e.target.value) || 0 })}
                    className="h-7 w-11 rounded border border-border px-1"
                  />
                </label>
                <label className="flex items-center gap-1 font-medium">
                  Radius
                  <input
                    type="number"
                    min={0}
                    max={120}
                    value={selectedEl.cornerRadius || 0}
                    onChange={(e) => updateElement(selectedEl.id, { cornerRadius: Number(e.target.value) || 0 })}
                    className="h-7 w-12 rounded border border-border px-1"
                  />
                </label>
              </>
            )}

            <label className="flex items-center gap-1 font-medium" title="Opacity">
              Opacity
              <input
                type="range"
                min={10}
                max={100}
                value={Math.round((selectedEl.opacity ?? 1) * 100)}
                onChange={(e) => updateElement(selectedEl.id, { opacity: Number(e.target.value) / 100 })}
                className="w-16 accent-primary"
              />
            </label>

            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                onClick={() => updateElement(selectedEl.id, { x: Math.round((active.width - selectedEl.width) / 2) })}
                className="rounded border border-border px-2 py-1 font-semibold hover:bg-muted"
              >
                Center
              </button>
              <button type="button" onClick={() => moveLayer("front")} className="rounded border border-border p-1 hover:bg-muted" title="Bring to front"><ArrowUpToLine size={13} /></button>
              <button type="button" onClick={() => moveLayer("up")} className="rounded border border-border p-1 hover:bg-muted" title="Bring forward"><ArrowUp size={13} /></button>
              <button type="button" onClick={() => moveLayer("down")} className="rounded border border-border p-1 hover:bg-muted" title="Send backward"><ArrowDown size={13} /></button>
              <button type="button" onClick={() => moveLayer("back")} className="rounded border border-border p-1 hover:bg-muted" title="Send to back"><ArrowDownToLine size={13} /></button>
              <button
                type="button"
                onClick={() => updateElement(selectedEl.id, { locked: !selectedEl.locked })}
                className={`rounded border p-1 ${selectedEl.locked ? "border-amber-500 bg-amber-500/15 text-amber-700" : "border-border hover:bg-muted"}`}
                title={selectedEl.locked ? "Unlock element" : "Lock element"}
              >
                {selectedEl.locked ? <Lock size={13} /> : <Unlock size={13} />}
              </button>
              <button type="button" onClick={duplicateSelected} className="rounded border border-border p-1 hover:bg-muted" title="Duplicate"><Copy size={13} /></button>
              <button type="button" onClick={deleteSelected} className="rounded border border-destructive/30 p-1 text-destructive hover:bg-destructive/10" title="Delete"><Trash2 size={13} /></button>
            </div>
          </>
        ) : (
          <span className="text-muted-foreground">
            Click any element on the canvas to edit font, color, border, alignment, or layer order. Double-click to edit quickly.
          </span>
        )}
      </div>

      {/* Main Editor Workspace */}
      <div className="flex min-h-0 flex-1">
        {/* Left Tool Rail Icons */}
        <div className="flex w-16 shrink-0 flex-col items-center gap-1 border-r border-border bg-[#141533] py-3 text-[10px] font-semibold text-white/70">
          {[
            ["templates", "Themes", LayoutTemplate],
            ["fields", "Fields", Sparkles],
            ["elements", "Shapes", Shapes],
            ["layers", "Layers", Layers],
            ["background", "BG", Palette],
          ].map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setRailTab(id)}
              className={`flex w-13 flex-col items-center gap-1 rounded-xl py-2 transition-colors ${
                railTab === id ? "bg-[#5c6bff] text-white" : "hover:bg-white/10 hover:text-white"
              }`}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Left Drawer Content */}
        <div className="w-64 shrink-0 overflow-y-auto border-r border-border bg-white p-3 text-xs">
          {railTab === "templates" && (
            <div className="space-y-2.5">
              <p className="font-bold text-foreground">Starter Designs</p>
              <div className="grid grid-cols-1 gap-2">
                {presetList.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      const built = buildKonvaPreset(id, docType, orientation, branding, side);
                      commitActive(built);
                      setSelectedId(null);
                    }}
                    className="rounded-xl border border-border bg-muted/40 px-3 py-3 text-left font-semibold transition-colors hover:border-primary hover:bg-primary/5"
                  >
                    <p className="text-foreground">{label}</p>
                    <p className="mt-0.5 text-[10px] font-normal text-muted-foreground">Click to apply to {side} side</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {railTab === "fields" && (
            <div className="space-y-2">
              <p className="font-bold text-foreground">Live Student Fields</p>
              <p className="text-[10px] text-muted-foreground">Click to place on canvas — automatically filled per student when exported.</p>
              <div className="space-y-1">
                {KONVA_DYNAMIC_FIELDS.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() =>
                      addElement({
                        kind: "field",
                        fieldKey: f.key,
                        label: f.label,
                        text: f.sample,
                        x: 40,
                        y: Math.min(dims.height - 60, 120 + (active.elements.length % 8) * 28),
                        width: 240,
                        height: f.fontSize + 10,
                        fontSize: f.fontSize,
                        fontStyle: f.bold ? "bold" : "normal",
                        fill: branding.primaryColor || "#141533",
                        align: "left",
                      })
                    }
                    className="flex w-full items-center justify-between rounded-lg border border-border bg-card px-2.5 py-2 text-left font-semibold hover:border-primary hover:bg-primary/5"
                  >
                    <span>+ {f.label}</span>
                    <span className="truncate text-[10px] font-normal text-muted-foreground">{f.sample}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    addElement({
                      kind: "barcode",
                      fieldKey: "barcode",
                      label: "Barcode",
                      x: 40,
                      y: dims.height - 80,
                      width: 180,
                      height: 36,
                      fill: branding.primaryColor || "#141533",
                    })
                  }
                  className="w-full rounded-lg border border-border bg-card px-2.5 py-2 text-left font-semibold hover:border-primary hover:bg-primary/5"
                >
                  + Barcode Strip
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addElement({
                      kind: "image",
                      fieldKey: "schoolLogo",
                      label: "School Logo",
                      src: branding.logoDataUrl || "",
                      x: 40,
                      y: 20,
                      width: 64,
                      height: 64,
                    })
                  }
                  className="w-full rounded-lg border border-border bg-card px-2.5 py-2 text-left font-semibold hover:border-primary hover:bg-primary/5"
                >
                  + School Logo
                </button>
                <button
                  type="button"
                  onClick={() =>
                    addElement({
                      kind: "image",
                      fieldKey: "principalSignature",
                      label: "Principal Sign",
                      src: branding.principalSignatureDataUrl || "",
                      x: dims.width - 140,
                      y: dims.height - 80,
                      width: 110,
                      height: 38,
                    })
                  }
                  className="w-full rounded-lg border border-border bg-card px-2.5 py-2 text-left font-semibold hover:border-primary hover:bg-primary/5"
                >
                  + Principal Signature
                </button>
              </div>
            </div>
          )}

          {railTab === "elements" && (
            <div className="space-y-3">
              <p className="font-bold text-foreground">Text</p>
              <button
                type="button"
                onClick={() => addElement({ kind: "text", label: "Heading", text: "Add Heading", x: 40, y: 60, width: 260, height: 36, fontSize: 24, fontStyle: "bold", fill: branding.primaryColor || "#141533", align: "left" })}
                className="flex w-full items-center gap-2 rounded-lg border border-border bg-card px-3 py-2.5 font-extrabold text-sm hover:border-primary"
              >
                <Type size={16} /> Add a heading
              </button>
              <button
                type="button"
                onClick={() => addElement({ kind: "text", label: "Body Text", text: "Add body text here", x: 40, y: 110, width: 240, height: 24, fontSize: 13, fill: "#334155", align: "left" })}
                className="flex w-full items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 font-medium hover:border-primary"
              >
                <Type size={14} /> Add body text
              </button>

              <p className="pt-2 font-bold text-foreground">Shapes</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => addElement({ kind: "rect", label: "Rectangle", x: 60, y: 120, width: 160, height: 80, fill: branding.accentColor || "#5c6bff", cornerRadius: 0 })} className="rounded-lg border border-border bg-card p-2.5 font-semibold hover:border-primary">Rectangle</button>
                <button type="button" onClick={() => addElement({ kind: "rect", label: "Card", x: 60, y: 120, width: 180, height: 90, fill: "#e0e7ff", stroke: branding.accentColor || "#5c6bff", strokeWidth: 2, cornerRadius: 16 })} className="rounded-lg border border-border bg-card p-2.5 font-semibold hover:border-primary">Rounded Card</button>
                <button type="button" onClick={() => addElement({ kind: "circle", label: "Circle", x: 90, y: 120, width: 90, height: 90, fill: branding.accentColor || "#5c6bff" })} className="rounded-lg border border-border bg-card p-2.5 font-semibold hover:border-primary">Circle</button>
                <button type="button" onClick={() => addElement({ kind: "star", label: "Star Badge", x: 100, y: 120, width: 64, height: 64, fill: "#f59e0b" })} className="rounded-lg border border-border bg-card p-2.5 font-semibold hover:border-primary">Star Badge</button>
                <button type="button" onClick={() => addElement({ kind: "line", label: "Divider", x: 40, y: 180, width: 220, height: 4, stroke: "#cbd5e1", strokeWidth: 2, fill: "#cbd5e1" })} className="rounded-lg border border-border bg-card p-2.5 font-semibold hover:border-primary">Divider Line</button>
                <button type="button" onClick={() => addElement({ kind: "photo", label: "PHOTO", x: 100, y: 120, width: 110, height: 130, fill: "#f1f5f9", stroke: branding.accentColor || "#5c6bff", strokeWidth: 3, cornerRadius: 10 })} className="rounded-lg border border-border bg-card p-2.5 font-semibold hover:border-primary">Photo Box</button>
              </div>

              <p className="pt-2 font-bold text-foreground">Upload Image / Sticker</p>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-primary/50 bg-primary/5 p-3 font-semibold text-primary hover:bg-primary/10">
                <ImagePlus size={15} /> Upload PNG / JPG / SVG
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" style={{ display: "none" }} onChange={handleUploadImageElement} />
              </label>
            </div>
          )}

          {railTab === "layers" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-bold text-foreground">Layers ({active.elements.length})</p>
                <span className="text-[10px] text-muted-foreground">Top = Front</span>
              </div>
              <div className="space-y-1">
                {[...active.elements].reverse().map((el) => {
                  const isSel = selectedId === el.id;
                  return (
                    <div
                      key={el.id}
                      onClick={() => setSelectedId(el.id)}
                      className={`flex cursor-pointer items-center justify-between gap-1 rounded-lg border px-2 py-1.5 transition-colors ${
                        isSel ? "border-primary bg-primary/10 font-semibold" : "border-border bg-card hover:bg-muted/50"
                      }`}
                    >
                      <span className={`min-w-0 flex-1 truncate ${el.hidden ? "line-through opacity-50" : ""}`}>
                        {el.label || el.text?.slice(0, 18) || el.kind}
                      </span>
                      <div className="flex shrink-0 items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
                        <button type="button" onClick={() => moveLayer("up", el.id)} className="rounded p-0.5 hover:bg-accent" title="Move up"><ArrowUp size={11} /></button>
                        <button type="button" onClick={() => moveLayer("down", el.id)} className="rounded p-0.5 hover:bg-accent" title="Move down"><ArrowDown size={11} /></button>
                        <button
                          type="button"
                          onClick={() => updateElement(el.id, { locked: !el.locked })}
                          className={`rounded p-0.5 hover:bg-accent ${el.locked ? "text-amber-600" : "text-muted-foreground"}`}
                          title={el.locked ? "Unlock" : "Lock"}
                        >
                          {el.locked ? <Lock size={11} /> : <Unlock size={11} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => updateElement(el.id, { hidden: !el.hidden })}
                          className="rounded p-0.5 text-muted-foreground hover:bg-accent"
                          title={el.hidden ? "Show" : "Hide"}
                        >
                          {el.hidden ? <EyeOff size={11} /> : <Eye size={11} />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {railTab === "background" && (
            <div className="space-y-3">
              <p className="font-bold text-foreground">Background Color</p>
              <div className="grid grid-cols-7 gap-1.5">
                {KONVA_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => commitActive((cur) => ({ ...cur, bgColor: c }))}
                    className={`size-7 rounded-md border ${active.bgColor === c ? "ring-2 ring-primary ring-offset-1" : "border-border"}`}
                    style={{ backgroundColor: c }}
                    title={c}
                  />
                ))}
              </div>
              <label className="flex items-center justify-between rounded-lg border border-border px-2.5 py-2 font-semibold">
                Custom color
                <input
                  type="color"
                  value={active.bgColor || "#ffffff"}
                  onChange={(e) => commitActive((cur) => ({ ...cur, bgColor: e.target.value }))}
                  className="h-6 w-8 cursor-pointer"
                />
              </label>

              <p className="pt-2 font-bold text-foreground">Background Image</p>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-primary/50 bg-primary/5 p-3 font-semibold text-primary hover:bg-primary/10">
                <ImagePlus size={15} /> Upload Background
                <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" style={{ display: "none" }} onChange={handleUploadBg} />
              </label>
              {active.bgImage && (
                <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => commitActive((cur) => ({ ...cur, bgImage: "" }))}>
                  <Trash2 size={13} /> Remove background image
                </Button>
              )}
            </div>
          )}
        </div>

        {/* Center Interactive Konva Canvas */}
        <div className="flex min-w-0 flex-1 items-center justify-center overflow-auto bg-[#e3e7f5] p-8">
          <div className="shadow-2xl ring-1 ring-black/10" style={{ lineHeight: 0 }}>
            <Stage
              ref={stageRef}
              width={active.width * zoom}
              height={active.height * zoom}
              scaleX={zoom}
              scaleY={zoom}
              onMouseDown={(e) => {
                if (e.target === e.target.getStage() || e.target.name() === "canvas-bg") {
                  setSelectedId(null);
                }
              }}
            >
              <Layer>
                {/* Background */}
                <Rect name="canvas-bg" x={0} y={0} width={active.width} height={active.height} fill={active.bgColor || "#ffffff"} />
                {active.bgImage && <BgImageNode src={active.bgImage} width={active.width} height={active.height} />}

                {/* Elements */}
                {active.elements.map((el) => {
                  if (el.hidden) return null;
                  if (hideDynamicForExport && isDynamic(el)) return null;
                  const commonProps = {
                    draggable: !el.locked,
                    ref: (node) => {
                      if (node) shapeRefs.current.set(el.id, node);
                      else shapeRefs.current.delete(el.id);
                    },
                    onDragMove: (e) => {
                      const cx = e.target.x() + (el.width || 0) / 2;
                      if (Math.abs(cx - active.width / 2) < 6) {
                        e.target.x(active.width / 2 - (el.width || 0) / 2);
                        setShowCenterGuide(true);
                      } else {
                        setShowCenterGuide(false);
                      }
                    },
                    onTransformEnd: (e) => {
                      const node = e.target;
                      const sx = node.scaleX();
                      const sy = node.scaleY();
                      node.scaleX(1);
                      node.scaleY(1);
                      updateElement(el.id, {
                        x: Math.round(node.x()),
                        y: Math.round(node.y()),
                        width: Math.max(8, Math.round((el.width || 40) * sx)),
                        height: Math.max(4, Math.round((el.height || 20) * sy)),
                        rotation: Math.round(node.rotation()),
                      });
                    },
                  };

                  if (el.kind === "rect") {
                    return (
                      <Rect
                        key={el.id}
                        {...commonProps}
                        x={el.x}
                        y={el.y}
                        width={el.width}
                        height={el.height}
                        rotation={el.rotation || 0}
                        fill={el.fill}
                        stroke={el.stroke || undefined}
                        strokeWidth={el.strokeWidth || 0}
                        cornerRadius={el.cornerRadius || 0}
                        opacity={el.opacity ?? 1}
                        onClick={() => setSelectedId(el.id)}
                        onTap={() => setSelectedId(el.id)}
                        onDragEnd={(e) => {
                          setShowCenterGuide(false);
                          updateElement(el.id, { x: Math.round(e.target.x()), y: Math.round(e.target.y()) });
                        }}
                      />
                    );
                  }
                  if (el.kind === "circle") {
                    return (
                      <Circle
                        key={el.id}
                        {...commonProps}
                        x={el.x + el.width / 2}
                        y={el.y + el.height / 2}
                        radius={Math.min(el.width, el.height) / 2}
                        fill={el.fill}
                        stroke={el.stroke || undefined}
                        strokeWidth={el.strokeWidth || 0}
                        opacity={el.opacity ?? 1}
                        onClick={() => setSelectedId(el.id)}
                        onTap={() => setSelectedId(el.id)}
                        onDragEnd={(e) => {
                          setShowCenterGuide(false);
                          updateElement(el.id, {
                            x: Math.round(e.target.x() - el.width / 2),
                            y: Math.round(e.target.y() - el.height / 2),
                          });
                        }}
                      />
                    );
                  }
                  if (el.kind === "star") {
                    return (
                      <Star
                        key={el.id}
                        {...commonProps}
                        x={el.x + el.width / 2}
                        y={el.y + el.height / 2}
                        numPoints={5}
                        innerRadius={el.width * 0.22}
                        outerRadius={el.width * 0.48}
                        fill={el.fill || "#f59e0b"}
                        opacity={el.opacity ?? 1}
                        onClick={() => setSelectedId(el.id)}
                        onTap={() => setSelectedId(el.id)}
                        onDragEnd={(e) => {
                          setShowCenterGuide(false);
                          updateElement(el.id, {
                            x: Math.round(e.target.x() - el.width / 2),
                            y: Math.round(e.target.y() - el.height / 2),
                          });
                        }}
                      />
                    );
                  }
                  if (el.kind === "line") {
                    return (
                      <Line
                        key={el.id}
                        {...commonProps}
                        x={el.x}
                        y={el.y}
                        points={[0, 0, el.width, 0]}
                        stroke={el.stroke || el.fill || "#cbd5e1"}
                        strokeWidth={Math.max(1, el.strokeWidth || 2)}
                        onClick={() => setSelectedId(el.id)}
                        onTap={() => setSelectedId(el.id)}
                        onDragEnd={(e) => {
                          setShowCenterGuide(false);
                          updateElement(el.id, { x: Math.round(e.target.x()), y: Math.round(e.target.y()) });
                        }}
                      />
                    );
                  }
                  if (el.kind === "photo") {
                    return (
                      <Group
                        key={el.id}
                        {...commonProps}
                        x={el.x}
                        y={el.y}
                        rotation={el.rotation || 0}
                        onClick={() => setSelectedId(el.id)}
                        onTap={() => setSelectedId(el.id)}
                        onDragEnd={(e) => {
                          setShowCenterGuide(false);
                          updateElement(el.id, { x: Math.round(e.target.x()), y: Math.round(e.target.y()) });
                        }}
                      >
                        <Rect
                          width={el.width}
                          height={el.height}
                          fill={el.fill || "#f1f5f9"}
                          stroke={el.stroke || "#5c6bff"}
                          strokeWidth={el.strokeWidth || 2}
                          cornerRadius={el.cornerRadius || 10}
                        />
                        <Text
                          text={el.label || "PHOTO"}
                          width={el.width}
                          height={el.height}
                          align="center"
                          verticalAlign="middle"
                          fontSize={12}
                          fontStyle="bold"
                          fill="#64748b"
                        />
                      </Group>
                    );
                  }
                  if (el.kind === "barcode") {
                    return (
                      <BarcodeNode
                        key={el.id}
                        el={el}
                        commonProps={commonProps}
                        onSelect={() => setSelectedId(el.id)}
                        onChange={(patch) => { setShowCenterGuide(false); updateElement(el.id, patch); }}
                      />
                    );
                  }
                  if (el.kind === "image") {
                    return (
                      <ImageNode
                        key={el.id}
                        el={el}
                        commonProps={commonProps}
                        onSelect={() => setSelectedId(el.id)}
                        onChange={(patch) => { setShowCenterGuide(false); updateElement(el.id, patch); }}
                      />
                    );
                  }
                  return (
                    <Text
                      key={el.id}
                      {...commonProps}
                      x={el.x}
                      y={el.y}
                      width={el.width}
                      rotation={el.rotation || 0}
                      text={getSampleText(el)}
                      fontSize={el.fontSize || 16}
                      fontFamily={el.fontFamily || KONVA_FONTS[0]}
                      fontStyle={el.fontStyle || "normal"}
                      fill={el.fill || "#141533"}
                      align={el.align || "left"}
                      opacity={el.opacity ?? 1}
                      onClick={() => setSelectedId(el.id)}
                      onTap={() => setSelectedId(el.id)}
                      onDragEnd={(e) => {
                        setShowCenterGuide(false);
                        updateElement(el.id, { x: Math.round(e.target.x()), y: Math.round(e.target.y()) });
                      }}
                    />
                  );
                })}

                {/* Snap center guide */}
                {showCenterGuide && (
                  <Line
                    points={[active.width / 2, 0, active.width / 2, active.height]}
                    stroke="#5c6bff"
                    strokeWidth={1}
                    dash={[6, 4]}
                    listening={false}
                  />
                )}

                {selectedId && (
                  <Transformer
                    ref={trRef}
                    rotateEnabled
                    borderStroke="#5c6bff"
                    anchorStroke="#5c6bff"
                    anchorFill="#ffffff"
                    anchorSize={8}
                    keepRatio={false}
                  />
                )}
              </Layer>
            </Stage>
          </div>
        </div>
      </div>
    </div>
  );
}
