import { useEffect, useState } from "react";
import { Megaphone } from "lucide-react";
import { apiRequest } from "@/api/client.js";
import { Button } from "@/components/ui/button.jsx";
import { StatusPill } from "@/components/ui/workspace.jsx";

const PRIORITY_TONE = { normal: "muted", important: "warning", urgent: "error" };

export function AnnouncementMarquee({ token, onNavigate }) {
  const [items, setItems] = useState([]);
  const [state, setState] = useState("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/operations/announcements", { token, signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setItems(result.announcements ?? []);
        setState("ready");
      })
      .catch((failure) => {
        if (controller.signal.aborted) return;
        setError(failure.message || "Announcements are unavailable.");
        setState("error");
      });
    return () => controller.abort();
  }, [token]);

  if (state === "loading") {
    return <div className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground" role="status">Loading announcements…</div>;
  }
  if (state === "error") {
    return <div className="rounded-xl border border-error-surface bg-error-surface/50 px-4 py-3 text-sm text-destructive" role="alert">{error}</div>;
  }
  if (!items.length) return null;

  const messages = items.map((item) => (
    <span key={item.id} className="inline-flex items-center gap-2 whitespace-nowrap px-8">
      <StatusPill tone={PRIORITY_TONE[item.priority] ?? "muted"}>{item.priority || "normal"}</StatusPill>
      <span className="font-semibold">{item.title}</span>
      <span className="text-rail-foreground/80">{item.body}</span>
      <span className="text-lime/80">· {item.publishedByName || "Principal"}</span>
    </span>
  ));

  return (
    <section className="min-w-0 max-w-full overflow-hidden rounded-xl border border-rail-active bg-rail text-rail-foreground" aria-label="School announcements">
      <div className="flex items-center gap-3 border-b border-rail-active px-4 py-2 text-xs font-bold uppercase tracking-wide text-lime">
        <Megaphone size={15} aria-hidden="true" />
        <span>Principal announcements</span>
        <Button type="button" size="sm" variant="ghost" className="ml-auto h-7 px-2 text-lime hover:bg-rail-active hover:text-lime" onClick={() => onNavigate({ page: "announcements" })}>View all</Button>
      </div>
      <div className="teacher-announcement-viewport relative h-12 w-full min-w-0 max-w-full overflow-hidden" title="Pause on hover">
        <div className="teacher-announcement-marquee motion-reduce:animate-none hover:[animation-play-state:paused]">
          {messages}
          <span aria-hidden="true" className="inline-flex">{messages}</span>
        </div>
      </div>
    </section>
  );
}
