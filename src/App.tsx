import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  useConvexAuth,
  useConvexConnectionState,
  useMutation,
  useQuery,
} from "convex/react";
import { api } from "../convex/_generated/api";
import type { Doc, Id } from "../convex/_generated/dataModel";
import type { LogDrinkResultat } from "../convex/drinkLogs";
import { useAuth } from "./contexts/AuthContext";
import { useCachetQuery } from "./lib/oejebliksbillede";
import { udenGenstand } from "./lib/optimistisk";
import {
  glemMaal,
  lytTilMaal,
  ventendeMaal,
} from "./lib/notifikationsmaal";
import { fejltekst } from "./lib/visning";
import { Avisbjaelke } from "./ui/Aftenavis";
import { Profilbilleder } from "./ui/profilbilleder";
import { AchievementOplaasning } from "./ui/AchievementOplaasning";
import { Beaconbjaelke } from "./ui/Beaconbjaelke";
import { Broadcastbjaelke } from "./ui/Broadcastbjaelke";
import { Chat } from "./ui/Chat";
import { Duelresultat, type Duel } from "./ui/Duelresultat";
import { Drejtilbage } from "./ui/Drejtilbage";
import { useBundskaev } from "./ui/bundskaev";
import { Faner } from "./ui/Faner";
import { Fejlgraense } from "./ui/Fejlgraense";
import { HjulIkon, KanalIkon, MigIkon, PlusIkon, SkiftIkon } from "./ui/Ikoner";
import { Sideundertekst } from "./ui/Sideundertekst";
import { Forbindelse } from "./ui/Forbindelse";
import { startHaptik } from "./ui/haptik";
import { Historik } from "./ui/Historik";
import { Kanaltema } from "./ui/Kanaltema";
import { KanalVaelger } from "./ui/KanalVaelger";
import { Opfordringer } from "./ui/Opfordringer";
import { Ur } from "./ui/Ur";
import { LogArk } from "./ui/LogArk";
import { Mig } from "./ui/Mig";
import { Vaeske } from "./ui/Vaeske";
import { Onboarding } from "./ui/Onboarding";
import { Opstart } from "./ui/Opstart";
import { Overhaling } from "./ui/Overhaling";
import { Personkort } from "./ui/Personkort";
import { SladeshOvertagelse } from "./ui/SladeshOvertagelse";
import { huskGenstand, venterGenstand } from "./ui/sladeshgenstand";
import { Sladeshudfald } from "./ui/Sladeshudfald";
import { Stilling } from "./ui/Stilling";
import { Straffehjul } from "./ui/Straffehjul";
import { VANER_ARGUMENTER } from "./ui/vaner";

/**
 * Kortet hentes dovent.
 *
 * Leaflet og dets CSS fylder omkring 45 kB gzippet — halvdelen af alt det
 * andet tilsammen — og de fleste sessioner åbner aldrig kortet. Prisen
 * betales først, når nogen trykker på fanen.
 */
const Kort = lazy(() => import("./ui/Kort"));

/**
 * Skallen.
 *
 * To faner og én handling — se docs/brugerrejser.md:
 *
 *   Kanal   Stilling · Chat · Kort · Historik
 *   ( + )   logger en genstand i et ark, uden at forlade det man er i gang med
 *   Mig     egne tal og handlinger
 *
 * INGEN ROUTER endnu. To faner og tre ark er tilstand, ikke adresser, og en
 * router ville koste et lag uden at give noget. Den kommer, når der er URL'er
 * værd at dele — fx et link direkte til en Kanal. `vercel.json` har allerede
 * SPA-rewrites klar til den dag.
 */

type Fane = "kanal" | "mig";
/** Segmenterne inde i Kanal-fanen. */
type Visning = "stilling" | "chat" | "kort" | "historik";

/** Hvor længe fortryd-muligheden står efter en logning. */
const KVITTERING_MS = 6000;

export default function App() {
  // Tænder for `data-tik` på hele siden, også login og ark. Se haptik.ts.
  useEffect(startHaptik, []);
  // Retter alt det faste, når iOS har gjort siden kortere end skærmen. Her og
  // ikke i skallen: opstarten og login skal også nå helt ned.
  useBundskaev();

  return (
    <>
      {/*
        Uden for det hele, og altid tegnet.

        Den skal også dække login og de tidlige "henter"-skærme — drejer man
        telefonen dér, er appen lige så lidt lavet til det. Den er skjult af
        CSS i portræt og koster derfor ingenting; se Drejtilbage.tsx.
      */}
      <Drejtilbage />
      {/* Én fejl under tegningen må ikke efterlade en blank skærm uden en
          eneste knap. Se Fejlgraense.tsx. */}
      <Fejlgraense>
        <Indgang />
      </Fejlgraense>
    </>
  );
}

/** Det samme objekt hver gang, så avatarerne ikke tegnes om for ingenting. */
const INGEN_BILLEDER = {};

/** Hvor langt `Appen` er med profilen. Se `Indgang`. */
type Profilstatus = "henter" | "opretter" | "klar";

/**
 * Vejen ind: indlæser, login, og de to ting der kan gaa galt imellem.
 *
 * Udskilt fra `App`, saa `Drejtilbage` kan staa uden om ALLE svarene herfra.
 * Lod vi dem ligge i `App`, skulle den gentages i hver eneste returnering.
 *
 * ## Opstartsskærmen ligger OVEN PÅ, ikke i stedet for
 *
 * Den stod før som svaret på hvert trin — "henter", "logger ind" — og
 * appen blev først tegnet, når alt var på plads. Nu tegnes det, der er klar,
 * med det samme BAG skærmen, og skærmen trækker sig selv væk, når den har
 * stået i mindst tre sekunder. Så bruges de tre sekunder på at hente
 * stillingen og resten, og det, der ikke er nået, viser selv "Henter …".
 *
 * Profilen er undtagelsen: skallen tegnes først, når den findes, og skærmen
 * venter på den. Se `Appen` for hvorfor.
 *
 * Den ligger på samme plads i træet hele vejen, uanset hvad der er under
 * den. Det er dét, der lader den køre videre uden at starte forfra.
 */
function Indgang() {
  const { user, loading } = useAuth();
  const { isAuthenticated, isLoading: convexTjekker } = useConvexAuth();
  const [profil, setProfil] = useState<Profilstatus>("henter");

  /**
   * Opstartsskærmen, så længe den står. `begyndt` er ventetidens nul i
   * `performance.now()`.
   *
   * Den FØRSTE regnes fra 0 — fra siden begyndte at indlæse, for det er dér,
   * brugeren begyndte at vente. Står JavaScript-filerne og henter i seks
   * sekunder, er det seks sekunder med en tom skærm, og så er "Kom nu …" det
   * ærlige første ord.
   */
  const [opstart, setOpstart] = useState<{ begyndt: number } | undefined>({
    begyndt: 0,
  });
  const skjulOpstart = useCallback(() => setOpstart(undefined), []);

  /**
   * Om vi venter på, at Convex godkender et login, der LIGE er sket.
   *
   * `useConvexAuth` skelner ikke "afvist" fra "ikke godkendt endnu" efter et
   * login fra login-skærmen: den står allerede på "ikke logget ind" fra før,
   * og den bliver stående, indtil serveren har svaret. Skærmen viste derfor
   * "Convex afviste dit login" i et øjeblik efter hvert eneste login. Indtil
   * Convex har sagt ja én gang, er det ventetid.
   *
   * Ved en koldstart er der ingen tvivl — dér begynder Convex i "henter" —
   * så en rigtig afvisning vises stadig, i det mindste efter en genstart.
   */
  const [venterPaaConvex, setVenterPaaConvex] = useState(false);
  if (venterPaaConvex && isAuthenticated) setVenterPaaConvex(false);

  // Logger man ind fra login-skærmen, skal appen hentes ind bag
  // opstartsskærmen igen — med uret fra NU, så tiden på login-skærmen ikke
  // tæller med. Kun ude → inde: koldstarten går fra "ved det ikke" til
  // inde, og der står skærmen allerede.
  const tilstand = loading ? "ukendt" : user === null ? "ude" : "inde";
  const [forrigeTilstand, setForrigeTilstand] = useState(tilstand);
  if (tilstand !== forrigeTilstand) {
    setForrigeTilstand(tilstand);
    if (forrigeTilstand === "ude" && tilstand === "inde") {
      setOpstart({ begyndt: performance.now() });
      setProfil("henter");
      setVenterPaaConvex(true);
    }
  }

  let indhold: ReactNode = null;
  let klar = false;
  let status: string | undefined;

  if (loading) {
    status = "Starter";
  } else if (user === null) {
    indhold = <LoginSkaerm />;
    klar = true;
  } else if (convexTjekker || venterPaaConvex) {
    // Firebase har en session, men Convex har ikke nået at verificere
    // tokenet endnu. Appen må IKKE tegnes her: `getMe` svarer `null` uden et
    // gyldigt token, og så ville appen gemme "ingen profil" i cachen og
    // prøve at oprette en ny. Det er den ene ting, opstartsskærmen stadig
    // venter på.
    status = "Logger ind";
  } else if (!isAuthenticated) {
    indhold = (
      <div className="midtstillet">
        <p className="fejl">
          Convex afviste dit login. Tjek VITE_FIREBASE_PROJECT_ID på
          deploymentet.
        </p>
      </div>
    );
    klar = true;
  } else {
    indhold = <Appen onProfil={setProfil} />;
    // Profilen SKAL findes, før skærmen går — skallen tegnes ikke uden.
    // Se `Appen`. Med et øjebliksbillede fra sidste besøg er den der med
    // det samme; ellers er det ét kald, efter Convex har godkendt login.
    klar = profil === "klar";
    status =
      profil === "henter"
        ? "Henter din profil"
        : profil === "opretter"
          ? "Opretter din profil"
          : undefined;
  }

  // Intet at vise og ingen opstartsskærm: så kommer den frem igen. Det
  // sker ikke i dag — Convex tjekker login én gang per login — men en tom
  // skærm er det værste, appen kan vise, og det er billigt at udelukke.
  if (indhold === null && opstart === undefined) {
    setOpstart({ begyndt: performance.now() });
  }

  return (
    <>
      {indhold}
      {opstart !== undefined && (
        <Opstart
          // Ny ventetid, ny skærm — uret og animationen starter forfra.
          key={opstart.begyndt}
          begyndt={opstart.begyndt}
          klar={klar}
          status={status}
          onFaerdig={skjulOpstart}
        />
      )}
    </>
  );
}

/**
 * Porten til skallen: henter profilen, opretter den for en ny bruger, og
 * tegner først skallen, når den FINDES.
 *
 * ## Hvorfor skallen ikke må tegnes før
 *
 * Det meste af skallen spørger serveren om ting, der kræver en profil —
 * ulæste beskeder, promille, achievements, rekorden — og de forespørgsler
 * KASTER, når der ikke er en (`requireCurrentUser`). `useQuery` kaster
 * serverens fejl videre ind i React, og så rives hele appen ned.
 *
 * For en NY bruger findes profilen ikke de første øjeblikke: `getMe` svarer
 * `null`, og den oprettes lige nedenfor. Blev skallen tegnet imens — som
 * den blev, da opstartsskærmen kom til at ligge oven på appen — fik nye
 * brugere en blank skærm og kunne ikke komme videre.
 */
function Appen({ onProfil }: { onProfil: (status: Profilstatus) => void }) {
  // Profilen er det, skallen hænger på — Kanalen, stillingen, hvem der er
  // en selv. Derfor er den den vigtigste at kunne male fra sidste besøg,
  // mens forbindelsen kommer op: med et øjebliksbillede er porten åben med
  // det samme.
  const mig = useCachetQuery("mig", api.users.getMe, {});
  const createUser = useMutation(api.users.createUser);
  const profilbilleder = useCachetQuery(
    "profilbilleder",
    api.profilbilleder.getProfilbilleder,
    // Uden en profil afviser serveren.
    mig == null ? "skip" : {},
  );
  const profilstatus: Profilstatus =
    mig === undefined ? "henter" : mig === null ? "opretter" : "klar";
  useEffect(() => onProfil(profilstatus), [profilstatus, onProfil]);

  // Første login efter signup: profilen findes endnu ikke i Convex. Vi
  // opretter den uden at spørge — brugeren har allerede sagt ja til at være
  // her ved at logge ind, og et ekstra trin ville kun være i vejen.
  useEffect(() => {
    if (mig === null) void createUser({});
  }, [mig, createUser]);

  // Opstartsskærmen ligger oven på, så længe profilen mangler. Teksten her
  // ses kun, hvis den skulle være gået imens.
  if (mig === undefined || mig === null) {
    return <p className="midtstillet">Henter din profil …</p>;
  }

  return (
    <Profilbilleder value={profilbilleder ?? INGEN_BILLEDER}>
      <Skal mig={mig} />
    </Profilbilleder>
  );
}

/** Skallen. Tegnes kun med en profil, der findes — se `Appen`. */
function Skal({ mig }: { mig: Doc<"users"> }) {
  // MIG er startskærmen. Kanalen var det før, men den er noget, man går HEN
  // til — stillingen, chatten, kortet. Mig er, hvor man selv står, og det er
  // det, man åbner appen for at se efter en genstand.
  const [fane, setFane] = useState<Fane>("mig");
  const [visning, setVisning] = useState<Visning>("stilling");
  /** Den beacon, kortet skal lægge sig over. */
  const [kortBeacon, setKortBeacon] = useState<string | undefined>();
  /** Aftenen, en notifikation om avisen handlede om. */
  const [avisDag, setAvisDag] = useState<number | undefined>();
  /** Man har trykket på notifikationen om aftenens første billede. */
  const [visStories, setVisStories] = useState(false);
  const storiesVist = useCallback(() => setVisStories(false), []);
  const [logAabent, setLogAabent] = useState(false);
  const [kanalAabent, setKanalAabent] = useState(false);
  const [hjulAabent, setHjulAabent] = useState(false);
  const [valgtPerson, setValgtPerson] = useState<Id<"users"> | undefined>();
  // `logId` er valgfri: en logning kan fortrydes, en afgjort Sladesh kan ikke.
  const [kvittering, setKvittering] = useState<
    | {
        id: number;
        tekst: string;
        logId?: Id<"drinkLogs">;
        vaegt?: number;
        /** Fortryd uden om serveren: det, der står, er ikke sket endnu. */
        onFortryd?: () => void;
        /** Undervejs til serveren. Er nettet væk, skal det siges. */
        undervejs?: boolean;
      }
    | undefined
  >();
  const kvitteringNummer = useRef(0);
  /**
   * Achievements der venter på at blive fejret.
   *
   * En kø, ikke ét id: den 20. genstand kan låse både Full Bender og Obeerma
   * op i samme kald, og to fejringer oven i hinanden ville betyde, at man kun
   * så den ene.
   */
  const [oplaasninger, setOplaasninger] = useState<string[]>([]);
  const fejr = useCallback((nye: string[]) => {
    if (nye.length > 0) setOplaasninger((koe) => [...koe, ...nye]);
  }, []);

  /**
   * Mærker, man har nået, uden at de er givet endnu. Se `indhentAchievements`.
   *
   * Først når Convex har godkendt login: skallen kan være tegnet fra sidste
   * besøg, og så ville kaldet blive afvist. Fejler det, prøver hylden igen.
   */
  const { isAuthenticated } = useConvexAuth();
  const indhentAchievements = useMutation(api.achievements.indhentAchievements);
  const indhentMaerker = useCallback(() => {
    indhentAchievements({}).then(fejr, () => {});
  }, [indhentAchievements, fejr]);
  useEffect(() => {
    if (isAuthenticated) indhentMaerker();
  }, [isAuthenticated, indhentMaerker]);

  /**
   * En Sladesh, der er trykket afsted, men ikke sendt endnu.
   *
   * Ét tryk brugte den ene Sladesh, man har i en halv dag, og modtagerens
   * telefon ringede med det samme. En sendt Sladesh kan ikke kaldes tilbage,
   * så fortrydelsen ligger FØR afsendelsen: den venter, så længe kvitteringen
   * står der.
   *
   * Den ligger i skallen og ikke på personkortet, som lukker på trykket. Kun
   * Fortryd kan stoppe den. Mister man kvitteringen — fordi man logger en
   * genstand eller lægger telefonen væk — går den afsted med det samme.
   */
  const sendSladesh = useMutation(api.sladesh.sendSladesh);
  const ventendeSladesh = useRef<(() => void) | undefined>(undefined);
  const sendVentende = () => ventendeSladesh.current?.();

  useEffect(() => {
    const naarSkjult = () => {
      if (document.hidden) ventendeSladesh.current?.();
    };
    document.addEventListener("visibilitychange", naarSkjult);
    return () => {
      document.removeEventListener("visibilitychange", naarSkjult);
      ventendeSladesh.current?.();
    };
  }, []);

  const sendSladeshOmLidt = (
    modtagerId: Id<"users">,
    navn: string,
    kanal: Id<"kanaler"> | undefined,
  ) => {
    if (ventendeSladesh.current !== undefined) return;
    const nummer = ++kvitteringNummer.current;
    const idempotencyKey = crypto.randomUUID();

    const send = () => {
      clearTimeout(timer);
      ventendeSladesh.current = undefined;
      setKvittering((forrige) =>
        forrige === undefined || forrige.id === nummer
          ? { id: nummer, tekst: `Sender til ${navn} …`, undervejs: true }
          : forrige,
      );
      sendSladesh({ recipientId: modtagerId, channelId: kanal, idempotencyKey }).then(
        (resultat) => {
          setKvittering((forrige) =>
            forrige === undefined || forrige.id === nummer
              ? { id: nummer, tekst: `Sladesh sendt til ${navn} 🍺` }
              : forrige,
          );
          fejr(resultat.nyeAchievements);
        },
        // En afvist Sladesh skal altid ses, også oven i en anden kvittering.
        // Ellers tror man, den er sendt.
        (fejl: unknown) =>
          setKvittering({
            id: ++kvitteringNummer.current,
            tekst: `Sladesh ikke sendt: ${fejltekst(fejl)}`,
          }),
      );
    };
    // Lidt før kvitteringens eget ur, så den ikke når at blinke væk.
    const timer = setTimeout(send, KVITTERING_MS - 100);
    ventendeSladesh.current = send;

    setKvittering({
      id: nummer,
      tekst: `Sender til ${navn} …`,
      onFortryd: () => {
        clearTimeout(timer);
        ventendeSladesh.current = undefined;
        setKvittering({ id: ++kvitteringNummer.current, tekst: "Ikke sendt" });
      },
    });
  };

  /**
   * Tager imod en logning, FØR serveren har svaret.
   *
   * Arket lukker på trykket, og stillingen flytter sig med det samme via den
   * optimistiske opdatering. Kvitteringen står der straks — men Fortryd kan
   * først komme, når vi kender logningens id, for det er dét, serveren skal
   * bruge for at fjerne den igen.
   *
   * Nummeret afgør, at svaret på den FØRSTE logning ikke sætter sig på
   * kvitteringen for den anden, hvis man når at logge to i træk.
   */
  const modtagLogning = (
    navn: string,
    vaegt: number,
    svar: Promise<LogDrinkResultat>,
  ) => {
    sendVentende();
    const nummer = ++kvitteringNummer.current;
    setKvittering({ id: nummer, tekst: `${navn} logget`, vaegt });

    svar.then(
      (resultat) => {
        setKvittering((forrige) =>
          forrige?.id === nummer ? { ...forrige, logId: resultat.logId } : forrige,
        );
        // Serveren siger selv hvad denne logning låste op — vi gætter ikke.
        fejr(resultat.nyeAchievements);
      },
      (fejl: unknown) =>
        // Uden logId kommer Fortryd ikke frem — og der er heller ikke noget at
        // fortryde. Convex har allerede rullet den optimistiske +1 tilbage.
        setKvittering((forrige) =>
          forrige?.id === nummer ? { ...forrige, tekst: fejltekst(fejl) } : forrige,
        ),
    );
  };

  // Den aktive Sladesh — i BEGGE retninger. Er man modtager, tager den
  // skærmen; er man afsender, får man kun en stille bjælke, for der er
  // ingenting man skal gøre.
  const aktivSladesh = useQuery(api.sladesh.getActiveSladeshForUser, {});
  const [minimeret, setMinimeret] = useState(false);
  /** En gennemført Sladesh, der vises frem. */
  const [duel, setDuel] = useState<Duel | undefined>();
  /**
   * Man har drukket en Sladesh, og den er ikke logget. Serveren kan ikke gøre
   * det selv: den ved, AT der er drukket, men ikke hvad. Se sladeshgenstand.ts.
   */
  const [manglerGenstand, setManglerGenstand] = useState(() =>
    venterGenstand(mig._id),
  );
  const saetManglerGenstand = (mangler: boolean) => {
    huskGenstand(mig._id, mangler);
    setManglerGenstand(mangler);
  };

  // Ulæst-prikken på Chat-segmentet. Ét kald for alle ens Kanaler, så den
  // også kan bruges på kanalvælgeren, den dag den skal vise det.
  const ulaeste = useQuery(api.messages.getUlaeste, {});

  // Svaret bruges ikke her. Opslaget holdes åbent, så "Samme igen" og de
  // sædvanlige står der, når log-arket åbner, og ikke et sekund senere på
  // et dårligt net. Arket kalder det samme; Convex henter kun én gang.
  useQuery(api.drinkLogs.getDrinkLogsForUser, VANER_ARGUMENTER);

  // En NY udfordring skal altid tage skærmen, også selvom man minimerede den
  // forrige. Nøglen er udfordringens id, ikke om der er en.
  const sladeshId = aktivSladesh?._id;
  useEffect(() => {
    setMinimeret(false);
  }, [sladeshId]);

  // Bekræftelsen forsvinder af sig selv. Den er en mulighed, ikke en besked
  // man skal lukke.
  useEffect(() => {
    if (kvittering === undefined) return;
    const timer = setTimeout(() => setKvittering(undefined), KVITTERING_MS);
    return () => clearTimeout(timer);
  }, [kvittering]);

  /**
   * Fanerne klæber i toppen, så man kan skifte midt i en rullet liste. Den
   * nye skærm skal begynde forfra og ikke dér, hvor den gamle var nået til.
   *
   * Rulningen sker FØR skiftet og ikke i en effekt: chatten ruller selv til
   * bunden, når den tegnes, og en effekt her ville rulle den op igen.
   */
  const skiftVisning = (ny: Visning) => {
    window.scrollTo(0, 0);
    setVisning(ny);
    setKortBeacon(undefined);
  };
  const skiftFane = (ny: Fane) => {
    window.scrollTo(0, 0);
    setFane(ny);
  };

  const channelId = mig.activeChannelId;
  const harKanal = mig.joinedChannelIds.length > 0;
  // Holdt åbent som vanerne ovenfor, så rækken ikke skubber til stillingen, hver
  // gang man skifter tilbage til den.
  useQuery(
    api.stories.getStories,
    harKanal && channelId !== undefined ? { channelId } : "skip",
  );

  /*
   * ET TRYK PÅ EN NOTIFIKATION. Se src/lib/notifikationsmaal.ts.
   *
   * Handler den om en anden af ens Kanaler, skiftes der først, og skærmen
   * vises, når profilen melder den nye Kanal. Ellers ville man et øjeblik stå i
   * den FORKERTE chat, og den ville blive markeret som læst.
   */
  const maal = useSyncExternalStore(lytTilMaal, ventendeMaal);
  const setActiveChannel = useMutation(api.users.setActiveChannel);
  useEffect(() => {
    if (maal === undefined) return;

    if (maal.kanal !== undefined && maal.kanal !== channelId) {
      const kanal = mig.joinedChannelIds.find((id) => id === maal.kanal);
      // Man er gået ud af Kanalen, siden notifikationen kom.
      if (kanal === undefined) glemMaal();
      else setActiveChannel({ channelId: kanal }).catch(glemMaal);
      return;
    }

    glemMaal();
    setLogAabent(false);
    setKanalAabent(false);
    setHjulAabent(false);
    setValgtPerson(undefined);
    setDuel(undefined);
    setAvisDag(maal.sted === "avis" ? maal.dag : undefined);
    setVisStories(maal.sted === "story");

    if (maal.sted === "mig") {
      skiftFane("mig");
      return;
    }
    if (maal.sted === "sladesh") setMinimeret(false);
    skiftFane("kanal");
    skiftVisning(
      maal.sted === "sladesh" || maal.sted === "avis" || maal.sted === "story"
        ? "stilling"
        : maal.sted,
    );
    setKortBeacon(maal.beacon);
    // Stod man allerede i chatten, tegnes den ikke forfra og ruller ikke selv.
    if (maal.sted === "chat") {
      window.scrollTo(0, document.documentElement.scrollHeight);
    }
  }, [maal, channelId, mig.joinedChannelIds, setActiveChannel]);

  // Førstegangsforløbet vises kun til dem, der faktisk er nye: uden Kanal OG
  // uden at have været igennem det før. De 32 migrerede brugere har begge
  // dele på plads og skal ikke bydes velkommen til en app, de har brugt i
  // årevis.
  if (mig.onboardingCompleted !== true && !harKanal) {
    return <Onboarding mig={mig} />;
  }

  const jegErModtager =
    aktivSladesh !== undefined &&
    aktivSladesh !== null &&
    aktivSladesh.recipientId === mig._id;

  if (jegErModtager && !minimeret) {
    return (
      <>
        {/* Også her: ellers mister skærmen festivaltemaet, netop når den
            overtages. */}
        <Kanaltema channelId={channelId} />
        <SladeshOvertagelse
          udfordring={aktivSladesh}
          onMinimer={() => setMinimeret(true)}
          // En afgjort Sladesh kan ikke fortrydes, så den har hverken logId
          // eller vægt — kun nummeret, så kvitteringerne kan skelnes.
          onAfgjort={(tekst) =>
            setKvittering({ id: ++kvitteringNummer.current, tekst })
          }
          onKlaret={(nye) => {
            setDuel({ challengeId: aktivSladesh._id, modtagerId: mig._id });
            saetManglerGenstand(true);
            fejr(nye);
          }}
        />
      </>
    );
  }

  return (
    <div className="skal">
      {/* INGEN header på Mig. Den fane har sin egen top — profilrækken med
          avatar, navn og "Ballade · tirsdag" — og en kanaltitel oven over
          ville være to lag titel, hvor mockuppen har ét. Se
          design/Main.dc.html og `Profilundertekst` i Mig.tsx.

          Kanalskifteren forsvinder dermed fra Mig. Det er med vilje: man
          skifter Kanal dér, hvor Kanalen er. */}
      {fane !== "mig" && (
        <header className="top glas">
          <div className="toplinje">
            <div className="sidetitel">
              {/* TITLEN ER EN TITEL. Den var selv knappen, med en ▾ efter sig
                  — men en overskrift, der også er en kontrol, ligner mest af
                  alt en overskrift, og ▾'en var for lille til at læses som
                  andet end pynt. Skiftet har sin egen knap nu, til højre.
                  Se design/Stilling.dc.html. */}
              <h1 className="kanalnavn">
                {harKanal ? <KanalNavn channelId={channelId} /> : "Ingen Kanal"}
              </h1>

              {/* Skallen VÆLGER kun hvilken undertekst der monteres; hver af dem
                  henter sit eget tal. Se Sideundertekst.tsx. */}
              {channelId !== undefined && (
                <Sideundertekst skaerm={visning} channelId={channelId} />
              )}
            </div>

            <div className="topknapper">
              {/* Straffehjulet. Står her og ikke på Mig, fordi det er en leg
                  ved bordet — man drejer det sammen med dem, man er ude med.
                  Samme form som Kanalskiftet, så toppen har ét slags knap. */}
              <button
                className="kanalskift"
                aria-label="Straffehjulet"
                onClick={() => setHjulAabent(true)}
              >
                <HjulIkon />
              </button>

              <button
                className="kanalskift"
                aria-label={
                  harKanal ? "Skift Kanal" : "Meld dig ind i en Kanal"
                }
                onClick={() => setKanalAabent(true)}
              >
                <SkiftIkon />
              </button>
            </div>
          </div>

          {harKanal && channelId !== undefined && (
            <Faner
              valg={[
                { id: "stilling", etiket: "Stilling" },
                {
                  id: "chat",
                  etiket: "Chat",
                  prik:
                    ulaeste?.find((k) => k.channelId === channelId)?.ulaest ===
                    true,
                },
                { id: "kort", etiket: "Kort" },
                { id: "historik", etiket: "Historik" },
              ]}
              aktiv={visning}
              onVaelg={skiftVisning}
              navn="Kanalens visninger"
              panel="kanalvisning"
            />
          )}
        </header>
      )}

      <main className={fane === "mig" ? "indhold glasrum" : "indhold"}>
        <Forbindelse />
        <Broadcastbjaelke />
        {/* Ikke på kortet: dér er den selv. */}
        {channelId !== undefined && !(fane === "kanal" && visning === "kort") && (
          <Beaconbjaelke
            channelId={channelId}
            onVis={(beaconId) => {
              skiftFane("kanal");
              skiftVisning("kort");
              setKortBeacon(beaconId);
            }}
          />
        )}
        {/* Under broadcasten: admins besked gælder nu, opfordringerne kan
            vente de to sekunder.

            HØJST ÉN af de to ad gangen. De har samme form og samme plads,
            og to stablede bjælker læses ikke som to gode råd, men som en
            app der plager.

            Hjemmeskærmen kommer først, fordi den på iPhone låser den
            anden op: Web Push virker slet ikke fra en Safari-fane, så
            "slå notifikationer til" er et tomt tilbud, indtil appen
            ligger på hjemmeskærmen. Se Hjemmeskaermopfordring.tsx og
            Pushopfordring.tsx. */}
        <Opfordringer />

        {jegErModtager && (
          <button className="sladeshbjaelke" onClick={() => setMinimeret(false)}>
            🍺 {aktivSladesh.senderName} har sladeshet dig
            <span className="ur">
              <Ur deadlineAt={aktivSladesh.deadlineAt} />
            </span>
          </button>
        )}

        <Sladeshudfald
          minUserId={mig._id}
          aktiv={aktivSladesh}
          onVaelgPerson={setValgtPerson}
          onVisDuel={setDuel}
        />

        {/* `key`: et skift af Kanal er ikke en overhaling. */}
        {harKanal && channelId !== undefined && (
          <Overhaling
            key={channelId}
            channelId={channelId}
            minUserId={mig._id}
            serStilling={fane === "kanal" && visning === "stilling"}
            holdIgen={oplaasninger.length > 0}
            onVisStilling={() => {
              skiftVisning("stilling");
              skiftFane("kanal");
            }}
          />
        )}

        {harKanal && channelId !== undefined && (
          <Avisbjaelke
            key={`avis-${channelId}`}
            channelId={channelId}
            minUserId={mig._id}
            visDag={avisDag}
            onLukDag={() => setAvisDag(undefined)}
          />
        )}

        {fane === "kanal" ? (
          !harKanal || channelId === undefined ? (
            <div className="tom">
              <div className="stort">👋</div>
              <p>Du er ikke i en Kanal endnu.</p>
              <p className="hjaelp">
                Du skal bruge en invitationskode. Den får du af en, der
                allerede er med.
              </p>
              {/* En rigtig knap frem for "tryk på knappen foroven". Den
                  henvisning var kun rigtig, så længe titlen SELV var
                  knappen — og selv da skulle man lede efter den. */}
              <button className="knap primaer" onClick={() => setKanalAabent(true)}>
                Meld dig ind i en Kanal
              </button>
            </div>
          ) : (
            <div id="kanalvisning" role="tabpanel">
              {visning === "stilling" ? (
                <Stilling
                  channelId={channelId}
                  minUserId={mig._id}
                  onVaelgPerson={setValgtPerson}
                  onLog={() => setLogAabent(true)}
                  visStories={visStories}
                  onStoriesVist={storiesVist}
                />
              ) : visning === "chat" ? (
                <Chat
                  // En anden Kanal er en anden tråd. En halvskrevet besked må
                  // ikke følge med over i den.
                  key={channelId}
                  channelId={channelId}
                  minUserId={mig._id}
                  onVaelgPerson={setValgtPerson}
                />
              ) : visning === "historik" ? (
                <Historik
                  channelId={channelId}
                  onVaelgPerson={setValgtPerson}
                  onLog={() => setLogAabent(true)}
                />
              ) : (
                <Suspense fallback={<p className="midtstillet">Henter kortet …</p>}>
                  <Kort
                    channelId={channelId}
                    beaconId={kortBeacon}
                    erAdmin={mig.isAdmin === true}
                    onVaelgPerson={setValgtPerson}
                    onOplaasninger={fejr}
                  />
                </Suspense>
              )}
            </div>
          )
        ) : (
          <Mig
            channelId={channelId}
            onOplaasninger={fejr}
            onHylde={indhentMaerker}
          />
        )}
      </main>

      {/* Toningen under navigationen. Ren pynt: `aria-hidden` og
          `pointer-events: none`. Den står her frem for i `.skal`, fordi
          skærme uden navigation (login, onboarding) ikke skal have den. */}
      {/* Ikke på Mig: dér går væsken helt til bunden. */}
      {fane === "kanal" && <div className="bundton" aria-hidden="true" />}

      {/* MIG står til venstre, Kanal til højre. Rækkefølgen følger nu
          startskærmen: den fane, man lander på, er den første, man læser.
          Stod Kanal først, ville appen åbne på sin anden knap. */}
      <nav className="nav" aria-label="Hovedmenu">
        {/* `data-fane` flytter boblen bag den valgte fane. Se `.navpille`. */}
        <div className="navpille glas" data-fane={fane}>
          <button
            className="navknap"
            data-tik
            aria-current={fane === "mig" ? "page" : undefined}
            onClick={() => skiftFane("mig")}
          >
            <span className="ikon">
              <MigIkon />
            </span>
            Mig
          </button>

          <button
            className="navknap"
            data-tik
            aria-current={fane === "kanal" ? "page" : undefined}
            onClick={() => skiftFane("kanal")}
          >
            <span className="ikon">
              <KanalIkon />
            </span>
            Kanal
          </button>
        </div>

        <button
          className="logknap"
          data-tik
          aria-label="Log en genstand"
          onClick={() => setLogAabent(true)}
        >
          <PlusIkon />
        </button>
      </nav>

      {kvittering !== undefined && (
        <Kvittering
          key={kvittering.id}
          tekst={kvittering.tekst}
          logId={kvittering.logId}
          vaegt={kvittering.vaegt}
          undervejs={kvittering.undervejs}
          onFortryd={kvittering.onFortryd}
          channelId={channelId}
          minUserId={mig._id}
          onFaerdig={() => setKvittering(undefined)}
        />
      )}

      {logAabent && (
        <LogArk
          channelId={channelId}
          onLuk={() => setLogAabent(false)}
          onLogget={modtagLogning}
          onOplaasninger={fejr}
        />
      )}

      {/* EFTER billederne og ikke før: kvitteringen med Fortryd skal kunne ses,
          og den ville ligge under dem. */}
      {manglerGenstand && duel === undefined && (
        <LogArk
          efterSladesh
          channelId={channelId}
          onLuk={() => saetManglerGenstand(false)}
          onLogget={modtagLogning}
          onOplaasninger={fejr}
        />
      )}

      {/* Sætter `data-tema` på <html>, når Ballade har et festivaltema slået
          til. Tegner intet selv — se docs/kanaltemaer.md. */}
      <Kanaltema channelId={channelId} />

      {/* Venter, til duellens resultat og spørgsmålet efter den er lukket. Ellers ligger fejringen under
          det og er væk igen, før man har set den. */}
      {oplaasninger.length > 0 && duel === undefined && !manglerGenstand && (
        <AchievementOplaasning
          achievementId={oplaasninger[0]}
          onLuk={() => setOplaasninger((koe) => koe.slice(1))}
        />
      )}

      {kanalAabent && (
        <KanalVaelger aktivId={channelId} onLuk={() => setKanalAabent(false)} />
      )}

      {duel !== undefined && (
        <Duelresultat
          duel={duel}
          minUserId={mig._id}
          manglerGenstand={manglerGenstand}
          onLuk={() => setDuel(undefined)}
        />
      )}

      {hjulAabent && <Straffehjul onLuk={() => setHjulAabent(false)} />}

      {valgtPerson !== undefined && (
        <Personkort
          userId={valgtPerson}
          minUserId={mig._id}
          channelId={channelId}
          onLuk={() => setValgtPerson(undefined)}
          onSendSladesh={(navn) => {
            sendSladeshOmLidt(valgtPerson, navn, channelId);
            setValgtPerson(undefined);
          }}
        />
      )}
    </div>
  );
}

/** Kanalens navn i toppen. Egen komponent, så kun den henter opslaget. */
function KanalNavn({ channelId }: { channelId: Id<"kanaler"> | undefined }) {
  const kanal = useCachetQuery(
    `kanal:${channelId ?? "ingen"}`,
    api.kanaler.getKanal,
    channelId === undefined ? "skip" : { channelId },
  );

  if (channelId === undefined) return <>Vælg Kanal</>;
  return <>{kanal?.name ?? "…"}</>;
}

/**
 * Fortryd-bekræftelsen.
 *
 * Fortryd står HER frem for i en logbog, man skal finde. Det er sekunderne
 * lige efter, man kommer til at trykke forkert, at man vil af med den igen.
 */
function Kvittering({
  tekst,
  logId,
  vaegt,
  undervejs,
  onFortryd,
  channelId,
  minUserId,
  onFaerdig,
}: {
  tekst: string;
  logId?: Id<"drinkLogs">;
  /** Hvad logningen vejede i stillingen. Bruges til at trække den fra igen. */
  vaegt?: number;
  undervejs?: boolean;
  /** Står i stedet for at fjerne en logning. */
  onFortryd?: () => void;
  channelId?: Id<"kanaler">;
  minUserId?: Id<"users">;
  onFaerdig: () => void;
}) {
  // `withOptimisticUpdate` får kun mutationens egne argumenter, og
  // `removeDrink` tager kun et logId — serveren har jo selv resten. Vægten og
  // Kanalen kender KVITTERINGEN, fordi den lige har vist logningen, så de
  // rækkes ind gennem en ref frem for at blive hentet forfra.
  const info = useRef({ vaegt, channelId, minUserId });
  info.current = { vaegt, channelId, minUserId };

  const removeDrink = useMutation(api.drinkLogs.removeDrink).withOptimisticUpdate(
    (localStore) => {
      const { vaegt, channelId, minUserId } = info.current;
      if (vaegt === undefined || channelId === undefined || minUserId === undefined) {
        return;
      }

      const raekker = localStore.getQuery(api.scoreboard.getScoreboard, {
        channelId,
      });
      if (raekker === undefined) return;

      localStore.setQuery(
        api.scoreboard.getScoreboard,
        { channelId },
        udenGenstand(raekker, minUserId, vaegt),
      );
    },
  );

  const forbindelse = useConvexConnectionState();
  const [arbejder, setArbejder] = useState(false);
  const [fejl, setFejl] = useState<string | undefined>();

  const fortryd = async () => {
    if (onFortryd !== undefined) return onFortryd();
    if (logId === undefined) return;
    setArbejder(true);
    try {
      await removeDrink({ logId });
      onFaerdig();
    } catch (error) {
      setFejl(fejltekst(error));
      setArbejder(false);
    }
  };

  // En logning uden logId er sendt, men ikke bekræftet. Er nettet væk,
  // bliver den liggende i Convex' kø — og så skal der ikke stå "logget",
  // som om alt var i orden, mens Fortryd mangler uden forklaring.
  const venterPaaNet =
    (undervejs === true || (vaegt !== undefined && logId === undefined)) &&
    !forbindelse.isWebSocketConnected;

  return (
    <div className="kvittering glas" role="status">
      <span className="tekst">
        {fejl ?? tekst}
        {fejl === undefined && venterPaaNet && (
          <span className="note">Sendes, når der er dækning igen</span>
        )}
      </span>
      {fejl === undefined && (logId !== undefined || onFortryd !== undefined) && (
        <button data-tik disabled={arbejder} onClick={() => void fortryd()}>
          Fortryd
        </button>
      )}
      {/* `key`: uret starter forfra i skallen, når Fortryd kommer frem, og når
          en fejl skifter teksten ud. Stregen skal følge med. */}
      <span
        key={`${logId ?? (undervejs ? "undervejs" : "venter")}:${tekst}`}
        className="tidslinje"
        aria-hidden="true"
      />
    </div>
  );
}

function LoginSkaerm() {
  const { signIn, signUp, error } = useAuth();
  const [email, setEmail] = useState("");
  const [kodeord, setKodeord] = useState("");
  const [opretter, setOpretter] = useState(false);
  const [arbejder, setArbejder] = useState(false);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    setArbejder(true);
    try {
      if (opretter) await signUp(email, kodeord);
      else await signIn(email, kodeord);
    } catch {
      // Fejlen vises via AuthContext.error.
    } finally {
      setArbejder(false);
    }
  };

  return (
    <div className="login">
      <Vaeske />
      <h1>SladeshApp</h1>
      <p className="under">
        {opretter ? "Opret en konto." : "Log ind med din sædvanlige konto."}
      </p>

      <form onSubmit={(event) => void send(event)}>
        {/* Synlige navne. En pladsholder forsvinder, så snart man skriver, og så
            kan man ikke se, hvad man er i gang med at udfylde. */}
        <label className="feltnavn" htmlFor="login-email">
          Email
        </label>
        <input
          id="login-email"
          className="felt"
          type="email"
          value={email}
          autoComplete="email"
          required
          onChange={(event) => setEmail(event.target.value)}
        />
        <label className="feltnavn" htmlFor="login-kode">
          Adgangskode
        </label>
        <input
          id="login-kode"
          className="felt"
          type="password"
          value={kodeord}
          autoComplete={opretter ? "new-password" : "current-password"}
          required
          onChange={(event) => setKodeord(event.target.value)}
        />
        <button className="knap primaer" type="submit" disabled={arbejder}>
          {opretter ? "Opret konto" : "Log ind"}
        </button>
      </form>

      {/*
       * Ingen Google-knap. Den virkede ikke — popup'en blev afvist i den
       * installerede PWA — og en knap, der ser ud som en vej ind uden at
       * være det, er værre end ingen knap. `signInWithGoogle` ligger stadig
       * i AuthContext.tsx, som kontrakten fredner; den har bare ingen
       * kaldere længere.
       */}

      <button className="skift" onClick={() => setOpretter(!opretter)}>
        {opretter
          ? "Jeg har allerede en konto"
          : "Opret en konto i stedet"}
      </button>

      {error !== null && (
        <p className="fejl" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
