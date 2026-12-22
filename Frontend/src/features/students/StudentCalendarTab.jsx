import { useEffect, useState } from "react";
import { apiRequest } from "@/api/client.js";
import { DataState, Panel } from "@/components/ui/workspace.jsx";
import { SchoolCalendarView } from "@/features/operations/SchoolCalendarView.jsx";

export function StudentCalendarTab({ token }) {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/v1/student/calendar", { token, signal: controller.signal })
      .then((res) => {
        if (!controller.signal.aborted) {
          setEvents(res.events ?? []);
          setError("");
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || "Could not load school calendar.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [token]);

  if (loading) return <Panel><DataState kind="loading">Loading school calendar…</DataState></Panel>;
  if (error) return <Panel><DataState kind="error">{error}</DataState></Panel>;

  return (
    <SchoolCalendarView
      events={events}
      canManage={false}
      title="School calendar & events"
      description="Holidays, exams, PTMs, events, and important notices for your current session."
    />
  );
}
