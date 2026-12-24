import { getDrinkDayStart } from "../../convex/constants";

/**
 * Husker, at man har drukket en Sladesh, som ikke er logget endnu.
 *
 * Spørgsmålet kommer, lige efter man har gennemført, og dér ryger telefonen
 * tit i lommen. Lukker styresystemet appen imens, ville genstanden aldrig blive
 * talt med. Derfor står det på telefonen, til der er svaret.
 */
const NOEGLE = "sladesh-genstand:";

/** Kun samme drikkedag: i morgen er det for sent at logge den. */
export function skalSpoerge(gennemfoert: number, nu: number): boolean {
  return gennemfoert > 0 && getDrinkDayStart(gennemfoert) === getDrinkDayStart(nu);
}

// `localStorage` kaster i private vinduer. Så spørges der kun, mens appen er
// åben.
export function venterGenstand(userId: string): boolean {
  try {
    return skalSpoerge(Number(localStorage.getItem(NOEGLE + userId)), Date.now());
  } catch {
    return false;
  }
}

export function huskGenstand(userId: string, venter: boolean): void {
  try {
    if (venter) localStorage.setItem(NOEGLE + userId, String(Date.now()));
    else localStorage.removeItem(NOEGLE + userId);
  } catch {
    // Se ovenfor.
  }
}
