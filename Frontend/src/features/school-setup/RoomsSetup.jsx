import { useState } from "react";
import {
  ArrowRight,
  Building,
  DoorOpen,
  LayoutGrid,
  MapPin,
  Pencil,
  Plus,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { SelectField } from "@/components/ui/SelectField.jsx";
import { DataState, Panel, StatusPill, WorkspaceTable } from "@/components/ui/workspace.jsx";
import { WorkspaceColumns } from "@/components/layout/WorkspaceColumns.jsx";
import { cn } from "@/lib/utils.js";
import { CountStepper } from "./CountStepper.jsx";
import { cleanName, nameKey, splitNames } from "./schoolSetupNames.js";

const roomSuggestions = [
  "Science Lab",
  "Computer Lab",
  "Library",
  "Art Room",
  "Music Room",
  "Staff Room",
];

const labelStyle = "grid gap-1.5 text-sm font-semibold";
const tableColumns = [
  { label: "Room" },
  { label: "Location" },
  { label: "Capacity", numeric: true },
  { label: "Status" },
];

function KpiCard({ title, value, status, footer, prominent, progress, icon: Icon }) {
  return (
    <section
      className={cn(
        "flex min-h-32 min-w-0 flex-col rounded-xl border p-4.5 shadow-[0_1px_2px_rgba(25,39,34,0.04)]",
        prominent ? "border-rail bg-rail text-rail-foreground" : "border-border bg-card",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h2
          className={cn(
            "text-xs font-semibold tracking-wide uppercase",
            prominent ? "text-lime" : "text-muted-foreground",
          )}
        >
          {title}
        </h2>
        {Icon && (
          <Icon
            size={15}
            aria-hidden="true"
            className={prominent ? "text-lime" : "text-primary"}
          />
        )}
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <p className="text-3xl/9 font-bold tracking-tight tabular-nums">{value}</p>
        {status && (
          <span className={cn("text-xs font-semibold", prominent ? "text-lime" : "text-primary")}>
            {status}
          </span>
        )}
      </div>
      {progress && (
        <div className="mt-2 space-y-1">
          <div className={cn("h-1.5 w-full overflow-hidden rounded-full", prominent ? "bg-rail-active" : "bg-muted")}>
            <div
              className={cn("h-full rounded-full transition-all", prominent ? "bg-lime" : "bg-primary")}
              style={{ width: `${Math.min(100, Math.max(0, progress.percent))}%` }}
            />
          </div>
          <p className={cn("text-xs tabular-nums", prominent ? "text-rail-foreground/85" : "text-muted-foreground")}>
            {progress.label}
          </p>
        </div>
      )}
      {footer && (
        <p className={cn("mt-auto pt-2.5 text-xs", prominent ? "text-rail-foreground/90" : "text-muted-foreground")}>
          {footer}
        </p>
      )}
    </section>
  );
}

function RoomEditForm({ room, busy, onSave, onCancel }) {
  const [name, setName] = useState(room.name || "");
  const [location, setLocation] = useState(room.location || "");
  const [capacity, setCapacity] = useState(room.capacity != null ? String(room.capacity) : "");
  const [error, setError] = useState("");

  const fieldClass =
    "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm font-normal focus-visible:outline-2 focus-visible:outline-ring";

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    const trimmedName = cleanName(name);
    if (!trimmedName) {
      setError("Room name is required.");
      return;
    }
    let parsedCapacity = null;
    if (capacity.trim() !== "") {
      const n = Number(capacity);
      if (!Number.isInteger(n) || n < 1 || n > 2147483647) {
        setError("Capacity must be a positive whole number.");
        return;
      }
      parsedCapacity = n;
    }
    const err = await onSave(room.id, {
      name: trimmedName,
      location: location.trim() || null,
      capacity: parsedCapacity,
    });
    if (err) setError(err);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-lg border border-border bg-card p-3">
      <h3 className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
        Edit room details
      </h3>
      <label className="grid gap-1 text-xs font-semibold">
        Room name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={120}
          required
          className={fieldClass}
        />
      </label>
      <label className="grid gap-1 text-xs font-semibold">
        Location / wing
        <input
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          maxLength={200}
          placeholder="e.g. Block A · Ground Floor"
          className={fieldClass}
        />
      </label>
      <label className="grid gap-1 text-xs font-semibold">
        Seat capacity
        <input
          type="number"
          min={1}
          max={2147483647}
          step={1}
          value={capacity}
          onChange={(event) => setCapacity(event.target.value)}
          placeholder="Optional"
          className={fieldClass}
        />
      </label>
      {error && (
        <p role="alert" className="rounded bg-error-surface px-2.5 py-1.5 text-xs font-medium text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? "Saving…" : "Save room"}
        </Button>
      </div>
    </form>
  );
}

function RoomInspector({ room, busy, onUpdateRoom }) {
  const [editing, setEditing] = useState(false);
  const [lastRoomId, setLastRoomId] = useState(room?.id);

  if (lastRoomId !== room?.id) {
    setLastRoomId(room?.id);
    setEditing(false);
  }

  if (!room) {
    return <DataState>Select a room to inspect its location, capacity, or edit details.</DataState>;
  }

  const hasCapacity = room.capacity != null;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-rail text-rail-foreground">
            <DoorOpen size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-lg font-bold wrap-break-word">{room.name}</h2>
            <p className="text-xs text-muted-foreground">{room.location || "No location assigned"}</p>
          </div>
        </div>
        <StatusPill tone={hasCapacity ? "success" : "warning"}>
          {hasCapacity ? "Ready" : "Needs capacity"}
        </StatusPill>
      </div>

      {editing && onUpdateRoom ? (
        <RoomEditForm
          room={room}
          busy={busy}
          onCancel={() => setEditing(false)}
          onSave={async (id, payload) => {
            const err = await onUpdateRoom(id, payload);
            if (!err) setEditing(false);
            return err;
          }}
        />
      ) : (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
              Space details
            </span>
            {onUpdateRoom && (
              <Button type="button" size="xs" variant="outline" onClick={() => setEditing(true)}>
                <Pencil size={12} aria-hidden="true" /> Edit room
              </Button>
            )}
          </div>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-lg border border-border bg-card p-3 text-sm">
            <dt className="text-muted-foreground">Location</dt>
            <dd className="font-semibold wrap-break-word">{room.location || "—"}</dd>
            <dt className="text-muted-foreground">Seat capacity</dt>
            <dd className="font-semibold tabular-nums">
              {room.capacity != null ? `${room.capacity.toLocaleString()} seats` : "Unset"}
            </dd>
            <dt className="text-muted-foreground">Room code</dt>
            <dd className="truncate font-mono text-xs text-muted-foreground">{room.code}</dd>
          </dl>
        </>
      )}
    </div>
  );
}

export function RoomsSetup({
  rooms,
  sectionsCount = 0,
  onSave,
  onUpdateRoom,
  onOpenClasses,
  inputStyle,
  busy,
}) {
  const [builderOpen, setBuilderOpen] = useState(rooms.length === 0);
  const [mode, setMode] = useState("numbered");
  const [prefix, setPrefix] = useState("Room");
  const [startNumber, setStartNumber] = useState("101");
  const [count, setCount] = useState("6");
  const [defaultCapacity, setDefaultCapacity] = useState("");
  const [defaultLocation, setDefaultLocation] = useState("");
  const [draft, setDraft] = useState([]);
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [directoryQuery, setDirectoryQuery] = useState("");
  const [locationFilter, setLocationFilter] = useState("all");
  const [entryError, setEntryError] = useState("");
  const [reviewError, setReviewError] = useState(null);

  function parseOptionalCapacity() {
    if (!defaultCapacity.trim()) return { value: null };
    const n = Number(defaultCapacity);
    if (!Number.isInteger(n) || n < 1 || n > 2147483647) {
      return { error: "Default capacity must be a positive whole number." };
    }
    return { value: n };
  }

  function appendEntries(names) {
    const capCheck = parseOptionalCapacity();
    if (capCheck.error) {
      setEntryError(capCheck.error);
      return false;
    }
    const loc = defaultLocation.trim();
    const newRows = names.map((name) => ({
      id: crypto.randomUUID(),
      name,
      capacity: capCheck.value != null ? String(capCheck.value) : "",
      location: loc,
    }));
    setDraft((previous) => [...previous, ...newRows]);
    setEntryError("");
    setReviewError(null);
    return true;
  }

  function generateRooms(event) {
    event.preventDefault();
    const start = Number(startNumber);
    const length = Number(count);
    const roomPrefix = cleanName(prefix);
    if (!roomPrefix) {
      setEntryError("Enter a room prefix.");
      event.currentTarget.elements.namedItem("prefix").focus();
      return;
    }
    if (!Number.isSafeInteger(start + length - 1)) {
      setEntryError("Choose a smaller starting number.");
      event.currentTarget.elements.namedItem("startNumber").focus();
      return;
    }
    appendEntries(
      Array.from({ length }, (_, index) => `${roomPrefix} ${start + index}`),
    );
  }

  function addNames(event) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("names");
    const names = splitNames(input.value);
    if (!names.length) {
      setEntryError("Enter at least one room name.");
      input.focus();
      return;
    }
    if (appendEntries(names)) {
      input.value = "";
    }
  }

  async function saveRooms(event) {
    event.preventDefault();
    const taken = new Set(rooms.map(({ name }) => nameKey(name)));
    const items = [];
    for (const row of draft) {
      const cleaned = cleanName(row.name);
      const key = nameKey(cleaned);
      if (!key || taken.has(key)) {
        setReviewError({
          id: row.id,
          message: key
            ? `“${cleaned}” already exists or appears more than once.`
            : "Enter a name for this room.",
        });
        event.currentTarget.elements.namedItem(row.id)?.focus();
        return;
      }
      let capacity = null;
      if (String(row.capacity || "").trim() !== "") {
        const parsed = Number(row.capacity);
        if (!Number.isInteger(parsed) || parsed < 1 || parsed > 2147483647) {
          setReviewError({
            id: row.id,
            message: `Enter a positive whole number capacity for “${cleaned}”.`,
          });
          return;
        }
        capacity = parsed;
      }
      taken.add(key);
      items.push({
        name: cleaned,
        capacity,
        location: String(row.location || "").trim() || null,
      });
    }
    const error = await onSave(items);
    if (error) {
      setReviewError({ message: error });
      return;
    }
    setDraft([]);
    setReviewError(null);
    setBuilderOpen(false);
  }

  const listedNames = new Set(
    [...rooms, ...draft].map(({ name }) => nameKey(name)),
  );
  const sizedRooms = rooms.filter((item) => item.capacity != null);
  const totalSeats = sizedRooms.reduce((sum, item) => sum + item.capacity, 0);
  const capacityPct = rooms.length ? Math.round((sizedRooms.length / rooms.length) * 100) : 0;
  const distinctLocations = Array.from(
    new Set(rooms.map((item) => (item.location || "").trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));

  const search = directoryQuery.trim().toLowerCase();
  const filteredRooms = rooms.filter((room) => {
    const matchesSearch =
      !search ||
      `${room.name} ${room.code} ${room.location ?? ""}`.toLowerCase().includes(search);
    const matchesLocation =
      locationFilter === "all" ||
      (locationFilter === "unset"
        ? !room.location
        : (room.location || "").trim() === locationFilter);
    return matchesSearch && matchesLocation;
  });

  const selectedRoom =
    rooms.find((item) => item.id === selectedRoomId) ?? filteredRooms[0] ?? null;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <KpiCard
          prominent
          title="Campus spaces"
          value={rooms.length}
          status={`${sizedRooms.length} sized`}
          icon={DoorOpen}
          progress={
            rooms.length
              ? {
                  percent: capacityPct,
                  label: `${capacityPct}% of rooms have seat capacity set`,
                }
              : null
          }
          footer={`${totalSeats.toLocaleString()} total room seats`}
        />
        <KpiCard
          title="Locations & blocks"
          value={distinctLocations.length}
          icon={MapPin}
          footer={
            distinctLocations.length
              ? distinctLocations.slice(0, 3).join(", ")
              : "Add floor or wing locations on rooms"
          }
        />
        <KpiCard
          title="Section coverage"
          value={sectionsCount}
          status={sectionsCount > 0 ? (rooms.length >= sectionsCount ? "Covered" : "Shortage") : undefined}
          icon={Building}
          footer={
            sectionsCount
              ? `${rooms.length} rooms for ${sectionsCount} active sections`
              : "No active sections in selected session"
          }
        />
        <section className="flex min-h-32 flex-col rounded-xl border border-border bg-warm p-4.5 shadow-[0_1px_2px_rgba(25,39,34,0.04)]">
          <h2 className="text-xs font-semibold tracking-wide uppercase">Quick actions</h2>
          <ul className="mt-2.5 space-y-1.5 text-sm">
            <li>
              <button
                type="button"
                onClick={() => {
                  setMode("numbered");
                  setBuilderOpen(true);
                }}
                className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left font-medium hover:bg-card hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span>Generate numbered rooms</span>
                <ArrowRight size={14} className="shrink-0 text-primary" aria-hidden="true" />
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() => {
                  setMode("named");
                  setBuilderOpen(true);
                }}
                className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left font-medium hover:bg-card hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span>Add labs, library & halls</span>
                <ArrowRight size={14} className="shrink-0 text-primary" aria-hidden="true" />
              </button>
            </li>
            {onOpenClasses && (
              <li>
                <button
                  type="button"
                  onClick={onOpenClasses}
                  className="flex w-full items-center justify-between gap-2 rounded px-1.5 py-1 text-left font-medium hover:bg-card hover:text-primary focus-visible:outline-2 focus-visible:outline-ring"
                >
                  <span>Open classes & sections</span>
                  <ArrowRight size={14} className="shrink-0 text-primary" aria-hidden="true" />
                </button>
              </li>
            )}
          </ul>
        </section>
      </div>

      <WorkspaceColumns
        label="Room inspector"
        detail={
          <RoomInspector
            room={selectedRoom}
            busy={busy}
            onUpdateRoom={onUpdateRoom}
          />
        }
      >
        {builderOpen && (
          <Panel
            title="Add campus rooms"
            description="Generate numbered classrooms or add named spaces with optional location and seat capacity."
            action={
              rooms.length > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setBuilderOpen(false)}>
                  Close
                </Button>
              )
            }
          >
            <div className="space-y-4 p-4 sm:p-5">
              <div
                role="group"
                aria-label="Room entry method"
                className="flex flex-wrap gap-2"
              >
                {[
                  { id: "numbered", label: "Numbered rooms" },
                  { id: "named", label: "Named spaces" },
                ].map(({ id, label }) => (
                  <Button
                    key={id}
                    type="button"
                    variant={mode === id ? "default" : "outline"}
                    size="sm"
                    aria-pressed={mode === id}
                    onClick={() => {
                      setMode(id);
                      setEntryError("");
                    }}
                  >
                    {label}
                  </Button>
                ))}
              </div>

              <div className="grid gap-3 rounded-lg border border-border bg-muted/40 p-3 sm:grid-cols-2">
                <label className="grid gap-1 text-xs font-semibold">
                  Default location / wing (optional)
                  <input
                    value={defaultLocation}
                    onChange={(event) => setDefaultLocation(event.target.value)}
                    placeholder="e.g. Block A · 1st Floor"
                    maxLength={200}
                    className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm font-normal focus-visible:outline-2 focus-visible:outline-ring"
                  />
                </label>
                <label className="grid gap-1 text-xs font-semibold">
                  Default seat capacity (optional)
                  <input
                    type="number"
                    min={1}
                    max={2147483647}
                    step={1}
                    value={defaultCapacity}
                    onChange={(event) => setDefaultCapacity(event.target.value)}
                    placeholder="e.g. 40"
                    className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm font-normal focus-visible:outline-2 focus-visible:outline-ring"
                  />
                </label>
              </div>

              {mode === "numbered" ? (
                <form
                  className="grid gap-4 sm:grid-cols-2"
                  onSubmit={generateRooms}
                >
                  <label className={labelStyle}>
                    Room prefix
                    <input
                      name="prefix"
                      value={prefix}
                      onChange={(event) => setPrefix(event.target.value)}
                      className={inputStyle}
                      required
                    />
                  </label>
                  <label className={labelStyle}>
                    Starting number
                    <input
                      name="startNumber"
                      type="number"
                      min={1}
                      max={Number.MAX_SAFE_INTEGER}
                      step={1}
                      value={startNumber}
                      onChange={(event) => setStartNumber(event.target.value)}
                      className={inputStyle}
                      required
                    />
                  </label>
                  <CountStepper
                    label="Number of rooms"
                    value={count}
                    onChange={setCount}
                    max={100}
                  />
                  <div className="flex items-end">
                    <Button type="submit" variant="outline" size="lg">
                      <Plus size={16} aria-hidden="true" /> Generate room names
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <div
                    role="group"
                    aria-label="Suggested rooms"
                    className="flex flex-wrap gap-1.5"
                  >
                    {roomSuggestions.map((name) => (
                      <Button
                        key={name}
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={listedNames.has(nameKey(name))}
                        onClick={() => appendEntries([name])}
                      >
                        <Plus size={14} aria-hidden="true" /> {name}
                      </Button>
                    ))}
                  </div>
                  <form className="space-y-3" onSubmit={addNames}>
                    <label className={labelStyle}>
                      Custom room names
                      <span className="text-xs font-normal text-muted-foreground">
                        Enter names on separate lines or separate them with commas.
                      </span>
                      <textarea
                        name="names"
                        rows={3}
                        className="w-full rounded-md border border-input bg-card px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        placeholder={"Biology Lab\nAuditorium"}
                      />
                    </label>
                    <Button type="submit" variant="outline" size="sm">
                      <Plus size={14} aria-hidden="true" /> Add names to review
                    </Button>
                  </form>
                </div>
              )}

              {entryError && (
                <p role="alert" className="text-sm text-destructive">
                  {entryError}
                </p>
              )}

              {draft.length > 0 && (
                <form className="space-y-3 border-t border-border pt-4" onSubmit={saveRooms}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold">Review & customize ({draft.length})</h3>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        setDraft([]);
                        setReviewError(null);
                      }}
                    >
                      Clear draft
                    </Button>
                  </div>

                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {draft.map((row, index) => (
                      <div
                        key={row.id}
                        className="grid items-end gap-2 rounded-lg border border-border bg-muted/30 p-2.5 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_5.5rem_auto]"
                      >
                        <label className="grid gap-1 text-xs font-semibold">
                          Name
                          <input
                            name={row.id}
                            value={row.name}
                            aria-invalid={reviewError?.id === row.id}
                            onChange={(event) => {
                              const next = event.target.value;
                              setDraft((current) =>
                                current.map((item) =>
                                  item.id === row.id ? { ...item, name: next } : item,
                                ),
                              );
                              setReviewError(null);
                            }}
                            className="h-9 w-full rounded-md border border-input bg-card px-2.5 text-sm font-normal"
                          />
                        </label>
                        <label className="grid gap-1 text-xs font-semibold">
                          Location
                          <input
                            value={row.location}
                            placeholder="Optional"
                            onChange={(event) => {
                              const next = event.target.value;
                              setDraft((current) =>
                                current.map((item) =>
                                  item.id === row.id ? { ...item, location: next } : item,
                                ),
                              );
                            }}
                            className="h-9 w-full rounded-md border border-input bg-card px-2.5 text-sm font-normal"
                          />
                        </label>
                        <label className="grid gap-1 text-xs font-semibold">
                          Seats
                          <input
                            type="number"
                            min={1}
                            max={2147483647}
                            step={1}
                            value={row.capacity}
                            placeholder="—"
                            onChange={(event) => {
                              const next = event.target.value;
                              setDraft((current) =>
                                current.map((item) =>
                                  item.id === row.id ? { ...item, capacity: next } : item,
                                ),
                              );
                            }}
                            className="h-9 w-full rounded-md border border-input bg-card px-2.5 text-sm font-normal"
                          />
                        </label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove room ${index + 1} from review`}
                          onClick={() => {
                            setDraft((current) => current.filter((item) => item.id !== row.id));
                            setReviewError(null);
                          }}
                        >
                          <X aria-hidden="true" />
                        </Button>
                      </div>
                    ))}
                  </div>

                  {reviewError && (
                    <p role="alert" className="text-sm text-destructive">
                      {reviewError.message}
                    </p>
                  )}

                  <Button type="submit" disabled={busy}>
                    {busy
                      ? "Saving…"
                      : `Save ${draft.length} ${draft.length === 1 ? "room" : "rooms"}`}
                  </Button>
                </form>
              )}
            </div>
          </Panel>
        )}

        <Panel
          title="Room directory"
          description={`Showing ${filteredRooms.length} of ${rooms.length} campus spaces`}
          action={
            !builderOpen && (
              <Button type="button" size="sm" onClick={() => setBuilderOpen(true)}>
                <Plus size={15} aria-hidden="true" /> Add rooms
              </Button>
            )
          }
        >
          <div className="flex flex-wrap gap-2 border-b border-border p-3">
            <label className="flex min-w-44 flex-1 items-center gap-2 rounded-lg border border-input bg-card px-3 focus-within:outline-2 focus-within:outline-ring">
              <Search size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
              <input
                type="search"
                aria-label="Filter rooms"
                placeholder="Search room name, code, or location"
                value={directoryQuery}
                onChange={(event) => setDirectoryQuery(event.target.value)}
                className="h-11 min-w-0 w-full outline-none md:h-9"
              />
            </label>
            <SelectField
              size="compact"
              aria-label="Filter by location"
              value={locationFilter}
              onChange={(event) => setLocationFilter(event.target.value)}
              wrapperClassName="w-full sm:w-44"
            >
              <option value="all">All locations</option>
              {distinctLocations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
              <option value="unset">No location set</option>
            </SelectField>
          </div>

          <WorkspaceTable
            caption="Campus room directory"
            columns={tableColumns}
            empty={rooms.length ? "No rooms match these filters." : "No rooms added yet."}
            emptyAction={
              rooms.length > 0 && (directoryQuery || locationFilter !== "all") ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setDirectoryQuery("");
                    setLocationFilter("all");
                  }}
                >
                  Clear filters
                </Button>
              ) : !builderOpen ? (
                <Button type="button" size="sm" variant="outline" onClick={() => setBuilderOpen(true)}>
                  <LayoutGrid size={14} aria-hidden="true" /> Add rooms
                </Button>
              ) : null
            }
          >
            {filteredRooms.length
              ? filteredRooms.map((room) => {
                  const isSelected = selectedRoom?.id === room.id;
                  const hasCapacity = room.capacity != null;
                  return (
                    <tr key={room.id} className={isSelected ? "bg-accent" : "hover:bg-muted"}>
                      <td>
                        <button
                          type="button"
                          data-row-select
                          aria-pressed={isSelected}
                          onClick={() => setSelectedRoomId(room.id)}
                          className="min-h-11 rounded text-left font-semibold text-primary focus-visible:outline-2 focus-visible:outline-ring md:min-h-7"
                        >
                          {room.name}
                        </button>
                      </td>
                      <td className="text-xs text-muted-foreground">
                        {room.location || "—"}
                      </td>
                      <td className="text-right font-semibold tabular-nums">
                        {hasCapacity ? room.capacity.toLocaleString() : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td>
                        <StatusPill tone={hasCapacity ? "success" : "warning"}>
                          {hasCapacity ? "Ready" : "Unset"}
                        </StatusPill>
                      </td>
                    </tr>
                  );
                })
              : null}
          </WorkspaceTable>
        </Panel>
      </WorkspaceColumns>
    </div>
  );
}
