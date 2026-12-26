import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin, requireCurrentUser } from "./identity";
import { getDrinkDayStart } from "./constants";
import { erUdeIDag } from "./drinkRules";
import {
  BEACON_RADIUS_MAKS_M,
  BEACON_RADIUS_MIN_M,
  BEACON_RADIUS_M,
  BEACON_RUNDE_MS,
  BEACON_STANDARD_BESKED,
  BEACON_TYPE,
  BEACON_UKENDT_OPRETTER,
  beaconRunde,
  beaconRundetekst,
  beaconSlutter,
  beaconTitel,
  beaconVarsling,
  beslutVarsling,
  erBeaconUdloebet,
  erIBeacon,
  laesPosition,
} from "./beaconRules";
import { pushUrl } from "./pushRules";

/**
 * Beacons (stress-signaler).
 *
 * Afløser /stressBeacons i Firestore samt den planlagte Cloud Function
 * sendBeaconNotifications, som kørte hvert 5. minut.
 *
 * Oprettelse er ADMIN-ONLY. Det var det også i det gamle repo, men kun i
 * praksis: admin-portalen og kortets admin-tilstand var de eneste to
 * skriveveje, og spærren lå i UI'et. Her er den en serverregel.
 *
 * ## En beacon betyder "kom herhen"
 *
 * Den går til alle i Kanalen, der er ude i aften, i det øjeblik den aktiveres.
 * Derefter melder den sig hvert femte minut med noget nyt, indtil den slukker
 * efter en halv time. Går nogen ud imens, er de med fra næste runde.
 *
 * Runderne planlægger sig selv (`koerRunde`), så de falder præcis fem minutter
 * efter hinanden. Cron-jobbet er kun et sikkerhedsnet: det kører på sine egne
 * fem minutter og ville sende den anden besked et sted mellem nul og fem
 * minutter efter den første.
 *
 * Før gik den kun til dem, hvis telefon havde sendt sin position inden for et
 * kvarter OG var inden for 50 meter, og først ved næste kørsel. Telefonen sender
 * kun positionen, når man logger eller har kortet åbent, så i praksis fik ingen
 * noget. "Kun dem i nærheden" kan stadig vælges, med rummeligere grænser.
 */

export type OprettetBeacon = {
  beaconId: Id<"beacons">;
  /** Så mange får den på telefonen nu. */
  naaet: number;
  /** Så mange skulle have den, men har ikke slået notifikationer til. */
  udenPush: number;
};

/**
 * Opretter en beacon på et punkt. Kun admins.
 *
 * Defaults er ordret fra adminService.createStressSignal, så en beacon
 * oprettet i den nye app ser ud som en fra den gamle.
 */
export const opretBeacon = mutation({
  args: {
    lat: v.number(),
    lng: v.number(),
    title: v.optional(v.string()),
    venue: v.optional(v.string()),
    message: v.optional(v.string()),
    radius: v.optional(v.number()),
    channelId: v.optional(v.id("kanaler")),
    kunNaer: v.optional(v.boolean()),
  },
  handler: async (ctx, args): Promise<OprettetBeacon> => {
    const admin = await requireAdmin(ctx);

    if (!erGyldigKoordinat(args.lat, args.lng)) {
      throw new ConvexError({
        code: "INVALID_LOCATION",
        message: "Koordinaterne er uden for jorden.",
      });
    }

    // En beacon bundet til en Kanal må kun oprettes af et medlem. Admins
    // slipper bevidst ikke igennem her — se convex/identity.ts.
    if (args.channelId !== undefined && !admin.joinedChannelIds.includes(args.channelId)) {
      throw new ConvexError({
        code: "NOT_A_MEMBER",
        message: "Du er ikke medlem af den angivne Kanal.",
      });
    }

    // Uden en Kanal ville "alle" være hver eneste bruger i appen.
    const kunNaer = args.kunNaer === true || args.channelId === undefined;

    // Går den til alle, og er der ikke valgt et område, er der ikke noget at
    // tegne en cirkel om.
    const radius = args.radius ?? (kunNaer ? BEACON_RADIUS_M : undefined);
    if (
      radius !== undefined &&
      !(radius >= BEACON_RADIUS_MIN_M && radius <= BEACON_RADIUS_MAKS_M)
    ) {
      throw new ConvexError({
        code: "INVALID_RADIUS",
        message: `Området skal være mellem ${BEACON_RADIUS_MIN_M} og ${BEACON_RADIUS_MAKS_M} meter.`,
      });
    }

    const now = Date.now();
    const beaconId = await ctx.db.insert("beacons", {
      createdBy: admin._id,
      channelId: args.channelId,
      lat: args.lat,
      lng: args.lng,
      title: beaconTitel(args.title, args.venue),
      venue: args.venue,
      message: args.message?.trim() || BEACON_STANDARD_BESKED,
      type: BEACON_TYPE,
      radius,
      kunNaer,
      active: true,
      notificationsSent: 0,
      createdAt: now,
      updatedAt: now,
    });

    // Med det samme. "Kom herhen" er en dårlig besked fem minutter for sent.
    const beacon = (await ctx.db.get(beaconId))!;
    const modtagere = await varslOmBeacon(ctx, beacon, await hentUde(ctx, now), 0, now);
    await planlaegNaeste(ctx, beacon, now);

    // Kun dem med notifikationer får den på telefonen. Resten ser bjælken, næste
    // gang de åbner appen, og det skal admin kunne kende forskel på.
    const medPush = await Promise.all(
      modtagere.map((userId) =>
        ctx.db
          .query("pushAbonnementer")
          .withIndex("by_user", (q) => q.eq("userId", userId))
          .first(),
      ),
    );
    const naaet = medPush.filter((abonnement) => abonnement !== null).length;

    console.log("[Beacon] oprettet", { beaconId, modtagere: modtagere.length, naaet });
    return { beaconId, naaet, udenPush: modtagere.length - naaet };
  },
});

/**
 * En beacon, som appen ser den. HVEM der har fået besked, er ikke med: det ville
 * fortælle alle, hvem der er ude.
 */
export type Synligbeacon = Omit<Doc<"beacons">, "notifiedUsers"> & {
  opretterNavn: string;
};

/**
 * De aktive beacons, den indloggede må se.
 *
 * Er `channelId` sat, returneres kun beacons for den Kanal — plus dem uden
 * Kanal, som gælder alle.
 *
 * Admins fik før også de slukkede. De hobede sig op på deres kort og stod under
 * "Aktive beacons" i Admin, som om de stadig var tændt.
 */
export const getBeacons = query({
  args: { channelId: v.optional(v.id("kanaler")) },
  handler: async (ctx, args): Promise<Synligbeacon[]> => {
    const user = await requireCurrentUser(ctx);

    if (args.channelId !== undefined && !user.joinedChannelIds.includes(args.channelId)) {
      throw new ConvexError({
        code: "NOT_A_MEMBER",
        message: "Du er ikke medlem af den angivne Kanal.",
      });
    }

    const aktive = await ctx.db
      .query("beacons")
      .withIndex("by_active", (q) => q.eq("active", true))
      .collect();

    const synlige = aktive.filter((beacon) => {
      // En beacon uden Kanal gælder alle; ellers kræves medlemskab. Uden
      // dette ville en beacons position og eksistens kunne ses af enhver
      // indlogget bruger, også uden for Kanalen. Det gælder også admins, jf.
      // convex/identity.ts.
      if (beacon.channelId === undefined) return true;
      if (!user.joinedChannelIds.includes(beacon.channelId)) return false;
      return args.channelId === undefined || beacon.channelId === args.channelId;
    });

    return await Promise.all(
      synlige.map(async ({ notifiedUsers: _, ...beacon }) => ({
        ...beacon,
        opretterNavn: await opretterNavn(ctx, beacon.createdBy),
      })),
    );
  },
});

/** Slukker en beacon manuelt. Kun admins. */
export const deaktiverBeacon = mutation({
  args: { beaconId: v.id("beacons") },
  handler: async (ctx, args): Promise<void> => {
    await requireAdmin(ctx);

    const beacon = await ctx.db.get(args.beaconId);
    if (beacon === null) {
      throw new ConvexError({
        code: "BEACON_NOT_FOUND",
        message: "Beaconen findes ikke.",
      });
    }

    // Idempotent: en allerede slukket beacon er ikke en fejl.
    if (!beacon.active) return;

    const now = Date.now();
    await ctx.db.patch(args.beaconId, {
      active: false,
      deactivatedAt: now,
      updatedAt: now,
    });

    console.log("[Beacon] deaktiveret manuelt", { beaconId: args.beaconId });
  },
});

export type Evalueringsresultat = {
  /** Antal aktive beacons der blev set på. */
  evalueret: number;
  /** Antal der blev slukket i denne kørsel. */
  deaktiveret: number;
  /** En kvittering, ikke en opgave: push er allerede planlagt. */
  varslinger: Array<{
    beaconId: Id<"beacons">;
    modtagere: Id<"users">[];
  }>;
};

async function opretterNavn(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
): Promise<string> {
  return (await ctx.db.get(userId))?.displayName.trim() || BEACON_UKENDT_OPRETTER;
}

/**
 * Alle, der er ude i aften.
 *
 * `checkInStatus` alene er ikke nok: den bliver stående fra sidste gang, man var
 * i byen, og så ville folk derhjemme få besked.
 */
async function hentUde(ctx: MutationCtx, now: number): Promise<Doc<"users">[]> {
  const dayStart = getDrinkDayStart(now);
  const indcheckede = await ctx.db
    .query("users")
    .withIndex("by_check_in", (q) => q.eq("checkInStatus", true))
    .collect();
  return indcheckede.filter((bruger) => erUdeIDag(bruger, dayStart));
}

/**
 * Sender én runde af en beacon til alle, der skal have den.
 *
 * Den, der ikke har hørt om den før, får den første besked, uanset hvor langt den
 * er. "Bordet vakler" er en gåde, hvis man ikke ved, hvad det handler om.
 *
 * Opretteren får ikke den første: de har lige trykket på knappen. De næste får de
 * som alle andre.
 *
 * Mærket i `notifiedUsers` skrives, uanset om telefonen kan nås: push er
 * planlagt og ikke afventet, for en mutation kan ikke vente på en action.
 */
async function varslOmBeacon(
  ctx: MutationCtx,
  beacon: Doc<"beacons">,
  ude: readonly Doc<"users">[],
  runde: number,
  now: number,
): Promise<Id<"users">[]> {
  const kender = { ...(beacon.notifiedUsers ?? {}) };
  if (runde > 0) kender[beacon.createdBy] = true;
  const kanal = beacon.channelId;

  const modtagere = ude
    .filter((bruger) => kanal === undefined || bruger.joinedChannelIds.includes(kanal))
    .filter(
      (bruger) =>
        beslutVarsling({
          erOpretter: runde === 0 && bruger._id === beacon.createdBy,
          // Rækker fra før feltet fandtes, var alle for dem i nærheden.
          kunNaer: beacon.kunNaer ?? true,
          position: laesPosition(bruger),
          beaconLat: beacon.lat,
          beaconLng: beacon.lng,
          radius: beacon.radius ?? BEACON_RADIUS_M,
          now,
        }).varsl,
    )
    .map((bruger) => bruger._id);

  if (modtagere.length === 0) return [];

  const tilbage = beaconSlutter(beacon) - now;
  const send = async (
    userIds: Id<"users">[],
    varsling: { titel: string; tekst: string },
  ) => {
    if (userIds.length === 0) return;
    await ctx.scheduler.runAfter(0, internal.push.sendTilBrugere, {
      userIds,
      title: varsling.titel,
      body: varsling.tekst,
      // Samme tag, så runderne afløser hinanden. Seks "kom nu" oven på hinanden
      // er ikke sjovere end én.
      tag: `beacon-${beacon._id}`,
      bipIgen: true,
      levetidMs: tilbage,
      url: pushUrl("kort", beacon.channelId, { beacon: beacon._id }),
    });
  };

  await send(
    modtagere.filter((id) => kender[id] !== true),
    beaconVarsling(
      await opretterNavn(ctx, beacon.createdBy),
      beacon.message,
      beacon.title,
    ),
  );
  await send(
    modtagere.filter((id) => kender[id] === true),
    beaconRundetekst(runde, tilbage, beacon._id, beacon.title),
  );

  for (const id of modtagere) kender[id] = true;
  await ctx.db.patch(beacon._id, {
    notificationsSent: (beacon.notificationsSent ?? 0) + 1,
    lastNotificationSentAt: now,
    notifiedUsers: kender,
    updatedAt: now,
  });

  console.log("[Beacon] varslet", {
    beaconId: beacon._id,
    runde,
    modtagere: modtagere.length,
  });
  return modtagere;
}

/** Den næste runde, eller slukningen, hvis den kommer først. */
async function planlaegNaeste(
  ctx: MutationCtx,
  beacon: Doc<"beacons">,
  now: number,
): Promise<void> {
  const naeste =
    beacon.createdAt + (beaconRunde(beacon.createdAt, now) + 1) * BEACON_RUNDE_MS;
  await ctx.scheduler.runAt(
    Math.min(naeste, beaconSlutter(beacon)),
    internal.beacons.koerRunde,
    { beaconId: beacon._id },
  );
}

/**
 * Bringer én beacon op til nu: slukker den, eller sender den runde, der mangler.
 *
 * Tåler at blive kaldt for tit. `sidsteRunde` siger, hvad der er sendt, så
 * jobbet og cron ikke kan sende den samme runde to gange. Er en runde sprunget
 * over, bliver den ikke hentet ind igen.
 */
async function bringAJour(
  ctx: MutationCtx,
  beacon: Doc<"beacons">,
  hentDem: () => Promise<Doc<"users">[]>,
  now: number,
): Promise<{ slukket: boolean; modtagere: Id<"users">[] }> {
  if (erBeaconUdloebet(beacon, now)) {
    await ctx.db.patch(beacon._id, { active: false, deactivatedAt: now, updatedAt: now });
    console.log("[Beacon] udløbet", { beaconId: beacon._id });
    return { slukket: true, modtagere: [] };
  }

  const runde = beaconRunde(beacon.createdAt, now);
  if (runde <= (beacon.sidsteRunde ?? 0)) return { slukket: false, modtagere: [] };

  await ctx.db.patch(beacon._id, { sidsteRunde: runde });
  return {
    slukket: false,
    modtagere: await varslOmBeacon(ctx, beacon, await hentDem(), runde, now),
  };
}

/**
 * Én runde af én beacon. Planlægger selv den næste, til den er slukket.
 *
 * Slukker admin den før tid, stopper kæden her.
 */
export const koerRunde = internalMutation({
  args: { beaconId: v.id("beacons") },
  handler: async (ctx, args): Promise<void> => {
    const now = Date.now();
    const beacon = await ctx.db.get(args.beaconId);
    if (beacon === null || !beacon.active) return;

    const { slukket } = await bringAJour(ctx, beacon, () => hentUde(ctx, now), now);
    if (!slukket) await planlaegNaeste(ctx, beacon, now);
  },
});

/**
 * Slukker de udløbne og sender en runde, hvis dens eget job ikke gjorde det.
 *
 * Udløb kommer FØR brugerne. Det er også det, der gør de migrerede beacons
 * ufarlige: deres `notifiedUsers` er nøglet på Firebase-UID'er, men de er alle
 * for længst udløbet.
 *
 * En almindelig funktion, så cron-jobbet og smoke-testen kører den samme kode.
 */
export async function evaluerAlleBeacons(
  ctx: MutationCtx,
  now: number,
): Promise<Evalueringsresultat> {
  const aktive = await ctx.db
    .query("beacons")
    .withIndex("by_active", (q) => q.eq("active", true))
    .collect();

  const resultat: Evalueringsresultat = {
    evalueret: aktive.length,
    deaktiveret: 0,
    varslinger: [],
  };

  // Kun hentet, hvis en runde mangler, og så kun én gang.
  let ude: Promise<Doc<"users">[]> | undefined;
  const hentDem = () => (ude ??= hentUde(ctx, now));

  for (const beacon of aktive) {
    const { slukket, modtagere } = await bringAJour(ctx, beacon, hentDem, now);
    if (slukket) resultat.deaktiveret++;
    if (modtagere.length > 0) resultat.varslinger.push({ beaconId: beacon._id, modtagere });
  }

  return resultat;
}

/**
 * Er brugeren inde i en tændt beacon lige nu?
 *
 * Kun beacons, de selv kan se: er den bundet til en Kanal, skal man være med i den.
 */
export async function erInde(
  ctx: QueryCtx | MutationCtx,
  bruger: Doc<"users">,
  now: number,
): Promise<boolean> {
  const position = laesPosition(bruger);
  if (position === undefined) return false;

  const aktive = await ctx.db
    .query("beacons")
    .withIndex("by_active", (q) => q.eq("active", true))
    .collect();
  return aktive.some(
    (beacon) =>
      (beacon.channelId === undefined ||
        bruger.joinedChannelIds.includes(beacon.channelId)) &&
      erIBeacon(beacon, position, now),
  );
}

/**
 * Cron-jobbets indgang. `internalMutation` betyder at ingen klient kan kalde
 * den — den kører kun på serverens eget initiativ.
 */
export const evaluerBeacons = internalMutation({
  args: { now: v.optional(v.number()) },
  handler: async (ctx, args): Promise<Evalueringsresultat> => {
    return await evaluerAlleBeacons(ctx, args.now ?? Date.now());
  },
});

/**
 * Grove grænser. Fanger NaN, uendelige tal og koordinater der er byttet om
 * eller kommer fra en anden enhed end grader. Punktet 0/0 er teknisk set
 * gyldigt (Atlanterhavet) og afvises derfor ikke her.
 */
function erGyldigKoordinat(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}
