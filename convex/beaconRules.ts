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

/**
 * En beacon er tændt i en halv time.
 *
 * Den var to timer. Nu melder den sig hvert femte minut, og 24 beskeder på en
 * aften er en grund til at slå notifikationer fra.
 */
export const BEACON_LEVETID_MS = 30 * 60 * 1000;

/** Så langt er der mellem beskederne, mens den er tændt. */
export const BEACON_RUNDE_MS = 5 * 60 * 1000;

/**
 * Så tæt på er man "i" en beacon, der ikke har et område.
 *
 * Mindre end `BEACON_RADIUS_M`: det er forskellen på at være i nærheden og at
 * være der. Men ikke 50, for telefonen rammer tit ved siden af inde på en bar.
 */
export const BEACON_TILSTEDE_M = 200;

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
 * `expiresAt` respekteres hvis den er sat; ellers er grænsen en halv time efter
 * oprettelsen. PÅ grænsen er den slut: det job, der slukker den, kører præcis der.
 */
export function erBeaconUdloebet(
  beacon: { createdAt: number; expiresAt?: number },
  now: number,
): boolean {
  return now >= beaconSlutter(beacon);
}

/** Hvornår slukker den af sig selv? */
export function beaconSlutter(beacon: { createdAt: number; expiresAt?: number }): number {
  return beacon.expiresAt ?? beacon.createdAt + BEACON_LEVETID_MS;
}

/** Hvilken runde er den i? 0 er den første besked, den, der sendes med det samme. */
export function beaconRunde(createdAt: number, now: number): number {
  return Math.max(0, Math.floor((now - createdAt) / BEACON_RUNDE_MS));
}

/**
 * Er man inde i beaconen?
 *
 * Kræver en position fra det seneste kvarter. En time er nok til at afgøre, hvem
 * der skal have besked, men ikke til at sige, at nogen ER et sted.
 */
export function erIBeacon(
  beacon: {
    lat: number;
    lng: number;
    radius?: number;
    createdAt: number;
    expiresAt?: number;
  },
  position: Position | undefined,
  now: number,
): boolean {
  if (position === undefined || erBeaconUdloebet(beacon, now)) return false;
  if (now - position.opdateretAt > POSITION_FORAELDET_MS) return false;
  const afstand = afstandIMeter(beacon.lat, beacon.lng, position.lat, position.lng);
  return afstand <= (beacon.radius ?? BEACON_TILSTEDE_M);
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
 * Det er den FØRSTE besked. De næste står i `beaconRundetekst`.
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
 * Det, en beacon siger, mens man venter på folk.
 *
 * De skal kunne læses både af den, der er på vej, og af den, der allerede sidder
 * der. Ingen af dem beder nogen om at drikke: beaconen kalder folk HEN.
 */
export const BEACON_TEKSTER = [
  "Nogen har sat sig på din plads. Den er lun nu.",
  "Playlisten er faldet i de forkerte hænder.",
  "Der bliver fortalt en historie om dig. Den er ikke helt rigtig.",
  "Jakkebunken vokser. Der er stadig plads til én til.",
  "Bordet vakler. Vi mangler en, der kan folde en ølbrik.",
  "Nogen er begyndt at synge. Send hjælp.",
  "Stemningen er 7 ud af 10. Den kan reddes.",
  "Der er lige blevet en stol ledig. Det varer ikke ved.",
  "Nogen har sagt »bare lige én hurtig«. Det tror ingen på.",
  "Vi har lovet bartenderen, at I alle sammen kommer.",
  "Der diskuteres pizza. Det er ved at blive personligt.",
  "Nogen påstår, de er bedst til bordfodbold. Det skal afprøves.",
] as const;

/** Den sidste besked, før den slukker. */
export const BEACON_SIDSTE_TEKST = "Sidste udkald. Om lidt må vi klare os selv.";

/**
 * Beskeden i en senere runde.
 *
 * `froe` er beaconens id. Det afgør, hvor i listen den begynder, så to beacons
 * samme aften ikke siger det samme i samme rækkefølge. Inden for én beacon
 * gentages intet: der er flere tekster end runder.
 */
export function beaconRundetekst(
  runde: number,
  tilbageMs: number,
  froe: string,
  titel: string | undefined,
): { titel: string; tekst: string } {
  let start = 0;
  for (const tegn of froe) start = (start * 31 + tegn.charCodeAt(0)) % BEACON_TEKSTER.length;

  const tekst =
    tilbageMs <= BEACON_RUNDE_MS
      ? BEACON_SIDSTE_TEKST
      : BEACON_TEKSTER[(start + runde) % BEACON_TEKSTER.length];
  const sted = titel === BEACON_STANDARD_TITEL ? undefined : titel?.trim();
  const minutter = Math.max(1, Math.round(tilbageMs / 60_000));

  return {
    titel: `🚨 Stress Beacon · ${minutter} min. tilbage`,
    tekst: `${tekst}${sted ? ` 📍 ${sted}` : ""}`,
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
        | "ingen_position"
        | "position_foraeldet"
        | "uden_for_radius";
      afstand?: number;
    };

export function beslutVarsling(input: {
  erOpretter: boolean;
  /** Kun dem i nærheden. Ellers alle, der er ude. */
  kunNaer: boolean;
  position: Position | undefined;
  beaconLat: number;
  beaconLng: number;
  radius: number;
  now: number;
}): Varslingsbeslutning {
  if (input.erOpretter) return { varsl: false, aarsag: "er_opretter" };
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
