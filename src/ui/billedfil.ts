/**
 * Et billede fra kameraet eller kamerarullen, gjort klar til at sende.
 *
 * Det tegnes altid om på telefonen. Så fylder det næsten ingenting, og det,
 * kameraet har skrevet i filen, blandt andet hvor det er taget, er væk.
 */

/** Kaster, hvis filen ikke er et billede. `src` skal slippes igen af kalderen. */
export async function aabnBillede(fil: File): Promise<HTMLImageElement> {
  const billede = new Image();
  billede.src = URL.createObjectURL(fil);
  try {
    await billede.decode();
    return billede;
  } catch (fejl) {
    URL.revokeObjectURL(billede.src);
    throw fejl;
  }
}

export type Rude = { x: number; y: number; bredde: number; hoejde: number };

/** `rude` er den del af fotoet, der skal med. Uden den er det hele. */
export async function tegnJpeg(
  foto: HTMLImageElement,
  bredde: number,
  hoejde: number,
  rude: Rude = { x: 0, y: 0, bredde: foto.naturalWidth, hoejde: foto.naturalHeight },
): Promise<ArrayBuffer> {
  const laerred = document.createElement("canvas");
  laerred.width = bredde;
  laerred.height = hoejde;
  const pen = laerred.getContext("2d");
  if (pen !== null) {
    // En JPEG kan ikke være gennemsigtig. Uden bund bliver det gennemsigtige sort.
    pen.fillStyle = "white";
    pen.fillRect(0, 0, bredde, hoejde);
    pen.imageSmoothingQuality = "high";
    pen.drawImage(
      foto,
      rude.x,
      rude.y,
      rude.bredde,
      rude.hoejde,
      0,
      0,
      bredde,
      hoejde,
    );
  }
  const fil = await new Promise<Blob | null>((klar) =>
    laerred.toBlob(klar, "image/jpeg", 0.85),
  );
  if (pen === null || fil === null) throw new Error("billede");
  return await fil.arrayBuffer();
}
