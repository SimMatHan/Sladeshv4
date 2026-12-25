import { useEffect, useRef, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { getDrinkDayStart } from "../../convex/constants";
import type { ScoreboardRow } from "../../convex/scoreboard";
import { Avatar } from "./Avatar";
import { dunk } from "./haptik";
import { LukIkon } from "./Ikoner";
import { foelgStilling, gaaetForbiMig, type Husket } from "./overhalingsregler";
import { kort } from "./placering";
import { Rulletal } from "./Rulletal";

/**
 * Overhalingen — begge veje.
 *
 * ## Man går selv forbi: et skilt
 *
 * Det er det ene øjeblik, man rækker telefonen over bordet for at vise. Man
 * logger tit fra Mig, og så skete det på en liste, man ikke så. Skiltet
 * kommer derfor, uanset hvor man står.
 *
 * Det kommer KUN ved en overhaling og ikke ved hver logning. Resten af appen
 * er almindelige knapper med vilje; bruges det store udråbstegn hele tiden,
 * betyder det ingenting.
 *
 * Det er ikke en dialog. Man kan trykke igennem det, det går væk af sig selv,
 * og Fortryd i kvitteringen er fri hele vejen.
 *
 * ## Man bliver overhalet: en stille bjælke
 *
 * Kun når man ikke selv kigger på stillingen, for dér ser man rækken glide.
 * Den huskes på telefonen, så den også står der, når man åbner appen igen.
 * Ingen opfordring til at logge videre: det er en besked, ikke et pres.
 */

const NOEGLE = "sladesh:overhaling:";

/** Skal passe med `skilt-ud` i index.css. */
const VIS_MS = 3800;

/** Når avatarerne passerer hinanden, ruller pladsen. */
const PASSAGE_MS = 850;

type Skiltet = {
  nummer: number;
  mig: ScoreboardRow;
  forbi: ScoreboardRow[];
  fra: number;
  til: number;
};

export function Overhaling({
  channelId,
  minUserId,
  serStilling,
  holdIgen,
  onVisStilling,
}: {
  channelId: Id<"kanaler">;
  minUserId: Id<"users">;
  serStilling: boolean;
  /** Et mærke er ved at blive fejret. To fejringer oven i hinanden er ingen. */
  holdIgen: boolean;
  onVisStilling: () => void;
}) {
  const raekker = useQuery(api.scoreboard.getScoreboard, { channelId });
  const noegle = `${NOEGLE}${channelId}:${minUserId}`;
  const [husket, setHusket] = useState(() => laes(noegle));
  const [skiltet, setSkiltet] = useState<Skiltet | undefined>();

  // Sat under tegningen: i en effekt ville der være ét billede, hvor den
  // nye stilling blev målt mod den gamle.
  if (raekker !== undefined) {
    const skridt = foelgStilling(
      husket,
      raekker,
      minUserId,
      getDrinkDayStart(Date.now()),
      serStilling,
    );
    if (skridt.husket !== husket) {
      setHusket(skridt.husket);

      const mig = raekker.find((raekke) => raekke.userId === minUserId);
      if (skridt.forbi.length > 0 && mig !== undefined) {
        setSkiltet({
          nummer: (skiltet?.nummer ?? 0) + 1,
          mig,
          forbi: skridt.forbi,
          fra: husket?.plads ?? 0,
          til: skridt.husket?.plads ?? 0,
        });
      } else if ((skridt.husket?.antal ?? 0) < (husket?.antal ?? 0)) {
        // Fortrudt. Så passer skiltet ikke længere.
        setSkiltet(undefined);
      }
    }
  }
  useEffect(() => gem(noegle, husket), [noegle, husket]);

  const foran =
    raekker === undefined || serStilling
      ? []
      : gaaetForbiMig(husket, raekker, minUserId);

  return (
    <>
      {foran.length > 0 && (
        <div className="udfaldsbjaelke" role="status">
          <button className="udfaldstekst" onClick={onVisStilling}>
            <Avatar
              userId={foran[0].userId}
              emoji={foran[0].avatar}
              navn={foran[0].name}
              farve={foran[0].color}
            />
            <span>
              <strong>{flere(foran)} overhalede dig</strong>
              <span className="hjaelp">Du er nr. {husket?.plads}. Se stillingen</span>
            </span>
          </button>
          <button
            className="udfaldluk"
            aria-label="Luk"
            onClick={() =>
              setHusket(
                (h) =>
                  h && {
                    ...h,
                    under: h.under.filter(
                      (id) => !foran.some((raekke) => raekke.userId === id),
                    ),
                  },
              )
            }
          >
            <LukIkon />
          </button>
        </div>
      )}

      {skiltet !== undefined && !holdIgen && (
        <Skilt
          key={skiltet.nummer}
          {...skiltet}
          onFaerdig={() => setSkiltet(undefined)}
        />
      )}
    </>
  );
}

function Skilt({
  mig,
  forbi,
  fra,
  til,
  onFaerdig,
}: Skiltet & { onFaerdig: () => void }) {
  const [plads, setPlads] = useState(fra);
  const faerdig = useRef(onFaerdig);
  faerdig.current = onFaerdig;

  useEffect(() => {
    const passage = setTimeout(() => {
      setPlads(til);
      dunk();
    }, PASSAGE_MS);
    const slut = setTimeout(() => faerdig.current(), VIS_MS);
    return () => {
      clearTimeout(passage);
      clearTimeout(slut);
    };
  }, [til]);

  return (
    <div className="overhaling" role="status">
      <span className="kun-oplaest">
        Du overhalede {flere(forbi)}. Du er nu nummer {til}.
      </span>
      <div className="skilt" aria-hidden="true">
        <div className="bane">
          <span className="overhalet">
            <Avatar
              stor
              userId={forbi[0].userId}
              emoji={forbi[0].avatar}
              navn={forbi[0].name}
              farve={forbi[0].color}
            />
          </span>
          <span className="overhaler">
            <Avatar
              stor
              userId={mig.userId}
              emoji={mig.avatar}
              navn={mig.name}
              farve={mig.color}
            />
          </span>
        </div>
        <span className="etiket">Du overhalede</span>
        <span className="skiltnavn">{kort(forbi[0].name)}</span>
        {forbi.length > 1 && (
          <span className="titel">og {forbi.length - 1} til</span>
        )}
        <span className="skiltplads">
          {til === 1 && "👑 "}Nr. <Rulletal tekst={String(plads)} />
        </span>
      </div>
    </div>
  );
}

/** "Maja", "Maja og 2 til". Samme form som i placeringen. */
function flere(raekker: readonly ScoreboardRow[]): string {
  const navn = kort(raekker[0].name);
  return raekker.length === 1 ? navn : `${navn} og ${raekker.length - 1} til`;
}

/* `localStorage` kaster i private vinduer. Så huskes det kun, mens appen er åben. */
function laes(noegle: string): Husket | undefined {
  try {
    const raa = localStorage.getItem(noegle);
    return raa === null ? undefined : (JSON.parse(raa) as Husket);
  } catch {
    return undefined;
  }
}

function gem(noegle: string, husket: Husket | undefined): void {
  if (husket === undefined) return;
  try {
    localStorage.setItem(noegle, JSON.stringify(husket));
  } catch {
    // Se ovenfor.
  }
}
