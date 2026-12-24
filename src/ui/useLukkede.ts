import { useState } from "react";

/**
 * Husker, hvilke bjælker man har lukket, mens appen er åben.
 *
 * `sessionStorage` og ikke serveren: beskederne er kortlivede, og kommer én igen
 * i en ny fane, er det den rigtige vej at fejle for noget, admin har sendt ud.
 *
 * Lagringen kaster i private vinduer. En bjælke, der ikke kan huske at være
 * lukket, er stadig bedre end en app, der ikke starter.
 */
export function useLukkede(noegle: string): [readonly string[], (id: string) => void] {
  const [lukkede, setLukkede] = useState<readonly string[]>(() => laes(noegle));

  const luk = (id: string) => {
    const nu = [...lukkede, id];
    setLukkede(nu);
    try {
      sessionStorage.setItem(noegle, JSON.stringify(nu));
    } catch {
      // Se ovenfor.
    }
  };

  return [lukkede, luk];
}

function laes(noegle: string): readonly string[] {
  try {
    const gemt: unknown = JSON.parse(sessionStorage.getItem(noegle) ?? "[]");
    return Array.isArray(gemt) ? gemt.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}
