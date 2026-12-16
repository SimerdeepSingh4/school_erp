import { useEffect, useState } from "react";
import { apiRequest } from "@/api/client.js";
export function useRecords(path, token, revision = 0) {
  const [state, setState] = useState({ path: "", data: null, error: "" });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    apiRequest(path, { token, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setState({ path, data, error: "" });
      })
      .catch((e) => {
        if (!controller.signal.aborted) setState({ path, data: null, error: e.message });
      });
    return () => controller.abort();
  }, [path, token, revision]);
  return state.path === path ? state : { data: null, error: "" };
}
export const write = (token, path, body, method = "POST") =>
  apiRequest(path, { token, method, body: JSON.stringify(body) });
