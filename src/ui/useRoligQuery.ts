import { useMemo } from "react";
import { useQueries, type RequestForQueries } from "convex/react";
import type {
  FunctionArgs,
  FunctionReference,
  FunctionReturnType,
} from "convex/server";

/**
 * Som `useQuery`, men et afslag bliver til et svar i stedet for et nedbrud.
 *
 * Til opslag på en ANDEN person, hvor det er en normal tilstand, at serveren
 * siger nej: har de forladt Kanalen, må man ikke længere se dem. `useQuery`
 * kaster den fejl under tegningen, og så falder hele skærmen — også
 * Sladesh-overtagelsen, hvor der er et ur, der løber.
 *
 * `undefined` er "henter", `null` er "fik vi ikke".
 *
 * `noegle` skal skifte, når argumenterne gør. Argumenterne er et nyt objekt
 * ved hver tegning, og `useQueries` ville starte forfra hver gang.
 */
export function useRoligQuery<Q extends FunctionReference<"query">>(
  query: Q,
  args: FunctionArgs<Q> | "skip",
  noegle: string | undefined,
): FunctionReturnType<Q> | null | undefined {
  const opslag = useMemo(
    (): RequestForQueries => (args === "skip" ? {} : { svar: { query, args } }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se ovenfor
    [noegle],
  );
  const svar: unknown = useQueries(opslag).svar;
  return svar instanceof Error ? null : (svar as FunctionReturnType<Q> | undefined);
}
