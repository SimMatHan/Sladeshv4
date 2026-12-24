import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { evaluerAchievements } from "./achievements";
import { getDrinkDayStart } from "./constants";
import { requireCanViewUser, requireCurrentUser, requireKanalMedlem } from "./identity";
import type { Ctx } from "./identity";
import {
  SLADESH_ERRORS,
  SLADESH_TIME_LIMIT_MS,
  beregnCooldown,
  erAfsluttetStatus,
  erCooldownAktiv,
  erFremadrettet,
  erLiveNu,
  erUdloebet,
  maaSeBeviser,
  sladeshKanalVarsling,
  sladeshKanaltag,
  sladeshUdfaldVarsling,
  sladeshVarsling,
  type CooldownTilstand,
  type Kanalbegivenhed,
  type SladeshUdfald,
} from "./sladeshRules";
import { pushUrl } from "./pushRules";

/**
 * Sladesh — hele livscyklussen.
 *
 * Rekonstrueret fra det gamle repos Cloud Functions
 * (functions/src/callable/sladesh.ts), som var den autoritative kilde.
 *
 * Der findes IKKE et `users.activeSladesh`-felt. Det blev fjernet i fase 3,
 * fordi det var en denormaliseret kopi af `sladeshChallenges.status`, og de to
 * kunne komme ud af sync. Den aktive udfordring slås op direkte i tabellen med
 * præcise indeks-opslag:
 *
 *   som MODTAGER: by_recipient_and_status → (recipientId, status)
 *   som AFSENDER: by_sender_and_status    → (senderId, status)
 *
 * Reglerne (blokke, faser, frister) ligger som rene funktioner i
 * convex/sladeshRules.ts, så de kan testes uden et deployment.
 */

/**
 * Begge statusser tæller som aktive.
 *
 * Det gamle repos lås hed `status: 'in_progress'`, men den blev sat på
 * BRUGEREN i samme øjeblik udfordringen blev sendt — mens selve udfordringen
 * stadig stod som `pending`. Låsen dækkede altså begge tilstande. Slår man
 * kun `in_progress` op, kan man sende en ny Sladesh oven i en netop afsendt,
 * som ingen har rørt endnu.
 */
const AKTIVE_STATUSSER = ["pending", "in_progress"] as const;

// ---------------------------------------------------------------------------
// Opslag
// ---------------------------------------------------------------------------

/** Den aktive udfordring hvor brugeren er modtager eller afsender. */
async function findActive(
  ctx: Ctx,
  userId: Id<"users">,
): Promise<Doc<"sladeshChallenges"> | null> {
  // Modtager-siden først: det er den retning hvor brugeren har en frist.
  for (const status of AKTIVE_STATUSSER) {
    const fundet = await ctx.db
      .query("sladeshChallenges")
      .withIndex("by_recipient_and_status", (q) =>
        q.eq("recipientId", userId).eq("status", status),
      )
      .first();
    if (fundet !== null) return fundet;
  }

  for (const status of AKTIVE_STATUSSER) {
    const fundet = await ctx.db
      .query("sladeshChallenges")
      .withIndex("by_sender_and_status", (q) =>
        q.eq("senderId", userId).eq("status", status),
      )
      .first();
    if (fundet !== null) return fundet;
  }

  return null;
}

/** Afgør hvem der spørges om, og at man må. */
async function resolveTarget(
  ctx: Ctx,
  userId: Id<"users"> | undefined,
): Promise<Id<"users">> {
  const viewer = await requireCurrentUser(ctx);
  const target = userId ?? viewer._id;
  if (target !== viewer._id) {
    await requireCanViewUser(ctx, target);
  }
  return target;
}

export const getActiveSladeshForUser = query({
  args: { userId: v.optional(v.id("users")) },
  handler: async (ctx, args): Promise<Doc<"sladeshChallenges"> | null> => {
    const userId = await resolveTarget(ctx, args.userId);
    const active = await findActive(ctx, userId);

    if (active === null) {
      console.log("[Sladesh] ingen aktiv udfordring", { userId });
    }
    return active;
  },
});

/** Om brugeren er optaget af en aktiv Sladesh. */
export const hasActiveSladesh = query({
  args: { userId: v.optional(v.id("users")) },
  handler: async (ctx, args): Promise<boolean> => {
    const userId = await resolveTarget(ctx, args.userId);
    return (await findActive(ctx, userId)) !== null;
  },
});

/**
 * Må jeg sende en Sladesh lige nu, og hvornår kan jeg igen?
 *
 * Blokkene er 00:00–12:00 og 12:00–24:00 i dansk tid — en ANDEN grænse end
 * drikkedagens kl. 10:00.
 */
export const getCooldown = query({
  args: { now: v.optional(v.number()) },
  handler: async (ctx, args): Promise<CooldownTilstand> => {
    const bruger = await requireCurrentUser(ctx);
    return beregnCooldown(bruger.lastSladeshSentAt, args.now ?? Date.now());
  },
});

// ---------------------------------------------------------------------------
// Send
// ---------------------------------------------------------------------------

/**
 * Fortæller AFSENDEREN, hvordan det gik.
 *
 * Afsenderen sad før tilbage med en venterbjælke, der bare forsvandt: åbnede
 * hun ikke appen, mens fristen løb, fik hun aldrig at vide, om den blev
 * gennemført, opgivet eller løb ud. Det var hele grunden til at sende den.
 *
 * Kaldes fra ALLE TRE udgange — gennemført, opgivet, udløbet — og fra ét
 * sted per udgang, så teksten ikke kan komme til at mangle på den ene.
 */
async function varslAfsender(
  ctx: MutationCtx,
  udfordring: Doc<"sladeshChallenges">,
  udfald: SladeshUdfald,
): Promise<void> {
  // Kanalen hører om ALLE tre udfald herfra. Lagt i den funktion, der
  // allerede kaldes fra hver eneste udgang — se dens note om netop det —
  // så et fjerde udfald en dag ikke kan komme til at glemme den ene.
  await varslKanalen(ctx, udfordring, udfald);

  const varsling = sladeshUdfaldVarsling(udfordring.recipientName, udfald);
  await ctx.scheduler.runAfter(0, internal.push.sendTilBrugere, {
    userIds: [udfordring.senderId],
    title: varsling.titel,
    body: varsling.tekst,
    // Samme tag som selve udfordringen. De to notifikationer går til hver
    // sin telefon — modtagerens og afsenderens — så de kan ikke overskrive
    // hinanden; taggen samler i stedet alt om ÉN udfordring, hvis den
    // samme udfordring nogensinde skulle sige mere end én ting.
    tag: `sladesh-${udfordring._id}`,
    url: pushUrl("stilling", udfordring.channelId),
  });
}

/**
 * Fortæller RESTEN AF KANALEN, hvad der sker.
 *
 * Sladesh var en samtale mellem to: afsenderen hørte, hvordan det gik,
 * modtageren fik udfordringen, og alle andre opdagede det kun, hvis de
 * tilfældigvis havde stillingen åben imens. I en app, hvis hele pointe er
 * at følge med i hinandens aften, er det den mest dramatiske ting, der
 * sker — og den skete i stilhed.
 *
 * Kaldes fra ALLE FIRE overgange (sendt · i gang · afgjort × 3) og fra ét
 * sted per overgang, som `varslAfsender`.
 *
 * ## De to, der er MED, får den ikke
 *
 * Afsenderen har sin egen besked fra `varslAfsender`, og modtageren står
 * med skærmen åben. Fik de denne også, ville de have to notifikationer om
 * den samme begivenhed — og modtagerens ville fortælle hende noget, hun
 * lige selv har gjort.
 *
 * ## Én notifikation per forløb, ikke tre
 *
 * Alle overgange deler `sladeshKanaltag`, så telefonen ERSTATTER den
 * forrige frem for at stable. Kanalen ser én linje, der ændrer sig. Uden
 * det ville en aften med fem Sladesh give femten notifikationer til alle —
 * forskellen på at følge med og at blive plaget.
 *
 * ## Uden Kanal sker der ingenting
 *
 * `channelId` er valgfri i schemaet (gamle rækker fra migreringen har den
 * ikke). Er den væk, er der ingen at fortælle det til, og funktionen går
 * stille hjem. Den må ALDRIG vælte selve udfordringen.
 */
async function varslKanalen(
  ctx: MutationCtx,
  udfordring: Doc<"sladeshChallenges">,
  begivenhed: Kanalbegivenhed,
): Promise<void> {
  const channelId = udfordring.channelId;
  if (channelId === undefined) return;

  const kanal = await ctx.db.get(channelId);
  if (kanal === null) return;

  const modtagere = kanal.members.filter(
    (medlemId) =>
      medlemId !== udfordring.senderId && medlemId !== udfordring.recipientId,
  );
  if (modtagere.length === 0) return;

  const varsling = sladeshKanalVarsling({
    kanalNavn: kanal.name,
    afsenderNavn: udfordring.senderName,
    modtagerNavn: udfordring.recipientName,
    begivenhed,
  });

  await ctx.scheduler.runAfter(0, internal.push.sendTilBrugere, {
    userIds: modtagere,
    title: varsling.titel,
    body: varsling.tekst,
    tag: sladeshKanaltag(udfordring._id),
    url: pushUrl("stilling", udfordring.channelId),
  });
}

/**
 * Markerer en udløbet udfordring som `expired`.
 *
 * Kaldes både af den planlagte funktion og inline, når en ny Sladesh forsøges
 * sendt oven i en forældet. Idempotent: en allerede afsluttet udfordring
 * røres ikke.
 */
async function udloebHvisForaeldet(
  ctx: MutationCtx,
  udfordring: Doc<"sladeshChallenges">,
  now: number,
  /**
   * Spring fristtjekket over.
   *
   * Den planlagte kørsel fyrer PRÆCIS ved `deadlineAt`, og `erUdloebet` er
   * `now > deadlineAt` — altså strengt. Rammer scheduleren millisekundet
   * rent, ville tjekket sige "ikke udløbet endnu", og udfordringen ville
   * blive hængende, til sikkerhedsnettet fandt den efter fristen.
   *
   * `udloebSladesh` havde derfor sin egen kopi af hele udløbet uden
   * fristtjek. To kopier af "marker udløbet og tæl fejl op" er to steder,
   * en varsling kan komme til at mangle — så nu er der én, med en dør til
   * den ene kalder, der har brug for den.
   */
  tvungen = false,
): Promise<boolean> {
  if (erAfsluttetStatus(udfordring.status)) return false;
  if (!tvungen && !erUdloebet(udfordring.deadlineAt, now)) return false;

  await ctx.db.patch(udfordring._id, {
    status: "expired",
    phase: "failed",
    updatedAt: now,
  });

  const modtager = await ctx.db.get(udfordring.recipientId);
  if (modtager !== null) {
    await ctx.db.patch(udfordring.recipientId, {
      sladeshFailedCount: (modtager.sladeshFailedCount ?? 0) + 1,
      updatedAt: now,
    });

    // "Han tog den aldrig" måler netop denne tæller, og det her er det ENESTE
    // sted, den tælles op. Uden evalueringen her ville mærket først blive
    // tildelt ved modtagerens næste genstand — altså timer eller dage efter
    // det, det handler om, og med en popup, der ikke passede til noget, man
    // lige havde gjort.
    //
    // Motoren har hidtil kun kørt fra `logDrink`, `removeDrink` og de to
    // admin-kald, fordi alt den målte på KOM fra en logning. Det holder ikke
    // længere, når en achievement hænger på Sladesh-livscyklussen.
    //
    // Dokumentet hentes igen: `evaluerAchievements` læser tælleren fra det,
    // og den kopi vi har ovenfor er fra før vores egen patch.
    const opdateret = await ctx.db.get(udfordring.recipientId);
    if (opdateret !== null) await evaluerAchievements(ctx, opdateret, now);
  }

  await varslAfsender(ctx, udfordring, "expired");

  console.log("[Sladesh] udløbet", { challengeId: udfordring._id });
  return true;
}

/** Svaret på en afsendelse: udfordringen, og hvad den eventuelt låste op. */
export type SendSladeshResultat = {
  challengeId: Id<"sladeshChallenges">;
  nyeAchievements: string[];
};

export const sendSladesh = mutation({
  args: {
    recipientId: v.id("users"),
    /**
     * Stabil nøgle fra klienten. PÅKRÆVET med vilje.
     *
     * Det gamle repo gjorde den valgfri og faldt tilbage til id'et på det
     * dokument, den lige havde oprettet — en frisk værdi hver gang. Nøglen
     * beskyttede derfor kun, hvis klienten selv sendte en, og et gentaget
     * kald uden nøgle lavede en dublet. Ved at kræve den kan det ikke ske:
     * klienten skal danne én per forsøg (fx et uuid) og genbruge den ved
     * retry.
     */
    idempotencyKey: v.string(),
    channelId: v.optional(v.id("kanaler")),
    venue: v.optional(v.string()),
    location: v.optional(v.object({ lat: v.number(), lng: v.number() })),
    /** Overstyrer "nu" — kun til test. */
    now: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<SendSladeshResultat> => {
    const afsender = await requireCurrentUser(ctx);
    const now = args.now ?? Date.now();

    if (args.recipientId === afsender._id) {
      throw new ConvexError({
        code: "SELF_SLADESH",
        message: "Du kan ikke sende en Sladesh til dig selv.",
      });
    }

    // Idempotens FØRST: et gentaget kald må ikke løbe ind i cooldown-fejlen
    // for den udfordring, det selv oprettede.
    const eksisterende = await ctx.db
      .query("sladeshChallenges")
      .withIndex("by_idempotency_key", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey),
      )
      .first();

    if (eksisterende !== null) {
      if (erAfsluttetStatus(eksisterende.status)) {
        throw new ConvexError({
          code: SLADESH_ERRORS.SLADESH_ALREADY_RESOLVED,
          message: "Den Sladesh er allerede afgjort.",
        });
      }
      console.log("[Sladesh] idempotent genkald — samme udfordring", {
        challengeId: eksisterende._id,
      });
      // Tom med vilje. Det første kald låste op, og fejringen skal ikke komme to
      // gange, fordi nettet hakkede.
      return { challengeId: eksisterende._id, nyeAchievements: [] };
    }

    const modtager = await ctx.db.get(args.recipientId);
    if (modtager === null) {
      throw new ConvexError({
        code: SLADESH_ERRORS.RECIPIENT_NOT_FOUND,
        message: "Modtageren findes ikke.",
      });
    }

    // Modtageren skal være i en Kanal, afsenderen også er i.
    const deltKanal =
      args.channelId !== undefined
        ? afsender.joinedChannelIds.includes(args.channelId) &&
          modtager.joinedChannelIds.includes(args.channelId)
        : modtager.joinedChannelIds.some((id) =>
            afsender.joinedChannelIds.includes(id),
          );

    if (!deltKanal) {
      console.log("[Sladesh] afvist — ingen delt Kanal", {
        senderId: afsender._id,
        recipientId: args.recipientId,
      });
      throw new ConvexError({
        code: "NOT_A_MEMBER",
        message: "I deler ingen Kanal.",
      });
    }

    if (erCooldownAktiv(afsender.lastSladeshSentAt, now)) {
      console.log("[Sladesh] afvist — cooldown", { senderId: afsender._id });
      throw new ConvexError({
        code: SLADESH_ERRORS.COOLDOWN_ACTIVE,
        message: "Du har allerede sendt en Sladesh i denne 12-timers blok.",
      });
    }

    // Begge parter skal være frie. Det gamle repo tjekkede KUN modtageren, så
    // man kunne sende midt i sin egen igangværende Sladesh.
    for (const [rolle, bruger] of [
      ["afsender", afsender],
      ["modtager", modtager],
    ] as const) {
      const aktiv = await findActive(ctx, bruger._id);
      if (aktiv === null) continue;

      // En forældet udfordring blokerer ikke — den lukkes først.
      const blevUdloebet = await udloebHvisForaeldet(ctx, aktiv, now);
      if (blevUdloebet) continue;

      console.log("[Sladesh] afvist — aktiv udfordring", { rolle });
      throw new ConvexError({
        code: SLADESH_ERRORS.SLADESH_ACTIVE_ERROR,
        message:
          rolle === "afsender"
            ? "Du er selv midt i en Sladesh."
            : `${modtager.displayName} er allerede i gang med en Sladesh.`,
      });
    }

    const deadlineAt = now + SLADESH_TIME_LIMIT_MS;

    const challengeId = await ctx.db.insert("sladeshChallenges", {
      senderId: afsender._id,
      recipientId: args.recipientId,
      channelId: args.channelId,
      // Snapshot af navnene, så historikken ikke ændrer sig senere.
      senderName: afsender.displayName,
      recipientName: modtager.displayName,
      status: "pending",
      phase: "intro",
      createdAt: now,
      deadlineAt,
      updatedAt: now,
      venue: args.venue,
      location: args.location,
      idempotencyKey: args.idempotencyKey,
    });

    // Samme transaktion: begge parters tællere.
    await ctx.db.patch(afsender._id, {
      sladeshSent: (afsender.sladeshSent ?? 0) + 1,
      lastSladeshSentAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(args.recipientId, {
      // Tælles ved AFSENDELSE, ikke ved accept — som i det gamle repo.
      sladeshReceived: (modtager.sladeshReceived ?? 0) + 1,
      updatedAt: now,
    });

    // Convex' scheduler kører funktionen på det angivne tidspunkt, uanset om
    // nogen klient er forbundet. Den planlagte kørsel er en del af samme
    // transaktion: ruller indsættelsen tilbage, planlægges den heller ikke.
    await ctx.scheduler.runAt(deadlineAt, internal.sladesh.udloebSladesh, {
      challengeId,
    });

    /*
     * VARSLINGEN. Uden den var Sladesh appens eneste funktion med en hård
     * frist og ingen måde at få det at vide på: udfordringen dukkede op i
     * skallen, næste gang modtageren åbnede appen, og fristen løb
     * imens. Lå telefonen i lommen, var den tabt, før den var set.
     *
     * Push kom til appen efter Sladesh blev skrevet, og modulet blev ikke
     * koblet på — samme mangel som beacons havde.
     *
     * Planlagt frem for afventet, som alle andre push: udfordringen står, og
     * fristen løber, uanset om telefonen kan nås.
     */
    const varsling = sladeshVarsling(afsender.displayName);
    await ctx.scheduler.runAfter(0, internal.push.sendTilBrugere, {
      userIds: [args.recipientId],
      title: varsling.titel,
      body: varsling.tekst,
      // Per UDFORDRING. To Sladesh til den samme person kan ikke være i
      // gang samtidig — spærren ovenfor forhindrer det — så taggen kunne
      // være per bruger. Den er per udfordring alligevel, så en ny efter en
      // afsluttet ikke overskriver noget, modtageren stadig kigger på.
      tag: `sladesh-${challengeId}`,
      url: pushUrl("sladesh", args.channelId),
    });

    /*
     * OG RESTEN AF KANALEN. Udfordringen står nu; de andre skal kunne
     * følge med i den uden at have appen åben. Se `varslKanalen`.
     *
     * Slået op på ny frem for at bruge felterne herover: helperen tager
     * hele rækken, og den er lige indsat. Ét ekstra opslag i en mutation,
     * der allerede har skrevet, er billigere end to veje ind i den samme
     * tekst.
     */
    const indsat = await ctx.db.get(challengeId);
    if (indsat !== null) await varslKanalen(ctx, indsat, "sendt");

    // "Hævneren" afgøres her og ikke ved næste genstand. Se `udloebHvisForaeldet`.
    const opdateret = await ctx.db.get(afsender._id);
    const nyeAchievements =
      opdateret === null ? [] : await evaluerAchievements(ctx, opdateret, now);

    console.log("[Sladesh] sendt", {
      challengeId,
      senderId: afsender._id,
      recipientId: args.recipientId,
      frist: new Date(deadlineAt).toISOString(),
    });

    return { challengeId, nyeAchievements };
  },
});

// ---------------------------------------------------------------------------
// Bevisbilleder
// ---------------------------------------------------------------------------

/**
 * URL klienten kan uploade et bevisbillede til.
 *
 * Det gamle repo komprimerede billedet og lagde det i Firebase Storage, og
 * gemte kun download-URL'en i dokumentet — ikke base64, som typekommentaren
 * ellers antydede. Convex-pendanten er storage, og feltet er `v.id("_storage")`.
 */
/**
 * En persons afgjorte Sladesh, nyeste først — med beviserne.
 *
 * ## Hvorfor den findes
 *
 * Hver eneste gennemført Sladesh tager TO billeder, som `registrerBevis`
 * lægger i Convex-storage som `proofBeforeImage` og `proofAfterImage`. De
 * har ligget der siden appen blev bygget, og ingen skærm har nogensinde
 * vist dem. Lagringen blev betalt, billederne blev aldrig set.
 *
 * ## Hvem må se billederne
 *
 * RÆKKEN er synlig for alle, der deler Kanal med personen — det er samme
 * grænse som stillingen, og tallene står der allerede på personkortet.
 *
 * BILLEDERNE er kun synlige for de TO parter. Beviset blev taget til
 * afsenderen som svar på en udfordring, ikke til Kanalen: det er et foto
 * taget med telefonens kamera i en bar, og der er ansigter og lokaler i
 * baggrunden, som ingen har sagt ja til at dele bredt. Ser man rækken uden
 * at være part, får man udfaldet og intet billede.
 *
 * Grænsen er sat med vilje snævert og kan udvides. Den modsatte vej —
 * billeder, der har været synlige for hele Kanalen, og som man så trækker
 * tilbage — kan ikke gøres om.
 *
 * UDVIDET ÉN GANG, og kun på tid: `getLiveSladesh` viser billederne til hele
 * Kanalen, MENS udfordringen kører. Denne query — arkivet — er uændret og
 * viser dem stadig kun til de to parter. Det er den forskel, der gør
 * udvidelsen mulig uden at bryde løftet bagud: en aktiv udfordring lever
 * højst én frist, så intet billede taget før den ændring kan nås af den.
 * Skal arkivet nogensinde åbnes, er det en ny og rigtig beslutning, ikke en
 * konsekvens af denne.
 *
 * ## URL'erne slås op HER
 *
 * `getBevisUrl` findes og tager ét storage-id. Havde klienten brugt den,
 * ville en liste på ti udfordringer koste enogtyve opslag. Her slås de op
 * i samme query, som henter rækkerne.
 */
export const getSladeshHistorik = query({
  args: {
    userId: v.optional(v.id("users")),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const viewer = await requireCurrentUser(ctx);
    const targetId = args.userId ?? viewer._id;

    if (targetId !== viewer._id) {
      await requireCanViewUser(ctx, targetId);
    }

    // Som MODTAGER. Det er den retning, der har et bevis: afsenderen
    // trykker på en knap, modtageren drikker og fotograferer.
    const raekker = await ctx.db
      .query("sladeshChallenges")
      .withIndex("by_recipient_and_created_at", (q) =>
        q.eq("recipientId", targetId),
      )
      .order("desc")
      .take(args.limit ?? 10);

    const afgjorte = raekker.filter((r) => erAfsluttetStatus(r.status));

    // Drikkedagen afgoer, om en udenforstaaende ser billederne. Regnet ÉN
    // gang uden for loekken: den er den samme for hver raekke.
    const dayStart = getDrinkDayStart(Date.now());

    return await Promise.all(
      afgjorte.map(async (r) => {
        const erPart = viewer._id === r.senderId || viewer._id === r.recipientId;
        // `requireCanViewUser` ovenfor har allerede slaaet fast, at
        // betragteren deler Kanal med personen. Her afgoeres kun TIDEN.
        const maaSe = maaSeBeviser({
          erPart,
          afgjortAt: r.completedAt ?? r.createdAt,
          dayStart,
        });

        return {
          challengeId: r._id,
          status: r.status,
          senderName: r.senderName,
          recipientName: r.recipientName,
          createdAt: r.createdAt,
          completedAt: r.completedAt,
          venue: r.venue,
          /** Se `maaSeBeviser` for hvem der maa, og hvor laenge. */
          foerBillede:
            maaSe && r.proofBeforeImage !== undefined
              ? await ctx.storage.getUrl(r.proofBeforeImage)
              : null,
          efterBillede:
            maaSe && r.proofAfterImage !== undefined
              ? await ctx.storage.getUrl(r.proofAfterImage)
              : null,
        };
      }),
    );
  },
});

export const genererUploadUrl = mutation({
  args: {},
  handler: async (ctx): Promise<string> => {
    await requireCurrentUser(ctx);
    return await ctx.storage.generateUploadUrl();
  },
});

/** Henter en visnings-URL til et gemt bevisbillede. */
export const getBevisUrl = query({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args): Promise<string | null> => {
    await requireCurrentUser(ctx);
    return await ctx.storage.getUrl(args.storageId);
  },
});

const scannerFase = v.union(
  v.literal("awaiting_filled"),
  v.literal("filled_captured"),
  v.literal("awaiting_empty"),
  v.literal("empty_captured"),
);

/**
 * Rykker udfordringen frem gennem scanner-faserne, eventuelt med et billede.
 *
 * Kun MODTAGEREN må kalde den, og kun fremad. Et forsøg på at hoppe baglæns
 * eller gentage en fase afvises — det gamle repo ignorerede dem stille, hvilket
 * gjorde en klientfejl usynlig.
 */
export const registrerBevis = mutation({
  args: {
    challengeId: v.id("sladeshChallenges"),
    phase: scannerFase,
    storageId: v.optional(v.id("_storage")),
    now: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<void> => {
    const bruger = await requireCurrentUser(ctx);
    const now = args.now ?? Date.now();

    const udfordring = await ctx.db.get(args.challengeId);
    if (udfordring === null) {
      throw new ConvexError({
        code: "CHALLENGE_NOT_FOUND",
        message: "Udfordringen findes ikke.",
      });
    }

    if (udfordring.recipientId !== bruger._id) {
      console.log("[Sladesh] bevis afvist — ikke modtageren", {
        challengeId: args.challengeId,
        userId: bruger._id,
      });
      throw new ConvexError({
        code: "NOT_RECIPIENT",
        message: "Kun modtageren kan gennemføre en Sladesh.",
      });
    }

    if (erAfsluttetStatus(udfordring.status)) {
      throw new ConvexError({
        code: SLADESH_ERRORS.SLADESH_ALREADY_RESOLVED,
        message: "Den Sladesh er allerede afgjort.",
      });
    }

    if (erUdloebet(udfordring.deadlineAt, now)) {
      await udloebHvisForaeldet(ctx, udfordring, now);
      throw new ConvexError({
        code: "SLADESH_EXPIRED",
        message: "Tiden er løbet ud.",
      });
    }

    if (!erFremadrettet(udfordring.phase, args.phase)) {
      throw new ConvexError({
        code: "INVALID_PHASE_TRANSITION",
        message: `Kan ikke gå fra "${udfordring.phase}" til "${args.phase}".`,
      });
    }

    const felter: Record<string, unknown> = {
      phase: args.phase,
      // Første skridt væk fra intro gør udfordringen påbegyndt.
      status: "in_progress",
      updatedAt: now,
    };

    if (args.storageId !== undefined) {
      if (args.phase === "filled_captured") {
        felter.proofBeforeImage = args.storageId;
        felter.filledCapturedAt = now;
      } else if (args.phase === "empty_captured") {
        felter.proofAfterImage = args.storageId;
        felter.emptyCapturedAt = now;
      } else {
        throw new ConvexError({
          code: "UNEXPECTED_PROOF",
          message: `Fasen "${args.phase}" tager ikke et bevisbillede.`,
        });
      }
    }

    await ctx.db.patch(args.challengeId, felter);

    /*
     * DET FØRSTE BILLEDE er det første holdepunkt for, at modtageren
     * faktisk er i gang — frem for bare at have fået beskeden. Derfor
     * netop den fase og ikke `awaiting_filled`, som kun betyder, at
     * kameraet er åbnet.
     *
     * Det TOMME billede varsles ikke: det efterfølges af `afslutSladesh`
     * inden for sekunder, og "er i gang" fulgt af "klarede den" er hele
     * historien. En besked imellem dem ville sige det samme to gange.
     */
    if (args.phase === "filled_captured") {
      await varslKanalen(ctx, udfordring, "igang");
    }

    console.log("[Sladesh] fase rykket frem", {
      challengeId: args.challengeId,
      fra: udfordring.phase,
      til: args.phase,
      medBevis: args.storageId !== undefined,
    });
  },
});

// ---------------------------------------------------------------------------
// Afslutning
// ---------------------------------------------------------------------------

/** Fælles guard: hent udfordringen og bekræft at kalderen er modtageren. */
async function hentSomModtager(
  ctx: Ctx,
  challengeId: Id<"sladeshChallenges">,
): Promise<{ udfordring: Doc<"sladeshChallenges">; bruger: Doc<"users"> }> {
  const bruger = await requireCurrentUser(ctx);
  const udfordring = await ctx.db.get(challengeId);

  if (udfordring === null) {
    throw new ConvexError({
      code: "CHALLENGE_NOT_FOUND",
      message: "Udfordringen findes ikke.",
    });
  }
  if (udfordring.recipientId !== bruger._id) {
    throw new ConvexError({
      code: "NOT_RECIPIENT",
      message: "Kun modtageren kan afslutte en Sladesh.",
    });
  }
  if (erAfsluttetStatus(udfordring.status)) {
    throw new ConvexError({
      code: SLADESH_ERRORS.SLADESH_ALREADY_RESOLVED,
      message: "Den Sladesh er allerede afgjort.",
    });
  }

  return { udfordring, bruger };
}

/** Gennemfør. Kræver at begge beviser er registreret. */
export const afslutSladesh = mutation({
  args: {
    challengeId: v.id("sladeshChallenges"),
    now: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<{ nyeAchievements: string[] }> => {
    const now = args.now ?? Date.now();
    const { udfordring, bruger } = await hentSomModtager(ctx, args.challengeId);

    if (udfordring.phase !== "empty_captured") {
      throw new ConvexError({
        code: "INVALID_PHASE_TRANSITION",
        message:
          `En Sladesh kan kun gennemføres fra "empty_captured" — ` +
          `den står på "${udfordring.phase}".`,
      });
    }

    if (erUdloebet(udfordring.deadlineAt, now)) {
      await udloebHvisForaeldet(ctx, udfordring, now);
      throw new ConvexError({
        code: "SLADESH_EXPIRED",
        message: "Tiden er løbet ud.",
      });
    }

    await ctx.db.patch(args.challengeId, {
      status: "completed",
      phase: "completed",
      completedAt: now,
      updatedAt: now,
    });

    await ctx.db.patch(bruger._id, {
      sladeshCompletedCount: (bruger.sladeshCompletedCount ?? 0) + 1,
      updatedAt: now,
    });

    await varslAfsender(ctx, udfordring, "completed");

    // "På falderebet". Tælleren og `completedAt` er skrevet ovenfor.
    const opdateret = await ctx.db.get(bruger._id);
    const nyeAchievements =
      opdateret === null ? [] : await evaluerAchievements(ctx, opdateret, now);

    console.log("[Sladesh] gennemført", { challengeId: args.challengeId });
    return { nyeAchievements };
  },
});

/** Giv op. Kun modtageren selv. */
export const opgivSladesh = mutation({
  args: {
    challengeId: v.id("sladeshChallenges"),
    now: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<void> => {
    const now = args.now ?? Date.now();
    const { udfordring, bruger } = await hentSomModtager(ctx, args.challengeId);

    await ctx.db.patch(args.challengeId, {
      status: "failed",
      phase: "failed",
      updatedAt: now,
    });

    await ctx.db.patch(bruger._id, {
      sladeshFailedCount: (bruger.sladeshFailedCount ?? 0) + 1,
      updatedAt: now,
    });

    await varslAfsender(ctx, udfordring, "failed");

    console.log("[Sladesh] opgivet", { challengeId: args.challengeId });
  },
});

// ---------------------------------------------------------------------------
// Udløb
// ---------------------------------------------------------------------------

/**
 * Planlagt af `sendSladesh` til at køre præcis ved `deadlineAt`.
 *
 * `internalMutation` betyder at den ikke kan kaldes fra en klient — kun af
 * Convex selv gennem scheduleren.
 *
 * Idempotent: har modtageren nået at gennemføre eller opgive, gør den intet.
 */
export const udloebSladesh = internalMutation({
  args: { challengeId: v.id("sladeshChallenges") },
  handler: async (ctx, args): Promise<void> => {
    const udfordring = await ctx.db.get(args.challengeId);
    if (udfordring === null) return;

    // `tvungen`, fordi scheduleren fyrer PRÆCIS ved fristen og `erUdloebet`
    // er streng. Hele udløbet — status, fejltælleren og varslingen til
    // afsenderen — lå her i en kopi for sig; nu er der ét sted.
    const blevUdloebet = await udloebHvisForaeldet(
      ctx,
      udfordring,
      Date.now(),
      true,
    );

    if (!blevUdloebet) {
      console.log("[Sladesh] allerede afgjort — udløb springes over", {
        challengeId: args.challengeId,
        status: udfordring.status,
      });
      return;
    }

    console.log("[Sladesh] udløbet af scheduleren", {
      challengeId: args.challengeId,
    });
  },
});

/**
 * Sikkerhedsnet: fanger udfordringer hvis planlagte udløb aldrig kørte.
 *
 * Scheduleren er pålidelig, men en udfordring oprettet før denne kode blev
 * deployet har ingen planlagt kørsel, og et deployment der har været nede kan
 * i teorien misse en. Uden dette ville sådan en udfordring blokere begge
 * parter for evigt, fordi den tæller som aktiv.
 *
 * Kører hver 10. minut via convex/crons.ts.
 */
export const fejlEfterladte = internalMutation({
  args: {},
  handler: async (ctx): Promise<number> => {
    const now = Date.now();
    let antal = 0;

    for (const status of AKTIVE_STATUSSER) {
      const kandidater = await ctx.db
        .query("sladeshChallenges")
        .withIndex("by_status", (q) => q.eq("status", status))
        .take(100);

      for (const udfordring of kandidater) {
        if (await udloebHvisForaeldet(ctx, udfordring, now)) antal++;
      }
    }

    if (antal > 0) {
      console.log("[Sladesh] efterladte udfordringer lukket", { antal });
    }
    return antal;
  },
});

/**
 * Den Sladesh, der kører i Kanalen LIGE NU — med beviserne, mens de kommer.
 *
 * ## Hvorfor denne findes ved siden af `getSladeshHistorik`
 *
 * De to har med vilje hver sin grænse for, hvem der ser billederne, og
 * forskellen er TIDEN:
 *
 *   live       mens udfordringen kører      hele Kanalen ser billederne
 *   historik   når den er afgjort           kun de to parter
 *
 * Det er ikke en inkonsekvens. En Sladesh er noget, Kanalen ser på, mens den
 * sker — det er hele legen, og indtil nu skete den usynligt for alle andre
 * end de to. Et arkiv er noget andet: det er billeder fra en bar, med
 * ansigter og lokaler i baggrunden, som stadig ligger dér om et halvt år.
 *
 * ## Den udvider ikke bagud
 *
 * Fordi kun AKTIVE udfordringer svares på, og en aktiv udfordring lever
 * højst én frist, kan denne query ikke vise et eneste billede taget før
 * den blev udrullet. Alt, der allerede ligger i storage, er taget under det
 * snævre løfte og bliver dér — `getSladeshHistorik` er uændret.
 *
 * Det var betingelsen for overhovedet at kunne udvide: den anden vej —
 * billeder, der har været synlige for hele Kanalen, og som man så trækker
 * tilbage — kan ikke gøres om.
 *
 * Modtageren får det at vide på selve optagelsesskærmen, se
 * `SladeshOvertagelse.tsx`. Man skal ikke opdage bagefter, hvem der kiggede
 * med.
 *
 * ## Kun medlemmer
 *
 * `requireKanalMedlem` er samme grænse som stillingen. "Hele Kanalen" og
 * ikke "alle": appen har ingen offentlig flade, og det skal den blive ved
 * med ikke at have.
 */
export const getLiveSladesh = query({
  args: {
    channelId: v.id("kanaler"),
    /** Overstyrer "nu" — kun til test. */
    now: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now();
    await requireKanalMedlem(ctx, args.channelId);

    // Bagud fra to gange fristen. Én ville være nok for en udfordring, der
    // opfører sig, men en pending, hvis planlagte lukning aldrig skete,
    // ryddes først af cron'en, når fristen er løbet — og indtil da skal den
    // stadig kunne findes, saa `deadlineAt`-tjekket nedenfor kan afvise den.
    const fra = now - 2 * SLADESH_TIME_LIMIT_MS;

    const raekker = await ctx.db
      .query("sladeshChallenges")
      .withIndex("by_kanal_and_created_at", (q) =>
        q.eq("channelId", args.channelId).gte("createdAt", fra),
      )
      .collect();

    // Grænsen for hvem der ser billederne, som en prøvet funktion. Se
    // `erLiveNu` i sladeshRules.ts for hvorfor den ikke er to linjer her.
    const aktive = raekker.filter((r) => erLiveNu(r.status, r.deadlineAt, now));

    return await Promise.all(
      aktive.map(async (r) => ({
        challengeId: r._id,
        senderId: r.senderId,
        recipientId: r.recipientId,
        senderName: r.senderName,
        recipientName: r.recipientName,
        deadlineAt: r.deadlineAt,
        phase: r.phase,
        // `null` og ikke udeladt: skærmen skal kunne skelne "ikke taget
        // endnu" fra "taget", og den forskel ER fremdriften.
        foerBillede:
          r.proofBeforeImage !== undefined
            ? await ctx.storage.getUrl(r.proofBeforeImage)
            : null,
        efterBillede:
          r.proofAfterImage !== undefined
            ? await ctx.storage.getUrl(r.proofAfterImage)
            : null,
      })),
    );
  },
});
