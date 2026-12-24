/**
 * Hvor man skal hen, efter et tryk på en notifikation.
 *
 * To veje ind. Var appen lukket, står målet i adressen, den blev åbnet med. Var
 * den åben, sender service workeren det som en besked. Se scripts/sw-skabelon.js.
 *
 * Målet venter her, til skallen er klar til det. Man kan være ved at logge ind,
 * eller profilen kan være undervejs, og så må det ikke gå tabt.
 */
import { laesPushUrl, type Pushmaal } from "../../convex/pushRules";

let venter: Pushmaal | undefined;
const lyttere = new Set<() => void>();

function saet(maal: Pushmaal | undefined): void {
  venter = maal;
  for (const lytter of lyttere) lytter();
}

/** Kaldes én gang ved opstart, før React, så ingen besked når at komme først. */
export function startNotifikationsmaal(): void {
  const maal = laesPushUrl(window.location.search);
  if (maal !== undefined) {
    venter = maal;
    // Væk fra adressen igen. Ellers ville en genindlæsning en time senere kaste
    // en tilbage i chatten.
    window.history.replaceState(null, "", window.location.pathname);
  }

  navigator.serviceWorker?.addEventListener("message", (event) => {
    const data = event.data as { type?: unknown; url?: unknown } | null;
    if (data?.type !== "gaa-til" || typeof data.url !== "string") return;
    const nyt = laesPushUrl(data.url);
    if (nyt !== undefined) saet(nyt);
  });
}

export function lytTilMaal(lytter: () => void): () => void {
  lyttere.add(lytter);
  return () => lyttere.delete(lytter);
}

export const ventendeMaal = (): Pushmaal | undefined => venter;

/** Man er fremme, eller det kan ikke lade sig gøre. */
export const glemMaal = (): void => saet(undefined);
