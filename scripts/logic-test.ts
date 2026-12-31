/**
 * Lokal logiktest af de rene funktioner — stræk, point og drikkedags-grænsen.
 *
 * Kører UDEN et Convex-deployment, så forretningsreglerne kan verificeres
 * isoleret og hurtigt. Databasedelen dækkes af scripts/smoke-test.ts, som
 * kræver et dev-deployment.
 *
 * Kør: npm run test:logic
 */

import { existsSync, readFileSync } from "node:fs";
import { tastaturskifte } from "../src/ui/tastaturskifte";
import { bundskaev } from "../src/ui/bundskaevregler";
import {
  MINDSTE_VISNING_MS,
  OPSTARTSTRIN,
  SIDSTE_TRIN,
  opstartstekst,
  opstartstrin,
  tilNaesteTrin,
  tilUdgang,
} from "../src/ui/opstartsregler";
import { bedsteDrikkedag, kanalensLogninger } from "../convex/drinkRules.ts";
import {
  AABNINGER_FOER_OPFORDRING,
  bestemPlatform,
  boerOpfordre,
  hjemmeskaermgrunde,
  hjemmeskaermtrin,
} from "../src/ui/hjemmeskaermregler";
import { samlDonorer, type Donation } from "../src/ui/donorliste";
import {
  erFriskNok,
  gemPosition,
  kendtPosition,
  nulstilPosition,
} from "../src/ui/positionsregler";
import {
  kandidater,
  rullepause,
  rulleraekke,
  vaelgTilfaeldig,
  type Kandidat,
} from "../src/ui/tilfaeldigValg";
import {
  farveindeks,
  feltVedVinkel,
  forkort,
  slutvinkel,
  vaelgPlads,
} from "../src/ui/straffehjulValg";
import {
  FELT_TEKST_MAX,
  MAX_AKTIVE_FELTER,
  STANDARDFELTER,
  harPladsTilAktivt,
  rensEmoji,
  rensTekst,
} from "../convex/straffehjulRules";
import {
  AVATAR_COLORS,
  AVATAR_COLOR_NAMES,
  danskVariantnavn,
  DRINK_CATEGORIES,
  drikkedageBagud,
  forrigeDrikkedag,
  getDrinkDayStart,
  isAvatarColor,
} from "../convex/constants";
import { computeStreak, levendeStime, pointsForDrink } from "../convex/streaks";
import schema from "../convex/schema.ts";
import type { ScoreboardRow } from "../convex/scoreboard.ts";
import {
  medGenstand,
  udenGenstand,
  vaegtForGenstand,
} from "../src/lib/optimistisk.ts";
import {
  PHASE_ORDER,
  beregnCooldown,
  erAfsluttetStatus,
  erAktivStatus,
  erCooldownAktiv,
  erFremadrettet,
  erUdloebet,
  getBlockEnd,
  getBlockStart,
  SLADESH_TIME_LIMIT_MS,
  sladeshKanalVarsling,
  sladeshKanaltag,
  sladeshUdfaldVarsling,
  sladeshVarsling,
  sladeshForStilling,
  erLiveNu,
  maaSeBeviser,
  type UdfordringLite,
} from "../convex/sladeshRules.ts";
import { alder } from "../src/lib/visning.ts";
import { avisVarsling, erUdgivelsestid, lavForside } from "../convex/avisRules.ts";
import { lavAvis } from "../src/ui/avisregler.ts";
import {
  rensStorytekst,
  STORY_MAKS_BYTES,
  STORY_TEKST_MAKS,
  storyVarsling,
  vaelgTilAvisen,
} from "../convex/storyRules.ts";
import { fototekst, skalerNed, storyraekke } from "../src/ui/storyvisning.ts";
import { erGyldigtBillede, PROFILBILLEDE_MAKS_BYTES } from "../convex/profilbilledeRules.ts";
import { helt, klem, side } from "../src/ui/udsnit.ts";
import { laesPushUrl, PUSH_STEDER, pushUrl } from "../convex/pushRules.ts";
import { skalSpoerge } from "../src/ui/sladeshgenstand.ts";
import { delLinks, erKunEmoji } from "../src/ui/beskedregler.ts";
import {
  BESKED_MAX_LAENGDE,
  REAKTIONER,
  beskedFejl,
  erReaktion,
  graenseForGamleBeskeder,
  harUlaeste,
  medReaktion,
  samledeReaktioner,
  trimBesked,
} from "../convex/messageRules.ts";
import {
  BEACON_SIDSTE_TEKST,
  BEACON_STANDARD_TITEL,
  BEACON_TEKSTER,
  beaconRunde,
  beaconRundetekst,
  erIBeacon,
  afstandIMeter,
  BEACON_STANDARD_BESKED,
  beaconTitel,
  beaconVarsling,
  beslutVarsling,
  erBeaconUdloebet,
  erPositionForaeldet,
  laesPosition,
} from "../convex/beaconRules.ts";
import { kantpunkt, klemRadius, meter } from "../src/ui/beaconomraade.ts";
import {
  alkoholGram,
  beregnPromille,
  beruselsesniveau,
  kanBeregnePromille,
  promilleNu,
  timerTilAedru,
  type PromilleLog,
} from "../convex/promilleRules.ts";
import {
  beregnRunStart,
  byggAggregat,
  erUdeIDag,
  nettoForVariant,
  variantNoegle,
} from "../convex/drinkRules.ts";
import {
  ACHIEVEMENTS,
  beregnFremdrift,
  beregnOplaasninger,
  optjentAntal,
  erOpnaaet,
  erComeback,
  erDagbaseret,
  erRunbaseret,
  findAchievement,
  maalFor,
  naesteMilepael,
  taerskelFor,
  type Maalinger,
  taelFalderebet,
  taelHaevn,
} from "../convex/achievementRules.ts";
import cronsModul from "../convex/crons.ts";
import {
  MILEPAELE,
  beslutMilepael,
  milepaelsVarsling,
  naaetMilepael,
  AKTIVITET_MAX_PER_AFTEN,
  AKTIVITET_STILHED_MS,
  aktivitetsVarsling,
  beslutAktivitetsvarsling,
  erAktivitetstid,
  erPaamindelsestid,
  paamindelsesNoegle,
  paamindelsesVarsling,
} from "../convex/paamindelseRules.ts";
import { kendteFelter, valider, type AnyValidator } from "./lib/validate.ts";

let passed = 0;
let failed = 0;

function check(label: string, actual: unknown, expected: unknown): void {
  if (JSON.stringify(actual) === JSON.stringify(expected)) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(
      `  ✗ ${label}\n      forventede: ${JSON.stringify(expected)}\n      fik:        ${JSON.stringify(actual)}`,
    );
  }
}

/** Kobenhavnsk vægtid → epoch ms. August er CEST (UTC+2). */
function cest(iso: string): number {
  return Date.parse(`${iso}+02:00`);
}
/** Januar er CET (UTC+1). */
function cet(iso: string): number {
  return Date.parse(`${iso}+01:00`);
}

const DAY = 24 * 60 * 60 * 1000;

console.log("\n[Logic] drikkedagens grænse (10:00, Europe/Copenhagen)");
{
  // Kl. 11:00 hører til samme dags 10:00-grænse.
  check(
    "11:00 → samme dag kl. 10:00",
    getDrinkDayStart(cest("2026-08-13T11:00:00")),
    cest("2026-08-13T10:00:00"),
  );
  // Kl. 09:00 er FØR grænsen → gårsdagens drikkedag.
  check(
    "09:00 → gårsdagens kl. 10:00",
    getDrinkDayStart(cest("2026-08-13T09:00:00")),
    cest("2026-08-12T10:00:00"),
  );
  // Natten til torsdag kl. 02:00 hører stadig til onsdagens drikkedag.
  check(
    "02:00 → gårsdagens kl. 10:00",
    getDrinkDayStart(cest("2026-08-13T02:00:00")),
    cest("2026-08-12T10:00:00"),
  );
  // Præcis kl. 10:00 hører til den nye drikkedag.
  check(
    "10:00 præcis → samme dag",
    getDrinkDayStart(cest("2026-08-13T10:00:00")),
    cest("2026-08-13T10:00:00"),
  );
  // Vintertid (CET, UTC+1) skal også ramme 10:00 lokal tid.
  check(
    "vintertid 09:00 → gårsdagens kl. 10:00",
    getDrinkDayStart(cet("2026-01-15T09:00:00")),
    cet("2026-01-14T10:00:00"),
  );

  // --- Sommertidsskiftene -------------------------------------------------
  // Her lå en fejl indtil historikken blev bygget: grænsen blev regnet som
  // "nu minus forløben vægurstid siden midnat", og de to er ikke det samme
  // på et døgn med 23 eller 25 timer. Kl. 09:00 den 25. oktober svarede
  // funktionen, at drikkedagen begyndte kl. 11:00 dagen før.
  check(
    "efterårets 25-timers døgn, kl. 09:00 → gårsdagens kl. 10:00",
    getDrinkDayStart(cet("2026-10-25T09:00:00")),
    cest("2026-10-24T10:00:00"),
  );
  check(
    "efterårets 25-timers døgn, kl. 12:00 → samme dags kl. 10:00",
    getDrinkDayStart(cet("2026-10-25T12:00:00")),
    cet("2026-10-25T10:00:00"),
  );
  check(
    "forårets 23-timers døgn, kl. 09:00 → gårsdagens kl. 10:00",
    getDrinkDayStart(cest("2026-03-29T09:00:00")),
    cet("2026-03-28T10:00:00"),
  );
  check(
    "forårets 23-timers døgn, kl. 12:00 → samme dags kl. 10:00",
    getDrinkDayStart(cest("2026-03-29T12:00:00")),
    cest("2026-03-29T10:00:00"),
  );

  // Sladesh-blokkene deler den samme regning og var derfor ramt af det samme.
  check(
    "12-timers blokken rammer også rigtigt på skiftedøgnet",
    getBlockStart(cet("2026-10-25T09:00:00")),
    cest("2026-10-25T00:00:00"),
  );
}

console.log("\n[Logic] stræk");
{
  const base = {
    currentDayStreak: undefined,
    longestStreak: undefined,
    categoryId: "beer",
  };

  // Første genstand nogensinde.
  check(
    "første genstand → stræk 1",
    computeStreak({ ...base, now: cest("2026-08-13T12:00:00"), lastDrinkAt: undefined })
      .currentDayStreak,
    1,
  );

  // Samme drikkedag → uændret.
  check(
    "samme drikkedag → uændret",
    computeStreak({
      ...base,
      now: cest("2026-08-13T20:00:00"),
      lastDrinkAt: cest("2026-08-13T12:00:00"),
      currentDayStreak: 4,
    }).currentDayStreak,
    4,
  );

  // Næste drikkedag → +1.
  check(
    "næste drikkedag → +1",
    computeStreak({
      ...base,
      now: cest("2026-08-14T12:00:00"),
      lastDrinkAt: cest("2026-08-13T12:00:00"),
      currentDayStreak: 4,
    }).currentDayStreak,
    5,
  );

  // Sent om aftenen → tidligt næste morgen er STADIG samme drikkedag.
  check(
    "23:00 → 02:00 er samme drikkedag",
    computeStreak({
      ...base,
      now: cest("2026-08-14T02:00:00"),
      lastDrinkAt: cest("2026-08-13T23:00:00"),
      currentDayStreak: 4,
    }).currentDayStreak,
    4,
  );

  // Hul på to dage → nulstil til 1 (ikke 0).
  check(
    "hul på 2 dage → nulstil til 1",
    computeStreak({
      ...base,
      now: cest("2026-08-16T12:00:00"),
      lastDrinkAt: cest("2026-08-13T12:00:00"),
      currentDayStreak: 9,
    }).currentDayStreak,
    1,
  );

  // Ikke-drikkevare rører ikke stræk.
  const cigaret = computeStreak({
    now: cest("2026-08-14T12:00:00"),
    lastDrinkAt: cest("2026-08-13T12:00:00"),
    currentDayStreak: 4,
    longestStreak: 7,
    categoryId: "other",
  });
  check("cigaret → stræk uændret", cigaret.currentDayStreak, 4);
  check("cigaret → changed=false", cigaret.changed, false);
  check("cigaret → longestStreak uændret", cigaret.longestStreak, 7);

  // longestStreak følger med op, men falder aldrig.
  check(
    "longestStreak vokser",
    computeStreak({
      ...base,
      now: cest("2026-08-14T12:00:00"),
      lastDrinkAt: cest("2026-08-13T12:00:00"),
      currentDayStreak: 7,
      longestStreak: 7,
    }).longestStreak,
    8,
  );
  check(
    "longestStreak bevares efter nulstilling",
    computeStreak({
      ...base,
      now: cest("2026-08-20T12:00:00"),
      lastDrinkAt: cest("2026-08-13T12:00:00"),
      currentDayStreak: 9,
      longestStreak: 12,
    }).longestStreak,
    12,
  );

  // lastDrinkDayStart skrives med.
  check(
    "drinkDayStart sat",
    computeStreak({ ...base, now: cest("2026-08-13T23:00:00"), lastDrinkAt: undefined })
      .drinkDayStart,
    cest("2026-08-13T10:00:00"),
  );

  // En lang ubrudt række.
  let streak = 0;
  let last: number | undefined = undefined;
  let longest = 0;
  for (let day = 0; day < 5; day++) {
    const now = cest("2026-08-13T12:00:00") + day * DAY;
    const result = computeStreak({
      now,
      lastDrinkAt: last,
      currentDayStreak: streak,
      longestStreak: longest,
      categoryId: "beer",
    });
    streak = result.currentDayStreak;
    longest = result.longestStreak;
    last = now;
  }
  check("5 dage i træk → stræk 5", streak, 5);
}

console.log("\n[Logic] point");
{
  // Størrelserne er væk: nye logninger sender ingen multiplikator, og
  // `pointsForDrink` får derfor `undefined`. Se kommentaren, hvor
  // `DRINK_SIZES` stod, i convex/constants.ts.
  check("en genstand → 1 point", pointsForDrink("beer", undefined), 1);
  check("cigaret → 0 point", pointsForDrink("other", undefined), 0);

  // GAMLE rækker bærer stadig deres egen vægt, og den skal blive ved med at
  // tælle. Det er hele grunden til, at der ikke er nogen migrering.
  check("gammel mellem-øl tæller stadig 1,5", pointsForDrink("beer", 1.5), 1.5);
  check("gammel stor øl tæller stadig 2", pointsForDrink("beer", 2), 2);
  check("gammel cigaret tæller stadig 0", pointsForDrink("other", 2), 0);

  // Modposten fra en fortrydelse. `removeDrink` skriver den negative vægt.
  check("fortrydelse trækker fra", pointsForDrink("beer", -1), -1);
}

console.log("\n[Logic] skævheden i bunden");
{
  const maal = { offsetTop: 0, zoom: 1, skaermhoejde: undefined };
  const s = (innerHeight: number, visualHeight: number, offsetTop = 0) =>
    bundskaev({ ...maal, innerHeight, visualHeight, offsetTop }, false);

  // Det normale: de to er ens, og intet flytter sig.
  check("ens højder", s(800, 800), 0);

  // FEJLEN. iOS har efterladt layout-viewporten 60px kortere end den flade,
  // der faktisk er synlig — og saa staar alt fast 60px for hoejt.
  check("layoutet er 60px for kort", s(740, 800), 60);
  check("layoutet er 34px for kort", s(766, 800), 34);

  // TASTATURET oppe: den synlige flade er MINDRE end layoutet. Der maa ikke
  // korrigeres — `--tastatur` ejer det loeft, og to mekanismer paa samme
  // element ville laegge sig oven i hinanden.
  check("tastaturet oppe", s(800, 450), 0);
  check("tastaturet paa vej ned", s(800, 790), 0);

  // Stoej. `visualViewport.height` giver broekdele af en pixel.
  check("to pixels er stoej", s(800, 802), 0);
  check("tre pixels er stoej", s(800, 803), 0);
  check("fire pixels taeller", s(800, 804), 4);

  // Loftet. En korrektion stoerre end dette ville skubbe navigationen helt
  // ud af skaermen — vaerre end den fejl, den skulle rette.
  check("urimelig maaling loftes", s(400, 900), 160);

  // Er den visuelle viewport forskudt — knebet ind, eller flyttet af iOS —
  // beskriver de to hoejder ikke det samme, og maalingen er ubrugelig.
  check("forskudt viewport giver 0", s(740, 800, 120), 0);
  check("selv en lille forskydning", s(740, 800, 1), 0);

  // Tal, der ikke er tal, maa ikke blive til en `NaN`-korrektion i CSS.
  check("NaN giver 0", s(Number.NaN, 800), 0);
  check("uendelig giver 0", s(800, Number.POSITIVE_INFINITY), 0);

  // Afrundet: CSS faar hele pixels.
  check("broekdele rundes", s(800, 860.4), 60);

  // Hele appen paa en iPhone 15 Pro: skaermen er 852, statuslinjen 59.
  const h = (innerHeight: number, visualHeight: number, over = {}, synligErRigtig = false) =>
    bundskaev({ ...maal, innerHeight, visualHeight, skaermhoejde: 852, ...over }, synligErRigtig);
  check("fylder skaermen", h(852, 852), 0);
  check("BEGGE er 59 for korte: kun skaermen ved det", h(793, 793), 59);
  check("uden for hjemmeskaermen roeres den ikke", h(793, 793, { skaermhoejde: undefined }), 0);
  check("ogsaa mens man skriver", h(793, 793 - 336), 59);
  check("ogsaa naar iOS har flyttet siden op", h(793, 793 - 336, { offsetTop: 40 }), 59);
  check("var den synlige flade rigtig, er tastaturets hoejde det ogsaa", h(793, 852 - 336, {}, true), 0);
  check("det er ikke statuslinjen, der mangler, men et tastatur", h(516, 516), 0);
  check("knebet ind", h(793, 400, { zoom: 2 }), 0);
}

console.log("\n[Logic] genstande tæller i alle Kanaler");
{
  const l = (id: string, kanal?: string) => ({ _id: id, channelId: kanal });

  // Simon loggede én i Ballade og én i Brøndby IF. Begge tæller i Ballade.
  const iBallade = [l("a", "ballade")];
  const simons = [l("a", "ballade"), l("b", "broendby")];
  check(
    "medlemmets logning fra en anden Kanal kommer med",
    kanalensLogninger(iBallade, simons).map((x) => x._id),
    ["a", "b"],
  );

  // Den samme række fundet ad begge veje tælles én gang — ellers ville
  // hver øl logget i Kanalen selv tælle dobbelt.
  check(
    "ingen dubletter",
    kanalensLogninger(iBallade, simons).length,
    2,
  );

  // Et tidligere medlem er ikke med i medlemslisten længere, men det hun
  // loggede I Kanalen, bliver stående i historikken.
  check(
    "tidligere medlems logninger i Kanalen bliver",
    kanalensLogninger([l("c", "ballade")], []).map((x) => x._id),
    ["c"],
  );

  // En logning uden Kanal — fra før profilen var hentet — tæller også.
  check(
    "logning uden Kanal kommer med",
    kanalensLogninger([], [l("d")]).map((x) => x._id),
    ["d"],
  );
  check("intet er intet", kanalensLogninger([], []), []);
}

console.log("\n[Logic] opstartsskærmen");
{
  // Det første trin er det, næsten alle ser. Det må ikke være surt.
  check("ved start", opstartstrin(0), 0);
  check("efter et sekund", opstartstrin(1000), 0);
  check("første trin er glad", OPSTARTSTRIN[0].humoer, "glad");

  // Grænserne er inklusive: præcis 6500 ms er trinnet, der starter dér.
  check("lige før kom-nu", opstartstrin(6499), 1);
  check("præcis kom-nu", opstartstrin(6500), 2);
  check(
    "for helvede efter 13 s",
    OPSTARTSTRIN[opstartstrin(13000)].tekst,
    "Kom nu, jeg vil gerne drikke for helvede!",
  );

  // Skærmen står i mindst tre sekunder og går, så snart appen er klar
  // derefter. Det andet trin må ikke nå at blinke forbi inden da — så ville
  // man se "Skummet …" i et splitsekund lige før "Skål!".
  check(
    "andet trin efter mindstetiden",
    OPSTARTSTRIN[1].fraMs > MINDSTE_VISNING_MS,
    true,
  );
  check("klar med det samme venter tre sekunder", tilUdgang(0), 3000);
  check("klar efter et sekund venter to til", tilUdgang(1000), 2000);
  check("klar efter fem sekunder går straks", tilUdgang(5000), 0);
  check("negativ visningstid venter det hele", tilUdgang(-200), 3000);
  check("NaN venter det hele", tilUdgang(Number.NaN), 3000);

  // Det sidste trin er knappen. Det skal nås — og blive.
  check("efter et halvt minut", opstartstrin(30000), SIDSTE_TRIN);
  check("efter ti minutter", opstartstrin(600000), SIDSTE_TRIN);

  // Et ur fra et andet `performance.now()` kan give et negativt tal. Det
  // rolige gæt er det rigtige, ikke "genstart".
  check("negativ ventetid", opstartstrin(-500), 0);
  check("NaN", opstartstrin(Number.NaN), 0);

  // Tidslinjen skal gå fremad, ellers springer `opstartstrin` trin over.
  check(
    "trinnene står i rækkefølge",
    OPSTARTSTRIN.every((t, i) => i === 0 || t.fraMs > OPSTARTSTRIN[i - 1].fraMs),
    true,
  );
  check("første trin starter ved 0", OPSTARTSTRIN[0].fraMs, 0);

  // Uret sættes til NÆSTE skift — ikke en interval.
  check("til næste fra start", tilNaesteTrin(0), 4000);
  check("til næste midt i et trin", tilNaesteTrin(7000), 2500);
  check("intet efter det sidste", tilNaesteTrin(45000), undefined);
  check("negativ ventetid regnes fra 0", tilNaesteTrin(-1000), 4000);

  // Uden dækning siger det sidste trin, hvad der faktisk er galt.
  check(
    "sidste trin online",
    opstartstekst(SIDSTE_TRIN, false),
    "Den er helt gal. Genstart appen.",
  );
  check(
    "sidste trin offline",
    opstartstekst(SIDSTE_TRIN, true),
    "Ingen dækning. Find noget net, og genstart appen.",
  );
  check(
    "sjove trin er ens offline",
    opstartstekst(3, true),
    opstartstekst(3, false),
  );
  check(
    "trin uden for listen klemmes",
    opstartstekst(99, false),
    opstartstekst(SIDSTE_TRIN, false),
  );
}

console.log("\n[Logic] positionens holdbarhed");
{
  const MINUT = 60 * 1000;
  const nu = cest("2026-08-14T22:00:00");

  // Den her regel afgoer, om nogen staar paa den bar, de forlod for en time
  // siden. Kortet ser rigtigt ud uanset hvad — prikken staar bare forkert.
  check("lige hentet", erFriskNok(nu, nu), true);
  check("fem minutter gammelt", erFriskNok(nu - 5 * MINUT, nu), true);
  check("ni minutter gammelt", erFriskNok(nu - 9 * MINUT, nu), true);
  check("ti minutter er for gammelt", erFriskNok(nu - 10 * MINUT, nu), false);
  check("en time gammelt", erFriskNok(nu - 60 * MINUT, nu), false);

  // Et fix, kortet har hentet, skal kunne bruges af en logning med det samme
  // — samme tilladelse, samme telefon, samme sted.
  nulstilPosition();
  check("intet kendt fra start", kendtPosition(), undefined);

  gemPosition({ lat: 55.6761, lng: 12.5683 });
  check("kortets fix kan bruges af logningen", kendtPosition(), {
    lat: 55.6761,
    lng: 12.5683,
  });

  // Et nyere fix vinder over et aeldre.
  gemPosition({ lat: 56, lng: 10 });
  check("nyeste fix vinder", kendtPosition(), { lat: 56, lng: 10 });

  nulstilPosition();
  check("nulstilling glemmer det", kendtPosition(), undefined);
}

console.log("\n[Logic] donorlisten");
{
  const d = (over: Partial<Donation> & Pick<Donation, "userId" | "amount" | "date">): Donation => ({
    name: "Anders",
    ...over,
  });

  check("tom liste", samlDonorer([]), []);

  // Samme person tre gange skal stå ÉT sted med summen. Listen er en tak,
  // ikke et regnskab.
  const lagt = samlDonorer([
    d({ userId: "a", amount: 50, date: 1 }),
    d({ userId: "a", amount: 30, date: 2 }),
    d({ userId: "a", amount: 20, date: 3 }),
  ]);
  check("tre donationer bliver til én række", lagt.length, 1);
  check("summen er lagt sammen", lagt[0]?.total, 100);
  check("antallet tælles", lagt[0]?.antal, 3);

  // Størst først.
  const sorteret = samlDonorer([
    d({ userId: "a", amount: 50, date: 1, name: "Anders" }),
    d({ userId: "b", amount: 200, date: 2, name: "Mathias" }),
    d({ userId: "c", amount: 100, date: 3, name: "Sofie" }),
  ]);
  check("størst beløb først", sorteret.map((donor) => donor.name), [
    "Mathias",
    "Sofie",
    "Anders",
  ]);

  // Lige summer: den der donerede FØRST vinder. Uden en fast tie-breaker
  // ville to med samme beløb bytte plads ved hver hentning.
  const lige = samlDonorer([
    d({ userId: "sen", amount: 100, date: 900, name: "Sen" }),
    d({ userId: "tidlig", amount: 100, date: 100, name: "Tidlig" }),
  ]);
  check("lige summer: tidligst vinder", lige.map((donor) => donor.name), [
    "Tidlig",
    "Sen",
  ]);

  // Kun den SENESTE hilsen. Alle tre ville gøre rækken til en tråd.
  const hilsener = samlDonorer([
    d({ userId: "a", amount: 10, date: 1, message: "gammel" }),
    d({ userId: "a", amount: 10, date: 5, message: "nyeste" }),
    d({ userId: "a", amount: 10, date: 3, message: "midt" }),
  ]);
  check("seneste hilsen vinder", hilsener[0]?.hilsen, "nyeste");

  // Navn og avatar følger med den seneste — skifter nogen navn, er det
  // nyeste det rigtige.
  const navneskift = samlDonorer([
    d({ userId: "a", amount: 10, date: 1, name: "Gammelt navn" }),
    d({ userId: "a", amount: 10, date: 9, name: "Nyt navn" }),
  ]);
  check("nyeste navn vinder", navneskift[0]?.name, "Nyt navn");

  // En hilsen på kun mellemrum er ingen hilsen — en tom boble under et navn
  // ser ud som en fejl.
  check(
    "kun mellemrum er ingen hilsen",
    samlDonorer([d({ userId: "a", amount: 10, date: 1, message: "   " })])[0]?.hilsen,
    undefined,
  );
  check(
    "hilsenen trimmes",
    samlDonorer([d({ userId: "a", amount: 10, date: 1, message: "  tak  " })])[0]?.hilsen,
    "tak",
  );
}

console.log("\n[Logic] skæbnens hjul");
{
  const katalog: Kandidat[] = [
    { categoryId: "beer", name: "Tuborg" },
    { categoryId: "wine", name: "Rødvin" },
    { categoryId: "shot", name: "Fernet" },
    { categoryId: "other", name: "Cigaret" },
  ];
  const erDrikkevare = (id: string) => id !== "other";

  // Kun rigtige drikkevarer. En "næste drink", der er en cigaret, er ikke
  // det, nogen bad om — og `other` tæller heller ikke på stillingen.
  check("cigaretten er ikke med", kandidater(katalog, erDrikkevare).length, 3);
  check(
    "og det er de tre rigtige",
    kandidater(katalog, erDrikkevare).map((k) => k.name),
    ["Tuborg", "Rødvin", "Fernet"],
  );
  check("tomt katalog", kandidater([], erDrikkevare), []);

  const liste = kandidater(katalog, erDrikkevare);

  // Fast tilfældighed, så udvælgelsen kan siges præcist.
  check("0 vælger den første", vaelgTilfaeldig(liste, () => 0)?.name, "Tuborg");
  check("0,5 vælger den midterste", vaelgTilfaeldig(liste, () => 0.5)?.name, "Rødvin");
  check("0,99 vælger den sidste", vaelgTilfaeldig(liste, () => 0.99)?.name, "Fernet");
  // `Math.random()` giver [0,1), men en indsprøjtet funktion kan levere 1 —
  // og et hul dér ville være et nedbrud ved en værdi, man ser sjældent.
  check("1 rammer ikke ved siden af", vaelgTilfaeldig(liste, () => 1)?.name, "Fernet");
  check("ingen kandidater", vaelgTilfaeldig([], () => 0), undefined);

  // DET VIGTIGSTE: rækken skal ALTID ende på den vinder, der blev trukket
  // først. Landede hjulet, hvor det nu landede, ville et hak i
  // billedhastigheden ændre, hvad man skulle drikke.
  const vinder = liste[2]!;
  for (const antal of [1, 2, 5, 22]) {
    const raekke = rulleraekke(liste, vinder, antal);
    check(`rulle på ${antal} ender på vinderen`, raekke[raekke.length - 1], vinder);
    check(`rulle på ${antal} har rigtig længde`, raekke.length, Math.max(1, antal));
  }

  // Én kandidat: gentagelser er uundgåelige, og så skal den ikke gå i stå.
  const enkelt = [liste[0]!];
  check("ét valg giver stadig en rulle", rulleraekke(enkelt, liste[0]!, 4).length, 4);

  // Opbremsningen. Et fast interval ser ud som en liste, der blinker.
  check("første trin er hurtigst", rullepause(0, 22) < rullepause(21, 22), true);
  check("den bremser hele vejen", rullepause(5, 22) < rullepause(15, 22), true);
  check("ét trin har ingen pause", rullepause(0, 1), 0);
}

console.log("\n[Logic] straffehjulet");
{
  // Trækningen. Samme kanter som skæbnens hjul: 0, midten, og et 1, som
  // Math.random aldrig giver, men en indsprøjtet funktion kan.
  check("0 vælger det første felt", vaelgPlads(10, () => 0), 0);
  check("0,99 vælger det sidste", vaelgPlads(10, () => 0.99), 9);
  check("1 rammer ikke ved siden af", vaelgPlads(10, () => 1), 9);
  check("intet hjul, intet felt", vaelgPlads(0, () => 0.5), -1);

  // DET VIGTIGSTE: hjulet lander dér, hvor trækningen sagde. For hvert
  // antal felter, hvert felt, flere startvinkler og begge yderkanter af
  // skubbet inden for feltet.
  let rammer = 0;
  let alle = 0;
  for (const antal of [2, 3, 7, 10, 24]) {
    for (let vinder = 0; vinder < antal; vinder++) {
      for (const start of [0, 37, 359.5, 1800, -90]) {
        for (const skub of [0, 0.5, 0.999]) {
          const v = slutvinkel(start, vinder, antal, 5, () => skub);
          alle++;
          if (feltVedVinkel(v, antal) === vinder) rammer++;
        }
      }
    }
  }
  check("hjulet lander altid på det trukne felt", rammer, alle);

  // Altid fremad og mindst fem omgange — hjulet må aldrig snurre baglæns.
  const fra = 1234;
  const til = slutvinkel(fra, 3, 10, 5, () => 0.5);
  check("drejer fremad", til > fra, true);
  check("mindst fem omgange", til - fra >= 5 * 360, true);
  check("under seks omgange", til - fra < 6 * 360, true);

  // Uden animation: nul omgange, men stadig det rigtige felt.
  const roligt = slutvinkel(0, 4, 8, 0, () => 0.5);
  check("roligt drej er under én omgang", roligt < 360, true);
  check("roligt drej rammer også", feltVedVinkel(roligt, 8), 4);

  // Farverne: aldrig to ens side om side, heller ikke hvor hjulet lukker sig.
  for (const antal of [2, 3, 5, 6, 10, 11, 16, 21, 24]) {
    let naboer = 0;
    for (let i = 0; i < antal; i++) {
      const naeste = (i + 1) % antal;
      if (antal > 2 && farveindeks(i, antal, 5) === farveindeks(naeste, antal, 5)) naboer++;
    }
    check(`${antal} felter: ingen ens naboer`, naboer, 0);
  }

  check("kort tekst røres ikke", forkort("Bund", 14), "Bund");
  check("lang tekst får ellipse", forkort("Drik med venstre hånd", 10), "Drik med…");
  check("emoji tæller som ét tegn", forkort("🍺🍺🍺🍺", 3), "🍺🍺…");

  // Felternes regler på serveren.
  check("tekst trimmes", rensTekst("  Tag et shot ") , { tekst: "Tag et shot" });
  check("tom tekst afvises", "afslag" in rensTekst("   "), true);
  check(
    "for lang tekst afvises",
    "afslag" in rensTekst("x".repeat(FELT_TEKST_MAX + 1)),
    true,
  );
  check("tom emoji er ingen emoji", rensEmoji("  "), { emoji: undefined });
  check("flag er en gyldig emoji", rensEmoji("🇩🇰"), { emoji: "🇩🇰" });
  check("tekst i emojifeltet afvises", "afslag" in rensEmoji("Bund din drink nu"), true);
  check("plads til et felt mere", harPladsTilAktivt(MAX_AKTIVE_FELTER - 1), true);
  check("fuldt hjul", harPladsTilAktivt(MAX_AKTIVE_FELTER), false);

  // Pladsholderne skal selv overholde reglerne, ellers kan de ikke sættes ind.
  check(
    "standardfelterne er gyldige",
    STANDARDFELTER.every((f) => !("afslag" in rensTekst(f.tekst)) && !("afslag" in rensEmoji(f.emoji))),
    true,
  );
  check(
    "standardfelterne kan være på hjulet",
    STANDARDFELTER.length <= MAX_AKTIVE_FELTER,
    true,
  );
}

console.log("\n[Logic] hvem må se bevisbillederne");
{
  // Graensen har flyttet sig to gange, og den kan ikke flyttes tilbage.
  // Derfor proever paa hver eneste kant.
  const dayStart = getDrinkDayStart(cest("2026-08-14T22:00:00"));
  const iAften = dayStart + 12 * 60 * 60 * 1000;
  const iGaar = dayStart - 60 * 60 * 1000;

  // De to parter: altid, uanset alder. Det er deres egen udfordring.
  check(
    "part ser i aften",
    maaSeBeviser({ erPart: true, afgjortAt: iAften, dayStart }),
    true,
  );
  check(
    "part ser ogsaa gamle",
    maaSeBeviser({ erPart: true, afgjortAt: iGaar, dayStart }),
    true,
  );
  check(
    "part ser ogsaa meget gamle",
    maaSeBeviser({ erPart: true, afgjortAt: 0, dayStart }),
    true,
  );

  // Kanalfaeller: kun i aften.
  check(
    "kanalfaelle ser i aften",
    maaSeBeviser({ erPart: false, afgjortAt: iAften, dayStart }),
    true,
  );
  check(
    "kanalfaelle ser IKKE i gaar",
    maaSeBeviser({ erPart: false, afgjortAt: iGaar, dayStart }),
    false,
  );

  // Selve kanten. Drikkedagen begynder kl. 10:00, og en udfordring præcis
  // dér hoerer til den nye dag.
  check(
    "praecis ved doegnskiftet",
    maaSeBeviser({ erPart: false, afgjortAt: dayStart, dayStart }),
    true,
  );
  check(
    "ét millisekund foer",
    maaSeBeviser({ erPart: false, afgjortAt: dayStart - 1, dayStart }),
    false,
  );

  // Natten til lørdag hoerer stadig til fredagens drikkedag — billederne
  // forsvinder ikke ved midnat, men naar man vaagner.
  check(
    "kl. 03 om natten er stadig i aften",
    maaSeBeviser({
      erPart: false,
      afgjortAt: cest("2026-08-15T03:00:00"),
      dayStart,
    }),
    true,
  );
  check(
    "kl. 11 naeste formiddag er det ikke",
    maaSeBeviser({
      erPart: false,
      afgjortAt: cest("2026-08-15T11:00:00"),
      dayStart: getDrinkDayStart(cest("2026-08-15T11:00:00")),
    }),
    true,
  );
}

console.log("\n[Logic] hvornår er en Sladesh live");
{
  // Denne grænse afgør, hvem der ser bevisbillederne: hele Kanalen mens den
  // er sand, kun de to parter når den ikke er. Den må ikke drive.
  const nu = cest("2026-08-14T22:00:00");
  const om5 = nu + 5 * 60 * 1000;
  const foer5 = nu - 5 * 60 * 1000;

  check("pending med frist tilbage", erLiveNu("pending", om5, nu), true);
  check("in_progress med frist tilbage", erLiveNu("in_progress", om5, nu), true);

  // Afgjorte er aldrig live — uanset hvad fristen siger.
  check("gennemført", erLiveNu("completed", om5, nu), false);
  check("opgivet", erLiveNu("failed", om5, nu), false);
  check("udløbet", erLiveNu("expired", om5, nu), false);

  // Den vigtige: fristen er passeret, men cron'en har ikke lukket den endnu.
  // Statusfeltet siger stadig `pending`, og den er ALLIGEVEL ikke live.
  check("pending, men fristen er passeret", erLiveNu("pending", foer5, nu), false);
  check("præcis på fristen", erLiveNu("pending", nu, nu), false);
  check("ét millisekund før", erLiveNu("pending", nu + 1, nu), true);
}

console.log("\n[Logic] Sladesh på stillingen");
{
  const nu = cest("2026-08-14T20:00:00");
  const frist = nu + 5 * 60 * 1000;

  const u = (
    over: Partial<UdfordringLite> & Pick<UdfordringLite, "status">,
  ): UdfordringLite => ({
    senderId: "afsender",
    recipientId: "modtager",
    senderName: "Anders",
    recipientName: "Mathias",
    deadlineAt: frist,
    ...over,
  });

  const opgoer = (
    udfordringer: readonly UdfordringLite[],
    brugerId: string,
    sendt?: number,
  ) =>
    sladeshForStilling({
      udfordringer,
      brugerId,
      lastSladeshSentAt: sendt,
      now: nu,
    });

  // Ingenting at sige.
  check("tom liste", opgoer([], "modtager"), { tog: 0, brugt: false });

  // I GANG — modtageren skal drikke, og mærket skal nævne afsenderen.
  const igang = opgoer([u({ status: "pending" })], "modtager");
  check("modtager er i gang", igang.aktiv?.rolle, "modtager");
  check("modpart er afsenderen", igang.aktiv?.modpart, "Anders");
  check("fristen følger med", igang.aktiv?.deadlineAt, frist);

  // Afsenderen ser den samme udfordring fra den anden side.
  const sendt = opgoer([u({ status: "in_progress" })], "afsender");
  check("afsender venter", sendt.aktiv?.rolle, "afsender");
  check("modpart er modtageren", sendt.aktiv?.modpart, "Mathias");

  // En udfordring, man ikke er part i, rører ikke ens egen række.
  check("uvedkommende udfordring", opgoer([u({ status: "pending" })], "tredje"), {
    tog: 0,
    brugt: false,
  });

  // TOG — kun `completed`. `failed` og `expired` er ikke noget, man tog.
  check("gennemført tæller", opgoer([u({ status: "completed" })], "modtager").tog, 1);
  check("fejlet tæller ikke", opgoer([u({ status: "failed" })], "modtager").tog, 0);
  check("udløbet tæller ikke", opgoer([u({ status: "expired" })], "modtager").tog, 0);
  check(
    "to gennemførte",
    opgoer([u({ status: "completed" }), u({ status: "completed" })], "modtager").tog,
    2,
  );
  // Afsenderen af en gennemført tog den ikke — det gjorde modtageren.
  check(
    "afsenderen tog den ikke",
    opgoer([u({ status: "completed" })], "afsender").tog,
    0,
  );

  // Modtagerrollen vinder over afsenderrollen: er man både udfordret og har
  // en ude, er det DEN, man skal handle på nu.
  const begge = opgoer(
    [
      u({ status: "pending", senderId: "x", recipientId: "mig", senderName: "X" }),
      u({ status: "pending", senderId: "mig", recipientId: "y", recipientName: "Y" }),
    ],
    "mig",
  );
  check("modtagerrollen vinder", begge.aktiv?.rolle, "modtager");
  check("og viser den rigtige modpart", begge.aktiv?.modpart, "X");

  // Rækkefølgen i listen må ikke afgøre det.
  const omvendt = opgoer(
    [
      u({ status: "pending", senderId: "mig", recipientId: "y", recipientName: "Y" }),
      u({ status: "pending", senderId: "x", recipientId: "mig", senderName: "X" }),
    ],
    "mig",
  );
  check("uanset rækkefølge", omvendt.aktiv?.rolle, "modtager");

  // BRUGT kommer fra brugeren, ikke fra listen — cooldownen er 12-timers
  // blokke (00–12/12–24), en anden grænse end drikkedagens 10:00.
  check("har aldrig sendt", opgoer([], "mig").brugt, false);
  check(
    "sendt i denne blok",
    opgoer([], "mig", cest("2026-08-14T13:00:00")).brugt,
    true,
  );
  check(
    "sendt i forrige blok",
    opgoer([], "mig", cest("2026-08-14T09:00:00")).brugt,
    false,
  );
  // Kl. 08 er uden for drikkedagens vindue, men INDEN for blokken kl. 11 —
  // netop derfor må `brugt` ikke udledes af de hentede udfordringer.
  check(
    "brugt uden for stillingens vindue",
    sladeshForStilling({
      udfordringer: [],
      brugerId: "mig",
      lastSladeshSentAt: cest("2026-08-14T08:00:00"),
      now: cest("2026-08-14T11:00:00"),
    }).brugt,
    true,
  );
}

console.log("\n[Logic] milepælshyldesten");
{
  check("milepælene er 5, 10, 15, 20", [...MILEPAELE], [5, 10, 15, 20]);

  check("under første milepæl", naaetMilepael(4), undefined);
  check("præcis 5", naaetMilepael(5), 5);
  check("mellem to trin", naaetMilepael(9), 5);
  check("præcis 20", naaetMilepael(20), 20);
  // Over 20 er der ikke flere trin — hyldesten stopper, den ruller ikke.
  check("langt over 20", naaetMilepael(47), 20);
  // Vægtet total: historiske rækker kan bære sizeMultiplier 1,5 eller 2.
  check("skæve tal rammer stadig", naaetMilepael(10.5), 10);

  // Første gang: der fejres.
  check(
    "første gang man runder 5",
    beslutMilepael({ genstande: 5, alleredeFejret: undefined }),
    5,
  );

  // Den vigtigste prøve. Totalen kan gå NED — en fortrydelse er en negativ
  // række — så uden hukommelsen kunne man hylde sig selv hele aftenen ved at
  // trykke log/fortryd/log.
  check(
    "samme milepæl igen efter en fortrydelse",
    beslutMilepael({ genstande: 5, alleredeFejret: 5 }),
    undefined,
  );
  check(
    "faldet under og op igen",
    beslutMilepael({ genstande: 6, alleredeFejret: 5 }),
    undefined,
  );

  // Næste trin fejres.
  check(
    "10 efter at 5 er fejret",
    beslutMilepael({ genstande: 10, alleredeFejret: 5 }),
    10,
  );

  // Springer man flere trin i ét hug, fejres KUN det højeste — én hyldest
  // per logning, ikke en byge.
  check(
    "spring fra 4 til 11 fejrer kun 10",
    beslutMilepael({ genstande: 11, alleredeFejret: undefined }),
    10,
  );

  check(
    "over 20 udløser ikke mere",
    beslutMilepael({ genstande: 33, alleredeFejret: 20 }),
    undefined,
  );

  // Teksten. Navnet forrest, fordi det er det, man læser på en låst skærm.
  check(
    "navnet står forrest",
    milepaelsVarsling("Anders", 10).tekst.startsWith("🍻 Anders"),
    true,
  );
  check("titlen er navnet", milepaelsVarsling("Anders", 10).titel, "Anders");
  check(
    "20 får sin egen tekst",
    milepaelsVarsling("Anders", 20).tekst.includes("Full bender"),
    true,
  );
  check("et tomt navn falder tilbage", milepaelsVarsling("   ", 5).titel, "Nogen");
}

console.log("\n[Logic] cron-navne");
{
  // Convex validerer cron-navne mod /^[ -~]*$/ — printbar ASCII — og AFVISER
  // hele pushet, hvis ét navn indeholder æ, ø eller å. Fejlen kommer ikke fra
  // `tsc`, `lint` eller `vite build`; den kommer først fra `convex deploy`,
  // altså midt i en udrulning. Det skete: "mind om at logge fredag og lørdag"
  // væltede et produktions-deploy.
  //
  // Prøven importerer det RIGTIGE cron-modul frem for at gentage regexet, så
  // den også fanger et navn, en fremtidig Convex-version afviser af en anden
  // grund. Går importen galt, er det i sig selv svaret.
  let navne: string[] = [];
  let importfejl: string | undefined;
  try {
    // `crons.crons` er det interne register, `cronJobs()` bygger op.
    navne = Object.keys((cronsModul as unknown as { crons: Record<string, unknown> }).crons);
  } catch (fejl) {
    importfejl = fejl instanceof Error ? fejl.message : String(fejl);
  }

  check("crons.ts kunne indlæses", importfejl, undefined);
  check("der ER cron-job registreret", navne.length > 0, true);

  for (const navn of navne) {
    check(`ASCII: ${navn}`, /^[ -~]*$/.test(navn), true);
  }
}

console.log("\n[Logic] fredags- og lørdagspåmindelsen");
{
  // Hele pointen med at lade en ren funktion afgøre timen — frem for at
  // skrive et klokkeslæt i cron'en — er sommertiden. Derfor er den første
  // prøve den samme fredag kl. 20 på hver side af skiftet: cest() og cet()
  // er to FORSKELLIGE UTC-tidspunkter, og begge skal svare ja.
  check("fredag kl. 20, sommertid", erPaamindelsestid(cest("2026-08-14T20:00:00")), true);
  check("fredag kl. 20, vintertid", erPaamindelsestid(cet("2026-01-16T20:00:00")), true);
  check("lørdag kl. 20, sommertid", erPaamindelsestid(cest("2026-08-15T20:00:00")), true);
  check("lørdag kl. 20, vintertid", erPaamindelsestid(cet("2026-01-17T20:00:00")), true);

  // Havde vi skrevet "18:00 UTC" i cron'en, ville netop denne linje være
  // sand om vinteren — altså en påmindelse kl. 19.
  check("fredag kl. 19 er for tidligt", erPaamindelsestid(cest("2026-08-14T19:00:00")), false);
  check("fredag kl. 21 er for sent", erPaamindelsestid(cest("2026-08-14T21:00:00")), false);
  check("fredag kl. 20:59 er stadig timen", erPaamindelsestid(cest("2026-08-14T20:59:00")), true);

  // De fem andre dage.
  check("torsdag kl. 20", erPaamindelsestid(cest("2026-08-13T20:00:00")), false);
  check("søndag kl. 20", erPaamindelsestid(cest("2026-08-16T20:00:00")), false);
  check("mandag kl. 20", erPaamindelsestid(cest("2026-08-17T20:00:00")), false);

  // Nøglen skal skelne fredag fra lørdag, ellers ville lørdagens påmindelse
  // se ud som allerede sendt. De to ligger i hver sin drikkedag.
  const fredag = paamindelsesNoegle(cest("2026-08-14T20:00:00"));
  const loerdag = paamindelsesNoegle(cest("2026-08-15T20:00:00"));
  check("fredag og lørdag er to nøgler", fredag === loerdag, false);

  // Samme aften, en time senere: samme nøgle. Det er den, der gør, at en
  // genkørsel ikke sender påmindelsen igen.
  check(
    "samme aften giver samme nøgle",
    paamindelsesNoegle(cest("2026-08-14T20:00:00")) ===
      paamindelsesNoegle(cest("2026-08-14T23:30:00")),
    true,
  );

  // Kl. 02 om natten hører stadig til fredagens drikkedag (10:00 → 10:00).
  // Nøglen skal derfor være fredagens, ikke lørdagens.
  check(
    "natten til lørdag hører til fredagens nøgle",
    paamindelsesNoegle(cest("2026-08-15T02:00:00")) === fredag,
    true,
  );

  // Teksten nævner hverken navne eller tal, så der er intet at få galt i
  // halsen — men den skal ikke være tom.
  const varsling = paamindelsesVarsling();
  check("varslingen har en titel", varsling.titel.length > 0, true);
  check("varslingen har en tekst", varsling.tekst.length > 0, true);
}

console.log("\n[Logic] aktivitetspåmindelsen");
{
  // Vinduet er 14 → 02 og krydser altså midnat. Skrevet som ét interval
  // ville det være tomt; skrevet forkert ville det dække hele døgnet.
  check("kl. 14 er ind i vinduet", erAktivitetstid(cest("2026-08-14T14:00:00")), true);
  check("kl. 13:59 er udenfor", erAktivitetstid(cest("2026-08-14T13:00:00")), false);
  check("kl. 20 midt i vinduet", erAktivitetstid(cest("2026-08-14T20:00:00")), true);
  check("kl. 23 stadig indenfor", erAktivitetstid(cest("2026-08-14T23:00:00")), true);
  check("midnat er indenfor", erAktivitetstid(cest("2026-08-15T00:00:00")), true);
  check("kl. 02 er sidste time", erAktivitetstid(cest("2026-08-15T02:00:00")), true);
  check("kl. 03 er slut", erAktivitetstid(cest("2026-08-15T03:00:00")), false);
  check("formiddag er udenfor", erAktivitetstid(cest("2026-08-15T10:00:00")), false);

  // Vinduet må ikke skride med sommertiden, ligesom weekendpåmindelsen.
  check("kl. 14 om vinteren", erAktivitetstid(cet("2026-01-16T14:00:00")), true);
  check("kl. 13 om vinteren", erAktivitetstid(cet("2026-01-16T13:00:00")), false);

  const nu = cest("2026-08-14T22:00:00");
  const dayStart = getDrinkDayStart(nu);
  const TIME = 60 * 60 * 1000;

  // Spærre 1: loggede for nylig. Den fritager den, der ER i gang — pointen
  // med hele justeringen i forhold til det gamle repo, som sendte alligevel.
  check(
    "loggede for ti minutter siden",
    beslutAktivitetsvarsling({
      sidsteGenstandAt: nu - 10 * 60 * 1000,
      taeller: undefined,
      dayStart,
      now: nu,
    }).aarsag,
    "loggede-for-nylig",
  );
  check(
    "loggede for to timer siden",
    beslutAktivitetsvarsling({
      sidsteGenstandAt: nu - 2 * TIME,
      taeller: undefined,
      dayStart,
      now: nu,
    }).varsl,
    true,
  );
  // Grænsen selv: præcis en time er ikke længere "for nylig".
  check(
    "præcis en time siden",
    beslutAktivitetsvarsling({
      sidsteGenstandAt: nu - AKTIVITET_STILHED_MS,
      taeller: undefined,
      dayStart,
      now: nu,
    }).varsl,
    true,
  );
  // Checket ind uden at logge endnu: der er intet at være for nylig.
  check(
    "aldrig logget",
    beslutAktivitetsvarsling({
      sidsteGenstandAt: undefined,
      taeller: undefined,
      dayStart,
      now: nu,
    }).varsl,
    true,
  );

  // Spærre 2: loftet. Den fritager den, der er holdt op uden at checke ud.
  check(
    "under loftet",
    beslutAktivitetsvarsling({
      sidsteGenstandAt: undefined,
      taeller: { dag: dayStart, antal: AKTIVITET_MAX_PER_AFTEN - 1 },
      dayStart,
      now: nu,
    }).varsl,
    true,
  );
  check(
    "loftet er nået",
    beslutAktivitetsvarsling({
      sidsteGenstandAt: undefined,
      taeller: { dag: dayStart, antal: AKTIVITET_MAX_PER_AFTEN },
      dayStart,
      now: nu,
    }).aarsag,
    "loft-naaet",
  );

  // Tælleren nulstiller sig selv ved døgnskiftet — ellers ville en, der
  // ramte loftet i går, aldrig få en påmindelse igen.
  check(
    "gårsdagens tæller gælder ikke i aften",
    beslutAktivitetsvarsling({
      sidsteGenstandAt: undefined,
      taeller: { dag: dayStart - DAY, antal: AKTIVITET_MAX_PER_AFTEN },
      dayStart,
      now: nu,
    }).varsl,
    true,
  );

  // Stilheden vurderes FØR loftet: den, der lige har logget, skal have den
  // besked, ikke "du har fået nok".
  check(
    "loggede lige, og loftet er nået",
    beslutAktivitetsvarsling({
      sidsteGenstandAt: nu - 60_000,
      taeller: { dag: dayStart, antal: AKTIVITET_MAX_PER_AFTEN },
      dayStart,
      now: nu,
    }).aarsag,
    "loggede-for-nylig",
  );

  const varsling = aktivitetsVarsling();
  check("aktivitetsvarslingen har en titel", varsling.titel.length > 0, true);
  check("aktivitetsvarslingen har en tekst", varsling.tekst.length > 0, true);
}

console.log("\n[Logic] er man ude i dag?");
{
  // `erUdeIDag` afgør fem ting: hvem der står på stillingen, hvem der ses på
  // kortet, om positionen gemmes, om aftenens første genstand checker dig
  // ind — og om Kanalen får besked om, at du er gået ud. Den sidste er ny,
  // og den er grunden til, at grænsen fortjener sine egne prøver: fyrer den
  // to gange på én aften, får alle to notifikationer om den samme person.
  const fredag = getDrinkDayStart(cest("2026-08-14T20:00:00"));

  check("checket ind i aften", erUdeIDag({ checkInStatus: true, lastCheckIn: fredag + 3600_000 }, fredag), true);
  check("checket ind præcis ved døgnskiftet", erUdeIDag({ checkInStatus: true, lastCheckIn: fredag }, fredag), true);

  // Flaget bliver stående, til man checker ud. Uden tidsgrænsen ville et
  // check-in fra i går stadig se sandt ud i aften — og så ville aftenens
  // første genstand hverken checke én ind eller sige det til nogen.
  check("checket ind i går tæller ikke", erUdeIDag({ checkInStatus: true, lastCheckIn: fredag - 1 }, fredag), false);

  check("checket ud", erUdeIDag({ checkInStatus: false, lastCheckIn: fredag + 3600_000 }, fredag), false);
  check("aldrig checket ind", erUdeIDag({}, fredag), false);
  check("flag uden tidspunkt", erUdeIDag({ checkInStatus: true }, fredag), false);
}

console.log("\n[Logic] sladesh-varslingen");
{
  // Teksten er det eneste, modtageren ser, hvis telefonen ligger i lommen.
  // Den var indtil videre ikke skrevet nogen steder: `sendSladesh` sendte
  // ingen push overhovedet.
  const varsling = sladeshVarsling("Frederik");
  check("titlen siger hvad der er sket", varsling.titel, "🍺 Du er blevet sladeshet");
  check("afsenderens navn står forrest", varsling.tekst.startsWith("Frederik "), true);

  // Minuttallet REGNES af fristen. Står de to hver sit sted, kan appen
  // komme til at love ti minutter og give noget andet.
  check(
    "minuttallet følger fristen",
    varsling.tekst.includes(`${Math.round(SLADESH_TIME_LIMIT_MS / 60000)} minutter`),
    true,
  );
  check("fristen er 30 minutter", SLADESH_TIME_LIMIT_MS, 30 * 60 * 1000);

  check(
    "et tomt navn falder tilbage",
    sladeshVarsling("   ").tekst.startsWith("Nogen "),
    true,
  );

  // Og den anden vej: hvordan gik det. Afsenderen sad før tilbage med en
  // venterbjælke, der bare forsvandt.
  //
  // De TRE udfald har hver sin tekst med vilje. "Gav op" og "nåede det
  // ikke" er to forskellige ting at have gjort, og afsenderen sendte den
  // for at vide hvilken — så en fælles "det gik ikke" ville tage netop den
  // oplysning væk.
  check(
    "gennemført",
    sladeshUdfaldVarsling("Mathias", "completed"),
    { titel: "🍺 Sladesh gennemført", tekst: "Mathias klarede den." },
  );
  check(
    "opgivet",
    sladeshUdfaldVarsling("Mathias", "failed"),
    { titel: "Sladesh opgivet", tekst: "Mathias gav op." },
  );
  check(
    "udløbet nævner fristen",
    sladeshUdfaldVarsling("Mathias", "expired"),
    {
      titel: "Sladesh udløbet",
      tekst: `Mathias nåede det ikke inden for ${Math.round(SLADESH_TIME_LIMIT_MS / 60000)} minutter.`,
    },
  );

  // De tre er FORSKELLIGE. Prøven findes, fordi en fælles tekst er præcis
  // den forenkling, nogen ville lave en dag.
  const udfald = (["completed", "failed", "expired"] as const).map(
    (u) => sladeshUdfaldVarsling("Mathias", u).tekst,
  );
  check("tre udfald, tre tekster", new Set(udfald).size, 3);

  check(
    "et tomt navn falder også tilbage her",
    sladeshUdfaldVarsling("  ", "completed").tekst,
    "Nogen klarede den.",
  );
}

console.log("\n[Logic] fortrydelser (action: \"remove\", negativ sizeMultiplier)");
{
  // Det gamle repo logger en fortrydelse som en EKSTRA række med negativ
  // sizeMultiplier (drinkService.ts:281), ikke ved at slette den oprindelige.
  // 109 sådanne rækker findes i produktion. Fortegnet bærer semantikken, så
  // aggregeringer trækker dem fra af sig selv — det er utestet og let at
  // ødelægge ved et uheld, derfor disse tests.

  // 1. Point: en fortrydelse giver negative point, så genberegnet totalPoints
  //    ikke tæller fortrudte genstande med.
  check("fortrudt lille øl → -1 point", pointsForDrink("beer", -1), -1);
  check("fortrudt stor øl → -2 point", pointsForDrink("beer", -2), -2);
  check("fortrudt cigaret → 0 point", pointsForDrink("other", -1), 0);

  // En logning plus dens fortrydelse skal gå i nul.
  const logninger: [string, number][] = [
    ["beer", 1],
    ["beer", 2],
    ["beer", -2],
  ];
  check(
    "logning + fortrydelse går i nul",
    logninger.reduce((sum, [kat, mult]) => sum + pointsForDrink(kat, mult), 0),
    1,
  );

  // 2. Scoreboardets sum: samme regnestykke som i convex/scoreboard.ts.
  const sum = (rækker: number[]) =>
    Number(rækker.reduce((a, b) => a + b, 0).toFixed(2));
  check("sizeMultiplier -1 trækker 1 fra summen", sum([1, 2, -1]), 2);
  check("alt fortrudt → 0", sum([1, -1]), 0);

  // 3. Stræk: en fortrydelse må ALDRIG forlænge en stræk. Uden dette ville
  //    man kunne holde en stræk i live ved at logge og fortryde.
  const fortrydelse = computeStreak({
    now: cest("2026-08-14T12:00:00"),
    lastDrinkAt: cest("2026-08-13T12:00:00"),
    currentDayStreak: 4,
    longestStreak: 7,
    categoryId: "beer",
    sizeMultiplier: -1,
  });
  check("fortrydelse → stræk uændret", fortrydelse.currentDayStreak, 4);
  check("fortrydelse → changed=false", fortrydelse.changed, false);
  check("fortrydelse → longestStreak uændret", fortrydelse.longestStreak, 7);

  // Kontrolprøve: samme række med positiv vægt SKAL forlænge stræk.
  check(
    "kontrol: positiv vægt forlænger stræk",
    computeStreak({
      now: cest("2026-08-14T12:00:00"),
      lastDrinkAt: cest("2026-08-13T12:00:00"),
      currentDayStreak: 4,
      longestStreak: 7,
      categoryId: "beer",
      sizeMultiplier: 1,
    }).currentDayStreak,
    5,
  );
}

console.log("\n[Logic] Sladesh — 12-timers cooldown-blokke");
{
  // Blokkene er 00:00-12:00 og 12:00-24:00 i DANSK tid. Bemærk at dette er
  // en ANDEN grænse end drikkedagens kl. 10:00 — appen har bevidst to
  // forskellige døgninddelinger, og de må ikke forveksles.
  check(
    "08:00 → blokken startede kl. 00:00",
    getBlockStart(cest("2026-08-13T08:00:00")),
    cest("2026-08-13T00:00:00"),
  );
  check(
    "13:00 → blokken startede kl. 12:00",
    getBlockStart(cest("2026-08-13T13:00:00")),
    cest("2026-08-13T12:00:00"),
  );
  check(
    "11:59 → stadig formiddagsblokken",
    getBlockStart(cest("2026-08-13T11:59:59")),
    cest("2026-08-13T00:00:00"),
  );
  check(
    "12:00 præcis → eftermiddagsblokken",
    getBlockStart(cest("2026-08-13T12:00:00")),
    cest("2026-08-13T12:00:00"),
  );
  check(
    "blokken slutter 12 timer senere",
    getBlockEnd(cest("2026-08-13T13:00:00")),
    cest("2026-08-14T00:00:00"),
  );
  // Vintertid skal ramme samme lokale klokkeslæt.
  check(
    "vintertid 13:00 → kl. 12:00 lokal tid",
    getBlockStart(cet("2026-01-15T13:00:00")),
    cet("2026-01-15T12:00:00"),
  );

  // Cooldown-grænsen er IKKE den samme som drikkedagens.
  check(
    "kl. 09:00: blokgrænse og drikkedagsgrænse er forskellige",
    getBlockStart(cest("2026-08-13T09:00:00")) ===
      getDrinkDayStart(cest("2026-08-13T09:00:00")),
    false,
  );

  // Selve cooldown-reglen.
  check("aldrig sendt → ingen cooldown", erCooldownAktiv(undefined, cest("2026-08-13T13:00:00")), false);
  check(
    "sendt tidligere i samme blok → cooldown",
    erCooldownAktiv(cest("2026-08-13T12:30:00"), cest("2026-08-13T13:00:00")),
    true,
  );
  check(
    "sendt i forrige blok → må sende igen",
    erCooldownAktiv(cest("2026-08-13T11:00:00"), cest("2026-08-13T13:00:00")),
    false,
  );
  check(
    "sendt i går → må sende igen",
    erCooldownAktiv(cest("2026-08-12T13:00:00"), cest("2026-08-13T13:00:00")),
    false,
  );

  const blokeret = beregnCooldown(
    cest("2026-08-13T12:30:00"),
    cest("2026-08-13T13:00:00"),
  );
  check("blokeret → canSend false", blokeret.canSend, false);
  check(
    "blokeret → tid til næste blok",
    blokeret.msTilNaesteBlok,
    cest("2026-08-14T00:00:00") - cest("2026-08-13T13:00:00"),
  );
  check(
    "fri → msTilNaesteBlok er 0",
    beregnCooldown(undefined, cest("2026-08-13T13:00:00")).msTilNaesteBlok,
    0,
  );
}

console.log("\n[Logic] Sladesh — faser, status og frist");
{
  // Fremdrift er kun fremad.
  check("intro → awaiting_filled", erFremadrettet("intro", "awaiting_filled"), true);
  check(
    "filled_captured → awaiting_empty",
    erFremadrettet("filled_captured", "awaiting_empty"),
    true,
  );
  check(
    "awaiting_empty → filled_captured er baglæns",
    erFremadrettet("awaiting_empty", "filled_captured"),
    false,
  );
  check(
    "samme fase igen er ikke fremad",
    erFremadrettet("filled_captured", "filled_captured"),
    false,
  );
  check(
    "man må gerne springe en fase over",
    erFremadrettet("intro", "empty_captured"),
    true,
  );
  check("faserækkefølgen har 7 trin", PHASE_ORDER.length, 7);

  // Status-klassifikation.
  check("pending er aktiv", erAktivStatus("pending"), true);
  check("in_progress er aktiv", erAktivStatus("in_progress"), true);
  check("completed er ikke aktiv", erAktivStatus("completed"), false);
  check("expired er ikke aktiv", erAktivStatus("expired"), false);
  check("completed er afsluttet", erAfsluttetStatus("completed"), true);
  check("failed er afsluttet", erAfsluttetStatus("failed"), true);
  check("expired er afsluttet", erAfsluttetStatus("expired"), true);
  check("pending er ikke afsluttet", erAfsluttetStatus("pending"), false);

  // Fristen er 30 minutter.
  check("fristen er 30 minutter", SLADESH_TIME_LIMIT_MS, 30 * 60 * 1000);
  const start = cest("2026-08-13T20:00:00");
  const frist = start + SLADESH_TIME_LIMIT_MS;
  check("ikke udløbet et sekund før", erUdloebet(frist, frist - 1000), false);
  check("ikke udløbet præcis på fristen", erUdloebet(frist, frist), false);
  check("udløbet et sekund efter", erUdloebet(frist, frist + 1000), true);
}

console.log("\n[Logic] validator-walker mod det rigtige schema");
{
  // Walkeren bruges af datarevisionen til at måle produktionsdata mod
  // convex/schema.ts. Den testes her mod de FAKTISKE validatorer, så en
  // schemaændring der bryder den, fanges med det samme.
  const users = (schema.tables.users as unknown as { validator: AnyValidator })
    .validator;

  const gyldig = {
    authId: "firebase-uid",
    email: "a@b.dk",
    displayName: "Tester",
    joinedChannelIds: [],
    createdAt: 1_700_000_000_000,
  };

  check("gyldigt brugerdokument → ingen overtrædelser", valider(gyldig, users), []);

  const { email: _udeladt, ...udenEmail } = gyldig;
  check(
    "manglende påkrævet felt fanges",
    valider(udenEmail, users).map((f) => f.sti),
    ["email"],
  );

  check(
    "forkert type fanges",
    valider({ ...gyldig, displayName: 42 }, users).map((f) => f.årsag),
    ["forventede string, fik number"],
  );

  check(
    "valgfrit felt må mangle",
    valider({ ...gyldig, emoji: undefined }, users),
    [],
  );

  // currentLocation er en union af objekt og null — begge grene skal passere.
  check(
    "union: null-grenen accepteres",
    valider({ ...gyldig, currentLocation: null }, users),
    [],
  );
  check(
    "union: objekt-grenen accepteres",
    valider(
      {
        ...gyldig,
        currentLocation: { lat: 55.6, lng: 12.4, venue: "Bar", timestamp: 1 },
      },
      users,
    ),
    [],
  );
  check(
    "union: en tredje form afvises",
    valider({ ...gyldig, currentLocation: "hjemme" }, users).length,
    1,
  );

  // Indlejret objekt: promille.enabled er påkrævet inde i objektet.
  check(
    "indlejret påkrævet felt fanges med fuld sti",
    valider({ ...gyldig, promille: { weight: 80 } }, users).map((f) => f.sti),
    ["promille.enabled"],
  );

  // Array-element med forkert type.
  check(
    "array-element med forkert type fanges",
    valider({ ...gyldig, joinedChannelIds: [123] }, users).length,
    1,
  );

  // Undtagelser: migreringen sætter selv authId.
  check(
    "ignorerManglende undertrykker feltet",
    valider(udenEmail, users, { ignorerManglende: ["email"] }),
    [],
  );

  check(
    "kendteFelter finder schemaets felter",
    kendteFelter(users).has("authId") && !kendteFelter(users).has("totalDrinks"),
    true,
  );
}

console.log("\n[Logic] chat-regler");
{
  check("tekst trimmes", trimBesked("  hej  "), "hej");
  check("tom tekst afvises", beskedFejl(trimBesked("   ")), "EMPTY_MESSAGE");
  check("almindelig tekst er i orden", beskedFejl("Skål!"), null);
  check(
    "præcis grænsen er tilladt",
    beskedFejl("x".repeat(BESKED_MAX_LAENGDE)),
    null,
  );
  check(
    "ét tegn over grænsen afvises",
    beskedFejl("x".repeat(BESKED_MAX_LAENGDE + 1)),
    "MESSAGE_TOO_LONG",
  );

  // Emoji fylder mere end ét tegn i JavaScript. Det er bevidst at grænsen
  // måles i UTF-16-enheder som alt andet i JS — men det skal være et VALG,
  // ikke en overraskelse, så det står fast her.
  check("emoji tælles som to enheder", trimBesked("🍺").length, 2);

  // Ulæst-detektion, ordret fra messageService.hasUnreadMessages.
  check("tom Kanal har intet ulæst", harUlaeste(undefined, undefined), false);
  check("tom Kanal, selvom man har set den", harUlaeste(1000, undefined), false);
  check("aldrig åbnet Kanal med beskeder er ulæst", harUlaeste(undefined, 1000), true);
  check("besked nyere end sidste visning", harUlaeste(1000, 1001), true);
  check("besked ældre end sidste visning", harUlaeste(1000, 999), false);
  // Grænsetilfældet: set i præcis samme millisekund tæller som læst. Det er
  // vigtigt, fordi sendMessage sætter begge tidsstempler til det samme `now`
  // — ellers ville ens egen besked altid stå som ulæst for én selv.
  check("samme millisekund tæller som læst", harUlaeste(1000, 1000), false);

  const nu = cest("2026-08-16T12:00:00");
  check(
    "oprydningsgrænsen ligger 24 timer tilbage",
    graenseForGamleBeskeder(nu),
    cest("2026-08-15T12:00:00"),
  );
}

console.log("\n[Logic] genstanden efter en Sladesh");
{
  const kl = (tid: string) => Date.parse(`2026-08-${tid}+02:00`);
  check("samme aften", skalSpoerge(kl("14T23:00:00"), kl("15T02:00:00")), true);
  check("ikke næste dag", skalSpoerge(kl("14T23:00:00"), kl("15T10:01:00")), false);
  check("intet gemt", skalSpoerge(Number(null), kl("14T23:00:00")), false);
  check("noget vrøvl gemt", skalSpoerge(NaN, kl("14T23:00:00")), false);
}

console.log("\n[Logic] alderen på en position");
{
  const nu = 10 * 60 * 60_000;
  check("minutter", alder(nu - 23.9 * 60_000, nu), "23 min");
  check("timer rundes ned", alder(nu - 119 * 60_000, nu), "1 t");
  check("et ur, der går forkert, giver ikke minus", alder(nu + 60_000, nu), "0 min");
}

console.log("\n[Logic] profilbilledet");
{
  const fil = (laengde: number, ...start: number[]) => {
    const bytes = new Uint8Array(laengde);
    bytes.set(start);
    return bytes.buffer;
  };
  const jpeg = [0xff, 0xd8, 0xff];
  check("en jpeg", erGyldigtBillede(fil(1000, ...jpeg)), true);
  check("en png", erGyldigtBillede(fil(1000, 0x89, 0x50, 0x4e)), false);
  check("tekst", erGyldigtBillede(fil(1000, 0x3c, 0x73, 0x76)), false);
  check("tom", erGyldigtBillede(new ArrayBuffer(0)), false);
  check("for stor", erGyldigtBillede(fil(PROFILBILLEDE_MAKS_BYTES + 1, ...jpeg)), false);

  const maal = { bredde: 400, hoejde: 300 };
  check("fra start midt i", helt(maal), { x: 200, y: 150, zoom: 1 });
  check("så stort et kvadrat, der kan være", side(maal, 1), 300);
  check(
    "kan ikke trækkes ud over kanten",
    klem(maal, { x: -50, y: 900, zoom: 1 }),
    { x: 150, y: 150, zoom: 1 },
  );
  check(
    "tættere på er der plads til mere",
    klem(maal, { x: 0, y: 900, zoom: 2 }),
    { x: 75, y: 225, zoom: 2 },
  );
  check("zoom har en ende", klem(maal, { x: 200, y: 150, zoom: 99 }).zoom, 4);
}

console.log("\n[Logic] aftenens billeder");
{
  const story = (id: string, createdAt: number, reaktioner = 0) => ({
    id,
    createdAt,
    reaktioner: Array.from({ length: reaktioner }, () => ({})),
  });
  const valgt = (...stories: ReturnType<typeof story>[]) =>
    vaelgTilAvisen(stories).map(({ id }) => id);
  check(
    "de tre med flest reaktioner, og flest på forsiden",
    valgt(story("a", 1), story("b", 2, 4), story("c", 3, 1), story("d", 4, 2)),
    ["b", "d", "c"],
  );
  check("står det lige, den tidligste", valgt(story("b", 9, 1), story("a", 3, 1)), ["a", "b"]);
  check("ingen billeder", valgt(), []);

  check("teksten er én linje", rensStorytekst("  Skål \n  alle "), "Skål alle");
  check("kun mellemrum er ingen tekst", rensStorytekst("  \n "), undefined);
  check("uden tekst", rensStorytekst(undefined), undefined);
  check("for lang", rensStorytekst("x".repeat(500))?.length, STORY_TEKST_MAKS);
  check("notifikationen har teksten med", storyVarsling("Bo", "Ballade", "Skål").tekst, "»Skål«");
  check("og ellers Kanalen", storyVarsling("Bo", "Ballade", undefined).tekst, "Se det i Ballade.");

  const stort = new Uint8Array(PROFILBILLEDE_MAKS_BYTES + 1);
  stort.set([0xff, 0xd8, 0xff]);
  check(
    "må være større end et profilbillede",
    erGyldigtBillede(stort.buffer, STORY_MAKS_BYTES),
    true,
  );
  check(
    "et højt billede",
    skalerNed({ bredde: 3000, hoejde: 4000 }, 1280),
    { bredde: 960, hoejde: 1280 },
  );
  check(
    "et lille bliver ikke større",
    skalerNed({ bredde: 300, hoejde: 200 }, 1280),
    { bredde: 300, hoejde: 200 },
  );

  const s = (id: string, set: boolean, createdAt: number, erMin = false) => ({
    id,
    set,
    createdAt,
    erMin,
  });
  const raekke = storyraekke([
    s("set", true, 1),
    s("mit", true, 2, true),
    s("ny2", false, 4),
    s("ny1", false, 3),
  ]);
  check("mit for sig", raekke.min?.id, "mit");
  check("de nye først", raekke.andre.map(({ id }) => id), ["ny1", "ny2", "set"]);
  check("billedtekst", fototekst("Bo H.", "23.41", "Skål"), "»Skål« Foto: Bo H., kl. 23.41.");
  check("uden tekst", fototekst("Bo H.", "23.41"), "Foto: Bo H., kl. 23.41.");
}

console.log("\n[Logic] avisen udkommer");
{
  const tid = (iso: string) => erUdgivelsestid(Date.parse(iso));
  check("kl. 10 om sommeren", tid("2026-08-15T08:00:00Z"), true);
  check("kl. 9 om sommeren", tid("2026-08-15T07:00:00Z"), false);
  check("kl. 10 om vinteren", tid("2026-12-25T09:00:00Z"), true);
  check("kl. 9 om vinteren", tid("2026-12-25T08:00:00Z"), false);

  const dag = Date.parse("2026-08-14T08:00:00Z");
  const log = (userId: string, navn: string, vaegt: number, nr: number) => ({
    logId: `${userId}${nr}`,
    userId,
    navn,
    categoryId: "beer",
    variationName: "Tuborg",
    vaegt,
    fortrudt: false,
    timestamp: dag + nr * 60_000,
  });
  const logs = [
    log("a", "Anna Berg", 1, 1),
    log("a", "Anna Berg", 1.5, 2),
    log("b", "Bo", 1, 3),
    log("b", "Bo", 1, 4),
  ];
  const avis = lavAvis(logs, dag);
  const stof = lavForside(logs, dag);
  check(
    "notifikationen siger det samme som forsiden",
    stof && avisVarsling("Ballade", stof.forside),
    { titel: "📰 Ballade Tidende", tekst: `${avis?.overskrift}. ${avis?.manchet}` },
  );
  check("dansk komma", avis?.manchet.includes("2,5 genstande"), true);
  check("én person er ikke en avis", lavForside(logs.slice(0, 2), dag), undefined);
}

console.log("\n[Logic] hvor en notifikation fører hen");
{
  check("chat i en Kanal", pushUrl("chat", "k1"), "/?til=chat&kanal=k1");
  check("uden Kanal", pushUrl("kort"), "/?til=kort");
  check(
    "alle steder kan læses igen",
    PUSH_STEDER.map((sted) => laesPushUrl(pushUrl(sted, "k1"))),
    PUSH_STEDER.map((sted) => ({ sted, kanal: "k1" })),
  );
  check(
    "en beacon på kortet",
    laesPushUrl(pushUrl("kort", "k1", { beacon: "b1" })),
    { sted: "kort", kanal: "k1", beacon: "b1" },
  );
  check(
    "avisen fra en bestemt aften",
    laesPushUrl(pushUrl("avis", "k1", { dag: 1_786_694_400_000 })),
    { sted: "avis", kanal: "k1", dag: 1_786_694_400_000 },
  );
  check("en dag, der er vrøvl", laesPushUrl("/?til=avis&dag=x"), { sted: "avis" });
  check("et ukendt sted er ikke et mål", laesPushUrl("/?til=admin"), undefined);
  check("en almindelig adresse er ikke et mål", laesPushUrl("/"), undefined);
}

console.log("\n[Logic] reaktioner og visning af beskeder");
{
  const bo = { userId: "bo", navn: "Bo" };
  const ida = { userId: "ida", navn: "Ida" };
  const en = medReaktion(undefined, bo, "😂");
  const to = medReaktion(en, ida, "😂");

  check("den første reaktion", en, [{ ...bo, emoji: "😂" }]);
  check("det samme igen ændrer ikke noget", medReaktion(en, bo, "😂"), en);
  check("en ny afløser den gamle på samme plads", medReaktion(to, bo, "🔥"), [
    { ...bo, emoji: "🔥" },
    { ...ida, emoji: "😂" },
  ]);
  check("null fjerner kun ens egen", medReaktion(to, bo, null), [{ ...ida, emoji: "😂" }]);
  check("at fjerne ingenting er i orden", medReaktion(undefined, bo, null), []);

  check(
    "samlet per emoji, først brugt først",
    samledeReaktioner([...to, { userId: "x", navn: "X", emoji: "❤️" }], "ida"),
    [
      { emoji: "😂", navne: ["Bo", "Ida"], min: true },
      { emoji: "❤️", navne: ["X"], min: false },
    ],
  );
  check("gamle beskeder har ingen", samledeReaktioner(undefined, "bo"), []);

  check("alle seks er gyldige", REAKTIONER.every(erReaktion), true);
  check("en tekst er ikke en reaktion", erReaktion("haha"), false);

  check("én emoji", erKunEmoji("🍺"), true);
  check("tre med mellemrum", erKunEmoji("🍺 ❤️ 😂"), true);
  check("en familie og et flag er to", erKunEmoji("👨‍👩‍👧‍👦🇩🇰"), true);
  check("fire er en sætning", erKunEmoji("🍺🍺🍺🍺"), false);
  check("tal er ikke emojis", erKunEmoji("17"), false);
  check("tekst med emoji er tekst", erKunEmoji("Skål 🍺"), false);
  check("tom tekst", erKunEmoji(" "), false);

  check("ingen adresse", delLinks("Hej"), [{ tekst: "Hej", link: false }]);
  check("adresse midt i en sætning", delLinks("Se https://a.dk/x?y=1. Kom!"), [
    { tekst: "Se ", link: false },
    { tekst: "https://a.dk/x?y=1", link: true },
    { tekst: ". Kom!", link: false },
  ]);
  check(
    "andet end http bliver ikke et link",
    delLinks("javascript:alert(1)").some((del) => del.link),
    false,
  );
}

console.log("\n[Logic] beacon-regler");
{
  // Haversine. 1 breddegrad = π/180 × 6371 km ≈ 111.195 m.
  check(
    "1 breddegrad ≈ 111195 m",
    Math.round(afstandIMeter(55, 12, 56, 12)),
    111195,
  );
  check("samme punkt giver 0 m", afstandIMeter(55.6, 12.4, 55.6, 12.4), 0);
  // 0,0001 grad ≈ 11 m — altså et godt stykke inden for standardradius.
  check(
    "0,0001 breddegrad ≈ 11 m",
    Math.round(afstandIMeter(55.6, 12.4, 55.6001, 12.4)),
    11,
  );
  // Længdegrader er kortere jo længere mod nord man kommer. Ved 55,6° nord
  // er de ca. 56 % af en breddegrad — beviser at cos-leddet regnes med.
  check(
    "1 længdegrad er kortere end 1 breddegrad ved 55,6° nord",
    Math.round(afstandIMeter(55.6, 12, 55.6, 13)) <
      Math.round(afstandIMeter(55.6, 12, 56.6, 12)),
    true,
  );

  // Positionsopslag: `location` foretrækkes, og hvert koordinatsæt følges af
  // SIT eget tidsstempel — afvigelsen fra det gamle repo, som kunne parre
  // gamle koordinater med et friskt tidsstempel.
  check(
    "location foretrækkes frem for currentLocation",
    laesPosition({
      location: { lat: 1, lng: 2, lastUpdated: 500 },
      currentLocation: { lat: 9, lng: 9, venue: "Andetsteds", timestamp: 900 },
    }),
    { lat: 1, lng: 2, opdateretAt: 500 },
  );
  check(
    "currentLocation bruges når location mangler",
    laesPosition({
      currentLocation: { lat: 9, lng: 8, venue: "Baren", timestamp: 900 },
    }),
    { lat: 9, lng: 8, opdateretAt: 900 },
  );
  check(
    "currentLocation: null tæller som ingen position",
    laesPosition({ currentLocation: null }),
    undefined,
  );
  check("ingen felter giver ingen position", laesPosition({}), undefined);

  const nu = cest("2026-08-16T20:00:00");
  const MINUT = 60 * 1000;
  check("frisk position", erPositionForaeldet(nu - 5 * MINUT, nu), false);
  check("præcis en time er stadig frisk", erPositionForaeldet(nu - 60 * MINUT, nu), false);
  check("61 minutter er forældet", erPositionForaeldet(nu - 61 * MINUT, nu), true);

  const TIME = 60 * MINUT;
  check("29 minutter lever", erBeaconUdloebet({ createdAt: nu - 29 * MINUT }, nu), false);
  check("præcis en halv time er slut", erBeaconUdloebet({ createdAt: nu - 30 * MINUT }, nu), true);
  check(
    "expiresAt vinder over den halve time",
    erBeaconUdloebet({ createdAt: nu - 3 * TIME, expiresAt: nu + TIME }, nu),
    false,
  );

  // Runderne: en besked hvert femte minut, til den slukker.
  check(
    "runden skifter på minuttet",
    [0, 4.99, 5, 29.99].map((m) => beaconRunde(nu, nu + m * MINUT)),
    [0, 0, 1, 5],
  );
  const runder = (froe: string, titel?: string) =>
    [1, 2, 3, 4, 5].map((r) => beaconRundetekst(r, (30 - 5 * r) * MINUT, froe, titel));
  const enBeacon = runder("beacon-a", "Ballade");
  check("ingen tekst to gange i samme beacon", new Set(enBeacon.map((r) => r.tekst)).size, 5);
  check("der er flere tekster end runder", BEACON_TEKSTER.length >= 6, true);
  check(
    "titlen tæller ned",
    enBeacon.map((r) => r.titel.split(" · ")[1]),
    ["25 min. tilbage", "20 min. tilbage", "15 min. tilbage", "10 min. tilbage", "5 min. tilbage"],
  );
  check("den sidste er sidste udkald", enBeacon[4].tekst, `${BEACON_SIDSTE_TEKST} 📍 Ballade`);
  check("uden sted står der ikke et", runder("a", BEACON_STANDARD_TITEL)[4].tekst, BEACON_SIDSTE_TEKST);
  check("to beacons siger ikke det samme", runder("a")[0].tekst === runder("b")[0].tekst, false);
  check(
    "teksterne kan stå på en låst telefon",
    BEACON_TEKSTER.every((t) => t.length <= 90),
    true,
  );

  // Er man inde i den? 0,001 breddegrad er 111 m.
  const her = { lat: 55.67, lng: 12.56, createdAt: nu - 10 * MINUT };
  const paa = (grader: number, minSiden = 1) => ({ lat: 55.67 + grader, lng: 12.56, opdateretAt: nu - minSiden * MINUT });
  check("111 m væk er inde", erIBeacon(her, paa(0.001), nu), true);
  check("222 m væk er ikke", erIBeacon(her, paa(0.002), nu), false);
  check("et trukket område gælder i stedet", erIBeacon({ ...her, radius: 300 }, paa(0.002), nu), true);
  check("også når det er mindre", erIBeacon({ ...her, radius: 50 }, paa(0.001), nu), false);
  check("en position på 16 minutter tæller ikke", erIBeacon(her, paa(0, 16), nu), false);
  check("uden position er man ingen steder", erIBeacon(her, undefined, nu), false);
  check("en slukket beacon giver intet", erIBeacon({ ...her, createdAt: nu - 31 * MINUT }, paa(0), nu), false);

  // Cirklen, man trækker i på kortet.
  const om = { lat: 55.67, lng: 12.56, radius: 200 };
  const langs = kantpunkt(om, { lat: 55.68, lng: 12.6 });
  const oest = kantpunkt(om, om);
  check("radius i hele ti meter", klemRadius(234), 230);
  check("ikke mindre end 50 m", klemRadius(3), 50);
  check("ikke større end 5 km", klemRadius(99_999), 5000);
  check("meter og kilometer", [meter(350), meter(1500)], ["350 m", "1,5 km"]);
  check(
    "grebet sidder på kanten, også på skrå",
    [langs, oest].map((p) => Math.round(afstandIMeter(om.lat, om.lng, p.lat, p.lng))),
    [200, 200],
  );
  check("uden retning peger det mod øst", oest.lat === om.lat && oest.lng > om.lng, true);

  check("titel falder tilbage til stedet", beaconTitel(undefined, "Baren"), "Baren");
  check(
    "titel falder tilbage til standarden",
    beaconTitel(undefined, undefined),
    BEACON_STANDARD_TITEL,
  );
  check(
    "kun mellemrum tæller ikke som titel",
    beaconTitel("   ", "  "),
    BEACON_STANDARD_TITEL,
  );
  check("angivet titel vinder", beaconTitel("Stress!", "Baren"), "Stress!");

  // Teksten i push-beskeden og i bjælken.
  const tekst = (besked?: string, titel?: string) =>
    beaconVarsling("Frederik", besked, titel).tekst;
  check(
    "titlen er den kendte",
    beaconVarsling("Frederik", undefined, undefined).titel,
    "🚨 STRESS BEACON AKTIVERET! 🚨",
  );
  check(
    "uden besked: en indbydelse med stedet",
    tekst(BEACON_STANDARD_BESKED, "Ballade"),
    "Frederik har aktiveret en Stress Beacon ved Ballade. Kom forbi! 🍻",
  );
  check(
    "uden sted står standardtitlen der ikke som et sted",
    tekst("   ", BEACON_STANDARD_TITEL),
    "Frederik har aktiveret en Stress Beacon. Kom forbi! 🍻",
  );
  check(
    "admins egen besked bruges, og stedet er med",
    tekst("Sidste omgang inden vi går", "Ballade"),
    "Frederik: Sidste omgang inden vi går 📍 Ballade",
  );
  check("egen besked uden sted", tekst("Alle til baren!"), "Frederik: Alle til baren!");

  // Varslingsbeslutningen. Beaconen står på Brøndby Stadion.
  const beacon = { beaconLat: 55.6533, beaconLng: 12.4194, radius: 50, now: nu, kunNaer: true };
  const taetPaa = { lat: 55.6533, lng: 12.4195, opdateretAt: nu - MINUT };
  const langtVaek = { lat: 55.6761, lng: 12.5683, opdateretAt: nu - MINUT };

  check(
    "bruger inden for radius varsles",
    beslutVarsling({
      ...beacon,
      erOpretter: false,
      position: taetPaa,
    }).varsl,
    true,
  );
  check(
    "bruger uden for radius varsles ikke",
    beslutVarsling({
      ...beacon,
      erOpretter: false,
      position: langtVaek,
    }),
    { varsl: false, aarsag: "uden_for_radius", afstand: afstandIMeter(55.6533, 12.4194, 55.6761, 12.5683) },
  );
  // Spærrernes RÆKKEFØLGE: opretteren afvises, selv når alt andet passer.
  check(
    "opretteren varsles aldrig om sin egen beacon",
    beslutVarsling({
      ...beacon,
      erOpretter: true,
      position: taetPaa,
    }),
    { varsl: false, aarsag: "er_opretter" },
  );
  check(
    "uden position varsles der ikke",
    beslutVarsling({
      ...beacon,
      erOpretter: false,
      position: undefined,
    }),
    { varsl: false, aarsag: "ingen_position" },
  );
  check(
    "forældet position varsles der ikke på",
    beslutVarsling({
      ...beacon,
      erOpretter: false,
      position: { ...taetPaa, opdateretAt: nu - 90 * MINUT },
    }),
    { varsl: false, aarsag: "position_foraeldet" },
  );
  check(
    "går den til alle, kræves der ingen position",
    beslutVarsling({
      ...beacon,
      kunNaer: false,
      erOpretter: false,
      position: undefined,
    }).varsl,
    true,
  );
  check(
    "og opretteren får den stadig ikke",
    beslutVarsling({
      ...beacon,
      kunNaer: false,
      erOpretter: true,
      position: taetPaa,
    }).varsl,
    false,
  );
  check(
    "et ugyldigt punkt rammer ingen",
    beslutVarsling({
      ...beacon,
      beaconLat: NaN,
      erOpretter: false,
      position: taetPaa,
    }).varsl,
    false,
  );
}

console.log("\n[Logic] run-grænse og aggregering");
{
  const dayStart = cest("2026-08-16T10:00:00");
  const kl12 = cest("2026-08-16T12:00:00");
  const kl14 = cest("2026-08-16T14:00:00");

  check(
    "uden nulstilling starter runnet ved drikkedagen",
    beregnRunStart(dayStart, [{ timestamp: kl12 }]),
    dayStart,
  );
  check(
    "en nulstilling flytter runnets start",
    beregnRunStart(dayStart, [
      { timestamp: kl12, isReset: true },
      { timestamp: kl14 },
    ]),
    kl12,
  );
  check(
    "den SENESTE nulstilling vinder",
    beregnRunStart(dayStart, [
      { timestamp: kl12, isReset: true },
      { timestamp: kl14, isReset: true },
    ]),
    kl14,
  );
  check(
    "en nulstilling før drikkedagen flytter ikke grænsen",
    beregnRunStart(dayStart, [{ timestamp: dayStart - 1000, isReset: true }]),
    dayStart,
  );

  const oel = (multiplier: number, timestamp: number) => ({
    categoryId: "beer",
    variationName: "Tuborg",
    sizeMultiplier: multiplier,
    timestamp,
  });

  const aggregat = byggAggregat([
    oel(1, kl12), // lille
    oel(2, kl12), // stor
    { categoryId: "other", variationName: "Cigaret", timestamp: kl12 },
    { categoryId: "other", variationName: "Run nulstillet", timestamp: kl14, isReset: true },
  ]);

  check("stor øl vejer dobbelt", aggregat.perKategori.beer, 3);
  check("cigaretten tælles i sin kategori", aggregat.perKategori.other, 1);
  check("men IKKE som genstand", aggregat.genstande, 3);
  check("nulstillings-rækken tælles slet ikke", aggregat.perVariant["other::Run nulstillet"], undefined);
  check("variant-nøglen er kategori::variant", variantNoegle("other", "Cigaret"), "other::Cigaret");

  // Fortrydelser bærer negativ vægt og trækker sig selv fra.
  const medFortrydelse = byggAggregat([oel(1, kl12), oel(1, kl12), oel(-1, kl14)]);
  check("fortrydelse trækker fra totalen", medFortrydelse.genstande, 1);
  check(
    "fortrydelse trækker også fra varianten",
    nettoForVariant(medFortrydelse, "beer", "Tuborg"),
    1,
  );
  check(
    "ukendt variant giver 0, ikke undefined",
    nettoForVariant(medFortrydelse, "wine", "Rødvin"),
    0,
  );
}

console.log("\n[Logic] promille (Widmark)");
{
  const start = cest("2026-08-16T20:00:00");
  const TIME = 60 * 60 * 1000;

  const drink = (categoryId: string, multiplier: number, timestamp: number) => ({
    categoryId,
    sizeMultiplier: multiplier,
    timestamp,
  });

  check("lille øl = 12 g alkohol", alkoholGram(drink("beer", 1, start)), 12);
  check("stor øl = 24 g", alkoholGram(drink("beer", 2, start)), 24);
  check("cocktail er stærkere end øl", alkoholGram(drink("cocktail", 1, start)), 16);
  check("cigaret indeholder ingen alkohol", alkoholGram(drink("other", 1, start)), 0);
  // 5 små øl = 60 g. Mand på 80 kg: 60 / (80 × 0,68) = 1,1029…
  const femOel = [1, 2, 3, 4, 5].map(() => drink("beer", 1, start));
  check(
    "5 øl, mand 80 kg, ingen forbrænding endnu",
    beregnPromille(femOel, 80, "male", start),
    1.103,
  );
  // Kvinder har en lavere Widmark-faktor og får derfor en højere promille
  // af samme mængde.
  check(
    "5 øl, kvinde 60 kg",
    beregnPromille(femOel, 60, "female", start),
    1.818,
  );
  check(
    "to timer senere er 0,3 ‰ forbrændt",
    beregnPromille(femOel, 80, "male", start + 2 * TIME),
    0.803,
  );
  check(
    "efter mange timer rammer den 0, ikke minus",
    beregnPromille(femOel, 80, "male", start + 40 * TIME),
    0,
  );
  check("uden vægt kan der ikke regnes", beregnPromille(femOel, 0, "male", start), 0);
  check("uden genstande er promillen 0", beregnPromille([], 80, "male", start), 0);

  // Genstand for genstand. En øl er 12 / (80 × 0,68) = 0,2206 ‰ for en mand på 80.
  const mand = (logs: PromilleLog[], timer: number) =>
    beregnPromille(logs, 80, "male", start + timer * TIME);
  const aften = [0, 0.5, 1, 1.5, 2].map((t) => drink("beer", 1, start + t * TIME));
  const frokost = drink("beer", 1, start - 8 * TIME);
  check("fem øl over to timer", mand(aften, 2), 0.803);
  check("en øl til frokost ændrer ikke aftenen", mand([frokost, ...aften], 2), 0.803);
  check("rækkefølgen af logninger er ligegyldig", mand([...aften, frokost].reverse(), 2), 0.803);
  check("ædru i pausen, men ikke bagefter", mand([frokost], 0), 0);
  check(
    "en cigaret i pausen gør ingen forskel",
    mand([frokost, drink("other", 1, start - TIME), ...aften], 2),
    0.803,
  );

  const fortrudt = { ...drink("beer", 1, start), _id: "a" };
  const modpost = { ...drink("beer", -1, start + TIME), _id: "b", removesLogId: "a" };
  check("en fortrudt øl giver ingen promille", mand([fortrudt, modpost], 1), 0);
  check(
    "en fortrudt øl trækker ikke fra i de andre",
    mand([drink("beer", 1, start + TIME), fortrudt, modpost], 1),
    0.221,
  );
  check(
    "en gammel modpost uden reference går ikke i minus",
    mand([drink("beer", 1, start), drink("beer", -1, start + TIME)], 1),
    0,
  );
  check("et ur, der er bagud, forbrænder ikke baglæns", mand([drink("beer", 1, start)], -1), 0.221);

  // Mellem to svar fra serveren.
  const rund = (tal: number) => Math.round(tal * 1000) / 1000;
  check("to timer efter svaret", rund(promilleNu(0.8, start, start + 2 * TIME)), 0.5);
  check("rammer nul og bliver der", promilleNu(0.2, start, start + 5 * TIME), 0);
  check("et svar uden tidspunkt vises, som det er", promilleNu(0.8, undefined, start), 0.8);
  check("telefonens ur er bagud", promilleNu(0.8, start, start - TIME), 0.8);
  check("ny drikkedag begynder på nul", promilleNu(2.5, start, start + 14 * TIME), 0);
  check(
    "det samme, som serveren ville svare",
    rund(promilleNu(mand(aften, 2), start + 2 * TIME, start + 5 * TIME)),
    mand(aften, 5),
  );

  check("under 0,3 er ædru", beruselsesniveau(0.29).label, "Ædru");
  check("0,3 er let påvirket", beruselsesniveau(0.3).label, "Let påvirket");
  check("0,8 er beruset", beruselsesniveau(0.8).label, "Beruset");
  check("1,5 er meget beruset", beruselsesniveau(1.5).status, "danger");

  check("timer til ædru rundes op", timerTilAedru(1.1), 8);
  check("ædru nu giver 0 timer", timerTilAedru(0), 0);

  check("slået fra → kan ikke regne", kanBeregnePromille({ enabled: false, gender: "male", weight: 80 }), false);
  check("mangler vægt → kan ikke regne", kanBeregnePromille({ enabled: true, gender: "male" }), false);
  check("mangler køn → kan ikke regne", kanBeregnePromille({ enabled: true, weight: 80 }), false);
  check("vægt 0 → kan ikke regne", kanBeregnePromille({ enabled: true, gender: "male", weight: 0 }), false);
  check("udfyldt → kan regne", kanBeregnePromille({ enabled: true, gender: "female", weight: 62 }), true);
  check("ingen indstilling → kan ikke regne", kanBeregnePromille(undefined), false);
}

console.log("\n[Logic] achievements");
{
  const runStart = cest("2026-08-16T10:00:00");
  const tomtAggregat = { genstande: 0, perKategori: {}, perVariant: {} };

  const maalinger = (over: Partial<Maalinger>): Maalinger => ({
    totalRunResets: 0,
    runStart,
    run: tomtAggregat,
    livstid: tomtAggregat,
    sladeshFejlet: 0,
    checkIns: 0,
    aktuelStime: 0,
    natteLogninger: 0,
    dagStart: runStart,
    dag: tomtAggregat,
    haevn: 0,
    falderebet: 0,
    comeback: 0,
    iBeacon: 0,
    ...over,
  });

  // Definitionerne selv.
  check("alle atten achievements er med", ACHIEVEMENTS.length, 18);
  check(
    "intet id bruges to gange",
    new Set(ACHIEVEMENTS.map((a) => a.id)).size,
    ACHIEVEMENTS.length,
  );
  check("Top Donor er manuel", findAchievement("top_donor")?.type, "manual");
  check(
    "Mr. Worldwides tærskel er antallet af kategorier",
    taerskelFor(findAchievement("mr_worldwide")!),
    5,
  );
  check("Obeermas tærskel er 10", taerskelFor(findAchievement("obeerma")!), 10);

  const obeerma = findAchievement("obeerma")!;
  const fullBender = findAchievement("full_bender")!;
  const likeFineWine = findAchievement("like_fine_wine")!;
  const puffMinister = findAchievement("puff_minister")!;
  const feinschmecker = findAchievement("feinschmecker")!;
  const mrWorldwide = findAchievement("mr_worldwide")!;
  const resetConfirmed = findAchievement("reset_confirmed")!;

  // Obeerma måler ØL i runnet — ikke variantnavne, som klienten fejlagtigt
  // gjorde. En stor øl vejer 2.
  check(
    "Obeerma måler kategorien beer i runnet",
    maalFor(obeerma, maalinger({ run: { genstande: 6, perKategori: { beer: 6 }, perVariant: {} } })),
    6,
  );
  // Full Bender har ingen kategori og måler alle genstande.
  check(
    "Full Bender måler alle genstande i runnet",
    maalFor(fullBender, maalinger({ run: { genstande: 21, perKategori: { beer: 12, shot: 9 }, perVariant: {} } })),
    21,
  );
  // Like Fine Wine er livstid, ikke run.
  check(
    "Like Fine Wine måler vin over livstiden",
    maalFor(
      likeFineWine,
      maalinger({
        run: { genstande: 1, perKategori: { wine: 1 }, perVariant: {} },
        livstid: { genstande: 7, perKategori: { wine: 7 }, perVariant: {} },
      }),
    ),
    7,
  );
  check(
    "Puffminister måler cigaretter i runnet",
    maalFor(
      puffMinister,
      maalinger({ run: { genstande: 0, perKategori: { other: 5 }, perVariant: { "other::Cigaret": 5 } } }),
    ),
    5,
  );
  check(
    "Feinschmecker måler én bestemt drink over livstiden",
    maalFor(
      feinschmecker,
      maalinger({
        livstid: {
          genstande: 3,
          perKategori: { cocktail: 3 },
          perVariant: { "cocktail::Vermouth Tonic": 1, "cocktail::Negroni": 2 },
        },
      }),
    ),
    1,
  );
  check(
    "Mr. Worldwide tæller kategorier med mindst én genstand",
    maalFor(
      mrWorldwide,
      maalinger({
        run: {
          genstande: 4,
          perKategori: { beer: 1, cider: 1, wine: 1, cocktail: 1, other: 9 },
          perVariant: {},
        },
      }),
    ),
    4,
  );
  check(
    "Mr. Worldwide er ikke opnået med 4 af 5",
    erOpnaaet(mrWorldwide, 4),
    false,
  );
  check("manuelle opnås aldrig af sig selv", erOpnaaet(findAchievement("top_donor")!, 999), false);

  // --- Oplåsninger --------------------------------------------------------
  const tiOel = maalinger({
    run: { genstande: 10, perKategori: { beer: 10 }, perVariant: {} },
  });

  check(
    "første gang låses Obeerma op",
    beregnOplaasninger(tiOel, {}).map((o) => o.achievementId),
    ["obeerma"],
  );
  check(
    "og runnets start gemmes med",
    beregnOplaasninger(tiOel, {})[0]?.lastRunStart,
    runStart,
  );

  // Samme run igen: ingen ny oplåsning. Det var netop den løkke det gamle
  // repos hasReachedNewMilestone fandtes for at bryde.
  check(
    "samme run låser ikke op igen",
    beregnOplaasninger(tiOel, { obeerma: { count: 1, lastRunStart: runStart } }),
    [],
  );

  // Et nyt run — fx dagen efter, uden at nogen har trykket nulstil.
  const naesteDag = maalinger({
    runStart: runStart + DAY,
    run: { genstande: 10, perKategori: { beer: 10 }, perVariant: {} },
  });
  check(
    "et NYT run låser op igen",
    beregnOplaasninger(naesteDag, {
      obeerma: { count: 1, lastRunStart: runStart },
    }).map((o) => o.nyCount),
    [2],
  );
  // Rækker fra før fase 8 (og fra migreringen) mangler lastRunStart.
  check(
    "en række uden lastRunStart behandles som et nyt run",
    beregnOplaasninger(tiOel, { obeerma: { count: 3 } }).map((o) => o.nyCount),
    [4],
  );

  // Kumulative: nulstillinger med tærskel 3.
  const nulstillinger = (antal: number) => maalinger({ totalRunResets: antal });
  check(
    "3 nulstillinger giver første oplåsning",
    beregnOplaasninger(nulstillinger(3), {}).map((o) => o.nyCount),
    [1],
  );
  check(
    "5 nulstillinger er stadig kun én milepæl",
    beregnOplaasninger(nulstillinger(5), { reset_confirmed: { count: 1 } }),
    [],
  );
  check(
    "6 nulstillinger giver den anden",
    beregnOplaasninger(nulstillinger(6), { reset_confirmed: { count: 1 } }).map(
      (o) => o.nyCount,
    ),
    [2],
  );
  // Springer man flere milepæle på én gang, lander tælleren rigtigt med det
  // samme frem for at stå i kø.
  check(
    "15 nulstillinger fra 1 springer helt op til 5",
    beregnOplaasninger(nulstillinger(15), { reset_confirmed: { count: 1 } }).map(
      (o) => o.nyCount,
    ),
    [5],
  );
  check("kumulative gemmer ikke lastRunStart", beregnOplaasninger(nulstillinger(3), {})[0]?.lastRunStart, undefined);
  check("manuelle låses aldrig op af motoren", beregnOplaasninger(maalinger({}), {}), []);

  // Puklen fra migreringen. Den gamle app talte aldrig vin rigtigt, så en
  // bruger kunne have 32 vine og ingen række — og den FØRSTE oplåsning skal
  // derfor lande på seks milepæle, ikke på 1. Stod der 1, ville den næste
  // logning af hvad som helst låse Like Fine Wine op igen, og brugeren fik
  // en vin-achievement for at drikke en Guinness.
  const vine = (antal: number) =>
    maalinger({
      livstid: { genstande: antal, perKategori: { wine: antal }, perVariant: {} },
    });
  check(
    "32 vine uden række giver alle seks milepæle på én gang",
    beregnOplaasninger(vine(32), {}).map((o) => o.nyCount),
    [6],
  );
  check(
    "og så er der ikke mere i kø",
    beregnOplaasninger(vine(32), { like_fine_wine: { count: 6 } }),
    [],
  );
  check(
    "et run tæller stadig som én oplåsning, uanset hvor langt over",
    beregnOplaasninger(
      maalinger({ run: { genstande: 40, perKategori: { beer: 40 }, perVariant: {} } }),
      {},
    )
      .filter((o) => o.achievementId === "obeerma")
      .map((o) => o.nyCount),
    [1],
  );

  // --- De fire der ikke måler på drinkLogs --------------------------------
  const togDenAldrig = findAchievement("tog_den_aldrig")!;
  const sidsteMandUd = findAchievement("sidste_mand_ud")!;
  const stamgaest = findAchievement("stamgaest")!;
  const ingenHviledag = findAchievement("ingen_hviledag")!;

  check(
    "Han tog den aldrig måler fejlede Sladesh",
    maalFor(togDenAldrig, maalinger({ sladeshFejlet: 3 })),
    3,
  );
  check(
    "og udløses af den første",
    beregnOplaasninger(maalinger({ sladeshFejlet: 1 }), {}).map(
      (o) => o.achievementId,
    ),
    ["tog_den_aldrig"],
  );
  check(
    "men kun én gang — den kan ikke gentages",
    beregnOplaasninger(maalinger({ sladeshFejlet: 9 }), {
      tog_den_aldrig: { count: 1 },
    }),
    [],
  );

  check(
    "Stamgæst måler check ins",
    maalFor(stamgaest, maalinger({ checkIns: 24 })),
    24,
  );
  check("og tærsklen er 25", erOpnaaet(stamgaest, 24), false);
  check("nået ved 25", erOpnaaet(stamgaest, 25), true);

  // Den AKTUELLE stime, ikke den længste. Den længste er et maksimum og kan
  // ikke startes forfra: en bruger med syv i bagagen ville stå på nul for
  // evigt, hvis man trak et nulpunkt fra. At mærket bliver STÅENDE, når den
  // ottende dag udebliver, klares af rækken — den er ikke gentagelig.
  check(
    "Ingen hviledag måler den AKTUELLE stime",
    maalFor(ingenHviledag, maalinger({ aktuelStime: 7 })),
    7,
  );
  check("seks dage er ikke nok", erOpnaaet(ingenHviledag, 6), false);
  check(
    "en optjent stime forsvinder ikke, når stimen brydes",
    beregnOplaasninger(maalinger({ aktuelStime: 1 }), {
      ingen_hviledag: { count: 1 },
    }),
    [],
  );
  // Rækkerne fra den gamle app: et tidspunkt uden et tal er stadig et mærke.
  check("en række med tal tæller tallet", optjentAntal({ count: 3 }), 3);
  check("tidspunkt, men nul: optjent én gang", optjentAntal({ count: 0, unlockedAt: 5 }), 1);
  check("kun sidste gang kendt: også optjent", optjentAntal({ count: 0, lastUnlockedAt: 5 }), 1);
  check("hverken tal eller tidspunkt: ikke optjent", optjentAntal({ count: 0 }), 0);
  check(
    "og den kan ikke optjenes to gange",
    beregnOplaasninger(maalinger({ aktuelStime: 14 }), {
      ingen_hviledag: { count: 1 },
    }),
    [],
  );

  check(
    "Sidste mand ud måler runnets nattelogninger",
    maalFor(sidsteMandUd, maalinger({ natteLogninger: 2 })),
    2,
  );
  check("den er run-baseret", erRunbaseret(sidsteMandUd), true);
  check("de tre andre er ikke", erRunbaseret(stamgaest), false);
  // Et run tæller som ÉN oplåsning, uanset hvor mange genstande der blev
  // logget i vinduet.
  check(
    "to nattelogninger giver stadig kun én",
    beregnOplaasninger(maalinger({ natteLogninger: 2 }), {}).map((o) => o.nyCount),
    [1],
  );
  check(
    "og ikke igen i samme run",
    beregnOplaasninger(maalinger({ natteLogninger: 2 }), {
      sidste_mand_ud: { count: 1, lastRunStart: runStart },
    }),
    [],
  );

  // --- Fremdrift mod den NÆSTE oplåsning ----------------------------------
  const fremdriftFor = (
    id: string,
    maal: Parameters<typeof beregnFremdrift>[0],
    eksisterende: Parameters<typeof beregnFremdrift>[1],
  ) => beregnFremdrift(maal, eksisterende).find((f) => f.achievementId === id);

  check(
    "kumulativ fremdrift trækker de opnåede milepæle fra",
    fremdriftFor("like_fine_wine", vine(32), { like_fine_wine: { count: 6 } })?.current,
    2,
  );
  check(
    "og bjælken er så ikke fyldt",
    fremdriftFor("like_fine_wine", vine(32), { like_fine_wine: { count: 6 } })
      ?.percentage,
    40,
  );
  check(
    "en pukkel til gode vises som fuld, ikke som 27 af 5",
    fremdriftFor("like_fine_wine", vine(32), { like_fine_wine: { count: 1 } })?.current,
    5,
  );
  check(
    "uden nogen oplåsning er fremdriften den rå optælling",
    fremdriftFor("like_fine_wine", vine(3), {})?.current,
    3,
  );
  check(
    "præcis på en milepæl starter forfra",
    fremdriftFor("like_fine_wine", vine(30), { like_fine_wine: { count: 6 } })?.current,
    0,
  );
  // Run-baserede må IKKE trække count fra: den tæller runs gennem tiden, og
  // runnet er allerede startet forfra af sig selv.
  check(
    "run-baseret fremdrift rører ikke count",
    fremdriftFor(
      "obeerma",
      maalinger({ run: { genstande: 3, perKategori: { beer: 3 }, perVariant: {} } }),
      { obeerma: { count: 4 } },
    )?.current,
    3,
  );

  check(
    "resetConfirmed kan gentages",
    resetConfirmed.repeatable,
    true,
  );

  // --- Næste milepæl ------------------------------------------------------
  const taetPaa = maalinger({
    run: { genstande: 9, perKategori: { beer: 9 }, perVariant: {} },
  });
  check(
    "nærmeste milepæl er den med færrest tilbage",
    naesteMilepael(taetPaa, {})?.achievementId,
    "obeerma",
  );
  check("og fremdriften regnes med", naesteMilepael(taetPaa, {})?.percentage, 90);
  check(
    "en opnået milepæl er ikke den næste",
    naesteMilepael(
      maalinger({ run: { genstande: 10, perKategori: { beer: 10 }, perVariant: {} } }),
      {},
    )?.achievementId !== "obeerma",
    true,
  );
}

console.log("\n[Logic] levende stime");
{
  /*
   * `currentDayStreak` opdateres KUN, når nogen logger noget. Den er derfor
   * et efterslæbende tal, og to steder læses den som en tilstand: mærket
   * "Ingen hviledag" og stimestriben på Mig. Uden det her stod en stime på
   * 6, der blev brudt for en uge siden, stadig som 6/7.
   */
  const iDag = cest("2026-08-29T14:00:00");

  check(
    "drukket i dag → stimen står",
    levendeStime({
      now: iDag,
      currentDayStreak: 3,
      lastDrinkDayStart: cest("2026-08-29T10:00:00"),
    }),
    3,
  );
  // I går tæller stadig: dagen er ikke slut, og stimen kan reddes i aften.
  check(
    "drukket i går → stimen lever endnu",
    levendeStime({
      now: iDag,
      currentDayStreak: 3,
      lastDrinkDayStart: cest("2026-08-28T10:00:00"),
    }),
    3,
  );
  // Netop det tilfælde, der blev meldt: sidst logget forrige drikkedag.
  check(
    "sprunget en dag over → brudt",
    levendeStime({
      now: iDag,
      currentDayStreak: 2,
      lastDrinkDayStart: cest("2026-08-27T10:00:00"),
    }),
    0,
  );
  check(
    "en uge siden → brudt",
    levendeStime({
      now: iDag,
      currentDayStreak: 6,
      lastDrinkDayStart: cest("2026-08-22T10:00:00"),
    }),
    0,
  );
  check(
    "ingen stime → nul, uanset hvad",
    levendeStime({ now: iDag, currentDayStreak: 0, lastDrinkDayStart: undefined }),
    0,
  );
  // Et tal uden en dato at efterprøve det mod deler ikke et mærke ud.
  check(
    "stime uden kendt sidste drikkedag → nul",
    levendeStime({ now: iDag, currentDayStreak: 5, lastDrinkDayStart: undefined }),
    0,
  );
}

console.log("\n[Logic] fem achievements om vand, venner og pauser");
{
  const dagStart = cest("2026-08-16T10:00:00");
  const tomt = { genstande: 0, perKategori: {}, perVariant: {} };
  const maal = (over: Partial<Maalinger>): Maalinger => ({
    totalRunResets: 0,
    runStart: dagStart,
    run: tomt,
    livstid: tomt,
    sladeshFejlet: 0,
    checkIns: 0,
    aktuelStime: 0,
    natteLogninger: 0,
    dagStart,
    dag: tomt,
    haevn: 0,
    falderebet: 0,
    comeback: 0,
    iBeacon: 0,
    ...over,
  });
  const ids = (m: Maalinger, har = {}) => beregnOplaasninger(m, har).map((o) => o.achievementId);
  const log = (categoryId: string, variationName: string, sizeMultiplier?: number) => ({
    categoryId,
    variationName,
    sizeMultiplier,
    timestamp: dagStart,
  });
  const vand = log("other", "Vand");
  const sodavand = log("other", "Sodavand");
  const oel = log("beer", "Tuborg");

  // Vandmanden.
  check("fire vand er ikke nok", ids(maal({ run: byggAggregat([vand, vand, vand, vand]) })), []);
  check("fem vand giver Vandmanden", ids(maal({ run: byggAggregat([vand, vand, vand, vand, vand]) })), ["vandmanden"]);

  // Chaufføren.
  check("vand og sodavand tæller sammen", ids(maal({ dag: byggAggregat([vand, sodavand, vand]) })), ["chauffoeren"]);
  check("to er ikke nok", ids(maal({ dag: byggAggregat([vand, sodavand]) })), []);
  check("én øl, og man er ikke chauffør", ids(maal({ dag: byggAggregat([vand, sodavand, vand, oel]) })), []);
  check(
    "en fortrudt øl er en øl, man ikke fik",
    ids(maal({ dag: byggAggregat([vand, oel, log("beer", "Tuborg", -1), vand, vand]) })),
    ["chauffoeren"],
  );
  // Runnet er tomt efter en nulstilling. Aftenen er ikke.
  check(
    "en nulstilling gør ingen til chauffør",
    ids(maal({ run: byggAggregat([vand, vand, vand]), dag: byggAggregat([oel, vand, vand, vand]) })),
    [],
  );

  // Aftenbaseret: igen i morgen, men ikke efter en nulstilling.
  const chauffoer = findAchievement("chauffoeren")!;
  const vandAften = { dag: byggAggregat([vand, vand, vand]) };
  check("Chaufføren er dagbaseret", [erDagbaseret(chauffoer), erRunbaseret(chauffoer)], [true, false]);
  check(
    "samme aften, nyt run: ikke igen",
    ids(maal({ ...vandAften, runStart: dagStart + 3_600_000 }), { chauffoeren: { count: 1, lastRunStart: dagStart } }),
    [],
  );
  check(
    "næste aften: nummer to",
    beregnOplaasninger(maal({ ...vandAften, dagStart: dagStart + 86_400_000 }), {
      chauffoeren: { count: 1, lastRunStart: dagStart },
    }),
    [{ achievementId: "chauffoeren", nyCount: 2, lastRunStart: dagStart + 86_400_000 }],
  );
  check(
    "fremdriften trækker ikke gamle aftener fra",
    beregnFremdrift(maal({ dag: byggAggregat([vand, vand]) }), { chauffoeren: { count: 4 } }).find(
      (f) => f.achievementId === "chauffoeren",
    )?.current,
    2,
  );

  // Hævneren.
  const min = 60_000;
  const sladesh = (senderId: string, recipientId: string, efter: number, afsluttet?: number) => ({
    senderId,
    recipientId,
    createdAt: dagStart + efter * min,
    deadlineAt: dagStart + (efter + 30) * min,
    completedAt: afsluttet === undefined ? undefined : dagStart + afsluttet * min,
  });
  const fikAfBo = sladesh("bo", "mig", 60);
  check("svar til Bo er hævn", taelHaevn([sladesh("mig", "bo", 100)], [fikAfBo], dagStart), 1);
  check("en til Ida er ikke", taelHaevn([sladesh("mig", "ida", 100)], [fikAfBo], dagStart), 0);
  check("den, der sendte først, hævner sig ikke", taelHaevn([sladesh("mig", "bo", 30)], [fikAfBo], dagStart), 0);
  check("gårsdagens er glemt", taelHaevn([sladesh("mig", "bo", 100)], [sladesh("bo", "mig", -60)], dagStart), 0);
  check("Hævneren låses op", ids(maal({ haevn: 1 })), ["haevneren"]);

  // På falderebet. Fristen er 30 minutter efter afsendelsen.
  const fald = (efter: number, afsluttet?: number) =>
    taelFalderebet([sladesh("bo", "mig", efter, afsluttet)], dagStart);
  check("1 minut tilbage tæller", fald(60, 89), 1);
  check("præcis 2 minutter tæller", fald(60, 88), 1);
  check("3 minutter tilbage gør ikke", fald(60, 87), 0);
  check("en, der aldrig blev gennemført, gør ikke", fald(60), 0);
  check("sendt før kl. 10, klaret efter: tæller i dag", fald(-20, 9), 1);
  check("klaret før kl. 10: hører til i går", fald(-40, -11), 0);
  check("På falderebet låses op", ids(maal({ falderebet: 1 })), ["falderebet"]);

  // Comeback.
  check("30 dage er et comeback", erComeback(dagStart, cest("2026-07-17T23:00:00")), true);
  check("29 dage er ikke", erComeback(dagStart, cest("2026-07-18T23:00:00")), false);
  check("kl. 03 hører til aftenen før", erComeback(dagStart, cest("2026-07-18T03:00:00")), true);
  check("ingen tidligere genstand er en debut", erComeback(dagStart, undefined), false);
  check(
    "30 dage hen over vintertid",
    erComeback(cet("2026-11-10T10:00:00"), cest("2026-10-11T22:00:00")),
    true,
  );
  check("Comeback låses op", ids(maal({ comeback: 1 })), ["comeback"]);

  // Stressramt. Én gang pr. aften, også hvis man går ud og ind af den.
  check("Stressramt låses op", ids(maal({ iBeacon: 1 })), ["stressramt"]);
  const har = { stressramt: { count: 1, lastRunStart: dagStart } };
  check("men ikke igen samme aften", ids(maal({ iBeacon: 1 }), har), []);
  check(
    "og igen den næste",
    ids(maal({ iBeacon: 1, dagStart: dagStart + 86_400_000 }), har),
    ["stressramt"],
  );
}

console.log("\n[Logic] achievement-billeder");
{
  /*
   * Peger hver `image` på en fil, der findes?
   *
   * Den eneste test her, der rører disken. Den findes, fordi fejlen ER sket:
   * de fire nye mærker fik stier skrevet FØR billederne fandtes, og da de
   * blev lagt ind, hed den ene `hantogdenaldrig.png`, hvor definitionen
   * sagde `togdenaldrig.png`. Intet fejlede — `<img>` viser bare et brudt
   * ikon, og det opdager man kun ved at åbne hylden på en telefon.
   *
   * TypeScript kan ikke fange det: en sti er en streng, og en fil er en fil.
   * Det her er den billigste måde at binde de to sammen.
   */
  for (const def of ACHIEVEMENTS) {
    // Uden billede viser appen emojien. Mangler begge, er mærket tomt.
    if (def.image === undefined) {
      check(`${def.id}: har en emoji, mens billedet mangler`, def.emoji !== undefined, true);
      continue;
    }
    const sti = `public${def.image}`;
    check(`${def.id}: ${def.image} findes`, existsSync(sti), true);
  }

  /*
   * ... og SVARER FILENDELSEN TIL INDHOLDET?
   *
   * Også den fejl er sket, og den er værre end den manglende fil, fordi
   * intet ser galt ud i repoet: `feinschmecker.png`, `likefinewine.png` og
   * `obeerma.png` var alle tre JPEG-filer med .png på. En fil, der ligger
   * det rigtige sted og hedder det rigtige, men indeholder noget andet.
   *
   * Det gør en forskel, fordi Vercel sætter `Content-Type` efter
   * FILENDELSEN, og vercel.json sætter `X-Content-Type-Options: nosniff` på
   * alt. Browseren får altså at vide, at det er en PNG, og at den ikke må
   * kigge efter — og så kan den nægte at tegne den JPEG, den rent faktisk
   * fik. Om den gør det, afhænger af browseren, og det er præcis dét, der
   * gør fejlen svær at fange: den virker på min maskine.
   *
   * Magiske bytes frem for et bibliotek — tre signaturer er nok her, og de
   * har ikke ændret sig i tredive år.
   */
  const SIGNATURER: Array<{ endelser: string[]; magi: number[] }> = [
    { endelser: ["png"], magi: [0x89, 0x50, 0x4e, 0x47] },
    { endelser: ["jpg", "jpeg"], magi: [0xff, 0xd8, 0xff] },
    { endelser: ["gif"], magi: [0x47, 0x49, 0x46] },
  ];

  for (const def of ACHIEVEMENTS) {
    if (def.image === undefined) continue;
    const sti = `public${def.image}`;
    if (!existsSync(sti)) continue;

    const endelse = def.image.split(".").pop() ?? "";
    const forventet = SIGNATURER.find((s) => s.endelser.includes(endelse));

    // En endelse, testen ikke kender, skal fejle frem for at blive sprunget
    // over. Ellers ville `.webp` snige sig forbi uden at nogen opdagede, at
    // den ikke blev tjekket.
    if (forventet === undefined) {
      check(`${def.id}: kender endelsen .${endelse}`, false, true);
      continue;
    }

    const hoved = [...readFileSync(sti).subarray(0, forventet.magi.length)];
    check(
      `${def.id}: ${def.image} er faktisk .${endelse}`,
      hoved.join(","),
      forventet.magi.join(","),
    );
  }
}

console.log("\n[Logic] drikkedage bagud (historikkens akse)");
{
  check(
    "forrige drikkedag er dagen før kl. 10",
    forrigeDrikkedag(cest("2026-08-16T10:00:00")),
    cest("2026-08-15T10:00:00"),
  );

  // Skiftedøgnene: et fast døgn tilbage ville skride en time.
  check(
    "efterårets 25-timers døgn rammer stadig kl. 10",
    forrigeDrikkedag(cet("2026-10-25T10:00:00")),
    cest("2026-10-24T10:00:00"),
  );
  check(
    "forårets 23-timers døgn rammer stadig kl. 10",
    forrigeDrikkedag(cest("2026-03-29T10:00:00")),
    cet("2026-03-28T10:00:00"),
  );
  // Og at en akse hen over skiftet ikke får to dage i samme kasse.
  check(
    "aksen hen over efterårsskiftet har tre forskellige dage",
    new Set(drikkedageBagud(cet("2026-10-26T12:00:00"), 3)).size,
    3,
  );

  const tre = drikkedageBagud(cest("2026-08-16T14:00:00"), 3);
  check("tre dage, ældste først", tre, [
    cest("2026-08-14T10:00:00"),
    cest("2026-08-15T10:00:00"),
    cest("2026-08-16T10:00:00"),
  ]);
  check(
    "sidste element er dagen man står i",
    tre[tre.length - 1],
    getDrinkDayStart(cest("2026-08-16T14:00:00")),
  );
  // Kl. 03:00 hører til aftenen før — også i historikkens akse.
  check(
    "kl. 03:00 lander i gårsdagens kasse",
    drikkedageBagud(cest("2026-08-16T03:00:00"), 1),
    [cest("2026-08-15T10:00:00")],
  );
}

console.log("\n[Logic] avatar-farver og kategorier");
{
  // Farvelisten er overtaget fra det gamle repos AVATAR_COLORS og bruges nu
  // to steder: som spærre i users.opdaterProfil og som fallback i
  // scoreboardet. Står de to lister ikke ens, får brugere en farve appen
  // ikke kan tegne.
  check("syv avatar-farver", AVATAR_COLORS.length, 7);
  check("navnene er udtrukket i samme raekkefoelge", AVATAR_COLOR_NAMES[0], "sunset");
  check("hver farve har en gradient", AVATAR_COLORS.every((f) => f.gradient.length > 0), true);
  check("kendt farve godtages", isAvatarColor("cosmic"), true);
  check("ukendt farve afvises", isAvatarColor("neon"), false);
  check("tom streng afvises", isAvatarColor(""), false);

  // Vinene fra den gamle app hed noget engelsk.
  check("Red er rødvin", danskVariantnavn("wine", "Red"), "Rødvin");
  check("White er hvidvin", danskVariantnavn("wine", "White wine"), "Hvidvin");
  check("Sparkling er bobler", danskVariantnavn("wine", "Sparkling"), "Bobler");
  check("Rosé er uændret", danskVariantnavn("wine", "Rosé"), "Rosé");
  check("kun vin oversættes", danskVariantnavn("beer", "Red"), "Red");

  // Kataloget over drikkevarianter må kun referere kategorier appen kender.
  // Listen i scripts/migrer.ts skal matche denne.
  check(
    "seks kategorier",
    DRINK_CATEGORIES.map((k) => k.id),
    ["beer", "cider", "wine", "cocktail", "shot", "other"],
  );
}

console.log("\n[Logic] optimistisk stilling");
{
  // Gættet, skærmen viser FØR serveren svarer. Det farlige her er ikke, at
  // tallet er en anelse forkert — serveren retter det inden for et øjeblik —
  // men at RÆKKEFØLGEN afviger fra convex/scoreboard.ts. Så ville rækker
  // hoppe rundt, hver gang svaret landede.
  const nu = cest("2026-08-13T22:00:00");
  const mig = {
    userId: "u1" as ScoreboardRow["userId"],
    name: "Mig",
    avatar: "🍺",
    color: "sunset",
  };

  check("en øl tæller 1", vaegtForGenstand("beer"), 1);
  check("en shot tæller også 1", vaegtForGenstand("shot"), 1);
  // "other" er cigaretter og lignende. De logges, men flytter ikke stillingen.
  check("andet tæller ikke med", vaegtForGenstand("other"), 0);
  check("ukendt kategori tæller ikke med", vaegtForGenstand("ingenting"), 0);

  const tom = medGenstand([], mig, 1, nu);
  check("kommer på listen ved første genstand", tom.length, 1);
  check("med det rigtige antal", tom[0]?.drinksToday, 1);
  check("og markeret som med i dag", tom[0]?.isOnline, true);

  const start: ScoreboardRow[] = [
    { userId: "u2" as ScoreboardRow["userId"], name: "Anden", avatar: "🍷", color: "ocean", drinksToday: 3, streak: 0, lastDrinkAt: nu - 5000, isOnline: true },
    { ...mig, drinksToday: 2, streak: 1, lastDrinkAt: nu - 9000, isOnline: true },
  ];

  const efter = medGenstand(start, mig, 1.5, nu);
  check("egen række tæller op", efter.find((r) => r.userId === mig.userId)?.drinksToday, 3.5);
  check("og overhaler", efter[0]?.userId, mig.userId);
  check("andres rækker røres ikke", efter.find((r) => r.userId === "u2")?.drinksToday, 3);

  // Ved lige antal vinder den, der drak TIDLIGST — samme tie-breaker som
  // serveren. Her ender begge på 3, og u2's seneste er ældst.
  const lige = medGenstand(start, mig, 1, nu);
  check("lige antal: tidligste først", lige[0]?.userId, "u2");

  const fortrudt = udenGenstand(efter, mig.userId, 1.5);
  check("fortryd trækker fra igen", fortrudt.find((r) => r.userId === mig.userId)?.drinksToday, 2);
  check("og sorterer tilbage", fortrudt[0]?.userId, "u2");

  // Halve genstande må ikke give 3.0000000000000004 på skærmen.
  check("ingen flydende-komma-støj", medGenstand(start, mig, 1.5, nu)[0]?.drinksToday, 3.5);
  // Kan ikke gå i minus, uanset hvad der bliver trukket fra.
  check("aldrig negativ", udenGenstand(start, mig.userId, 99).find((r) => r.userId === mig.userId)?.drinksToday, 0);
}

console.log("\n[Logic] tastaturets op og ned");
{
  /*
   * Den her blev skrevet, EFTER at bundklyngen paa en iPhone laa 60 px for
   * hoejt, og efter to forkerte gaet paa hvorfor. Beslutningen er lille, men
   * den har fire ting at holde styr paa — to maalemodeller, en taerskel, en
   * tilstand og en rotation — og det var netop dét, der gjorde den svaer.
   *
   * IPHONE er skaermen fra maalingen: 393 x 852 CSS px.
   */
  const start = { fuld: 852, bredde: 393, varOppe: false };

  // Browseren FOELGER `resizes-content`: innerHeight skrumper selv, og
  // `daekket` bliver ~0. Det er den, iOS 17+ og Android goer.
  const oppeKrympet = tastaturskifte(start, { hoejde: 516, bredde: 393, daekket: 0 });
  check("krympet viewport laeses som tastatur", oppeKrympet.varOppe, true);
  check("og slipper ikke feltet, mens man skriver", oppeKrympet.slip, false);
  check("den fulde hoejde huskes", oppeKrympet.fuld, 852);

  const nedeIgen = tastaturskifte(oppeKrympet, { hoejde: 852, bredde: 393, daekket: 0 });
  check("tastaturet vaek slipper feltet", nedeIgen.slip, true);
  check("og tilstanden nulstilles", nedeIgen.varOppe, false);

  // Kun ved OVERGANGEN. Ellers ville hvert eneste maal med tastaturet nede
  // rive fokus ud af det felt, man lige har trykket paa.
  const stadigNede = tastaturskifte(nedeIgen, { hoejde: 852, bredde: 393, daekket: 0 });
  check("men kun én gang", stadigNede.slip, false);

  // Browseren foelger IKKE `resizes-content`: innerHeight staar stille, og
  // forskellen dukker op i `daekket` i stedet. AEldre iOS.
  const oppeDaekket = tastaturskifte(start, { hoejde: 852, bredde: 393, daekket: 336 });
  check("daekket viewport laeses ogsaa som tastatur", oppeDaekket.varOppe, true);
  check(
    "og slipper ogsaa naar det forsvinder",
    tastaturskifte(oppeDaekket, { hoejde: 852, bredde: 393, daekket: 0 }).slip,
    true,
  );

  /*
   * TILBEHOERSBJAELKEN ALENE ER IKKE ET TASTATUR.
   *
   * Det er hele grunden til, at der er en taerskel. En iPad med fysisk
   * tastatur viser kun bjaelken — ~55 px — og ville ellers faa feltet
   * sluppet under en, der sidder og skriver.
   */
  const kunBjaelke = tastaturskifte(start, { hoejde: 797, bredde: 393, daekket: 0 });
  check("55 px bjaelke er ikke et tastatur", kunBjaelke.varOppe, false);
  check("og river ikke fokus ud", kunBjaelke.slip, false);
  check(
    "heller ikke naar den forsvinder igen",
    tastaturskifte(kunBjaelke, { hoejde: 852, bredde: 393, daekket: 0 }).slip,
    false,
  );

  /*
   * ROTATION er ikke et tastatur. Landskab er lavere end portraet, og uden
   * den her ville skiftet blive laest som et tastatur, der kom op og aldrig
   * gik ned igen.
   */
  const drejet = tastaturskifte(start, { hoejde: 393, bredde: 852, daekket: 0 });
  check("rotation laeses ikke som tastatur", drejet.varOppe, false);
  check("og den fulde hoejde tages forfra", drejet.fuld, 393);
  check("uden at rive fokus ud", drejet.slip, false);

  // Aabner appen MENS tastaturet er oppe, er den foerste maaling allerede
  // lav. Den maa ikke give et falsk slip — kun et forsigtigt "ved ikke".
  const startMedTastatur = { fuld: 0, bredde: 0, varOppe: false };
  const foersteMaal = tastaturskifte(startMedTastatur, {
    hoejde: 516,
    bredde: 393,
    daekket: 0,
  });
  check("foerste maal med tastatur oppe slipper intet", foersteMaal.slip, false);
}

{
  console.log("\n-- Hjemmeskaermopfordringen --");

  /*
   * PLATFORMEN. Vi spoerger ikke om browser eller version, kun om hvilken
   * vejledning der passer — og der findes praecis tre svar.
   */
  const iPhone =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15";
  const iPadOS =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
  const mac = iPadOS;
  const pixel =
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126";

  check(
    "iPhone er ios",
    bestemPlatform({ userAgent: iPhone, maxTouchPoints: 5 }),
    "ios",
  );
  /*
   * iPadOS LYVER og melder sig som Macintosh. Uden beroeringstjekket
   * ville hver eneste iPad faa "anden" og aldrig hoere om
   * hjemmeskaermen — og det er praecis de enheder, hvor Web Push kraever
   * den.
   */
  check(
    "iPad melder sig som Mac og fanges paa beroeringen",
    bestemPlatform({ userAgent: iPadOS, maxTouchPoints: 5 }),
    "ios",
  );
  check(
    "en rigtig Mac har ingen beroeringsskaerm",
    bestemPlatform({ userAgent: mac, maxTouchPoints: 0 }),
    "anden",
  );
  check(
    "Android er android",
    bestemPlatform({ userAgent: pixel, maxTouchPoints: 5 }),
    "android",
  );
  check(
    "alt andet er anden",
    bestemPlatform({
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126",
      maxTouchPoints: 0,
    }),
    "anden",
  );

  const grund = {
    installeret: false,
    platform: "ios" as const,
    lukket: false,
    aabninger: AABNINGER_FOER_OPFORDRING,
  };
  check("anden aabning paa en iPhone opfordrer", boerOpfordre(grund), true);

  /*
   * IKKE FOERSTE GANG. En, der lige har oprettet sig, ved endnu ikke,
   * hvad appen er, og en app der beder om plads paa hjemmeskaermen foer
   * den har vist noget, opfoerer sig som en reklame.
   */
  check(
    "foerste aabning gor ikke",
    boerOpfordre({ ...grund, aabninger: 1 }),
    false,
  );
  check(
    "uden lagring (0 aabninger) spoerges der ikke",
    boerOpfordre({ ...grund, aabninger: 0 }),
    false,
  );
  check(
    "og senere aabninger gor stadig",
    boerOpfordre({ ...grund, aabninger: 47 }),
    true,
  );

  // Den vigtigste: naar den VIRKER, forsvinder den af sig selv.
  check(
    "er appen installeret, opfordres der aldrig",
    boerOpfordre({ ...grund, installeret: true, aabninger: 99 }),
    false,
  );
  check("et nej er et nej", boerOpfordre({ ...grund, lukket: true }), false);
  check(
    "paa en computer er der ingen hjemmeskaerm at tale om",
    boerOpfordre({ ...grund, platform: "anden" }),
    false,
  );
  check(
    "Android spoerges paa samme vilkaar",
    boerOpfordre({ ...grund, platform: "android" }),
    true,
  );

  /*
   * VEJLEDNINGEN skal findes for begge de platforme, der kan faa
   * bjaelken. En tom vejledning bag en knap, der siger "Vis hvordan", er
   * vaerre end ingen knap.
   */
  check("ios har trin", hjemmeskaermtrin("ios").length > 0, true);
  check("android har trin", hjemmeskaermtrin("android").length > 0, true);
  check("anden har ingen — den faar heller ingen bjaelke", hjemmeskaermtrin("anden"), []);
  check("ios har grunde", hjemmeskaermgrunde("ios").length > 0, true);
  check("android har grunde", hjemmeskaermgrunde("android").length > 0, true);

  /*
   * Paa iPhone er notifikationer ikke en fordel ved hjemmeskaermen — det
   * er den ENESTE vej til dem. Derfor staar de foerst dér og ikke paa
   * Android, hvor push ogsaa virker i en fane.
   */
  check(
    "notifikationsargumentet staar foerst paa ios",
    hjemmeskaermgrunde("ios")[0]?.includes("Notifikationer"),
    true,
  );
  check(
    "men ikke paa android",
    hjemmeskaermgrunde("android")[0]?.includes("Notifikationer"),
    false,
  );

  // `key` paa listerne er selve linjen. To ens linjer ville give React to
  // ens noegler i samme liste.
  for (const platform of ["ios", "android"] as const) {
    check(
      `${platform}: ingen gentagne trin`,
      new Set(hjemmeskaermtrin(platform)).size,
      hjemmeskaermtrin(platform).length,
    );
    check(
      `${platform}: ingen gentagne grunde`,
      new Set(hjemmeskaermgrunde(platform)).size,
      hjemmeskaermgrunde(platform).length,
    );
  }
}

console.log("\n[Logic] Kanalens udsigt til en Sladesh");
{
  const grund = {
    kanalNavn: "Drengene",
    afsenderNavn: "Anders",
    modtagerNavn: "Mathias",
  };

  check(
    "titlen er Kanalens navn, ikke appens",
    sladeshKanalVarsling({ ...grund, begivenhed: "sendt" }).titel,
    "Drengene",
  );

  /*
   * BEGGE NAVNE i "sendt". Resten af Kanalen skal vide baade hvem der
   * sendte og hvem der fik — én af delene er et rygte.
   */
  const sendt = sladeshKanalVarsling({ ...grund, begivenhed: "sendt" }).tekst;
  check("sendt naevner afsenderen", sendt.includes("Anders"), true);
  check("sendt naevner modtageren", sendt.includes("Mathias"), true);

  /*
   * DE TRE OEVRIGE handler om modtageren alene. Det er hende, der er i
   * gang, klarer den eller giver op — afsenderen har gjort sit.
   */
  for (const begivenhed of ["igang", "completed", "failed", "expired"] as const) {
    const tekst = sladeshKanalVarsling({ ...grund, begivenhed }).tekst;
    check(`${begivenhed} naevner modtageren`, tekst.includes("Mathias"), true);
    check(`${begivenhed} er ikke tom`, tekst.trim().length > 0, true);
  }

  // ALLE FEM skal sige noget forskelligt. To ens tekster ville betyde, at
  // Kanalen ikke kunne se forskel paa "er i gang" og "klarede den" — og
  // med den faelles tag ville den ene erstatte den anden usynligt.
  const alle = (["sendt", "igang", "completed", "failed", "expired"] as const).map(
    (begivenhed) => sladeshKanalVarsling({ ...grund, begivenhed }).tekst,
  );
  check("fem forskellige tekster", new Set(alle).size, 5);

  // Udloebet naevner fristen, og minuttallet regnes — saa en aendret frist
  // ikke efterlader en tekst, der lover noget andet.
  check(
    "udloebet naevner fristen i minutter",
    sladeshKanalVarsling({ ...grund, begivenhed: "expired" }).tekst.includes(
      `${Math.round(SLADESH_TIME_LIMIT_MS / 60000)} minutter`,
    ),
    true,
  );

  check(
    "tomme navne falder tilbage",
    sladeshKanalVarsling({
      kanalNavn: "   ",
      afsenderNavn: "  ",
      modtagerNavn: "",
      begivenhed: "sendt",
    }),
    { titel: "Kanalen", tekst: "\u{1F37A} Nogen har sladeshet Nogen" },
  );

  /*
   * DEN FAELLES TAG er hele grunden til, at tre oejeblikke ikke bliver til
   * tre notifikationer. Gik den paa begivenheden i stedet for paa
   * udfordringen, ville de stable — og en aften med fem Sladesh ville give
   * femten beskeder til alle.
   */
  check("taggen er per udfordring", sladeshKanaltag("abc123"), "sladesh-kanal-abc123");
  check(
    "to udfordringer faar hver sin",
    sladeshKanaltag("abc") === sladeshKanaltag("def"),
    false,
  );
}

console.log("\n[Logic] Den vaadeste aften");
{
  // Drikkedagen gaar 10 -> 10. Kl. 03 hoerer til aftenen foer.
  const log = (iso: string, ekstra: Record<string, unknown> = {}) => ({
    categoryId: "beer",
    variationName: "Tuborg",
    timestamp: cest(iso),
    ...ekstra,
  });

  check("ingen logninger giver ingen rekord", bedsteDrikkedag([]), undefined);

  /*
   * TO AFTENER. Den 13. har tre (heraf én kl. 02 natten til den 14., som
   * stadig hoerer til den 13.), den 15. har to. Rekorden er den 13.
   */
  const toAftener = [
    log("2026-08-13T21:00:00"),
    log("2026-08-13T23:00:00"),
    log("2026-08-14T02:00:00"),
    log("2026-08-15T22:00:00"),
    log("2026-08-15T23:00:00"),
  ];
  const bedste = bedsteDrikkedag(toAftener);
  check("rekorden er tre", bedste?.genstande, 3);
  check(
    "og den ligger paa den 13.",
    bedste?.dayStart,
    getDrinkDayStart(cest("2026-08-13T21:00:00")),
  );

  /*
   * NATTEN TAELLER MED I AFTENEN FOER. Uden den regel ville kl. 02-logningen
   * ovenfor have vaeret sin egen dag, og rekorden var blevet to — delt
   * mellem to dage, praecis som enhver god aften ville blive.
   */
  check(
    "kl. 02 hoerer til aftenen foer",
    getDrinkDayStart(cest("2026-08-14T02:00:00")),
    getDrinkDayStart(cest("2026-08-13T21:00:00")),
  );

  // NULSTILLINGER og IKKE-DRIKKEVARER taeller ikke — samme regel som
  // historikken og stillingen.
  check(
    "en nulstilling taeller ikke",
    bedsteDrikkedag([
      log("2026-08-13T21:00:00"),
      log("2026-08-13T22:00:00", { isReset: true }),
    ])?.genstande,
    1,
  );
  check(
    "cigaretter taeller ikke",
    bedsteDrikkedag([
      log("2026-08-13T21:00:00"),
      log("2026-08-13T22:00:00", { categoryId: "other" }),
    ])?.genstande,
    1,
  );
  check(
    "en aften med kun cigaretter er ingen rekord",
    bedsteDrikkedag([log("2026-08-13T21:00:00", { categoryId: "other" })]),
    undefined,
  );

  /*
   * FORTRYDELSER TRAEKKER FRA. `removeDrink` skriver en modpost med negativ
   * `sizeMultiplier`, og rekorden skal kunne GAA NED igen — det er hele
   * grunden til, at tallet regnes frem for at ligge som et felt paa
   * brugeren.
   */
  check(
    "en fortrydelse traekker sig selv fra",
    bedsteDrikkedag([
      log("2026-08-13T21:00:00"),
      log("2026-08-13T21:30:00"),
      log("2026-08-13T21:31:00", { sizeMultiplier: -1 }),
      log("2026-08-15T22:00:00"),
    ]),
    { dayStart: getDrinkDayStart(cest("2026-08-13T21:00:00")), genstande: 1 },
  );
  check(
    "en aften, der er taget helt tilbage, er ingen rekord",
    bedsteDrikkedag([
      log("2026-08-13T21:00:00"),
      log("2026-08-13T21:31:00", { sizeMultiplier: -1 }),
    ]),
    undefined,
  );

  // VAEGTEDE historiske raekker: foer stoerrelserne blev fjernet taalte en
  // Stor 2,0. De raekker ligger der stadig — se bevidst undtagelse 2.
  check(
    "gamle stoerrelser taeller med deres egen vaegt",
    bedsteDrikkedag([
      log("2026-08-13T21:00:00", { sizeMultiplier: 2 }),
      log("2026-08-13T22:00:00", { sizeMultiplier: 1.5 }),
    ])?.genstande,
    3.5,
  );
  // Og flydende-komma-stoej rundes vaek, praecis som i historikken.
  check(
    "ingen 3.0000000000000004",
    bedsteDrikkedag([
      log("2026-08-13T21:00:00", { sizeMultiplier: 0.1 }),
      log("2026-08-13T22:00:00", { sizeMultiplier: 0.2 }),
    ])?.genstande,
    0.3,
  );

  // STAAR TO AFTENER LIGE, vinder den AELDSTE. Rekorden blev sat dengang.
  const uafgjort = bedsteDrikkedag([
    log("2026-08-13T21:00:00"),
    log("2026-08-15T22:00:00"),
  ]);
  check(
    "uafgjort gaar til den aeldste",
    uafgjort?.dayStart,
    getDrinkDayStart(cest("2026-08-13T21:00:00")),
  );
}

console.log(
  `\n[Logic] ${passed} passerede, ${failed} fejlede\n`,
);
if (failed > 0) process.exit(1);
