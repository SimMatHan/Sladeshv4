/**
 * Udsnittet af et billede: et kvadrat, man trækker og zoomer på plads.
 *
 * Alt er i billedets egne pixels, så skærmens størrelse er ligegyldig. Rene
 * funktioner, så de kan prøves uden en browser.
 */

export const ZOOM_MAKS = 4;

export type Maal = { bredde: number; hoejde: number };

/** Midten af udsnittet, og hvor tæt på man er. 1 er så meget, der kan være. */
export type Udsnit = { x: number; y: number; zoom: number };

export const helt = ({ bredde, hoejde }: Maal): Udsnit => ({
  x: bredde / 2,
  y: hoejde / 2,
  zoom: 1,
});

/** Kvadratets side. */
export const side = ({ bredde, hoejde }: Maal, zoom: number): number =>
  Math.min(bredde, hoejde) / zoom;

/** Holder udsnittet inde i billedet, så der aldrig er en tom kant. */
export function klem(maal: Maal, udsnit: Udsnit): Udsnit {
  const zoom = Math.min(Math.max(udsnit.zoom, 1), ZOOM_MAKS);
  const halv = side(maal, zoom) / 2;
  const mellem = (v: number, laengde: number) =>
    Math.min(Math.max(v, halv), laengde - halv);
  return {
    x: mellem(udsnit.x, maal.bredde),
    y: mellem(udsnit.y, maal.hoejde),
    zoom,
  };
}
