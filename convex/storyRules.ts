/**
 * Reglerne for aftenens billeder: ét fra hver, synligt til avisen udkommer.
 *
 * Rene funktioner uden import fra `_generated`, som i messageRules.ts.
 */

/** Den længste side i pixels. Nok til en hel telefonskærm. */
export const STORY_SIDE = 1280;

/** Rigeligt til et billede på 1280. Mere er ikke lavet af appen. */
export const STORY_MAKS_BYTES = 1_500_000;

/** Én linje. Den bliver til billedteksten i avisen. */
export const STORY_TEKST_MAKS = 80;

/** Et forsidefoto og to mindre. Resten slettes, når avisen udkommer. */
export const AVISBILLEDER_MAKS = 3;

/** Teksten, som den gemmes. `undefined`, når der ikke er nogen. */
export function rensStorytekst(raa: string | undefined): string | undefined {
  const tekst = (raa ?? "").replace(/\s+/g, " ").trim().slice(0, STORY_TEKST_MAKS);
  return tekst === "" ? undefined : tekst;
}

/**
 * Dem, avisen bruger, og det første er forsiden.
 *
 * Flest reaktioner først. Står det lige, er det den, der var tidligst ude, så
 * det ikke er tilfældigt. Der er kun ét fra hver, så ingen kan fylde avisen.
 */
export function vaelgTilAvisen<
  S extends { reaktioner?: readonly unknown[]; createdAt: number },
>(stories: readonly S[]): S[] {
  const antal = (story: S) => story.reaktioner?.length ?? 0;
  return [...stories]
    .sort((a, b) => antal(b) - antal(a) || a.createdAt - b.createdAt)
    .slice(0, AVISBILLEDER_MAKS);
}

/** Notifikationen om aftenens første billede. */
export function storyVarsling(
  navn: string,
  kanal: string,
  tekst: string | undefined,
): { titel: string; tekst: string } {
  return {
    titel: `📸 ${navn} har taget aftenens første billede`,
    tekst: tekst === undefined ? `Se det i ${kanal}.` : `»${tekst}«`,
  };
}
