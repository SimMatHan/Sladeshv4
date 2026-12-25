import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  action,
  internalMutation,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import { requireAdmin, requireCurrentUser } from "./identity";
import { erGyldigtBillede } from "./profilbilledeRules";

/**
 * Profilbilleder.
 *
 * Alle avatarer i appen slår op i ét svar herfra. Så skifter et nyt billede
 * overalt på én gang, også på gamle beskeder og aviser, og de andre
 * forespørgsler skal ikke kende til det.
 *
 * Egen tabel og ikke et felt på `users`. Brugerrækken ændrer sig, hver gang
 * nogen logger eller flytter sig, og så skulle svaret regnes om hos alle.
 */

/** Billedernes adresser efter bruger-id: ens eget og dem, man deler Kanal med. */
export const getProfilbilleder = query({
  args: {},
  handler: async (ctx): Promise<Record<string, string>> => {
    const mig = await requireCurrentUser(ctx);

    const synlige = new Set<Id<"users">>([mig._id]);
    for (const channelId of mig.joinedChannelIds) {
      const kanal = await ctx.db.get(channelId);
      for (const userId of kanal?.members ?? []) synlige.add(userId);
    }

    const svar: Record<string, string> = {};
    for (const raekke of await ctx.db.query("profilbilleder").collect()) {
      // Admin ser alle, for det er dem, der kan fjerne et billede.
      if (!synlige.has(raekke.userId) && mig.isAdmin !== true) continue;
      const url = await ctx.storage.getUrl(raekke.billede);
      if (url !== null) svar[raekke.userId] = url;
    }
    return svar;
  },
});

/**
 * Gemmer et nyt billede.
 *
 * Billedet kommer med i kaldet og ikke gennem en upload-adresse. Med den skulle
 * telefonen sende et id på en fil tilbage, og det kunne være en andens.
 */
export const gemProfilbillede = action({
  args: { billede: v.bytes() },
  handler: async (ctx, { billede }): Promise<void> => {
    if ((await ctx.auth.getUserIdentity()) === null) {
      throw new ConvexError({
        code: "NOT_AUTHENTICATED",
        message: "Du skal være logget ind.",
      });
    }
    if (!erGyldigtBillede(billede)) {
      throw new ConvexError({
        code: "INVALID_IMAGE",
        message: "Billedet kunne ikke bruges. Prøv et andet.",
      });
    }

    const id = await ctx.storage.store(new Blob([billede], { type: "image/jpeg" }));
    try {
      await ctx.runMutation(internal.profilbilleder.saetProfilbillede, { billede: id });
    } catch (fejl) {
      await ctx.storage.delete(id);
      throw fejl;
    }
  },
});

export const saetProfilbillede = internalMutation({
  args: { billede: v.id("_storage") },
  handler: async (ctx, { billede }): Promise<void> => {
    const mig = await requireCurrentUser(ctx);
    await fjern(ctx, mig._id);
    await ctx.db.insert("profilbilleder", { userId: mig._id, billede });
    console.log("[Profilbillede] gemt", { userId: mig._id });
  },
});

/** Fjerner ens eget. En admin kan fjerne andres, hvis et billede er over stregen. */
export const fjernProfilbillede = mutation({
  args: { userId: v.optional(v.id("users")) },
  handler: async (ctx, args): Promise<void> => {
    const mig = await requireCurrentUser(ctx);
    const userId = args.userId ?? mig._id;
    if (userId !== mig._id) await requireAdmin(ctx);
    await fjern(ctx, userId);
    console.log("[Profilbillede] fjernet", { userId, af: mig._id });
  },
});

/** Rækken og filen. Et fjernet billede skal være væk og ikke bare skjult. */
async function fjern(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  const raekker = await ctx.db
    .query("profilbilleder")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const raekke of raekker) {
    await ctx.db.delete(raekke._id);
    await ctx.storage.delete(raekke.billede);
  }
}
