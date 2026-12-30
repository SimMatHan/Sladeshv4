/** Rene funktioner bag aftenens billeder, så de kan prøves uden en browser. */

import type { Maal } from "./udsnit";

/** Så det længste led er højst `maks`. Et lille billede bliver ikke større. */
export function skalerNed({ bredde, hoejde }: Maal, maks: number): Maal {
  const skala = Math.min(1, maks / Math.max(bredde, hoejde));
  return {
    bredde: Math.max(1, Math.round(bredde * skala)),
    hoejde: Math.max(1, Math.round(hoejde * skala)),
  };
}

/** Ens eget for sig. De andre med dem, man ikke har set, først, ellers i orden. */
export function storyraekke<
  S extends { erMin: boolean; set: boolean; createdAt: number },
>(stories: readonly S[]): { min: S | undefined; andre: S[] } {
  return {
    min: stories.find((story) => story.erMin),
    andre: stories
      .filter((story) => !story.erMin)
      .sort((a, b) => Number(a.set) - Number(b.set) || a.createdAt - b.createdAt),
  };
}

/** Linjen under et avisfoto. */
export function fototekst(navn: string, klokkeslaet: string, tekst?: string): string {
  const foto = `Foto: ${navn}, kl. ${klokkeslaet}.`;
  return tekst === undefined ? foto : `»${tekst}« ${foto}`;
}
