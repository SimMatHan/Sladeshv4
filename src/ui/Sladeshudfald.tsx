import { useEffect, useMemo, useState } from "react";
import { useQueries, type RequestForQueries } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import {
  erAfsluttetStatus,
  sladeshUdfaldVarsling,
} from "../../convex/sladeshRules";
import { dunk } from "./haptik";
import { LukIkon } from "./Ikoner";
import { Ur } from "./Ur";

/**
 * Afsenderens side af en Sladesh: ventetiden, og hvordan det gik.
 *
 * Bjælken "Venter på at …" forsvandt bare, når udfordringen var afgjort.
 * Svaret kom kun som push, så havde man ikke slået dem til, fik man det
 * aldrig. Nu bliver den stående samme sted og siger det.
 *
 * ## Udfaldet læses af MODTAGERENS historik
 *
 * `getActiveSladeshForUser` holder op med at svare i det sekund, en Sladesh
 * er afgjort. Historikken har den derimod med status, og den er åben for
 * afsenderen i forvejen. Så husker vi, hvem den var til, og slår den op dér.
 *
 * Det huskes på telefonen og ikke kun i hukommelsen: fristen er en halv time,
 * og de færreste sidder med appen åben så længe.
 */

const NOEGLE = "sladesh:afsendt:";

/** Et udfald fra i går er ikke en nyhed. */
const HOLDBARHED_MS = 12 * 60 * 60 * 1000;

/** Modtagerens nyeste. Der kan højst være kommet få til siden. */
const HISTORIK_GRAENSE = 5;

type Afsendt = {
  id: string;
  modtagerId: Id<"users">;
  navn: string;
  sendtAt: number;
};

export function Sladeshudfald({
  minUserId,
  aktiv,
  onVaelgPerson,
}: {
  minUserId: Id<"users">;
  aktiv: Doc<"sladeshChallenges"> | null | undefined;
  onVaelgPerson: (userId: Id<"users">) => void;
}) {
  const [husket, setHusket] = useState(() => laes(minUserId));
  const venter =
    aktiv !== undefined && aktiv !== null && aktiv.senderId === minUserId
      ? aktiv
      : undefined;

  // Sat under tegningen og ikke i en effekt: så er der ikke et billede, hvor
  // den nye udfordring er væk, og den gamle stadig huskes.
  if (venter !== undefined && husket?.id !== venter._id) {
    setHusket({
      id: venter._id,
      modtagerId: venter.recipientId,
      navn: venter.recipientName,
      sendtAt: venter.createdAt,
    });
  }
  useEffect(() => gem(minUserId, husket), [minUserId, husket]);

  // `aktiv === undefined` er "henter". Den må ikke læses som "afgjort".
  const erVaek = aktiv !== undefined && venter === undefined;
  const modtagerId = erVaek ? husket?.modtagerId : undefined;

  /*
   * `useQueries` og ikke `useQuery`: den giver en fejl TILBAGE i stedet for at
   * kaste den. Har modtageren forladt Kanalen, afviser serveren opslaget, og
   * fordi id'et er gemt på telefonen, ville appen gå ned ved hver åbning.
   */
  const opslag = useMemo(
    (): RequestForQueries =>
      modtagerId === undefined
        ? {}
        : {
            historik: {
              query: api.sladesh.getSladeshHistorik,
              args: { userId: modtagerId, limit: HISTORIK_GRAENSE },
            },
          },
    [modtagerId],
  );
  const svar: unknown = useQueries(opslag).historik;
  const raekke = Array.isArray(svar)
    ? (svar as Historikraekke[]).find((r) => r.challengeId === husket?.id)
    : undefined;
  const status = raekke?.status;
  const afgjort =
    status !== undefined && erAfsluttetStatus(status) ? status : undefined;

  useEffect(() => {
    if (afgjort !== undefined) dunk();
  }, [afgjort]);

  if (venter !== undefined) {
    return (
      <div className="venterbjaelke">
        🍺 Venter på at {venter.recipientName} gennemfører
        <span className="ur">
          <Ur deadlineAt={venter.deadlineAt} />
        </span>
      </div>
    );
  }

  if (husket === undefined || afgjort === undefined) return null;

  const klaret = afgjort === "completed";
  return (
    <div
      className={klaret ? "udfaldsbjaelke klaret" : "udfaldsbjaelke"}
      role="status"
    >
      {/* Hele teksten er knappen. Beviserne står på modtagerens kort. */}
      <button
        className="udfaldstekst"
        onClick={() => {
          setHusket(undefined);
          onVaelgPerson(husket.modtagerId);
        }}
      >
        <span className="udfaldsemoji" aria-hidden="true">
          {klaret ? "🍺" : afgjort === "failed" ? "🏳️" : "⏳"}
        </span>
        <span>
          {/* Samme sætning som i push-beskeden, fra samme sted. */}
          <strong>
            {sladeshUdfaldVarsling(
              husket.navn,
              klaret ? "completed" : afgjort === "failed" ? "failed" : "expired",
            ).tekst}
          </strong>
          <span className="hjaelp">
            {klaret ? "Se beviserne" : `Se ${husket.navn}`}
          </span>
        </span>
      </button>
      <button
        className="udfaldluk"
        aria-label="Luk"
        onClick={() => setHusket(undefined)}
      >
        <LukIkon />
      </button>
    </div>
  );
}

type Historikraekke = {
  challengeId: string;
  status: Doc<"sladeshChallenges">["status"];
};

/*
 * `localStorage` kaster i private vinduer. Så huskes udfaldet kun, mens appen
 * er åben, og det er bedre end at gå ned.
 */
function laes(minUserId: string): Afsendt | undefined {
  try {
    const raa = localStorage.getItem(NOEGLE + minUserId);
    if (raa === null) return undefined;
    const afsendt = JSON.parse(raa) as Afsendt;
    return Date.now() - afsendt.sendtAt < HOLDBARHED_MS ? afsendt : undefined;
  } catch {
    return undefined;
  }
}

function gem(minUserId: string, afsendt: Afsendt | undefined): void {
  try {
    if (afsendt === undefined) localStorage.removeItem(NOEGLE + minUserId);
    else localStorage.setItem(NOEGLE + minUserId, JSON.stringify(afsendt));
  } catch {
    // Se ovenfor.
  }
}
