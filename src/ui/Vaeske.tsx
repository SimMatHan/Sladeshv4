import type { CSSProperties } from "react";

/**
 * Væsken: appens ene gennemgående billede. En overflade med skum, der duver.
 *
 * Den ligger bag tallet på Mig, i glasset under en Sladesh og bag login. Det
 * er den samme komponent alle steder, så de tre er det samme glas.
 *
 * Ren pynt og derfor `aria-hidden`. Tallet står altid i tekst ved siden af.
 *
 * Kun `transform` og `opacity` bevæger sig, så telefonen kan flytte færdige
 * lag i stedet for at tegne dem om. Ingen sløring.
 *
 * Skift i `skvulp` får den til at skvulpe. Det er et `key`, så animationen
 * begynder forfra, også når man logger to hurtigt efter hinanden.
 */
export function Vaeske({
  bobler = 9,
  skvulp,
}: {
  bobler?: number;
  skvulp?: string | number;
}) {
  return (
    <div className="vaeske" aria-hidden="true">
      <div key={skvulp} className="vaeskekrop">
        <svg className="boelge" viewBox="0 0 800 48" preserveAspectRatio="none">
          <path className="skumlag" d={`M0 16${SKUM}${SKUM}V48H0Z`} />
          <path className="vaeskelag" d={`M0 31${KANT}${KANT}V48H0Z`} />
        </svg>
      </div>
      {Array.from({ length: bobler }, (_, nr) => (
        <span
          key={nr}
          className="boble-op"
          style={
            {
              // Spredt med primtal, ikke tilfældigt: en ny tegning må ikke
              // flytte en boble, der er på vej op.
              "--x": `${(nr * 37 + 11) % 97}%`,
              "--maal": `${4 + ((nr * 5) % 7)}px`,
              "--ventetid": `${-((nr * 13) % 60) / 10}s`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Én periode på 400. To i træk kan glide halvvejs og begynde forfra usynligt. */
const SKUM =
  "c30-14 60-14 90-4s50 10 80 0s60-16 100-8s90 18 130 12";
const KANT = "c50-9 90-9 130 0s90 9 140 0s90-8 130 0";
