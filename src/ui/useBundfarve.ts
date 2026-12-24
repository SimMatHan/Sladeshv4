import { useEffect } from "react";

/**
 * Farven bag siden, når man trækker forbi bunden på Mig.
 *
 * En iPhone giver efter, når man ruller for langt, og viser dokumentets egen
 * farve. Øverst på Mig er den rigtig, men nederst er siden øl, og så kom der en
 * mørk eller lys stribe til syne under den.
 *
 * Telefonen kan kun få ÉN farve til begge ender. Derfor skifter den, når man er
 * halvvejs, hvor ingen af enderne kan ses. Se `html[data-bund]` i index.css.
 */
export function useBundfarve(): void {
  useEffect(() => {
    const rod = document.documentElement;
    const maal = () => {
      const nederst = window.scrollY > (rod.scrollHeight - window.innerHeight) / 2;
      if (nederst) rod.dataset.bund = "oel";
      else delete rod.dataset.bund;
    };
    maal();
    window.addEventListener("scroll", maal, { passive: true });
    return () => {
      window.removeEventListener("scroll", maal);
      delete rod.dataset.bund;
    };
  }, []);
}
