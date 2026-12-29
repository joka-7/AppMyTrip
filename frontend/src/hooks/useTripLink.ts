import { useEffect, useRef } from "react";
import { parseTripLink } from "../services/tripLink";

/** Reports the message of a trip link, on arrival and when one is opened while the app is running. */
export function useTripLink(onText: (text: string) => void): void {
  const onTextRef = useRef(onText);
  useEffect(() => {
    onTextRef.current = onText;
  });

  useEffect(() => {
    const readLink = () => {
      const text = parseTripLink(window.location.hash);
      if (!text) return;
      // Cleared at once, so a reload doesn't bring the message back over an edit.
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname + window.location.search,
      );
      onTextRef.current(text);
    };
    readLink();
    window.addEventListener("hashchange", readLink);
    return () => window.removeEventListener("hashchange", readLink);
  }, []);
}
