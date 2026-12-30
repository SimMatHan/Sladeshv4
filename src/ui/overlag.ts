import { useEffect, type RefObject } from "react";

/**
 * Det, der er fælles for alt, der lægger sig over siden: arkene og billederne i
 * fuld skærm.
 *
 * Siden bagved står stille. Uden det ruller den, når man ruller ovenpå, og det
 * føles, som om appen mister grebet.
 *
 * Fokus følger med: ind, når det åbner, og tilbage til knappen, der åbnede det,
 * når det lukker. Uden det blev en skærmlæser stående på siden bagved. Det
 * lægges på fladen selv og ikke på det første felt, som ville kalde tastaturet
 * frem.
 */
export function useOverlag(rod: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const rulning = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const foer = document.activeElement;
    rod.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = rulning;
      if (foer instanceof HTMLElement && foer.isConnected) {
        foer.focus({ preventScroll: true });
      }
    };
  }, [rod]);
}
