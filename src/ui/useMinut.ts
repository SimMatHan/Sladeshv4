import { useEffect, useState } from "react";

/**
 * Klokken, opdateret én gang i minuttet.
 *
 * Til tal, der ændrer sig, fordi tiden går, og ikke fordi nogen gør noget:
 * promillen falder, også når der ikke bliver logget.
 *
 * Den retter sig også, når appen kommer frem igen. En telefon i lommen standser
 * uret, og så ville tallet være en time gammelt i det første minut.
 */
export function useMinut(): number {
  const [nu, setNu] = useState(() => Date.now());

  useEffect(() => {
    const ret = () => setNu(Date.now());
    const ur = setInterval(ret, 60_000);
    document.addEventListener("visibilitychange", ret);
    return () => {
      clearInterval(ur);
      document.removeEventListener("visibilitychange", ret);
    };
  }, []);

  return nu;
}
