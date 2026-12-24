import { getDrinkDayStart, isDrinkCategory } from "./constants";

/**
 * Promille efter Widmark.
 *
 * Overtaget fra det gamle repos src/services/promilleService.ts, som allerede
 * regnede rigtigt — det var kun SCOREBOARDET der brugte en pladsholder
 * (`genstande × 0,18`, fra useLeaderboard.ts). Denne fase kobler den rigtige
 * beregning på begge steder.
 *
 *   én genstand lægger    alkoholgram / (vægt_kg × r)    oven i
 *   hver time trækker     β                              fra, men aldrig under 0
 *
 *   r = Widmark-faktor (0,68 for mænd, 0,55 for kvinder)
 *   β = forbrændingshastighed, 0,15 ‰ i timen
 *
 * ## Genstand for genstand, og ikke én samlet udregning
 *
 * Det gamle repo tog al alkoholen på én gang og trak β fra for hver time siden
 * dagens FØRSTE genstand. Det passer kun, hvis man drikker uden pause. Én øl til
 * frokost og fem om aftenen gav 0,00 ‰, fordi der blev forbrændt i otte timer,
 * hvor der ikke var noget at forbrænde. Nu falder promillen mellem genstandene
 * og standser ved nul.
 *
 * Ingen import fra `_generated`, så beregningen kan afprøves af
 * scripts/logic-test.ts uden et deployment.
 *
 * NB: dette er et ESTIMAT til underholdning. Widmark tager ikke højde for
 * mavesæk, optagelsestid eller individuel forbrænding, og resultatet må ikke
 * bruges til at afgøre om nogen kan køre bil.
 */

/** Widmark-fordelingsfaktorer. */
export const WIDMARK_MAND = 0.68;
export const WIDMARK_KVINDE = 0.55;

/** Forbrænding i ‰ per time. */
export const FORBRAENDING_PER_TIME = 0.15;

/**
 * Gram ren alkohol i én "lille" (1×) enhed af hver kategori.
 *
 * Et shot er langt stærkere end en øl, så ét fladt tal for alting rammer helt
 * ved siden af. Tallene er danske standardserveringer, uændrede fra det gamle
 * repo:
 *
 *   Øl:       33cl × 4,6 % → 33 × 0,046 × 0,789 ≈ 12,0 g
 *   Cider:    33cl × 4,5 % → ≈ 11,7 g            → 12 g
 *   Vin:      12cl × 12 %  → 12 × 0,12 × 0,789 ≈ 11,4 g → 12 g (ét glas)
 *   Cocktail: ~6cl spiritus × 37,5 % → ≈ 17,8 g  → 16 g
 *   Shot:     4cl × 38 %   → 4 × 0,38 × 0,789  ≈ 12,0 g → 12 g
 *
 * `sizeMultiplier` (1,0 lille / 1,5 mellem / 2,0 stor) skalerer derefter, så
 * en 50cl øl tæller som 1,5 enheder.
 */
export const GRAM_PER_KATEGORI: Record<string, number> = {
  beer: 12,
  cider: 12,
  wine: 12,
  cocktail: 16,
  shot: 12,
};

/** Fallback for en kategori vi ikke kender gramtallet for. */
export const GRAM_STANDARD = 12;

export type Koen = "male" | "female";

/** Den delmængde af en drinkLogs-række beregningen har brug for. */
export type PromilleLog = {
  categoryId: string;
  sizeMultiplier?: number;
  timestamp: number;
  /** De to binder en fortrydelse sammen med det, den fortryder. */
  _id?: string;
  removesLogId?: string;
};

/**
 * Gram ren alkohol i én logning. Negativ for en fortrydelse, nul for det, der
 * ikke er en drikkevare.
 */
export function alkoholGram(log: PromilleLog): number {
  if (!isDrinkCategory(log.categoryId)) return 0;
  const gram = GRAM_PER_KATEGORI[log.categoryId] ?? GRAM_STANDARD;
  return gram * (log.sizeMultiplier ?? 1);
}

/**
 * Logningerne uden dem, der er fortrudt, ældste først.
 *
 * Både genstanden og dens modpost skal væk. Blev modposten bare trukket fra på
 * sit eget tidspunkt, ville den trække MERE fra, end der var tilbage af den øl,
 * den fortryder, hvis der var gået en time imellem.
 *
 * Modposter fra den gamle app mangler `removesLogId`. De bliver stående og
 * trækker fra, når de kommer.
 */
function gaeldende(logs: readonly PromilleLog[]): PromilleLog[] {
  const fortrudte = new Set(logs.map((log) => log.removesLogId));
  return logs
    .filter(
      (log) =>
        log.removesLogId === undefined &&
        (log._id === undefined || !fortrudte.has(log._id)),
    )
    .sort((a, b) => a.timestamp - b.timestamp);
}

/** Det, der er tilbage af `promille` efter så mange millisekunder. */
function forbraendt(promille: number, ms: number): number {
  const timer = Math.max(0, ms) / (60 * 60 * 1000);
  return Math.max(0, promille - FORBRAENDING_PER_TIME * timer);
}

/**
 * Promille i ‰. Aldrig under 0.
 *
 * `logs` skal være det aktuelle runs logninger — se `beregnRunStart` i
 * convex/drinkRules.ts. Er vægten ukendt eller nul, kan der ikke regnes, og
 * svaret er 0.
 */
export function beregnPromille(
  logs: readonly PromilleLog[],
  vaegt: number,
  koen: Koen,
  now: number,
): number {
  if (!Number.isFinite(vaegt) || vaegt <= 0) return 0;

  const faktor = koen === "male" ? WIDMARK_MAND : WIDMARK_KVINDE;

  let promille = 0;
  let sidst: number | undefined;
  for (const log of gaeldende(logs)) {
    const gram = alkoholGram(log);
    if (gram === 0) continue;
    if (sidst !== undefined) {
      promille = forbraendt(promille, log.timestamp - sidst);
    }
    promille = Math.max(0, promille + gram / (vaegt * faktor));
    sidst = log.timestamp;
  }
  if (sidst === undefined) return 0;

  return Math.round(forbraendt(promille, now - sidst) * 1000) / 1000;
}

/**
 * Hvad er promillen NU, når serveren regnede den ud `beregnetAt`?
 *
 * Convex kører kun en query igen, når dens data ændrer sig, og ikke fordi tiden
 * går. Uden det her stod promillen stille, til man loggede den næste genstand.
 * Der er ikke drukket noget siden, for så var der kommet et nyt svar. Det eneste,
 * der er sket, er altså forbrænding.
 *
 * Er drikkedagen skiftet imens, er det et nyt run, og det begynder på nul, som
 * serveren også ville sige.
 */
export function promilleNu(
  promille: number,
  beregnetAt: number | undefined,
  now: number,
): number {
  if (beregnetAt === undefined) return promille;
  if (getDrinkDayStart(now) > getDrinkDayStart(beregnetAt)) return 0;
  return forbraendt(promille, now - beregnetAt);
}

export type Beruselsesniveau = {
  label: string;
  status: "online" | "warning" | "danger";
};

/** Menneskelig etiket. Teksterne er ordret fra det gamle repo. */
export function beruselsesniveau(promille: number): Beruselsesniveau {
  if (promille < 0.3) return { label: "Ædru", status: "online" };
  if (promille < 0.8) return { label: "Let påvirket", status: "warning" };
  if (promille < 1.5) return { label: "Beruset", status: "warning" };
  return { label: "Meget beruset", status: "danger" };
}

/** Timer til promillen rammer 0, rundet op. */
export function timerTilAedru(promille: number): number {
  if (promille <= 0) return 0;
  return Math.ceil(promille / FORBRAENDING_PER_TIME);
}

/**
 * Kan der overhovedet regnes promille for denne bruger?
 *
 * Kræver at brugeren selv har slået det til OG har udfyldt vægt og køn.
 * Uden begge dele viser vi ingenting frem for et gættet tal — se
 * convex/scoreboard.ts.
 */
export function kanBeregnePromille(indstilling: {
  enabled: boolean;
  gender?: string;
  weight?: number;
} | undefined): indstilling is { enabled: true; gender: Koen; weight: number } {
  if (indstilling === undefined) return false;
  if (!indstilling.enabled) return false;
  if (indstilling.gender !== "male" && indstilling.gender !== "female") return false;
  return typeof indstilling.weight === "number" && indstilling.weight > 0;
}
