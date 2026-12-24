import { useLayoutEffect, useRef, type CSSProperties } from "react";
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
 * skala, og dem ejer Mig.tsx. Kurven dér når aldrig 1.
 *
 * Ved Full Bender bliver glasset `fuld`: øllen stiger forbi tallet og helt op til
 * toppen af siden, og det hele står i den.
 */
export function Glasset({
  tal,
  etiket,
  undertekst,
  niveau,
  fuld = false,
  skaenk = 0,
  onUndertekst,
}: {
  /** En streng: promille og genstande formateres hver for sig. */
  tal: string;
  etiket: string;
  undertekst?: string;
  niveau: number;
  fuld?: boolean;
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

  const glas = useRef<HTMLDivElement>(null);

  // Hvor langt der er til toppen, ved kun siden selv: der kan stå bjælker
  // imellem, og de kommer og går. Luften til skummet trækkes fra, fordi den
  // glider på plads, mens der måles.
  useLayoutEffect(() => {
    const element = glas.current;
    const rum = element?.closest<HTMLElement>(".glasrum");
    if (!fuld || element === null || rum == null) return;

    const maal = () => {
      const op =
        element.getBoundingClientRect().top -
        rum.getBoundingClientRect().top -
        parseFloat(getComputedStyle(rum).paddingTop);
      element.style.setProperty("--op", `${op}px`);
    };
    maal();
    const vagt = new ResizeObserver(maal);
    vagt.observe(rum);
    return () => vagt.disconnect();
  }, [fuld]);

  return (
    <div
      ref={glas}
      className={`${skaenkklasse(skaenk)}${fuld ? " fuld" : ""}`}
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
