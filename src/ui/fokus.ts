import type { KeyboardEvent } from "react";

/** Det, man kan nå med Tab. */
const FOKUSERBART =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]';

/** Lader Tab gå i ring inde i `rod` frem for ud i siden bagved. */
export function holdTabInde(
  event: KeyboardEvent<HTMLElement>,
  rod: HTMLElement | null,
): void {
  if (event.key !== "Tab" || rod === null) return;
  const alle = [...rod.querySelectorAll<HTMLElement>(FOKUSERBART)].filter(
    (element) => element.tabIndex >= 0 && element.offsetParent !== null,
  );
  if (alle.length === 0) return;

  const foerste = alle[0];
  const sidste = alle[alle.length - 1];
  const nu = document.activeElement;

  if (event.shiftKey && (nu === foerste || nu === rod)) {
    event.preventDefault();
    sidste.focus();
  } else if (!event.shiftKey && nu === sidste) {
    event.preventDefault();
    foerste.focus();
  }
}
