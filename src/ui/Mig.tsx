import { useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { findAchievement, taerskelFor } from "../../convex/achievementRules";
import { getDrinkDayStart } from "../../convex/constants";
import { useAuth } from "../contexts/AuthContext";
import { promilleNu } from "../../convex/promilleRules";
import { useBundfarve } from "./useBundfarve";
import { useMinut } from "./useMinut";
import { fejltekst, genstande, promille } from "../lib/visning";
import { aftentitel } from "./aftentitel";
import { Achievements } from "./Achievements";
import { Admin } from "./Admin";
import { Ark } from "./Ark";
import { Avatar } from "./Avatar";
import { Donorer } from "./Donorer";
import { Faner, type Fanevalg } from "./Faner";
import { TandhjulIkon, VinkelIkon } from "./Ikoner";
import { Glasset } from "./Glasset";
import { Hjaelp } from "./Hjaelp";
import { Indstillinger } from "./Indstillinger";
import { tik } from "./haptik";
import { levendeStime } from "../../convex/streaks";
import { Stimestribe } from "./Stimestribe";

/**
 * Mig — den anden af de to faner.
 *
 * Egne tal, egne achievements, og de handlinger der kun angår én selv.
 * Nulstil run ligger HER og ikke på forsiden: den fjerner ens plads på listen
 * for resten af dagen, og det er ikke til at fortryde. Det er den ene
 * handling i appen, der spørger.
 *
 * Skærmens hero er et glas med ét stort tal, der flyder på væsken, og tre tal at vælge
 * det iblandt: I AFTEN, PROMILLE og STIME. Man skifter ved at swipe eller
 * ved at trykke på tallet under. Se `Hero` nedenfor og `Glasset.tsx`.
 *
 * Under heroet står stimen som en stribe over ugen (Stimestribe.tsx).
 * Heroet er I AFTEN; striben er de syv dage, der førte hertil. Livstidstallene
 * og længste stræk er ægte information, men ikke skærmens hovedsag, og står
 * bart forneden.
 *
 * Trofæhylden og admin åbner som ark herfra — det er dét, `/achievements` og
 * `/admin` blev til, jf. rutekortet i docs/skaermkortlaegning.md. Admin-
 * knappen vises kun til admins, men det er `requireAdmin` på serveren, der
 * beskytter handlingerne; her skjules den blot.
 *
 * SENERE: støt-appen. Den hører også til her, jf. docs/brugerrejser.md.
 */
export function Mig({
  channelId,
  onOplaasninger,
  onHylde,
}: {
  channelId: Id<"kanaler"> | undefined;
  /**
   * Melder achievements op til skallen, som ejer fejringskøen.
   *
   * `resetRun` kan låse op — "Are you sure about that?" tæller netop
   * nulstillinger — så en nulstilling herfra skal fejres som en logning.
   */
  onOplaasninger: (ider: string[]) => void;
  /** Hylden åbnes. Skallen henter de mærker, der er nået, men ikke givet. */
  onHylde: () => void;
}) {
  useBundfarve();
  const mig = useQuery(api.users.getMe, {});
  const minPromille = useQuery(api.promille.getMinPromille, {});
  const achievements = useQuery(api.achievements.getAchievementsForUser, {});
  const stilling = useQuery(
    api.scoreboard.getScoreboard,
    channelId === undefined ? "skip" : { channelId },
  );
  const bedsteAften = useQuery(api.drinkLogs.getBedsteAften, {});
  const resetRun = useMutation(api.drinkLogs.resetRun);
  const { signOut } = useAuth();

  const [spoerger, setSpoerger] = useState(false);
  const [indstillingerAabne, setIndstillingerAabne] = useState(false);
  const [hyldeAaben, setHyldeAaben] = useState(false);
  const [stoetAaben, setStoetAaben] = useState(false);
  const [adminAabent, setAdminAabent] = useState(false);
  const [hjaelpAaben, setHjaelpAaben] = useState(false);
  const [arbejder, setArbejder] = useState(false);
  const [fejl, setFejl] = useState<string | undefined>();

  if (mig === undefined) return <p className="midtstillet">Henter …</p>;
  if (mig === null) return <p className="tom">Ingen profil.</p>;

  const titel = aftentitel(
    stilling?.find((raekke) => raekke.userId === mig._id)?.drinksToday,
  );

  const nulstil = async () => {
    setArbejder(true);
    setFejl(undefined);
    try {
      const resultat = await resetRun({ channelId });
      setSpoerger(false);
      if (resultat.nyeAchievements.length > 0) {
        onOplaasninger(resultat.nyeAchievements);
      }
    } catch (error) {
      setFejl(fejltekst(error));
    } finally {
      setArbejder(false);
    }
  };

  return (
    <>
      {/* Emailen er væk. Den bekræftede, hvem man er logget ind som — det
          hører hjemme i Indstillinger, ikke på den skærm man åbner hver
          aften. Tandhjulet står i stedet dér, hvor man kigger efter sig
          selv, og tager en knap ud af bunken forneden. */}
      <div className="profiltop">
        <Avatar
          userId={mig._id}
          emoji={mig.emoji}
          navn={mig.displayName}
          farve={mig.avatarColor}
          stor
        />
        <div className="navnblok">
          <div className="navn">{mig.displayName}</div>
          <Profilundertekst
            channelId={channelId}
            plads={stilling?.findIndex((raekke) => raekke.userId === mig._id)}
          />
          {titel !== undefined && <span className="aftentitel">{titel}</span>}
        </div>
        <button
          className="profilhandling"
          aria-label="Indstillinger"
          onClick={() => setIndstillingerAabne(true)}
        >
          <TandhjulIkon />
        </button>
      </div>

      <Hero
        channelId={channelId}
        stilling={stilling}
        minUserId={mig._id}
        minPromille={minPromille}
        sidsteGenstandAt={mig.lastDrinkAt}
        stime={levendeStime({
          now: Date.now(),
          currentDayStreak: mig.currentDayStreak,
          lastDrinkDayStart: mig.lastDrinkDayStart,
        })}
        laengsteStime={mig.longestStreak ?? 0}
        onIndstil={() => setIndstillingerAabne(true)}
      />

      {/*
        UGEN OG LIVSTIDEN I ÉT KORT.

        Livstidstallene stod bart på baggrunden under mærkekortet — tre tal
        uden ramme, uden overskrift, klemt mellem et kort og en knaprække.
        De så ud som noget, der var blevet til overs.

        De hører sammen med striben: begge svarer på "hvordan går det så",
        bare over hver sin længde. Striben er de seneste syv dage, tallene er
        hele tiden. Sat i ét kort med en streg imellem kan man læse dem som
        ét spørgsmål med to tidshorisonter frem for to løsrevne ting.

        Rækkefølgen på siden er stadig tidsmæssig: glasset er I AFTEN, kortet
        her er UGEN OG HELE TIDEN, mærket er DET NÆSTE.
      */}
      <div className="kort ugekort">
        <Stimestribe />

        <div className="livstid">
          <div>
            {/*
              "Point" hed den, og det var et lån fra et pointsystem, der
              aldrig har eksisteret. `pointsForDrink` giver 1 per genstand
              og 0 for ikke-drikkevarer — tallet ER genstande, og det blev
              endda allerede formateret med `genstande()`. Et navn, der
              lover en mekanik, appen ikke har, får folk til at lede efter
              den.
            */}
            <span className="etiket">Genstande</span>
            <div className="vaerdi">{genstande(mig.totalPoints ?? 0)}</div>
          </div>
          <div>
            <span className="etiket">Længste</span>
            <div className="vaerdi">{mig.longestStreak ?? 0}</div>
          </div>
          <div>
            <span className="etiket">Check ins</span>
            <div className="vaerdi">{mig.checkInCount ?? 0}</div>
          </div>

          {/*
            REKORDEN — den vådeste aften, og hvornår den var.

            Den manglede. Appen kunne fortælle, hvor mange genstande man
            havde logget i alt og hvor mange dage i træk, men ikke det ene
            tal, folk faktisk husker hinanden på: hvor meget blev det den
            aften.

            Datoen står med, fordi den er halvdelen af pointen. "17" er et
            tal; "17 — lørdag den 8. august" er en aften, man kan komme i
            tanke om.

            Den regnes af historikken frem for at ligge som et felt på
            brugeren — se `bedsteDrikkedag` i convex/drinkRules.ts. Kort
            fortalt: fortryder man en logning, skal rekorden kunne gå ned
            igen, og det kan et maksimum-felt ikke.
          */}
          <div>
            <span className="etiket">Rekord</span>
            {/*
              TRE tilstande, ikke to. `undefined` er "henter stadig",
              `null` er "ingen rekord endnu" — se `getBedsteAften`. Begge
              viser en streg, men af hver sin grund, og at slaa dem sammen
              ville betyde, at cellen sagde "ingen" et halvt sekund, hver
              gang siden aabnede.

              En streg frem for et nul: nul er et resultat, og det her er
              fravaeret af et.
            */}
            <div className="vaerdi">
              {bedsteAften === undefined || bedsteAften === null
                ? "–"
                : genstande(bedsteAften.genstande)}
            </div>
            {bedsteAften !== undefined && bedsteAften !== null && (
              <span className="rekorddato">{rekorddato(bedsteAften.dayStart)}</span>
            )}
          </div>
        </div>
      </div>

      <AchievementRaekke
        achievements={achievements}
        onAaben={() => {
          setHyldeAaben(true);
          onHylde();
        }}
      />

      {/* Et kort som mærkernes og ikke endnu en knap i rækken nedenfor: det er
          noget, man åbner for at se på. */}
      <button className="kort taettest" onClick={() => setStoetAaben(true)}>
        <span className="badgebillede lille alt-oplaast" aria-hidden="true">
          🫶
        </span>
        <div className="taettestmidt">
          <span className="etiket">Støt appen</span>
          <div className="titel">Se, hvem der har støttet</div>
        </div>
        <span className="taettestvinkel" aria-hidden="true">
          <VinkelIkon />
        </span>
      </button>

      <div className="knapraekke">
        {/* FØRST i rækken, og før Admin.
            
            Den er den eneste knap her, ALLE har brug for mindst én gang —
            en ny bruger, der vil vide hvad Sladesh er, og enhver der vil
            vide hvad appen gemmer. De øvrige er handlinger, man tager
            sjældent eller aldrig. */}
        <button className="knap" onClick={() => setHjaelpAaben(true)}>
          Hjælp
        </button>

        {mig.isAdmin === true && (
          <button className="knap" onClick={() => setAdminAabent(true)}>
            Admin
          </button>
        )}

        <button className="knap fare" onClick={() => setSpoerger(true)}>
          Nulstil run
        </button>

        <button className="knap" onClick={() => void signOut()}>
          Log ud
        </button>
      </div>

      {fejl !== undefined && <p className="fejl">{fejl}</p>}

      {hjaelpAaben && <Hjaelp onLuk={() => setHjaelpAaben(false)} />}

      {indstillingerAabne && (
        <Indstillinger mig={mig} onLuk={() => setIndstillingerAabne(false)} />
      )}

      {hyldeAaben && <Achievements onLuk={() => setHyldeAaben(false)} />}

      {stoetAaben && (
        <Ark titel="Støt appen" onLuk={() => setStoetAaben(false)}>
          <Donorer />
        </Ark>
      )}

      {/*
        NULSTIL SPØRGER I ET ARK, ikke i et kort på siden.

        Bekræftelsen stod før som et kort, der foldede sig ud NEDE i
        knaprækken — under folden på en telefon, uden noget der dæmpede
        resten af siden. Den ene handling på Mig, man ikke kan fortryde,
        blev altså bekræftet mere diskret end alt andet.

        `Ark` frem for en ny modal, jf. regel 4. Den giver dug, træk-for-at-
        lukke og `aria-modal` gratis, og at trække den væk betyder ANNULLÉR
        — den sikre udgang er den nemmeste bevægelse.
      */}
      {spoerger && (
        <Ark titel="Nulstil run?" onLuk={() => setSpoerger(false)}>
          <div className="nulstil">
            {/*
              Samme gif som mærket `reset_confirmed` ("Are you sure about
              that?"), man får for netop denne handling. Den er allerede i
              repoet, og vitsen lander kun, hvis det er den samme.

              `alt=""`: den er en joke, ikke information. En skærmlæser skal
              have teksten under, ikke en beskrivelse af en gif.
            */}
            <img
              className="nulstilgif"
              src="/assets/achievements/areyousureaboutthat.gif"
              alt=""
            />

            <p className="nulstiltekst">
              Din stilling starter forfra. Historikken bliver stående.
            </p>

            <button
              className="knap fare"
              data-tik
              disabled={arbejder}
              onClick={() => void nulstil()}
            >
              {arbejder ? "Nulstiller …" : "Ja, nulstil mit run"}
            </button>
            <button className="knap" onClick={() => setSpoerger(false)}>
              Annullér
            </button>
          </div>
        </Ark>
      )}

      {adminAabent && (
        <Admin channelId={channelId} onLuk={() => setAdminAabent(false)} />
      )}
    </>
  );
}

/**
 * "Ballade · tirsdag" under navnet.
 *
 * Den stod i skallens header sammen med kanalnavnet. Headeren er skjult på
 * denne fane nu (se App.tsx), fordi mockuppen har ÉN titel på Mig og ikke
 * to, og linjen er flyttet herned, hvor design/Main.dc.html har den.
 *
 * Egen komponent, så kun den henter kanalopslaget — samme mønster som
 * `KanalNavn` i App.tsx og underteksterne i Sideundertekst.tsx. Convex
 * deler ét abonnement mellem identiske kald, så opslaget er gratis: skallen
 * henter allerede den samme kanal med de samme argumenter.
 */
function Profilundertekst({
  channelId,
  plads,
}: {
  channelId: Id<"kanaler"> | undefined;
  /** Plads i stillingen fra 0. -1, når man ikke er med i aften. */
  plads: number | undefined;
}) {
  const kanal = useQuery(
    api.kanaler.getKanal,
    channelId === undefined ? "skip" : { channelId },
  );

  // DRIKKEDAGEN, ikke kalenderdagen. Kl. 03 om lørdagen står man stadig i
  // fredagens aften, og det er den, resten af appen tæller efter.
  const ugedag = new Intl.DateTimeFormat("da-DK", { weekday: "long" }).format(
    new Date(getDrinkDayStart(Date.now())),
  );

  // Uden Kanal, eller mens den hentes, står ugedagen alene. Et gæt på
  // kanalnavnet ville stå forkert i det halve sekund, opslaget tager.
  const navn = kanal === undefined || kanal === null ? undefined : kanal.name;

  return (
    <span className="undernavn">
      {navn === undefined
        ? ugedag
        : plads === undefined || plads === -1
          ? `${navn} · ${ugedag}`
          : `Nr. ${plads + 1} i ${navn} · ${ugedag}`}
    </span>
  );
}

/* -------------------------------------------------------------------- heroet */

type PromilleSvar = NonNullable<
  ReturnType<typeof useQuery<typeof api.promille.getMinPromille>>
>;

type ScoreboardRaekker = NonNullable<
  ReturnType<typeof useQuery<typeof api.scoreboard.getScoreboard>>
>;

/**
 * Aftenens loft for fremdriftsbjælken.
 *
 * Genbruger Full Benders tærskel (20 genstande i ét run) fra
 * achievementRules.ts i stedet for at opfinde et nyt tal — 20 på én dag er
 * allerede appens etablerede "det er en stor aften"-reference, og det er
 * dét, hjælpelinjen til højre tæller ned mod.
 *
 * Bemærk at vinduet ikke er identisk: Full Bender måler RUNNET, bjælken
 * her DRIKKEDAGEN (`scoreboard.drinksToday`). Tallet er lånt, ikke
 * definitionen.
 */
const AFTENLOFT = (() => {
  const def = findAchievement("full_bender");
  return def === undefined ? 20 : taerskelFor(def);
})();

/**
 * KURVEN BLIVER ALDRIG FÆRDIG, men ved Full Bender løber glasset fuldt.
 *
 * Det sidste er et særskilt spring (`fuld` i Glasset.tsx) og ikke en del af
 * kurven: op til 19 rykker den som beskrevet her, og fra 20 står alt i øl.
 *
 * Den målte før mod et loft: 20 genstande gav et fyldt glas, og
 * genstand 21 og 35 så ud præcis som genstand 20. Det var forkert på to
 * måder. Det gjorde 20 til et MÅL — noget man går efter, og så er aftenen
 * ligesom overstået — og det gjorde glasset blind for alt derover, netop
 * på de aftener hvor der var mest at vise.
 *
 * Man logger, hvad man har lyst til. Glasset skal følge med hele vejen.
 *
 * Derfor HALVERING frem for loft: hvert skridt lukker halvdelen af det, der
 * er tilbage op til fuld mætning. Kurven nærmer sig 1 uden nogensinde at nå
 * den, så der er altid et stykke igen, og enhver logning rykker noget.
 *
 *   1 - 0.5^(værdi / halvering)
 *
 * Til gengæld rykker den MEST i starten, hvor man kan se forskel, og mindre
 * og mindre derefter. Det er den ærlige form: forskellen på 2 og 3 genstande
 * betyder mere end forskellen på 32 og 33, og en skala der behandlede dem
 * ens, ville enten sprænge i toppen eller stå stille i bunden.
 *
 * Tallene nedenfor er altså IKKE mål. De er kun, hvor glasset er halvvejs.
 */
function intensitetAf(vaerdi: number, halvering: number): number {
  // `!(x > 0)` frem for `x <= 0`, fordi den også fanger NaN. Et manglende
  // tal skal give et roligt glas, ikke en ugyldig CSS-værdi.
  if (!(vaerdi > 0)) return 0;
  return 1 - Math.pow(0.5, vaerdi / halvering);
}

/**
 * Halvvejs ved TRE genstande.
 *
 * Den ene af de tre, der IKKE er lånt, og det er med vilje. Appens etablerede
 * genstandstal — 20 for Full Bender, 10 for Obeerma — er alle sammen
 * achievement-mål, og at bruge et mål som glassets halvvejspunkt ville hente
 * præcis dén "gå efter tallet"-følelse ind igen ad bagvejen.
 *
 * NED FRA OTTE. Otte lød rigtigt på papiret og var forkert på skærmen: den
 * første genstand flyttede glasset 8%, den anden til 16%. Det kan man ikke
 * se. Glasset stod reelt stille hele den første halvdel af en aften — altså
 * præcis dér, hvor man åbner appen oftest.
 *
 * Med tre:
 *
 *   1 genstand    21%
 *   2 genstande   37%
 *   4 genstande   60%
 *   8 genstande   84%
 *
 * De første to rykker nu tydeligt, hvilket er hele pointen. Prisen er, at
 * toppen mættes hurtigere — forskellen på 12 og 20 er lille. Det er den
 * rigtige vej at miste opløsning: et glas, der allerede er urolig, skal
 * ikke kunne blive meget mere urolig, og forskellen på 2 og 3 betyder mere
 * end forskellen på 12 og 20.
 */
const GENSTANDE_HALVERING = 3;

/**
 * Halvvejs ved 0,8 ‰ — hvor `beruselsesniveau()` i convex/promilleRules.ts
 * skifter fra "Let påvirket" til "Beruset".
 *
 * Lånt, fordi grænsen her betyder det samme som glasset siger: det er
 * appens eget skel mellem "har fået noget" og "er påvirket".
 */
const PROMILLE_HALVERING = 0.8;

/**
 * Halvvejs ved "Ingen hviledag"s syv dage, som ugestriben lige under glasset
 * allerede viser.
 *
 * En uge er værd at kunne se på glasset — men den er nu MIDTEN, ikke enden.
 * Dag 8 og 20 bliver ved med at gøre den varmere.
 */
const STIME_HALVERING = (() => {
  const def = findAchievement("ingen_hviledag");
  return def === undefined ? 7 : taerskelFor(def);
})();

/**
 * Mig-fanens hero — ét glas med ét tal, og tre tal at vælge det
 * iblandt.
 *
 * Glasset selv bor i Glasset.tsx; her ligger
 * VALGET af, hvad den viser.
 *
 * ## Tre tal, ikke ét kort med det hele
 *
 * Her stod ét kort med genstande, promille, en bjælke og to hjælpelinjer —
 * fem oplysninger på én flade, alle lige store. Nu er der ét stort tal ad
 * gangen, og de to andre står som små tal under, klar til at blive valgt.
 * Det er den samme information; forskellen er, at skærmen nu siger, hvad
 * der er vigtigst, i stedet for at overlade det til øjet.
 *
 * Rækkefølgen er aftenens: hvor meget har jeg fået (I AFTEN), hvad gør det
 * ved mig (PROMILLE), og hvor længe har jeg holdt det gående (STIME).
 *
 * ## Man skifter ved at swipe ELLER ved at trykke
 *
 * Swipet er det, forlægget gør, og det er rart. Men det er også usynligt,
 * og en handling, man ikke kan se, findes ikke for den, der ikke prøver.
 * Tallene under glasset er derfor rigtige knapper med `role="tab"` — samme
 * mønster som `Faner`, så tastatur og skærmlæser kommer med.
 *
 * ## Vis intet, du ikke ved
 *
 * Hvert tal kan mangle for sig. Promillen kræver vægt og køn; er de ikke
 * udfyldt, står feltet som en vej til Indstillinger frem for som et gæt
 * eller et nul. Uden aktiv Kanal er der ingen genstande at tælle. Se
 * docs/redesign-kontrakt.md afsnit 7.
 */
type Talvalg = "aften" | "promille" | "stime";

/** Hvor langt fingeren skal føres, før det tæller som et swipe. */
const SWIPELAENGDE = 44;

const TALRAEKKEFOELGE: readonly Talvalg[] = ["aften", "promille", "stime"];

/**
 * Navnene i fanestriben.
 *
 * KORTE og FASTE. Glassets egen etiket bøjer sig efter tallet ("Dag i træk"
 * mod "Dage i træk"), men en fane, der skifter bredde, når stimen går fra 1
 * til 2, får de to andre til at rykke sig. Striben er en kontrol; den skal
 * stå stille.
 */
const FANER: readonly Fanevalg<Talvalg>[] = [
  { id: "aften", etiket: "I aften" },
  { id: "promille", etiket: "Promille" },
  { id: "stime", etiket: "Stime" },
];

function Hero({
  channelId,
  stilling,
  minUserId,
  minPromille,
  sidsteGenstandAt,
  stime,
  laengsteStime,
  onIndstil,
}: {
  channelId: Id<"kanaler"> | undefined;
  stilling: ScoreboardRaekker | undefined;
  minUserId: Id<"users">;
  minPromille: PromilleSvar | undefined;
  sidsteGenstandAt: number | undefined;
  stime: number;
  laengsteStime: number;
  onIndstil: () => void;
}) {
  const [valg, setValg] = useState<Talvalg>("aften");
  const traek = useRef<{ x: number; y: number } | undefined>(undefined);

  // Man kan mangle på listen uden at det er en fejl — scoreboardet viser kun
  // dem der er MED i dag. Har man hverken logget eller checket ind, er
  // svaret ægte 0, ikke et opslag der fejlede.
  const egenRaekke = stilling?.find((raekke) => raekke.userId === minUserId);
  const drukketIDag = egenRaekke?.drinksToday ?? 0;
  const henter = stilling === undefined && channelId !== undefined;
  const mangler = Math.max(AFTENLOFT - drukketIDag, 0);

  /*
   * Der skænkes, når tallet STIGER, mens man ser på det. Ikke når det hentes
   * første gang, og ikke når man skifter Kanal: så er det ikke en ny genstand,
   * men et tal, vi ikke kendte. Fortryd skænker heller ikke.
   *
   * Sat under tegningen og ikke i en effekt, så strålen og det nye tal
   * kommer i samme billede.
   */
  const kendt = stilling === undefined ? undefined : drukketIDag;
  const [sidst, setSidst] = useState({ channelId, kendt });
  const [skaenk, setSkaenk] = useState(0);
  if (sidst.channelId !== channelId || sidst.kendt !== kendt) {
    setSidst({ channelId, kendt });
    if (
      sidst.channelId === channelId &&
      sidst.kendt !== undefined &&
      kendt !== undefined &&
      kendt > sidst.kendt
    ) {
      setSkaenk((nr) => nr + 1);
    }
  }

  // Falder af sig selv mellem genstandene. Aldrig regnet med et ældre
  // klokkeslæt end svarets eget.
  const nu = useMinut();
  const promilleLigeNu =
    minPromille?.konfigureret === true && minPromille.promille !== null
      ? promilleNu(minPromille.promille, minPromille.beregnetAt, nu)
      : undefined;

  const skift = (ny: Talvalg) => {
    if (ny === valg) return;
    setValg(ny);
  };

  /** Et skridt til siden. Standser i enderne frem for at rulle rundt: en
      liste på tre, der er cirkulær, føles som om man har mistet overblikket. */
  const skridt = (retning: 1 | -1) => {
    const i = TALRAEKKEFOELGE.indexOf(valg) + retning;
    if (i < 0 || i >= TALRAEKKEFOELGE.length) return;
    skift(TALRAEKKEFOELGE[i]);
    // Et swipe har ingen knap at sætte `data-tik` på. Det har fanerne.
    tik();
  };

  const felter: Record<
    Talvalg,
    { etiket: string; tal: string; under?: string; niveau: number; fuld?: boolean }
  > = {
    aften: {
      etiket: "I aften",
      tal: henter ? "–" : genstande(drukketIDag),
      under: henter
        ? "Henter …"
        : mangler === 0
          ? "Full Bender \u{1F37B}"
          : `${genstande(mangler)} til Full Bender`,
      // Mens stillingen hentes, står tallet som "–", og et fyldt glas
      // bag en tankestreg ville love noget, vi endnu ikke ved.
      niveau: henter ? 0 : intensitetAf(drukketIDag, GENSTANDE_HALVERING),
      fuld: !henter && mangler === 0,
    },
    promille: {
      etiket: "Promille",
      tal:
        promilleLigeNu !== undefined
          ? promille(promilleLigeNu).replace(" \u2030", "")
          : "–",
      // Tre forskellige grunde til en tankestreg, og hver sin vej ud af den.
      under:
        promilleLigeNu !== undefined
          ? sidsteGenstand(sidsteGenstandAt)
          : minPromille === undefined
            ? "Henter …"
            : minPromille.enabled
              ? "Udfyld vægt og køn"
              : "Slå promille til",
      // Uden vægt og køn er der intet at afspejle — feltet er en vej til
      // Indstillinger, ikke et tal. Se "Vis intet, du ikke ved" ovenfor.
      niveau:
        promilleLigeNu !== undefined
          ? intensitetAf(promilleLigeNu, PROMILLE_HALVERING)
          : 0,
    },
    stime: {
      etiket: stime === 1 ? "Dag i træk" : "Dage i træk",
      tal: String(stime),
      under: laengsteStime > 0 ? `Længste ${laengsteStime}` : "Ingen stime endnu",
      niveau: intensitetAf(stime, STIME_HALVERING),
    },
  };

  const aktiv = felter[valg];

  return (
    <div
      className="hero"
      onPointerDown={(event) => {
        traek.current = { x: event.clientX, y: event.clientY };
      }}
      onPointerUp={(event) => {
        const t = traek.current;
        traek.current = undefined;
        if (t === undefined) return;

        const dx = event.clientX - t.x;
        // VANDRET skal vinde over lodret. Uden det ville en rulning ned ad
        // siden, der starter oven på glasset, skifte tal undervejs.
        if (Math.abs(dx) < SWIPELAENGDE || Math.abs(dx) < Math.abs(event.clientY - t.y)) {
          return;
        }
        skridt(dx < 0 ? 1 : -1);
      }}
      onPointerCancel={() => {
        traek.current = undefined;
      }}
    >
      {/* Intet `key`: skifter man tal, skal væsken stige eller falde til det nye
          niveau, og det kan den kun, hvis den er den samme. */}
      <Glasset
        tal={aktiv.tal}
        etiket={aktiv.etiket}
        undertekst={aktiv.under}
        niveau={aktiv.niveau}
        fuld={aktiv.fuld}
        skaenk={skaenk}
        // Promillen uden vægt og køn er den ene undertekst, der fører et
        // sted hen. Den stod før som en fjerde knap i vælgeren; nu er
        // linjen selv vejen, så genvejen overlever uden et ekstra element.
        onUndertekst={
          valg === "promille" &&
          promilleLigeNu === undefined &&
          minPromille !== undefined
            ? onIndstil
            : undefined
        }
      />

      {/*
        APPENS EGEN FANESTRIBE frem for glassets egen vælger.

        Her stod tre knapper med ETIKET OG TAL. Det betød, at det valgte tal
        stod to gange på skærmen med 40 px imellem — én gang stort i glasset,
        én gang lille lige under — og at "dage i træk" stod en tredje gang
        nede i stimekortet. Tre visninger af to tal.

        Nu bærer striben kun navnene. Tallet står ét sted: i glasset, hvor det
        er stort nok til at læse på en armslængde.

        `Faner` frem for en ny kontrol, jf. regel 4 i designsystemet: findes
        den, så genbrug den. Den giver samtidig tastatur og skærmlæser med,
        og den siger tydeligere end tre løse knapper, at der ER tre visninger
        — det var dét, de nu fjernede pile forsøgte at sige.
      */}
      <Faner valg={FANER} aktiv={valg} onVaelg={skift} navn="Tallets visninger" />
    </div>
  );
}

/**
 * "lørdag den 8. august" — rekordens dato, kort.
 *
 * Uden år: en rekord fra i forfjor står stadig som en ugedag og en dato,
 * og årstallet ville fylde en fjerdedel af cellen for at sige noget, der
 * sjældent betyder noget. Historik-siden gør det samme (`datoLang`), bare
 * med "I dag" og "I går" ovenpå — de to har ingen plads her, og en
 * rekord, der er sat i dag, er alligevel allerede stillingens øverste
 * linje.
 */
function rekorddato(dayStart: number): string {
  return new Date(dayStart).toLocaleDateString("da-DK", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

/** "Sidste for 24 min siden" — eller intet at måle fra endnu. */
function sidsteGenstand(sidsteAt: number | undefined): string {
  if (sidsteAt === undefined) return "Ingen genstande endnu";

  const minutter = Math.max(0, Math.round((Date.now() - sidsteAt) / 60000));
  if (minutter < 1) return "Sidste lige nu";
  if (minutter < 60) return `Sidste for ${minutter} min siden`;

  const timer = Math.round(minutter / 60);
  return `Sidste for ${timer} t siden`;
}

type AchievementListe = NonNullable<
  ReturnType<typeof useQuery<typeof api.achievements.getAchievementsForUser>>
>;
/**
 * Døren ind til trofæhylden.
 *
 * ## Den siger, hvor den fører hen — ikke hvad der er tættest på
 *
 * Kortet viste "Tættest på: Feinschmecker" med billedet af netop det mærke.
 * Det er en oplysning, men det er den forkerte: man skal først vide, at
 * mærkerne FINDES og at der er en hylde at åbne. Ét mærkes navn siger
 * ingen af delene — og for den, der ikke kender Feinschmecker, sagde kortet
 * bogstavelig talt intet om, hvad der lå bag.
 *
 * Nu står der "Mærker" og "7 af 12 låst op". Det er hele overblikket i én
 * linje: hvor mange man har, hvor mange der findes, og dermed hvor mange
 * der mangler.
 *
 * ## Tælleren står i titlen, ikke ude til højre
 *
 * Den lå før som "0/1" i højre kant, adskilt fra den tekst, den hørte til.
 * Nu ER tallet titlen, og så er der ingen grund til at have det to steder
 * eller at bevare søjlen, det stod i.
 *
 * ## Trofæet frem for et mærkebillede
 *
 * Billedslottet viste det nærmeste mærke. Uden "nærmeste" ville et vilkårligt
 * mærkes billede love, at kortet handlede om netop dét. Trofæet står for
 * hylden som helhed, og 🎉 tager over, når der ikke er mere at hente.
 */
function AchievementRaekke({
  achievements,
  onAaben,
}: {
  achievements: AchievementListe | undefined;
  onAaben: () => void;
}) {
  // Kortet står der, også mens tallet hentes. Før stod den fulde hentetilstand
  // her, midt på siden, og knapperne under den hoppede en halv skærm op, når
  // svaret kom.
  const oplaaste = achievements?.filter((a) => a.unlocked).length;
  const alle = achievements !== undefined && oplaaste === achievements.length;

  return (
    <button className="kort taettest" onClick={onAaben}>
      <span className="badgebillede lille alt-oplaast" aria-hidden="true">
        {alle ? "🎉" : "🏆"}
      </span>

      <div className="taettestmidt">
        <span className="etiket">Mærker</span>
        <div className="titel">
          {achievements === undefined
            ? "Henter …"
            : alle
              ? "Alle låst op"
              : `${oplaaste} af ${achievements.length} låst op`}
        </div>
      </div>

      <span className="taettestvinkel" aria-hidden="true">
        <VinkelIkon />
      </span>
    </button>
  );
}

/*
 * EMOJI-STRIBEN ER VÆK.
 *
 * `Medaljestribe` tegnede alle tolv mærker som emojier under fremdriften,
 * de låste nedtonet. Tanken var, at den skulle LOKKE.
 *
 * Den lokkede ikke. Tolv emojier i én stribe kan ikke læses som tolv ting
 * — de bliver ét mønster, og fordi de fleste er grå, ligner mønsteret mest
 * af alt en fejl. Kortet havde seks ting at se på (billede, etiket, titel,
 * bjælke, stribe, tæller og en "se alle"-linje), og det blev en visning,
 * man skulle afkode, frem for en dør, man kunne trykke på.
 *
 * Fremdriftsbjælken røg med af samme grund: `0/1` til højre siger allerede
 * det samme med færre streger.
 *
 * Mærkerne findes stadig — med billede, navn, fremdrift og historik — inde
 * i hylden, som knappen fører hen til. Det er dér, man kan nå at se på dem.
 */
