import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  BEACON_RADIUS_M,
  BEACON_TILSTEDE_M,
  beaconSlutter,
  beaconVarsling,
} from "../../convex/beaconRules";
import type { Synligbeacon } from "../../convex/beacons";
import { klokken } from "../lib/visning";
import { Ark } from "./Ark";
import { meter, type Omraade, type Punkt } from "./beaconomraade";
import { useHandling } from "./useHandling";

/**
 * Beacons, som en admin styrer dem: fanen i Admin og arkene på kortet.
 *
 * Kun admins kan oprette og slukke, og det er serveren, der håndhæver det.
 */

/** Fanen i Admin. Her står beaconen altid dér, hvor man selv er. */
export function Beacons({ channelId }: { channelId: Id<"kanaler"> | undefined }) {
  const beacons = useQuery(
    api.beacons.getBeacons,
    channelId === undefined ? {} : { channelId },
  );
  const deaktiver = useMutation(api.beacons.deaktiverBeacon);
  const { arbejder, koer, besked } = useHandling();

  return (
    <>
      <div className="arkgruppe adminform">
        <h3>Ny beacon her</h3>
        <p className="hjaelp">
          Kalder folk hen, hvor du står. Skal den stå et andet sted, så sæt den på
          kortet.
        </p>
        <Beaconform channelId={channelId} findSted={findPosition} />
      </div>

      <div className="arkgruppe">
        <h3>Aktive beacons</h3>
        {beacons === undefined ? (
          <p className="midtstillet">Henter …</p>
        ) : beacons.length === 0 ? (
          <p className="hjaelp">Ingen aktive beacons.</p>
        ) : (
          <div className="adminliste">
            {beacons.map((beacon) => (
              <div key={beacon._id} className="adminraekke">
                <span className="adminnavn">
                  📍 {beacon.title ?? beacon.venue ?? "Beacon"}
                  <span className="hjaelp"> · {klokken(beacon.createdAt)}</span>
                </span>
                <button
                  className="knap fare"
                  disabled={arbejder}
                  onClick={() =>
                    void koer("deaktiverBeacon", async () => {
                      await deaktiver({ beaconId: beacon._id });
                      return "Beaconen er slukket.";
                    })
                  }
                >
                  Sluk
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {besked}
    </>
  );
}

/** Felterne til en ny beacon. `findSted` siger, hvor den skal stå. */
export function Beaconform({
  channelId,
  findSted,
  radius,
  onSat,
}: {
  channelId: Id<"kanaler"> | undefined;
  findSted: () => Promise<Punkt | Omraade>;
  /** Området, hvis der er valgt et på kortet. */
  radius?: number;
  /** Får svaret, når den er tændt. Uden den står svaret under knappen. */
  onSat?: (svar: string) => void;
}) {
  const opret = useMutation(api.beacons.opretBeacon);
  const { arbejder, koer, besked } = useHandling();
  const [sted, setSted] = useState("");
  const [beskedtekst, setBeskedtekst] = useState("");
  const [kunNaer, setKunNaer] = useState(false);

  return (
    <>
      <input
        className="felt"
        value={sted}
        placeholder="Sted, fx Ballade"
        onChange={(event) => setSted(event.target.value)}
      />
      <input
        className="felt"
        value={beskedtekst}
        placeholder="Besked (valgfri)"
        onChange={(event) => setBeskedtekst(event.target.value)}
      />

      <h3>Hvem skal have den?</h3>
      <div className="chips">
        <button
          className="chip"
          aria-pressed={!kunNaer}
          onClick={() => setKunNaer(false)}
        >
          Alle, der er ude
        </button>
        <button
          className="chip"
          aria-pressed={kunNaer}
          onClick={() => setKunNaer(true)}
        >
          {radius === undefined
            ? `Kun inden for ${meter(BEACON_RADIUS_M)}`
            : `Kun i cirklen (${meter(radius)})`}
        </button>
      </div>
      {kunNaer && (
        <p className="hjaelp">
          Kun dem, hvis telefon har delt sin position den seneste time.
          {radius !== undefined &&
            radius < 200 &&
            " En lille cirkel kan springe folk over, fordi positionen ikke altid er præcis."}
        </p>
      )}
      <button
        className="knap primaer"
        disabled={arbejder}
        onClick={() =>
          void koer("opretBeacon", async () => {
            const svar = await opret({
              ...(await findSted()),
              kunNaer,
              ...(sted.trim().length > 0
                ? { title: sted.trim(), venue: sted.trim() }
                : {}),
              ...(beskedtekst.trim().length > 0 ? { message: beskedtekst.trim() } : {}),
              ...(channelId !== undefined ? { channelId } : {}),
            });
            setSted("");
            setBeskedtekst("");
            const tekst = beaconSvar(svar, kunNaer);
            onSat?.(tekst);
            return tekst;
          })
        }
      >
        Aktivér beacon
      </button>
      <p className="hjaelp">
        Den er tændt i en halv time og siger noget nyt hvert femte minut. Går nogen ud
        imens, får de den også.
      </p>
      {besked}
    </>
  );
}

/** Det, man ser, når man trykker på en beacon på kortet. */
export function Beaconvisning({
  beacon,
  erAdmin,
  onLuk,
}: {
  beacon: Synligbeacon;
  erAdmin: boolean;
  onLuk: () => void;
}) {
  const deaktiver = useMutation(api.beacons.deaktiverBeacon);
  const { arbejder, koer, besked } = useHandling();

  return (
    <Ark titel={`🚨 ${beacon.title ?? "Stress Beacon"}`} onLuk={onLuk}>
      <div className="arkgruppe adminform">
        <p>{beaconVarsling(beacon.opretterNavn, beacon.message, beacon.title).tekst}</p>
        <p className="hjaelp">
          Tændt kl. {klokken(beacon.createdAt)} · slukker kl. {klokken(beaconSlutter(beacon))}
        </p>
        <p className="hjaelp">
          Er du inden for {meter(beacon.radius ?? BEACON_TILSTEDE_M)}, mens kortet er
          åbent, får du mærket Stressramt.
        </p>
        {erAdmin && (
          <button
            className="knap fare"
            disabled={arbejder}
            onClick={() =>
              void koer("deaktiverBeacon", async () => {
                await deaktiver({ beaconId: beacon._id });
                onLuk();
                return "Beaconen er slukket.";
              })
            }
          >
            Sluk beaconen
          </button>
        )}
        {besked}
      </div>
    </Ark>
  );
}

/** Hvem fik den? Et "aktiv" alene sagde ikke, om nogen hørte den. */
function beaconSvar(
  { naaet, udenPush }: { naaet: number; udenPush: number },
  kunNaer: boolean,
): string {
  if (naaet + udenPush === 0) {
    return kunNaer
      ? "Beaconen er tændt. Ingen i nærheden endnu, men kommer nogen tættere på, får de den."
      : "Beaconen er tændt. Ingen andre er ude endnu, men går nogen ud, får de den.";
  }
  const andre =
    udenPush === 0
      ? ""
      : ` ${udenPush} har ikke notifikationer slået til og ser den i appen.`;
  return `Beaconen er tændt. ${naaet} får besked på telefonen nu.${andre}`;
}

/**
 * Hvor telefonen er lige nu, til at sætte en beacon.
 *
 * Først præcist, så groft. GPS'en når tit ikke igennem inde på en bar, og et
 * punkt nogle meter ved siden af er bedre end ingen beacon.
 */
async function findPosition(): Promise<Punkt> {
  const spoerg = (noejagtig: boolean) =>
    new Promise<Punkt>((klar, fejl) =>
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => klar({ lat: coords.latitude, lng: coords.longitude }),
        fejl,
        { enableHighAccuracy: noejagtig, maximumAge: 30_000, timeout: 10_000 },
      ),
    );

  try {
    return await spoerg(true);
  } catch {
    try {
      return await spoerg(false);
    } catch (fejl) {
      throw new ConvexError({
        code: "INGEN_POSITION",
        message:
          (fejl as GeolocationPositionError).code === 1
            ? "Appen må ikke se din position. Giv den lov i telefonens indstillinger, og prøv igen."
            : "Telefonen kan ikke finde din position lige nu. Prøv igen ved et vindue eller udenfor.",
      });
    }
  }
}
