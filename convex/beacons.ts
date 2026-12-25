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
  BEACON_STANDARD_BESKED,
  BEACON_TYPE,
  BEACON_UKENDT_OPRETTER,
  beaconTitel,
  beaconVarsling,
  beslutVarsling,
  erBeaconUdloebet,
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
 * Går nogen ud bagefter, fanger cron-jobbet dem. Hver får besked én gang.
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
    const modtagere = await varslOmBeacon(ctx, beacon, await hentUde(ctx, now), now);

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
 * Sender én beacon til dem, der skal have den og ikke har fået den.
 *
 * Mærket i `notifiedUsers` skrives, uanset om telefonen kan nås: push er
 * planlagt og ikke afventet, for en mutation kan ikke vente på en action.
 */
async function varslOmBeacon(
  ctx: MutationCtx,
  beacon: Doc<"beacons">,
  ude: readonly Doc<"users">[],
  now: number,
): Promise<Id<"users">[]> {
  const notificerede = { ...(beacon.notifiedUsers ?? {}) };
  const kanal = beacon.channelId;

  const modtagere = ude
    .filter((bruger) => kanal === undefined || bruger.joinedChannelIds.includes(kanal))
    .filter(
      (bruger) =>
        beslutVarsling({
          erOpretter: bruger._id === beacon.createdBy,
          alleredeVarslet: notificerede[bruger._id] === true,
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
  for (const id of modtagere) notificerede[id] = true;

  await ctx.db.patch(beacon._id, {
    notificationsSent: (beacon.notificationsSent ?? 0) + 1,
    lastNotificationSentAt: now,
    notifiedUsers: notificerede,
    updatedAt: now,
  });

  const varsling = beaconVarsling(
    await opretterNavn(ctx, beacon.createdBy),
    beacon.message,
    beacon.title,
  );
  await ctx.scheduler.runAfter(0, internal.push.sendTilBrugere, {
    userIds: modtagere,
    title: varsling.titel,
    body: varsling.tekst,
    tag: `beacon-${beacon._id}`,
    url: pushUrl("kort", beacon.channelId, { beacon: beacon._id }),
  });

  console.log("[Beacon] varslet", { beaconId: beacon._id, modtagere: modtagere.length });
  return modtagere;
}

/**
 * Slukker de udløbne og sender resten til dem, der er gået ud siden sidst.
 *
 * Udløb kommer FØR brugerne. Det er også det, der gør de migrerede beacons
 * ufarlige: deres `notifiedUsers` er nøglet på Firebase-UID'er, men de er alle
 * ældre end 2 timer.
 *
 * Der var et loft på seks runder. Det skulle stoppe gentagelser, men hver får kun
 * besked én gang, så det slukkede bare beaconen, når den sjette gik i byen.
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
  if (aktive.length === 0) return resultat;

  const ude = await hentUde(ctx, now);

  for (const beacon of aktive) {
    if (erBeaconUdloebet(beacon, now)) {
      await ctx.db.patch(beacon._id, { active: false, deactivatedAt: now, updatedAt: now });
      resultat.deaktiveret++;
      console.log("[Beacon] udløbet", { beaconId: beacon._id });
      continue;
    }

    const modtagere = await varslOmBeacon(ctx, beacon, ude, now);
    if (modtagere.length > 0) resultat.varslinger.push({ beaconId: beacon._id, modtagere });
  }

  return resultat;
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
