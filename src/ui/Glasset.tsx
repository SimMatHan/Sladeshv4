import type { CSSProperties } from "react";
import { Rulletal } from "./Rulletal";
import { Vaeske } from "./Vaeske";

/**
 * Mig-fanens ene store tal, der flyder på væsken.
 *
 * `niveau` er tallets tilstand fra 0 til 1, og overfladen stiger med det.
 * Tallet ligger OVEN PÅ skummet og følger med op. Det er ikke kun for sjov:
 * så står det aldrig hen over skummet, hvor man ikke ville kunne læse det.
 *
 * Niveauet kommer udefra, fordi genstande, promille og stime har hver sin
 * skala, og dem ejer Mig.tsx. Kurven dér når aldrig 1. Glasset bliver aldrig
 * fyldt, og der er ikke et mål at drikke sig op til.
 */
export function Glasset({
  tal,
  etiket,
  undertekst,
  niveau,
  skaenk = 0,
  onUndertekst,
}: {
  /** En streng: promille og genstande formateres hver for sig. */
  tal: string;
  etiket: string;
  undertekst?: string;
  niveau: number;
  /**
   * Tælles op, hver gang der er logget. Så bliver der skænket: en stråle, skum
   * og et løft, der falder til ro. Det er ENS hver gang. Den femte genstand skal
   * ikke fejres mere end den første.
   */
  skaenk?: number;
  /**
   * Gør underteksten til en vej videre. Bruges, når promillen mangler vægt og
   * køn, og linjen ikke beskriver et tal, men noget, der skal udfyldes.
   */
  onUndertekst?: () => void;
}) {
  // Et værn. NaN ender i den sidste gren: et manglende tal skal give et
  // roligt glas og ikke en ugyldig `--niveau`.
  const klemt = niveau > 1 ? 1 : niveau > 0 ? niveau : 0;

  return (
    <div
      className={skaenkklasse(skaenk)}
      style={{ "--niveau": klemt, "--tegn": tal.length } as CSSProperties}
    >
      <Vaeske skvulp={tal} />
      {skaenk > 0 && (
        <div key={skaenk} className="skaenk" aria-hidden="true">
          <span className="straale" />
          <span className="plask" />
        </div>
      )}
      <div className="flydende">
        <span className={talklasse(tal)}>
          <Rulletal tekst={tal} />
        </span>
        <span className="glasetiket">{etiket}</span>
        {undertekst !== undefined &&
          (onUndertekst === undefined ? (
            <span className="glasunder">{undertekst}</span>
          ) : (
            <button className="glasunder glaslink" onClick={onUndertekst}>
              {undertekst} →
            </button>
          ))}
      </div>
    </div>
  );
}

function talklasse(tal: string): string {
  if (tal === "–") return "glastal ukendt";
  return tal.includes(",") ? "glastal komma" : "glastal";
}

/**
 * To ens animationer med hvert sit navn, skiftevis. En klasse, der allerede
 * sidder der, starter ikke forfra, og et nyt `key` ville rive væsken ned midt i,
 * at den stiger.
 */
function skaenkklasse(skaenk: number): string {
  if (skaenk === 0) return "glasset";
  return skaenk % 2 === 0 ? "glasset loeft-lige" : "glasset loeft-ulige";
}
