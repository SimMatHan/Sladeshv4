import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { genstande } from "../lib/visning";
import { Avatar } from "./Avatar";
import { kort } from "./placering";
import { useRoligQuery } from "./useRoligQuery";

/**
 * "FREDERIK vs. SIMON": det første, man ser, når en Sladesh lander.
 *
 * Det er ikke en skærm FORAN udfordringen. Fristen løber allerede, så
 * skiltet er selve introen: uret og "Jeg er klar" står under det fra første
 * sekund, og ingen animation skal være færdig, før man kan trykke.
 *
 * Statistikken er den, der i forvejen står på personkortet. Kan den ikke
 * hentes, står navnene alene. Der gættes ikke på et nul.
 */
export function Kampskilt({
  udfordring,
}: {
  udfordring: Doc<"sladeshChallenges">;
}) {
  return (
    <div className="arena">
      <Hjoerne
        side="ude"
        rolle="Udfordrer"
        userId={udfordring.senderId}
        navn={udfordring.senderName}
      />
      <Hjoerne
        side="hjemme"
        rolle="Dig"
        userId={udfordring.recipientId}
        navn={udfordring.recipientName}
      />
      <span className="vs" aria-hidden="true">
        VS
      </span>
    </div>
  );
}

function Hjoerne({
  side,
  rolle,
  userId,
  navn,
}: {
  side: "ude" | "hjemme";
  rolle: string;
  userId: Id<"users">;
  navn: string;
}) {
  const person = useRoligQuery(api.users.getUser, { userId }, userId);

  return (
    <div className={`hjoerne ${side}`}>
      {/* Pladsen holdes, mens den hentes. Et forbogstav, der bliver til en
          emoji midt i indgangen, ligner en fejl. */}
      {person === undefined ? (
        <div className="avatar stor" aria-hidden="true" />
      ) : (
        <Avatar
          stor
          userId={userId}
          emoji={person?.emoji}
          navn={navn}
          farve={person?.avatarColor}
        />
      )}
      <div className="hjoernetekst">
        <span className="etiket">{rolle}</span>
        <span className="hjoernenavn">{kort(navn)}</span>
        <span className="hjoernetal">
          {person != null && (
            <>
              {person.sladeshCompletedCount ?? 0} klaret ·{" "}
              {genstande(person.totalPoints ?? 0)} genstande
            </>
          )}
        </span>
      </div>
    </div>
  );
}
