import { useId } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";

export function CountStepper({ label, value, onChange, max, autoFocus }) {
  const id = useId();
  const count = Number(value);

  function stepBy(amount) {
    const start = Number.isInteger(count) && count > 0 ? count : 1;
    onChange(String(Math.max(1, Math.min(max, start + amount))));
  }

  return (
    <div className="grid gap-1.5 text-sm font-semibold">
      <label htmlFor={id}>{label}</label>
      <div className="flex w-fit items-center rounded-lg border border-input bg-card">
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          aria-label={`Decrease ${label.toLowerCase()}`}
          disabled={count <= 1}
          onClick={() => stepBy(-1)}
        >
          <Minus aria-hidden="true" />
        </Button>
        <input
          id={id}
          type="number"
          min={1}
          max={max}
          step={1}
          value={value}
          required
          data-initial-focus={autoFocus ? "" : undefined}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-14 [appearance:textfield] text-center text-base tabular-nums focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          aria-label={`Increase ${label.toLowerCase()}`}
          disabled={count >= max}
          onClick={() => stepBy(1)}
        >
          <Plus aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
