import { useEffect, useState, type CSSProperties } from "react";
import {
  OPSTARTSTRIN,
  SIDSTE_TRIN,
  SKAAL,
  UDGANG_MS,
  opstartstekst,
  opstartstrin,
  tilNaesteTrin,
  tilUdgang,
} from "./opstartsregler";

/**
 * Opstartsskærmen — det, man ser, mens appen kommer op.
 *
 * ## Hvad den viser
 *
 * Man ligger på bunden af et glas og kigger op på ham, der er ved at bunde
 * det. Skærmen er fuld af øl, og efterhånden som han drikker, bliver han
 * tydeligere og kommer tættere på.
 *
 * Venter man længe, går det ham på. Glasset er tomt, han kigger ned i det,
 * trommer med fingrene, bliver rasende, og til sidst falder han i søvn hen
 * over det — og teksten følger med, fra "Bunder lige den her …" til "Genstart
 * appen". Tidslinjen står i opstartsregler.ts.
 *
 * ## Tre sekunder, og så skål
 *
 * Skærmen ligger OVEN PÅ appen — se `Indgang` i App.tsx. Appen tegnes bag
 * den, så snart den kan, og bruger tiden på at hente. Skærmen går, når
 * appen er `klar` OG skærmen har stået i mindst tre sekunder: der bliver
 * skænket op igen, teksten bliver til "Skål!", og man ryger op gennem
 * glasset og ud i appen.
 *
 * Tre sekunder er et valg, ikke en ventetid. Appen er som regel klar før,
 * men en skærm, der blinker væk efter et halvt sekund, ligner en fejl, og
 * en animation, ingen når at se, er ikke værd at have. Det, der ikke er
 * hentet, når den går, viser selv "Henter …" — kun profilen venter den på,
 * se `Appen` i App.tsx.
 *
 * ## Ren CSS, ingen pakke
 *
 * docs/redesign-kontrakt.md afsnit 2: intet animationsbibliotek. Alt, der
 * bliver ved med at køre, er `transform` og `opacity`. Ingen bredde, højde
 * eller filter — det er dem, der får en ældre telefon til at hakke, og det er
 * netop den telefon, der står længst tid på den her skærm.
 */
export function Opstart({
  begyndt,
  klar,
  status,
  onFaerdig,
}: {
  /** Ventetidens nul i `performance.now()`. Teksterne regnes herfra. */
  begyndt: number;
  /** Om det, der ligger under, kan vises. Skærmen går først, når det er. */
  klar: boolean;
  /** Hvad appen venter på lige nu. Intet, når den ikke venter på noget. */
  status?: string;
  /** Når udgangen er spillet, og skærmen kan tages ned. */
  onFaerdig: () => void;
}) {
  // Hvornår skærmen blev VIST. De tre sekunder regnes herfra og ikke fra
  // `begyndt`: har siden stået tom i to sekunder, mens JavaScript'en
  // hentede, skal animationen stadig have sine tre.
  const [vistFra] = useState(() => performance.now());
  const [trin, setTrin] = useState(() => opstartstrin(vistFra - begyndt));
  const [gaar, setGaar] = useState(false);
  const offline = useOffline();

  // Ét ur til NÆSTE skift, ikke en interval. Der sker ingenting imellem.
  //
  // MINDST ÉT TRIN FREM, når det fyrer. Et ur kan fyre en anelse før tid —
  // timerne og `performance.now()` går ikke helt i takt — og så ville
  // trinnet blive regnet til det samme som før. React tegner ikke om for en
  // uændret værdi, der bliver ikke sat et nyt ur, og skærmen sidder fast på
  // "Kom nu …" for altid. Det skete i hver anden kørsel i Chromium.
  // `opstartstrin` vinder, hvis uret tværtimod er kommet SENT, fordi
  // telefonen har ligget i lommen.
  useEffect(() => {
    if (gaar) return;
    const ventetid = tilNaesteTrin(performance.now() - begyndt);
    if (ventetid === undefined) return;
    const ur = setTimeout(
      () =>
        setTrin((forrige) =>
          Math.max(forrige + 1, opstartstrin(performance.now() - begyndt)),
        ),
      ventetid,
    );
    return () => clearTimeout(ur);
  }, [trin, begyndt, gaar]);

  // Går, når det under er klar, og skærmen har stået længe nok. Bliver det
  // UKLART igen inden da — en profil, der viser sig ikke at findes og skal
  // oprettes — bliver den stående.
  useEffect(() => {
    if (!klar || gaar) return;
    const ur = setTimeout(
      () => setGaar(true),
      tilUdgang(performance.now() - vistFra),
    );
    return () => clearTimeout(ur);
  }, [klar, gaar, vistFra]);

  // Væk, når udgangen er spillet. Et ur frem for `animationend`: med
  // reduceret bevægelse er animationerne nul lange, og et event, der ikke
  // kommer, ville efterlade en usynlig skærm oven på appen.
  useEffect(() => {
    if (!gaar) return;
    const ur = setTimeout(onFaerdig, UDGANG_MS);
    return () => clearTimeout(ur);
  }, [gaar, onFaerdig]);

  const humoer = gaar ? "skaal" : OPSTARTSTRIN[trin].humoer;

  return (
    <div
      className={gaar ? "opstart ud" : "opstart"}
      data-humoer={humoer}
      data-trin={trin}
      aria-busy={!gaar}
    >
      <ShakaSymbol />
      {/* Øllet er sit eget lag oven på den tomme skærm. Så er "glasset er
          tomt" bare et lag, der toner ud. */}
      <div className="opstartoel" aria-hidden="true">
        <Bobler />
      </div>

      <div className="glasbund" aria-hidden="true">
        {GRINERE.map((emoji, nr) => (
          <span
            key={emoji}
            className="griner"
            style={{ "--nr": nr } as CSSProperties}
          >
            <span>{emoji}</span>
          </span>
        ))}
        <div className="glasind">
          <div className="hovedplads">
            <Mand />
          </div>
          <span className="glasoel" />
          <span className="glasdug" />
          <span className="glasdraabe" />
          <span className="glasglans" />
        </div>
        <Fingre />
      </div>

      <div className="opstarttekst" role="status" aria-live="polite">
        {/* `key` på trinnet: hver ny tekst skal slå ind, ikke bare skifte.
            Det er dét, der gør, at man opdager, at den er blevet værre. */}
        <p key={gaar ? "skaal" : trin} className="opstartraab">
          {gaar ? SKAAL : opstartstekst(trin, offline)}
        </p>
        {/* Linjen står der altid — tom, når der ikke ventes på noget — så
            teksten over den ikke hopper, når den forsvinder. */}
        <p className="opstartstatus">
          {gaar ? "\u00a0" : offline ? "Ingen dækning" : (status ?? "\u00a0")}
        </p>
        {trin === SIDSTE_TRIN && !gaar && (
          <button
            className="knap primaer opstartknap"
            onClick={() => window.location.reload()}
          >
            Genstart appen
          </button>
        )}
      </div>
    </div>
  );
}

/** Sand, når browseren selv mener, at der ingen forbindelse er. */
function useOffline(): boolean {
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const op = () => setOffline(false);
    const ned = () => setOffline(true);
    window.addEventListener("online", op);
    window.addEventListener("offline", ned);
    return () => {
      window.removeEventListener("online", op);
      window.removeEventListener("offline", ned);
    };
  }, []);
  return offline;
}

/* ---------------------------------------------------------------- tegning */

/** De andre. De kigger frem, når han bliver sur — og griner AF ham. */
const GRINERE = ["😂", "🤙", "😆", "🤣"];

/**
 * Shakaen — appens ikon — som tryk på mandens trøje.
 *
 * Farven er `currentColor`, så trykket selv bestemmer den. Folderne mellem
 * fingrene er en separat gruppe, der kun vises, når `--shakafold` er sat.
 */
function ShakaSymbol() {
  return (
    <svg className="opstartsymboler" aria-hidden="true">
      <symbol id="opstart-shaka" viewBox="0 0 100 100">
        <g
          fill="currentColor"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M22 26 L34 44" strokeWidth="12" fill="none" />
          <path d="M62 66 L82 57" strokeWidth="10" fill="none" />
          <path
            d="M24 34 C28 50 34 62 44 71 C50 76 59 74 66 67 L68 46 C60 39 50 38 36 44 Z"
            strokeWidth="5"
          />
          <rect x="47" y="35" width="23" height="11" rx="5.5" strokeWidth="1" />
          <rect x="46" y="45" width="24" height="11" rx="5.5" strokeWidth="1" />
          <rect x="47" y="55" width="21" height="10" rx="5" strokeWidth="1" />
        </g>
        {/* Stregens farve kommer gennem en variabel, fordi CSS'en ikke
            kan ramme ind i en `<use>` — men en arvet variabel kan. */}
        <g
          fill="none"
          strokeWidth="1.6"
          strokeLinecap="round"
          style={{ stroke: "var(--shakafold, none)" }}
        >
          <path d="M50 46 L68 46" />
          <path d="M50 56 L67 56" />
        </g>
      </symbol>
    </svg>
  );
}

/**
 * Manden, skåret til, så ansigtet fylder glasset.
 *
 * Ansigterne ligger alle fire i markup'en, og CSS'en viser det ene,
 * stemningen kalder på — se `[data-humoer]` i index.css.
 */
function Mand() {
  return (
    <svg className="mand" viewBox="30 27 130 130">
      <g className="mandkrop">
        <path
          className="troeje"
          d="M36 200 C36 166 58 146 92 146 C126 146 148 166 148 200 Z"
        />
        <use
          href="#opstart-shaka"
          className="troejetryk"
          x="80"
          y="152"
          width="24"
          height="24"
        />
        <rect className="hud" x="82" y="116" width="20" height="34" rx="8" />
        <circle className="hud adamsaeble" cx="100" cy="136" r="3" />
      </g>

      <g className="mandhoved">
        <circle className="hud" cx="92" cy="88" r="34" />
        <ellipse className="hud" cx="78" cy="94" rx="7" ry="9" />
        <path className="oereskal" d="M77 89 Q82 94 77 99" />
        <circle className="hud" cx="125" cy="93" r="7" />
        <path
          className="haar"
          d="M60 96 C52 62 70 48 92 50 C112 51 124 60 126 74 C114 66 100 66 90 72 C84 68 76 70 74 80 C70 82 66 88 64 98 Z"
        />
        <ellipse className="kind" cx="109" cy="102" rx="7" ry="4.5" />

        <g className="ansigt glad">
          <path className="streg" d="M100 86 Q106 79 112 86" />
          <path className="streg" d="M98 73 Q105 69 113 72" />
          <path className="mund" d="M104 106 Q118 124 130 105 Z" />
          <path className="tunge" d="M112 113 Q119 119 125 112 Z" />
        </g>

        <g className="ansigt sur">
          <circle className="oeje" cx="107" cy="85" r="3.4" />
          <path className="streg" d="M98 75 L115 79" />
          <path className="streg" d="M108 110 Q117 107 126 109" />
        </g>

        <g className="ansigt raab">
          <circle className="oeje" cx="107" cy="86" r="3.4" />
          <path className="streg tyk" d="M97 73 L116 81" />
          <path className="mund" d="M104 104 L130 102 L128 120 L108 121 Z" />
          <path className="taender" d="M105 105 L129 103 L129 107 L105 109 Z" />
        </g>

        <g className="ansigt sover">
          <path className="streg" d="M100 86 Q106 90 112 86" />
          <path className="streg" d="M99 76 Q106 75 113 78" />
          <ellipse className="mund" cx="118" cy="111" rx="4" ry="5" />
        </g>

        <g className="damp">
          <circle cx="76" cy="80" r="6" />
          <circle cx="92" cy="54" r="7" />
          <circle cx="70" cy="86" r="5" />
        </g>

        <g className="zzz">
          <text x="120" y="56">z</text>
          <text x="132" y="40">z</text>
          <text x="146" y="22">Z</text>
        </g>
      </g>

    </svg>
  );
}

/**
 * Hånden om glasset: fire fingre på den ene side og tommelen på den anden.
 *
 * De sidder UDEN PÅ kanten, for man kigger op indefra. Hver finger er tegnet
 * lodret øverst på cirklen og drejet på plads om dens midte.
 */
const FINGRE = [62, 84, 106, 128];

function Fingre() {
  return (
    <svg className="fingre" viewBox="0 0 200 200">
      <circle className="glasrand" cx="100" cy="100" r="97" />
      {FINGRE.map((vinkel, nr) => (
        <g key={vinkel} transform={`rotate(${vinkel} 100 100)`}>
          <rect
            className="finger"
            style={{ "--nr": nr } as CSSProperties}
            x="84"
            y="-12"
            width="32"
            height="26"
            rx="13"
          />
        </g>
      ))}
      <g transform="rotate(262 100 100)">
        <rect className="finger tommel" x="80" y="-12" width="40" height="28" rx="14" />
      </g>
    </svg>
  );
}

/**
 * Boblerne stiger VÆK fra en: man ligger på bunden, så de bliver mindre og
 * samler sig om midten på vej op. Faste tal frem for tilfældige: så ser
 * skærmen ens ud hver gang, og der er intet at regne ud ved montering.
 */
const BOBLER = [
  { x: 8, y: 12, s: 22, d: 3.4, f: 0.0 },
  { x: 90, y: 8, s: 16, d: 2.9, f: 1.3 },
  { x: 95, y: 34, s: 26, d: 3.8, f: 2.2 },
  { x: 4, y: 48, s: 14, d: 3.1, f: 0.9 },
  { x: 88, y: 64, s: 20, d: 3.5, f: 3.0 },
  { x: 12, y: 78, s: 28, d: 4.1, f: 1.8 },
  { x: 52, y: 94, s: 18, d: 3.6, f: 0.4 },
  { x: 78, y: 88, s: 12, d: 3.0, f: 2.6 },
  { x: 30, y: 5, s: 14, d: 3.3, f: 2.0 },
  { x: 34, y: 86, s: 10, d: 2.8, f: 1.1 },
];

function Bobler() {
  return BOBLER.map((boble) => (
    <span
      key={`${boble.x}-${boble.y}`}
      className="opstartboble"
      style={
        {
          "--x": `${boble.x}%`,
          "--y": `${boble.y}%`,
          "--dx": `${(50 - boble.x) * 0.6}vw`,
          "--dy": `${(38 - boble.y) * 0.6}dvh`,
          "--str": `${boble.s}px`,
          "--varighed": `${boble.d}s`,
          "--fase": `${boble.f}s`,
        } as CSSProperties
      }
    />
  ));
}
