import {
  kort,
  lavForside,
  sidst,
  type Forside,
  type Logning,
  type Person,
} from "../../convex/avisRules";
import { klokken } from "../lib/visning";

/**
 * Redaktionen: fra aftenens logninger til en forside.
 *
 * Alt, der står om en person, er regnet af det, de selv har logget. Det sjove
 * ligger i ordene og aldrig i tallene: en opdigtet oplysning om en rigtig
 * person er ikke en joke, når den bliver delt. Vejret og annoncen er de to
 * undtagelser, og de handler ikke om nogen.
 *
 * Overskriften laves i convex/avisRules.ts, for serveren sender den som
 * notifikation. Rene funktioner uden React, så de kan prøves for sig. Samme
 * aften giver altid samme avis, også på to telefoner.
 */

export type Artikel = { titel: string; tekst: string };

export type Avis = Forside & {
  artikler: Artikel[];
  vejret: string;
  annonce: string;
};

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
  const stof = lavForside(logninger, dayStart);
  if (stof === undefined) return undefined;
  const { forside, logs, personer, vaelg } = stof;

  return {
    ...forside,
    artikler: historier(logs, personer).slice(0, HISTORIER_MAKS),
    vejret: vaelg(VEJRET),
    annonce: vaelg(ANNONCER),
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
