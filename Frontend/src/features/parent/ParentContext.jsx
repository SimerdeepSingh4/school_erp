import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { setActiveStudentId as setClientActiveStudentId } from "@/api/client.js";
import { fetchParentChildren } from "@/api/parent.api.js";

const ParentContext = createContext(null);

export function ParentProvider({ token, children: node }) {
  const [childrenList, setChildrenList] = useState([]);
  const [date, setDate] = useState("");
  const [highlightedCount, setHighlightedCount] = useState(0);
  const [activeStudentId, setActiveStudentIdState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const selectChild = useCallback((studentId) => {
    const next = studentId ? String(studentId).trim() : null;
    setClientActiveStudentId(next);
    setActiveStudentIdState(next);
  }, []);

  const refreshChildren = useCallback(async (signal) => {
    setLoading(true);
    try {
      const res = await fetchParentChildren(token, signal);
      if (signal?.aborted) return;
      const list = res?.children ?? [];
      setChildrenList(list);
      setDate(res?.date ?? "");
      setHighlightedCount(res?.highlightedCount ?? 0);
      setError("");
      setActiveStudentIdState((prev) => {
        if (prev && list.some((c) => c.studentId === prev)) {
          return prev;
        }
        if (list.length === 1) {
          setClientActiveStudentId(list[0].studentId);
          return list[0].studentId;
        }
        setClientActiveStudentId(null);
        return null;
      });
    } catch (err) {
      if (!signal?.aborted) {
        setError(err?.message || "Could not load linked children.");
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [token]);

  useEffect(() => {
    const controller = new AbortController();
    refreshChildren(controller.signal);
    return () => {
      controller.abort();
      setClientActiveStudentId(null);
    };
  }, [refreshChildren]);

  const activeChild =
    childrenList.find((c) => c.studentId === activeStudentId) ?? null;

  return (
    <ParentContext.Provider
      value={{
        childrenList,
        date,
        highlightedCount,
        activeStudentId,
        activeChild,
        loading,
        error,
        selectChild,
        refreshChildren,
      }}
    >
      {node}
    </ParentContext.Provider>
  );
}

export function useParent() {
  return useContext(ParentContext);
}
