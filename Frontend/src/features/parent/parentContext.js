import { createContext, useContext } from "react";

export const ParentContext = createContext(null);

export function useParent() {
  return useContext(ParentContext);
}
