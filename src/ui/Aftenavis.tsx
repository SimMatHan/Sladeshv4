import { useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { kort } from "../../convex/avisRules";
import { forrigeDrikkedag, getDrinkDayStart } from "../../convex/constants";
import type { Avisbillede } from "../../convex/stories";
import { useCachetQuery } from "../lib/oejebliksbillede";
import { klokken } from "../lib/visning";
import { Ark } from "./Ark";
import { tegnAvis, type Hoved } from "./avisbillede";
import { lavAvis, type Avis } from "./avisregler";
import { LukIkon } from "./Ikoner";
import { useProfilbillede } from "./profilbilleder";
import { Storyviser } from "./Storyviser";
import { fototekst } from "./storyvisning";

/**
 * Aftenens avis: gårsdagens forside.
 *
 * Appen havde intet at byde på dagen efter, og det er dér, man sidder og
 * prøver at huske det. Avisen udkommer, når drikkedagen slutter kl. 10, og
 * ligger bagefter i Historik under hver aften.
 */

const NOEGLE = "sladesh:avis:";

/**
 * "Avisen er på gaden". Kun for aftenen før, og kun til man har set den.
 *
 * Eller til man er ude igen: så er den gammelt nyt, og pladsen skal bruges til
 * det, der sker nu. Den ligger stadig i Historik.
 */
export function Avisbjaelke({
  channelId,
  minUserId,
  visDag,
  onLukDag,
}: {
  channelId: Id<"kanaler">;
  minUserId: Id<"users">;
  /** Den aften, man har trykket på en notifikation om. Åbnes med det samme. */
  visDag: number | undefined;
  onLukDag: () => void;
}) {
  const idag = getDrinkDayStart(Date.now());
  const igaar = forrigeDrikkedag(idag);
  // Adressen kan være skrevet af hvem som helst. Kun aftener, der er slut.
  const bedtOm = visDag !== undefined && visDag > 0 && visDag < idag ? visDag : undefined;
  const dayStart = bedtOm ?? igaar;
  const [laest, setLaest] = useState(() => sidstLaest(channelId));
  const [aaben, setAaben] = useState(false);

  // Mens stillingen hentes, ved vi det ikke, og så står bjælken der ikke.
  const stilling = useQuery(api.scoreboard.getScoreboard, { channelId });
  const hjemme =
    stilling !== undefined &&
    !stilling.some(
      (raekke) => raekke.userId === minUserId && raekke.drinksToday > 0,
    );
  const viserBjaelke = hjemme && laest !== dayStart && bedtOm === undefined;

  // Hentes kun, når den skal bruges. Det er hele aftenens logninger.
  const skalHentes = aaben || viserBjaelke || bedtOm !== undefined;
  const logninger = useQuery(
    api.historik.getKanalDag,
    skalHentes ? { channelId, dayStart } : "skip",
  );
  const avis = useMemo(
    () => (logninger === undefined ? undefined : lavAvis(logninger, dayStart)),
    [logninger, dayStart],
  );
  if (avis === undefined) return null;

  const laes = () => {
    gemLaest(channelId, dayStart);
    setLaest(dayStart);
  };

  return (
    <>
      {viserBjaelke && (
        <div className="udfaldsbjaelke">
          <button
            className="udfaldstekst"
            onClick={() => {
              laes();
              setAaben(true);
            }}
          >
            <span className="udfaldsemoji" aria-hidden="true">
              📰
            </span>
            <span>
              <strong>{avis.overskrift}</strong>
              <span className="hjaelp">Læs avisen om i går</span>
            </span>
          </button>
          <button className="udfaldluk" aria-label="Luk" onClick={laes}>
            <LukIkon />
          </button>
        </div>
      )}
      {(aaben || bedtOm !== undefined) && (
        <Aftenavis
          avis={avis}
          channelId={channelId}
          dayStart={dayStart}
          onLuk={() => {
            if (dayStart === igaar) laes();
            setAaben(false);
            onLukDag();
          }}
        />
      )}
    </>
  );
}

export function Aftenavis({
  avis,
  channelId,
  dayStart,
  onLuk,
}: {
  avis: Avis;
  channelId: Id<"kanaler">;
  dayStart: number;
  onLuk: () => void;
}) {
  const kanal = useCachetQuery(`kanal:${channelId}`, api.kanaler.getKanal, {
    channelId,
  });
  const billeder = useQuery(api.stories.getAvisbilleder, { channelId, dayStart });
  const [vist, setVist] = useState<string | undefined>();
  const navn = kanal?.name;
  const hoved = useMemo<Hoved | undefined>(
    () =>
      navn === undefined
        ? undefined
        : {
            navn: `${navn} Tidende`,
            dato: stort(
              new Date(dayStart).toLocaleDateString("da-DK", {
                weekday: "long",
                day: "numeric",
                month: "long",
              }),
            ),
            tal: "Pris: en omgang",
          },
    [navn, dayStart],
  );

  return (
    <>
      <Ark titel="Aftenens avis" onLuk={onLuk}>
        {hoved === undefined || billeder === undefined ? (
          <p className="hjaelp">Henter …</p>
        ) : (
          <>
            <Forside avis={avis} hoved={hoved} billeder={billeder} onVis={setVist} />
            <Delknap
              avis={avis}
              hoved={hoved}
              pressefoto={billeder[0]}
              dayStart={dayStart}
            />
          </>
        )}
      </Ark>
      {/* Ved siden af arket og ikke i det. Glasset ville ellers være skærmen. */}
      {billeder !== undefined && vist !== undefined && (
        <Storyviser
          billeder={billeder}
          start={vist}
          iAvisen
          onLuk={() => setVist(undefined)}
        />
      )}
    </>
  );
}

function Forside({
  avis,
  hoved,
  billeder,
  onVis,
}: {
  avis: Avis;
  hoved: Hoved;
  /** Aftenens billeder. Det første er forsidens, i stedet for arkivfotoet. */
  billeder: readonly Avisbillede[];
  onVis: (storyId: string) => void;
}) {
  const arkivfoto = useProfilbillede(avis.billede.userId);
  const [fejlet, setFejlet] = useState<string | undefined>();
  const pressefoto = billeder[0]?.url === fejlet ? undefined : billeder[0];
  const foto = pressefoto?.url ?? arkivfoto;

  return (
    <div className="avisbord">
      <article className="avis">
        <p className="avishoved">{hoved.navn}</p>
        <p className="avislinje">
          <span>{hoved.dato}</span>
          <span>{hoved.tal}</span>
        </p>

        <h3 className="avisoverskrift">{avis.overskrift}</h3>
        <p className="avismanchet">{avis.manchet}</p>

        <figure className="avisfoto">
          <span aria-hidden="true">
            {foto !== undefined && foto !== fejlet ? (
              <img src={foto} alt="" onError={() => setFejlet(foto)} />
            ) : (
              (avis.billede.emoji ?? avis.billede.navn.charAt(0))
            )}
          </span>
          <figcaption>
            {pressefoto === undefined ? avis.billede.tekst : billedtekst(pressefoto)}
          </figcaption>
          {pressefoto !== undefined && <Seknap billede={pressefoto} onVis={onVis} />}
        </figure>

        <div className="avisspalter">
          {avis.artikler.map(({ titel, tekst }) => (
            <section key={titel}>
              <h4>{titel}</h4>
              <p>{tekst}</p>
            </section>
          ))}
        </div>

        {billeder.length > 1 && (
          <div className="avisspalter avisbund">
            {billeder.slice(1).map((billede) => (
              <figure key={billede.storyId} className="avisfoto lille">
                <span aria-hidden="true">
                  <img src={billede.url} alt="" />
                </span>
                <figcaption>{billedtekst(billede)}</figcaption>
                <Seknap billede={billede} onVis={onVis} />
              </figure>
            ))}
          </div>
        )}

        <div className="avisspalter avisbund">
          <section>
            <h4>Vejret</h4>
            <p>{avis.vejret}</p>
          </section>
          <section>
            <h4>Rubrikannonce</h4>
            <p>{avis.annonce}</p>
          </section>
        </div>
      </article>
    </div>
  );
}

/** Billedet i farver og fuld størrelse. Det er også dér, det kan fjernes. */
function Seknap({
  billede,
  onVis,
}: {
  billede: Avisbillede;
  onVis: (storyId: string) => void;
}) {
  return (
    <button
      className="avissebillede"
      aria-label={`Se billedet fra ${billede.navn}`}
      onClick={() => onVis(billede.storyId)}
    />
  );
}

const billedtekst = ({ navn, createdAt, tekst }: Avisbillede) =>
  fototekst(kort(navn), klokken(createdAt), tekst);

/**
 * Billedet tegnes, når avisen åbnes, og ikke på trykket. Safari kræver, at
 * delingen sker i samme øjeblik som trykket, og et billede tager tid.
 */
function Delknap({
  avis,
  hoved,
  pressefoto,
  dayStart,
}: {
  avis: Avis;
  hoved: Hoved;
  pressefoto: Avisbillede | undefined;
  dayStart: number;
}) {
  const arkivfoto = useProfilbillede(avis.billede.userId);
  const foto = pressefoto?.url ?? arkivfoto;
  const tekst = pressefoto === undefined ? undefined : billedtekst(pressefoto);
  const [fil, setFil] = useState<File | undefined>();
  const [fejl, setFejl] = useState(false);

  useEffect(() => {
    let aktuel = true;
    // Den gamle er måske med et billede, der lige er fjernet.
    setFil(undefined);
    tegnAvis(avis, hoved, foto, tekst).then(
      (billede) => {
        if (!aktuel) return;
        if (billede === null) return setFejl(true);
        const dato = new Date(dayStart).toLocaleDateString("sv-SE");
        setFil(new File([billede], `avisen-${dato}.png`, { type: "image/png" }));
      },
      () => aktuel && setFejl(true),
    );
    return () => {
      aktuel = false;
    };
  }, [avis, hoved, foto, tekst, dayStart]);

  const kanDele =
    fil !== undefined && navigator.canShare?.({ files: [fil] }) === true;

  const del = async () => {
    if (fil === undefined) return;
    if (!kanDele) return hent(fil);
    try {
      await navigator.share({ files: [fil] });
    } catch (error) {
      // At fortryde delingen er ikke en fejl.
      if ((error as Error).name !== "AbortError") hent(fil);
    }
  };

  if (fejl) return <p className="fejl">Billedet kunne ikke laves.</p>;
  return (
    <button
      className="knap primaer"
      disabled={fil === undefined}
      onClick={() => void del()}
    >
      {fil === undefined ? "Trykker …" : kanDele ? "Del forsiden" : "Gem som billede"}
    </button>
  );
}

const stort = (tekst: string) =>
  tekst.charAt(0).toLocaleUpperCase("da-DK") + tekst.slice(1);

function hent(fil: File): void {
  const adresse = URL.createObjectURL(fil);
  const link = document.createElement("a");
  link.href = adresse;
  link.download = fil.name;
  link.click();
  // Browseren skal nå at tage fat i den først.
  setTimeout(() => URL.revokeObjectURL(adresse), 10_000);
}

/* `localStorage` kaster i private vinduer. Så kommer bjælken igen næste gang. */
function sidstLaest(channelId: string): number | undefined {
  try {
    return Number(localStorage.getItem(NOEGLE + channelId)) || undefined;
  } catch {
    return undefined;
  }
}

function gemLaest(channelId: string, dayStart: number): void {
  try {
    localStorage.setItem(NOEGLE + channelId, String(dayStart));
  } catch {
    // Se ovenfor.
  }
}
