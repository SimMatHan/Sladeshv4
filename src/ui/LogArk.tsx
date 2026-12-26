import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import type { LogDrinkResultat } from "../../convex/drinkLogs";
import { DRINK_CATEGORIES } from "../../convex/constants";
import { useCachetQuery } from "../lib/oejebliksbillede";
import { vaegtForGenstand } from "../lib/optimistisk";
import { useLogDrink } from "../lib/optimistiskeKald";
import { Ark } from "./Ark";
import { Faner } from "./Faner";
import { PlusIkon } from "./Ikoner";
import { Tilfaeldig } from "./Tilfaeldig";
import { hentPosition, kendtPosition } from "./position";
import { siden, udledVaner, VANER_ARGUMENTER, type Vane } from "./vaner";

/**
 * Log en genstand.
 *
 * Appens hyppigste handling, og derfor et ARK frem for en side: man trykker
 * ( + ), vælger, og står præcis hvor man var.
 *
 * ## To ting fjernet, én tilføjet
 *
 * FØR sad der en størrelsesvælger mellem genvejene og kataloget — Lille,
 * Mellem, Stor. Den var en TILSTAND: den huskede sig selv og styrede hvert
 * eneste tryk længere nede, uden at være i nærheden af dem. Man kunne stå og
 * logge store øl i en halv time uden at vide det. Den er væk, og én logning
 * er nu én genstand; se kommentaren, hvor `DRINK_SIZES` stod, i
 * convex/constants.ts.
 *
 * TILFØJET er et søgefelt. Kataloget er admin-styret og vokser; da det kun
 * kunne bladres, betød "jeg vil logge en Fernet", at man scrollede forbi fem
 * kategorier for at finde den. Nu skriver man "fer".
 *
 * ## Det hyppigste ligger ved tommelen
 *
 * Arket begyndte med søgefeltet og havde genvejene midt på skærmen og
 * kataloget i en lang rulning nedenunder. Rækkefølgen er vendt: den genstand,
 * du lige har drukket, er den store knap NEDERST, hvor ( + ) netop var, og de
 * næsthyppigste står lige over den. De ruller ikke med.
 *
 * Kataloget er én kategori ad gangen. Seks kategorier under hinanden var
 * tre skærme, og Shots lå altid på den sidste.
 */

/**
 * Så længe efter åbningen tæller et tryk ikke.
 *
 * "Samme igen" dukker op dér, hvor fingeren lige har ramt ( + ). Uden
 * pausen logger et dobbelttryk en genstand, man ikke har bedt om.
 */
const DOBBELTTRYK_MS = 350;

type Kategori = (typeof DRINK_CATEGORIES)[number]["id"];

export function LogArk({
  channelId,
  efterSladesh = false,
  onLuk,
  onLogget,
  onOplaasninger,
}: {
  channelId: Id<"kanaler"> | undefined;
  /**
   * Man har lige gennemført en Sladesh, og appen spørger, hvad der var i glasset.
   * Mange logger den selv undervejs, så der skal kunne svares, at det er gjort.
   */
  efterSladesh?: boolean;
  onLuk: () => void;
  onLogget: (
    navn: string,
    vaegt: number,
    /**
     * Hele serverens svar, ikke kun logId'et. `nyeAchievements` fortæller
     * hvad præcis DENNE logning låste op, og skallen fejrer det.
     */
    svar: Promise<LogDrinkResultat>,
  ) => void;
  /** Positionen landede bagefter, og man stod i en Stress Beacon. */
  onOplaasninger: (nye: string[]) => void;
}) {
  // Kataloget skifter næsten aldrig og er det, arket ikke kan vise noget uden.
  // Gemt lokalt er ( + ) fyldt ud i det øjeblik, det åbner — også på et net,
  // der ikke er kommet op endnu.
  const katalog = useCachetQuery(
    "katalog",
    api.drinkVariations.getDrinkVariations,
    {},
  );
  const mineLogs = useQuery(api.drinkLogs.getDrinkLogsForUser, VANER_ARGUMENTER);
  const logDrink = useLogDrink();
  const opdaterPosition = useMutation(api.users.opdaterPosition);

  const [soegning, setSoegning] = useState("");
  const [hjulAabent, setHjulAabent] = useState(false);

  const [valgt, setValgt] = useState<Kategori | undefined>();
  const [aabnet] = useState(() => performance.now());
  const harLogget = useRef(false);

  const vaner = useMemo(() => udledVaner(mineLogs), [mineLogs]);

  const efterKategori = useMemo(() => {
    const kort = new Map<string, string[]>();
    for (const variant of katalog ?? []) {
      const liste = kort.get(variant.categoryId);
      if (liste === undefined) kort.set(variant.categoryId, [variant.name]);
      else liste.push(variant.name);
    }
    return kort;
  }, [katalog]);

  const traeffere = useMemo(() => {
    const noegle = sammenlignbar(soegning);
    if (noegle.length === 0) return undefined;
    return (katalog ?? []).filter((variant) =>
      sammenlignbar(variant.name).includes(noegle),
    );
  }, [katalog, soegning]);

  const kategorier = DRINK_CATEGORIES.filter(
    (kategori) => (efterKategori.get(kategori.id)?.length ?? 0) > 0,
  );
  // Den første og ikke den, man oftest vælger: så ligger fanerne altid ens,
  // og arket hopper ikke, når vanerne lander et øjeblik senere.
  const aktivKategori = valgt ?? kategorier[0]?.id;

  /**
   * Sender positionen med — eller bagefter, hvis vi ikke har den endnu.
   *
   * ALDRIG afventet. GPS tager sekunder, og arket lukker på trykket; ventede
   * vi, ville appens hurtigste handling blive dens langsomste. Se
   * position.ts for hvorfor tilstanden ligger på modulet.
   *
   * Rækkefølgen er ikke tilfældig. `logDrink` checker dig ind ved aftenens
   * første genstand, og `opdaterPosition` skriver kun, når du ER ude. Kom
   * positionen først, ville serveren svare `{ delt: false }` og kaste den
   * væk — derfor efter logningen, ikke før.
   */
  const delPosition = (logningen: Promise<unknown>) => {
    void hentPosition().then((position) => {
      if (position === undefined) return;
      // Afventer logningen, saa check-in'et er landet. Fejler den, er der
      // heller ingen position at dele — man er ikke ude.
      void logningen.then(
        () =>
          void opdaterPosition(position).then(
            ({ nyeAchievements }) => onOplaasninger(nyeAchievements),
            () => {},
          ),
        () => {},
      );
    });
  };

  /**
   * Logger uden at vente.
   *
   * FØR ventede arket på serverens svar, før det lukkede. På fuld dækning var
   * det umærkeligt; på to bjælker i en kælder betød det, at man trykkede på en
   * knap, der ikke gjorde noget, i flere sekunder — og så trykkede igen.
   *
   * Nu lukker arket på trykket, og stillingen flytter sig med det samme via
   * den optimistiske opdatering i useLogDrink. Serverens svar bruges kun til
   * to ting: at give kvitteringen sit logId, så Fortryd kan komme frem, og at
   * sige til, hvis det gik galt. Begge dele håndteres af skallen, som stadig
   * står, når arket er væk.
   *
   * Uden dækning fejler kaldet ikke — Convex lægger mutationen i kø og sender
   * den, når der er hul igennem. Den optimistiske +1 bliver stående så længe.
   */
  // Knapperne har `data-tik`: telefonen kvitterer, INDEN serveren gør. Arket
  // lukker på trykket, og et lille stød er den eneste bekræftelse, man får med
  // telefonen løftet halvvejs ned i lommen igen.
  const log = (categoryId: string, variationName: string) => {
    if (harLogget.current || performance.now() - aabnet < DOBBELTTRYK_MS) return;
    harLogget.current = true;

    // Har vi ALLEREDE et friskt fix, kommer det med i samme kald og skrives
    // i samme transaktion som check-in'et. Det er ét kald i stedet for to,
    // og det er det almindelige tilfælde efter aftenens første logning.
    const position = kendtPosition();
    const svar = logDrink({
      channelId,
      categoryId,
      variationName,
      ...(position !== undefined ? { location: position } : {}),
    });

    if (position === undefined) delPosition(svar);

    onLogget(variationName, vaegtForGenstand(categoryId), svar);
    onLuk();
  };

  /**
   * Hjulet har landet: log, men LUK IKKE.
   *
   * `log()` ovenfor lukker arket på trykket, fordi man dér selv har valgt
   * og ved, hvad man valgte. Her er hele pointen den modsatte: man skal se
   * hvad skæbnen fandt, og at man nu skal skaffe det. Lukningen sker, når
   * man selv trykker sig videre.
   */
  const logFraHjul = (kandidat: { categoryId: string; name: string }) => {
    const position = kendtPosition();
    const svar = logDrink({
      channelId,
      categoryId: kandidat.categoryId,
      variationName: kandidat.name,
      ...(position !== undefined ? { location: position } : {}),
    });
    if (position === undefined) delPosition(svar);
    onLogget(kandidat.name, vaegtForGenstand(kandidat.categoryId), svar);
  };

  return (
    <>
      {/*
        UDEN FOR arket med vilje.
        
        `.ark` bærer en `transform` under både indkørsel og træk, og et
        `position: fixed` barn regner fra nærmeste transformerede forfar —
        altså fra arket i stedet for fra skærmen. Hjulets dug ville da kun
        dække arket, og kortet ville hoppe med, hvis nogen trak i arket
        bagved. Her ude er der ingen transform mellem hjulet og skærmen.
      */}
      {hjulAabent && (
        <Tilfaeldig
          katalog={katalog ?? []}
          onValgt={logFraHjul}
          onLuk={() => {
            setHjulAabent(false);
            onLuk();
          }}
        />
      )}

      <Ark titel={efterSladesh ? "Hvad drak du?" : "Log en genstand"} onLuk={onLuk}>
        <div className="soegelinje">
          <input
            className="felt soegefelt"
            type="search"
            value={soegning}
            placeholder="Søg …"
            // Ingen autofokus. Tastaturet ville springe op og dække de genveje,
            // der dækker det almindelige tilfælde med ét tryk.
            aria-label="Søg i kataloget"
            onChange={(event) => setSoegning(event.target.value)}
          />
          {/* En pille med ord på. Terningen alene lignede pynt, og en
              funktion, ingen opdager, er ikke en funktion. */}
          {efterSladesh ? (
            // Terningen vælger den NÆSTE genstand, og den her er drukket.
            <button className="hjulknap" data-tik onClick={onLuk}>
              Allerede logget
            </button>
          ) : (
            <button
              className="hjulknap"
              disabled={(katalog ?? []).length === 0}
              data-tik
              onClick={() => setHjulAabent(true)}
            >
              <span aria-hidden="true">🎲</span>
              Tilfældig
            </button>
          )}
        </div>

        {/* Søger man, ER resultatet skærmen. Genveje og kategorier ville stå
            som støj under noget, man netop har bedt om at få skåret ned. */}
        {traeffere !== undefined ? (
          traeffere.length === 0 ? (
            <div className="tom">
              <p>Ingen træffere på "{soegning.trim()}".</p>
              <p className="hjaelp">
                Kataloget styres af en admin — mangler der noget, kan det
                tilføjes dér.
              </p>
            </div>
          ) : (
            <div className="arkgruppe">
              <h3>{traeffere.length === 1 ? "1 træffer" : `${traeffere.length} træffere`}</h3>
              <div className="chips">
                {traeffere.map((variant) => (
                  <button
                    key={`${variant.categoryId}::${variant.name}`}
                    className="chip"
                    data-tik
                    onClick={() => log(variant.categoryId, variant.name)}
                  >
                    {/* Kategorien står med, fordi listen er flad: uden den
                        kan to varianter med samme navn ikke skelnes. */}
                    <span className="emoji">{emojiFor(variant.categoryId)}</span>
                    {variant.name}
                  </button>
                ))}
              </div>
            </div>
          )
        ) : (
          <>
            {katalog === undefined ? (
              // `.midtstillet`, ikke `.tom`: det ene er appens hentetilstand — se
              // Achievements.tsx for samme mønster i et andet ark — det andet er
              // reserveret til et ÆGTE tomt resultat, som kataloget nedenfor.
              <p className="midtstillet">Henter kataloget …</p>
            ) : (
              aktivKategori !== undefined && (
                <>
                  <Faner
                    valg={kategorier.map((kategori) => ({
                      id: kategori.id,
                      etiket: kategori.label,
                      emoji: kategori.emoji,
                    }))}
                    aktiv={aktivKategori}
                    onVaelg={setValgt}
                    navn="Kategorier"
                    panel="logkatalog"
                  />
                  <div className="chips katalog" id="logkatalog" role="tabpanel">
                    {(efterKategori.get(aktivKategori) ?? []).map((navn) => (
                      <button
                        key={navn}
                        className="chip stor"
                        data-tik
                        onClick={() => log(aktivKategori, navn)}
                      >
                        {navn}
                      </button>
                    ))}
                  </div>
                </>
              )
            )}

            {katalog !== undefined && katalog.length === 0 && (
              <div className="tom">
                <p>Kataloget er tomt.</p>
                <p className="hjaelp">
                  En admin skal tilføje drikkevarer, før der er noget at vælge.
                </p>
              </div>
            )}

            {vaner.sidste !== undefined && (
              <Samme
                sidste={vaner.sidste}
                saedvanlige={vaner.saedvanlige}
                onLog={log}
              />
            )}
          </>
        )}
      </Ark>
    </>
  );
}

/**
 * Gør to navne sammenlignelige for en søgning.
 *
 * Æ, Ø og Å foldes til a, o og a — IKKE for at være sprogligt korrekt, men
 * fordi man skriver "rodvin" og "øl" lige hurtigt på en telefon, man holder i
 * én hånd. Foldningen sker på begge sider, så begge stavemåder rammer.
 */
function sammenlignbar(tekst: string): string {
  return tekst
    .trim()
    .toLowerCase()
    .replaceAll("æ", "a")
    .replaceAll("ø", "o")
    .replaceAll("å", "a");
}

/**
 * Hylden nederst: den store "Samme igen" og de næsthyppigste over den.
 *
 * Den klæber til arkets bund, så den ikke ruller væk. Vises kun, når der ER
 * en sidste genstand — for en ny bruger er kataloget hele arket.
 */
function Samme({
  sidste,
  saedvanlige,
  onLog,
}: {
  sidste: Vane & { timestamp: number };
  saedvanlige: readonly Vane[];
  onLog: (categoryId: string, variationName: string) => void;
}) {
  const hvornaar = siden(sidste.timestamp);

  return (
    <div className="loghylde">
      {saedvanlige.length > 0 && (
        <div className="chips" role="group" aria-label="Dine sædvanlige">
          {saedvanlige.map((vane) => (
            <button
              key={`${vane.categoryId}::${vane.variationName}`}
              className="chip"
              data-tik
              onClick={() => onLog(vane.categoryId, vane.variationName)}
            >
              <span className="emoji">{emojiFor(vane.categoryId)}</span>
              {vane.variationName}
            </button>
          ))}
        </div>
      )}

      <button
        className="igen"
        data-tik
        onClick={() => onLog(sidste.categoryId, sidste.variationName)}
      >
        <span className="igenemoji" aria-hidden="true">
          {emojiFor(sidste.categoryId)}
        </span>
        <span className="midt">
          <span className="igentitel">Samme igen</span>
          <span className="igennavn">
            {sidste.variationName}
            {hvornaar !== undefined && ` · ${hvornaar}`}
          </span>
        </span>
        <PlusIkon />
      </button>
    </div>
  );
}

function emojiFor(categoryId: string): string {
  return DRINK_CATEGORIES.find((k) => k.id === categoryId)?.emoji ?? "🥤";
}
