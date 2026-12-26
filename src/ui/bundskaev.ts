import { useEffect } from "react";
import { bundskaev } from "./bundskaevregler";

/**
 * Retter alt det faste, naar layout-viewporten er kortere end skaermen.
 *
 * ## Fejlen
 *
 * Af og til staar navigationen for hoejt, med en moerk stribe under sig. Det
 * samme sker for skriveren over tastaturet, for arkene og for
 * opstartsskaermen, hvor øllet holder op, foer skaermen goer.
 *
 * `position: fixed` regner fra LAYOUT-viewporten, ikke fra skaermen, og iOS kan
 * lade den blive kortere end skaermen — efter tastaturet har vaeret oppe, men
 * ogsaa helt fra start. Saa rykker ALT fast med.
 *
 * ## Hvorfor den her og ikke flere spaerrer i tastatur.ts
 *
 * Der ligger allerede to forsoeg paa at FOREBYGGE det: at slippe feltet, naar
 * tastaturet gaar ned, og at rydde op ved afmontering. Begge er rigtige, og
 * begge hjaelper — men ingen af dem kan tvinge iOS til at give
 * layout-viewporten tilbage. Det er der ingen web-API, der kan.
 *
 * Saa i stedet MAALER vi, hvor meget der mangler, og CSS'en trækker det fra
 * hvert eneste `bottom`. Mangler der ikke noget — hvilket er det meste af tiden
 * — er variablen 0, og intet flytter sig. Reglen staar i bundskaevregler.ts.
 *
 * ## Fra opstarten
 *
 * Den laa i skallen, som foerst tegnes, naar profilen er hentet. Opstarten og
 * login fik derfor aldrig rettelsen, og de er de eneste, der fylder skaermen.
 */
export function useBundskaev(): void {
  useEffect(() => {
    const vv = window.visualViewport;
    const rod = document.documentElement;
    if (vv === null || vv === undefined) return;

    let sidste = -1;
    /** Er den synlige flade set stoerre end layoutet? Se bundskaevregler.ts. */
    let synligErRigtig = false;

    const maal = () => {
      const forskel = vv.height - window.innerHeight;
      if (vv.offsetTop === 0 && forskel >= 4) synligErRigtig = true;
      // Lige store, og ikke fordi tastaturet dækker: det foerste maal er 0 igen.
      else if (Math.abs(forskel) < 4) synligErRigtig = false;

      const px = bundskaev(
        {
          innerHeight: window.innerHeight,
          visualHeight: vv.height,
          offsetTop: vv.offsetTop,
          zoom: vv.scale,
          skaermhoejde: helSkaerm() ? window.screen.height : undefined,
        },
        synligErRigtig,
      );

      // Kun ved aendring. `visualViewport` melder mange gange i sekundet
      // under en rulning, og en skrivning til `style` per melding ville
      // invalidere layoutet lige saa ofte.
      if (px === sidste) return;
      sidste = px;
      rod.style.setProperty("--bundskaev", `${px}px`);
    };

    // iOS giver ikke altid en sidste melding, naar den er faerdig med at flytte
    // paa siden. Saa der maales igen lidt efter alt det, der plejer at goere det.
    let ure: number[] = [];
    const maalOgIgen = () => {
      for (const ur of ure) clearTimeout(ur);
      maal();
      ure = [100, 400, 1200].map((ms) => window.setTimeout(maal, ms));
    };

    maalOgIgen();
    vv.addEventListener("resize", maal);
    // `scroll` med: iOS flytter den visuelle viewport under en rulning, og
    // det er netop under rulning, fejlen bliver synlig.
    vv.addEventListener("scroll", maal);
    window.addEventListener("resize", maal);
    window.addEventListener("orientationchange", maalOgIgen);
    window.addEventListener("pageshow", maalOgIgen);
    document.addEventListener("visibilitychange", maalOgIgen);
    document.addEventListener("focusin", maalOgIgen);
    document.addEventListener("focusout", maalOgIgen);

    return () => {
      for (const ur of ure) clearTimeout(ur);
      vv.removeEventListener("resize", maal);
      vv.removeEventListener("scroll", maal);
      window.removeEventListener("resize", maal);
      window.removeEventListener("orientationchange", maalOgIgen);
      window.removeEventListener("pageshow", maalOgIgen);
      document.removeEventListener("visibilitychange", maalOgIgen);
      document.removeEventListener("focusin", maalOgIgen);
      document.removeEventListener("focusout", maalOgIgen);
      // Appen afmonteres kun, naar den lukkes — men en efterladt variabel paa
      // `<html>` ville overleve en hot reload under udvikling og forvirre den
      // naeste maaling.
      rod.style.removeProperty("--bundskaev");
    };
  }, []);
}

/**
 * Gaar siden hele vejen fra skaermens top til dens bund?
 *
 * Kun saa er `screen.height` det, siden BURDE vaere. Den sidste betingelse er den
 * vigtige: er der ingen luft til statuslinjen, begynder siden UNDER den, og saa er
 * den kortere end skaermen med rette. Blev den rettet dér, ville navigationen
 * ryge ud over kanten.
 */
function helSkaerm(): boolean {
  const { innerWidth, innerHeight, screen } = window;
  const fraHjemmeskaermen =
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator && navigator.standalone === true);
  if (!fraHjemmeskaermen) return false;
  if (innerWidth > innerHeight || innerWidth !== screen.width) return false;

  const top = getComputedStyle(document.documentElement).getPropertyValue("--top-sikker");
  return Number.parseFloat(top) > 0;
}
