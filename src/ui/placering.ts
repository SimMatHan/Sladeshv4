import { genstande } from "../lib/visning";

/**
 * Hvor man ligger, sagt som en sætning.
 *
 * "Nr. 5" alene er et tal, man skal gøre noget ved. Det, folk faktisk vil
 * vide, er afstanden: hvem er den næste, og hvor meget mangler der.
 */

/**
 * "Christoffer Bang-Andersen" → "Christoffer B."
 *
 * Kun i sætningen. Et afkortet "Lige med Christoffer Bang-An…" siger mindre
 * end et navn, der er skrevet kort med vilje.
 */
export function kort(navn: string): string {
  const [fornavn, ...resten] = navn.trim().split(/\s+/);
  const efternavn = resten[resten.length - 1];
  return efternavn === undefined
    ? fornavn
    : `${fornavn} ${efternavn.charAt(0).toLocaleUpperCase("da-DK")}.`;
}

/** Så langt et navn kan være på den smalleste telefon, før det bliver klippet. */
const LANGT_NAVN = 16;

/**
 * Navnene i en liste: korte står, som de er, lange bliver til "Christoffer B."
 *
 * Ville to komme til at hedde det samme, beholder begge deres fulde navn. Et
 * klippet navn er grimt, men to ens er forkert.
 */
export function listenavne(navne: readonly string[]): string[] {
  const korte = navne.map((navn) =>
    navn.trim().length > LANGT_NAVN ? kort(navn) : navn,
  );
  return korte.map((navn, i) =>
    korte.some((andet, j) => j !== i && andet === navn) ? navne[i] : navn,
  );
}

type Raekke = { userId: string; name: string; drinksToday: number };

export type Placering = {
  nummer: number;
  antal: number;
  /** "1 op til Maja", "Du fører", "Lige med Ida". */
  linje: string;
  /** Det næstvigtigste, hvis der er noget. */
  note?: string;
};

export function minPlacering(
  raekker: readonly Raekke[],
  minUserId: string | undefined,
): Placering | undefined {
  const plads = raekker.findIndex((raekke) => raekke.userId === minUserId);
  if (plads === -1) return undefined;

  const antal = raekker[plads].drinksToday;
  const lige = raekker.filter(
    (raekke) => raekke.userId !== minUserId && raekke.drinksToday === antal,
  );
  const ligeMed =
    lige.length === 0
      ? undefined
      : lige.length === 1
        ? `Lige med ${kort(lige[0].name)}`
        : `Lige med ${kort(lige[0].name)} og ${lige.length - 1} til`;

  // Listen er sorteret, så den nærmeste over en er den SIDSTE med flere.
  const over = raekker.filter((raekke) => raekke.drinksToday > antal);
  const naeste = over[over.length - 1];

  const faelles = { nummer: plads + 1, antal };

  if (naeste !== undefined) {
    return {
      ...faelles,
      linje: `${genstande(naeste.drinksToday - antal)} op til ${kort(naeste.name)}`,
      note: ligeMed,
    };
  }
  // Ingen har flere, men nogen har det samme: så fører man ikke alene.
  if (ligeMed !== undefined) return { ...faelles, linje: ligeMed };

  const efter = raekker.find((raekke) => raekke.drinksToday < antal);
  return {
    ...faelles,
    linje: "Du fører",
    note:
      efter === undefined
        ? undefined
        : `${genstande(antal - efter.drinksToday)} foran ${kort(efter.name)}`,
  };
}
