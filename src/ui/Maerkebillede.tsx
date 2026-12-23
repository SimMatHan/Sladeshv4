/**
 * Billedet på et mærke — eller emojien, indtil der findes et billede.
 *
 * Emojien tegnes i en SVG og ikke som tekst, så den vokser og krymper med
 * rammen som et rigtigt billede. Mærket står i fire størrelser, og en
 * skriftstørrelse til hver ville være fire steder at glemme den femte.
 */
export function Maerkebillede({
  image,
  emoji,
  doven = false,
}: {
  image?: string;
  emoji?: string;
  /** Hentes først, når det er ved at komme på skærmen. */
  doven?: boolean;
}) {
  if (image !== undefined) {
    return <img src={image} alt="" loading={doven ? "lazy" : undefined} />;
  }
  return (
    <svg className="maerkeemoji" viewBox="0 0 100 100" aria-hidden="true">
      <text x="50" y="53" fontSize="54">
        {emoji ?? "🏅"}
      </text>
    </svg>
  );
}
