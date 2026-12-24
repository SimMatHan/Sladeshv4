import { useState } from "react";
import { fejltekst } from "../lib/visning";

/**
 * En handling der kan fejle, med sin egen knap og sin egen fejlbesked.
 *
 * Hver admin-fane havde i den gamle app sin egen `useState`-trio af
 * arbejder/fejl/kvittering plus et `toast`-kald. Det er samlet her, så
 * fanerne kun beskriver HVAD der skal ske.
 */
export function useHandling() {
  const [arbejder, setArbejder] = useState(false);
  const [fejl, setFejl] = useState<string | undefined>();
  const [kvittering, setKvittering] = useState<string | undefined>();

  const koer = async (navn: string, handling: () => Promise<string>) => {
    setArbejder(true);
    setFejl(undefined);
    setKvittering(undefined);
    try {
      const svar = await handling();
      console.log("[Admin] handling gennemfoert", { handling: navn });
      setKvittering(svar);
    } catch (error) {
      console.log("[Admin] handling fejlede", { handling: navn });
      setFejl(fejltekst(error));
    } finally {
      setArbejder(false);
    }
  };

  const besked =
    fejl !== undefined ? (
      <p className="fejl">{fejl}</p>
    ) : kvittering !== undefined ? (
      <p className="kvitteringstekst">{kvittering}</p>
    ) : null;

  return { arbejder, koer, besked };
}
