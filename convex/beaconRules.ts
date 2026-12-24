/**
 * Beacon-reglerne som rene funktioner.
 *
 * Rekonstrueret fra det gamle repos
 * functions/src/scheduled/beaconNotifications.ts (den planlagte Cloud
 * Function, som var den autoritative implementering) og
 * src/services/adminService.ts (createStressSignal).
 *
 * Ingen import fra `_generated`, så reglerne kan afprøves af
 * scripts/logic-test.ts uden et deployment.
 */

/**
 * "I nærheden", i meter. Kun for beacons, der ikke går til alle.
 *
 * Den var 50. En telefon inde på en bar rammer tit længere væk end det, så folk
 * ved samme bord blev sprunget over.
 */
export const BEACON_RADIUS_M = 500;

/** Et område på kortet kan ikke være mindre eller større end det her. */
export const BEACON_RADIUS_MIN_M = 50;
export const BEACON_RADIUS_MAKS_M = 5000;

/** En beacon deaktiveres 2 timer efter oprettelsen. BEACON_EXPIRY_MS. */
export const BEACON_LEVETID_MS = 2 * 60 * 60 * 1000;

/**
 * En position ældre end en time siger ikke, om man er i nærheden.
 *
 * Den var 15 minutter. Telefonen sender kun positionen, når man logger eller har
 * kortet åbent, og ingen logger hvert kvarter. Så næsten alle faldt fra.
 */
export const BEACON_POSITION_MS = 60 * 60 * 1000;

/** Efter 15 minutter skriver KORTET, hvor gammel en position er. */
export const POSITION_FORAELDET_MS = 15 * 60 * 1000;

/** Defaults fra adminService.createStressSignal. */
export const BEACON_TYPE = "stress";
export const BEACON_STANDARD_TITEL = "Stress Beacon";
export const BEACON_STANDARD_BESKED = "Stress signal aktiveret!";
export const BEACON_UKENDT_OPRETTER = "En admin";

/** Jordens radius i meter — til Haversine. */
const JORDRADIUS_M = 6371e3;

/**
 * Afstand mellem to koordinater i meter (Haversine).
 * Overtaget uændret fra calculateDistance i det gamle repo.
 */
export function afstandIMeter(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const fi1 = (lat1 * Math.PI) / 180;
  const fi2 = (lat2 * Math.PI) / 180;
  const dFi = ((lat2 - lat1) * Math.PI) / 180;
  const dLambda = ((lng2 - lng1) * Math.PI) / 180;

  const a =
    Math.sin(dFi / 2) * Math.sin(dFi / 2) +
    Math.cos(fi1) * Math.cos(fi2) * Math.sin(dLambda / 2) * Math.sin(dLambda / 2);

  return JORDRADIUS_M * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** En position med sit EGET tidsstempel. */
export type Position = { lat: number; lng: number; opdateretAt: number };

/** Delmængden af brugerdokumentet som positionsopslaget bruger. */
export type PositionsKilde = {
  location?: { lat: number; lng: number; lastUpdated: number };
  currentLocation?: {
    lat: number;
    lng: number;
    venue: string;
    timestamp: number;
  } | null;
};

/**
 * Brugerens seneste kendte position, eller `undefined`.
 *
 * `location` foretrækkes, fordi den skrives løbende af kortet;
 * `currentLocation` sættes kun ved Check In.
 *
 * BEVIDST AFVIGELSE fra det gamle repo: Cloud Functionen hentede
 * KOORDINATERNE fra `currentLocation` først, men ALDEREN fra
 * `location.lastUpdated` først. Havde en bruger checket ind i mandags og
 * siden bevæget sig med kortet åbent, parrede den altså mandagens
 * koordinater med et friskt tidsstempel — og brugeren talte som til stede et
 * sted, hun ikke var. Her følges hvert koordinatsæt af sit eget tidsstempel.
 *
 * Det gamle `lastLocation`-felt er udeladt: det er legacy og indgår ikke i
 * Convex-schemaet.
 */
export function laesPosition(bruger: PositionsKilde): Position | undefined {
  if (bruger.location !== undefined) {
    return {
      lat: bruger.location.lat,
      lng: bruger.location.lng,
      opdateretAt: bruger.location.lastUpdated,
    };
  }

  if (bruger.currentLocation !== undefined && bruger.currentLocation !== null) {
    return {
      lat: bruger.currentLocation.lat,
      lng: bruger.currentLocation.lng,
      opdateretAt: bruger.currentLocation.timestamp,
    };
  }

  return undefined;
}

/** Er positionen for gammel til at afgøre, om man er i nærheden? */
export function erPositionForaeldet(opdateretAt: number, now: number): boolean {
  return now - opdateretAt > BEACON_POSITION_MS;
}

/**
 * Er beaconen løbet ud?
 *
 * `expiresAt` respekteres hvis den er sat; ellers er grænsen 2 timer efter
 * oprettelsen, som i Cloud Functionen.
 */
export function erBeaconUdloebet(
  beacon: { createdAt: number; expiresAt?: number },
  now: number,
): boolean {
  const udloeb = beacon.expiresAt ?? beacon.createdAt + BEACON_LEVETID_MS;
  return now > udloeb;
}

/** Titlen falder tilbage til stedet og derefter til standardtitlen. */
export function beaconTitel(
  title: string | undefined,
  venue: string | undefined,
): string {
  return title?.trim() || venue?.trim() || BEACON_STANDARD_TITEL;
}

/**
 * Teksten i varslingen og i bjælken i appen.
 *
 * Skriver admin selv en besked, er det den, der står. Ellers er det en
 * indbydelse. Stedet er altid med, for uden det ved ingen, hvor de skal hen.
 *
 * Den gamle tekst sagde "Log en drink NU – næste tjek er om 5 minutter". Der er
 * ikke noget næste tjek: man får besked én gang per beacon.
 */
export function beaconVarsling(
  opretterNavn: string,
  besked: string | undefined,
  titel: string | undefined,
): { titel: string; tekst: string } {
  const egen = besked?.trim();
  const sted = titel === BEACON_STANDARD_TITEL ? undefined : titel?.trim();
  const harEgen = egen !== undefined && egen !== "" && egen !== BEACON_STANDARD_BESKED;

  return {
    titel: "🚨 STRESS BEACON AKTIVERET! 🚨",
    tekst: harEgen
      ? `${opretterNavn}: ${egen}${sted ? ` 📍 ${sted}` : ""}`
      : `${opretterNavn} har aktiveret en Stress Beacon${sted ? ` ved ${sted}` : ""}. Kom forbi! 🍻`,
  };
}

/**
 * Skal denne bruger varsles om denne beacon?
 *
 * Samlet i én funktion, så rækkefølgen af spærrer kan afprøves isoleret.
 * Returnerer en årsag frem for bare `false`, så evalueringen kan tælle hvorfor
 * brugere blev sprunget over — uden at logge hvem.
 */
export type Varslingsbeslutning =
  | { varsl: true; afstand?: number }
  | {
      varsl: false;
      aarsag:
        | "er_opretter"
        | "allerede_varslet"
        | "ingen_position"
        | "position_foraeldet"
        | "uden_for_radius";
      afstand?: number;
    };

export function beslutVarsling(input: {
  erOpretter: boolean;
  alleredeVarslet: boolean;
  /** Kun dem i nærheden. Ellers alle, der er ude. */
  kunNaer: boolean;
  position: Position | undefined;
  beaconLat: number;
  beaconLng: number;
  radius: number;
  now: number;
}): Varslingsbeslutning {
  if (input.erOpretter) return { varsl: false, aarsag: "er_opretter" };
  if (input.alleredeVarslet) return { varsl: false, aarsag: "allerede_varslet" };
  // Går den til alle, er positionen ligegyldig. Mange har ikke givet lov til den.
  if (!input.kunNaer) return { varsl: true };
  if (input.position === undefined) {
    return { varsl: false, aarsag: "ingen_position" };
  }
  if (erPositionForaeldet(input.position.opdateretAt, input.now)) {
    return { varsl: false, aarsag: "position_foraeldet" };
  }

  const afstand = afstandIMeter(
    input.beaconLat,
    input.beaconLng,
    input.position.lat,
    input.position.lng,
  );

  // Vendt om, så et ugyldigt punkt (NaN) falder ud og ikke igennem.
  if (!(afstand <= input.radius)) {
    return { varsl: false, aarsag: "uden_for_radius", afstand };
  }

  return { varsl: true, afstand };
}
