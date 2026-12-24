import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { BESKED_MAX_LAENGDE } from "../../convex/messageRules";
import {
  erForeloebig,
  useReager,
  useSendMessage,
  useSletBesked,
} from "../lib/optimistiskeKald";
import { useCachetQuery } from "../lib/oejebliksbillede";
import { getDrinkDayStart } from "../../convex/constants";
import { fejltekst } from "../lib/visning";
import { Besked } from "./Besked";
import { LukIkon, SendIkon } from "./Ikoner";
import { useTastaturhoejde } from "./tastatur";

/**
 * Kanalens chat.
 *
 * `useQuery` ER abonnementet — Convex-queries er reaktive af sig selv, så der
 * er ingen lytter at rydde op efter. Det gamle repo havde et helt lag omkring
 * Firestores `onSnapshot` med cache og manuel afmelding; det er væk.
 *
 * To ting sker automatisk, mens man er her:
 *
 * - **Læst.** Kanalen markeres som læst ved åbning og hver gang der kommer en
 *   ny besked, mens man kigger. Det er dét, prikken på fanen holder øje med.
 * - **Til stede.** `setAktivChat` fortæller serveren, at netop denne chat er
 *   åben, så man ikke bliver varslet om beskeder, man sidder og læser. I det
 *   gamle repo skrev klienten trofast det samme felt — men ingen læste det.
 */

/** Beskeder tættere på hinanden end dette grupperes under ét navn. */
const SAMLE_VINDUE_MS = 5 * 60 * 1000;

/** Så tæt på bunden læser man med. Længere oppe er man ved at læse noget andet. */
const VED_BUND_PX = 120;

export function Chat({
  channelId,
  minUserId,
  onVaelgPerson,
}: {
  channelId: Id<"kanaler">;
  minUserId: Id<"users"> | undefined;
  onVaelgPerson: (userId: Id<"users">) => void;
}) {
  const tastatur = useTastaturhoejde();
  // Cachet, ikke rå `useQuery`: Chat er en FANE, og hvert skift væk afmelder
  // queryen, så den startede forfra med "Henter beskeder …" hver gang man
  // kom tilbage. Tråden tømmer sig selv hvert døgn, og øjebliksbilledet
  // holder kun tolv timer, så der kan ikke stå noget gammelt og lyve.
  const beskeder = useCachetQuery(`chat:${channelId}`, api.messages.getMessages, {
    channelId,
  });
  // Optimistisk: beskeden står i tråden, i det sekund man trykker send, og
  // erstattes af serverens, når den lander. Uden dækning bliver den stående,
  // indtil Convex faar sendt den — man har ikke tabt det, man skrev.
  const sendMessage = useSendMessage();
  const markerLaest = useMutation(api.messages.markerLaest);
  const setAktivChat = useMutation(api.messages.setAktivChat);

  const reager = useReager(channelId);
  const sletBesked = useSletBesked(channelId);

  const [tekst, setTekst] = useState("");
  const [valgt, setValgt] = useState<Id<"messages"> | undefined>();
  const [svarPaa, setSvarPaa] = useState<Id<"messages"> | undefined>();
  const felt = useRef<HTMLInputElement>(null);
  const [fejl, setFejl] = useState<string | undefined>();

  // Til stede, så længe chatten er åben OG synlig. Ryddes i oprydningen, også
  // når man skifter Kanal — ellers ville serveren tro, man stadig kigger på
  // den forrige.
  //
  // `visibilitychange` er med, fordi det almindelige er at låse telefonen med
  // appen åben. Uden det ville man stå som "læser med" resten af aftenen og
  // aldrig blive varslet. Det er et bedste forsøg: lukkes fanen brat, når
  // mutationen ikke altid frem. Serveren bør derfor på sigt også have et
  // udløb på feltet — noteret her, fordi det først bider, når varslinger
  // faktisk leveres.
  useEffect(() => {
    const meld = () => {
      void setAktivChat(document.hidden ? {} : { channelId });
    };

    meld();
    document.addEventListener("visibilitychange", meld);

    return () => {
      document.removeEventListener("visibilitychange", meld);
      void setAktivChat({});
    };
  }, [channelId, setAktivChat]);

  // Læst — ved åbning og hver gang den nyeste besked skifter. At markere på
  // hver ny besked er ikke overflødigt: det ER definitionen på at læse med.
  const nyesteAt = beskeder?.[beskeder.length - 1]?.createdAt;
  useEffect(() => {
    void markerLaest({ channelId });
  }, [channelId, nyesteAt, markerLaest]);

  // Kun beskeder, der kommer herefter, glider ind. Resten stod der allerede.
  const [aabnet] = useState(() => Date.now());

  /*
   * RUL NED, MEN KUN FOR DEN, DER LÆSER MED.
   *
   * Hver ny besked rullede hele vejen ned, også når man var på vej op for at se,
   * hvad de andre grinede ad. Nu bliver man, hvor man er, og får en knap i
   * stedet. Ens egen besked ruller altid: den vil man se.
   *
   * Hele siden til bunds og ikke den sidste besked i syne: skriveren og
   * navigationen svæver over bunden af skærmen, og "i syne" for browseren var
   * BAG dem. Uden animation, for den får listen til at hoppe, mens man læser.
   *
   * `skriver` er med, fordi tastaturet dækker den nederste halvdel. `beskeder`
   * og ikke kun den nyeste: en reaktion på den sidste gør også siden længere.
   */
  const vedBund = useRef(true);
  const sidstSet = useRef<number | undefined>(undefined);
  const [nyeNede, setNyeNede] = useState(false);
  const tilBunds = () => {
    vedBund.current = true;
    setNyeNede(false);
    window.scrollTo(0, document.documentElement.scrollHeight);
  };

  useEffect(() => {
    const maal = () => {
      const { scrollHeight } = document.documentElement;
      vedBund.current =
        scrollHeight - window.innerHeight - window.scrollY < VED_BUND_PX;
      if (vedBund.current) setNyeNede(false);
    };
    window.addEventListener("scroll", maal, { passive: true });
    return () => window.removeEventListener("scroll", maal);
  }, []);

  const skriver = tastatur > 0;
  const nyeste = beskeder?.[beskeder.length - 1];
  useEffect(() => {
    if (nyeste === undefined) return;
    // Tidspunktet og ikke id'et: slettes den nyeste, er den næste ikke ny.
    const erNy =
      sidstSet.current === undefined || nyeste.createdAt > sidstSet.current;
    if (erNy) sidstSet.current = nyeste.createdAt;

    if (vedBund.current || (erNy && nyeste.senderId === minUserId)) tilBunds();
    else if (erNy) setNyeNede(true);
  }, [beskeder, nyeste, skriver, minUserId]);

  const besvaret = beskeder?.find((besked) => besked._id === svarPaa);

  const proev = async (kald: Promise<unknown>) => {
    setValgt(undefined);
    setFejl(undefined);
    try {
      await kald;
    } catch (error) {
      setFejl(fejltekst(error));
    }
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const raa = tekst.trim();
    if (raa.length === 0) return;

    // Feltet tømmes med det samme: skrives der videre, mens kaldet er
    // undervejs, må det nye ikke blive slettet af svaret.
    setTekst("");
    setSvarPaa(undefined);
    setFejl(undefined);

    try {
      await sendMessage({ channelId, text: raa, svarPaa: besvaret?._id });
    } catch (error) {
      setFejl(fejltekst(error));
      setTekst(raa);
      setSvarPaa(besvaret?._id);
    }
  };

  return (
    <div
      className="chat skaerm-ind"
      style={{ "--tastatur": `${tastatur}px` } as CSSProperties}
    >
      {beskeder === undefined ? (
        <p className="midtstillet">Henter beskeder …</p>
      ) : beskeder.length === 0 ? (
        <div className="tom">
          <div className="stort">💬</div>
          <p>Ingen har sagt noget endnu.</p>
          <p className="hjaelp">
            Beskeder forsvinder af sig selv efter et døgn.
          </p>
        </div>
      ) : (
        <div className="beskeder">
          {beskeder.map((besked, nummer) => {
            const forrige = beskeder[nummer - 1];
            // Samme afsender kort efter sig selv: gentag ikke navn og avatar.
            const samlet =
              forrige !== undefined &&
              forrige.senderId === besked.senderId &&
              besked.createdAt - forrige.createdAt < SAMLE_VINDUE_MS &&
              getDrinkDayStart(forrige.createdAt) ===
                getDrinkDayStart(besked.createdAt);

            // DRIKKEDAGEN, ikke kalenderdagen — kl. 02 hører til aftenen
            // før, og det er den grænse, resten af appen regner efter.
            const nyDag =
              forrige === undefined ||
              getDrinkDayStart(forrige.createdAt) !==
                getDrinkDayStart(besked.createdAt);

            return (
              <Fragment key={besked._id}>
                {nyDag && (
                  <span className="dagsskel etiket">
                    {dagsnavn(besked.createdAt)}
                  </span>
                )}
                <Besked
                  besked={besked}
                  original={beskeder.find((b) => b._id === besked.svarPaa)}
                  minUserId={minUserId}
                  samlet={samlet}
                  // Ens egen glider ind, når man sender den. Serverens udgave
                  // afløser den et øjeblik efter og skal bare stå der.
                  ny={
                    besked.senderId === minUserId
                      ? erForeloebig(besked._id)
                      : besked.createdAt > aabnet
                  }
                  aaben={valgt === besked._id}
                  onAabn={() => setValgt(besked._id)}
                  onLuk={() => setValgt(undefined)}
                  onReager={(emoji) =>
                    void proev(reager({ messageId: besked._id, emoji }))
                  }
                  onSvar={() => {
                    setValgt(undefined);
                    setSvarPaa(besked._id);
                    felt.current?.focus();
                  }}
                  onSlet={() => void proev(sletBesked({ messageId: besked._id }))}
                  onVaelgPerson={onVaelgPerson}
                />
              </Fragment>
            );
          })}
          {/* Fodnoten stod kun i den TOMME tilstand — men det er, mens man
              skriver, at det er værd at vide, at det forsvinder igen. */}
          <p className="chatfod">
            Beskeder forsvinder af sig selv efter et døgn.
          </p>
        </div>
      )}

      {nyeNede && (
        <button className="nyebeskeder" data-tik onClick={tilBunds}>
          Nye beskeder ↓
        </button>
      )}

      {/*
        Skriveren løftes fri af tastaturet på iOS.

        Kommentaren i index.css påstod, at viewport-metaen klarede det.
        Tastaturet lægger sig oven på uden at røre layout-viewporten, så
        `position: fixed` med en bund regnet fra skærmkanten peger bag
        tastaturet. Det er samme fejl, log-arket havde.

        Se tastatur.ts for målingen og for hvorfor hooken også rydder op
        efter iOS' egen rulning.
      */}
      <form
        className="skriver glas"
        onSubmit={(event) => void send(event)}
      >
        {besvaret !== undefined && (
          <div className="svarlinje">
            <span className="citat">
              <span className="citatnavn">
                Svar til{" "}
                {besvaret.senderId === minUserId ? "dig selv" : besvaret.senderName}
              </span>
              <span className="citattekst">{besvaret.text}</span>
            </span>
            <button
              type="button"
              aria-label="Fjern svaret"
              onClick={() => setSvarPaa(undefined)}
            >
              <LukIkon />
            </button>
          </div>
        )}
        <input
          ref={felt}
          className="felt"
          value={tekst}
          placeholder="Skriv en besked"
          aria-label="Skriv en besked"
          maxLength={BESKED_MAX_LAENGDE}
          enterKeyHint="send"
          onChange={(event) => setTekst(event.target.value)}
        />
        <button
          className="sendknap"
          data-tik
          type="submit"
          disabled={tekst.trim().length === 0}
          aria-label="Send"
        >
          <SendIkon />
        </button>
      </form>

      {fejl !== undefined && <p className="fejl" role="alert">{fejl}</p>}
    </div>
  );
}

/**
 * "I dag", "I går" — eller datoen, hvis en besked mod forventning er ældre.
 *
 * Regnet på DRIKKEDAGEN, ikke kalenderdagen: kl. 02 er man stadig i aftenen
 * før, og en skillelinje ved midnat ville dele én aften i to.
 *
 * Beskeder ryddes efter et døgn (se convex/crons.ts), så de to første
 * tilfælde dækker i praksis alt. Den sidste er der, fordi "i praksis" ikke
 * er det samme som "altid" — en cron, der ikke er kørt, må ikke give en
 * skillelinje uden navn.
 */
function dagsnavn(tidspunkt: number): string {
  const dag = getDrinkDayStart(tidspunkt);
  const idag = getDrinkDayStart(Date.now());

  if (dag === idag) return "I dag";

  const etDoegn = 24 * 60 * 60 * 1000;
  if (idag - dag <= etDoegn) return "I går";

  return new Intl.DateTimeFormat("da-DK", {
    day: "numeric",
    month: "long",
  }).format(new Date(dag));
}
