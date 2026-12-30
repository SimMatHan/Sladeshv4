import {
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Avatar } from "./Avatar";
import { holdTabInde } from "./fokus";
import { LukIkon } from "./Ikoner";
import { useOverlag } from "./overlag";
import { useTilbageknap } from "./tilbageknap";

type Person = Omit<ComponentProps<typeof Avatar>, "stor">;

/** Den store avatar på en profil. Et tryk viser den i fuld størrelse. */
export function Avatarknap(person: Person) {
  const knap = useRef<HTMLButtonElement>(null);
  const [fra, setFra] = useState<DOMRect | undefined>();

  return (
    <>
      <button
        ref={knap}
        type="button"
        // Tom, mens billedet er ude af den. Ellers var det der to gange.
        className={fra === undefined ? "avatarknap" : "avatarknap aaben"}
        aria-label={`Vis profilbilledet af ${person.navn} stort`}
        onClick={() => setFra(knap.current?.getBoundingClientRect())}
      >
        <Avatar {...person} stor />
      </button>
      {fra !== undefined &&
        // Ud af arket: dets glas gør det til rammen om alt, der er `fixed`.
        createPortal(
          <StortBillede person={person} fra={fra} onLuk={() => setFra(undefined)} />,
          document.body,
        )}
    </>
  );
}

const BEVAEGELSE = { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" };

/**
 * Billedet vokser ud af den avatar, man trykkede på, og falder tilbage i den
 * igen. Rundt i den ene ende og firkantet i den anden, så hjørnerne af et foto
 * også kan ses.
 */
function StortBillede({
  person,
  fra,
  onLuk,
}: {
  person: Person;
  fra: DOMRect;
  onLuk: () => void;
}) {
  const flade = useRef<HTMLDivElement>(null);
  const billede = useRef<HTMLDivElement>(null);
  const vokser = useRef<Animation | undefined>(undefined);
  const [lukker, setLukker] = useState(false);
  useOverlag(flade);

  useLayoutEffect(() => {
    const element = billede.current;
    if (element === null || vilHaveRo()) return;
    const til = element.getBoundingClientRect();
    const x = fra.left + fra.width / 2 - (til.left + til.width / 2);
    const y = fra.top + fra.height / 2 - (til.top + til.height / 2);
    const animation = element.animate(
      [
        {
          transform: `translate(${x}px, ${y}px) scale(${fra.width / til.width})`,
          borderRadius: "50%",
        },
        { transform: "none", borderRadius: getComputedStyle(element).borderRadius },
      ],
      { ...BEVAEGELSE, fill: "both" },
    );
    vokser.current = animation;
    return () => animation.cancel();
  }, [fra]);

  const luk = () => {
    if (lukker) return;
    const animation = vokser.current;
    if (animation === undefined) {
      onLuk();
      return;
    }
    setLukker(true);
    animation.onfinish = onLuk;
    animation.reverse();
  };
  useTilbageknap(luk);

  const paaTast = (event: KeyboardEvent<HTMLDivElement>) => {
    // Arket nedenunder hører også tasterne, for portalen er stadig dets barn.
    event.stopPropagation();
    holdTabInde(event, flade.current);
    if (event.key !== "Escape") return;
    event.preventDefault();
    luk();
  };

  return (
    <div
      ref={flade}
      className={lukker ? "stortbillede lukker" : "stortbillede"}
      role="dialog"
      aria-modal="true"
      aria-label={`Profilbillede af ${person.navn}`}
      tabIndex={-1}
      onKeyDown={paaTast}
    >
      {/* Et tryk hvor som helst lukker. Krydset er tastaturets vej ud. */}
      <button className="stortbilledeflade" aria-label="Luk" tabIndex={-1} onClick={luk} />
      <button className="storyknap" aria-label="Luk" onClick={luk}>
        <LukIkon />
      </button>
      <div ref={billede} className="stortbilledefoto">
        <Avatar {...person} stor />
      </div>
      <p className="stortbilledenavn">{person.navn}</p>
    </div>
  );
}

const vilHaveRo = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
