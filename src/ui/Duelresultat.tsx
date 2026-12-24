import { useEffect } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { Ark } from "./Ark";
import { dunk } from "./haptik";
import { Polaroider } from "./Polaroider";
import { useRoligQuery } from "./useRoligQuery";

export type Duel = {
  challengeId: Id<"sladeshChallenges">;
  modtagerId: Id<"users">;
};

/** Modtagerens nyeste. Der kan højst være kommet få til siden. */
const HISTORIK_GRAENSE = 5;

/** Når stemplet rammer. Skal passe med `stempel-ind` i index.css. */
const STEMPEL_MS = 1500;

/**
 * Slutningen på en gennemført Sladesh, ens for begge parter.
 *
 * Billederne hentes fra serverens arkiv og ikke fra kameraet, for telefonen
 * kan have genindlæst appen, mens kameraet var åbent.
 */
export function Duelresultat({
  duel,
  minUserId,
  manglerGenstand,
  onLuk,
}: {
  duel: Duel;
  minUserId: Id<"users">;
  /** Den er drukket, men ikke logget. Så spørger skallen, når arket lukker. */
  manglerGenstand: boolean;
  onLuk: () => void;
}) {
  const historik = useRoligQuery(
    api.sladesh.getSladeshHistorik,
    { userId: duel.modtagerId, limit: HISTORIK_GRAENSE },
    duel.modtagerId,
  );
  const raekke = historik?.find((r) => r.challengeId === duel.challengeId);
  const fundet = raekke !== undefined;

  useEffect(() => {
    if (!fundet) return;
    const timer = setTimeout(dunk, STEMPEL_MS);
    return () => clearTimeout(timer);
  }, [fundet]);

  const erMig = duel.modtagerId === minUserId;

  return (
    <Ark titel={erMig ? "Du klarede den" : "Sladesh gennemført"} onLuk={onLuk}>
      {raekke === undefined ? (
        <p className="hjaelp">
          {historik === undefined ? "Fremkalder …" : "Billederne kunne ikke hentes."}
        </p>
      ) : (
        <>
          <Polaroider
            foer={raekke.foerBillede}
            efter={raekke.efterBillede}
            godkendt
          />
          <p className="dueltekst">
            {erMig
              ? `${raekke.senderName} sladeshede dig`
              : `${raekke.recipientName} klarede den`}
            {raekke.completedAt !== undefined &&
              `. Det tog ${varighed(raekke.completedAt - raekke.createdAt)}`}
            .
          </p>
        </>
      )}
      <button className="knap primaer" data-tik onClick={onLuk}>
        {manglerGenstand ? "Log, hvad du drak" : "Skål 🍻"}
      </button>
    </Ark>
  );
}

function varighed(ms: number): string {
  const minutter = Math.max(1, Math.round(ms / 60_000));
  return minutter === 1 ? "ét minut" : `${minutter} minutter`;
}
