import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { useCachetQuery } from "../lib/oejebliksbillede";
import { promilleNu } from "../../convex/promilleRules";
import { useMinut } from "./useMinut";
import { genstande, promille } from "../lib/visning";
import type { StillingSladesh } from "../../convex/sladeshRules";
import { Avatar } from "./Avatar";
import { useFlip } from "./flip";
import { Livesladesh } from "./Livesladesh";
import { Rulletal } from "./Rulletal";
import { listenavne, minPlacering, type Placering } from "./placering";
import { Stories } from "./Stories";
import { Ur } from "./Ur";

/**
 * Stillingen — appens forside.
 *
 * Det er det, folk åbner appen for at se, når de ikke lige skal logge noget,
 * så den er den første visning i Kanal-fanen og kræver ingen tryk at nå.
 *
 * Rækken er en knap: et tryk åbner personkortet. Samme mønster som overalt
 * ellers i appen — et navn er altid noget, man kan trykke på.
 *
 * Rækkerne GLIDER, når stillingen skifter — se `useFlip`. Overhalingen er
 * hele det øjeblik, appen findes for, og den var indtil nu usynlig: man så
 * listen før og listen efter, aldrig selve skiftet.
 *
 * ## Sladesh står PÅ rækken
 *
 * Indtil nu skete Sladesh usynligt for alle andre end de to indblandede: de
 * to bjælker i toppen af skallen viste kun en igangværende udfordring, og
 * kun hvis man selv var afsender eller modtager. Stod man udenfor, kunne man
 * hverken se, at der var en i gang, hvem der havde taget en, eller hvem der
 * havde brugt sin.
 *
 * Nu bærer rækken det, fordi stillingen er der, hvor man i forvejen kigger
 * efter, hvordan aftenen står. Se `Sladeshmaerke` nederst for hvorfor der er
 * netop fire tilstande og ikke flere.
 *
 * ## Én tavle, og ens egen plads først
 *
 * Rækkerne var tolv kort med hver sin ramme og hver sin etiket "genstande".
 * På en almindelig telefon kunne man se fire af dem, og lå man femte, lå
 * man bag navigationen. Nu er de én flade, enheden står én gang, og ens egen
 * placering er det første på skærmen. Er den rullet væk, og er rækken det
 * også, står den på glas over navigationen — se `Minplads`.
 *
 * Søjlen bag rækken er antallet, målt mod den, der fører. Afstanden mellem
 * nummer fire og fem kan ses, uden at man skal trække fra.
 */
export function Stilling({
  channelId,
  minUserId,
  onVaelgPerson,
  onLog,
  visStories,
  onStoriesVist,
}: {
  channelId: Id<"kanaler">;
  minUserId: Id<"users"> | undefined;
  onVaelgPerson: (userId: Id<"users">) => void;
  onLog: () => void;
  /** Åbn aftenens billeder: man har trykket på notifikationen om dem. */
  visStories: boolean;
  onStoriesVist: () => void;
}) {
  // Reaktiv af sig selv: logger en anden en genstand, flytter rækken sig her
  // uden at nogen skal hente noget igen.
  //
  // Nøglen bærer Kanalen, ellers ville et skift vise den forriges stilling i
  // et øjeblik. Det gemte er sidste kendte stilling — den maler skærmen med
  // det samme ved koldstart og bliver skrevet over, så snart serveren svarer.
  const raekker = useCachetQuery(`stilling:${channelId}`, api.scoreboard.getScoreboard, {
    channelId,
  });

  // Promillen falder, også når ingen logger noget.
  const nu = useMinut();

  // Nøglerne skal beregnes FØR de tidlige returneringer: en hook må ikke
  // stå efter en betinget exit. `useMemo` holder listen stabil, så FLIP'ens
  // effekt ikke kører på hver eneste tegning, kun når rækkefølgen ændrer sig.
  const noegler = useMemo(
    () => (raekker ?? []).map((raekke) => raekke.userId as string),
    [raekker],
  );
  const listen = useFlip(noegler);

  const placering = useMemo(
    () => minPlacering(raekker ?? [], minUserId),
    [raekker, minUserId],
  );
  const hovedet = useRef<HTMLDivElement>(null);
  const minRaekke = useRef<HTMLButtonElement>(null);
  const plads = useUdeAfSyne(hovedet, minRaekke, placering?.nummer);

  if (raekker === undefined) {
    return <p className="midtstillet">Henter stillingen …</p>;
  }

  const stories = (
    <Stories
      channelId={channelId}
      minUserId={minUserId}
      aabn={visStories}
      onAabnet={onStoriesVist}
    />
  );

  if (raekker.length === 0) {
    return (
      <>
        {stories}
        <Livesladesh channelId={channelId} />
        <div className="tom">
          <div className="stort">🍺</div>
          <p>Ingen er ude endnu.</p>
          <p className="hjaelp">
            Den første på listen fører, til der kommer en mere.
          </p>
          <button className="knap primaer" onClick={onLog}>
            Log en genstand
          </button>
        </div>
      </>
    );
  }

  const navne = listenavne(raekker.map((raekke) => raekke.name));

  // Søjlernes mål. Mindst 1: har alle nul, skal der ikke deles med nul.
  const flest = Math.max(1, ...raekker.map((raekke) => raekke.drinksToday));

  return (
    <>
      {stories}
      {placering !== undefined && (
        <div className="placering" ref={hovedet}>
          <span className="placeringstal">
            <span className="kun-oplaest">Du er nummer </span>
            <Rulletal tekst={String(placering.nummer)} />.
          </span>
          <span className="midt">
            <span className="titel">{placering.linje}</span>
            {placering.note !== undefined && (
              <span className="hjaelp">{placering.note}</span>
            )}
          </span>
          <span className="talblok">
            <span className="tal">
              <Rulletal tekst={genstande(placering.antal)} />
            </span>
            <span className="etiket">genstande</span>
          </span>
        </div>
      )}

      <Livesladesh channelId={channelId} />

      <div className="raekker skaerm-ind" ref={listen}>
        {raekker.map((raekke, plads) => {
          const erMig = raekke.userId === minUserId;
          return (
            <button
              key={raekke.userId}
              ref={erMig ? minRaekke : undefined}
              className={erMig ? "raekke mig" : "raekke"}
              style={{ "--andel": raekke.drinksToday / flest } as CSSProperties}
              onClick={() => onVaelgPerson(raekke.userId)}
            >
              <span className={`plads p${plads + 1}`}>{plads + 1}</span>

              <Avatar
                userId={raekke.userId}
                emoji={raekke.avatar}
                navn={raekke.name}
                farve={raekke.color}
              />

              <span className="midt">
                <span className="navn">{navne[plads]}</span>
                <span className="under hjaelp">
                  {raekke.streak > 0 && <span>🔥 {raekke.streak}</span>}
                  {/* Promillen er kun med for dem der selv har slået den til og
                      udfyldt vægt og køn. Resten får ingen kolonne — et opdigtet
                      tal ved siden af et rigtigt er værre end et tomt felt. */}
                  {raekke.promille !== undefined && (
                    <span>
                      {promille(promilleNu(raekke.promille, raekke.promilleAt, nu))}
                    </span>
                  )}
                  <Sladeshnote sladesh={raekke.sladesh} />
                </span>

                <Sladeshmaerke sladesh={raekke.sladesh} />
              </span>

              <span className="tal">
                <Rulletal tekst={genstande(raekke.drinksToday)} />
                <span className="kun-oplaest"> genstande</span>
              </span>
            </button>
          );
        })}
      </div>

      {placering !== undefined && plads && (
        <Minplads
          placering={placering}
          onVis={() =>
            minRaekke.current?.scrollIntoView({ block: "center", behavior: "smooth" })
          }
        />
      )}
    </>
  );
}

/**
 * Ens egen placering på glas, når den ellers ikke kan ses.
 *
 * En knap, fordi det næste, man vil, er at se, hvem man ligger imellem.
 */
function Minplads({
  placering,
  onVis,
}: {
  placering: Placering;
  onVis: () => void;
}) {
  return (
    <button className="minplads glas" onClick={onVis}>
      <span className="titel">
        Nr. <Rulletal tekst={String(placering.nummer)} />
      </span>
      <span className="midt">{placering.linje}</span>
      <span className="tal">
        <Rulletal tekst={genstande(placering.antal)} />
      </span>
      <span className="kun-oplaest"> genstande. Vis min række</span>
    </button>
  );
}

/**
 * Sandt, når hverken overskriften eller ens egen række kan ses.
 *
 * `rootMargin` trækker toppen og navigationen fra: en række bag glasset er
 * ikke synlig, selvom browseren mener, den er på skærmen. Tallene er
 * runde med vilje — det er en grænse for, hvornår man har mistet overblikket,
 * ikke en måling.
 *
 * `nummer` er med, fordi rækken flytter sig, når man bliver overhalet, og
 * observatøren kun melder, når noget krydser grænsen.
 */
function useUdeAfSyne(
  hovedet: RefObject<HTMLElement | null>,
  raekken: RefObject<HTMLElement | null>,
  nummer: number | undefined,
): boolean {
  const [ude, setUde] = useState(false);

  useEffect(() => {
    const elementer = [hovedet.current, raekken.current].filter(
      (element) => element !== null,
    );
    if (nummer === undefined || elementer.length === 0) return;

    const synlige = new Set<Element>();
    const observatoer = new IntersectionObserver(
      (aendringer) => {
        for (const { target, isIntersecting } of aendringer) {
          if (isIntersecting) synlige.add(target);
          else synlige.delete(target);
        }
        setUde(synlige.size === 0);
      },
      { rootMargin: "-120px 0px -90px 0px", threshold: 0.5 },
    );
    for (const element of elementer) observatoer.observe(element);
    return () => observatoer.disconnect();
  }, [hovedet, raekken, nummer]);

  return ude;
}

/**
 * Sladesh-mærket på en række.
 *
 * ## Fire tilstande, og hvorfor der ikke er flere
 *
 *   modtager   en udfordring er i gang, og DENNE person skal drikke
 *   afsender   personens egen udfordring er ude og venter på svar
 *   tog        personen gennemførte en i aften
 *   brugt      personen har brugt sin ene Sladesh i denne 12-timers blok
 *
 * `failed` og `expired` får ingen markering. Man kan argumentere for et
 * gravsten-mærke, men rækken har plads til én oplysning, og "nåede det
 * ikke" er en dårligere brug af den plads end "tog én" — desuden findes
 * achievementet "Tog den aldrig" allerede til netop dét.
 *
 * ## Rækkefølgen er ikke tilfældig
 *
 * En igangværende udfordring vinder over alt andet, fordi den er det eneste,
 * der ændrer sig, mens man kigger — og det eneste, nogen skal handle på.
 * Derefter "tog", som er en præstation, før "brugt", som blot er en tilstand.
 *
 * Vises der ingenting, er det enten fordi der ikke er noget at sige, eller
 * fordi rækken ikke VED det: en optimistisk række eller en malet fra cachen
 * har ingen `sladesh`. Se `ScoreboardRow` i convex/scoreboard.ts.
 */
function Sladeshmaerke({ sladesh }: { sladesh: StillingSladesh | undefined }) {
  if (sladesh === undefined) return null;

  if (sladesh.aktiv !== undefined) {
    const { rolle, deadlineAt, modpart } = sladesh.aktiv;
    return (
      <span className="sladeshmaerke igang">
        <span className="sladeshtekst">
          {rolle === "modtager" ? `🍺 Sladeshet af ${modpart}` : `⏳ Sendt til ${modpart}`}
        </span>
        {/* Egen komponent, så kun tallet gentegner hvert sekund — ikke hele
            listen. Se Ur.tsx. */}
        <span className="sladeshur">
          <Ur deadlineAt={deadlineAt} />
        </span>
      </span>
    );
  }

  return null;
}

/**
 * De to rolige tilstande, på linje med stimen og promillen.
 *
 * De havde hver sin linje, og "tog" oven i købet en pille. Det gjorde hver
 * anden række højere for at sige noget, der allerede er overstået. Kun den
 * udfordring, der er i GANG, får sin egen linje — se `Sladeshmaerke`.
 */
function Sladeshnote({ sladesh }: { sladesh: StillingSladesh | undefined }) {
  if (sladesh === undefined || sladesh.aktiv !== undefined) return null;

  if (sladesh.tog > 0) {
    return (
      <span>
        🍻 Tog {sladesh.tog === 1 ? "en" : sladesh.tog}
        <span className="kun-oplaest"> Sladesh</span>
      </span>
    );
  }
  if (sladesh.brugt) return <span>Sladesh brugt</span>;
  return null;
}
