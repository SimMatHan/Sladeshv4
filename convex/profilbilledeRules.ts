/**
 * Reglerne for et profilbillede. Delt af telefonen, der laver det, og serveren,
 * der tager imod.
 */

/** Billedets side i pixels. Nok til avisens forside, som er det største sted. */
export const PROFILBILLEDE_SIDE = 640;

/** Rigeligt til et billede på 640 x 640. Mere er ikke lavet af appen. */
export const PROFILBILLEDE_MAKS_BYTES = 600_000;

/**
 * Er det en JPEG i en størrelse, vi tager imod?
 *
 * De første tre bytes og ikke det, afsenderen siger, den er. Filen bliver vist
 * hos alle andre.
 */
export function erGyldigtBillede(
  billede: ArrayBuffer,
  maksBytes: number = PROFILBILLEDE_MAKS_BYTES,
): boolean {
  if (billede.byteLength > maksBytes) return false;
  const [a, b, c] = new Uint8Array(billede);
  return a === 0xff && b === 0xd8 && c === 0xff;
}
