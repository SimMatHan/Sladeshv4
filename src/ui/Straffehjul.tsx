import { useEffect, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { HjulFelt } from "../../convex/straffehjul";
import { MIN_AKTIVE_FELTER } from "../../convex/straffehjulRules";
import { Ark } from "./Ark";
import { dunk, slag } from "./haptik";
import { farveindeks, linjer, slutvinkel, vaelgPlads } from "./straffehjulValg";

/**
 * Straffehjulet — drej, og gør hvad det siger.
 *
 * Åbnes fra hjulknappen i Kanal-fanens top. Felterne styres under
 * Admin → Hjul og er de samme for alle Kanaler.
 *
 * ## Resultatet er trukket, FØR hjulet drejer
 *
 * `vaelgPlads` kaldes én gang, og slutvinklen regnes ud fra svaret. Se
 * straffehjulValg.ts — det er samme princip som skæbnens hjul i log-arket.
 *
 * ## Intet gemmes
 *
 * Drejet er en leg ved bordet. Det logger ingenting, tæller ikke på
 * stillingen og låser intet op — se convex/straffehjul.ts.
 *
 * ## `prefers-reduced-motion`
 *
 * Slås op i JavaScript. Drejet er en CSS-`transition` på fire sekunder, og
 * den globale regel ville korte den ned, men landingen venter på en timer,
 * der ikke kender den regel. Har man bedt om ro, står hjulet med det samme.
 */

/** Så længe drejer hjulet. Skal passe med `.straffehjulskive` i CSS'en. */
const DREJETID_MS = 4200;

/** Over så mange felter er de for smalle til tekst, og emojien står alene. */
const KUN_EMOJI_OVER = 12;

/**
 * Felternes farver: appens egen i to toner og en creme. Tre er det mindste, der
 * kan gå rundt om et hjul uden to ens side om side. Se `farveindeks`.
 */
const PALET = ["creme", "accent", "dyb"];

/** Så korte straffe kan stå i den største skrift på to linjer. */
const KORT_STRAF = 24;

type Felt = HjulFelt;

type Tilstand =
  | { slags: "klar" }
  | { slags: "drejer"; vinder: Felt }
  | { slags: "landet"; vinder: Felt };

export function Straffehjul({ onLuk }: { onLuk: () => void }) {
  const felter = useQuery(api.straffehjul.getFelter, {});

  const [tilstand, setTilstand] = useState<Tilstand>({ slags: "klar" });
  // Før første drej står første felt midt under viseren. Vinklen afhænger af, hvor
  // mange felter der er, og dem kender vi ikke endnu.
  const [vinkel, setVinkel] = useState<number | undefined>();

  /*
   * Hjulet tegnes af et FROSSET sæt felter fra det øjeblik, det drejer.
   *
   * Retter en admin i felterne midt i et drej, ville hjulet ellers tegne sig
   * om under viseren og lande på et andet felt end det, der blev trukket.
   * Det frosne sæt slippes først ved næste drej.
   */
  const [frosne, setFrosne] = useState<Felt[] | undefined>();
  const timere = useRef<number[]>([]);

  useEffect(() => () => timere.current.forEach((t) => clearTimeout(t)), []);

  if (felter === undefined) {
    return (
      <Ark titel="Straffehjulet" onLuk={onLuk}>
        <p className="midtstillet">Henter …</p>
      </Ark>
    );
  }

  const vist = frosne ?? felter;
  const kanDreje = felter.length >= MIN_AKTIVE_FELTER && tilstand.slags !== "drejer";

  const drej = () => {
    if (felter.length < MIN_AKTIVE_FELTER) return;

    const plads = vaelgPlads(felter.length);
    const vinder = felter[plads];
    if (vinder === undefined) return;

    setFrosne(felter);

    const land = () => {
      setTilstand({ slags: "landet", vinder });
      slag();
    };

    const roligt = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Uden animation er der ingen grund til at snurre fem gange rundt —
    // hjulet stilles bare, så viseren peger det rigtige sted.
    setVinkel((nu) =>
      slutvinkel(nu ?? startvinkel(felter.length), plads, felter.length, roligt ? 0 : 5),
    );

    if (roligt) {
      land();
      return;
    }

    setTilstand({ slags: "drejer", vinder });
    // Et stød halvvejs, så drejet også kan mærkes i en larmende bar.
    timere.current = [
      window.setTimeout(dunk, DREJETID_MS / 3),
      window.setTimeout(land, DREJETID_MS),
    ];
  };

  return (
    <Ark titel="Straffehjulet" onLuk={onLuk}>
      {vist.length < MIN_AKTIVE_FELTER ? (
        <div className="tom">
          <div className="stort">🎡</div>
          <p>Hjulet har ikke nok felter endnu.</p>
          <p className="hjaelp">
            Der skal mindst {MIN_AKTIVE_FELTER} til. En admin kan tilføje dem under
            Admin → Hjul.
          </p>
        </div>
      ) : (
        <div className="straffehjul">
          <div className="straffehjulramme">
            {/* Viseren står stille; det er skiven under den, der drejer. */}
            <div
              className={
                tilstand.slags === "drejer"
                  ? "straffehjulviser drejer"
                  : "straffehjulviser"
              }
              aria-hidden="true"
            />
            <Skive
              felter={vist}
              vinkel={vinkel ?? startvinkel(vist.length)}
              landet={tilstand.slags === "landet" ? tilstand.vinder._id : undefined}
            />
          </div>

          {/* `role="status"`: resultatet annonceres, når det står der.
              Skiven selv er `aria-hidden` — en skærmlæser skal have
              straffen, ikke en beskrivelse af en tegning. */}
          <div className="straffehjulresultat" role="status">
            {tilstand.slags === "landet" ? (
              <div
                className={
                  tilstand.vinder.tekst.length <= KORT_STRAF
                    ? "straffehjulstraf kort-straf"
                    : "straffehjulstraf"
                }
              >
                {tilstand.vinder.tekst}
              </div>
            ) : tilstand.slags === "drejer" ? (
              <span className="etiket">Hjulet drejer …</span>
            ) : (
              <span className="hjaelp">
                {felter.length} felter på hjulet. Drej, og gør hvad det siger.
              </span>
            )}
          </div>

          <button
            className="knap primaer"
            data-tik
            disabled={!kanDreje}
            onClick={drej}
          >
            {tilstand.slags === "landet" ? "Drej igen" : "Drej"}
          </button>
        </div>
      )}
    </Ark>
  );
}

/*
 * Skivens mål i px. ViewBoxen er lige så stor, så én enhed er én pixel.
 *
 * Skiven er med vilje BREDERE end telefonen, og kun toppen ses. Et helt hjul,
 * der skal være på en skærm, giver felter på et par centimeter, og så er der kun
 * plads til "Bund din dri…". Feltet under viseren er det, man skal kunne læse.
 */
const R = 280;

/** Emojiens midte og den første linje tekst, målt fra navet. */
const EMOJI_RADIUS = 238;
const TEKST_RADIUS = 206;
const LINJEHOEJDE = 17;
const MAX_LINJER = 5;

/** Et bogstavs bredde i skriften på skiven, rundet op. */
const TEGNBREDDE = 7.6;
/** Bredere linjer end det ligner ikke længere en etiket på et felt. */
const MAX_TEGN = 17;

function Skive({
  felter,
  vinkel,
  landet,
}: {
  felter: readonly Felt[];
  vinkel: number;
  /** Feltet, hjulet er stoppet på. De andre træder tilbage. */
  landet: Felt["_id"] | undefined;
}) {
  const antal = felter.length;
  const bredde = 360 / antal;
  const pladser = Array.from({ length: MAX_LINJER }, (_, nr) =>
    tegnplads(TEKST_RADIUS - nr * LINJEHOEJDE, bredde),
  );

  return (
    <svg
      className="straffehjulskive"
      viewBox={`${-R} ${-R} ${R * 2} ${R * 2}`}
      aria-hidden="true"
      style={{ transform: `rotate(${vinkel}deg)` }}
    >
      {felter.map((felt, i) => {
        const fra = i * bredde;
        const farve = PALET[farveindeks(i, antal, PALET.length)];
        const taendt = landet === undefined || landet === felt._id;
        // Uden emoji rykker teksten ud på dens plads, også på et tæt hjul.
        const skriver = felt.emoji === undefined || antal <= KUN_EMOJI_OVER;

        return (
          <g
            key={felt._id}
            className={taendt ? `hjulfelt ${farve}` : `hjulfelt ${farve} slukket`}
          >
            <path d={stykke(fra, fra + bredde)} />
            {/* Vandret, når feltet står under viseren. */}
            <g transform={`rotate(${fra + bredde / 2})`}>
              {felt.emoji !== undefined && (
                <text className="hjulfeltemoji" y={-EMOJI_RADIUS}>
                  {felt.emoji}
                </text>
              )}
              {skriver &&
                linjer(felt.tekst, pladser).map((linje, nr) => (
                  <text key={nr} className="hjulfelttekst" y={nr * LINJEHOEJDE - TEKST_RADIUS}>
                    {linje}
                  </text>
                ))}
            </g>
          </g>
        );
      })}
    </svg>
  );
}

function startvinkel(antal: number): number {
  return -180 / antal;
}

/** Så mange tegn er der plads til tværs over et felt, `radius` fra navet. */
function tegnplads(radius: number, bredde: number): number {
  const halv = Math.min(bredde / 2, 80) * (Math.PI / 180);
  const px = 2 * radius * Math.tan(halv) - 12;
  return Math.max(3, Math.min(MAX_TEGN, Math.floor(px / TEGNBREDDE)));
}

/** SVG-stien for et lagkagestykke fra `fra` til `til` grader. */
function stykke(fra: number, til: number): string {
  const [x1, y1] = punkt(fra);
  const [x2, y2] = punkt(til);
  const stor = til - fra > 180 ? 1 : 0;
  return `M0 0 L${x1} ${y1} A${R} ${R} 0 ${stor} 1 ${x2} ${y2} Z`;
}

/** Punktet på kanten, `grader` med uret fra klokken tolv. */
function punkt(grader: number): [number, number] {
  const rad = (grader * Math.PI) / 180;
  return [round(R * Math.sin(rad)), round(-R * Math.cos(rad))];
}

function round(tal: number): number {
  return Math.round(tal * 100) / 100;
}
