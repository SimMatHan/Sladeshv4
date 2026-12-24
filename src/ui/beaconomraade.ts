import {
  BEACON_RADIUS_MAKS_M,
  BEACON_RADIUS_MIN_M,
  afstandIMeter,
} from "../../convex/beaconRules";

/** Regningen bag cirklen, man trækker i. Se Kort.tsx. */

export type Punkt = { lat: number; lng: number };
export type Omraade = Punkt & { radius: number };

/** Hele ti meter. Fingeren er ikke mere præcis end det. */
export function klemRadius(meter: number): number {
  const rundet = Math.round(meter / 10) * 10;
  return Math.min(Math.max(rundet, BEACON_RADIUS_MIN_M), BEACON_RADIUS_MAKS_M);
}

/**
 * Hvor på cirklens kant grebet sidder: i samme retning, som det bliver trukket.
 *
 * Et greb midt på nålen har ingen retning, og så peger den mod øst.
 */
export function kantpunkt({ lat, lng, radius }: Omraade, mod: Punkt): Punkt {
  const afstand = afstandIMeter(lat, lng, mod.lat, mod.lng);
  if (afstand < 1) {
    const grad = afstandIMeter(lat, lng, lat, lng + 0.001) / 0.001;
    return { lat, lng: lng + radius / grad };
  }
  const andel = radius / afstand;
  return { lat: lat + (mod.lat - lat) * andel, lng: lng + (mod.lng - lng) * andel };
}

/** "350 m" eller "1,5 km". */
export function meter(radius: number): string {
  return radius < 1000
    ? `${radius} m`
    : `${(radius / 1000).toLocaleString("da-DK", { maximumFractionDigits: 1 })} km`;
}
