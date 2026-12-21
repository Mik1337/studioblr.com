import { useSyncExternalStore } from "react";

const MOBILE_QUERY = "(max-width: 820px)";

export function useIsMobile() {
  return useSyncExternalStore(
    (onChange) => {
      const query = matchMedia(MOBILE_QUERY);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}
