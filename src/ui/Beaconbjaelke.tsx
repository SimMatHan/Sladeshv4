import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { beaconVarsling } from "../../convex/beaconRules";
import { useLukkede } from "./useLukkede";

/**
 * En aktiv beacon, i toppen af appen.
 *
 * Mange har ikke slået notifikationer til, og en beacon lå kun på kortet. Så den,
 * der ikke tilfældigvis åbnede det, opdagede den aldrig.
 */
export function Beaconbjaelke({
  channelId,
  onVis,
}: {
  channelId: Id<"kanaler">;
  onVis: (beaconId: string) => void;
}) {
  const beacons = useQuery(api.beacons.getBeacons, { channelId });
  const [lukkede, luk] = useLukkede("lukkedeBeacons");

  return (beacons ?? [])
    .filter((beacon) => !lukkede.includes(beacon._id))
    .map((beacon) => (
      <div key={beacon._id} className="broadcast beaconbjaelke" role="status">
        <button className="broadcastindhold" data-tik onClick={() => onVis(beacon._id)}>
          <span className="broadcasttitel">🚨 Stress Beacon</span>
          <span className="broadcasttekst">
            {beaconVarsling(beacon.opretterNavn, beacon.message, beacon.title).tekst}
          </span>
          <span className="beaconvis">Vis på kortet</span>
        </button>
        <button
          className="broadcastluk"
          aria-label="Luk beskeden"
          onClick={() => luk(beacon._id)}
        >
          ×
        </button>
      </div>
    ));
}
