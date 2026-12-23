import { useState } from "react";

/**
 * De to beviser som polaroider, der fremkaldes, mens man ser på dem.
 *
 * Stemplet kommer KUN på en gennemført Sladesh. Den, der gav op eller ikke
 * nåede det, får ikke et mærkat på sine billeder: det skal være i orden at
 * sige nej.
 */
export function Polaroider({
  foer,
  efter,
  godkendt,
}: {
  foer: string | null;
  efter: string | null;
  godkendt: boolean;
}) {
  return (
    <div className="polaroider">
      {foer !== null && <Polaroid billede={foer} tekst="Fyldt" />}
      {efter !== null && <Polaroid billede={efter} tekst="Tom" />}
      {godkendt && <span className="stempel">Godkendt</span>}
    </div>
  );
}

function Polaroid({ billede, tekst }: { billede: string; tekst: string }) {
  const [hentet, setHentet] = useState(false);

  return (
    <figure className="polaroid">
      <span className="polaroidfoto">
        <img
          src={billede}
          alt={`${tekst} genstand`}
          className={hentet ? "fremkaldt" : undefined}
          onLoad={() => setHentet(true)}
        />
      </span>
      <figcaption>{tekst}</figcaption>
    </figure>
  );
}
