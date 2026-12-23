/**
 * Hvor man er i sin aften, sagt med et glimt i øjet.
 *
 * Antal er genstande i aften, som i stillingen. Den sidste nævner vand med
 * vilje: det er den eneste af dem, der også er et godt råd.
 */
const TITLER: readonly { fra: number; titel: string }[] = [
  { fra: 12, titel: "🥙 Skal have vand og en kebab" },
  { fra: 9, titel: "🫶 Elsker jer alle sammen" },
  { fra: 7, titel: "📱 Ringer til eksen" },
  { fra: 5, titel: "🕺 Ejer dansegulvet" },
  { fra: 3, titel: "😎 I zonen" },
  { fra: 1, titel: "👟 Varmer op" },
];

/** `undefined`, når der ikke er drukket noget: så er der ikke noget at sige. */
export function aftentitel(antal: number | undefined): string | undefined {
  if (antal === undefined) return undefined;
  return TITLER.find(({ fra }) => antal >= fra)?.titel;
}
