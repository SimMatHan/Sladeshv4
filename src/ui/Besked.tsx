import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { REAKTIONER, samledeReaktioner } from "../../convex/messageRules";
import { erForeloebig } from "../lib/optimistiskeKald";
import { klokken } from "../lib/visning";
import { Avatar } from "./Avatar";
import { delLinks, erKunEmoji } from "./beskedregler";
import { tik } from "./haptik";

/**
 * Én besked i tråden, med reaktioner, citat og menu.
 *
 * ## Boblen er en knap
 *
 * Et tryk åbner menuen, og et langt tryk gør det samme, fordi det er det, man
 * er vant til fra andre chatter. Kun langt tryk ville være skjult: ingen
 * opdager det af sig selv, og med tastatur findes det ikke.
 *
 * Knappen ligger som en usynlig flade OVER teksten frem for at være boblen
 * selv. Så kan et link og et citat i den stadig trykkes på, for de ligger over
 * fladen, og en skærmlæser får både beskeden og knappen.
 */

/** Så længe skal fingeren hvile, før det er et langt tryk. */
const LANGT_TRYK_MS = 380;
/** Flytter den sig mere end det her, er det en rulning. */
const RULLE_PX = 8;

export type Beskeddok = Doc<"messages">;

export function Besked({
  besked,
  original,
  minUserId,
  samlet,
  ny,
  aaben,
  onAabn,
  onLuk,
  onReager,
  onSvar,
  onSlet,
  onVaelgPerson,
}: {
  besked: Beskeddok;
  /** Den, der svares på. `undefined`, hvis den ikke findes mere. */
  original: Beskeddok | undefined;
  minUserId: Id<"users"> | undefined;
  /** Samme afsender kort efter sig selv: navnet gentages ikke. */
  samlet: boolean;
  /** Kom, mens man så på. Så glider den ind. */
  ny: boolean;
  aaben: boolean;
  onAabn: () => void;
  onLuk: () => void;
  onReager: (emoji: string | null) => void;
  onSvar: () => void;
  onSlet: () => void;
  onVaelgPerson: (userId: Id<"users">) => void;
}) {
  const min = besked.senderId === minUserId;
  const foreloebig = erForeloebig(besked._id);
  const grupper = samledeReaktioner(besked.reaktioner, minUserId);
  const stor = besked.svarPaa === undefined && erKunEmoji(besked.text);

  const langt = useRef<{ x: number; y: number; ur: number } | undefined>(undefined);
  /** Åbnede det lange tryk menuen, må klikket, når man slipper, ikke lukke den. */
  const varLangt = useRef(false);
  const slip = () => {
    clearTimeout(langt.current?.ur);
    langt.current = undefined;
  };
  useEffect(() => slip, []);
  const hvil = (event: PointerEvent) => {
    slip();
    varLangt.current = false;
    langt.current = {
      x: event.clientX,
      y: event.clientY,
      ur: window.setTimeout(() => {
        varLangt.current = true;
        tik();
        onAabn();
      }, LANGT_TRYK_MS),
    };
  };
  const flyt = (event: PointerEvent) => {
    const fra = langt.current;
    if (fra === undefined) return;
    if (Math.hypot(event.clientX - fra.x, event.clientY - fra.y) > RULLE_PX) slip();
  };

  const klasser = ["besked", min && "min", samlet && "samlet", ny && "ny", aaben && "valgt"];

  return (
    <div id={`besked-${besked._id}`} className={klasser.filter(Boolean).join(" ")}>
      {!samlet && !min && (
        <button className="afsender" onClick={() => onVaelgPerson(besked.senderId)}>
          <Avatar
            userId={besked.senderId}
            emoji={besked.senderEmoji}
            navn={besked.senderName}
            farve={besked.senderAvatarColor}
          />
          <span className="navn">{besked.senderName}</span>
        </button>
      )}

      <div className={stor ? "boble storemoji" : "boble"}>
        {besked.svarPaa !== undefined && (
          <Citat original={original} minUserId={minUserId} />
        )}
        <span className="beskedtekst">
          {delLinks(besked.text).map((del, nummer) =>
            del.link ? (
              <a key={nummer} href={del.tekst} target="_blank" rel="noopener noreferrer">
                {del.tekst}
              </a>
            ) : (
              del.tekst
            ),
          )}
        </span>
        <span className="tid">{foreloebig ? "Sender …" : klokken(besked.createdAt)}</span>

        {!foreloebig && (
          <button
            className="boblevalg"
            data-tik
            aria-label={
              min ? "Reager, svar eller slet din besked" : `Reager på eller svar ${besked.senderName}`
            }
            aria-expanded={aaben}
            onClick={() => {
              slip();
              if (varLangt.current) varLangt.current = false;
              else if (aaben) onLuk();
              else onAabn();
            }}
            onPointerDown={hvil}
            onPointerMove={flyt}
            onPointerUp={slip}
            onPointerCancel={slip}
          />
        )}
      </div>

      {grupper.length > 0 && (
        <div className="reaktioner">
          {grupper.map((gruppe) => (
            <button
              key={gruppe.emoji}
              className="reaktion"
              data-tik
              aria-pressed={gruppe.min}
              aria-label={`${gruppe.emoji} fra ${gruppe.navne.join(", ")}`}
              onClick={() => onReager(gruppe.min ? null : gruppe.emoji)}
            >
              <span>{gruppe.emoji}</span>
              {gruppe.navne.length > 1 && <span>{gruppe.navne.length}</span>}
            </button>
          ))}
        </div>
      )}

      {aaben && (
        <Beskedmenu
          tekst={besked.text}
          grupper={grupper}
          onLuk={onLuk}
          onReager={onReager}
          onSvar={onSvar}
          onSlet={min ? onSlet : undefined}
        />
      )}
    </div>
  );
}

/** Det, der svares på. Et tryk ruller op til det. */
function Citat({
  original,
  minUserId,
}: {
  original: Beskeddok | undefined;
  minUserId: Id<"users"> | undefined;
}) {
  if (original === undefined) {
    return <span className="citat">Beskeden er slettet</span>;
  }
  return (
    <button
      className="citat"
      onClick={() => {
        const ned = document.getElementById(`besked-${original._id}`);
        ned?.scrollIntoView({ block: "center", behavior: "smooth" });
        // Klassen tages af igen, så blinket også kommer næste gang.
        ned?.classList.remove("fundet");
        requestAnimationFrame(() => ned?.classList.add("fundet"));
      }}
    >
      <span className="citatnavn">
        {original.senderId === minUserId ? "Dig" : original.senderName}
      </span>
      <span className="citattekst">{original.text}</span>
    </button>
  );
}

/**
 * Menuen ved boblen: seks reaktioner og det, man ellers kan gøre.
 *
 * Et panel ved beskeden og ikke et bundark: man reagerer på noget, man kigger
 * på, og et ark ville lægge sig hen over det.
 */
function Beskedmenu({
  tekst,
  grupper,
  onLuk,
  onReager,
  onSvar,
  onSlet,
}: {
  tekst: string;
  grupper: ReturnType<typeof samledeReaktioner>;
  onLuk: () => void;
  onReager: (emoji: string | null) => void;
  onSvar: () => void;
  /** Kun på ens egne. */
  onSlet?: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [under, setUnder] = useState(false);
  const [spoerger, setSpoerger] = useState(false);
  const [kopieret, setKopieret] = useState(false);
  const minEmoji = grupper.find((gruppe) => gruppe.min)?.emoji;

  // En ny funktion ved hver tegning. I afhængighederne ville den flytte fokus,
  // hver gang der kom en besked.
  const luk = useRef(onLuk);
  luk.current = onLuk;

  useEffect(() => {
    const menu = panel.current;
    if (menu === null) return;

    // Over boblen, medmindre den så ryger op under fanerne.
    if (menu.getBoundingClientRect().top < parseFloat(getComputedStyle(menu).scrollMarginTop)) {
      setUnder(true);
    }

    const knap = document.activeElement;
    // Kun med tastatur. Fokus på en knap ville lukke telefonens tastatur.
    const medTaster = knap instanceof HTMLElement && knap.matches(".boblevalg:focus-visible");
    if (medTaster) menu.querySelector("button")?.focus();

    const paaTast = (event: KeyboardEvent) => {
      if (event.key === "Escape") luk.current();
    };
    window.addEventListener("keydown", paaTast);
    return () => {
      window.removeEventListener("keydown", paaTast);
      // Panelet er væk nu, og fokus med det. Uden det her begyndte Tab forfra.
      if (medTaster && document.activeElement === document.body) knap.focus();
    };
  }, []);

  // En lang besked nederst kan have sin menu uden for skærmen.
  useEffect(() => {
    panel.current?.scrollIntoView({ block: "nearest" });
  }, [under]);

  /*
   * Dugen lukker kun på et tryk, der også BEGYNDTE på den. Efter et langt tryk
   * ligger den under fingeren, når den slipper, og ville lukke med det samme.
   */
  const begyndt = useRef(false);

  const kopier = async () => {
    try {
      await navigator.clipboard.writeText(tekst);
      setKopieret(true);
      setTimeout(() => luk.current(), 700);
    } catch {
      // Uden adgang til udklipsholderen skal der ikke stå "Kopieret".
      onLuk();
    }
  };

  return (
    <>
      <button
        className="menudug"
        aria-label="Luk"
        tabIndex={-1}
        onPointerDown={() => {
          begyndt.current = true;
        }}
        onClick={(event) => {
          if (begyndt.current || event.detail === 0) onLuk();
        }}
      />
      <div
        ref={panel}
        className={under ? "beskedmenu under" : "beskedmenu"}
        role="group"
        aria-label="Reager eller svar"
      >
        <div className="reaktionsvalg">
          {REAKTIONER.map((emoji) => (
            <button
              key={emoji}
              data-tik
              aria-pressed={emoji === minEmoji}
              aria-label={`Reager med ${emoji}`}
              onClick={() => onReager(emoji === minEmoji ? null : emoji)}
            >
              {emoji}
            </button>
          ))}
        </div>

        {grupper.length > 0 && (
          <p className="reaktionsnavne">
            {grupper.map((g) => `${g.emoji} ${g.navne.join(", ")}`).join(" · ")}
          </p>
        )}

        <div className="beskedvalg">
          {/* Uden `data-tik`: feltet skal have fokus af fingerens eget tryk,
              ellers kommer tastaturet ikke op på en iPhone. Se haptik.ts. */}
          <button onClick={onSvar}>Svar</button>
          <button onClick={() => void kopier()}>
            {kopieret ? "Kopieret ✓" : "Kopiér"}
          </button>
          {onSlet !== undefined && (
            <button
              className="fare"
              onClick={() => (spoerger ? onSlet() : setSpoerger(true))}
            >
              {spoerger ? "Slet for alle?" : "Slet"}
            </button>
          )}
        </div>
      </div>
    </>
  );
}
