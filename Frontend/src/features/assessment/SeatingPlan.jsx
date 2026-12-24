import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Plus, Printer, RotateCcw, Search, Shuffle, Users } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { DataState, Panel, StatusPill } from "@/components/ui/workspace.jsx";
import { generateSeating, getSeating, getSeatingSheet, saveSeating } from "@/api/exams.api.js";
import { writeSchoolSetup } from "@/api/setup.api.js";

const MODES = [
  { id: "interleave", label: "Mix different classes", hint: "Alternates students from different classes on adjacent seats." },
  { id: "shuffle", label: "Random shuffle", hint: "Randomly mixes all selected students across chosen rooms." },
  { id: "class-alphabetical", label: "Class-wise alphabetical", hint: "Keeps each class together and sorts all its sections together by student name." },
  { id: "sequential", label: "Class & roll order", hint: "Places students in class, section, and roll number order." },
];

function summarizeClasses(students) {
  const counts = new Map();
  for (const s of students) {
    const label = s.className || "Unknown";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
}

export function SeatingPrint({ token, examId, back }) {
  const [selectedRoomId, setSelectedRoomId] = useState("all");
  const [sheetType, setSheetType] = useState("door"); // "door" | "attendance"

  const query = useQuery({
    queryKey: ["seating-sheet", token, examId],
    gcTime: 0,
    queryFn: ({ signal }) => getSeatingSheet(token, examId, signal),
  });

  const rooms = query.data?.rooms ?? [];
  const visibleRooms = selectedRoomId === "all" ? rooms : rooms.filter((r) => r.roomId === selectedRoomId);

  function handlePrint() {
    if (!query.data || !visibleRooms.length) return;
    const prev = globalThis.document.title;
    const examSlug = (query.data.exam.title || "Exam").replace(/\s+/g, "_");
    const scope = selectedRoomId === "all" ? "All_Rooms" : (visibleRooms[0]?.roomName || "Room").replace(/\s+/g, "_");
    const kind = sheetType === "attendance" ? "Invigilator_Sheet" : "Seating_Plan";
    globalThis.document.title = `${examSlug}_${kind}_${scope}`;
    window.print();
    setTimeout(() => {
      globalThis.document.title = prev;
    }, 500);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
        <Button variant="outline" onClick={back}>Back</Button>
        <div className="flex rounded-md border p-0.5">
          <Button size="sm" variant={sheetType === "door" ? "default" : "ghost"} onClick={() => setSheetType("door")}>
            Door list
          </Button>
          <Button size="sm" variant={sheetType === "attendance" ? "default" : "ghost"} onClick={() => setSheetType("attendance")}>
            Invigilator attendance sheet
          </Button>
        </div>
        {rooms.length > 1 && (
          <label className="flex items-center gap-2 text-sm font-semibold">
            Room
            <select
              value={selectedRoomId}
              onChange={(e) => setSelectedRoomId(e.target.value)}
              className="h-9 rounded-md border bg-background px-2 font-normal"
            >
              <option value="all">All rooms (1 room per page · {rooms.length} pages)</option>
              {rooms.map((r) => (
                <option key={r.roomId} value={r.roomId}>
                  {r.roomName} ({r.students.length} students)
                </option>
              ))}
            </select>
          </label>
        )}
        <Button className="ml-auto" disabled={!visibleRooms.length} onClick={handlePrint}>
          <Printer size={15} /> {selectedRoomId === "all" && visibleRooms.length > 1 ? "Download all rooms PDF" : "Print / Save PDF"}
        </Button>
      </div>

      {query.isError ? (
        <DataState kind="error" onRetry={query.refetch}>Could not load seating plan.</DataState>
      ) : query.isPending ? (
        <DataState kind="loading">Loading seating plan…</DataState>
      ) : !visibleRooms.length ? (
        <DataState>No rooms assigned in this seating plan.</DataState>
      ) : (
        <div className="exam-print space-y-6">
          {visibleRooms.map((room) => {
            const classMix = summarizeClasses(room.students);
            return (
              <article key={room.roomId} className="rounded-xl border border-border bg-card p-6 sm:p-8">
                <header className="mb-4 border-b-2 border-foreground/80 pb-3 text-center">
                  <p className="text-xl font-bold uppercase tracking-wider">{query.data.school}</p>
                  <h2 className="mt-1 text-lg font-bold">
                    {query.data.exam.title} — {sheetType === "attendance" ? "Invigilator Attendance Sheet" : "Room Seating Plan"}
                  </h2>
                  <div className="mt-2 flex flex-wrap items-center justify-center gap-4 text-sm font-semibold">
                    <span>Room: {room.roomName} ({room.roomCode})</span>
                    {room.location && <span>{room.location}</span>}
                    {query.data.sessionName && <span>Session: {query.data.sessionName}</span>}
                    <span>Total: {room.students.length} students</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Classes seated: {classMix.map(([name, count]) => `${name} (${count})`).join(" · ")}
                    {!query.data.exam.seatingPublished && " · DRAFT"}
                  </p>
                </header>

                {sheetType === "attendance" && (
                  <div className="mb-3 grid gap-2 border border-border p-2.5 text-xs sm:grid-cols-3">
                    <p><strong>Date:</strong> ________________</p>
                    <p><strong>Subject / Shift:</strong> ________________</p>
                    <p><strong>Invigilator:</strong> ________________</p>
                  </div>
                )}

                <table className="w-full border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-muted/60 text-left">
                      <th className="border border-border px-2.5 py-1.5 font-bold">Seat / Bench</th>
                      <th className="border border-border px-2.5 py-1.5 font-bold">Adm. No.</th>
                      <th className="border border-border px-2.5 py-1.5 font-bold">Roll No.</th>
                      <th className="border border-border px-2.5 py-1.5 font-bold">Student Name</th>
                      <th className="border border-border px-2.5 py-1.5 font-bold">Class &amp; Sec</th>
                      {sheetType === "attendance" && (
                        <>
                          <th className="border border-border px-2.5 py-1.5 font-bold">Answer Sheet No.</th>
                          <th className="border border-border px-2.5 py-1.5 font-bold">Present / Sign</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {room.students.map((st) => (
                      <tr key={st.studentId}>
                        <td className="whitespace-nowrap border border-border px-2.5 py-1.5 font-semibold tabular-nums">
                          {st.benchLabel} (#{st.seatNumber})
                        </td>
                        <td className="whitespace-nowrap border border-border px-2.5 py-1.5 tabular-nums">
                          {st.admissionNumber}
                        </td>
                        <td className="whitespace-nowrap border border-border px-2.5 py-1.5 tabular-nums">
                          {st.rollNumber || "—"}
                        </td>
                        <td className="border border-border px-2.5 py-1.5 font-medium">{st.fullName}</td>
                        <td className="whitespace-nowrap border border-border px-2.5 py-1.5">
                          {st.className} · {st.sectionName}
                        </td>
                        {sheetType === "attendance" && (
                          <>
                            <td className="border border-border px-2.5 py-1.5">&nbsp;</td>
                            <td className="border border-border px-2.5 py-1.5">&nbsp;</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>

                <footer className="mt-6 flex flex-wrap items-end justify-between gap-4 border-t border-border pt-3 text-xs text-muted-foreground">
                  <p>
                    {sheetType === "attendance"
                      ? "Present: ______   Absent: ______   Total: " + room.students.length
                      : "Please occupy only your assigned seat. Report any discrepancy to the Exam Controller."}
                  </p>
                  <div className="flex gap-8 font-semibold text-foreground">
                    <div className="text-center">
                      <p className="mb-5">&nbsp;</p>
                      <p className="border-t border-foreground/60 px-3 pt-1">
                        {sheetType === "attendance" ? "Invigilator Signature" : "Exam Controller"}
                      </p>
                    </div>
                    <div className="text-center">
                      <p className="mb-5">&nbsp;</p>
                      <p className="border-t border-foreground/60 px-3 pt-1">Principal</p>
                    </div>
                  </div>
                </footer>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

const ROOM_TYPES = [
  { id: "classroom", label: "Classroom" },
  { id: "lab", label: "Lab" },
  { id: "hall", label: "Hall" },
  { id: "other", label: "Other" },
];
const ROOM_TYPE_LABEL = Object.fromEntries(ROOM_TYPES.map((t) => [t.id, t.label]));

function QuickAddRooms({ token, sessionId, onCreated, onCancel }) {
  const [mode, setMode] = useState("sections"); // "sections" | "bulk" | "single"
  const [prefix, setPrefix] = useState("Room");
  const [startNum, setStartNum] = useState(101);
  const [count, setCount] = useState(6);
  const [bulkType, setBulkType] = useState("classroom");
  const [bulkCapacity, setBulkCapacity] = useState("");
  const [bulkLocation, setBulkLocation] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [roomType, setRoomType] = useState("classroom");
  const [capacity, setCapacity] = useState("");
  const [location, setLocation] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submitFromSections() {
    setBusy(true);
    setErr("");
    try {
      const res = await writeSchoolSetup(token, "/rooms/from-sections", {
        academicSessionId: sessionId,
        linkSections: true,
        defaultCapacity: bulkCapacity.trim() ? Math.max(1, Math.min(500, Math.floor(Number(bulkCapacity)))) : null,
      });
      await onCreated(res?.rooms ?? [], res?.createdCount === 0 ? "All sections already have matching rooms." : undefined);
    } catch (error) {
      setErr(error.message || "Could not create rooms from sections.");
    } finally {
      setBusy(false);
    }
  }

  async function submitBulk(e) {
    e.preventDefault();
    const total = Math.max(1, Math.min(50, Math.floor(Number(count) || 1)));
    const start = Math.max(1, Math.floor(Number(startNum) || 1));
    const cap = bulkCapacity.trim() ? Math.max(1, Math.min(500, Math.floor(Number(bulkCapacity)))) : null;
    const label = prefix.trim() || "Room";
    const rooms = Array.from({ length: total }, (_, idx) => {
      const num = start + idx;
      const roomName = `${label} ${num}`;
      const roomCode = `${label.toUpperCase().replace(/[^A-Z0-9]+/g, "-")}-${num}`;
      return { name: roomName, code: roomCode, roomType: bulkType, capacity: cap, location: bulkLocation.trim() || null };
    });
    setBusy(true);
    setErr("");
    try {
      const res = await writeSchoolSetup(token, "/rooms/bulk", { rooms });
      await onCreated(res?.rooms ?? []);
    } catch (error) {
      setErr(error.message || "Could not create rooms.");
    } finally {
      setBusy(false);
    }
  }

  async function submitSingle(e) {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    const cleanCode = (code.trim() || cleanName.toUpperCase().replace(/[^A-Z0-9]+/g, "-")).slice(0, 40);
    const cap = capacity.trim() ? Math.max(1, Math.min(500, Math.floor(Number(capacity)))) : null;
    setBusy(true);
    setErr("");
    try {
      const created = await writeSchoolSetup(token, "/rooms", {
        name: cleanName,
        code: cleanCode,
        roomType,
        capacity: cap,
        location: location.trim() || null,
      });
      await onCreated(created ? [created] : []);
    } catch (error) {
      setErr(error.message || "Could not create room.");
    } finally {
      setBusy(false);
    }
  }

  const endNum = Math.max(1, Math.floor(Number(startNum) || 1)) + Math.max(1, Math.min(50, Math.floor(Number(count) || 1))) - 1;

  return (
    <Panel
      title="Add exam rooms / halls"
      description="Rooms are independent from classes/sections and reused across timetables and exams. Capacity is optional."
      action={onCancel && <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Close</Button>}
    >
      <div className="space-y-4 p-4">
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant={mode === "sections" ? "default" : "outline"} onClick={() => setMode("sections")}>
            Auto-create from sections
          </Button>
          <Button type="button" size="sm" variant={mode === "bulk" ? "default" : "outline"} onClick={() => setMode("bulk")}>
            Quick create numbered rooms
          </Button>
          <Button type="button" size="sm" variant={mode === "single" ? "default" : "outline"} onClick={() => setMode("single")}>
            Add single room / hall
          </Button>
        </div>

        {err && <DataState kind="error">{err}</DataState>}

        {mode === "sections" ? (
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border bg-muted/30 p-3">
            <div className="space-y-1 text-sm">
              <p className="font-semibold">Zero-friction setup (e.g. Class 10 · A → Room 10-A)</p>
              <p className="text-xs text-muted-foreground">
                Creates one classroom per active section in this session and links it as an optional home room. Existing rooms are never duplicated.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid gap-1 text-xs font-semibold">
                Default seats (optional)
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={bulkCapacity}
                  onChange={(e) => setBulkCapacity(e.target.value)}
                  placeholder="Optional"
                  className="h-9 w-28 rounded-md border bg-background px-2 text-sm font-normal"
                />
              </label>
              <Button type="button" disabled={busy} onClick={submitFromSections}>
                <Plus size={15} /> {busy ? "Creating…" : "Auto-create rooms"}
              </Button>
            </div>
          </div>
        ) : mode === "bulk" ? (
          <form onSubmit={submitBulk} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <label className="grid gap-1 text-xs font-semibold">
                Name prefix
                <input required value={prefix} onChange={(e) => setPrefix(e.target.value)} placeholder="Room" className="h-9 rounded-md border bg-background px-2 text-sm font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold">
                Type
                <select value={bulkType} onChange={(e) => setBulkType(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm font-normal">
                  {ROOM_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold">
                Start number
                <input required type="number" min={1} value={startNum} onChange={(e) => setStartNum(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold">
                Count
                <input required type="number" min={1} max={50} value={count} onChange={(e) => setCount(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold">
                Seats (optional)
                <input type="number" min={1} max={500} value={bulkCapacity} onChange={(e) => setBulkCapacity(e.target.value)} placeholder="Leave blank" className="h-9 rounded-md border bg-background px-2 text-sm font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold">
                Floor / Block
                <input value={bulkLocation} onChange={(e) => setBulkLocation(e.target.value)} placeholder="Optional" className="h-9 rounded-md border bg-background px-2 text-sm font-normal" />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                Will create: <strong>{(prefix.trim() || "Room")} {Math.max(1, Math.floor(Number(startNum) || 1))}</strong> to{" "}
                <strong>{(prefix.trim() || "Room")} {endNum}</strong>
                {bulkCapacity.trim() ? ` (${Math.max(1, Math.min(50, Math.floor(Number(count) || 1))) * Math.max(1, Math.min(500, Math.floor(Number(bulkCapacity) || 0)))} seats)` : " (capacity optional)"}
              </span>
              <Button type="submit" disabled={busy}>
                <Plus size={15} /> {busy ? "Creating…" : "Create rooms"}
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={submitSingle} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <label className="grid gap-1 text-xs font-semibold">
                Room name
                <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Main Hall" className="h-9 rounded-md border bg-background px-2 text-sm font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold">
                Type
                <select value={roomType} onChange={(e) => setRoomType(e.target.value)} className="h-9 rounded-md border bg-background px-2 text-sm font-normal">
                  {ROOM_TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-semibold">
                Code (optional)
                <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Auto" className="h-9 rounded-md border bg-background px-2 text-sm font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold">
                Capacity (optional)
                <input type="number" min={1} max={500} value={capacity} onChange={(e) => setCapacity(e.target.value)} placeholder="Leave blank" className="h-9 rounded-md border bg-background px-2 text-sm font-normal" />
              </label>
              <label className="grid gap-1 text-xs font-semibold">
                Floor / Block
                <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Optional" className="h-9 rounded-md border bg-background px-2 text-sm font-normal" />
              </label>
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={busy || !name.trim()}>
                <Plus size={15} /> {busy ? "Adding…" : "Add room"}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Panel>
  );
}

function SeatingEditor({ initialData, token, back, refetchSeating }) {
  const [plan, setPlan] = useState(initialData.seatingPlan);
  const [version, setVersion] = useState(initialData.exam.seatingVersion ?? 0);
  const [published, setPublished] = useState(Boolean(initialData.exam.seatingPublished));
  const [mode, setMode] = useState(initialData.seatingPlan?.mode || "interleave");
  const [seatsPerBench, setSeatsPerBench] = useState(initialData.seatingPlan?.seatsPerBench || 2);
  const [selectedClassIds, setSelectedClassIds] = useState(
    () => initialData.seatingPlan?.classIds?.length
      ? initialData.seatingPlan.classIds
      : initialData.classes.map((c) => c.classId),
  );
  const [roomSelection, setRoomSelection] = useState(() => {
    const savedMap = new Map((initialData.seatingPlan?.rooms ?? []).map((r) => [r.roomId, r.capacity]));
    return Object.fromEntries(
      initialData.rooms.map((r) => [
        r.id,
        {
          selected: savedMap.size ? savedMap.has(r.id) : true,
          capacity: savedMap.get(r.id) ?? (r.capacity || 30),
        },
      ]),
    );
  });
  const [bulkRoomCapacity, setBulkRoomCapacity] = useState("");
  const [activeRoomId, setActiveRoomId] = useState(initialData.seatingPlan?.rooms?.[0]?.roomId ?? "all");
  const [search, setSearch] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const [showAddRooms, setShowAddRooms] = useState(false);

  async function handleRoomsCreated(newRooms = [], customMsg) {
    await refetchSeating();
    if (newRooms.length) {
      setRoomSelection((prev) => {
        const next = { ...prev };
        for (const r of newRooms) {
          next[r.id] = { selected: true, capacity: r.capacity ?? 30 };
        }
        return next;
      });
    }
    setShowAddRooms(false);
    setMessage(
      customMsg || (newRooms.length === 1
        ? `Added room ${newRooms[0].name}.`
        : `Added ${newRooms.length} exam rooms and selected them for seating.`),
    );
  }

  const selectedRoomsList = useMemo(
    () =>
      initialData.rooms
        .filter((r) => roomSelection[r.id]?.selected)
        .map((r) => ({
          roomId: r.id,
          roomName: r.name,
          roomCode: r.code,
          capacity: Math.max(1, Math.floor(Number(roomSelection[r.id]?.capacity) || 30)),
        })),
    [initialData.rooms, roomSelection],
  );

  const totalSelectedSeats = selectedRoomsList.reduce((sum, r) => sum + r.capacity, 0);
  const targetStudentCount = initialData.classes
    .filter((c) => selectedClassIds.includes(c.classId))
    .reduce((sum, c) => sum + c.studentCount, 0);

  function applyBulkRoomCapacity() {
    const capacity = Math.floor(Number(bulkRoomCapacity));
    if (!Number.isFinite(capacity) || capacity < 1 || capacity > 500) return;
    setRoomSelection((prev) => {
      const next = { ...prev };
      for (const room of initialData.rooms) {
        if (next[room.id]?.selected) next[room.id] = { ...next[room.id], capacity };
      }
      return next;
    });
  }

  const roomGroups = useMemo(() => {
    const assignments = plan?.assignments ?? [];
    const map = new Map();
    for (const r of plan?.rooms ?? []) {
      map.set(r.roomId, { ...r, students: [] });
    }
    for (const a of assignments) {
      if (!map.has(a.roomId)) {
        map.set(a.roomId, { roomId: a.roomId, roomName: a.roomName, roomCode: a.roomCode, capacity: 0, students: [] });
      }
      map.get(a.roomId).students.push(a);
    }
    return Array.from(map.values());
  }, [plan]);

  const filteredAssignments = useMemo(() => {
    const list = plan?.assignments ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((a) => {
      if (activeRoomId !== "all" && a.roomId !== activeRoomId) return false;
      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        a.admissionNumber.toLowerCase().includes(q) ||
        a.className.toLowerCase().includes(q) ||
        a.roomName.toLowerCase().includes(q)
      );
    });
  }, [plan, activeRoomId, search]);

  if (preview) {
    return <SeatingPrint token={token} examId={initialData.exam.id} back={() => setPreview(false)} />;
  }

  function toggleClass(classId) {
    setSelectedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId],
    );
  }

  async function handleGenerate() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await generateSeating(token, initialData.exam.id, {
        mode,
        seatsPerBench,
        rooms: selectedRoomsList.map((r) => ({ roomId: r.roomId, capacity: r.capacity })),
        classIds: selectedClassIds,
      });
      setPlan(res.seatingPlan);
      setVersion(res.seatingVersion);
      setPublished(res.seatingPublished);
      setActiveRoomId("all");
      setDirty(false);
      const unplacedCount = res.seatingPlan.unplaced?.length ?? 0;
      setMessage(
        unplacedCount
          ? `Seating generated: ${res.seatingPlan.assignments.length} students placed, ${unplacedCount} unplaced (add more rooms/capacity).`
          : `Seating generated for ${res.seatingPlan.assignments.length} students across ${res.seatingPlan.rooms.length} room(s).`,
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function moveStudentToRoom(studentId, targetRoomId) {
    if (!plan) return;
    const roomInfo = initialData.rooms.find((r) => r.id === targetRoomId);
    if (!roomInfo) return;
    const inAssigned = plan.assignments.find((a) => a.studentId === studentId);
    const inUnplaced = (plan.unplaced ?? []).find((u) => u.studentId === studentId);
    const student = inAssigned || inUnplaced;
    if (!student) return;

    const nextAssignments = plan.assignments.filter((a) => a.studentId !== studentId);
    const nextUnplaced = (plan.unplaced ?? []).filter((u) => u.studentId !== studentId);
    nextAssignments.push({
      ...student,
      roomId: roomInfo.id,
      roomName: roomInfo.name,
      roomCode: roomInfo.code,
      seatNumber: 9999,
      benchLabel: "—",
    });

    // Re-number seats cleanly per room
    const benchSize = plan.seatsPerBench === 1 ? 1 : 2;
    const counter = new Map();
    const renumbered = nextAssignments.map((a) => {
      const seat = (counter.get(a.roomId) ?? 0) + 1;
      counter.set(a.roomId, seat);
      return {
        ...a,
        seatNumber: seat,
        benchLabel: benchSize === 2 ? `B${Math.ceil(seat / 2)}-${seat % 2 === 1 ? "A" : "B"}` : `S${String(seat).padStart(2, "0")}`,
      };
    });

    setPlan({ ...plan, assignments: renumbered, unplaced: nextUnplaced });
    setDirty(true);
    setMessage("");
  }

  async function handleSave(nextPublished = published) {
    if (!plan) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await saveSeating(token, initialData.exam.id, {
        assignments: plan.assignments,
        unplaced: plan.unplaced ?? [],
        published: nextPublished,
        version,
      });
      setPlan(res.seatingPlan);
      setVersion(res.seatingVersion);
      setPublished(res.seatingPublished);
      setDirty(false);
      setMessage(
        nextPublished !== published
          ? nextPublished
            ? "Seating plan published. Students can now view their seat and staff can download room PDFs."
            : "Seating plan unpublished."
          : "Manual room changes saved.",
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    if (!plan || (!plan.assignments?.length && !plan.unplaced?.length)) return;
    if (!globalThis.confirm("Reset this seating plan? All seat assignments will be cleared and the plan will be unpublished.")) return;

    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await saveSeating(token, initialData.exam.id, {
        assignments: [],
        unplaced: [],
        published: false,
        version,
      });
      setPlan(res.seatingPlan);
      setVersion(res.seatingVersion);
      setPublished(res.seatingPublished);
      setActiveRoomId("all");
      setSearch("");
      setShowAddRooms(true);
      setDirty(false);
      setMessage("Seating plan reset. Add rooms or generate a new plan when ready.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={back}>Back</Button>
          <h2 className="text-lg font-bold">{initialData.exam.title} · Exam seating plan</h2>
          <StatusPill tone={published ? "success" : "muted"}>{published ? "Published" : "Draft"}</StatusPill>
        </div>
        <div className="flex flex-wrap gap-2">
          {plan?.assignments?.length > 0 && (
            <>
              <Button variant="outline" onClick={() => setPreview(true)} disabled={dirty}>
                <Printer size={15} /> Print / PDF (1 room/page)
              </Button>
              {dirty && (
                <Button variant="outline" disabled={busy} onClick={() => handleSave(published)}>
                  Save changes
                </Button>
              )}
              <Button disabled={busy || dirty} onClick={() => handleSave(!published)}>
                {published ? "Unpublish" : "Publish seating plan"}
              </Button>
            </>
          )}
        </div>
      </div>

      {error && <DataState kind="error">{error}</DataState>}
      {message && (
        <p role="status" className="rounded-lg bg-success-surface p-3 text-sm text-success">
          {message}
        </p>
      )}
      {dirty && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
          You have unsaved room changes. Save changes before printing or publishing.
        </p>
      )}

      {!initialData.rooms.length ? (
        <QuickAddRooms token={token} sessionId={initialData.exam.sessionId} onCreated={handleRoomsCreated} />
      ) : (
        <>
          {showAddRooms && (
            <QuickAddRooms
              token={token}
              sessionId={initialData.exam.sessionId}
              onCreated={handleRoomsCreated}
              onCancel={() => setShowAddRooms(false)}
            />
          )}
          <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <Panel
            title="1. Select exam rooms & seat capacity"
            description="Students' actual classes and roll numbers stay unchanged; only exam seating is assigned."
            action={
              <div className="flex flex-wrap gap-2">
                {(plan?.assignments?.length > 0 || plan?.unplaced?.length > 0) && (
                  <Button type="button" size="sm" variant="outline" onClick={handleReset} disabled={busy || dirty}>
                    <RotateCcw size={14} /> Reset seating
                  </Button>
                )}
                {!showAddRooms && (
                  <Button type="button" size="sm" variant="outline" onClick={() => setShowAddRooms(true)}>
                    <Plus size={14} /> Add rooms
                  </Button>
                )}
              </div>
            }
          >
            <div className="max-h-72 space-y-2 overflow-y-auto p-4">
              {initialData.rooms.map((room) => {
                const state = roomSelection[room.id] || { selected: false, capacity: room.capacity || 30 };
                return (
                  <div
                    key={room.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${state.selected ? "border-primary/40 bg-accent/30" : "bg-card"}`}
                  >
                    <label className="flex flex-1 cursor-pointer items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={state.selected}
                        onChange={(e) =>
                          setRoomSelection((prev) => ({
                            ...prev,
                            [room.id]: { ...state, selected: e.target.checked },
                          }))
                        }
                      />
                      <span>
                        {room.name} <span className="text-xs text-muted-foreground">({ROOM_TYPE_LABEL[room.roomType] || "Classroom"})</span>
                      </span>
                      {room.location && <span className="text-xs text-muted-foreground">· {room.location}</span>}
                      {room.capacity == null && <span className="text-[11px] text-muted-foreground">· cap unset</span>}
                    </label>
                    <label className="flex items-center gap-1.5 text-xs font-semibold">
                      Seats
                      <input
                        type="number"
                        min={1}
                        max={500}
                        disabled={!state.selected}
                        value={state.capacity}
                        onChange={(e) =>
                          setRoomSelection((prev) => ({
                            ...prev,
                            [room.id]: { ...state, capacity: e.target.value },
                          }))
                        }
                        className="h-8 w-20 rounded-md border bg-background px-2 text-right font-normal disabled:opacity-50"
                      />
                    </label>
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap items-end gap-2 border-t px-4 py-3">
              <label className="grid gap-1 text-xs font-semibold">
                Set seats for all selected rooms
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={bulkRoomCapacity}
                  onChange={(e) => setBulkRoomCapacity(e.target.value)}
                  placeholder="e.g. 30"
                  className="h-9 w-28 rounded-md border bg-background px-2 text-sm font-normal"
                />
              </label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!bulkRoomCapacity || Number(bulkRoomCapacity) < 1 || Number(bulkRoomCapacity) > 500}
                onClick={applyBulkRoomCapacity}
              >
                Apply to selected
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs font-semibold">
              <span className="flex items-center gap-1.5">
                <Users size={14} /> Selected seats: {totalSelectedSeats} · Students to place: {targetStudentCount}
              </span>
              {totalSelectedSeats >= targetStudentCount ? (
                <span className="flex items-center gap-1 text-success">
                  <CheckCircle2 size={14} /> Capacity OK (+{totalSelectedSeats - targetStudentCount} spare)
                </span>
              ) : (
                <span className="flex items-center gap-1 text-amber-700">
                  <AlertTriangle size={14} /> Short by {targetStudentCount - totalSelectedSeats} seat(s)
                </span>
              )}
            </div>
          </Panel>

          <Panel title="2. Shuffle & mixing rules">
            <div className="space-y-4 p-4">
              <fieldset className="space-y-2">
                <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Arrangement
                </legend>
                {MODES.map((m) => (
                  <label
                    key={m.id}
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm ${mode === m.id ? "border-primary bg-accent/40" : ""}`}
                  >
                    <input
                      type="radio"
                      name="seating-mode"
                      checked={mode === m.id}
                      onChange={() => setMode(m.id)}
                      className="mt-1"
                    />
                    <span>
                      <strong className="block">{m.label}</strong>
                      <span className="text-xs text-muted-foreground">{m.hint}</span>
                    </span>
                  </label>
                ))}
              </fieldset>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-semibold">
                  Bench layout
                  <select
                    value={seatsPerBench}
                    onChange={(e) => setSeatsPerBench(Number(e.target.value))}
                    className="h-9 rounded-md border bg-background px-2 text-sm font-normal"
                  >
                    <option value={2}>2 students per bench (B1-A, B1-B)</option>
                    <option value={1}>1 student per bench (S01, S02)</option>
                  </select>
                </label>
              </div>

              <div>
                <p className="mb-1.5 text-xs font-semibold">Classes included</p>
                <div className="flex flex-wrap gap-1.5">
                  {initialData.classes.map((c) => {
                    const active = selectedClassIds.includes(c.classId);
                    return (
                      <Button
                        key={c.classId}
                        type="button"
                        size="sm"
                        variant={active ? "default" : "outline"}
                        onClick={() => toggleClass(c.classId)}
                      >
                        {c.className} ({c.studentCount})
                      </Button>
                    );
                  })}
                </div>
              </div>

              <Button
                className="w-full"
                disabled={busy || !selectedRoomsList.length || !selectedClassIds.length}
                onClick={handleGenerate}
              >
                <Shuffle size={15} /> {plan ? "Regenerate / Reshuffle seating" : "Generate seating plan"}
              </Button>
            </div>
          </Panel>
          </div>
        </>
      )}

      {plan?.unplaced?.length > 0 && (
        <Panel
          title={`Unplaced students (${plan.unplaced.length})`}
          description="Increase room capacity or add more rooms, or assign them manually below."
        >
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground">
                  <th className="px-4 py-2">Adm. No.</th>
                  <th className="px-4 py-2">Student</th>
                  <th className="px-4 py-2">Class</th>
                  <th className="px-4 py-2">Assign to room</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {plan.unplaced.map((st) => (
                  <tr key={st.studentId}>
                    <td className="px-4 py-2 tabular-nums">{st.admissionNumber}</td>
                    <td className="px-4 py-2 font-medium">{st.fullName}</td>
                    <td className="px-4 py-2">{st.className} · {st.sectionName}</td>
                    <td className="px-4 py-2">
                      <select
                        defaultValue=""
                        onChange={(e) => { if (e.target.value) moveStudentToRoom(st.studentId, e.target.value); }}
                        className="h-8 rounded-md border bg-background px-2 text-xs"
                      >
                        <option value="">Move to room…</option>
                        {initialData.rooms.map((r) => (
                          <option key={r.id} value={r.id}>{r.name} ({r.code})</option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {plan?.assignments?.length > 0 && (
        <Panel
          title={`3. Room assignments (${plan.assignments.length} students)`}
          description="Click a room to review class mixing, search any student, or move students manually."
        >
          <div className="space-y-3 p-4">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={activeRoomId === "all" ? "default" : "outline"} onClick={() => setActiveRoomId("all")}>
                All rooms ({plan.assignments.length})
              </Button>
              {roomGroups.map((rg) => (
                <Button
                  key={rg.roomId}
                  size="sm"
                  variant={activeRoomId === rg.roomId ? "default" : "outline"}
                  onClick={() => setActiveRoomId(rg.roomId)}
                >
                  {rg.roomName} ({rg.students.length}{rg.capacity ? `/${rg.capacity}` : ""})
                </Button>
              ))}
            </div>

            {activeRoomId !== "all" && (
              <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
                {summarizeClasses(roomGroups.find((g) => g.roomId === activeRoomId)?.students ?? []).map(([cls, count]) => (
                  <span key={cls} className="rounded-full border bg-muted px-2.5 py-0.5 font-medium text-foreground">
                    {cls}: {count}
                  </span>
                ))}
              </div>
            )}

            <label className="relative block max-w-sm">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search student, adm. no., class, room…"
                className="h-9 w-full rounded-md border bg-background pl-8 pr-3 text-sm"
              />
            </label>

            <div className="max-h-[420px] overflow-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-muted text-left text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Room</th>
                    <th className="px-3 py-2">Seat / Bench</th>
                    <th className="px-3 py-2">Adm. No.</th>
                    <th className="px-3 py-2">Roll</th>
                    <th className="px-3 py-2">Student</th>
                    <th className="px-3 py-2">Class &amp; Sec</th>
                    <th className="px-3 py-2">Move</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filteredAssignments.map((a) => (
                    <tr key={a.studentId}>
                      <td className="whitespace-nowrap px-3 py-2 font-medium">{a.roomName}</td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">
                        {a.benchLabel} <span className="text-xs text-muted-foreground">(#{a.seatNumber})</span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">{a.admissionNumber}</td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">{a.rollNumber || "—"}</td>
                      <td className="px-3 py-2 font-medium">{a.fullName}</td>
                      <td className="whitespace-nowrap px-3 py-2">{a.className} · {a.sectionName}</td>
                      <td className="px-3 py-2">
                        <select
                          aria-label={`Move ${a.fullName} to another room`}
                          value={a.roomId}
                          onChange={(e) => moveStudentToRoom(a.studentId, e.target.value)}
                          className="h-8 rounded-md border bg-background px-2 text-xs"
                        >
                          {initialData.rooms.map((r) => (
                            <option key={r.id} value={r.id}>{r.name}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                  {!filteredAssignments.length && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                        No students match your search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}

export function SeatingPlan({ exam, token, back }) {
  const query = useQuery({
    queryKey: ["seating", token, exam.id],
    gcTime: 0,
    queryFn: ({ signal }) => getSeating(token, exam.id, signal),
  });

  if (query.isError) {
    return (
      <div className="space-y-4">
        <Button variant="outline" onClick={back}>Back</Button>
        <DataState kind="error" onRetry={query.refetch}>Could not load exam seating plan.</DataState>
      </div>
    );
  }
  if (query.isPending || !query.data) {
    return <DataState kind="loading">Loading seating plan…</DataState>;
  }
  return <SeatingEditor initialData={query.data} token={token} back={back} refetchSeating={query.refetch} />;
}
