import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { BEACON_RADIUS_M } from "../../convex/beaconRules";
import { alder, gradientFor, klokken } from "../lib/visning";
import { useProfilbilleder } from "./profilbilleder";
import { gemPosition, kendtPosition } from "./positionsregler";
import { Ark } from "./Ark";
import { Beaconform, Beaconvisning } from "./Beacons";
import { kantpunkt, klemRadius, meter, type Omraade } from "./beaconomraade";
import { useMinut } from "./useMinut";

/**
 * Kortet.
 *
 * Viser hvem i Kanalen der er ude, og hvor de sidst var — plus aktive beacons.
 *
 * Telefonen sender kun positionen, når man logger eller har kortet åbent. Er
 * den over et kvarter gammel, bliver nålen dæmpet, og der står, hvor længe
 * siden det er. Kortet må ikke påstå, at nogen ER et sted, de måske er gået fra.
 *
 * ## Positionen deles kun, mens man er ude
 *
 * Reglen håndhæves på serveren, ikke her: `users.opdaterPosition` skriver
 * ingenting, når man ikke er ude, og `kort.getKanalPositioner` udleverer
 * ingenting. Denne skærm kan altså ikke omgå den — men den skal FORTÆLLE om
 * den, for en tom prik uden forklaring ligner en fejl.
 *
 * ## Der er ingen Check In-knap
 *
 * Her stod en formular: skriv hvor du er, tryk Check ind. Den er væk. Den
 * fandtes for dem, der ville markere "jeg er ude", FØR de havde logget
 * noget — men aftenens første genstand gør allerede præcis det samme, og
 * så var formularen et ekstra sted at gøre en ting, appen selv gør.
 *
 * `checkIn` i convex/checkIns.ts står stadig; den kaldes bare ikke herfra
 * længere. `logDrink` tæller nu `checkInCount` op, så tallet på Mig ikke
 * fryser, når den ene, der talte det, ikke længere kaldes.
 *
 * ## Om Leaflet
 *
 * Standardmarkøren henter billedfiler ad veje, der ikke overlever en bundler.
 * Derfor bruges `divIcon` med almindelig HTML hele vejen — det giver samtidig
 * den samme avatar som resten af appen frem for en generisk knappenål.
 *
 * Baggrundsfliserne er gråtone og følger appens tema. De er gratis og
 * kræver ingen nøgle, men de kræver kildeangivelse — se `FLISER` nedenfor.
 *
 * Filen har et DEFAULT-eksport, fordi skallen henter den dovent: Leaflet og
 * dets CSS fylder omkring 45 kB gzippet, og det skal ikke koste noget for de
 * fleste sessioner, hvor kortet aldrig bliver åbnet.
 */

/** Hvor ofte egen position sendes, mens kortet er åbent. */
const HJERTESLAG_MS = 30_000;

/**
 * Zoom når der kun er ÉT punkt at ramme ind — egen position, eller den ene
 * nål der er.
 *
 * Den var 16, altså få karréer. Det er for tæt på til det, kortet skal
 * bruges til: man åbner det for at se, om de andre er i nærheden, og ved 16
 * ligger de uden for kanten, uden at man kan se det. 14 rummer en bydel, og
 * så kan man zoome IND, hvis man vil se en gade — det er den vej rundt, der
 * er nem på en telefon.
 */
const ENKELT_ZOOM = 14;

/** Tættere på en beacon: man skal finde døren og ikke bydelen. */
const BEACON_ZOOM = 16;

/** Så stort er området, før man trækker i det. */
const START_RADIUS_M = 200;

/** Hvor længe svaret på en ny beacon står øverst på kortet. */
const KVITTERING_MS = 10_000;

/**
 * Kortnålens diameter i pixels.
 *
 * Den ENE kilde til tallet. Leaflet skal kende det i JavaScript for at
 * placere ikonet rigtigt (`iconSize`/`iconAnchor` nedenfor), og CSS'en
 * (`.kortnaal` i index.css) kan ikke levere det til Leaflet — så i stedet
 * for at have tallet stående to steder, sætter markørens egen inline style
 * målet, og CSS-klassen holder sig til udseendet.
 */
const KORTNAAL_STOERRELSE = 44;

/**
 * Beacon-farven i cirklen på kortet.
 *
 * Leaflet tegner cirklen selv og forstår ikke CSS-variabler — værdien skal
 * derfor stå som en literal streng. Skal MATCHE `--fare` i index.css.
 */
const BEACON_FARVE = "#ef4444";

/**
 * Kortfliserne — OpenStreetMaps egne, gjort grå i CSS.
 *
 * ## Hvorfor ikke CARTO længere
 *
 * Her stod CARTOs Positron og Dark Matter. De var gråtone fra fabrikken og
 * passede appens palet perfekt — men CARTO er begyndt at kræve en API-nøgle
 * på `basemaps.cartocdn.com`, og fliser uden nøgle kommer nu tilbage med
 * teksten "API KEY REQUIRED" BAGT IND I BILLEDET. Kortet var altså ikke i
 * stykker på en måde, nogen fejl kunne fortælle om: det hentede fliser, fik
 * 200 OK, og tegnede en reklame for en nøgle vi ikke har.
 *
 * `vercel.json` fangede det heller ikke: dens CSP tillader
 * `https://tile.openstreetmap.org` og har ALDRIG tilladt cartocdn. Politikken
 * kører som Report-Only og blokerer derfor ingenting — men den dag den
 * strammes (docs/produktion.md, afsnit 4), ville kortet være gået fra
 * "forkerte fliser" til "ingen fliser". Nu peger koden samme sted som
 * politikken.
 *
 * ## Gråtonen er flyttet til CSS
 *
 * OSM's egne fliser er FARVEDE: grønne parker, gule veje, blåt vand. På en
 * skærm hvor alt andet er creme og én accent, var det det eneste sted appen
 * tabte sin palet — og de farvede veje trak øjet væk fra det, kortet handler
 * om, nemlig prikkerne. Grunden til at vælge Positron var altså rigtig nok.
 *
 * `filter` på `.leaflet-tile-pane` gør det samme uden en nøgle: grå i lys,
 * grå og inverteret i mørk. Se `.kortflade` i index.css. Filteret ligger på
 * FLISE-panelet alene, så nåle, beacons og kildeangivelsen bliver ved med at
 * have deres egne farver.
 *
 * Bonus: temaskiftet kræver ikke længere JavaScript. Fliserne er de samme i
 * begge temaer, så CSS'en kan klare det selv, og lytteren på
 * `prefers-color-scheme` kunne ryge ud.
 *
 * KILDEANGIVELSEN er et vilkår og står nederst i kortet. Den skal blive der.
 */
const FLISER = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

const FLISEKILDE =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

export default function Kort({
  channelId,
  beaconId,
  erAdmin,
  onVaelgPerson,
  onOplaasninger,
}: {
  channelId: Id<"kanaler">;
  /** Den beacon, man kom for at se. Kortet lægger sig over den. */
  beaconId?: string;
  /** Må sætte og slukke beacons. Serveren tjekker det igen. */
  erAdmin: boolean;
  onVaelgPerson: (userId: Id<"users">) => void;
  /** Man stod i en Stress Beacon. Skal være stabil: GPS'en starter forfra ellers. */
  onOplaasninger: (nye: string[]) => void;
}) {
  const svar = useQuery(api.kort.getKanalPositioner, { channelId });
  const beacons = useQuery(api.beacons.getBeacons, { channelId });
  const opdaterPosition = useMutation(api.users.opdaterPosition);

  const billeder = useProfilbilleder();
  const nu = useMinut();

  const [gpsFejl, setGpsFejl] = useState<string | undefined>();

  /**
   * Telefonens EGEN position — uafhængig af, om serveren kender den.
   *
   * Her lå fejlen: kortet blev udelukkende rammet ind efter de punkter,
   * serveren svarede med, altså beacons og de personer der er ude. Og din
   * egen position når kun serveren, hvis du er ude — `users.opdaterPosition`
   * skriver ingenting og svarer `{ delt: false }`, når du ikke er.
   *
   * Konsekvensen var, at "tillad position" ikke flyttede kortet en meter.
   * Var der ingen beacons, blev det stående på standardvisningen (København);
   * var der en enkelt beacon oprettet fra en telefon i England, sad kortet i
   * Chester, uanset hvor i verden man selv stod.
   *
   * Browseren har hele tiden haft koordinaterne i `watchPosition` nedenfor —
   * de blev bare kastet væk, hvis hjerteslaget ikke lige skulle sende.
   *
   * Kun det FØRSTE fix gemmes (`forrige ?? …`). Det er alt, indramningen
   * skal bruge, og det holder antallet af gentegninger på præcis én: GPS'en
   * rapporterer flere gange i sekundet, og en `setState` per fix ville
   * gentegne kortet lige så ofte.
   */
  const [minPosition, setMinPosition] = useState<
    { lat: number; lng: number } | undefined
  >();
  const kortRef = useRef<HTMLDivElement>(null);
  const kortet = useRef<L.Map | undefined>(undefined);
  const lag = useRef<L.LayerGroup | undefined>(undefined);
  /** Er kortet rammet ind overhovedet? Sat af den foreløbige indramning. */
  const harZoomet = useRef(false);
  /** Er det rammet ind efter EGEN position? Så ligger det stille for altid. */
  const rammetEfterEgen = useRef(false);

  /** Den beacon, kortet sidst lagde sig over. */
  const vistBeacon = useRef<string | undefined>(undefined);

  /** Den beacon, der er trykket på. */
  const [valgtBeacon, setValgtBeacon] = useState<string | undefined>();
  /** En ny beacon: først trækkes den på plads, så skrives beskeden. */
  const [nyBeacon, setNyBeacon] = useState<
    undefined | "placeres" | Omraade
  >();
  /** Hvor den står lige nu. Ændres, mens fingeren trækker, og tegnes af Leaflet. */
  const omraade = useRef<Omraade | undefined>(undefined);
  const placerer = nyBeacon !== undefined;
  const [kvittering, setKvittering] = useState<string | undefined>();
  useEffect(() => {
    if (kvittering === undefined) return;
    const ur = setTimeout(() => setKvittering(undefined), KVITTERING_MS);
    return () => clearTimeout(ur);
  }, [kvittering]);

  // --- Egen position ------------------------------------------------------
  // Sendes med et fast mellemrum, mens kortet er åbent, frem for ved hver
  // eneste GPS-opdatering: telefonen rapporterer flere gange i sekundet, og
  // det ville blive til en skrivning per sekund per bruger.
  useEffect(() => {
    if (!("geolocation" in navigator)) {
      setGpsFejl("Din browser kan ikke dele position.");
      return;
    }

    let sidsteSendt = 0;

    const vagt = navigator.geolocation.watchPosition(
      (position) => {
        setGpsFejl(undefined);

        // Deles med resten af appen, saa en logning lige efter et besoeg
        // her ikke skal hente det samme fix forfra. Se position.ts.
        gemPosition({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });

        // Gemmes FØR hjerteslagets spærre nedenfor. Indramningen må ikke
        // vente på, at der er gået et helt interval, og den må slet ikke
        // afhænge af, om positionen bliver delt — det er to forskellige
        // ting, og det var netop sammenblandingen, der var fejlen.
        setMinPosition((forrige) =>
          forrige ?? {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
          },
        );

        const nu = Date.now();
        if (nu - sidsteSendt < HJERTESLAG_MS) return;
        sidsteSendt = nu;

        // Fejler det, prøver næste hjerteslag igen.
        void opdaterPosition({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        }).then(
          ({ nyeAchievements }) => onOplaasninger(nyeAchievements),
          () => {},
        );
      },
      (fejl) => {
        setGpsFejl(
          fejl.code === fejl.PERMISSION_DENIED
            ? "Du har ikke givet appen adgang til din position."
            : "Kunne ikke finde din position.",
        );
      },
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 },
    );

    return () => navigator.geolocation.clearWatch(vagt);
  }, [opdaterPosition, onOplaasninger]);

  // --- Kortet selv --------------------------------------------------------
  useEffect(() => {
    if (kortRef.current === null || kortet.current !== undefined) return;

    const kort = L.map(kortRef.current, {
      zoomControl: false,
      attributionControl: true,
    }).setView([55.6761, 12.5683], 12); // København, indtil vi ved bedre

    // `detectRetina` er BEVIDST ude. Den beder om @2x-fliser, og
    // tile.openstreetmap.org har dem ikke — Leaflet ville hente dobbelt op i
    // zoom og få en 404 for hver flise. CARTO havde dem, deraf `{r}` i den
    // gamle URL.
    L.tileLayer(FLISER, {
      maxZoom: 19,
      attribution: FLISEKILDE,
    }).addTo(kort);

    kortet.current = kort;
    lag.current = L.layerGroup().addTo(kort);

    // Ingen lytter på `prefers-color-scheme` længere: fliserne er de samme i
    // begge temaer, og gråtonen sættes af CSS på `.leaflet-tile-pane`. Et
    // temaskifte midt i en session følger derfor med af sig selv.

    return () => {
      kort.remove();
      kortet.current = undefined;
      lag.current = undefined;
    };
  }, []);

  // --- Markører -----------------------------------------------------------
  useEffect(() => {
    const kort = kortet.current;
    const gruppe = lag.current;
    if (kort === undefined || gruppe === undefined) return;

    gruppe.clearLayers();
    const punkter: L.LatLngExpression[] = [];

    for (const beacon of beacons ?? []) {
      punkter.push([beacon.lat, beacon.lng]);

      // Cirklen kun, når beaconen har et område. Ellers ville den ligne en
      // grænse, der ikke er der.
      if (beacon.kunNaer !== false || beacon.radius !== undefined) {
        L.circle([beacon.lat, beacon.lng], {
          radius: beacon.radius ?? BEACON_RADIUS_M,
          color: BEACON_FARVE,
          weight: 1,
          fillColor: BEACON_FARVE,
          fillOpacity: 0.12,
          interactive: false,
        }).addTo(gruppe);
      }

      const titel = beacon.title ?? "Beacon";
      L.marker([beacon.lat, beacon.lng], {
        icon: naal("🚨", "kortnaal beacon", titel),
        zIndexOffset: 1000,
      })
        .on("click", () => setValgtBeacon(beacon._id))
        .addTo(gruppe);
    }

    for (const person of svar?.personer ?? []) {
      punkter.push([person.lat, person.lng]);

      const gammel =
        svar !== undefined && nu - person.opdateretAt > svar.friskhedMs;
      const klasser = `kortnaal${person.erMig ? " mig" : ""}${gammel ? " gammel" : ""}`;
      const ikon = naal(
        person.emoji ?? person.navn.charAt(0).toLocaleUpperCase("da-DK"),
        klasser,
        gammel ? alder(person.opdateretAt, nu) : undefined,
        gradientFor(person.farve),
        billeder[person.userId],
      );

      // De friske øverst, når flere står samme sted.
      L.marker([person.lat, person.lng], {
        icon: ikon,
        zIndexOffset: gammel ? -1000 : 0,
      })
        .on("click", () => onVaelgPerson(person.userId))
        .bindTooltip(
          tekstelement(
            `${person.navn} · ${gammel ? "sidst her " : ""}kl. ${klokken(person.opdateretAt)}`,
          ),
        )
        .addTo(gruppe);
    }

    // Ram kortet ind ÉN gang. Gjorde vi det, hver gang nogen flytter sig,
    // ville kortet rykke sig under fingeren, mens man kigger.
    //
    // EGEN POSITION VINDER, når telefonen har givet os en. Den er det, man
    // åbner kortet for at få svar på, og den kan ikke trækkes skæv af data
    // et helt andet sted: en enkelt beacon oprettet fra en telefon i England
    // sendte tidligere hele visningen til Chester. De andres nåle og
    // beacons er der stadig — de skal bare ikke bestemme, hvor man lander.
    //
    // Uden et GPS-fix er det som før: ét punkt centreres, flere rammes ind.
    // Så er alternativet nemlig standardvisningen over København, og et
    // vilkårligt punkt i Kanalen er bedre end et vilkårligt punkt i Danmark.
    //
    // TO flag, ikke ét. Convex svarer typisk hurtigere, end GPS'en får fat,
    // så en beacon nåede at ramme kortet ind, før positionen fandtes — og
    // et enkelt `harZoomet` ville så spærre for den rigtige indramning et
    // sekund senere. Det er præcis den rækkefølge, der efterlod kortet i
    // Chester. Derfor må egen position ramme ind ÉN gang oven i en
    // foreløbig indramning; bagefter ligger kortet stille.
    // En beacon, man har trykket på, vinder over alt andet, også egen position.
    const soegt = beacons?.find((beacon) => beacon._id === beaconId);
    if (soegt !== undefined && vistBeacon.current !== soegt._id) {
      vistBeacon.current = soegt._id;
      rammetEfterEgen.current = true;
      if (soegt.radius === undefined) {
        kort.setView([soegt.lat, soegt.lng], BEACON_ZOOM);
      } else {
        visOmraade(kort, { ...soegt, radius: soegt.radius });
      }
      return;
    }

    if (rammetEfterEgen.current) return;

    if (minPosition !== undefined) {
      rammetEfterEgen.current = true;
      harZoomet.current = true;
      kort.setView([minPosition.lat, minPosition.lng], ENKELT_ZOOM);
      return;
    }

    if (!harZoomet.current && punkter.length > 0) {
      harZoomet.current = true;
      if (punkter.length === 1) kort.setView(punkter[0], ENKELT_ZOOM);
      else kort.fitBounds(L.latLngBounds(punkter), { padding: [50, 50] });
    }
  }, [svar, beacons, beaconId, minPosition, nu, onVaelgPerson, billeder]);

  // --- En ny beacon, der trækkes på plads ----------------------------------
  // Nålen flytter det hele, grebet på kanten ændrer størrelsen. Leaflet tegner,
  // mens fingeren trækker: gennem React ville hvert ryk tegne kortet om.
  useEffect(() => {
    const kort = kortet.current;
    if (!placerer || kort === undefined) return;

    const her = kendtPosition();
    const midt = kort.getCenter();
    const nu: Omraade = {
      lat: her?.lat ?? midt.lat,
      lng: her?.lng ?? midt.lng,
      radius: START_RADIUS_M,
    };
    omraade.current = nu;

    const cirkel = L.circle([nu.lat, nu.lng], {
      radius: nu.radius,
      color: BEACON_FARVE,
      weight: 2,
      dashArray: "6 6",
      fillColor: BEACON_FARVE,
      fillOpacity: 0.18,
      interactive: false,
    });
    const naalen = L.marker([nu.lat, nu.lng], {
      icon: naal("🚨", "kortnaal beacon", undefined),
      draggable: true,
      autoPan: true,
      zIndexOffset: 2000,
      title: "Træk for at flytte beaconen",
    });
    const greb = L.marker(kantpunkt(nu, nu), {
      icon: naal("↔", "kortnaal kortgreb", meter(nu.radius)),
      draggable: true,
      zIndexOffset: 2100,
      title: "Træk for at ændre området",
    });
    const lagene = L.layerGroup([cirkel, naalen, greb]).addTo(kort);

    const flytTil = ({ lat, lng }: L.LatLng) => {
      const kant = greb.getLatLng();
      greb.setLatLng([kant.lat + lat - nu.lat, kant.lng + lng - nu.lng]);
      nu.lat = lat;
      nu.lng = lng;
      naalen.setLatLng([lat, lng]);
      cirkel.setLatLng([lat, lng]);
    };
    naalen.on("drag", () => flytTil(naalen.getLatLng()));
    // Hurtigere end at trække langt.
    const tryk = (haendelse: L.LeafletMouseEvent) => flytTil(haendelse.latlng);
    kort.on("click", tryk);

    greb.on("drag", () => {
      nu.radius = klemRadius(kort.distance([nu.lat, nu.lng], greb.getLatLng()));
      cirkel.setRadius(nu.radius);
      const etiket = greb.getElement()?.querySelector(".kortalder");
      if (etiket) etiket.textContent = meter(nu.radius);
    });
    greb.on("dragend", () => {
      greb.setLatLng(kantpunkt(nu, greb.getLatLng()));
      visOmraade(kort, nu);
    });

    visOmraade(kort, nu);
    return () => {
      kort.off("click", tryk);
      lagene.remove();
    };
  }, [placerer]);

  /*
   * Kortet rammer sig selv ind én gang og ligger så stille. Har man først
   * trukket det væk, var der ingen vej tilbage — deraf de to knapper.
   */
  const findMig = () => {
    const her = kendtPosition() ?? minPosition;
    if (her !== undefined) {
      kortet.current?.setView([her.lat, her.lng], ENKELT_ZOOM);
    }
  };
  const personer = svar?.personer ?? [];
  const status =
    (nyBeacon !== undefined ? "Træk 🚨 på plads, og træk i ↔ for at ændre området" : kvittering) ??
    gpsFejl ??
    (forklaring(svar) ||
      (personer.length === 0 ? "Ingen deler deres position lige nu." : ""));
  /** Alt, der er på kortet: folk og beacons. */
  const punkter = [...personer, ...(beacons ?? [])];
  const visAlle = () => {
    kortet.current?.fitBounds(
      L.latLngBounds(punkter.map(({ lat, lng }) => [lat, lng])),
      { padding: [50, 50], maxZoom: ENKELT_ZOOM + 2 },
    );
  };

  const startBeacon = () => {
    // Nu bestemmer fingeren. Et GPS-svar må ikke flytte kortet bagefter.
    rammetEfterEgen.current = true;
    setNyBeacon("placeres");
  };
  const saetHer = () => {
    if (omraade.current !== undefined) setNyBeacon({ ...omraade.current });
  };
  const aabenBeacon = beacons?.find((beacon) => beacon._id === valgtBeacon);

  return (
    <div className={placerer ? "kortvisning skaerm-ind placerer" : "kortvisning skaerm-ind"}>
      <div className="kortflade" ref={kortRef} />

      {/* Tomt betyder INGEN linje, ikke en tom pille oven på kortet. */}
      {status !== "" && (
        <p className="kortstatus glas" role="status">
          {status}
        </p>
      )}

      {nyBeacon !== undefined ? (
        <div className="kortvaerktoej">
          <div className="glas">
            <button onClick={() => setNyBeacon(undefined)}>Annullér</button>
          </div>
          <div className="glas">
            <button onClick={saetHer}>Sæt den her</button>
          </div>
        </div>
      ) : (
        <div className="kortvaerktoej">
          {(minPosition !== undefined || punkter.length > 0) && (
            <div className="glas">
              {minPosition !== undefined && <button onClick={findMig}>Find mig</button>}
              {punkter.length > 0 && <button onClick={visAlle}>Vis alle</button>}
            </div>
          )}
          {erAdmin && (
            <div className="glas">
              <button aria-label="Sæt en beacon" onClick={startBeacon}>
                🚨 Beacon
              </button>
            </div>
          )}
        </div>
      )}

      {typeof nyBeacon === "object" && (
        <Ark titel="Ny beacon" onLuk={() => setNyBeacon("placeres")}>
          <div className="arkgruppe adminform">
            <Beaconform
              channelId={channelId}
              findSted={async () => nyBeacon}
              radius={nyBeacon.radius}
              onSat={(svar) => {
                setNyBeacon(undefined);
                setKvittering(svar);
              }}
            />
          </div>
        </Ark>
      )}

      {aabenBeacon !== undefined && (
        <Beaconvisning
          beacon={aabenBeacon}
          erAdmin={erAdmin}
          onLuk={() => setValgtBeacon(undefined)}
        />
      )}
    </div>
  );
}

/** Hele cirklen i billedet, med plads til grebet og knapperne. */
function visOmraade(kort: L.Map, { lat, lng, radius }: Omraade): void {
  kort.fitBounds(L.latLng(lat, lng).toBounds(radius * 2), {
    padding: [40, 40],
    maxZoom: BEACON_ZOOM + 1,
  });
}

/**
 * En nål med en valgfri etiket under.
 *
 * Elementer og ikke en streng. Leaflet sætter strenge ind som HTML, og navne og
 * titler er skrevet af brugerne: et navn med et `<img onerror>` i kørte som kode
 * hos alle, der åbnede kortet.
 */
function naal(
  tegn: string,
  klasse: string,
  etiket: string | undefined,
  baggrund?: string,
  billede?: string,
): L.DivIcon {
  const rod = document.createElement("div");
  const cirkel = document.createElement("div");
  cirkel.className = klasse;
  cirkel.style.width = `${KORTNAAL_STOERRELSE}px`;
  cirkel.style.height = `${KORTNAAL_STOERRELSE}px`;
  if (baggrund !== undefined) cirkel.style.background = baggrund;
  cirkel.textContent = tegn;
  if (billede !== undefined) {
    const foto = document.createElement("img");
    foto.alt = "";
    foto.src = billede;
    // Oven på emojien, som i Avatar.tsx.
    foto.onerror = () => foto.remove();
    cirkel.append(foto);
  }
  rod.append(cirkel);

  if (etiket !== undefined) {
    const under = document.createElement("span");
    under.className = "kortalder";
    under.textContent = etiket;
    rod.append(under);
  }

  return L.divIcon({
    className: "",
    html: rod,
    iconSize: [KORTNAAL_STOERRELSE, KORTNAAL_STOERRELSE],
    iconAnchor: [KORTNAAL_STOERRELSE / 2, KORTNAAL_STOERRELSE / 2],
  });
}

function tekstelement(tekst: string): HTMLElement {
  const element = document.createElement("span");
  element.textContent = tekst;
  return element;
}

/*
 * HER LÅ "CHECK UD".
 *
 * En knap der kaldte `checkIns.checkOut`, ryddede `currentLocation` og tog
 * dig af kortet med det samme. Den er fjernet efter ønske.
 *
 * Det efterlader ingen manuel vej AF kortet — men heller ikke en blivende
 * tilstand: `erUdeIDag` (convex/drinkRules.ts) kræver, at `lastCheckIn`
 * ligger inde i den aktuelle drikkedag, så man falder af helt af sig selv
 * ved næste dagsskifte kl. 10:00. Positionen deles altså aftenen ud og ikke
 * længere.
 *
 * `checkIns.checkOut` står stadig på serveren. Den er ikke fjernet med, for
 * det er en anden beslutning end at tage knappen ud af skærmen — og skulle
 * vejen ud vise sig at mangle, er den så et kald væk frem for en ny
 * mutation.
 */

/**
 * Hvorfor deler jeg (ikke) min position?
 *
 * En prik der bare mangler, ligner en fejl. Derfor står grunden skrevet ud —
 * og kun for én selv: at fortælle hvorfor en ANDEN ikke er på kortet, ville i
 * sig selv være en oplysning om vedkommende.
 */
function forklaring(svar: { mig: { deler: boolean; grund?: string } } | undefined): string {
  if (svar === undefined) return "Henter kortet …";
  if (svar.mig.deler) return "📍 Din position deles med Kanalen";

  switch (svar.mig.grund) {
    // TOM efter ønske. Her stod "Log en genstand, så kommer du på kortet" —
    // en opfordring til at drikke, hver gang man åbnede kortet uden at være
    // ude. De øvrige grene bliver: de melder om noget, der er GALT (adgang
    // nægtet), og som brugeren kan gøre noget ved. Den
    // her meldte kun om en tilstand, der er helt i orden.
    case "ikke_ude":
      return "";
    default:
      return "Din position deles ikke endnu. Giv appen adgang til din position.";
  }
}
