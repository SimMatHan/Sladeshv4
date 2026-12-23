/**
 * Hvem der har overhalet hvem.
 *
 * Ren regning uden React, så den kan prøves for sig. Rækkefølgen er
 * stillingens egen: ved lige mange ligger den forrest, der nåede dertil
 * først. En overhaling er derfor præcis det, man ser på listen — en række,
 * der glider forbi en anden — og ikke en regel ved siden af.
 */

type Raekke = { userId: string; drinksToday: number };

/** Det, der skal huskes fra sidst for at kunne se en forskel. */
export type Husket = {
  dag: number;
  antal: number;
  /** Fra 1. */
  plads: number;
  over: string[];
  /** Alle, man har ligget foran, siden man sidst så på stillingen. */
  under: string[];
};

export type Skridt<R> = {
  /** Samme objekt som før, når intet er ændret. */
  husket: Husket | undefined;
  /** Dem, man selv lige er gået forbi. Den bedst placerede først. */
  forbi: R[];
};

export function foelgStilling<R extends Raekke>(
  husket: Husket | undefined,
  raekker: readonly R[],
  minUserId: string,
  dag: number,
  serStilling: boolean,
): Skridt<R> {
  const nummer = raekker.findIndex((raekke) => raekke.userId === minUserId);
  if (nummer === -1) return { husket, forbi: [] };

  const { drinksToday: antal } = raekker[nummer];
  const efter = raekker.slice(nummer + 1);
  const under = efter.map((raekke) => raekke.userId);
  const nyt: Husket = {
    dag,
    antal,
    plads: nummer + 1,
    over: raekker.slice(0, nummer).map((raekke) => raekke.userId),
    under,
  };

  // Færre end før er en fortrydelse. Den, man kom forbi ved en fejl, har ikke
  // overhalet nogen, fordi fejlen blev rettet.
  if (husket === undefined || husket.dag !== dag || antal < husket.antal) {
    return { husket: nyt, forbi: [] };
  }

  if (!serStilling) nyt.under = [...new Set([...husket.under, ...under])];

  const forbi =
    antal > husket.antal
      ? // Den, der ikke har drukket noget, er ikke med i løbet endnu.
        efter.filter((r) => r.drinksToday > 0 && husket.over.includes(r.userId))
      : [];

  return { husket: ens(husket, nyt) ? husket : nyt, forbi };
}

/** Dem, der er gået forbi, siden man sidst så på stillingen. */
export function gaaetForbiMig<R extends Raekke>(
  husket: Husket | undefined,
  raekker: readonly R[],
  minUserId: string,
): R[] {
  const nummer = raekker.findIndex((raekke) => raekke.userId === minUserId);
  if (husket === undefined || nummer === -1 || raekker[nummer].drinksToday === 0) {
    return [];
  }
  return raekker
    .slice(0, nummer)
    .filter((raekke) => husket.under.includes(raekke.userId));
}

function ens(a: Husket, b: Husket): boolean {
  return (
    a.antal === b.antal &&
    a.plads === b.plads &&
    a.over.join() === b.over.join() &&
    a.under.join() === b.under.join()
  );
}
