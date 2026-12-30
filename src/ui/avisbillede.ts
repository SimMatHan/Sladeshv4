import type { Artikel, Avis } from "./avisregler";

/**
 * Forsiden som billede, til at sende i gruppechatten.
 *
 * Tegnet i hånden på et lærred. At fotografere siden ville kræve en pakke,
 * og Safari nægter at gemme et lærred, der har tegnet HTML.
 *
 * Farverne læses af de samme tokens som siden, så de to ikke driver fra
 * hinanden. Målene er billedets egne og har intet med skærmen at gøre.
 */

/** 4:5 fylder mest i både en chat og et opslag. */
const BREDDE = 1080;
const HOEJDE = 1350;
const KANT = 64;
const INDRE = BREDDE - KANT * 2;
const SPALTELUFT = 44;
const SPALTE = (INDRE - SPALTELUFT) / 2;
const SERIF = `Georgia, "Times New Roman", serif`;

export type Hoved = { navn: string; dato: string; tal: string };

export async function tegnAvis(
  avis: Avis,
  hoved: Hoved,
  /** Aftenens billede eller profilbilledet af den på forsiden, hvis der er et. */
  fotoUrl: string | undefined,
  /** Linjen under det. Uden den er det avisens egen. */
  fotolinje?: string,
): Promise<Blob | null> {
  const foto = fotoUrl === undefined ? undefined : await hentFoto(fotoUrl);

  const laerred = document.createElement("canvas");
  laerred.width = BREDDE;
  laerred.height = HOEJDE;
  const pen = laerred.getContext("2d");
  if (pen === null) return null;

  const stil = getComputedStyle(document.documentElement);
  const papir = stil.getPropertyValue("--avis-papir").trim();
  const blaek = stil.getPropertyValue("--avis-blaek").trim();
  const raster = stil.getPropertyValue("--avis-raster").trim();

  const skrift = (px: number, vaegt = 400) => {
    pen.font = `${vaegt} ${px}px ${SERIF}`;
  };
  const streg = (y: number, tykkelse: number) =>
    pen.fillRect(KANT, y, INDRE, tykkelse);

  /** Skriver ombrudt og giver tilbage, hvor den næste linje skal stå. */
  const skriv = (tekst: string, x: number, y: number, bredde: number, linje: number) => {
    for (const del of ombryd(pen, tekst, bredde)) {
      pen.fillText(del, x, y);
      y += linje;
    }
    return y;
  };

  pen.fillStyle = papir;
  pen.fillRect(0, 0, BREDDE, HOEJDE);
  pen.fillStyle = blaek;
  pen.textBaseline = "top";

  // Hovedet
  pen.textAlign = "center";
  let px = 112;
  do skrift((px -= 4), 700);
  while (pen.measureText(hoved.navn).width > INDRE);
  pen.fillText(hoved.navn, BREDDE / 2, 56 + (108 - px) / 2);
  streg(190, 8);
  streg(204, 2);
  skrift(28);
  pen.textAlign = "left";
  pen.fillText(hoved.dato, KANT, 220);
  pen.textAlign = "right";
  pen.fillText(hoved.tal, KANT + INDRE, 220);
  pen.textAlign = "left";
  streg(264, 2);

  // Overskriften: så stor, som to linjer tillader.
  const overskrift = avis.overskrift.toLocaleUpperCase("da-DK");
  px = 136;
  let linjer: string[];
  do {
    skrift((px -= 4), 700);
    linjer = ombryd(pen, overskrift, INDRE);
  } while (px > 60 && (linjer.length > 2 || linjer.some((l) => pen.measureText(l).width > INDRE)));
  let y = 300;
  for (const linje of linjer) {
    pen.fillText(linje, KANT, y);
    y += px * 1.02;
  }
  skrift(38);
  y = skriv(avis.manchet, KANT, y + 18, INDRE, 48) + 28;

  // Billedet til venstre, historierne til højre
  // Bunden er optaget af vejret, og billedet fylder resten af sin spalte.
  const bund = HOEJDE - 196;
  // Kom billedet ikke, er det emojien, og så skal der ikke stå, hvem der tog det.
  skrift(24);
  const fotolinjer = ombryd(
    pen,
    (foto === undefined ? undefined : fotolinje) ?? avis.billede.tekst,
    SPALTE,
  );
  const billedhoejde = bund - y - 20 - fotolinjer.length * 30;
  tegnFoto(
    pen,
    foto ?? avis.billede.emoji ?? avis.billede.navn.charAt(0),
    KANT,
    y,
    SPALTE,
    billedhoejde,
    raster,
  );
  pen.fillStyle = blaek;
  skrift(24);
  fotolinjer.forEach((linje, i) =>
    pen.fillText(linje, KANT, y + billedhoejde + 12 + i * 30),
  );

  const historie = ({ titel, tekst }: Artikel, x: number, top: number) => {
    skrift(32, 700);
    pen.fillText(titel, x, top);
    skrift(29);
    return skriv(tekst, x, top + 42, SPALTE, 37) + 26;
  };
  const hoejre = KANT + SPALTE + SPALTELUFT;
  let yHoejre = y;
  // En historie, der ikke er plads til, udgår.
  for (const artikel of avis.artikler) {
    skrift(29);
    const plads = 42 + ombryd(pen, artikel.tekst, SPALTE).length * 37;
    if (yHoejre + plads <= bund) yHoejre = historie(artikel, hoejre, yHoejre);
  }

  // Bunden
  streg(HOEJDE - 176, 2);
  historie({ titel: "Vejret", tekst: avis.vejret }, KANT, HOEJDE - 158);
  historie({ titel: "Rubrikannonce", tekst: avis.annonce }, hoejre, HOEJDE - 158);

  return new Promise((klar) => laerred.toBlob(klar, "image/png"));
}

/**
 * Uden om browserens gemte kopi. Den er hentet af et almindeligt `<img>`, og et
 * lærred, der har tegnet sådan et, kan ikke gemmes som fil.
 *
 * Lykkes det ikke, står emojien på forsiden. Avisen skal kunne deles alligevel.
 */
async function hentFoto(url: string): Promise<ImageBitmap | undefined> {
  try {
    const svar = await fetch(url, { cache: "no-store" });
    return svar.ok ? await createImageBitmap(await svar.blob()) : undefined;
  } catch {
    return undefined;
  }
}

/** Billedet eller emojien som avisfoto: gråtoner på et punktraster. */
function tegnFoto(
  pen: CanvasRenderingContext2D,
  motiv: string | ImageBitmap,
  x: number,
  y: number,
  b: number,
  h: number,
  raster: string,
) {
  pen.save();
  pen.beginPath();
  pen.rect(x, y, b, h);
  pen.clip();
  pen.fillStyle = raster;
  for (let py = 0; py <= h; py += 12) {
    for (let px = 0; px <= b; px += 12) {
      pen.beginPath();
      // Punkterne vokser nedad, som skygge i et trykt billede.
      pen.arc(x + px, y + py, 2 + (py / h) * 4, 0, Math.PI * 2);
      pen.fill();
    }
  }
  if (typeof motiv === "string") {
    pen.font = `250px ${SERIF}`;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText(motiv, x + b / 2, y + h / 2 + 12);
  } else {
    // Fylder feltet. Ganget ned i punkterne, så det ser trykt ud.
    const skala = Math.max(b / motiv.width, h / motiv.height);
    const [fb, fh] = [motiv.width * skala, motiv.height * skala];
    pen.globalCompositeOperation = "multiply";
    pen.drawImage(motiv, x + (b - fb) / 2, y + (h - fh) / 2, fb, fh);
  }
  pen.restore();

  // `ctx.filter` findes ikke i ældre Safari, så gråtonerne regnes her.
  // Hvidt i billedet er papirets farve og ikke hvidt.
  const felt = pen.getImageData(x, y, b, h);
  const [pr, pg, pb] = pen.getImageData(0, 0, 1, 1).data;
  const lysest = graa(pr, pg, pb);
  for (let i = 0; i < felt.data.length; i += 4) {
    const styrke =
      graa(felt.data[i], felt.data[i + 1], felt.data[i + 2]) / lysest;
    felt.data[i] = pr * styrke;
    felt.data[i + 1] = pg * styrke;
    felt.data[i + 2] = pb * styrke;
  }
  pen.putImageData(felt, x, y);
}

const graa = (r: number, g: number, b: number) =>
  0.3 * r + 0.59 * g + 0.11 * b;

function ombryd(
  pen: CanvasRenderingContext2D,
  tekst: string,
  bredde: number,
): string[] {
  const linjer: string[] = [];
  let linje = "";
  for (const ord of tekst.split(" ")) {
    const proeve = linje === "" ? ord : `${linje} ${ord}`;
    if (linje !== "" && pen.measureText(proeve).width > bredde) {
      linjer.push(linje);
      linje = ord;
    } else linje = proeve;
  }
  return [...linjer, linje];
}
