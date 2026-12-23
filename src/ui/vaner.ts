import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";

/**
 * Det, log-arket ved om, hvad du plejer.
 *
 * Udledt af egne logninger, uden ny backend. Fortrydelser og nulstillinger
 * tæller ikke med, og det gør den genstand, der blev fortrudt, heller ikke:
 * den er ikke en vane, og "Samme igen" må ikke foreslå den.
 */

/** Hvor mange logninger tilbage vanerne udledes af. */
const HISTORIK_DYBDE = 120;

/**
 * Argumenterne til opslaget. Delt, fordi skallen holder det SAMME opslag
 * åbent, så svaret ligger klar, når arket åbner — se App.tsx. Convex deler ét
 * abonnement mellem kald med ens argumenter.
 *
 * Det bliver ikke gemt på telefonen som stillingen gør. Logningerne bærer
 * positioner, og dem gemmer appen ikke — se lib/oejebliksbillede.ts.
 */
export const VANER_ARGUMENTER = { limit: HISTORIK_DYBDE } as const;

/** Tre ved siden af den store knap. De skal kunne stå på én linje eller to. */
const ANTAL_SAEDVANLIGE = 3;

type Logning = FunctionReturnType<
  typeof api.drinkLogs.getDrinkLogsForUser
>[number];

export type Vane = { categoryId: string; variationName: string };

export type Vaner = {
  /** Den seneste genstand, og hvornår. Det er den, "Samme igen" logger. */
  sidste?: Vane & { timestamp: number };
  /** De hyppigste, uden den sidste. */
  saedvanlige: Vane[];
};

export function udledVaner(logs: readonly Logning[] | undefined): Vaner {
  if (logs === undefined) return { saedvanlige: [] };

  const fortrudte = new Set(logs.map((log) => log.removesLogId));
  const rigtige = logs.filter(
    (log) =>
      log.isReset !== true && log.action !== "remove" && !fortrudte.has(log._id),
  );

  // Serveren svarer med den nyeste først.
  const sidste = rigtige[0];

  const talt = new Map<string, Vane & { antal: number }>();
  for (const { categoryId, variationName } of rigtige) {
    if (
      categoryId === sidste.categoryId &&
      variationName === sidste.variationName
    ) {
      continue;
    }
    const noegle = `${categoryId}::${variationName}`;
    const kendt = talt.get(noegle);
    if (kendt === undefined) {
      talt.set(noegle, { categoryId, variationName, antal: 1 });
    } else {
      kendt.antal++;
    }
  }

  return {
    sidste,
    saedvanlige: [...talt.values()]
      .sort((a, b) => b.antal - a.antal)
      .slice(0, ANTAL_SAEDVANLIGE),
  };
}

/** "for 32 min siden". Tomt, når det er så længe siden, at det er ligegyldigt. */
export function siden(tidspunkt: number): string | undefined {
  const minutter = Math.max(0, Math.round((Date.now() - tidspunkt) / 60000));
  if (minutter < 1) return "lige nu";
  if (minutter < 60) return `for ${minutter} min siden`;
  const timer = Math.round(minutter / 60);
  return timer <= 12 ? `for ${timer} t siden` : undefined;
}
