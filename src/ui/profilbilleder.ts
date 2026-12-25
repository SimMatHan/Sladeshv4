import { createContext, useContext } from "react";

/**
 * Alles profilbilleder, efter bruger-id.
 *
 * Hentes ét sted, i App.tsx, og læses af hver avatar. En avatar uden for
 * konteksten viser bare emojien.
 */
export const Profilbilleder = createContext<Record<string, string>>({});

export const useProfilbilleder = () => useContext(Profilbilleder);

export function useProfilbillede(userId: string | undefined): string | undefined {
  const billeder = useProfilbilleder();
  return userId === undefined ? undefined : billeder[userId];
}
