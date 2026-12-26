/*
 * Hvor meget den faste bundklynge staar for hoejt — uden browser.
 *
 * EGEN FIL, samme graense som `tastaturskifte.ts` og `positionsregler.ts`:
 * `scripts/logic-test.ts` koerer i node uden DOM-typer, saa maalingen ligger
 * i bundskaev.ts og REGLEN her.
 */

/**
 * Under dette flytter vi ingenting.
 *
 * `visualViewport.height` giver broekdele af en pixel, og de to maal kan
 * vaere et par pixels fra hinanden uden at der er noget galt. Fejlen, det
 * her findes for, er omkring 60 px.
 */
const MINDSTE_PX = 4;

/**
 * Over dette tror vi ikke paa maalingen.
 *
 * En korrektion, der er stoerre end dette, ville skubbe navigationen helt
 * ud af skaermen — og en app uden navigation er vaerre end en, hvor den
 * staar for hoejt. Loftet er altsaa ikke et gaet paa fejlens stoerrelse,
 * men en sikring mod at gøre det vaerre.
 */
const MEST_PX = 160;

/**
 * Det mest, der kan mangle op til hele skaermen.
 *
 * Det, iOS trækker fra, er statuslinjens hoejde: 47 til 62 px. Mangler der mere
 * end det her, er det noget andet — en app i et vindue, eller et tastatur — og
 * saa roerer vi ingenting.
 */
const MEST_TIL_SKAERMEN_PX = 100;

export type Bundmaal = {
  /** `window.innerHeight` — layout-viewporten. */
  innerHeight: number;
  /** `visualViewport.height` — den synlige flade. */
  visualHeight: number;
  /** `visualViewport.offsetTop`. */
  offsetTop: number;
  /** `visualViewport.scale`. Er der zoomet ind, passer ingen af maalene. */
  zoom: number;
  /**
   * `screen.height`, men KUN naar appen fylder hele skaermen: aabnet fra
   * hjemmeskaermen, i portraet, og med indholdet oppe under statuslinjen.
   * Ellers `undefined`. Se `helSkaerm` i bundskaev.ts.
   */
  skaermhoejde: number | undefined;
};

/**
 * Hvor mange pixels mangler der under det faste, foer det naar skaermens bund?
 *
 * ## To maal, fordi der er to fejl
 *
 * `position: fixed` regner fra LAYOUT-viewporten (`innerHeight`), ikke fra
 * skaermen. Er den for kort, staar alt fast for hoejt, med en stribe af appens
 * baggrund nedenunder.
 *
 * 1. **Kun layoutet er for kort.** Den synlige flade er rigtig, og forskellen paa
 *    de to er striben.
 * 2. **BEGGE er for korte**, lige meget. Saa er der ingen forskel at maale, og
 *    det foerste maal svarer 0, mens striben staar der. Det goer iOS med en app
 *    fra hjemmeskaermen, der bruger `black-translucent`: den trækker
 *    statuslinjens hoejde fra, selv om siden begynder helt oppe bag den. Den
 *    findes i WebKits fejlliste som 313800. Her er skaermen selv den eneste, der
 *    kender svaret.
 *
 * ## Tastaturet
 *
 * Med tastaturet oppe er den synlige flade mindre, og maal 1 svarer 0. Det
 * andet gaelder stadig: i den fejl maales tastaturet ogsaa fra den for korte
 * bund, saa `--tastatur` er lige saa meget for hoej, og korrektionen skal
 * trækkes fra. `synligErRigtig` skiller de to fejl ad — er den synlige flade
 * maalt rigtig foer, er tastaturets hoejde det ogsaa, og saa skal intet rettes.
 */
export function bundskaev(maal: Bundmaal, synligErRigtig: boolean): number {
  const { innerHeight, visualHeight, offsetTop, zoom, skaermhoejde } = maal;
  if (!Number.isFinite(innerHeight) || !Number.isFinite(visualHeight)) return 0;
  if (Math.abs(zoom - 1) > 0.01) return 0;

  // Er den synlige flade forskudt, beskriver de to hoejder ikke det samme.
  if (offsetTop === 0) {
    const skaev = visualHeight - innerHeight;
    if (skaev >= MINDSTE_PX) return Math.round(Math.min(skaev, MEST_PX));
  }

  if (skaermhoejde === undefined || synligErRigtig) return 0;
  const mangler = skaermhoejde - innerHeight;
  if (!(mangler >= MINDSTE_PX && mangler <= MEST_TIL_SKAERMEN_PX)) return 0;
  return Math.round(mangler);
}
