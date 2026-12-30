import { useEffect, useRef } from "react";

/** Ikke i TypeScripts egne typer endnu. */
type Lukkevagt = EventTarget & { destroy: () => void };
type MedLukkevagt = { CloseWatcher?: new () => Lukkevagt };

/**
 * Telefonens tilbage-knap lukker det, der ligger øverst.
 *
 * Appen har ingen sider at gå tilbage til, så uden den her lukkede et tryk på
 * tilbage hele appen, også når man bare ville væk fra et ark. Browseren holder
 * selv styr på rækkefølgen: den sidst åbnede får trykket først.
 *
 * Kun Android har knappen, og det er også dér, `CloseWatcher` findes. En iPhone
 * mangler den og går ikke glip af noget.
 *
 * Uden `onTilbage` lytter den ikke.
 */
export function useTilbageknap(onTilbage: (() => void) | undefined): void {
  // Funktionen er ny ved hver tegning. Vagten må ikke skiftes ud hver gang, for
  // så ville den nederste kunne ende øverst.
  const luk = useRef(onTilbage);
  useEffect(() => {
    luk.current = onTilbage;
  });

  const lytter = onTilbage !== undefined;
  useEffect(() => {
    const { CloseWatcher } = window as MedLukkevagt;
    if (!lytter || CloseWatcher === undefined) return;
    const vagt = new CloseWatcher();
    vagt.addEventListener("close", () => luk.current?.());
    return () => vagt.destroy();
  }, [lytter]);
}
