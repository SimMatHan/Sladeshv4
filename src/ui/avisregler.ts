import { isDrinkCategory } from "../../convex/constants";
import { genstande, klokken } from "../lib/visning";
import { kort } from "./placering";

/**
 * Redaktionen: fra aftenens logninger til en forside.
 *
 * Alt, der står om en person, er regnet af det, de selv har logget. Det sjove
 * ligger i ordene og aldrig i tallene: en opdigtet oplysning om en rigtig
 * person er ikke en joke, når den bliver delt. Vejret og annoncen er de to
 * undtagelser, og de handler ikke om nogen.
 *
 * Ren funktion uden React, så den kan prøves for sig. Samme aften giver altid
 * samme avis, også på to telefoner.
 */

type Logning = {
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

export type Artikel = { titel: string; tekst: string };

export type Avis = {
  overskrift: string;
  manchet: string;
  /** Den på forsidebilledet. */
  billede: { emoji?: string; navn: string; tekst: string };
  artikler: Artikel[];
  vejret: string;
  annonce: string;
};

/** Under det her er der ikke stof til en forside. */
const MIN_DELTAGERE = 2;
const MIN_GENSTANDE = 4;

/** Foran med så meget er ikke en sejr, det er en stikkeraf. */
const STORT_FORSPRING = 3;

const HISTORIER_MAKS = 4;
const TIME_MS = 60 * 60 * 1000;

/** Så længe skal man have været væk før de andre for at være forsvundet. */
const FORSVUNDET_MS = 2 * TIME_MS;

const VEJRET = [
  "Tåget med udsigt til pizza.",
  "Hovedpine fra vest. Stedvis kebab.",
  "Tørt hele dagen. Især i munden.",
  "Skiftende humør. Klarer op efter frokost.",
];

const ANNONCER = [
  "Fundet: én sko. Henvendelse til den, der kun har den anden.",
  "Bortkommet: sort jakke. Ligner alle andres.",
  "Sofa udlejes til søndagsbrug. Tæppe medfølger.",
  "Stemme tabt under fællessang. Dusør udloves.",
];

export function lavAvis(
  logninger: readonly Logning[],
  dayStart: number,
): Avis | undefined {
  const logs = udenFortrudte(logninger);
  const personer = optael(logs);
  const ialt = personer.reduce((sum, person) => sum + person.antal, 0);
  if (personer.length < MIN_DELTAGERE || ialt < MIN_GENSTANDE) return undefined;

  // Drikkedagens nummer. Kun til at vælge mellem formuleringer.
  const nummer = Math.round(dayStart / (24 * TIME_MS));
  const vaelg = (valg: readonly string[]) => valg[nummer % valg.length];

  return {
    ...forside(personer, vaelg),
    artikler: historier(logs, personer).slice(0, HISTORIER_MAKS),
    vejret: vaelg(VEJRET),
    annonce: vaelg(ANNONCER),
  };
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

type Person = {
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

const sidst = (person: Person) => person.logs[person.logs.length - 1];

function forside(
  personer: readonly Person[],
  vaelg: (valg: readonly string[]) => string,
): Pick<Avis, "overskrift" | "manchet" | "billede"> {
  const [foerst, naest] = personer;
  const lige = personer.filter((person) => person.antal === foerst.antal);
  const antal = genstande(foerst.antal);
  const billede = { emoji: foerst.emoji, navn: foerst.navn };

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
    manchet: `Det blev til ${antal} genstande. ${naest.navn} kom nærmest med ${genstande(naest.antal)}.`,
    billede: { ...billede, tekst: `${foerst.navn} i topform. Arkivfoto.` },
  };
}

/** I den rækkefølge, de er sjove. Det, der ikke skete, bliver ikke skrevet. */
function historier(
  logs: readonly Logning[],
  personer: readonly Person[],
): Artikel[] {
  const ud: Artikel[] = [];
  const slut = logs[logs.length - 1];

  // Forsvundet: holdt op længe før de andre, efter at have været i gang.
  const vaek = personer
    .filter(
      (person) =>
        person.logs.length > 1 &&
        slut.timestamp - sidst(person).timestamp >= FORSVUNDET_MS,
    )
    .sort((a, b) => sidst(a).timestamp - sidst(b).timestamp)[0];
  if (vaek !== undefined) {
    const spor = sidst(vaek);
    ud.push({
      titel: "Forsvundet",
      tekst: `${vaek.navn} blev sidst set kl. ${klokken(spor.timestamp)} med ${spor.variationName} i hånden. Alle spor modtages.`,
    });
  }

  ud.push({
    titel: "Lukkede og slukkede",
    tekst: `${kort(slut.navn)} tog den sidste kl. ${klokken(slut.timestamp)}. Det var ${slut.variationName}.`,
  });

  // Særlingen: noget, kun én fik, og kun én gang.
  const varianter = grupper(logs, (log) => log.variationName);
  const kategorier = grupper(logs, (log) => log.categoryId);
  const saer = [...varianter.values()]
    .filter((gruppe) => gruppe.length === 1)
    .map(([log]) => log)
    .sort(
      (a, b) =>
        (kategorier.get(a.categoryId)?.length ?? 0) -
        (kategorier.get(b.categoryId)?.length ?? 0),
    )[0];
  if (saer !== undefined && varianter.size > 2) {
    ud.push({
      titel: "Gik egne veje",
      tekst: `${kort(saer.navn)} bestilte som den eneste ${saer.variationName}. Ingen fulgte efter.`,
    });
  }

  // Den trofaste: mindst fire, og kun det samme.
  const tro = personer.find(
    (person) =>
      person.logs.length > 3 &&
      person.logs.every((log) => log.variationName === person.logs[0].variationName),
  );
  if (tro !== undefined) {
    ud.push({
      titel: "Trofast",
      tekst: `${tro.navn} fik ${tro.logs[0].variationName} ${tro.logs.length} gange og intet andet.`,
    });
  }

  const start = logs[0];
  ud.push({
    titel: "Åbnede ballet",
    tekst: `${kort(start.navn)} var i gang kl. ${klokken(start.timestamp)} med ${start.variationName}.`,
  });

  const timer = grupper(logs, (log) => Math.floor(log.timestamp / TIME_MS));
  const [time, travl] = [...timer].sort((a, b) => b[1].length - a[1].length)[0];
  if (travl.length > 3) {
    ud.push({
      titel: "Kø ved baren",
      tekst: `Mellem kl. ${klokken(time * TIME_MS)} og ${klokken((time + 1) * TIME_MS)} blev der logget ${travl.length} gange.`,
    });
  }

  return ud;
}

function grupper<T, N>(raekker: readonly T[], noegle: (r: T) => N): Map<N, T[]> {
  const ud = new Map<N, T[]>();
  for (const raekke of raekker) {
    const gruppe = ud.get(noegle(raekke));
    if (gruppe === undefined) ud.set(noegle(raekke), [raekke]);
    else gruppe.push(raekke);
  }
  return ud;
}
