/**
 * Haptik — telefonen, der kan mærkes.
 *
 * ## To telefoner, to veje
 *
 * ANDROID har `navigator.vibrate`. Den kan kaldes når som helst og kan lave
 * mønstre.
 *
 * IPHONE har den ikke og har aldrig haft den. Men Safaris egen kontakt,
 * `<input type="checkbox" switch>` (iOS 17.4), giver et lille stød, når den
 * slår om. Fra iOS 26.5 sker det kun, når en FINGER slår den om, ikke når koden
 * gør det. Derfor får hver knap med `data-tik` en usynlig flade, der fører
 * fingerens tryk videre til sådan en kontakt. Se `laegFlade`.
 *
 * Det giver én forskel, man skal kende: `tik` på en knap virker på begge.
 * `dunk` og `slag` kommer, når noget SKER, og ikke når nogen trykker. De virker
 * på Android og på iPhones før iOS 26.5. På nyere iPhones er de tavse.
 *
 * ## Sådan bruges det
 *
 *   <button data-tik onClick={…}>    et tryk, der tæller
 *   dunk() / slag()                  noget skete, uden at man trykkede
 *   tik()                            et valg uden knap, fx et swipe
 *
 * Kald ikke `tik()` fra en knap, der har `data-tik`. Så støder den to gange.
 *
 * Sæt den ikke på en knap, der åbner kameraet eller spørger om lov til noget.
 * På iPhone får knappen et klik fra koden og ikke fra fingeren, og den slags
 * kan browseren afvise. Sæt den heller ikke på en flade med andre knapper i.
 *
 * ## Hvorfor der kun er tre mønstre
 *
 * Et vibrationsmønster er et sprog med meget få ord. Kan man ikke kende dem
 * fra hinanden med telefonen i lommen, er de ikke tre signaler — de er
 * støj. Derfor:
 *
 *   tik    et enkelt kort stød    "registreret"
 *   dunk   to stød                "der skete noget, kig"
 *   slag   langt, kort, langt     "du skal handle NU"
 *
 * Tilføj ikke et fjerde uden at kunne sige, hvad det betyder, som de tre
 * andre ikke allerede siger. Af samme grund har kun de tryk, der vælger eller
 * sender noget, et `data-tik`. Luk og Annullér har ikke.
 */

/**
 * Respekterer `prefers-reduced-motion`.
 *
 * Indstillingen hedder BEVÆGELSE, og en vibration er bevægelse — den er
 * endda den mest fysiske af dem. Mange, der slår den til, gør det på grund
 * af svimmelhed eller migræne, og et stød i hånden hjælper ikke.
 *
 * Slås op ved hvert kald frem for én gang: indstillingen kan ændres, mens
 * appen er åben, og en app, der først opdager det ved næste genstart, har
 * ikke rigtig respekteret den. Fladerne på iPhone følger den i index.css.
 */
function vilHaveRo(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function kanVibrere(): boolean {
  return typeof navigator.vibrate === "function";
}

/** iPhone og iPad. En Mac har også kontakten, men ingen finger på skærmen. */
function harKontakt(): boolean {
  return (
    !kanVibrere() &&
    navigator.maxTouchPoints > 0 &&
    "switch" in HTMLInputElement.prototype
  );
}

/** Safaris kontakt. Usynlig, og hverken til at fokusere eller få læst op. */
function nyKontakt(): HTMLInputElement {
  const kontakt = document.createElement("input");
  kontakt.type = "checkbox";
  kontakt.setAttribute("switch", "");
  // Tomt `form`: så hører den ikke til den formular, knappen står i.
  kontakt.setAttribute("form", "");
  kontakt.className = "tikkontakt";
  // Appen skal ikke høre den slå om. Kun knappen er trykket.
  for (const slags of ["click", "input", "change"]) {
    kontakt.addEventListener(slags, (event) => event.stopPropagation());
  }
  return kontakt;
}

/**
 * Lægger fladen over én knap.
 *
 * Fingeren rammer en `<label>`, og browseren slår selv dens kontakt om. Det er
 * det eneste tryk, nye iPhones giver et stød for. Kontakten ligger ikke under
 * fingeren: så ville den sluge en rulning, der begynder på knappen.
 *
 * ## Knappen får sit klik EFTER kontakten
 *
 * Log-arket lukker på trykket. Fik knappen klikket først, var fladen væk, inden
 * kontakten nåede at slå, og netop den vigtigste knap ville være tavs.
 *
 * Et stød må aldrig koste et tryk. Slår kontakten ikke om, får knappen alligevel
 * sit klik lige bagefter.
 */
function laegFlade(knap: HTMLElement): void {
  const flade = document.createElement("label");
  flade.className = "tikflade";
  flade.setAttribute("aria-hidden", "true");
  const kontakt = nyKontakt();
  flade.append(kontakt);

  let venter = false;
  const giVidere = () => {
    if (!venter) return;
    venter = false;
    knap.click();
  };

  flade.addEventListener("click", (event) => {
    if (event.target !== flade) return;
    event.stopPropagation();
    venter = true;
    setTimeout(giVidere, 0);
  });
  // Safari sender også denne, og den ville trykke på knappen en gang til.
  flade.addEventListener("DOMActivate", (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  kontakt.addEventListener("change", giVidere);

  knap.append(flade);
}

/**
 * Tænder for `data-tik`. Kaldes én gang fra App.tsx og returnerer oprydningen.
 *
 * Ét sted for hele appen frem for en komponent om hver knap. Den holder øje med
 * siden, fordi knapper kommer og går, og fordi React fjerner fladen, når den
 * skifter teksten på en knap ("Gem" → "Gemt ✓").
 */
export function startHaptik(): () => void {
  if (kanVibrere()) {
    const paaKlik = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest("[data-tik]")) {
        tik();
      }
    };
    // Fangefasen: et tik skal også komme, når knappen standser klikket.
    document.addEventListener("click", paaKlik, true);
    return () => document.removeEventListener("click", paaKlik, true);
  }

  if (!harKontakt()) return () => {};

  const daek = () => {
    for (const knap of document.querySelectorAll<HTMLElement>("[data-tik]")) {
      if (knap.querySelector(":scope > .tikflade") === null) laegFlade(knap);
    }
  };
  daek();
  const vagt = new MutationObserver(daek);
  vagt.observe(document.body, { childList: true, subtree: true });

  return () => {
    vagt.disconnect();
    for (const flade of document.querySelectorAll(".tikflade")) flade.remove();
  };
}

/** Så lang tid mellem to stød på en iPhone. Tættere på bliver de til ét. */
const MELLEM_STOED_MS = 110;

let loes: HTMLLabelElement | undefined;

/**
 * Stød uden en finger, på iPhones før iOS 26.5.
 *
 * Kontakten kan kun ét slags stød, så mønstret er antallet. Nyere iPhones
 * ignorerer det, og der sker ikke noget ved at prøve.
 */
function slaaKontakt(antal: number): void {
  if (loes === undefined) {
    loes = document.createElement("label");
    loes.className = "tikkontakt";
    loes.setAttribute("aria-hidden", "true");
    loes.append(nyKontakt());
    document.body.append(loes);
  }
  for (let nr = 0; nr < antal; nr++) {
    setTimeout(() => loes?.click(), nr * MELLEM_STOED_MS);
  }
}

function stoed(moenster: number | number[], antal: number): void {
  if (vilHaveRo()) return;
  if (kanVibrere()) {
    // Browseren afviser kaldet, hvis siden ikke har været rørt endnu. Det er
    // ikke en fejl, vi kan gøre noget ved, og det må ikke vælte det, der
    // udløste den.
    try {
      navigator.vibrate(moenster);
    } catch {
      // Med vilje tom.
    }
  } else if (harKontakt()) {
    slaaKontakt(antal);
  }
}

/** Registreret. Et valg uden en knap. Er der en knap, så brug `data-tik`. */
export function tik(): void {
  stoed(12, 1);
}

/** Der skete noget. En duel afgjort, et mærke låst op. */
export function dunk(): void {
  stoed([18, 60, 18], 2);
}

/** Du skal handle NU. En Sladesh der lander, en beacon der går af. */
export function slag(): void {
  stoed([60, 50, 25, 50, 60], 3);
}
