import { useRef, type KeyboardEvent } from "react";

/**
 * Fanestriben — appens ene måde at skifte mellem sideordnede visninger.
 *
 * Skallen brugte den allerede til Stilling · Chat · Kort · Historik, men
 * markuppen lå løst i App.tsx. Da Admin skulle bruge præcis den samme stribe
 * til sine fem områder, blev den trukket ud her frem for at blive skrevet af
 * — ét mønster, ét sted, samme tastaturopførsel begge steder.
 *
 * `role="tablist"` og `aria-selected` frem for `aria-current`: det her er
 * faner inde i en visning, ikke navigation mellem sider. Skallens bundnav er
 * det modsatte og bruger derfor `aria-current`.
 *
 * ## Tastaturet
 *
 * Striben er ÉT stop med Tab, og pilene flytter mellem fanerne — sådan
 * forventer en skærmlæser, at en `tablist` opfører sig. Før var hver fane
 * sit eget stop, og pilene gjorde ingenting.
 */
export type Fanevalg<T extends string> = {
  id: T;
  etiket: string;
  /** Står over etiketten. Har én fane et, skal de alle have det. */
  emoji?: string;
  /**
   * Den lille prik der siger "der er sket noget her".
   *
   * Bevidst et boolean og ikke et tal: et tal inviterer til at tælle ulæste
   * beskeder i en chat, der alligevel tømmer sig selv hvert døgn.
   */
  prik?: boolean;
};

export function Faner<T extends string>({
  valg,
  aktiv,
  onVaelg,
  navn,
  panel,
}: {
  valg: readonly Fanevalg<T>[];
  aktiv: T;
  onVaelg: (id: T) => void;
  /** Hvad striben vælger imellem. Læses op, vises ikke. */
  navn: string;
  /** `id` på det element, fanerne skifter indholdet i. */
  panel?: string;
}) {
  const striben = useRef<HTMLDivElement>(null);

  const paaTast = (event: KeyboardEvent<HTMLDivElement>) => {
    const nu = valg.findIndex((fane) => fane.id === aktiv);
    const til =
      event.key === "ArrowRight"
        ? (nu + 1) % valg.length
        : event.key === "ArrowLeft"
          ? (nu - 1 + valg.length) % valg.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? valg.length - 1
              : undefined;
    if (til === undefined) return;

    event.preventDefault();
    onVaelg(valg[til].id);
    striben.current?.querySelectorAll<HTMLElement>('[role="tab"]')[til]?.focus();
  };

  return (
    <div
      ref={striben}
      className={
        valg[0]?.emoji === undefined ? "segmenter" : "segmenter medemoji"
      }
      role="tablist"
      aria-label={navn}
      onKeyDown={paaTast}
    >
      {valg.map((fane) => (
        <button
          key={fane.id}
          role="tab"
          data-tik
          className="segment"
          aria-selected={aktiv === fane.id}
          aria-controls={panel}
          tabIndex={aktiv === fane.id ? 0 : -1}
          onClick={() => onVaelg(fane.id)}
        >
          {fane.emoji !== undefined && (
            <span className="segmentemoji" aria-hidden="true">
              {fane.emoji}
            </span>
          )}
          {fane.etiket}
          {fane.prik === true && (
            <span className="prik">
              <span className="kun-oplaest">, nyt</span>
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
