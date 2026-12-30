import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from "react";
import { holdTabInde } from "./fokus";
import { LukIkon, VinkelIkon } from "./Ikoner";
import { useOverlag } from "./overlag";
import { useTastaturhoejde } from "./tastatur";
import { useTilbageknap } from "./tilbageknap";

/**
 * Bundark — appens ene måde at vise noget "oven på" det, man er i gang med.
 *
 * Log, kanalvælger og personkort bruger alle det samme ark. Det er med vilje:
 * ét mønster, man lærer én gang. Man lukker det ved at trykke ved siden af,
 * trykke på krydset, trykke Escape — eller trække det ned.
 *
 * Er man gået et trin ind i arket, fører de alle sammen ét trin tilbage i
 * stedet. Se `onTilbage`.
 */

/**
 * Hvor langt ned arket skal trækkes for at lukke, som andel af sin egen
 * højde. En fjerdedel er langt nok til, at et rystende tommelfingertryk
 * ikke lukker noget, og kort nok til at man ikke skal trække arket helt ud
 * af skærmen for at slippe af med det.
 */
const LUKKEANDEL = 0.25;

/**
 * … eller hurtigt nok. Et hurtigt flick nedad lukker, selv hvis fingeren
 * kun nåede et par centimeter — det er dét, en telefon gør, og uden det
 * føles arket tungt.
 *
 * Pixels per millisekund.
 */
const LUKKEFART = 0.5;

export function Ark({
  titel,
  onLuk,
  onTilbage,
  children,
}: {
  titel: string;
  onLuk: () => void;
  /**
   * Sat, når arket viser én ting fra en liste. Så går man tilbage til listen,
   * dér hvor man slap den, og lukker først arket derfra.
   */
  onTilbage?: () => void;
  children: ReactNode;
}) {
  const arket = useRef<HTMLDivElement>(null);
  const indhold = useRef<HTMLDivElement>(null);
  useOverlag(arket);

  const luk = onTilbage ?? onLuk;
  useTilbageknap(onLuk);
  useTilbageknap(onTilbage);

  // Hvor langt listen var rullet, da man gik ind i noget fra den.
  const inde = onTilbage !== undefined;
  const listeplads = useRef(0);
  const varInde = useRef(inde);
  useLayoutEffect(() => {
    if (varInde.current === inde) return;
    varInde.current = inde;
    if (indhold.current !== null) {
      indhold.current.scrollTop = inde ? 0 : listeplads.current;
    }
    // Knappen, man trykkede på, er væk nu, og fokus røg med den.
    arket.current?.focus({ preventScroll: true });
  }, [inde]);

  /**
   * Hvor langt arket er trukket ned lige nu, i pixels. `undefined` = ikke i
   * gang med at trække, og så bestemmer CSS'en formen.
   *
   * Ligger i state og ikke kun i en ref, fordi den skal TEGNES for hver
   * bevægelse. Det er den ene ting i appen, der opdaterer per frame.
   */
  const [trukket, setTrukket] = useState<number | undefined>();
  const traek = useRef<
    { start: number; tid: number; sidst: number; sidstTid: number } | undefined
  >(undefined);

  /**
   * Hvor mange pixels tastaturet dækker forneden.
   *
   * Log-arket har et søgefelt øverst og træfferne under. På en iPhone betød
   * det, at man skrev, tastaturet kom op, og de chips man skulle VÆLGE
   * imellem lå bag det. Man kunne ikke se, hvad man valgte.
   *
   * Hvorfor det ikke klarer sig selv, og hvordan det måles, står i
   * tastatur.ts — chattens skriver har præcis samme problem og deler
   * målingen, så de to ikke kan drive fra hinanden.
   */
  const tastatur = useTastaturhoejde();

  useEffect(() => {
    const paaTast = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Ellers giver browseren også Escape til `useTilbageknap`.
      event.preventDefault();
      luk();
    };
    window.addEventListener("keydown", paaTast);

    return () => window.removeEventListener("keydown", paaTast);
  }, [luk]);

  const start = (event: PointerEvent<HTMLDivElement>) => {
    // `setPointerCapture` gør, at vi bliver ved med at få bevægelser, også
    // når fingeren glider uden for grebet. Uden den slipper arket midt i
    // trækket, så snart man rammer ved siden af.
    event.currentTarget.setPointerCapture(event.pointerId);
    const nu = performance.now();
    traek.current = { start: event.clientY, tid: nu, sidst: event.clientY, sidstTid: nu };
    setTrukket(0);
  };

  const flyt = (event: PointerEvent<HTMLDivElement>) => {
    const t = traek.current;
    if (t === undefined) return;

    t.sidst = event.clientY;
    t.sidstTid = performance.now();

    // KUN nedad. Trækker man op, står arket stille — der er ikke mere ark at
    // hente frem, og et ark der løfter sig fra kanten ser i stykker ud.
    setTrukket(Math.max(0, event.clientY - t.start));
  };

  const slip = (event: PointerEvent<HTMLDivElement>) => {
    const t = traek.current;
    traek.current = undefined;
    if (t === undefined) return;

    event.currentTarget.releasePointerCapture(event.pointerId);

    const afstand = Math.max(0, event.clientY - t.start);
    const hoejde = arket.current?.offsetHeight ?? window.innerHeight;

    // Farten måles på det SIDSTE stykke af bevægelsen, ikke på hele trækket.
    // Ellers ville et langsomt træk, der slutter med et flick, blive regnet
    // som langsomt — og et hurtigt træk, man stopper op med, som hurtigt.
    const tid = Math.max(1, t.sidstTid - t.tid);
    const fart = (t.sidst - t.start) / tid;

    // Også når det lukker: er man et trin inde, bliver arket stående.
    setTrukket(undefined);
    if (afstand > hoejde * LUKKEANDEL || fart > LUKKEFART) luk();
  };

  const traekker = trukket !== undefined;

  return (
    <>
      {/* Dugen er selv lukkeknappen. `aria-label` gør den forståelig for en
          skærmlæser, som ellers bare ville se en tom knap på hele skærmen.

          Den lysner, mens arket trækkes ned: uden det ligner et halvt
          nedtrukket ark en fejl frem for en handling, man er midt i. */}
      <button
        className="dug"
        aria-label="Luk"
        // Krydset i arket er tastaturets vej ud. Dugen er fingerens.
        tabIndex={-1}
        onClick={luk}
        style={
          traekker
            ? { opacity: Math.max(0, 1 - trukket / 400), transition: "none" }
            : undefined
        }
      />
      <div
        ref={arket}
        className={traekker ? "ark glas traekkes" : "ark glas"}
        role="dialog"
        aria-modal="true"
        aria-label={titel}
        tabIndex={-1}
        onKeyDown={(event) => holdTabInde(event, arket.current)}
        style={{
          // Løfter arket fri af tastaturet. `0px` og ikke `0`, fordi
          // værdien indgår i en `calc()` i CSS'en.
          ...({ "--tastatur": `${tastatur}px` } as CSSProperties),
          ...(traekker ? { transform: `translateY(${trukket}px)` } : {}),
        }}
      >
        {/*
          Grebet OG titlen er trækfladen. Grebet alene er 40×4px — for lidt
          til en tommelfinger, og regel 5 gælder også her. Indholdet under
          er med vilje IKKE med: dér ruller man, og et træk, der både kan
          betyde "rul" og "luk", kommer til at betyde det forkerte.

          `touch-action: none` i CSS'en er det, der forhindrer browseren i
          selv at rulle eller trække-for-at-genindlæse midt i bevægelsen.
        */}
        <div className="arktop">
          {inde && (
            <button className="arkluk arktilbage" aria-label="Tilbage" onClick={luk}>
              <VinkelIkon />
            </button>
          )}
          <div
            className="arkgreb"
            onPointerDown={start}
            onPointerMove={flyt}
            onPointerUp={slip}
            onPointerCancel={slip}
          >
            <h2>{titel}</h2>
          </div>
          <div className="greb" aria-hidden="true" />

          {/* UDEN FOR `.arkgreb` med vilje. Grebet tager
              `setPointerCapture`, så længe man trækker, og en knap inden i
              ville aldrig få sit klik. */}
          {!inde && (
            <button className="arkluk" aria-label="Luk" onClick={luk}>
              <LukIkon />
            </button>
          )}
        </div>

        <div
          ref={indhold}
          className="arkindhold"
          onScroll={(event) => {
            if (!inde) listeplads.current = event.currentTarget.scrollTop;
          }}
        >
          {children}
        </div>
      </div>
    </>
  );
}
