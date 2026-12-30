import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Avisbillede } from "../../convex/stories";
import { fejltekst, klokken } from "../lib/visning";
import { Avatar } from "./Avatar";
import { holdTabInde } from "./fokus";
import { LukIkon, SkraldIkon } from "./Ikoner";
import { useOverlag } from "./overlag";
import { useTilbageknap } from "./tilbageknap";

/** Holder man længere end det, er det for at kigge og ikke for at skifte. */
const HOLD_MS = 250;
/** Så langt ned skal man trække for at lukke. */
const LUK_PX = 90;

/**
 * Billeder i fuld skærm, ét ad gangen.
 *
 * Et tryk til højre er det næste, til venstre det forrige. Holder man, står
 * tiden stille, og trækker man ned, lukker den.
 *
 * Teksten står over og under billedet og aldrig på det. Et billede fra en bar
 * kan være hvad som helst, og så kan man ikke love, at teksten kan læses.
 */
export function Storyviser<B extends Avisbillede>({
  billeder,
  start,
  selvkoerende = false,
  iAvisen = false,
  onVist,
  onLuk,
  bund,
}: {
  billeder: readonly B[];
  start: string;
  /** Skifter selv efter et par sekunder. */
  selvkoerende?: boolean;
  iAvisen?: boolean;
  onVist?: (billede: B) => void;
  onLuk: () => void;
  bund?: (billede: B) => ReactNode;
}) {
  const flade = useRef<HTMLDivElement>(null);
  useOverlag(flade);
  useTilbageknap(onLuk);

  // Rækkefølgen fra da man åbnede. Ellers byttede de rundt, når de blev set.
  const [orden] = useState(() => billeder.map((b) => b.storyId as string));
  const [nu, setNu] = useState(start);
  const [klar, setKlar] = useState<string | undefined>();
  const [holder, setHolder] = useState(false);
  const [spoerger, setSpoerger] = useState(false);
  const [traek, setTraek] = useState(0);
  const greb = useRef<{ y: number; tid: number } | undefined>(undefined);
  /** Trykket var et hold eller et træk, og klikket efter det tæller ikke. */
  const spist = useRef(false);

  const findes = orden.filter((id) => billeder.some((b) => b.storyId === id));
  const billede = billeder.find((b) => b.storyId === nu);
  const plads = findes.indexOf(nu);

  const gaaTil = (id: string | undefined) => {
    setSpoerger(false);
    setHolder(false);
    if (id === undefined) onLuk();
    else setNu(id);
  };
  const naeste = () => gaaTil(findes[plads + 1]);
  const forrige = () => gaaTil(findes[Math.max(plads - 1, 0)]);

  // Det blev fjernet, mens man så på det. Videre til det næste, der er der endnu.
  const vaek = billede === undefined;
  const efterVaek = orden.slice(orden.indexOf(nu)).find((id) => findes.includes(id));
  useEffect(() => {
    if (!vaek) return;
    if (efterVaek === undefined) onLuk();
    else {
      setSpoerger(false);
      setNu(efterVaek);
    }
  }, [vaek, efterVaek, onLuk]);

  // Det næste hentes, mens man ser på det her.
  const naesteUrl = billeder.find((b) => b.storyId === findes[plads + 1])?.url;
  useEffect(() => {
    if (naesteUrl !== undefined) new Image().src = naesteUrl;
  }, [naesteUrl]);

  // Knappen, der havde fokus, kan være væk, og så hører fladen ikke tasterne.
  useEffect(() => {
    if (!flade.current?.contains(document.activeElement)) {
      flade.current?.focus({ preventScroll: true });
    }
  }, [nu, spoerger]);

  if (billede === undefined) return null;

  const paaTast = (event: KeyboardEvent) => {
    holdTabInde(event as KeyboardEvent<HTMLElement>, flade.current);
    if (event.key === "Escape") {
      // Under avisens billeder ligger avisen, og den lytter også.
      event.stopPropagation();
      event.preventDefault();
      if (spoerger) setSpoerger(false);
      else onLuk();
    } else if (event.key === "ArrowRight") naeste();
    else if (event.key === "ArrowLeft") forrige();
  };

  const tag = (event: PointerEvent<HTMLDivElement>) => {
    greb.current = { y: event.clientY, tid: event.timeStamp };
    spist.current = false;
    setHolder(true);
  };
  const flyt = (event: PointerEvent<HTMLDivElement>) => {
    if (greb.current !== undefined) {
      setTraek(Math.max(0, event.clientY - greb.current.y));
    }
  };
  const slip = (event: PointerEvent<HTMLDivElement>) => {
    const g = greb.current;
    greb.current = undefined;
    setHolder(false);
    setTraek(0);
    if (g === undefined || event.type !== "pointerup") return;
    const ned = event.clientY - g.y;
    spist.current = ned > 10 || event.timeStamp - g.tid > HOLD_MS;
    if (ned > LUK_PX) onLuk();
  };
  const spis = (event: MouseEvent) => {
    if (!spist.current) return;
    spist.current = false;
    event.stopPropagation();
  };

  const venter = holder || spoerger || klar !== nu;

  return (
    <div
      ref={flade}
      className="storyviser"
      role="dialog"
      aria-modal="true"
      aria-label={`${billede.navn}, billede ${plads + 1} af ${findes.length}`}
      tabIndex={-1}
      onKeyDown={paaTast}
    >
      {findes.length > 1 && (
        <div className="storytid" aria-hidden="true">
          {findes.map((id, i) => (
            <span key={id} className={i < plads ? "faerdig" : undefined}>
              {i === plads && (
                <span
                  // Med ro på skifter den ikke selv: reglen for
                  // `prefers-reduced-motion` ville gøre tiden færdig med det samme.
                  className={selvkoerende && !vilHaveRo() ? "loeber" : undefined}
                  style={{ animationPlayState: venter ? "paused" : "running" }}
                  onAnimationEnd={naeste}
                />
              )}
            </span>
          ))}
        </div>
      )}

      <header className="storytop">
        <Avatar
          userId={billede.userId}
          emoji={billede.emoji}
          navn={billede.navn}
          farve={billede.farve}
        />
        <span className="midt">
          <span className="navn">{billede.navn}</span>
          <span className="under">{klokken(billede.createdAt)}</span>
        </span>
        <button
          className="storyknap"
          aria-label="Fjern billedet"
          aria-expanded={spoerger}
          onClick={() => setSpoerger(!spoerger)}
        >
          <SkraldIkon />
        </button>
        <button className="storyknap" aria-label="Luk" onClick={onLuk}>
          <LukIkon />
        </button>
      </header>

      <div
        className="storyfelt"
        onPointerDown={tag}
        onPointerMove={flyt}
        onPointerUp={slip}
        onPointerCancel={slip}
        onClickCapture={spis}
        style={
          traek > 0 ? { transform: `translateY(${traek}px)`, transition: "none" } : undefined
        }
      >
        <Billede
          key={billede.storyId}
          billede={billede}
          onKlar={() => {
            setKlar(billede.storyId);
            onVist?.(billede);
          }}
          onFejl={() => setKlar(billede.storyId)}
        />
        {plads > 0 && (
          <button className="storyforrige" aria-label="Forrige billede" onClick={forrige} />
        )}
        <button
          className="storynaeste"
          aria-label={plads + 1 < findes.length ? "Næste billede" : "Færdig"}
          onClick={naeste}
        />
      </div>

      {billede.tekst !== undefined && <p className="storytekst">{billede.tekst}</p>}
      <div className="storybund">
        {spoerger ? (
          <Fjern
            billede={billede}
            iAvisen={iAvisen}
            onFortryd={() => setSpoerger(false)}
          />
        ) : (
          bund?.(billede)
        )}
      </div>
    </div>
  );
}

function Billede({
  billede,
  onKlar,
  onFejl,
}: {
  billede: Avisbillede;
  onKlar: () => void;
  onFejl: () => void;
}) {
  const [fejlet, setFejlet] = useState(false);
  if (fejlet) return <p className="storyfejl">Billedet kunne ikke hentes.</p>;
  return (
    <img
      src={billede.url}
      alt={billede.tekst ?? `Billede fra ${billede.navn}`}
      draggable={false}
      onLoad={onKlar}
      onError={() => {
        setFejlet(true);
        onFejl();
      }}
    />
  );
}

/** Alle i Kanalen kan fjerne et billede. Se `fjernStory` i convex/stories.ts. */
function Fjern({
  billede,
  iAvisen,
  onFortryd,
}: {
  billede: Avisbillede;
  iAvisen: boolean;
  onFortryd: () => void;
}) {
  const fjern = useMutation(api.stories.fjernStory);
  const [arbejder, setArbejder] = useState(false);
  const [fejl, setFejl] = useState<string | undefined>();

  const tryk = async () => {
    setArbejder(true);
    setFejl(undefined);
    try {
      await fjern({ storyId: billede.storyId });
    } catch (error) {
      setFejl(fejltekst(error));
      setArbejder(false);
    }
  };

  return (
    <div className="storyspoerg">
      <p>
        {billede.erMin
          ? iAvisen
            ? "Fjern dit billede fra avisen?"
            : "Fjern dit billede? Så kan du tage et nyt i aften."
          : "Er du på billedet, eller er det over stregen? Så fjern det for alle."}
      </p>
      {fejl !== undefined && <p role="alert">{fejl}</p>}
      <div className="storyvalg">
        <button className="knap" onClick={onFortryd}>
          Behold
        </button>
        <button
          className="knap primaer"
          data-tik
          disabled={arbejder}
          onClick={() => void tryk()}
        >
          {arbejder ? "Fjerner …" : "Fjern for alle"}
        </button>
      </div>
    </div>
  );
}

const vilHaveRo = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
