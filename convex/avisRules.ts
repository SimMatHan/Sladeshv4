import { DRINK_DAY_START_HOUR, isDrinkCategory, lokalDele } from "./constants";

/**
 * Avisens forside: om der er stof til en, og hvad der står på den.
 *
 * Her og ikke i src/ui, fordi serveren sender overskriften som notifikation, når
 * avisen udkommer. Den skal være den samme, som man ser, når man åbner den.
 * Resten af avisen skrives på telefonen, se src/ui/avisregler.ts.
 */

export type Logning = {
  logId: string;
  userId: string;
  navn: string;
  emoji?: string;
  categoryId: string;
  variationName: string;
  vaegt: number;
  fortrudt: boolean;
  timestamp: number;
};

export type Forside = {
  overskrift: string;
  manchet: string;
  /** Den på forsidebilledet. */
  billede: { userId: string; emoji?: string; navn: string; tekst: string };
};

/** Under det her er der ikke stof til en forside. */
const MIN_DELTAGERE = 2;
const MIN_GENSTANDE = 4;

/** Foran med så meget er ikke en sejr, det er en stikkeraf. */
const STORT_FORSPRING = 3;

const DOEGN_MS = 24 * 60 * 60 * 1000;

/** Avisen udkommer, når drikkedagen slutter: kl. 10 dansk tid, hele året. */
export function erUdgivelsestid(now: number): boolean {
  return lokalDele(now).hour === DRINK_DAY_START_HOUR;
}

/** Notifikationen, når den er på gaden. */
export function avisVarsling(
  kanal: string,
  { overskrift, manchet }: Forside,
): { titel: string; tekst: string } {
  return { titel: `📰 ${kanal} Tidende`, tekst: `${overskrift}. ${manchet}` };
}

/** Forsiden og det, den er skrevet af. `undefined`, når der ikke er stof nok. */
export function lavForside(logninger: readonly Logning[], dayStart: number) {
  const logs = udenFortrudte(logninger);
  const personer = optael(logs);
  const ialt = personer.reduce((sum, person) => sum + person.antal, 0);
  if (personer.length < MIN_DELTAGERE || ialt < MIN_GENSTANDE) return undefined;

  // Drikkedagens nummer. Kun til at vælge mellem formuleringer.
  const nummer = Math.round(dayStart / DOEGN_MS);
  const vaelg = (valg: readonly string[]) => valg[nummer % valg.length];

  return { forside: skrivForside(personer, vaelg), logs, personer, vaelg };
}

/**
 * En fortrydelse er en modpost og siger ikke, hvilken række den hører til.
 * Det er den seneste af samme slags fra samme person: Fortryd står kun i
 * sekunderne efter.
 */
function udenFortrudte(logninger: readonly Logning[]): Logning[] {
  const tilbage: Logning[] = [];
  // `logId` afgør to på samme tidspunkt. Ellers kunne to telefoner få hver sin.
  const iOrden = [...logninger].sort(
    (a, b) => a.timestamp - b.timestamp || (a.logId < b.logId ? -1 : 1),
  );
  for (const log of iOrden) {
    if (!isDrinkCategory(log.categoryId)) continue;
    if (!log.fortrudt) {
      tilbage.push(log);
      continue;
    }
    const plads = tilbage.findLastIndex(
      (r) => r.userId === log.userId && r.variationName === log.variationName,
    );
    if (plads !== -1) tilbage.splice(plads, 1);
  }
  return tilbage;
}

export type Person = {
  userId: string;
  navn: string;
  emoji?: string;
  antal: number;
  logs: Logning[];
};

/** Flest først. Ved lige mange den, der nåede dertil først, som i stillingen. */
function optael(logs: readonly Logning[]): Person[] {
  const personer = new Map<string, Person>();
  for (const log of logs) {
    const person = personer.get(log.userId) ?? {
      userId: log.userId,
      navn: kort(log.navn),
      emoji: log.emoji,
      antal: 0,
      logs: [],
    };
    person.antal += log.vaegt;
    person.logs.push(log);
    personer.set(log.userId, person);
  }
  return [...personer.values()].sort(
    (a, b) => b.antal - a.antal || sidst(a).timestamp - sidst(b).timestamp,
  );
}

export const sidst = (person: Person) => person.logs[person.logs.length - 1];

function skrivForside(
  personer: readonly Person[],
  vaelg: (valg: readonly string[]) => string,
): Pick<Forside, "overskrift" | "manchet" | "billede"> {
  const [foerst, naest] = personer;
  const lige = personer.filter((person) => person.antal === foerst.antal);
  const antal = tal(foerst.antal);
  const billede = { userId: foerst.userId, emoji: foerst.emoji, navn: foerst.navn };

  if (lige.length > 1) {
    const andre =
      lige.length === 2 ? naest.navn : `${lige.length - 1} andre`;
    return {
      overskrift: "Dødt løb i toppen",
      manchet: `${foerst.navn} og ${andre} endte ${lige.length === 2 ? "begge" : "alle"} på ${antal}. Sagen er sendt til omkamp.`,
      billede: { ...billede, tekst: `${foerst.navn} nåede dertil først. Arkivfoto.` },
    };
  }

  const stort = foerst.antal - naest.antal >= STORT_FORSPRING;
  return {
    overskrift: stort
      ? vaelg([
          `${foerst.navn} gik amok`,
          `${foerst.navn} stak af fra alle`,
          `Ingen kunne følge med ${foerst.navn}`,
        ])
      : vaelg([
          `${foerst.navn} vandt på målstregen`,
          `${foerst.navn} snuppede sejren`,
        ]),
    manchet: `Det blev til ${antal} genstande. ${naest.navn} kom nærmest med ${tal(naest.antal)}.`,
    billede: { ...billede, tekst: `${foerst.navn} i topform. Arkivfoto.` },
  };
}

/** "4,5". Skrevet i hånden, så serveren og telefonen giver det samme. */
function tal(antal: number): string {
  return String(Math.round(antal * 10) / 10).replace(".", ",");
}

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
