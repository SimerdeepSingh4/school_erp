import { useId, useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";

export function ModalDialog({ title, description, onClose, error, children }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    dialog.querySelector("[data-initial-focus]")?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100%-2rem))] overflow-y-auto rounded-xl border border-border bg-card p-5 text-card-foreground shadow-(--shadow-overlay) backdrop:bg-foreground/35 sm:p-6"
    >
      <header className="mb-5 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={titleId} className="text-xl font-bold wrap-break-word">
            {title}
          </h2>
          {description && <p id={descriptionId} className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          aria-label="Close"
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>
      </header>
      {error && (
        <p
          role="alert"
          className="mb-3 rounded-md bg-error-surface px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {children}
    </dialog>
  );
}
