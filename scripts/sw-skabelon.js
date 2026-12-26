/*
 * Service worker — appens skal, når nettet ikke er der.
 *
 * Skabelon. De to pladsholdere nedenfor — filliste og version — udfyldes ved
 * bygning af pluginet i vite.config.ts, som er det eneste sted, der kender de
 * indholdshashede filnavne. Filen her køres ALDRIG som den står; den findes
 * for at kunne læses, uden at man skal grave i en genereret dist/sw.js.
 *
 * Problemet den løser: uden en service worker er en genindlæsning uden
 * dækning en HVID SKÆRM. Ikke langsom — tom. Det er den enkeltting, der
 * tydeligst afslører, at det her ikke er en native app.
 *
 * Tre slags trafik, tre forskellige svar:
 *
 * - **Skallen** (index.html, JS, CSS, ikoner) — cache først. Alt under
 *   /assets/ er indholdshashet, så en cachet fil kan aldrig være forkert:
 *   ændrer indholdet sig, ændrer navnet sig.
 * - **Kortfliser** fra OpenStreetMap — cache først med et loft. De fylder,
 *   og uden et loft ville et par aftener med kortet åbent æde telefonens
 *   lager.
 * - **Alt andet fremmed** — Convex og Firebase — røres ikke. Data skal
 *   ALDRIG serveres fra en cache her; Convex har sin egen, som forstår
 *   hvad der er forældet. Se src/lib/oejebliksbillede.ts.
 *
 * En fjerde ting, der ikke er trafik: `push`. Worker'en er den eneste,
 * der kan modtage en push-besked, selv når ingen fane er åben — derfor
 * bor visningen af den her og ikke i UI-koden. Se convex/push.ts for
 * afsendelsen og src/lib/push.ts for abonnementet.
 */

/* global self, caches, fetch, Response */

const VERSION = "__VERSION__";

/** Skallen. Navnet indeholder versionen, så en ny bygning får en ny cache. */
const SKAL = `skal-${VERSION}`;

/**
 * Kortfliser. Versionsløs med vilje — fliserne er de samme fra bygning til
 * bygning, og at smide dem væk ved hver udrulning ville være spild.
 */
const FLISER = "fliser-v1";

/** Cirka to kortsessioner. Ældste ryger først. */
const FLISER_MAKS = 400;

const PRECACHE = __PRECACHE__;

self.addEventListener("install", (event) => {
  // INGEN skipWaiting. Den kørende side har allerede hentet index.html med
  // netop DE hashede filnavne, den kender; tog en ny worker over midt i det
  // hele, ville et dovent hentet Kort-<gammel hash>.js hverken være i cachen
  // eller på serveren mere. Den nye worker venter, til brugeren siger til —
  // se beskeden "opdater-nu" nedenfor.
  event.waitUntil(caches.open(SKAL).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const navne = await caches.keys();
      await Promise.all(
        navne
          .filter((navn) => navn !== SKAL && navn !== FLISER)
          .map((navn) => caches.delete(navn)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "opdater-nu") self.skipWaiting();

  // Det GAMLE sites besked, og grunden til at den står her.
  //
  // Ved cutoveren arver vi `sladeshapp.dk` fra Sladesh2.0, som kører
  // vite-plugin-pwa med `scope: "/"` og sin worker på netop `/sw.js`. Alle,
  // der har appen installeret, har derfor allerede en registrering på den
  // sti, og den serverer den gamle app fra sin egen cache — uanset hvor DNS
  // peger hen. Browseren opdager ved sit næste tjek, at scriptet er et
  // andet, og installerer vores. Men vores venter (ingen skipWaiting
  // ovenfor), og en installeret PWA lukkes sjældent helt. Der kan gå dage,
  // hvor nogen sidder med den gamle app uden at vide det.
  //
  // Det gamle site har imidlertid selv et opdateringsforløb: dets splash
  // spørger ved hver opstart, om en worker står og venter, og aktiverer den
  // så med `{ type: "SKIP_WAITING" }` — hvorefter siden genindlæses på
  // `controllerchange`. Se src/lib/pwaUpdate.ts i Sladesh2.0.
  //
  // Lytter vi også efter DEN besked, bliver den gamle apps eget forløb det,
  // der lukker os ind: brugeren åbner appen som altid, splashen finder os
  // ventende, aktiverer os og genindlæser — og er i den nye app. Uden
  // linjen skal de i stedet fortælles, at de skal lukke appen HELT.
  //
  // Advarslen ved `install` gælder ikke her: den handler om at rive
  // grundlaget væk under en KØRENDE v4-side, som har hentet index.html med
  // bestemte hashede filnavne. Her er den kørende side det gamle site, og
  // det genindlæser af sig selv i samme øjeblik vi tager over.
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // Kun GET. En mutation må aldrig røre en cache.
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Kortfliserne. Uden denne linje falder de igennem til "alt andet udefra"
  // nedenfor og bliver aldrig gemt — og et kort i en kælder ville være tomt.
  //
  // Værten er `tile.openstreetmap.org`. Den stod som `basemaps.cartocdn.com`,
  // fordi kortet engang brugte CARTOs Positron, og linjen blev IKKE rettet,
  // da CARTO begyndte at kræve en API-nøgle og kortet skiftede tilbage til
  // OSM. Fliserne har altså ikke været gemt siden — offline-kortet var dødt,
  // uden at noget fejlede. `FLISER` i src/ui/Kort.tsx er den ene kilde til
  // værten; står de to ikke ens, sker der ingenting, og det opdager man kun
  // ved at gå i kælderen.
  if (url.hostname === "tile.openstreetmap.org") {
    event.respondWith(fliseSvar(request));
    return;
  }

  // Convex, Firebase, alt andet udefra: lad det gå direkte.
  if (url.origin !== self.location.origin) return;

  // Navigation — altså at åbne appen. Skallen kommer fra cachen med det
  // samme; er den der ikke (allerførste besøg), hentes den.
  if (request.mode === "navigate") {
    event.respondWith(
      caches
        .match("/index.html", { cacheName: SKAL })
        .then((svar) => svar ?? fetch(request)),
    );
    return;
  }

  event.respondWith(skalSvar(request));
});

/*
 * Push. Nyttelasten er JSON sat af convex/push.ts: { title, body, tag, url, bipIgen }.
 * `tag` grupperer beskeder fra samme kilde (fx "chat-<kanalId>"), så en
 * telefon der har været væk længe ikke ender med ét pip per besked — en ny
 * notifikation med samme tag erstatter den forrige i stedet for at lægge sig
 * oveni.
 *
 * En afløser kommer i stilhed, medmindre den har `bipIgen`. `renotify` uden et
 * tag er en fejl i browseren, og så ville beskeden slet ikke blive vist.
 *
 * `url` er, hvor et tryk fører hen, fx "/?til=chat&kanal=…". Den gemmes på
 * notifikationen, fordi worker'en kan være lukket ned, før nogen trykker.
 */
self.addEventListener("push", (event) => {
  if (!event.data) return;

  let data;
  try {
    data = event.data.json();
  } catch {
    // Ikke JSON — vis rå tekst frem for at fejle stille.
    data = { title: "Sladesh", body: event.data.text() };
  }

  event.waitUntil(
    self.registration.showNotification(data.title || "Sladesh", {
      body: data.body,
      tag: data.tag,
      renotify: data.bipIgen === true && data.tag !== undefined,
      icon: "/ikon-192.png",
      badge: "/ikon-192.png",
      data: { url: data.url },
    }),
  );
});

/*
 * Tryk på notifikationen: hen til det, den handler om.
 *
 * Er appen åben, får den adressen som en besked og skifter selv skærm. En
 * navigation ville genindlæse den og koste opstarten og det, man var i gang med
 * at skrive. Er den lukket, åbnes den med adressen. Se src/lib/notifikationsmaal.ts.
 */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Notifikationer fra før `url` fandtes, har ingen.
  const url = event.notification.data?.url ?? "/";

  // Resten ryddes også. Man er i appen nu, og fire gamle notifikationer på
  // låseskærmen siger ikke noget, den ikke selv viser. For sig selv og ikke
  // først: telefonen lader kun appen åbne lige efter trykket.
  event.waitUntil(
    self.registration.getNotifications().then((resten) => {
      for (const notifikation of resten) notifikation.close();
    }),
  );

  event.waitUntil(
    (async () => {
      const [aaben] = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      if (aaben === undefined) {
        await self.clients.openWindow(url);
        return;
      }
      aaben.postMessage({ type: "gaa-til", url });
      await aaben.focus();
    })(),
  );
});

async function skalSvar(request) {
  const truffet = await caches.match(request, { cacheName: SKAL });
  if (truffet !== undefined) return truffet;
  return fetch(request);
}

async function fliseSvar(request) {
  const cache = await caches.open(FLISER);

  const truffet = await cache.match(request);
  if (truffet !== undefined) return truffet;

  try {
    const svar = await fetch(request);
    if (svar.ok) {
      await cache.put(request, svar.clone());
      void trimFliser(cache);
    }
    return svar;
  } catch {
    // Uden dækning har vi ikke flisen. Leaflet lader feltet stå tomt, og
    // det er ærligere end at give den en anden flise.
    return new Response("", { status: 504, statusText: "Ingen forbindelse" });
  }
}

/** Cache.keys() kommer i indsættelsesrækkefølge, så de ældste står forrest. */
async function trimFliser(cache) {
  const noegler = await cache.keys();
  if (noegler.length <= FLISER_MAKS) return;
  await Promise.all(
    noegler.slice(0, noegler.length - FLISER_MAKS).map((n) => cache.delete(n)),
  );
}
