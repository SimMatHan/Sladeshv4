import { useState } from "react";
import { gradientFor } from "../lib/visning";
import { useProfilbillede } from "./profilbilleder";

/**
 * Avataren: personens billede, eller en emoji på en farvet cirkel.
 *
 * Farven kommer fra `users.avatarColor` (ét af syv navne) og emojien fra
 * `users.emoji`. Har brugeren ikke valgt en emoji, bruges forbogstavet i
 * navnet — det er stadig genkendeligt på en liste, hvor en tom cirkel ikke er.
 *
 * Billedet ligger oven på emojien. Så er emojien der, mens billedet hentes, og
 * hvis det ikke kan hentes.
 */
export function Avatar({
  userId,
  emoji,
  navn,
  farve,
  stor = false,
}: {
  userId?: string;
  emoji?: string;
  navn: string;
  farve?: string;
  stor?: boolean;
}) {
  const billede = useProfilbillede(userId);
  const [fejlet, setFejlet] = useState<string | undefined>();
  const tegn = emoji ?? navn.trim().charAt(0).toLocaleUpperCase("da-DK") ?? "?";

  return (
    <div
      className={stor ? "avatar stor" : "avatar"}
      style={{ background: gradientFor(farve) }}
      aria-hidden="true"
    >
      {tegn}
      {billede !== undefined && billede !== fejlet && (
        <img src={billede} alt="" draggable={false} onError={() => setFejlet(billede)} />
      )}
    </div>
  );
}
