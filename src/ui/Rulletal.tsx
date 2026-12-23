import type { CSSProperties } from "react";

/**
 * Et tal, der ruller til sin nye værdi som et kilometertæller.
 *
 * Et tal, der bare er et andet, ser man ikke skifte. Ruller det, ved man, at
 * det var DET, der ændrede sig, og hvilken vej.
 *
 * Kun cifrene ruller. Komma og punktum står stille. Hjulene tælles fra HØJRE,
 * så enerne bliver ved med at være enerne, når 9 bliver til 10.
 *
 * Selve båndet 0–9 er tegnet i CSS (`.rullehjul::before`), så der ikke ligger
 * ti usynlige cifre i teksten for hvert tal på skærmen.
 */
export function Rulletal({ tekst }: { tekst: string }) {
  const tegn = [...tekst];

  return (
    <span className="rulletal">
      <span className="kun-oplaest">{tekst}</span>
      <span aria-hidden="true">
        {tegn.map((t, nummer) => {
          const fraHoejre = tegn.length - nummer;
          return /\d/.test(t) ? (
            <span
              key={fraHoejre}
              className="rullehjul"
              style={{ "--ciffer": t } as CSSProperties}
            >
              {/* Holder pladsen og grundlinjen. Det er båndet, man ser. */}
              <span>{t}</span>
            </span>
          ) : (
            <span key={fraHoejre}>{t}</span>
          );
        })}
      </span>
    </span>
  );
}
