import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  action,
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { getDrinkDayStart } from "./constants";
import { erUdeIDag } from "./drinkRules";
import { naesteDrikkedag } from "./historik";
import { requireCurrentUser, requireKanalMedlem } from "./identity";
import {
  AFSENDER_STANDARD_NAVN,
  erReaktion,
  medReaktion,
  type Reaktion,
} from "./messageRules";
import { erGyldigtBillede } from "./profilbilledeRules";
import { pushUrl } from "./pushRules";
import {
  rensStorytekst,
  STORY_MAKS_BYTES,
  storyVarsling,
  vaelgTilAvisen,
} from "./storyRules";

/**
 * Aftenens billeder.
 *
 * Hver har ét pr. drikkedag, i den Kanal, man lægger det op i. De er synlige for
 * Kanalen, til avisen udkommer kl. 10. Den tager op til tre med, og resten
 * slettes, rækken og filen. Findes ikke i standard-Kanalen, hvor alle er med.
 */

export type Story = {
  storyId: Id<"stories">;
  userId: Id<"users">;
  navn: string;
  emoji?: string;
  farve?: string;
  url: string;
  tekst?: string;
  createdAt: number;
  erMin: boolean;
  /** Har jeg set den? */
  set: boolean;
  /** Hvem der har set den. Kun til den, der har taget den. */
  setAf?: string[];
  reaktioner: Reaktion<Id<"users">>[];
};

/** `null`, hvor der ikke kan være billeder. */
export const getStories = query({
  args: { channelId: v.id("kanaler") },
  handler: async (
    ctx,
    { channelId },
  ): Promise<{ kanTage: boolean; stories: Story[] } | null> => {
    const { user, kanal } = await requireKanalMedlem(ctx, channelId);
    if (!kanHaveStories(kanal)) return null;

    const dayStart = getDrinkDayStart(Date.now());
    const stories: Story[] = [];
    for (const story of await ctx.db
      .query("stories")
      .withIndex("by_kanal_and_dag", (q) =>
        q.eq("channelId", channelId).eq("dayStart", dayStart),
      )
      .collect()) {
      const url = await ctx.storage.getUrl(story.billede);
      if (url === null) continue;
      const erMin = story.userId === user._id;
      stories.push({
        storyId: story._id,
        userId: story.userId,
        navn: story.navn,
        emoji: story.emoji,
        farve: story.farve,
        url,
        tekst: story.tekst,
        createdAt: story.createdAt,
        erMin,
        set: erMin || story.set.some((r) => r.userId === user._id),
        setAf: erMin ? story.set.map((r) => r.navn) : undefined,
        reaktioner: story.reaktioner,
      });
    }

    return {
      kanTage:
        erUdeIDag(user, dayStart) &&
        (await dagensStory(ctx, user._id, dayStart)) === null,
      stories,
    };
  },
});

export type Avisbillede = Pick<
  Story,
  "storyId" | "userId" | "navn" | "emoji" | "farve" | "url" | "tekst" | "createdAt" | "erMin"
>;

/** Billederne i avisen fra en bestemt aften. Det første er forsiden. */
export const getAvisbilleder = query({
  args: { channelId: v.id("kanaler"), dayStart: v.number() },
  handler: async (ctx, { channelId, dayStart }): Promise<Avisbillede[]> => {
    const { user } = await requireKanalMedlem(ctx, channelId);
    const valgte = (
      await ctx.db
        .query("stories")
        .withIndex("by_kanal_and_dag", (q) =>
          q.eq("channelId", channelId).eq("dayStart", dayStart),
        )
        .collect()
    )
      .filter((story) => story.avisplads !== undefined)
      .sort((a, b) => a.avisplads! - b.avisplads!);

    const svar: Avisbillede[] = [];
    for (const story of valgte) {
      const url = await ctx.storage.getUrl(story.billede);
      if (url === null) continue;
      svar.push({
        storyId: story._id,
        userId: story.userId,
        navn: story.navn,
        emoji: story.emoji,
        farve: story.farve,
        url,
        tekst: story.tekst,
        createdAt: story.createdAt,
        erMin: story.userId === user._id,
      });
    }
    return svar;
  },
});

/** Kommer med i kaldet og ikke gennem en upload-adresse. Se profilbilleder.ts. */
export const gemStory = action({
  args: {
    channelId: v.id("kanaler"),
    billede: v.bytes(),
    tekst: v.optional(v.string()),
  },
  handler: async (ctx, { channelId, billede, tekst }): Promise<void> => {
    if ((await ctx.auth.getUserIdentity()) === null) {
      throw new ConvexError({
        code: "NOT_AUTHENTICATED",
        message: "Du skal være logget ind.",
      });
    }
    if (!erGyldigtBillede(billede, STORY_MAKS_BYTES)) {
      throw new ConvexError({
        code: "INVALID_IMAGE",
        message: "Billedet kunne ikke bruges. Prøv et andet.",
      });
    }

    const id = await ctx.storage.store(new Blob([billede], { type: "image/jpeg" }));
    try {
      await ctx.runMutation(internal.stories.saetStory, {
        channelId,
        billede: id,
        tekst,
      });
    } catch (fejl) {
      await ctx.storage.delete(id);
      throw fejl;
    }
  },
});

export const saetStory = internalMutation({
  args: {
    channelId: v.id("kanaler"),
    billede: v.id("_storage"),
    tekst: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<void> => {
    const { user, kanal } = await requireKanalMedlem(ctx, args.channelId);
    if (!kanHaveStories(kanal)) {
      throw new ConvexError({
        code: "NO_STORIES_HERE",
        message: "Billeder kan kun deles i jeres egne Kanaler.",
      });
    }

    const now = Date.now();
    const dayStart = getDrinkDayStart(now);
    if (!erUdeIDag(user, dayStart)) {
      throw new ConvexError({
        code: "NOT_OUT",
        message: "Man skal være ude i aften for at dele et billede.",
      });
    }
    // Læst og skrevet i samme transaktion, så to telefoner ikke kan nå to.
    if ((await dagensStory(ctx, user._id, dayStart)) !== null) {
      throw new ConvexError({
        code: "STORY_ALREADY_TAKEN",
        message: "Du har allerede delt et billede i aften.",
      });
    }

    const tekst = rensStorytekst(args.tekst);
    const navn = navnPaa(user);
    const storyId = await ctx.db.insert("stories", {
      userId: user._id,
      channelId: kanal._id,
      dayStart,
      billede: args.billede,
      tekst,
      navn,
      emoji: user.emoji,
      farve: user.avatarColor,
      createdAt: now,
      set: [],
      reaktioner: [],
    });
    console.log("[Story] delt", { storyId, kanal: kanal._id });

    // Kun om aftenens første. Ellers var ti venner ti bip.
    if (kanal.sidsteStory === dayStart) return;
    await ctx.db.patch(kanal._id, { sidsteStory: dayStart });
    const varsling = storyVarsling(navn, kanal.name, tekst);
    await ctx.scheduler.runAfter(0, internal.push.sendTilBrugere, {
      userIds: kanal.members.filter((userId) => userId !== user._id),
      title: varsling.titel,
      body: varsling.tekst,
      tag: `story-${kanal._id}`,
      url: pushUrl("story", kanal._id),
      // Kl. 10 er billedet væk.
      levetidMs: naesteDrikkedag(dayStart) - now,
    });
  },
});

/** Jeg har set den. */
export const setStory = mutation({
  args: { storyId: v.id("stories") },
  handler: async (ctx, { storyId }): Promise<void> => {
    const fundet = await findStory(ctx, storyId);
    if (fundet === null) return;
    const { story, user } = fundet;
    if (story.userId === user._id) return;
    if (story.set.some((r) => r.userId === user._id)) return;
    await ctx.db.patch(storyId, {
      set: [...story.set, { userId: user._id, navn: navnPaa(user) }],
    });
  },
});

export const reagerPaaStory = mutation({
  args: { storyId: v.id("stories"), emoji: v.union(v.string(), v.null()) },
  handler: async (ctx, { storyId, emoji }): Promise<void> => {
    if (emoji !== null && !erReaktion(emoji)) {
      throw new ConvexError({
        code: "INVALID_REACTION",
        message: "Den reaktion findes ikke.",
      });
    }
    const fundet = await findStory(ctx, storyId);
    if (fundet === null) return;
    const { story, user } = fundet;
    // Reaktionerne vælger forsiden, så man kan ikke stemme på sig selv. Og ikke
    // efter at den er trykt.
    if (story.userId === user._id || story.avisplads !== undefined) return;
    await ctx.db.patch(storyId, {
      reaktioner: medReaktion(
        story.reaktioner,
        { userId: user._id, navn: navnPaa(user) },
        emoji,
      ),
    });
  },
});

/**
 * Fjerner billedet for alle, også fra avisen.
 *
 * Alle i Kanalen kan. Den, der er på et billede, skal kunne få det væk med det
 * samme og ikke først overtale den, der tog det. En admin kan også udefra.
 *
 * Er aftenen ikke slut, kan den, der tog det, dele et nyt.
 */
export const fjernStory = mutation({
  args: { storyId: v.id("stories") },
  handler: async (ctx, { storyId }): Promise<void> => {
    const user = await requireCurrentUser(ctx);
    const story = await ctx.db.get(storyId);
    // To kan trykke på samme tid. Den er væk, og det var det, man ville.
    if (story === null) return;
    if (story.userId !== user._id && user.isAdmin !== true) {
      await requireKanalMedlem(ctx, story.channelId);
    }
    await sletStory(ctx, story);
    console.log("[Story] fjernet", { storyId, af: user._id });
  },
});

/**
 * Sætter aftenens billeder i avisen. Kaldes, når den udkommer, og før
 * `sletUdloebneStories`, som tager resten.
 */
export async function saetIAvisen(
  ctx: MutationCtx,
  channelId: Id<"kanaler">,
  dayStart: number,
): Promise<void> {
  const stories = await ctx.db
    .query("stories")
    .withIndex("by_kanal_and_dag", (q) =>
      q.eq("channelId", channelId).eq("dayStart", dayStart),
    )
    .collect();
  for (const [avisplads, { _id }] of vaelgTilAvisen(stories).entries()) {
    // Hvem der har set det, er der ikke brug for mere.
    await ctx.db.patch(_id, { avisplads, set: [] });
  }
}

/** Alt fra aftener, der er slut, og som ikke kom i avisen. */
export async function sletUdloebneStories(ctx: MutationCtx, now: number): Promise<void> {
  const udloebne = await ctx.db
    .query("stories")
    .withIndex("by_avisplads_and_dag", (q) =>
      q.eq("avisplads", undefined).lt("dayStart", getDrinkDayStart(now)),
    )
    // Resten tages næste time.
    .take(200);
  for (const story of udloebne) await sletStory(ctx, story);
  if (udloebne.length > 0) console.log("[Story] slettet", { antal: udloebne.length });
}

/** Rækken og filen. */
export async function sletStory(ctx: MutationCtx, story: Doc<"stories">): Promise<void> {
  await ctx.db.delete(story._id);
  await ctx.storage.delete(story.billede);
}

function kanHaveStories(kanal: Doc<"kanaler">): boolean {
  return !kanal.isDefault && kanal.archived !== true;
}

const navnPaa = (user: Doc<"users">) => user.displayName.trim() || AFSENDER_STANDARD_NAVN;

async function dagensStory(
  ctx: { db: QueryCtx["db"] },
  userId: Id<"users">,
  dayStart: number,
): Promise<Doc<"stories"> | null> {
  return await ctx.db
    .query("stories")
    .withIndex("by_user_and_dag", (q) => q.eq("userId", userId).eq("dayStart", dayStart))
    .first();
}

/** `null`, hvis den er slettet, mens man så på den. */
async function findStory(ctx: MutationCtx, storyId: Id<"stories">) {
  const story = await ctx.db.get(storyId);
  if (story === null) return null;
  const { user } = await requireKanalMedlem(ctx, story.channelId);
  return { story, user };
}
