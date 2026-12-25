import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useAction, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { PROFILBILLEDE_SIDE } from "../../convex/profilbilledeRules";
import { fejltekst } from "../lib/visning";
import { useProfilbillede } from "./profilbilleder";
import { helt, klem, side, ZOOM_MAKS, type Maal, type Udsnit } from "./udsnit";

/**
 * Ens eget profilbillede: tag et, eller vælg et, og træk det på plads.
 *
 * Gemmes med det samme og venter ikke på "Gem", for man har lige trykket
 * "Brug billedet".
 *
 * Det tegnes om på telefonen, før det sendes. Så fylder det næsten ingenting, og
 * det, kameraet har skrevet i filen, blandt andet hvor det er taget, er væk.
 */
export function Billedvaelger({ userId }: { userId: string }) {
  const harBillede = useProfilbillede(userId) !== undefined;
  const gem = useAction(api.profilbilleder.gemProfilbillede);
  const fjern = useMutation(api.profilbilleder.fjernProfilbillede);

  const kamera = useRef<HTMLInputElement>(null);
  const rulle = useRef<HTMLInputElement>(null);
  const [foto, setFoto] = useState<HTMLImageElement | undefined>();
  const [arbejder, setArbejder] = useState(false);
  const [fejl, setFejl] = useState<string | undefined>();

  // Slipper filen igen. Et billede fra kameraet kan fylde mange megabyte.
  useEffect(
    () => () => {
      if (foto !== undefined) URL.revokeObjectURL(foto.src);
    },
    [foto],
  );

  const aabn = async (fil: File | undefined) => {
    if (fil === undefined) return;
    setFejl(undefined);
    const billede = new Image();
    billede.src = URL.createObjectURL(fil);
    try {
      await billede.decode();
      setFoto(billede);
    } catch {
      URL.revokeObjectURL(billede.src);
      setFejl("Billedet kunne ikke åbnes. Prøv et andet.");
    }
  };

  const koer = async (handling: () => Promise<unknown>) => {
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

  return (
    <div className="arkgruppe">
      <h3>Billede</h3>
      {foto !== undefined ? (
        <Beskaering
          foto={foto}
          arbejder={arbejder}
          onAnnuller={() => setFoto(undefined)}
          onBrug={(udsnit) =>
            void koer(async () => {
              await gem({ billede: await tegnUdsnit(foto, udsnit) });
              setFoto(undefined);
            })
          }
        />
      ) : (
        <>
          <button className="knap" onClick={() => kamera.current?.click()}>
            Tag et billede
          </button>
          <button className="knap" onClick={() => rulle.current?.click()}>
            Vælg fra kamerarullen
          </button>
          {harBillede && (
            <button
              className="knap"
              data-tik
              disabled={arbejder}
              onClick={() => void koer(() => fjern({}))}
            >
              Fjern billedet
            </button>
          )}
          <p className="hjaelp">
            {harBillede
              ? "Fjerner du det, er det din emoji og farve, de andre ser."
              : "Uden et billede er det din emoji og farve, de andre ser."}
          </p>
        </>
      )}
      {fejl !== undefined && (
        <p className="fejl" role="alert">
          {fejl}
        </p>
      )}

      {/* To felter, fordi `capture` går uden om kamerarullen. */}
      {[kamera, rulle].map((felt) => (
        <input
          key={felt === kamera ? "kamera" : "rulle"}
          ref={felt}
          type="file"
          accept="image/*"
          capture={felt === kamera ? "user" : undefined}
          hidden
          onChange={(event) => {
            void aabn(event.target.files?.[0]);
            // Så det samme billede kan vælges igen.
            event.target.value = "";
          }}
        />
      ))}
    </div>
  );
}

function Beskaering({
  foto,
  arbejder,
  onBrug,
  onAnnuller,
}: {
  foto: HTMLImageElement;
  arbejder: boolean;
  onBrug: (udsnit: Udsnit) => void;
  onAnnuller: () => void;
}) {
  const maal: Maal = { bredde: foto.naturalWidth, hoejde: foto.naturalHeight };
  const [udsnit, setUdsnit] = useState(() => helt(maal));
  const fingre = useRef(new Map<number, { x: number; y: number }>());

  const s = side(maal, udsnit.zoom);
  const procent = (v: number) => `${(v / s) * 100}%`;

  const slip = (event: PointerEvent) => fingre.current.delete(event.pointerId);

  /** Én finger flytter. To fingre zoomer. */
  const flyt = (event: PointerEvent<HTMLDivElement>) => {
    const foer = fingre.current.get(event.pointerId);
    if (foer === undefined) return;
    const nu = { x: event.clientX, y: event.clientY };
    const anden = [...fingre.current].find(([id]) => id !== event.pointerId)?.[1];
    fingre.current.set(event.pointerId, nu);

    if (anden !== undefined) {
      const spredt = (p: { x: number; y: number }) =>
        Math.max(Math.hypot(p.x - anden.x, p.y - anden.y), 1);
      const gange = spredt(nu) / spredt(foer);
      setUdsnit((u) => klem(maal, { ...u, zoom: u.zoom * gange }));
      return;
    }
    const bredde = event.currentTarget.clientWidth;
    setUdsnit((u) => {
      const pixel = side(maal, u.zoom) / bredde;
      return klem(maal, {
        ...u,
        x: u.x - (nu.x - foer.x) * pixel,
        y: u.y - (nu.y - foer.y) * pixel,
      });
    });
  };

  return (
    <>
      <div
        className="beskaering"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          fingre.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        }}
        onPointerMove={flyt}
        onPointerUp={slip}
        onPointerCancel={slip}
      >
        <img
          src={foto.src}
          alt="Det valgte billede"
          draggable={false}
          style={{
            width: procent(maal.bredde),
            height: procent(maal.hoejde),
            left: procent(s / 2 - udsnit.x),
            top: procent(s / 2 - udsnit.y),
          }}
        />
      </div>
      <p className="hjaelp">Træk i billedet, og zoom med skyderen.</p>
      <input
        className="zoom"
        type="range"
        min={1}
        max={ZOOM_MAKS}
        step={0.01}
        value={udsnit.zoom}
        aria-label="Zoom"
        onChange={(event) => {
          const zoom = Number(event.target.value);
          setUdsnit((u) => klem(maal, { ...u, zoom }));
        }}
      />
      <button
        className="knap primaer"
        data-tik
        disabled={arbejder}
        onClick={() => onBrug(udsnit)}
      >
        {arbejder ? "Gemmer …" : "Brug billedet"}
      </button>
      <button className="knap" disabled={arbejder} onClick={onAnnuller}>
        Annullér
      </button>
    </>
  );
}

async function tegnUdsnit(foto: HTMLImageElement, udsnit: Udsnit): Promise<ArrayBuffer> {
  const laerred = document.createElement("canvas");
  laerred.width = laerred.height = PROFILBILLEDE_SIDE;
  const pen = laerred.getContext("2d");
  const s = side({ bredde: foto.naturalWidth, hoejde: foto.naturalHeight }, udsnit.zoom);
  if (pen !== null) {
    // En JPEG kan ikke være gennemsigtig. Uden bund bliver det gennemsigtige sort.
    pen.fillStyle = "white";
    pen.fillRect(0, 0, laerred.width, laerred.height);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(
      foto,
      udsnit.x - s / 2,
      udsnit.y - s / 2,
      s,
      s,
      0,
      0,
      laerred.width,
      laerred.height,
    );
  }
  const fil = await new Promise<Blob | null>((klar) =>
    laerred.toBlob(klar, "image/jpeg", 0.85),
  );
  if (pen === null || fil === null) throw new Error("billede");
  return await fil.arrayBuffer();
}
