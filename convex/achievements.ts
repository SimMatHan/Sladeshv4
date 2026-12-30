import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import {
  ACHIEVEMENTS,
  beregnFremdrift,
  beregnOplaasninger,
  erComeback,
  findAchievement,
  naesteMilepael,
  optjentAntal,
  NATTETIMER,
  taelFalderebet,
  taelHaevn,
  type Achievement,
  type EksisterendeRaekke,
  type Fremdrift,
  type Maalinger,
} from "./achievementRules";
import { erInde } from "./beacons";
import { getDrinkDayStart, isDrinkCategory, localWallClock } from "./constants";
import { beregnRunStart, byggAggregat, type LogLite } from "./drinkRules";
import { SLADESH_TIME_LIMIT_MS } from "./sladeshRules";
import { levendeStime } from "./streaks";
import { requireAdmin, requireCanViewUser, requireCurrentUser } from "./identity";

/**
 * Achievement-motoren.
 *
 * Reglerne bor i convex/achievementRules.ts; her hentes tallene fra
 * `drinkLogs`, og oplåsningerne skrives til tabellen `achievements`.
 *
 * Motoren kører SERVERSIDE i samme transaktion som logningen. I det gamle
 * repo lå den i en React-context, som kørte 300 ms efter at brugerdokumentet
 * havde ændret sig — havde man appen lukket, skete der ingenting, og to faner
 * kunne låse den samme achievement op to gange.
 */

/**
 * De kategorier der skal tælles op over hele livstiden.
 *
 * Udledt af definitionerne, så der kun laves de indeks-opslag der faktisk
 * bruges — i dag `wine` (Like Fine Wine) og `cocktail` (Feinschmecker) — i
 * stedet for at læse hver eneste logning brugeren nogensinde har lavet.
 */
const LIVSTIDS_KATEGORIER: readonly string[] = [
  ...new Set(
    ACHIEVEMENTS.filter(
      (def) => def.type === "total_drinks" || def.type === "specific_drink_count",
    )
      .map((def) => def.categoryId)
      .filter((kategori): kategori is string => kategori !== undefined),
  ),
];

/**
 * Sandt hvis en livstids-definition mangler kategori og derfor kræver ALLE
 * brugerens logninger. Ingen gør det i dag; tjekket står her, så en fremtidig
 * definition ikke stille og roligt får målt 0.
 */
const KRAEVER_FULD_LIVSTID = ACHIEVEMENTS.some(
  (def) =>
    (def.type === "total_drinks" || def.type === "specific_drink_count") &&
    def.categoryId === undefined,
);

/** Så langt tilbage i logningerne leder `forrigeGenstand` højst. */
const FORRIGE_LOFT = 200;

/**
 * Hvornår fik brugeren sidst en genstand FØR i dag?
 *
 * `users.lastDrinkAt` kan ikke bruges: `logDrink` har allerede flyttet den til
 * nu, når motoren kører.
 *
 * Læses bagfra og standser ved den første, så det er som regel én række. Vand og
 * cigaretter springes over, og det samme gør en fortrudt genstand: modposten
 * kommer først, når man læser bagfra, og peger på den, der ikke tæller. Loftet
 * er for den, der har logget vand i årevis. Så findes der ikke noget svar, og så
 * er det ikke et comeback.
 */
async function forrigeGenstand(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  dayStart: number,
): Promise<number | undefined> {
  const fortrudte = new Set<Id<"drinkLogs">>();
  let laest = 0;

  for await (const log of ctx.db
    .query("drinkLogs")
    .withIndex("by_user_and_timestamp", (q) =>
      q.eq("userId", userId).lt("timestamp", dayStart),
    )
    .order("desc")) {
    if (++laest > FORRIGE_LOFT) return undefined;
    if (log.removesLogId !== undefined) fortrudte.add(log.removesLogId);
    if (log.isReset === true || !isDrinkCategory(log.categoryId)) continue;
    // Modposter fra den gamle app mangler `removesLogId` og kendes på vægten.
    if ((log.sizeMultiplier ?? 1) <= 0 || fortrudte.has(log._id)) continue;
    return log.timestamp;
  }
  return undefined;
}

/**
 * Henter alt motoren skal måle på.
 *
 * Indekserede opslag: dagens logninger via `by_user_and_timestamp`,
 * livstidstallene via `by_user_and_category` for de få kategorier der bruges, og
 * dagens Sladesh begge veje. Der er højst en håndfuld af dem på en aften.
 */
export async function hentMaalinger(
  ctx: QueryCtx | MutationCtx,
  user: Doc<"users">,
  now: number,
): Promise<Maalinger> {
  const dayStart = getDrinkDayStart(now);

  // Hele drikkedagen hentes, fordi runnets start først kan udledes af
  // nulstillings-rækkerne i den.
  const dagensLogs = await ctx.db
    .query("drinkLogs")
    .withIndex("by_user_and_timestamp", (q) =>
      q.eq("userId", user._id).gte("timestamp", dayStart),
    )
    .collect();

  const runStart = beregnRunStart(dayStart, dagensLogs);
  const runLogs = dagensLogs.filter((log) => log.timestamp >= runStart);

  const livstidsLogs: LogLite[] = [];
  if (KRAEVER_FULD_LIVSTID) {
    livstidsLogs.push(
      ...(await ctx.db
        .query("drinkLogs")
        .withIndex("by_user", (q) => q.eq("userId", user._id))
        .collect()),
    );
  } else {
    for (const kategori of LIVSTIDS_KATEGORIER) {
      livstidsLogs.push(
        ...(await ctx.db
          .query("drinkLogs")
          .withIndex("by_user_and_category", (q) =>
            q.eq("userId", user._id).eq("categoryId", kategori),
          )
          .collect()),
      );
    }
  }

  // Nattetimerne tælles på RUNNETS logninger, ikke på livstiden. Et opslag
  // over hver logning brugeren nogensinde har lavet, for at afgøre om én af
  // dem faldt mellem fire og seks, ville koste hele historikken ved hver
  // eneste genstand — og achievementet er run-baseret netop for at slippe
  // for det.
  //
  // `localWallClock` og ikke `new Date(...).getHours()`: Convex kører i UTC,
  // og kl. 04 dansk tid er kl. 02 eller 03 UTC alt efter årstid. Samme
  // funktion som drikkedagens grænse bruger.
  const natteLogninger = runLogs.filter((log) => {
    if (log.isReset === true) return false;
    const time = localWallClock(log.timestamp).hour;
    return time >= NATTETIMER.fra && time < NATTETIMER.til;
  }).length;

  const dag = byggAggregat(dagensLogs);

  const sendte = await ctx.db
    .query("sladeshChallenges")
    .withIndex("by_sender_and_created_at", (q) =>
      q.eq("senderId", user._id).gte("createdAt", dayStart),
    )
    .collect();
  // En hel frist længere tilbage: en Sladesh fra lige før kl. 10 kan være
  // gennemført i dag.
  const modtagne = await ctx.db
    .query("sladeshChallenges")
    .withIndex("by_recipient_and_created_at", (q) =>
      q
        .eq("recipientId", user._id)
        .gte("createdAt", dayStart - SLADESH_TIME_LIMIT_MS),
    )
    .collect();

  // Uden en genstand i dag er man ikke kommet tilbage endnu, og så er der ingen
  // grund til at slå den forrige op.
  const comeback =
    dag.genstande > 0 &&
    erComeback(dayStart, await forrigeGenstand(ctx, user._id, dayStart));

  return {
    totalRunResets: user.totalRunResets ?? 0,
    runStart,
    dagStart: dayStart,
    dag,
    haevn: taelHaevn(sendte, modtagne, dayStart),
    falderebet: taelFalderebet(modtagne, dayStart),
    comeback: comeback ? 1 : 0,
    iBeacon: (await erInde(ctx, user, now)) ? 1 : 0,
    run: byggAggregat(runLogs),
    livstid: byggAggregat(livstidsLogs),
    sladeshFejlet: user.sladeshFailedCount ?? 0,
    // Nulpunktet trukket fra, så "Stamgæst" måles fra det øjeblik, mærket
    // blev startet forfra, og ikke fra kontoens oprettelse. Fraværende
    // nulpunkt betyder nul, hvilket er rigtigt for en ny bruger: deres
    // tæller starter også på nul, og der er ingen historik at se bort fra.
    //
    // `Math.max(0, …)` er ikke pynt. Nulstiller en admin en brugers tællere
    // (`admin.nulstilRunForBruger` sætter dem til 0), står nulpunktet
    // tilbage som et tal, der er større end tælleren — og uden gulvet ville
    // fremdriften blive negativ.
    checkIns: Math.max(
      0,
      (user.checkInCount ?? 0) - (user.achievementNulpunkt?.checkIns ?? 0),
    ),
    // LEVENDE stime, ikke tælleren som den står. `currentDayStreak` opdateres
    // kun, når nogen logger noget, så en stime på 6, der blev brudt for en
    // uge siden, ville stå som 6/7 — og kunne fuldføres af én genstand, som
    // `computeStreak` i samme åndedrag ville sætte til 1.
    aktuelStime: levendeStime({
      now,
      currentDayStreak: user.currentDayStreak,
      lastDrinkDayStart: user.lastDrinkDayStart,
    }),
    natteLogninger,
  };
}

/**
 * Brugerens rækker, slået op på achievement-id.
 *
 * `somKort` har kun dem, der faktisk er optjent. En række, der står på nul,
 * tæller som ingen række, så motoren kan give mærket. Se `optjentAntal`.
 */
async function hentEksisterende(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
): Promise<{
  raekker: Doc<"achievements">[];
  somKort: Record<string, EksisterendeRaekke>;
}> {
  const raekker = await ctx.db
    .query("achievements")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();

  const somKort: Record<string, EksisterendeRaekke> = {};
  for (const raekke of raekker) {
    const count = optjentAntal(raekke);
    if (count === 0) continue;
    somKort[raekke.achievementId] = {
      count,
      lastRunStart: raekke.lastRunStart,
    };
  }

  return { raekker, somKort };
}

/**
 * Evaluerer og skriver nye oplåsninger for én bruger.
 *
 * Kaldes fra `logDrink`, `resetRun`, Sladesh og `opdaterPosition` i samme
 * transaktion, så en oplåsning enten lander sammen med den handling der udløste
 * den, eller slet ikke.
 *
 * Returnerer id'erne på det der blev låst op — så klienten kan vise en
 * animation uden først at skulle gætte hvad der ændrede sig.
 */
export async function evaluerAchievements(
  ctx: MutationCtx,
  user: Doc<"users">,
  now: number,
): Promise<string[]> {
  const maal = await hentMaalinger(ctx, user, now);
  const { raekker, somKort } = await hentEksisterende(ctx, user._id);

  const oplaasninger = beregnOplaasninger(maal, somKort);
  if (oplaasninger.length === 0) return [];

  const efterId = new Map(raekker.map((r) => [r.achievementId, r]));

  for (const oplaasning of oplaasninger) {
    const eksisterende = efterId.get(oplaasning.achievementId);

    if (eksisterende === undefined) {
      await ctx.db.insert("achievements", {
        userId: user._id,
        achievementId: oplaasning.achievementId,
        count: oplaasning.nyCount,
        unlockedAt: now,
        firstUnlockedAt: now,
        lastUnlockedAt: now,
        lastRunStart: oplaasning.lastRunStart,
      });
      continue;
    }

    await ctx.db.patch(eksisterende._id, {
      count: oplaasning.nyCount,
      unlockedAt: now,
      // `firstUnlockedAt` røres aldrig igen. Migrerede rækker kan mangle den;
      // så sættes den nu, hvilket er det tætteste vi kan komme.
      firstUnlockedAt: eksisterende.firstUnlockedAt ?? now,
      lastUnlockedAt: now,
      ...(oplaasning.lastRunStart !== undefined
        ? { lastRunStart: oplaasning.lastRunStart }
        : {}),
    });
  }

  console.log("[Achievement] laast op", {
    userId: user._id,
    ids: oplaasninger.map((o) => o.achievementId),
  });

  return oplaasninger.map((o) => o.achievementId);
}

/** Alle definitioner. Kræver login, men ikke andet — de er ens for alle. */
export const getDefinitions = query({
  args: {},
  handler: async (ctx) => {
    await requireCurrentUser(ctx);
    return ACHIEVEMENTS;
  },
});

export type AchievementVisning = {
  achievementId: string;
  title: string;
  description: string;
  howToGet: string;
  /** Mangler, indtil der findes et billede. Vis `emoji` i stedet. */
  image?: string;
  emoji?: string;
  repeatable: boolean;
  /** Manuelle achievements har ingen automatisk fremdrift. */
  manual: boolean;
  count: number;
  unlocked: boolean;
  firstUnlockedAt?: number;
  lastUnlockedAt?: number;
  current?: number;
  threshold?: number;
  percentage?: number;
};

/**
 * Definitioner + brugerens tilstand + fremdrift i ét svar.
 *
 * Uden `userId` gælder det en selv. Med `userId` kræves det, at man deler
 * mindst én Kanal — samme regel som resten af appen.
 */
export const getAchievementsForUser = query({
  args: { userId: v.optional(v.id("users")), now: v.optional(v.number()) },
  handler: async (ctx, args): Promise<AchievementVisning[]> => {
    const viewer = await requireCurrentUser(ctx);
    const target =
      args.userId === undefined || args.userId === viewer._id
        ? viewer
        : (await requireCanViewUser(ctx, args.userId)).target;

    const now = args.now ?? Date.now();
    const maal = await hentMaalinger(ctx, target, now);
    const { raekker, somKort } = await hentEksisterende(ctx, target._id);

    const fremdriftEfterId = new Map<string, Fremdrift>(
      beregnFremdrift(maal, somKort).map((f) => [f.achievementId, f]),
    );
    const raekkeEfterId = new Map(raekker.map((r) => [r.achievementId, r]));

    return ACHIEVEMENTS.map((def) => {
      const raekke = raekkeEfterId.get(def.id);
      const fremdrift = fremdriftEfterId.get(def.id);
      const count = somKort[def.id]?.count ?? 0;

      return {
        achievementId: def.id,
        title: def.title,
        description: def.description,
        howToGet: def.howToGet,
        image: def.image,
        emoji: def.emoji,
        repeatable: def.repeatable === true,
        manual: def.type === "manual",
        count,
        unlocked: count > 0,
        firstUnlockedAt: raekke?.firstUnlockedAt,
        lastUnlockedAt: raekke?.lastUnlockedAt,
        current: fremdrift?.current,
        threshold: fremdrift?.threshold,
        percentage: fremdrift?.percentage,
      };
    });
  },
});

/**
 * Skriver det ned, man allerede har nået.
 *
 * Fremdriften på hylden er altid frisk, men selve mærket gives kun, når nogen
 * GØR noget. Var målet nået på en anden måde — med historikken fra den gamle
 * app, efter en ny regel, eller fordi en beacon blev tændt om ørerne på en —
 * stod det som "5/5" under "Mangler", til man tilfældigvis loggede igen.
 *
 * Klienten kalder den, når appen og hylden åbnes. Den kan kun tilføje, og er
 * der intet at hente, skriver den ingenting.
 */
export const indhentAchievements = mutation({
  args: {},
  handler: async (ctx): Promise<string[]> => {
    const user = await requireCurrentUser(ctx);
    return await evaluerAchievements(ctx, user, Date.now());
  },
});

/** Den achievement den indloggede bruger er tættest på. */
export const getNaesteMilepael = query({
  args: { now: v.optional(v.number()) },
  handler: async (ctx, args): Promise<Fremdrift | null> => {
    const user = await requireCurrentUser(ctx);
    const now = args.now ?? Date.now();

    const maal = await hentMaalinger(ctx, user, now);
    const { somKort } = await hentEksisterende(ctx, user._id);

    return naesteMilepael(maal, somKort) ?? null;
  },
});

/**
 * Skriver et manuelt mærke. Falsk, hvis modtageren allerede har det.
 *
 * Fælles for `tildelManuelt` og en registreret donation. De havde hver sin
 * kopi, og begge troede, at en række er det samme som et mærke — så stod
 * rækken på nul, kunne ingen af dem give det.
 */
export async function givManuelt(
  ctx: MutationCtx,
  userId: Id<"users">,
  def: Achievement,
  now: number,
): Promise<boolean> {
  const eksisterende = await ctx.db
    .query("achievements")
    .withIndex("by_user_and_achievement", (q) =>
      q.eq("userId", userId).eq("achievementId", def.id),
    )
    .unique();

  if (eksisterende === null) {
    await ctx.db.insert("achievements", {
      userId,
      achievementId: def.id,
      count: 1,
      unlockedAt: now,
      firstUnlockedAt: now,
      lastUnlockedAt: now,
    });
    return true;
  }

  const antal = optjentAntal(eksisterende);
  if (antal > 0 && def.repeatable !== true) return false;

  await ctx.db.patch(eksisterende._id, {
    count: antal + 1,
    unlockedAt: now,
    firstUnlockedAt: eksisterende.firstUnlockedAt ?? now,
    lastUnlockedAt: now,
  });
  return true;
}

/**
 * Tildeler en manuel achievement, fx "Top Donor".
 *
 * Kun admins. Manuelle achievements har pr. definition ingen målbar
 * betingelse — det er netop derfor de skal tildeles af et menneske.
 */
export const tildelManuelt = mutation({
  args: {
    userId: v.id("users"),
    achievementId: v.string(),
  },
  handler: async (ctx, args): Promise<void> => {
    await requireAdmin(ctx);

    const def = findAchievement(args.achievementId);
    if (def === undefined) {
      throw new ConvexError({
        code: "UNKNOWN_ACHIEVEMENT",
        message: `Der findes ingen achievement med id'et "${args.achievementId}".`,
      });
    }

    if (def.type !== "manual") {
      throw new ConvexError({
        code: "NOT_MANUAL",
        message:
          `"${def.title}" låses op af motoren, ikke i hånden. ` +
          `Kun manuelle achievements kan tildeles.`,
      });
    }

    const modtager = await ctx.db.get(args.userId);
    if (modtager === null) {
      throw new ConvexError({
        code: "USER_NOT_FOUND",
        message: "Brugeren findes ikke.",
      });
    }

    // Ikke-gentagelig og allerede tildelt: et no-op frem for en fejl, så en
    // admin kan trykke to gange uden konsekvens.
    if (!(await givManuelt(ctx, args.userId, def, Date.now()))) return;

    console.log("[Achievement] tildelt manuelt", {
      userId: args.userId,
      achievementId: args.achievementId,
    });
  },
});

/**
 * Genberegner én brugers achievements fra bunden.
 *
 * Nyttig efter migreringen og efter ændringer i definitionerne. Kun admins,
 * og den kan kun tilføje — den fjerner aldrig noget en bruger allerede har
 * fået.
 */
export const genberegnForBruger = mutation({
  args: { userId: v.id("users"), now: v.optional(v.number()) },
  handler: async (ctx, args): Promise<string[]> => {
    await requireAdmin(ctx);

    const bruger = await ctx.db.get(args.userId);
    if (bruger === null) {
      throw new ConvexError({
        code: "USER_NOT_FOUND",
        message: "Brugeren findes ikke.",
      });
    }

    return await evaluerAchievements(ctx, bruger, args.now ?? Date.now());
  },
});

/**
 * De mærker, `startNyeMaerkerForfra` rydder.
 *
 * De to nye, der måler på tællere med historik bag sig. "Han tog den aldrig"
 * og "Sidste mand ud" er IKKE med: den ene måler en tæller, der reelt stod på
 * nul for alle, og den anden måler kun på aftenens eget run — ingen af dem
 * kunne blive delt ud af historikken.
 */
const MAERKER_MED_HISTORIK = ["stamgaest", "ingen_hviledag"] as const;

/**
 * Starter de to nye mærker forfra for alle.
 *
 * ## Hvorfor de skal startes forfra
 *
 * "Stamgæst" belønner 25 aftener ude og "Ingen hviledag" syv dage i træk —
 * men `checkInCount` og stimen havde talt op i årevis, før mærkerne fandtes.
 * Halvdelen af brugerne havde dem i det sekund, definitionerne blev udrullet.
 * Det er ikke mærker, man har optjent; det er mærker, der blev delt ud.
 *
 * ## Hvorfor det ikke er nok at slette rækkerne
 *
 * Fordi motoren ville tildele dem igen ved næste evaluering: tællerne står
 * der stadig, og 50 ≥ 25 er stadig sandt. Derfor sættes ET NULPUNKT i samme
 * transaktion — `checkInCount` som den står lige nu — og fremdriften måles
 * derfra. Uden nulpunktet ruller sletningen sig selv tilbage ved den næste
 * genstand, nogen logger.
 *
 * Stimen har ikke brug for et nulpunkt og får ikke et: den måler nu
 * `currentDayStreak`, som nulstiller sig selv efter en manglende dag. Se
 * `aktuelStime` i achievementRules.ts.
 *
 * ## Den kan køres igen
 *
 * Nulpunktet flyttes til dagens tal, og rækkerne ryger. Det er ikke en
 * engangsknap, men den er destruktiv: har nogen optjent mærket ÆRLIGT siden
 * sidst, mister de det. Deraf `bekraeft`.
 */
export const startNyeMaerkerForfra = mutation({
  args: {
    /** Skal være `true`. Spærren findes, fordi kaldet sletter rækker. */
    bekraeft: v.boolean(),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ brugere: number; fjernede: number }> => {
    await requireAdmin(ctx);

    if (!args.bekraeft) {
      throw new ConvexError({
        code: "IKKE_BEKRAEFTET",
        message: "Kaldet sletter oplåsninger og kræver en bekræftelse.",
      });
    }

    const alle = await ctx.db.query("users").collect();

    if (alle.length > GENBEREGN_ALLE_LOFT) {
      throw new ConvexError({
        code: "FOR_MANGE_BRUGERE",
        message:
          `Der er ${alle.length} brugere, og kaldet kører dem alle i én ` +
          `transaktion. Over ${GENBEREGN_ALLE_LOFT} er der risiko for at ` +
          `ramme Convex' læsegrænse midt i.`,
      });
    }

    const now = Date.now();
    let fjernede = 0;

    for (const bruger of alle) {
      await ctx.db.patch(bruger._id, {
        achievementNulpunkt: { checkIns: bruger.checkInCount ?? 0, taget: now },
        updatedAt: now,
      });

      for (const achievementId of MAERKER_MED_HISTORIK) {
        const raekke = await ctx.db
          .query("achievements")
          .withIndex("by_user_and_achievement", (q) =>
            q.eq("userId", bruger._id).eq("achievementId", achievementId),
          )
          .unique();

        if (raekke === null) continue;
        await ctx.db.delete(raekke._id);
        fjernede += 1;
      }
    }

    console.log("[Achievement] nye maerker startet forfra", {
      brugere: alle.length,
      fjernede,
    });

    return { brugere: alle.length, fjernede };
  },
});

/**
 * Loftet for `genberegnForAlle`.
 *
 * Det er en PROXY, ikke den rigtige grænse. Den rigtige er Convex' budget
 * for én transaktion (16.384 læste dokumenter), og forbruget her afhænger af
 * hvor mange logninger brugerne har, ikke af hvor mange brugere der er: hver
 * bruger koster dagens logninger + livstidslogningerne i `wine` og
 * `cocktail` + sine achievement-rækker. I dag er det omkring hundrede
 * dokumenter per bruger, og med 32 brugere er der rigelig plads.
 *
 * Tallet står her, så kaldet fejler med en besked man kan handle på, frem
 * for med Convex' egen "too many reads" — den siger ikke hvad man skal gøre
 * i stedet. Vokser appen forbi det, er svaret ikke at hæve tallet, men at
 * lade kaldet tage en portion brugere ad gangen, som
 * `migrering.genberegnStats` gør med sin `userIds`.
 */
const GENBEREGN_ALLE_LOFT = 100;

/**
 * Genberegner ALLE brugeres achievements.
 *
 * Findes for at afvikle en pukkel i ét tryk. Den opstår, hver gang en regel
 * ændrer sig — og opstod for alvor ved migreringen, hvor den gamle app aldrig
 * havde kunnet tælle vin: alle bar rundt på oplåsninger, de havde optjent
 * uden at få. Uden den her ville hver af dem få puklen i hovedet som en
 * tilfældig popup, næste gang de loggede en øl.
 *
 * Den TILFØJER kun, præcis som `genberegnForBruger`: en achievement, en
 * bruger allerede har, mister de aldrig her. Derfor er den heller ikke
 * destruktiv og spørger ikke en ekstra gang.
 *
 * At den kører alle i ÉN transaktion er med vilje: enten er alle
 * genberegnet, eller også er ingen, og så kan man trykke igen uden at gætte
 * på hvor langt den nåede.
 */
export const genberegnForAlle = mutation({
  args: { now: v.optional(v.number()) },
  handler: async (
    ctx,
    args,
  ): Promise<{ brugere: number; opdaterede: number; oplaasninger: number }> => {
    await requireAdmin(ctx);

    const alle = await ctx.db.query("users").collect();

    if (alle.length > GENBEREGN_ALLE_LOFT) {
      throw new ConvexError({
        code: "FOR_MANGE_BRUGERE",
        message:
          `Der er ${alle.length} brugere, og genberegningen kører dem alle i ` +
          `én transaktion. Over ${GENBEREGN_ALLE_LOFT} er der risiko for at ` +
          `ramme Convex' læsegrænse midt i. Brug Genberegn på den enkelte ` +
          `bruger, eller del kaldet op.`,
      });
    }

    const now = args.now ?? Date.now();
    let opdaterede = 0;
    let oplaasninger = 0;

    for (const bruger of alle) {
      const nye = await evaluerAchievements(ctx, bruger, now);
      if (nye.length === 0) continue;
      opdaterede += 1;
      oplaasninger += nye.length;
    }

    console.log("[Achievement] genberegnet for alle", {
      brugere: alle.length,
      opdaterede,
      oplaasninger,
    });

    return { brugere: alle.length, opdaterede, oplaasninger };
  },
});
