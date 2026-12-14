import { useSyncExternalStore } from "react";

// The brand row in Paseo's header and the sidebar view are separate trees in
// one bundle. The view asks here whether the row is on screen, so the way into
// the radar is shown once and never twice.
let rows = 0;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function mountBrandRow() {
  rows++;
  listeners.forEach((listener) => listener());
  return () => {
    rows--;
    listeners.forEach((listener) => listener());
  };
}

export const brandRowShown = () => rows > 0;

export function useBrandRow() {
  return useSyncExternalStore(subscribe, brandRowShown, () => false);
}
