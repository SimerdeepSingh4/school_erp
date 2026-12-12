import { useEffect, useState } from "react";

function formatLocalDate(date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function nextLocalDate(today) {
  const date = new Date(`${today}T00:00:00`);
  date.setDate(date.getDate() + 1);
  return formatLocalDate(date);
}

export function useLocalDate() {
  const [today, setToday] = useState(() => formatLocalDate(new Date()));

  useEffect(() => {
    let timer;
    function refreshDate() {
      clearTimeout(timer);
      const now = new Date();
      setToday(formatLocalDate(now));
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
      );
      timer = setTimeout(refreshDate, nextMidnight - now);
    }

    refreshDate();
    window.addEventListener("focus", refreshDate);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", refreshDate);
    };
  }, []);

  return today;
}

export function findCurrentSession(sessions, today) {
  return sessions.reduce((current, session) => {
    const includesToday =
      session.startDate <= today && today <= session.endDate;
    return includesToday && (!current || current.startDate < session.startDate)
      ? session
      : current;
  }, null);
}
