import { createContext, useContext } from "react";

export const PagerTabActiveContext = createContext<boolean>(true);

/**
 * Returns whether the enclosing main pager tab is currently active. Defaults
 * to `true` for screens rendered outside the pager.
 */
export function usePagerTabActive(): boolean {
  return useContext(PagerTabActiveContext);
}
