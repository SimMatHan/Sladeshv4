import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { avisVarsling, erUdgivelsestid, lavForside } from "./avisRules";
import { forrigeDrikkedag, getDrinkDayStart } from "./constants";
import { hentKanaldag } from "./historik";
import { pushUrl } from "./pushRules";
import { saetIAvisen, sletUdloebneStories } from "./stories";

/**
 * Avisen er på gaden: en notifikation til alle i Kanalen, også dem, der blev
 * hjemme.
 *
 * Kører hver time og afgør selv, om klokken er 10 i Danmark. Se paamindelser.ts
 * for hvorfor. Var der ikke stof til en avis, bliver der ikke sendt noget.
 *
 * Her og ikke i sit eget job bliver aftenens billeder også ryddet. Avisen skal
 * vælge først, og det kan to jobs på samme minut ikke love hinanden.
 */
export const udgivAviser = internalMutation({
  args: {
    /** Kun til test. Uden den er det nu. */
    now: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<void> => {
    const now = args.now ?? Date.now();
    if (erUdgivelsestid(now)) await udgiv(ctx, now);
    // Hver time og ikke kun kl. 10: missede jobbet den, skal billederne stadig væk.
    await sletUdloebneStories(ctx, now);
  },
});

async function udgiv(ctx: MutationCtx, now: number): Promise<void> {
  const dayStart = forrigeDrikkedag(getDrinkDayStart(now));
  for (const kanal of await ctx.db.query("kanaler").collect()) {
    if (kanal.archived === true || kanal.members.length === 0) continue;
    // En genkørsel i samme time må ikke sende igen.
    if (kanal.sidsteAvis === dayStart) continue;

    const stof = lavForside(await hentKanaldag(ctx, kanal, dayStart), dayStart);
    if (stof === undefined) continue;
    await ctx.db.patch(kanal._id, { sidsteAvis: dayStart });
    await saetIAvisen(ctx, kanal._id, dayStart);

    const varsling = avisVarsling(kanal.name, stof.forside);
    await ctx.scheduler.runAfter(0, internal.push.sendTilBrugere, {
      userIds: kanal.members,
      title: varsling.titel,
      body: varsling.tekst,
      tag: `avis-${kanal._id}`,
      url: pushUrl("avis", kanal._id, { dag: dayStart }),
    });
    console.log("[Avis] udgivet", {
      kanal: kanal._id,
      modtagere: kanal.members.length,
    });
  }
}
