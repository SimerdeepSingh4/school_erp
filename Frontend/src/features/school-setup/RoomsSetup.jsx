import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { CountStepper } from "./CountStepper.jsx";
import { cleanName, nameKey, splitNames } from "./schoolSetupNames.js";

const roomSuggestions = ["Science Lab", "Computer Lab", "Library"];
const labelStyle = "grid gap-1.5 text-sm font-semibold";
const panelStyle = "min-w-0 rounded-xl border border-border bg-card p-5 shadow-[0_1px_2px_rgba(25,39,34,0.05)] sm:p-6";

export function RoomsSetup({ rooms, onSave, inputStyle, busy }) {
  const [mode, setMode] = useState("numbered");
  const [prefix, setPrefix] = useState("Room");
  const [startNumber, setStartNumber] = useState("101");
  const [count, setCount] = useState("6");
  const [draft, setDraft] = useState([]);
  const [entryError, setEntryError] = useState("");
  const [reviewError, setReviewError] = useState(null);

  function appendNames(names) {
    const newRows = names.map((name) => ({ id: crypto.randomUUID(), name }));
    setDraft((previous) => [...previous, ...newRows]);
    setEntryError("");
    setReviewError(null);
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
    appendNames(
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
    appendNames(names);
    input.value = "";
  }

  async function saveRooms(event) {
    event.preventDefault();
    const taken = new Set(rooms.map(({ name }) => nameKey(name)));
    for (const { id, name } of draft) {
      const key = nameKey(name);
      if (!key || taken.has(key)) {
        setReviewError({
          id,
          message: key
            ? `“${cleanName(name)}” already exists or appears more than once.`
            : "Enter a name for this room.",
        });
        event.currentTarget.elements.namedItem(id).focus();
        return;
      }
      taken.add(key);
    }
    const error = await onSave(draft.map(({ name }) => cleanName(name)));
    if (error) {
      setReviewError({ message: error });
      return;
    }
    setDraft([]);
    setReviewError(null);
  }

  const listedNames = new Set(
    [...rooms, ...draft].map(({ name }) => nameKey(name)),
  );

  return (
    <>
      <section className={panelStyle}>
        <h2 className="text-lg font-bold">Add rooms</h2>
        <div
          role="group"
          aria-label="Room entry method"
          className="mt-3 flex flex-wrap gap-2"
        >
          {[
            { id: "numbered", label: "Numbered rooms" },
            { id: "named", label: "Named rooms" },
          ].map(({ id, label }) => (
            <Button
              key={id}
              type="button"
              variant={mode === id ? "default" : "outline"}
              size="lg"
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
        {mode === "numbered" ? (
          <form
            className="mt-4 grid gap-4 sm:grid-cols-2"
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
                Generate room names
              </Button>
            </div>
          </form>
        ) : (
          <div className="mt-4 space-y-4">
            <div
              role="group"
              aria-label="Suggested rooms"
              className="flex flex-wrap gap-2"
            >
              {roomSuggestions.map((name) => (
                <Button
                  key={name}
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={listedNames.has(nameKey(name))}
                  onClick={() => appendNames([name])}
                >
                  <Plus aria-hidden="true" /> {name}
                </Button>
              ))}
            </div>
            <form className="space-y-3" onSubmit={addNames}>
              <label className={labelStyle}>
                Custom room names
                <span className="font-normal text-muted-foreground">
                  Enter names on separate lines or separate them with commas.
                </span>
                <textarea
                  name="names"
                  rows={3}
                  className="w-full rounded-md border border-input bg-card px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  placeholder={"Art Room\nMusic Room"}
                />
              </label>
              <Button type="submit" variant="outline" size="lg">
                Add names to review
              </Button>
            </form>
          </div>
        )}
        {entryError && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {entryError}
          </p>
        )}
      </section>

      {draft.length > 0 && (
        <section className={panelStyle}>
          <h2 className="text-lg font-bold">Review room names</h2>
          <form className="mt-4 space-y-3" onSubmit={saveRooms}>
            <div className="grid gap-3 sm:grid-cols-2">
              {draft.map(({ id, name }, index) => (
                <div key={id} className="flex min-w-0 items-end gap-2">
                  <label className={`min-w-0 flex-1 ${labelStyle}`}>
                    Room {index + 1} name
                    <input
                      name={id}
                      value={name}
                      className={inputStyle}
                      aria-invalid={reviewError?.id === id}
                      aria-describedby={
                        reviewError?.id === id ? "room-review-error" : undefined
                      }
                      onChange={(event) => {
                        const name = event.target.value;
                        setDraft(
                          draft.map((row) =>
                            row.id === id ? { id, name } : row,
                          ),
                        );
                        setReviewError(null);
                      }}
                    />
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-lg"
                    className="mb-1"
                    aria-label={`Remove room ${index + 1} from review`}
                    onClick={() => {
                      setDraft(draft.filter((row) => row.id !== id));
                      setReviewError(null);
                    }}
                  >
                    <X aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>
            {reviewError && (
              <p
                id="room-review-error"
                role="alert"
                className="text-sm text-destructive"
              >
                {reviewError.message}
              </p>
            )}
            <Button
              type="submit"
              size="lg"
              disabled={busy}
            >{`Add ${draft.length} ${draft.length === 1 ? "room" : "rooms"}`}</Button>
          </form>
        </section>
      )}

      <section className={panelStyle}>
        <h2 className="text-lg font-bold">Room directory</h2>
        {rooms.length ? (
          <ul className="mt-3 divide-y divide-border">
            {rooms.map((room) => (
              <li key={room.id} className="py-3 font-semibold wrap-break-word">
                {room.name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            No rooms added yet.
          </p>
        )}
      </section>
    </>
  );
}
