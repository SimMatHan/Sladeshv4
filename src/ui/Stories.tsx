import { useCallback, useEffect, useRef, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { REAKTIONER, samledeReaktioner } from "../../convex/messageRules";
import type { Story } from "../../convex/stories";
import { STORY_SIDE, STORY_TEKST_MAKS } from "../../convex/storyRules";
import { useCachetQuery } from "../lib/oejebliksbillede";
import { useReagerPaaStory } from "../lib/optimistiskeKald";
import { fejltekst } from "../lib/visning";
import { Ark } from "./Ark";
import { Avatar } from "./Avatar";
import { aabnBillede, tegnJpeg } from "./billedfil";
import { PlusIkon } from "./Ikoner";
import { Storyviser } from "./Storyviser";
import { skalerNed, storyraekke } from "./storyvisning";

/**
 * Aftenens billeder som en række øverst i Stilling.
 *
 * Er man ikke ude, og har ingen taget et, står der ingenting. Så er der ikke
 * noget at se eller gøre.
 */
export function Stories({
  channelId,
  minUserId,
  aabn,
  onAabnet,
}: {
  channelId: Id<"kanaler">;
  minUserId: Id<"users"> | undefined;
  /** Man kom fra notifikationen og vil se dem med det samme. */
  aabn: boolean;
  onAabnet: () => void;
}) {
  // Ikke fra sidste besøg som stillingen: så kunne et slettet billede dukke op igen.
  const svar = useQuery(api.stories.getStories, { channelId });
  const mig = useQuery(api.users.getMe, {});
  const setStory = useMutation(api.stories.setStory);

  const [vist, setVist] = useState<{ start: string; egen: boolean } | undefined>();
  const luk = useCallback(() => setVist(undefined), []);
  const kamera = useRef<HTMLInputElement>(null);
  const [foto, setFoto] = useState<HTMLImageElement | undefined>();
  const [fejl, setFejl] = useState(false);

  const { min, andre } = storyraekke(svar?.stories ?? []);

  // Fra notifikationen. `null` er Den Åbne Kanal, hvor der ikke er nogen.
  const foerste = andre[0]?.storyId;
  useEffect(() => {
    if (!aabn || svar === undefined) return;
    if (foerste !== undefined) setVist({ start: foerste, egen: false });
    onAabnet();
  }, [aabn, svar, foerste, onAabnet]);

  if (svar === undefined || svar === null) return null;
  const { kanTage, stories } = svar;
  if (!kanTage && stories.length === 0) return null;

  const vaelg = async (fil: File | undefined) => {
    if (fil === undefined) return;
    setFejl(false);
    try {
      setFoto(await aabnBillede(fil));
    } catch {
      setFejl(true);
    }
  };

  return (
    <section className="stories" aria-label="Aftenens billeder">
      {min !== undefined && (
        <Cirkel story={min} navn="Dig" onAabn={() => setVist({ start: min.storyId, egen: true })} />
      )}
      {min === undefined && kanTage && (
        <button
          className="story"
          aria-label="Tag aftenens billede"
          onClick={() => kamera.current?.click()}
        >
          <span className="storyring uden">
            <Avatar
              userId={minUserId}
              emoji={mig?.emoji}
              navn={mig?.displayName ?? ""}
              farve={mig?.avatarColor}
            />
            <span className="storyplus">
              <PlusIkon />
            </span>
          </span>
          <span className="storynavn">Tag et</span>
        </button>
      )}
      {andre.map((story) => (
        <Cirkel
          key={story.storyId}
          story={story}
          navn={story.navn}
          onAabn={() => setVist({ start: story.storyId, egen: false })}
        />
      ))}
      {fejl ? (
        <p className="fejl" role="alert">
          Billedet kunne ikke åbnes. Prøv igen.
        </p>
      ) : (
        stories.length === 0 && (
          <p className="hjaelp">Vis, hvordan aftenen går. Du har ét billede.</p>
        )
      )}

      <input
        ref={kamera}
        type="file"
        accept="image/*"
        // Kameraet og ikke kamerarullen: det er i aften, det handler om.
        capture="environment"
        hidden
        onChange={(event) => {
          void vaelg(event.target.files?.[0]);
          // Så det samme billede kan vælges igen.
          event.target.value = "";
        }}
      />
      {foto !== undefined && (
        <Delark
          channelId={channelId}
          foto={foto}
          onOm={() => kamera.current?.click()}
          onLuk={() => setFoto(undefined)}
        />
      )}
      {vist !== undefined && (
        <Storyviser
          billeder={vist.egen ? (min === undefined ? [] : [min]) : andre}
          start={vist.start}
          selvkoerende={!vist.egen}
          onLuk={luk}
          onVist={(story) => {
            // Går det galt, står ringen der bare endnu.
            if (!story.set) setStory({ storyId: story.storyId }).catch(() => {});
          }}
          bund={(story) =>
            story.erMin ? <SetAf story={story} /> : (
              <Reaktionsraekke channelId={channelId} minUserId={minUserId} story={story} />
            )
          }
        />
      )}
    </section>
  );
}

function Cirkel({
  story,
  navn,
  onAabn,
}: {
  story: Story;
  navn: string;
  onAabn: () => void;
}) {
  return (
    <button
      className="story"
      aria-label={
        story.erMin ? "Dit billede" : `Billede fra ${navn}${story.set ? "" : ", ikke set"}`
      }
      onClick={onAabn}
    >
      <span className={story.set ? "storyring" : "storyring ny"}>
        <Avatar
          userId={story.userId}
          emoji={story.emoji}
          navn={story.navn}
          farve={story.farve}
        />
      </span>
      <span className="storynavn">{navn}</span>
    </button>
  );
}

function Reaktionsraekke({
  channelId,
  minUserId,
  story,
}: {
  channelId: Id<"kanaler">;
  minUserId: Id<"users"> | undefined;
  story: Story;
}) {
  const reager = useReagerPaaStory(channelId);
  const samlet = samledeReaktioner(story.reaktioner, minUserId);
  return (
    <div className="storyreaktioner" role="group" aria-label="Reagér">
      {REAKTIONER.map((emoji) => {
        const givet = samlet.find((r) => r.emoji === emoji);
        const min = givet?.min === true;
        return (
          <button
            key={emoji}
            data-tik
            aria-pressed={min}
            aria-label={`${emoji}${givet === undefined ? "" : `, ${givet.navne.length}`}`}
            onClick={() => {
              // Falder gættet tilbage, kan man se det på knappen.
              reager({ storyId: story.storyId, emoji: min ? null : emoji }).catch(() => {});
            }}
          >
            {emoji}
            {givet !== undefined && <span className="antal">{givet.navne.length}</span>}
          </button>
        );
      })}
    </div>
  );
}

function SetAf({ story }: { story: Story }) {
  const setAf = story.setAf ?? [];
  const reaktion = new Map(story.reaktioner.map((r) => [r.navn, r.emoji]));
  return (
    <p className="storyset">
      {setAf.length === 0
        ? "Ingen har set det endnu."
        : `Set af ${setAf
            .map((navn) => [navn, reaktion.get(navn)].filter(Boolean).join(" "))
            .join(", ")}`}
    </p>
  );
}

/** Se billedet, skriv en linje, og del det. */
function Delark({
  channelId,
  foto,
  onOm,
  onLuk,
}: {
  channelId: Id<"kanaler">;
  foto: HTMLImageElement;
  onOm: () => void;
  onLuk: () => void;
}) {
  const kanal = useCachetQuery(`kanal:${channelId}`, api.kanaler.getKanal, { channelId });
  const gem = useAction(api.stories.gemStory);
  const [tekst, setTekst] = useState("");
  const [arbejder, setArbejder] = useState(false);
  const [fejl, setFejl] = useState<string | undefined>();

  // Slipper filen igen. Et billede fra kameraet kan fylde mange megabyte.
  useEffect(() => () => URL.revokeObjectURL(foto.src), [foto]);

  const del = async () => {
    setArbejder(true);
    setFejl(undefined);
    try {
      const { bredde, hoejde } = skalerNed(
        { bredde: foto.naturalWidth, hoejde: foto.naturalHeight },
        STORY_SIDE,
      );
      await gem({ channelId, billede: await tegnJpeg(foto, bredde, hoejde), tekst });
      onLuk();
    } catch (error) {
      // Arket bliver, så man kan prøve igen uden at tage et nyt.
      setFejl(fejltekst(error));
      setArbejder(false);
    }
  };

  const navn = kanal?.name ?? "Kanalen";
  return (
    <Ark titel="Aftenens billede" onLuk={onLuk}>
      <div className="arkgruppe">
        <img className="storyproeve" src={foto.src} alt="Det billede, du har taget" />
        <input
          className="felt"
          aria-label="Tekst til billedet"
          value={tekst}
          maxLength={STORY_TEKST_MAKS}
          placeholder="Skriv en linje (valgfri)"
          onChange={(event) => setTekst(event.target.value)}
        />
        <p className="hjaelp">
          Alle i {navn} kan se det til kl. 10. Avisen vælger op til tre af aftenens
          billeder. De bliver stående i den, og forsiden kan deles med andre.
        </p>
        {fejl !== undefined && (
          <p className="fejl" role="alert">
            {fejl}
          </p>
        )}
        <button className="knap primaer" data-tik disabled={arbejder} onClick={() => void del()}>
          {arbejder ? "Deler …" : `Del med ${navn}`}
        </button>
        <button className="knap" disabled={arbejder} onClick={onOm}>
          Tag et andet
        </button>
      </div>
    </Ark>
  );
}
