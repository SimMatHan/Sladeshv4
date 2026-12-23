import { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { SLADESH_TIME_LIMIT_MS } from "../../convex/sladeshRules";
import { fejltekst, formatUr } from "../lib/visning";
import { Fremdriftsring } from "./Fremdriftsring";
import { slag } from "./haptik";
import { VinkelIkon } from "./Ikoner";
import { Kampskilt } from "./Kampskilt";
import { kort } from "./placering";

/**
 * Urets mål.
 *
 * Skærmens midtpunkt: det skal kunne ses som en ring på tværs af et bord, og
 * der skal stadig være plads til trinnet og to knapper på den korteste
 * telefon. Tykkelsen er sat, så den tomme del er en synlig bane, ikke en
 * streg.
 */
const UR_STOERRELSE = 184;
const UR_TYKKELSE = 10;

/**
 * At modtage en Sladesh.
 *
 * Den ene skærm i appen, der AFBRYDER. Der er en frist, og alt andet kan
 * vente — derfor er den ikke en fane og ikke et ark, men en overtagelse.
 * Lukker man den, bliver en bjælke stående med nedtællingen (se App.tsx);
 * man kan ikke komme til at glemme den.
 *
 * Faserne er serverens, ikke skærmens: `registrerBevis` afviser at gå baglæns
 * eller springe over, så det her kun tegner, hvad `udfordring.phase` siger.
 * Genindlæser man midt i det, står man præcis samme sted.
 *
 * Kameraet er `<input capture>` frem for getUserMedia. Det giver telefonens
 * eget kamera med det samme, uden tilladelsesdialog vi selv skal håndtere —
 * og på en computer bliver det en filvælger, så det kan afprøves uden mobil.
 */

/** Nedtællingen opdateres hvert sekund. */
const TIK_MS = 1000;

export function SladeshOvertagelse({
  udfordring,
  onMinimer,
  onAfgjort,
  onKlaret,
}: {
  udfordring: Doc<"sladeshChallenges">;
  onMinimer: () => void;
  /**
   * Kaldes når udfordringen er afgjort. Uden den ville skærmen bare
   * FORSVINDE i det øjeblik queryen holder op med at returnere udfordringen
   * — og man ville stå tilbage uden at vide, om det gik godt.
   */
  onAfgjort: (besked: string) => void;
  /** Gennemført. Skallen viser de to billeder med stempel. */
  onKlaret: () => void;
}) {
  const genererUploadUrl = useMutation(api.sladesh.genererUploadUrl);
  const registrerBevis = useMutation(api.sladesh.registrerBevis);
  const afslut = useMutation(api.sladesh.afslutSladesh);
  const opgiv = useMutation(api.sladesh.opgivSladesh);

  const tilbage = useNedtaelling(udfordring.deadlineAt);
  const [arbejder, setArbejder] = useState(false);
  const [fejl, setFejl] = useState<string | undefined>();
  const [spoergerOmOpgiv, setSpoergerOmOpgiv] = useState(false);
  const filInput = useRef<HTMLInputElement>(null);
  const skaermen = useRef<HTMLDivElement>(null);
  const ventetFase = useRef<"filled_captured" | "empty_captured">(
    "filled_captured",
  );

  /*
   * Telefonen banker, når skærmen overtages.
   *
   * Tom afhængighedsliste, altså KUN ved montering. Overtagelsen monteres i
   * det øjeblik, udfordringen lander (se `jegErModtager` i App.tsx), og
   * afmonteres når man minimerer — så ét stød per gang, ikke ét per
   * fasetryk. Kun Android; se haptik.ts.
   */
  useEffect(() => {
    slag();
    // Fokus med over. Ellers står en skærmlæser stadig på det, der er dækket.
    skaermen.current?.focus();
  }, []);

  const koer = async (handling: () => Promise<unknown>) => {
    if (arbejder) return;
    setArbejder(true);
    setFejl(undefined);
    try {
      await handling();
    } catch (error) {
      setFejl(fejltekst(error));
    } finally {
      setArbejder(false);
    }
  };

  /** Åbner kameraet. Selve uploaden sker, når filen kommer tilbage. */
  const tagBillede = (fase: "filled_captured" | "empty_captured") => {
    ventetFase.current = fase;
    filInput.current?.click();
  };

  const modtagBillede = async (fil: File | undefined) => {
    if (fil === undefined) return;

    await koer(async () => {
      // Convex' to-trins upload: engangs-URL, POST bytes, gem id'et.
      const uploadUrl = await genererUploadUrl({});
      const svar = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": fil.type },
        body: fil,
      });
      if (!svar.ok) throw new Error("upload");

      const { storageId } = (await svar.json()) as {
        storageId: Id<"_storage">;
      };

      await registrerBevis({
        challengeId: udfordring._id,
        phase: ventetFase.current,
        storageId,
      });
    });
  };

  const udloebet = tilbage <= 0;

  /*
   * Hvor meget af ringen der er TILBAGE, ikke hvor meget der er gået.
   *
   * En fremdriftsring fyldes normalt op mod et mål. Her tælles der ned, så
   * buen skal krympe: det er den tomme bane, der vokser, og det er dét, man
   * skal blive utilpas af.
   */
  const andelTilbage = Math.min(Math.max(tilbage / SLADESH_TIME_LIMIT_MS, 0), 1);

  const trin = TRIN[udfordring.phase];
  const erKampskilt = udfordring.phase === "intro" && !udloebet;

  /** Handlingen bag trinnets ene knap. */
  const videre = () => {
    switch (udfordring.phase) {
      case "intro":
        return meld("awaiting_filled");
      case "awaiting_filled":
        return tagBillede("filled_captured");
      case "filled_captured":
        return meld("awaiting_empty");
      case "awaiting_empty":
        return tagBillede("empty_captured");
      case "empty_captured":
        return void koer(async () => {
          await afslut({ challengeId: udfordring._id });
          onKlaret();
        });
    }
  };

  const meld = (phase: "awaiting_filled" | "awaiting_empty") =>
    void koer(() => registrerBevis({ challengeId: udfordring._id, phase }));

  return (
    <div
      className="overtagelse"
      ref={skaermen}
      role="dialog"
      aria-modal="true"
      aria-labelledby="overtagelsestitel"
      tabIndex={-1}
    >
      <input
        ref={filInput}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => {
          void modtagBillede(event.target.files?.[0]);
          // Nulstil, så det samme billede kan vælges igen efter en fejl.
          event.target.value = "";
        }}
      />

      <button className="minimer" onClick={onMinimer} aria-label="Minimér">
        <VinkelIkon />
      </button>

      <div className="overtagelsesindhold">
        {/* Uret som en RING, der tømmes. Et tal, der tæller ned, læses;
            en ring, der løber tom, mærkes — og det er dét, fristen skal
            føles som. Tallet står stadig inde i den: man skal kunne se, at
            der er halvandet minut tilbage, ikke bare at der er lidt. */}
        {erKampskilt ? (
          <Kampskilt udfordring={udfordring} />
        ) : (
          <div className={udloebet ? "urring udloebet" : "urring"}>
            <Fremdriftsring
              andel={andelTilbage}
              stoerrelse={UR_STOERRELSE}
              tykkelse={UR_TYKKELSE}
              farve="var(--urfarve)"
              srLabel={`${formatUr(tilbage)} tilbage`}
            >
              <span className="ringtal">{formatUr(tilbage)}</span>
            </Fremdriftsring>
          </div>
        )}

        <h1 id="overtagelsestitel">{kort(udfordring.senderName)} har sladeshet dig</h1>
        {erKampskilt && (
          <p className="kampur">
            <strong>{formatUr(tilbage)}</strong> tilbage
          </p>
        )}

        {udloebet ? (
          <p className="under">Tiden er løbet ud. Den er talt som fejlet.</p>
        ) : trin === undefined ? (
          // completed / failed. Serveren har afgjort den; queryen holder op
          // med at returnere den, og overtagelsen forsvinder af sig selv.
          <p className="under">Afgjort.</p>
        ) : (
          <>
            {/* Ikke på kampskiltet: dér er der én ting at gøre, og pladsen
                er til de to navne. */}
            {!erKampskilt && (
              <div className="trinbjaelke" aria-hidden="true">
                {FASER.map((fase, nummer) => (
                  <span
                    key={fase}
                    className={
                      nummer <= FASER.indexOf(udfordring.phase)
                        ? "trinfelt naaet"
                        : "trinfelt"
                    }
                  />
                ))}
              </div>
            )}
            <div role="status">
              {!erKampskilt && (
                <p className="etiket">
                  Trin {FASER.indexOf(udfordring.phase) + 1} af {FASER.length}
                </p>
              )}
              <p className="trintekst">{trin.tekst}</p>
            </div>
            {trin.note !== undefined && <p className="hjaelp">{trin.note}</p>}
          </>
        )}

        {fejl !== undefined && (
          <p className="fejl" role="alert">
            {fejl}
          </p>
        )}
      </div>

      {/*
        Hovedhandlingen ligger ved tommelen og "Giv op" under den, uden flade.
        Det var omvendt: den ene knap, man ikke kan fortryde, lå nederst og
        var bredest, og den, man skulle bruge, stod midt på skærmen.
      */}
      <div className="overtagelsesbund">
        {udloebet ? (
          <button className="knap" onClick={onMinimer}>
            Luk
          </button>
        ) : spoergerOmOpgiv ? (
          <>
            <p className="hjaelp">
              Den tæller som fejlet, og det kan ikke fortrydes.
            </p>
            <button
              className="knap fare"
              disabled={arbejder}
              onClick={() =>
                void koer(async () => {
                  await opgiv({ challengeId: udfordring._id });
                  onAfgjort("Sladesh opgivet");
                })
              }
            >
              Ja, jeg giver op
            </button>
            {/* "Nej" ligger nederst, hvor "Giv op" lige var: et dobbelttryk må
                ikke kunne opgive noget, der ikke kan fortrydes. */}
            <button
              className="knap primaer"
              onClick={() => setSpoergerOmOpgiv(false)}
            >
              Nej, jeg fortsætter
            </button>
          </>
        ) : (
          <>
            {trin !== undefined && (
              <button
                className="knap primaer"
                disabled={arbejder}
                onClick={videre}
              >
                {arbejder ? "Sender …" : trin.knap}
              </button>
            )}
            <button className="givop" onClick={() => setSpoergerOmOpgiv(true)}>
              Giv op
            </button>
          </>
        )}
      </div>
    </div>
  );
}

type Fase = Doc<"sladeshChallenges">["phase"];

/** De faser, der kræver noget af modtageren, i rækkefølge. */
const FASER: readonly Fase[] = [
  "intro",
  "awaiting_filled",
  "filled_captured",
  "awaiting_empty",
  "empty_captured",
];

/**
 * Ét skridt ad gangen, og altid præcis én knap.
 *
 * Det er med vilje: man læser den her skærm med en genstand i hånden og et
 * ur, der tæller ned. Introen siger ikke længere et minuttal. Den lovede hele
 * fristen, også når man åbnede den ni minutter inde, lige under et ur, der
 * sagde noget andet. Uret er svaret.
 *
 * Noten om billederne står ved KAMERAET og ikke bagefter: man fotograferer
 * til et andet publikum end afsenderen alene, se `maaSeBeviser` i
 * convex/sladeshRules.ts. Den siger resten af aftenen, fordi det er sandt —
 * en besked, der lover mindre, end der sker, er værre end ingen.
 */
const TRIN: Partial<Record<Fase, { tekst: string; note?: string; knap: string }>> =
  {
    intro: { tekst: "Find en genstand", knap: "Jeg er klar" },
    awaiting_filled: {
      tekst: "Tag et billede af den fyldte",
      note: "Billederne kan ses af Kanalen resten af aftenen.",
      knap: "📷 Fyldt",
    },
    filled_captured: { tekst: "Så drikker du", knap: "Jeg har drukket" },
    awaiting_empty: { tekst: "Tag et billede af den tomme", knap: "📷 Tom" },
    empty_captured: { tekst: "Begge beviser er der", knap: "Gennemfør" },
  };

/**
 * Millisekunder tilbage, opdateret hvert sekund.
 *
 * Regnes hver gang FRA fristen frem for at tælle en tæller ned. Sover fanen
 * — hvilket den gør i en lomme — er tallet stadig rigtigt, når man kigger
 * igen.
 */
function useNedtaelling(deadlineAt: number): number {
  const [tilbage, setTilbage] = useState(() => deadlineAt - Date.now());

  useEffect(() => {
    const timer = setInterval(
      () => setTilbage(deadlineAt - Date.now()),
      TIK_MS,
    );
    return () => clearInterval(timer);
  }, [deadlineAt]);

  return tilbage;
}
