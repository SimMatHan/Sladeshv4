import { useMemo } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Avatar } from "./Avatar";
import { samlDonorer } from "./donorliste";

/**
 * Dem der har støttet appen.
 *
 * ## Hvorfor den findes
 *
 * `donations.getDonorer` har været der hele tiden og var aabent for alle
 * indloggede — med den begrundelse i sin egen kommentar, at "listen er selve
 * pointen med at donere". Den havde ét kaldested: Admin-fanen, hvor kun en
 * admin nogensinde saa den. Folk donerede, fik deres maerke, og listen, de
 * stod paa, kunne de ikke se.
 *
 * Den har sit eget kort paa Mig og aabner i et ark.
 *
 * Foerst laa listen som et afsnit nederst paa Mig, og dér ledte ingen. Saa
 * blev den femte segment i Kanal-fanen, og dér gjorde den striben traengere
 * for de fire, man bruger hele aftenen — og maatte undskylde sig med, at den
 * ikke handlede om Kanalen. Kortet er til at faa oeje paa, og stedet er det
 * rigtige: donationer gaelder appen.
 *
 * Admins liste bliver staaende. Den er et VAERKTOEJ — hver raekke har en
 * slet-knap og summen er til afstemning — og det er en anden opgave end at
 * sige tak.
 *
 * ## Én række per person
 *
 * Queryen giver enkeltdonationer; `samlDonorer` lægger dem sammen. Listen er
 * en TAK, ikke et regnskab — har nogen doneret tre gange, skal de staa ét
 * sted med summen. Se donorliste.ts for sorteringen.
 *
 * ## Beløbene staar der
 *
 * De er ikke skjult bag en rangorden. Den, der har givet, har selv fortalt
 * en admin hvor meget, og `top_donor`-maerket rangerer allerede aabent —
 * at vise en raekkefoelge uden tal ville vaere en hemmelighed, der ikke er
 * nogen.
 */

export function Donorer() {
  const svar = useQuery(api.donations.getDonorer, {});

  const donorer = useMemo(
    () => (svar === undefined ? [] : samlDonorer(svar.donationer)),
    [svar],
  );

  // Vis intet, du ikke ved. `undefined` er "henter" — se
  // docs/redesign-kontrakt.md afsnit 7.
  if (svar === undefined) {
    return <p className="midtstillet">Henter …</p>;
  }

  // Et tomt ark ligner en fejl. Det skal sige, at listen er tom.
  if (donorer.length === 0) {
    return (
      <div className="tom">
        <div className="stort">🫶</div>
        <p>Ingen har støttet endnu.</p>
        <p className="hjaelp">
          Donationer registreres af en admin. Når der kommer en, står den her.
        </p>
      </div>
    );
  }

  return (
    <div className="donorside">
      <div className="raekker">
        {donorer.map((donor) => (
          <div key={donor.userId} className="donor">
            <Avatar
              userId={donor.userId}
              emoji={donor.avatar}
              navn={donor.name}
              farve={donor.color}
            />

            <span className="donormidt">
              <span className="donornavn">{donor.name}</span>
              {donor.hilsen !== undefined && (
                <span className="hjaelp donorhilsen">{donor.hilsen}</span>
              )}
            </span>

            <span className="donorbeloeb">
              {donor.total} kr.
              {/* Antallet kun naar det er mere end én. "1 gang" under et
                  beloeb siger ingenting, man ikke allerede kunne se. */}
              {donor.antal > 1 && (
                <span className="etiket donorantal">{donor.antal} gange</span>
              )}
            </span>
          </div>
        ))}
      </div>

      <p className="hjaelp donorsum">
        {svar.total} kr. i alt fra {donorer.length}{" "}
        {donorer.length === 1 ? "person" : "personer"}.
      </p>
    </div>
  );
}
