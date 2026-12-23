import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { LukIkon } from "./Ikoner";
import { useTastaturhoejde } from "./tastatur";

/**
 * Bundark — appens ene måde at vise noget "oven på" det, man er i gang med.
 *
 * Log, kanalvælger og personkort bruger alle det samme ark. Det er med vilje:
 * ét mønster, man lærer én gang. Man lukker det ved at trykke ved siden af,
 * trykke på krydset, trykke Escape — eller trække det ned.
 *
 * Baggrunden låses, mens arket er åbent. Uden det scroller siden bagved, når
 * man ruller i arket, og det føles som om appen mister grebet.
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

/** Det, man kan nå med Tab inde i arket. */
const FOKUSERBART =
  'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]';

export function Ark({
  titel,
  onLuk,
  children,
}: {
  titel: string;
  onLuk: () => void;
  children: ReactNode;
}) {
  const arket = useRef<HTMLDivElement>(null);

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
    const forrige = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const paaTast = (event: KeyboardEvent) => {
      if (event.key === "Escape") onLuk();
    };
    window.addEventListener("keydown", paaTast);

    return () => {
      document.body.style.overflow = forrige;
      window.removeEventListener("keydown", paaTast);
    };
  }, [onLuk]);

  /**
   * Fokus følger arket: ind, når det åbner, og tilbage til knappen, der
   * åbnede det, når det lukker.
   *
   * Uden det blev en skærmlæser stående på siden bagved, og efter lukning
   * startede den forfra fra toppen af dokumentet. Fokus lægges på arket
   * selv og ikke på det første felt — et felt ville kalde tastaturet frem.
   *
   * Sin egen effekt uden afhængigheder. `onLuk` er en ny funktion ved hver
   * tegning, og lå de to sammen, ville fokus hoppe, mens man skrev.
   */
  useEffect(() => {
    const foer = document.activeElement;
    arket.current?.focus({ preventScroll: true });
    return () => {
      if (foer instanceof HTMLElement && foer.isConnected) {
        foer.focus({ preventScroll: true });
      }
    };
  }, []);

  /** Tab går i ring inde i arket frem for ud i siden bagved. */
  const paaTab = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const alle = [
      ...(arket.current?.querySelectorAll<HTMLElement>(FOKUSERBART) ?? []),
    ].filter((element) => element.tabIndex >= 0 && element.offsetParent !== null);
    if (alle.length === 0) return;

    const foerste = alle[0];
    const sidste = alle[alle.length - 1];
    const nu = document.activeElement;

    if (event.shiftKey && (nu === foerste || nu === arket.current)) {
      event.preventDefault();
      sidste.focus();
    } else if (!event.shiftKey && nu === sidste) {
      event.preventDefault();
      foerste.focus();
    }
  };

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

    if (afstand > hoejde * LUKKEANDEL || fart > LUKKEFART) {
      onLuk();
      return;
    }
    setTrukket(undefined);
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
        onClick={onLuk}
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
        onKeyDown={paaTab}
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
          <button className="arkluk" aria-label="Luk" onClick={onLuk}>
            <LukIkon />
          </button>
        </div>

        <div className="arkindhold">{children}</div>
      </div>
    </>
  );
}
