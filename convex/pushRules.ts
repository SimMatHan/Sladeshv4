/**
 * Hvor et tryk på en notifikation fører hen.
 *
 * Målet sendes som en adresse, fordi det skal overleve, at appen er lukket: så
 * åbner telefonen den fra ingenting, og adressen er det eneste, der følger med.
 *
 * Rene funktioner, som serveren og appen deler. Serveren skriver adressen, og
 * src/lib/notifikationsmaal.ts læser den.
 */

export const PUSH_STEDER = [
  "mig",
  "stilling",
  "chat",
  "kort",
  /** Udfordringen selv, også hvis man havde gjort den lille. */
  "sladesh",
  /** Aftenens avis, åbnet. */
  "avis",
  /** Aftenens billeder, åbnet. */
  "story",
] as const;

export type Pushsted = (typeof PUSH_STEDER)[number];

export type Pushmaal = {
  sted: Pushsted;
  /** Kanalen, det handler om. Uden den er det den, man allerede står i. */
  kanal?: string;
  /** Den beacon, kortet skal vise. */
  beacon?: string;
  /** Drikkedagen, avisen handler om. Man trykker måske først dagen efter. */
  dag?: number;
};

export function pushUrl(
  sted: Pushsted,
  kanal?: string,
  { beacon, dag }: Pick<Pushmaal, "beacon" | "dag"> = {},
): string {
  const felter = new URLSearchParams({ til: sted });
  if (kanal !== undefined) felter.set("kanal", kanal);
  if (beacon !== undefined) felter.set("beacon", beacon);
  if (dag !== undefined) felter.set("dag", String(dag));
  return `/?${felter}`;
}

/**
 * Læser målet igen. `undefined`, når der ikke er et, vi kender.
 *
 * Alle kan skrive en adresse, så her kommer kun de kendte steder igennem. Om man
 * er med i Kanalen, afgør appen.
 */
export function laesPushUrl(url: string): Pushmaal | undefined {
  const start = url.indexOf("?");
  if (start === -1) return undefined;
  const felter = new URLSearchParams(url.slice(start));
  const sted = PUSH_STEDER.find((kendt) => kendt === felter.get("til"));
  if (sted === undefined) return undefined;
  return {
    sted,
    kanal: felter.get("kanal") ?? undefined,
    beacon: felter.get("beacon") ?? undefined,
    // Tomt eller vrøvl bliver til 0 eller NaN, og så er der ingen dag.
    dag: Number(felter.get("dag")) || undefined,
  };
}
