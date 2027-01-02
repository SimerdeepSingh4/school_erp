import { useId, useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button.jsx";
import { cn } from "@/lib/utils.js";

export function ModalDialog({ title, description, onClose, error, className, children }) {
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
      className={cn(
        "m-auto max-h-[calc(100dvh-2rem)] w-[min(34rem,calc(100%-2rem))] overflow-y-auto rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-(--shadow-overlay) backdrop:bg-[#0B1F49]/40 sm:p-6",
        className,
      )}
    >
      <header className="mb-5 flex items-start justify-between gap-3 border-b border-border/70 pb-3.5">
        <div className="min-w-0">
          <h2 id={titleId} className="text-xl font-extrabold text-[#0B1F49] wrap-break-word">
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
          className="mb-3 rounded-xl bg-error-surface px-3 py-2 text-sm font-medium text-destructive"
        >
          {error}
        </p>
      )}
      {children}
    </dialog>
  );
}
