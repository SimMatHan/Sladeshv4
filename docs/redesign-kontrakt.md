# Kontrakt for redesign af UI

Denne fil er skrevet til et værktøj, der skal lave appens UI om — og til
mennesker, der skal vurdere resultatet bagefter.

Baggrunden er, at appen netop er migreret fra Firebase til Convex. Alt
forretningslogik ligger nu på serveren i `convex/`, og hele frontenden er ren
præsentation. Det gør et redesign billigt: skærmene kan skiftes ud, uden at
noget går i stykker — så længe reglerne herunder holdes.

---

## 1. Hvad der må ændres

**Må ændres frit:**

- `src/ui/**` — alle komponenter
- `src/index.css` — al styling
- `index.html` — kun `<title>`, meta-farver og skrifttyper

**Må IKKE ændres. Ikke i nogen form, heller ikke "kun lige":**

| Sti | Hvorfor |
|---|---|
| `convex/**` | Schemaet og funktionerne. 32 migrerede brugeres data ligger i dette schema |
| `src/contexts/AuthContext.tsx` | Firebase Auth-flowet |
| `src/hooks/useFirebaseAuthForConvex.ts` | Broen Firebase-token → Convex. Svær at fejlsøge, nem at bryde |
| `src/lib/**` | Optimistiske opdateringer, snapshot-cache, service worker, visning |
| `src/main.tsx` | Opsætningen af Convex-klienten |
| `scripts/**` | Migrering, datarevision, katalog, smoke-test |
| `package.json` | Se afsnit 2 |

**Ændres en fil på forbudslisten, er leverancen forkert** — også selvom
resultatet ser rigtigt ud i browseren.

**Bevidst undtagelse:** rigtige push-notifikationer (2026) krævede at bryde
denne grænse — en ny tabel i schemaet, nye Convex-funktioner, service
workerens `push`-handler, og npm-pakken `web-push` (kun i en Convex
"use node"-action, aldrig i klientbundlet). Det var et eksplicit,
efterspurgt skifte i scope, ikke en glidning under et redesign — se
docs/notifikationer.md. Grænserne herover gælder fortsat for alt andet.

**Bevidst undtagelse 2:** størrelserne (Lille · Mellem · Stor) er fjernet
fra logningen efter eksplicit ønske. Én genstand tæller én. Det krævede
`convex/constants.ts` og `convex/drinkLogs.ts`, fordi størrelsen var en
del af MODELLEN og ikke af skærmen — den blev ganget på både point,
stilling og promille.

Det er gjort på den ene måde, der ikke rører de 32 migrerede brugeres
data: `sizeMultiplier` gemmes på hver enkelt logrække og læses derfra ved
optælling, ikke slås op i en tabel. Nye logninger skriver ingen
størrelsesfelter; gamle rækker bliver ved med at tælle med deres egen
vægt. **Der er ingen migrering, og ingen historiske tal ændrer sig.**
Felterne i `schema.ts` er derfor bevaret — de skal stadig kunne læses, og
`removeDrink` bruger stadig en negativ `sizeMultiplier` som fortegn på
sin modpost.

**Bevidst undtagelse 3:** kortets fliser er skiftet fra OpenStreetMaps
egne til CARTOs gråtone-basemaps, så kortet følger appens tema. Det
krævede én linje i `scripts/sw-skabelon.js`, som cacher fliser på
VÆRTSNAVN. Uden den ville fliserne falde igennem til "alt andet udefra"
og holde op med at blive gemt — og et kort i en kælder ville blive tomt
igen. Ingen anden logik i service workeren er rørt.

**Bevidst undtagelse 4:** `scripts/revision.ts` er NY og hører ikke til de
scripts, forbudslisten beskytter — den rører hverken migrering, data eller
deployment. Den LÆSER `src/index.css` og `src/**` og skriver ingenting.
Forbudslisten står, fordi de eksisterende scripts kan ødelægge data; et
script, der kun tæller efter, kan ikke. `package.json` fik én linje i
`scripts`, og ingen afhængigheder er tilføjet — afsnit 2 gælder uændret.

**Bevidst undtagelse 5:** bevisbillederne fra Sladesh vises nu, og det
krævede en ny query i `convex/sladesh.ts`. Billederne har ligget i
Convex-storage siden appen blev bygget — to per gennemført Sladesh — og
ingen skærm har vist dem. Ingen tabel, intet felt og ingen mutation er
ændret; queryen LÆSER `sladeshChallenges` gennem et indeks, der allerede
fandtes (`by_recipient_and_created_at`, også ubrugt indtil nu).

Grænsen for hvem der ser billederne er sat i queryen og med vilje snæver:
kun de to parter i udfordringen. Se kommentaren ved `getSladeshHistorik`.

**Bevidst undtagelse 6:** service workeren lytter nu også efter det gamle
sites besked `{ type: "SKIP_WAITING" }`. Det er én linje i
`scripts/sw-skabelon.js`, og den findes udelukkende for cutoveren.

`sladeshapp.dk` bæres i dag af Sladesh2.0, som kører vite-plugin-pwa med
`scope: "/"` og sin worker på `/sw.js` — samme sti som vores. Når domænet
skifter, opdager browseren derfor godt, at scriptet er et andet, og
installerer vores; men vores venter (ingen `skipWaiting` ved `install`), og
en installeret PWA lukkes sjældent helt. Uden denne linje er den eneste vej
videre at bede alle brugere lukke appen HELT — og de, der ikke gør det,
sidder i den gamle app uden at vide det.

Det gamle site har selv et opdateringsforløb, der aktiverer en ventende
worker med netop den besked og derefter genindlæser. Ved at svare på den
lader vi den gamle apps eget forløb lukke os ind ved brugerens næste
opstart.

Ingen anden logik i service workeren er rørt, og `"opdater-nu"` virker
uændret. Linjen kan fjernes igen, når det gamle site er slukket, og alle
har været forbi mindst én gang.

**Bevidst undtagelse 7:** stillingen viser nu Sladesh-tilstand per række —
en igangværende udfordring med sit ur, hvem der har taget en i aften, og
hvem der har brugt sin. Det krævede `convex/scoreboard.ts`,
`convex/sladeshRules.ts` og ét nyt index i `convex/schema.ts`.

Det kunne ikke laves i `src/ui/**` alene, og det er hele grunden til, at
undtagelsen findes: oplysningen står i `sladeshChallenges` og i
`users.lastSladeshSentAt`, og en klient, der selv skulle hente den, ville
enten kræve op til 50 opslag per opdatering af en reaktiv liste eller
udlevere hele Kanalens udfordringshistorik til hver enkelt bruger.

Ingen mutation, intet felt og ingen eksisterende query er ændret.
`ScoreboardRow` har fået ét NYT valgfrit felt (`sladesh`) — valgfrit, fordi
den optimistiske række i `src/lib/optimistisk.ts` og en række malet fra
localStorage-cachen ikke kan kende tilstanden, og "ingen markering" er det
ærlige svar dér. Indekset `by_kanal_and_created_at` er tilføjet frem for at
scanne `by_kanal`, som ville læse hver udfordring Kanalen nogensinde har
haft.

**Bevidst undtagelse 8:** bevisbillederne fra en Sladesh vises nu til hele
Kanalen, MENS udfordringen kører. Ny query `getLiveSladesh` i
`convex/sladesh.ts`.

Det er en udvidelse af den privatlivsgrænse, undtagelse 5 satte snævert, og
den er derfor værd at skrive ned præcist. Arkivet — `getSladeshHistorik` —
er **uændret** og viser stadig kun billeder til de to parter. Kun aktive
udfordringer besvares af den nye query, og en aktiv udfordring lever højst
ti minutter (`SLADESH_TIME_LIMIT_MS`), så den kan ikke vise et eneste
billede taget før udrulningen. Løftet bagud er intakt.

Grænsen står som `erLiveNu` i `convex/sladeshRules.ts` med sine egne prøver,
netop fordi det er en privatlivsgrænse og ikke en visningsdetalje.
Modtageren får det at vide på optagelsesskærmen, før hun trykker på
kameraet — man skal ikke opdage bagefter, hvem der kiggede med.

Skal arkivet nogensinde åbnes, er det en ny beslutning. Den følger ikke af
denne.

**Bevidst undtagelse 9:** bevisbillederne kan nu ses af Kanalen **resten af
drikkedagen**, ikke kun mens udfordringen kører. Det er den nye beslutning,
undtagelse 8 sagde skulle tages for sig, og her er den.

Problemet var konkret: livekortet forsvandt i samme sekund, udfordringen
blev gennemført, så det færdige billede — selve pointen — nåede ingen at se.
Man kan misse et øjeblik, der varer to minutter.

**Publikum er uændret.** Det er de samme kanalfæller, der allerede så
billederne live; `requireCanViewUser` kræver fortsat en delt Kanal. Det, der
ændrer sig, er tiden: fra ti minutter til én aften.

**Arkivet er stadig ikke åbent.** Ældre end i aften er tilbage til de to
parter. Et permanent, kanalbredt fotoarkiv over alle, der nogensinde har
drukket, er en anden slags produkt — billederne er taget med telefonens
kamera i en bar, og der er ansigter og lokaler i baggrunden. Drikkedagen
(10:00 → 10:00) er appens egen grænse og passer på, hvordan folk tænker om
en bytur: den slutter, når man vågner.

Reglen står som `maaSeBeviser` i `convex/sladeshRules.ts` med prøver på hver
kant, af samme grund som `erLiveNu`: det er en privatlivsgrænse, ikke en
visningsdetalje. Teksten på optagelsesskærmen er rettet fra "mens din
Sladesh kører" til "resten af aftenen" — en besked, der lover mindre, end
der sker, er værre end ingen besked.

Ingen mutation, intet felt og intet index er ændret. Kun betingelsen på to
felter i `getSladeshHistorik`.

**Bevidst undtagelse 10:** tre efterspurgte rettelser til Sladesh og
profilen, som alle tre ligger i forretningsreglerne frem for på skærmen:

1. **Fristen er 30 minutter, ikke 10.** `SLADESH_TIME_LIMIT_MS` i
   `convex/sladeshRules.ts`. Ti minutter var arvet fra det gamle repo og
   aldrig prøvet: det er nok ved baren med telefonen i hånden og for lidt
   på et dansegulv. Tallet stod allerede ét sted, og alle tekster regner
   det deraf — se note 2 nedenfor.
2. **Resten af Kanalen får besked, når en Sladesh sendes, går i gang og
   afgøres.** Ny ren funktion `sladeshKanalVarsling` og én helper
   `varslKanalen` i `convex/sladesh.ts`. Det er en KOBLING af push til en
   funktion, der fandtes i forvejen — samme mangel og samme rettelse som
   beacons og Sladesh selv havde, og dermed inden for den oprindelige
   push-undtagelse ovenfor.
3. **Profilen viser den vådeste aften.** Ny ren funktion `bedsteDrikkedag`
   i `convex/drinkRules.ts` og en ny query `getBedsteAften` i
   `convex/drinkLogs.ts`.

**Intet felt, ingen tabel og intet index er tilføjet.** Rekorden regnes af
de logrækker, der allerede ligger der, med samme optællingsregel som
`getKanalHistorik` — nulstillinger springes over, kun drikkevarer tæller,
vægten er `sizeMultiplier ?? 1`. Det er bevidst: et `users.bedsteAften`-felt
ville skulle kunne gå NED igen, når nogen fortryder en logning, og det kan
et maksimum-felt ikke uden at scanne det hele alligevel.

`scripts/logic-test.ts` har fået 28 prøver på de to nye rene funktioner. Den
hører til samme kategori som `scripts/revision.ts` i undtagelse 4 — den
læser og tæller efter, og kan ikke røre data.


**Bevidst undtagelse 11:** en genstand tæller nu i **alle** de Kanaler, man
er med i — ikke kun i den, man havde åben, da man loggede den. Efterspurgt
eksplicit. Det krævede `convex/scoreboard.ts`, `convex/historik.ts` og en
ny ren funktion `kanalensLogninger` i `convex/drinkRules.ts`.

Det er en ændring af LÆSNINGEN, ikke af data. `logDrink` skriver præcis
som før, med den Kanal man loggede i som `channelId`, og ingen række er
ændret eller kopieret. Stillingen læser nu hvert medlems logninger gennem
`by_user_and_timestamp` — samme opslag, som promillen, runnet og
fortrydelsen altid har brugt — så de alle er enige om, hvad "i aften" er.
Historikken læser foreningen af Kanalens egne logninger og medlemmernes,
så et tidligere medlem ikke forsvinder bagud.

**Ingen ny udlevering af data.** En kanalfælle kunne i forvejen se alle ens
logninger på tværs af Kanaler gennem `getDrinkLogsForUser`
(`requireCanViewUser` kræver én delt Kanal). Historikkens dagsvisning
viser nu de samme rækker et andet sted.

Varslingerne er **uændrede**: "X er ude i aften" og milepælene sendes
stadig kun til den Kanal, man loggede i.

**Bevidst undtagelse 12:** aftenens billeder. Efterspurgt eksplicit: ét billede
pr. person pr. aften i gruppernes egne Kanaler, som avisen må bruge. Det krævede
en ny tabel, `stories`, `convex/stories.ts` og et trin i `udgivAviser`.

Billederne slettes kl. 10, rækken og filen, undtagen de højst tre, avisen har
valgt. Det sker også, når der ikke er stof til en avis. Alle i Kanalen kan fjerne
et billede: den, der er på det, skal ikke først overtale den, der tog det. Hvem
der har set et billede, kan kun den se, der har taget det.

---

## 2. Afhængigheder

Appen kører i dag på **fem** runtime-afhængigheder: `convex`, `firebase`,
`leaflet`, `react`, `react-dom`.

Det er et bevidst valg, ikke en mangel. Den tidligere udgave af denne app
havde omkring halvtreds, heraf tredive Radix-pakker, og migrationen fjernede
dem.

**Tilføj ingen npm-pakker.** Ingen komponentbibliotek, ingen
CSS-framework, ingen animationsbibliotek, ingen ikonpakke, ingen router.
Alt kan laves med CSS og React alene, og det er sådan appen er bygget i dag.

Ikoner: brug emoji eller inline SVG, som appen allerede gør.

---

## 3. Styling

Styling er ren CSS i `src/index.css` med semantiske klassenavne på dansk
(`.skal`, `.kort`, `.knap`, `.raekke`, `.ark`). Ingen utility-klasser.

Farver, radier og mål ligger som CSS-variabler i `:root`, ét sted, netop så
appen kan omtemaes uden at røre en komponent. **Brug variablerne — skriv
aldrig en farve direkte i en komponent.** Tilføj gerne nye variabler.

```css
--bund: #0e0f13;            /* sideflade */
--flade: #17191f;           /* kort og felter */
--flade-hvaelvet: #1f222a;  /* hævet flade */
--kant: #2a2e38;

--tekst: #f2f3f5;
--tekst-daempet: #9ba1ad;
--tekst-svag: #6b7280;

--accent: #256b53;          /* flaskegrøn — appikonets farve, et trin lysere i mørk */
--accent-mork: #1b4d3e;
--accent-tekst: #f4f1e9;
--accent-forgrund: #5fbf98; /* accenten som tekst/ikon på nærsort */

--fare: #ef4444;
--medgang: #34d399;
--guld: #fbbf24;
--soelv: #cbd5e1;
--bronze: #d08c60;

--radius: 14px;
--radius-lille: 9px;
--navhoejde: 64px;
--bund-sikker: env(safe-area-inset-bottom, 0px);
--top-sikker: env(safe-area-inset-top, 0px);
```

Der findes et lyst tema under `@media (prefers-color-scheme: light)`. Det skal
blive ved med at virke.

**Mørk er udgangspunktet med vilje:** appen bruges om aftenen, i en bar, på en
telefon, ofte af nogen der har fået et par stykker. Kontrast og
trykflade-størrelse er ikke pynt her.

---

## 4. Navigation

Der er **ingen router**, og der skal ikke være en. To faner og syv ark er
tilstand, ikke adresser.

```
[ Mig                          Kanal ]        ( + )
   │                             │
   ├ Indstillinger               ├ Stilling
   ├ Trofæhylden      (ark)      ├ Chat
   ├ Støt appen       (ark)      ├ Kort
   ├ Hjælp            (ark)      └ Historik
   └ Admin            (ark, kun admins)
```

Fanerne sidder sammen i en pille af glas, og ( + ) står for sig selv til højre.
Fanerne er steder, ( + ) er en handling.

**Hjælp** rummer to faner: hvordan appen virker, og hvad den gemmer om dig
(GDPR og samtykke). Den ligger på Mig, fordi Mig er dér, appen handler om
én selv frem for om Kanalen — og ikke som et segment i Kanal-fanen.

**Støt appen ligger på Mig**, som et kort under mærkerne. Donationer gælder
appen og ikke Kanalen. Den har været et afsnit nederst på Mig, hvor ingen
fandt den, og siden et femte segment i Kanal-fanen, hvor den gjorde striben
trang. Et kort, man kan få øje på, løser begge dele.

Striben har fire segmenter, og fem er loftet: etiketterne skal dele én
telefonbredde.

`( + )` åbner log-arket fra hvor som helst. Kanalvælgeren, personkortet og
Sladesh-overtagelsen er også ark. Ét arkmønster, man lærer én gang:
lukkes ved tryk ved siden af, på krydset, eller med Escape.

Strukturen må gerne forbedres visuelt. Den må ikke laves om til ruter.

---

## 5. Sprog

Appen er dansk, og en række navne er **kanoniske** — de er data, ikke
oversættelig UI-tekst. Skriv dem ordret:

> Kanal · Ballade · Brøndby IF · Den Åbne Kanal · Check In · Sladesh ·
> Stilling · Øl · Cider · Vin · Cocktails · Shots · Andet ·
> Lille · Mellem · Stor

Al brugervendt tekst er på dansk. Komponentnavne og CSS-klasser er også på
dansk — følg det mønster.

Console-logs bruger bracket-præfiks: `[UI]`, `[Admin]`, `[Setup]`, `[Convex]`.

---

## 6. Data

**Opfind aldrig et endpoint.** Frontenden må kun kalde funktionerne herunder,
med præcis disse navne og argumenter. Mangler der noget til en skærm, du vil
bygge — så byg ikke skærmen, og skriv det i stedet i leverancen.

Mønsteret er altid:

```tsx
const data = useQuery(api.modul.funktion, { ...args });   // undefined = henter
const gør = useMutation(api.modul.funktion);
```

`useQuery` returnerer `undefined`, mens den henter — vis en hentetilstand, ikke
et tomt skelet der ligner data. Mutations kaster `ConvexError`; brug
`fejltekst()` fra `src/lib/visning.ts` til at vise fejlen — beskederne er
allerede skrevet på dansk til et menneske.

🔒 = kræver admin. Serveren håndhæver det; at skjule knappen er kosmetik.


### `achievements`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `getDefinitions` | query | `—` | |
| `getAchievementsForUser` | query | `userId: v.optional(v.id("users")), now: v.optional(v.number())` | |
| `getNaesteMilepael` | query | `now: v.optional(v.number())` |  ⚠️ INGEN UI I DAG |
| `indhentAchievements` | mutation | `—` | Kaldes, når appen og hylden åbnes |
| `tildelManuelt` | mutation | `userId: v.id("users"), achievementId: v.string()` | 🔒admin |
| `genberegnForBruger` | mutation | `userId: v.id("users"), now: v.optional(v.number())` | 🔒admin |

### `admin`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `nulstilRunForBruger` | mutation | `userId: v.id("users")` | 🔒admin |
| `nulstilSladeshForBruger` | mutation | `userId: v.id("users")` | 🔒admin |
| `nulstilAchievementsForBruger` | mutation | `userId: v.id("users")` | 🔒admin |
| `setAdmin` | mutation | `userId: v.id("users"), isAdmin: v.boolean()` | 🔒admin |

### `beacons`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `opretBeacon` | mutation | `lat: v.number(), lng: v.number(), title: v.optional(v.string()), venue: v.optional(v.string()), message: v.optional(v.string()), radius: v.optional(v.number()), channelId: v.optional(v.id("kanaler")), kunNaer: v.optional(v.boolean())` | 🔒admin |
| `getBeacons` | query | `channelId: v.optional(v.id("kanaler"))` | |
| `deaktiverBeacon` | mutation | `beaconId: v.id("beacons")` | 🔒admin |

### `broadcasts`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `opretBroadcast` | mutation | `title: v.string(), body: v.string(), channelId: v.optional(v.id("kanaler")), timer: v.optional(v.number())` | 🔒admin |
| `getMineBroadcasts` | query | `now: v.optional(v.number())` | |
| `getAlleBroadcasts` | query | `limit: v.optional(v.number())` | 🔒admin |
| `deaktiverBroadcast` | mutation | `broadcastId: v.id("broadcasts")` | 🔒admin |

### `checkIns`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `checkIn` | mutation | `venue: v.string(), channelId: v.optional(v.id("kanaler")), location: v.optional(v.object({ lat: v.number(), lng: v.number() }))` | UI i Kort.tsx (kun `venue`+`channelId` bruges — `location` sendes af Kortets egen GPS-loop) |
| `checkOut` | mutation | `—` | UI i Kort.tsx |
| `getCheckInsForUser` | query | `userId: v.optional(v.id("users")), limit: v.optional(v.number())` |  ⚠️ INGEN UI I DAG |

### `donations`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `opretDonation` | mutation | `userId: v.id("users"), amount: v.number(), message: v.optional(v.string()), date: v.optional(v.number())` | 🔒admin |
| `getDonorer` | query | `limit: v.optional(v.number())` | |
| `sletDonation` | mutation | `donationId: v.id("donations")` | 🔒admin |

### `drinkLogs`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `logDrink` | mutation | `categoryId: v.string(), variationName: v.string(), channelId: v.optional(v.id("kanaler")), sizeId: v.optional(v.string()), location: v.optional(v.object({ lat: v.number(), lng: v.number() }))` | |
| `removeDrink` | mutation | `logId: v.id("drinkLogs"), now: v.optional(v.number())` | |
| `resetRun` | mutation | `channelId: v.optional(v.id("kanaler"))` | |
| `getDrinkLogsForUser` | query | `userId: v.optional(v.id("users")), limit: v.optional(v.number())` | |

### `drinkVariations`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `getDrinkVariations` | query | `categoryId: v.optional(v.string())` | |
| `opretVariant` | mutation | `name: v.string(), categoryId: v.string(), description: v.optional(v.string())` | 🔒admin |
| `opdaterVariant` | mutation | `variationId: v.id("drinkVariations"), name: v.optional(v.string()), categoryId: v.optional(v.string()), description: v.optional(v.union(v.string(), v.null()))` | 🔒admin |
| `sletVariant` | mutation | `variationId: v.id("drinkVariations")` | 🔒admin |

### `historik`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `getKanalHistorik` | query | `channelId: v.id("kanaler"), dage: v.optional(v.number()), now: v.optional(v.number())` | |
| `getKanalDag` | query | `channelId: v.id("kanaler"), dayStart: v.number()` | |

### `indstillinger`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `getBalladeTema` | query | `—` | |
| `setBalladeTema` | mutation | `tema: v.string()` | 🔒admin |

### `kanaler`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `createKanal` | mutation | `name: v.string(), code: v.string(), description: v.optional(v.string())` | |
| `joinKanal` | mutation | `code: v.string()` | |
| `getKanal` | query | `channelId: v.id("kanaler")` | |
| `getMineKanaler` | query | `—` | |
| `getKanalByCode` | query | `code: v.string()` |  ⚠️ INGEN UI I DAG |
| `getAlleKanaler` | query | `inkluderArkiverede: v.optional(v.boolean())` | 🔒admin |
| `arkiverKanal` | mutation | `channelId: v.id("kanaler")` | 🔒admin |
| `genaktiverKanal` | mutation | `channelId: v.id("kanaler")` | 🔒admin |

### `kort`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `getKanalPositioner` | query | `channelId: v.id("kanaler"), now: v.optional(v.number())` | |

### `messages`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `sendMessage` | mutation | `channelId: v.id("kanaler"), text: v.string(), svarPaa: v.optional(v.id("messages"))` | |
| `reager` | mutation | `messageId: v.id("messages"), emoji: v.union(v.string(), v.null())` | |
| `sletBesked` | mutation | `messageId: v.id("messages")` | |
| `getMessages` | query | `channelId: v.id("kanaler"), limit: v.optional(v.number())` | |
| `markerLaest` | mutation | `channelId: v.id("kanaler"), now: v.optional(v.number())` | |
| `getUlaeste` | query | `—` | |
| `setAktivChat` | mutation | `channelId: v.optional(v.id("kanaler"))` | |
| `getVarslingsmodtagere` | query | `messageId: v.id("messages")` |  ⚠️ INGEN UI I DAG |

### `promille`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `getMinPromille` | query | `now: v.optional(v.number())` | |
| `setPromilleIndstilling` | mutation | `enabled: v.boolean(), gender: v.optional(, weight: v.optional(v.union(v.number(), v.null())), height: v.optional(v.union(v.number(), v.null()))` | |

### `pushAbonnementer`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `getVapidPublicKey` | query | `—` | tom streng = ikke sat op på deploymentet endnu |
| `gemAbonnement` | mutation | `endpoint: v.string(), p256dh: v.string(), auth: v.string()` | |
| `sletAbonnement` | mutation | `endpoint: v.string()` | |

### `scoreboard`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `getScoreboard` | query | `channelId: v.id("kanaler"), now: v.optional(v.number())` | |

### `sladesh`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `getActiveSladeshForUser` | query | `userId: v.optional(v.id("users"))` | |
| `hasActiveSladesh` | query | `userId: v.optional(v.id("users"))` | |
| `getCooldown` | query | `now: v.optional(v.number())` | |
| `sendSladesh` | mutation | `recipientId: v.id("users"), idempotencyKey: v.string(), channelId: v.optional(v.id("kanaler")), venue: v.optional(v.string()), location: v.optional(v.object({ lat: v.number(), lng: v.number() })), now: v.optional(v.number())` | |
| `genererUploadUrl` | mutation | `—` | |
| `getBevisUrl` | query | `storageId: v.id("_storage")` |  ⚠️ INGEN UI I DAG |
| `registrerBevis` | mutation | `challengeId: v.id("sladeshChallenges"), storageId: v.optional(v.id("_storage")), now: v.optional(v.number())` | |
| `afslutSladesh` | mutation | `challengeId: v.id("sladeshChallenges"), now: v.optional(v.number())` | |
| `opgivSladesh` | mutation | `challengeId: v.id("sladeshChallenges"), now: v.optional(v.number())` | |

### `stats`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `getAdminStats` | query | `now: v.optional(v.number())` | 🔒admin |

### `stories`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `getStories` | query | `channelId: v.id("kanaler")` | `null` i Den Åbne Kanal |
| `getAvisbilleder` | query | `channelId: v.id("kanaler"), dayStart: v.number()` | Det første er forsiden |
| `gemStory` | action | `channelId: v.id("kanaler"), billede: v.bytes(), tekst: v.optional(v.string())` | Ét pr. person pr. drikkedag |
| `setStory` | mutation | `storyId: v.id("stories")` | |
| `reagerPaaStory` | mutation | `storyId: v.id("stories"), emoji: v.union(v.string(), v.null())` | |
| `fjernStory` | mutation | `storyId: v.id("stories")` | Alle i Kanalen, og admin |

### `users`

| Funktion | Type | Argumenter | Note |
|---|---|---|---|
| `createUser` | mutation | `displayName: v.optional(v.string()), fullName: v.optional(v.string()), photoURL: v.optional(v.string()), emoji: v.optional(v.string()), avatarColor: v.optional(v.string()), profileEmoji: v.optional(v.string()), profileGradient: v.optional(v.string())` | |
| `setActiveChannel` | mutation | `channelId: v.id("kanaler")` | |
| `opdaterProfil` | mutation | `displayName: v.optional(v.string()), fullName: v.optional(v.union(v.string(), v.null())), photoURL: v.optional(v.union(v.string(), v.null())), emoji: v.optional(v.union(v.string(), v.null())), avatarColor: v.optional(v.union(v.string(), v.null())), profileEmoji: v.optional(v.union(v.string(), v.null())), profileGradient: v.optional(v.union(v.string(), v.null())), onboardingCompleted: v.optional(v.boolean())` | |
| `opdaterPosition` | mutation | `lat: v.number(), lng: v.number()` | |
| `getMe` | query | `—` | |
| `hasProfile` | query | `—` |  ⚠️ INGEN UI I DAG |
| `getUser` | query | `userId: v.id("users")` | |
| `searchUsers` | query | `soegning: v.optional(v.string()), limit: v.optional(v.number())` | 🔒admin |

---

## 7. Tre ting der ikke må gå tabt

Migrationen rettede fejl, som et redesign nemt kan genindføre.

**Fortryd står i kvitteringen, ikke i en logbog.** Når man logger en genstand,
lukker arket med det samme, stillingen flytter sig optimistisk, og en
kvittering med **Fortryd** står i seks sekunder. Det er sekunderne lige efter
et fejltryk, man vil af med den igen. Flyt ikke Fortryd ind i en historik.

**Appen skal virke på dårlig forbindelse.** Den bruges i kældre og til
festivaler. Log-arket og profilen males fra sidste besøg via
`useCachetQuery`, og logninger sendes optimistisk. Fjern ikke de mønstre —
uden dem trykker folk på en knap, der ikke gør noget, og trykker igen.

**Vis intet, du ikke ved.** Promille vises kun, når vægt og køn er udfyldt —
ellers står der hvorfor. Den tidligere admin-oversigt viste hårdkodede tal
under en kommentar om, at de "would come from Firestore in production". En
skærm, der lyver, er værre end ingen skærm.

---

## 8. Hvad "færdigt" betyder

```
npm run check     # tre tsconfigs, skal være grøn
npm run lint      # ingen nye advarsler
npm run build
```

Og på en telefonbredde: ingen vandret scroll, trykflader mindst 44 px,
tastaturet må ikke dække skriveren i chatten.

`npm run dev` kræver et Convex-deployment og `.env.local`. Uden
`VITE_CONVEX_URL` bygger `vite build` en tom skal — `main.tsx` kaster ved
manglende variabel, og minifieren fjerner hele app-træet som dødt kode.
Bygget "lykkes" da med et bundt uden en linje app-kode i.
