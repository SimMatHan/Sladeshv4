/**
 * Hvordan en besked skal vises. Rene funktioner, afprøvet i
 * scripts/logic-test.ts.
 */

/** Flere end tre er en sætning i emojis, og den hører til i en boble. */
const STORE_EMOJIER_MAKS = 3;

/**
 * Er beskeden kun én til tre emojis? Så vises de store og uden boble.
 *
 * `\p{Emoji}` kan ikke bruges: den tæller også tallene med, og "17" er en
 * bestilling, ikke en emoji.
 */
export function erKunEmoji(tekst: string): boolean {
  const uden = tekst.replace(/\s/g, "");
  // Uden de usynlige tegn, der binder en emoji sammen.
  const synlige = uden.replaceAll("\u200d", "").replaceAll("\ufe0f", "");
  if (
    !/^[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}]+$/u.test(
      synlige,
    )
  ) {
    return false;
  }
  // Tegn, som øjet tæller dem: en familie er ét, selv om den er syv i JS.
  const tegn = new Intl.Segmenter("da", { granularity: "grapheme" }).segment(uden);
  return [...tegn].length <= STORE_EMOJIER_MAKS;
}

export type Tekstdel = { tekst: string; link: boolean };

/**
 * Deler teksten, så adresser kan trykkes på.
 *
 * Kun http og https. Alt andet, der ligner en adresse, bliver stående som
 * tekst: `javascript:` må aldrig blive til et link, fordi nogen skrev det.
 */
export function delLinks(tekst: string): Tekstdel[] {
  const dele: Tekstdel[] = [];
  let fra = 0;
  for (const fund of tekst.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    // "Se https://sted.dk." Punktummet hører til sætningen.
    const link = fund[0].replace(/[.,!?;:)]+$/, "");
    if (fund.index > fra) {
      dele.push({ tekst: tekst.slice(fra, fund.index), link: false });
    }
    dele.push({ tekst: link, link: true });
    fra = fund.index + link.length;
  }
  if (fra < tekst.length) dele.push({ tekst: tekst.slice(fra), link: false });
  return dele;
}
