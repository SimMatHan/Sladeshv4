# Achievements, promille og fortrydelser — fase 8

Denne fase lukker de sidste tre huller i backenden: achievement-motoren,
den rigtige promilleberegning, og en modpart til `logDrink`.

| Ny fil | Afløser |
|---|---|
| `convex/achievementRules.ts` | `src/lib/achievements.ts` + logikken i `src/contexts/AchievementContext.tsx` |
| `convex/achievements.ts` | (ingen — motoren lå i en React-context) |
| `convex/promilleRules.ts` | `src/services/promilleService.ts` |
| `convex/promille.ts` | `src/hooks/useBAC.ts` |
| `convex/drinkRules.ts` | run-begrebet fra `src/services/drinkService.ts` |

---

## 1. Hvad et "run" er

Tre steder skulle vide det samme: scoreboardet, promillen og achievements.
Definitionen ligger derfor ét sted, i `beregnRunStart`:

> Et run starter ved drikkedagens grænse (kl. 10:00 dansk tid) og starter
> forfra hver gang brugeren nulstiller.

**Bevidst afvigelse.** Det gamle repos `resetCurrentRun` nulstillede ved at gå
tilbage og sætte `isReset: true` på alle logninger inden for de seneste 24
timer — et vindue der hverken passede med drikkedagen eller med det forrige
run. Her rører nulstillingen ikke gamle rækker: den er sin egen række, og
runnets start udledes af den seneste af dem. Billigere, historikken forbliver
uforanderlig, og grænsen er entydig.

**Fejl der er rettet undervejs:** `resetRun` skrev allerede en markør-række,
men scoreboardet sprang bare over den uden at flytte grænsen. En nulstilling
nulstillede altså ikke stillingen. Det gør den nu.

---

## 2. Achievements

### Hvad der findes nu

| Funktion | Type | Bemærkning |
|---|---|---|
| `achievements.getAchievementsForUser` | query | Definitioner + tilstand + fremdrift i ét svar. |
| `achievements.getNaesteMilepael` | query | Den man er tættest på. |
| `achievements.getDefinitions` | query | De statiske definitioner. |
| `achievements.indhentAchievements` | mutation | Giver en selv det, man har nået, men ikke fået. Tilføjer kun. |
| `achievements.tildelManuelt` | mutation | Admin. Kun for `manual`-typen. |
| `achievements.genberegnForBruger` | mutation | Admin. Tilføjer kun, fjerner aldrig. |
| `achievements.genberegnForAlle` | mutation | Admin. Samme, for hele brugertabellen i én transaktion. |

Motoren kaldes fra `logDrink` og `resetRun` i **samme transaktion**. I det
gamle repo lå den i en React-context, som kørte 300 ms efter at
brugerdokumentet havde ændret sig: havde man appen lukket, skete der
ingenting, og to åbne faner kunne låse den samme achievement op to gange.
Begge mutations returnerer nu `{ logId, nyeAchievements }`, så klienten kan
vise en animation uden først at gætte hvad der ændrede sig.

### Hvornår låses hvad op

**Hver eneste logning evaluerer ALLE achievements.** Det er ikke en fejl, og
det er værd at vide, før man læser en oplåsning som "den kom af det, jeg lige
trykkede på": `evaluerAchievements` kører hele listen igennem ved hver
`logDrink` og hver `resetRun`. En øl kan derfor godt udløse noget, der intet
har med øl at gøre — Mr. Worldwide, fordi øllen var den femte kategori i
runnet, eller en kumulativ, der havde en pukkel til gode.

| Achievement | Måles på | Vindue | Igen? |
|---|---|---|---|
| Are you sure about that? | Antal nulstillinger | Livstid | Hver 3. |
| Obeerma | Kategorien `beer` | Runnet | Ét pr. run |
| Full Bender | Alle genstande | Runnet | Ét pr. run |
| Like Fine Wine | Kategorien `wine` | **Livstid** | Hver 5. |
| Mr. Worldwide | 5 kategorier med mindst én | Runnet | Ét pr. run |
| Puffminister | Varianten `other::Cigaret` | Runnet | Ét pr. run |
| Feinschmecker | Varianten `cocktail::Vermouth Tonic` | **Livstid** | Hver 1. |
| Han tog den aldrig | `sladeshFailedCount` | **Livstid** | Nej |
| Sidste mand ud | Logninger kl. 04–06 | Runnet | Ét pr. run |
| Stamgæst | `checkInCount` minus nulpunkt | Siden nulpunktet | Nej |
| Ingen hviledag | `currentDayStreak` | Den aktuelle stime | Nej |
| Vandmanden | Varianten `other::Vand` | Runnet | Ét pr. run |
| Chaufføren | `Vand` + `Sodavand`, og nul genstande | **Aftenen** | Ét pr. aften |
| Hævneren | Sladesh sendt til en, man fik en af | **Aftenen** | Ét pr. aften |
| På falderebet | Sladesh gennemført med højst 2 min. tilbage | **Aftenen** | Ét pr. aften |
| Comeback | Drikkedage siden forrige genstand (30) | **Aftenen** | Ét pr. aften |
| Stressramt | Inde i en tændt Stress Beacon | **Aftenen** | Ét pr. aften |
| Top Donor | — | — | Kun i hånden |

De livstids-baserede er dem, der kan overraske: de måler på ALT hvad brugeren
nogensinde har gjort, så de kan lande på en aften, hvor man ikke har rørt
hverken vin eller vermouth.

**Fire af dem måler ikke på `drinkLogs`.** "Han tog den aldrig", "Stamgæst" og
"Ingen hviledag" læser tællere, der står på brugerdokumentet og
vedligeholdes af den kode, der ejer dem — Sladesh-livscyklussen, check ind og
stimeberegningen. Motoren regner dem ikke ud igen; den spørger. Det er en
bevidst undtagelse fra reglen nedenfor om, at alt udledes af logrækkerne:
de tre har ingen logrækker at udlede sig af.

"Sidste mand ud" måler klokkeslæt frem for mængde. Vinduet (`NATTETIMER`,
kl. 04–06) læses med `localWallClock`, samme funktion som drikkedagens
grænse — Convex kører i UTC, og kl. 04 dansk tid er kl. 02 eller 03 UTC alt
efter årstid. Den er run-baseret, så tællingen sker kun på aftenens egne
logninger og ikke på hele historikken.

### Aftenen er ikke runnet

Fire af mærkerne måles på **drikkedagen** og ikke på runnet (`erDagbaseret`).
Et run starter forfra ved en nulstilling. Var Chaufføren run-baseret, kunne man
drikke ti øl, nulstille og få den for tre vand. Starten på drikkedagen gemmes i
samme felt som runnets, `lastRunStart`, og afgør, om mærket kan fås igen.

**Hævneren** og **På falderebet** afgøres i `sendSladesh` og `afslutSladesh`, som
derfor også returnerer `nyeAchievements`. Hævn kræver, at den anden sendte
FØRST. Opgav eller missede man selv den Sladesh, tæller hævnen stadig.

**Comeback** finder den forrige genstand i `drinkLogs`. `users.lastDrinkAt` er
allerede flyttet til nu, når motoren kører. Vand, cigaretter og fortrudte
genstande tæller ikke som at have været ude.

**Stressramt** er det eneste, der ikke behøver en logning: `users.opdaterPosition`
evaluerer også, men kun når man står i en beacon. Reglen står i
`docs/beskeder-og-beacons.md`.

Vandmanden og Chaufføren kender `Vand` og `Sodavand` på NAVNET, ligesom
Puffminister kender `Cigaret`. Omdøbes de i kataloget, holder mærkerne op med at
tælle.

### Billeder

Et mærke uden `image` viser sin `emoji` i en farvet ramme. For at give det et
billede lægges filen i `public/assets/achievements/`, og `image` sættes i
`convex/achievementRules.ts`. `npm run test:logic` tjekker, at filen findes, og at
endelsen passer til indholdet.

### Nulpunktet: mærker der ikke må deles ud af historikken

"Stamgæst" og "Ingen hviledag" måler på tællere, der havde talt op i årevis,
før mærkerne fandtes. Halvdelen af brugerne havde dem i det sekund,
definitionerne blev udrullet — det er ikke mærker, man har optjent, det er
mærker, der blev delt ud.

**Stamgæst** har derfor et nulpunkt. `users.achievementNulpunkt.checkIns` er
tælleren, som den stod, da mærket blev startet forfra, og fremdriften er
`checkInCount - nulpunkt`. Fraværende nulpunkt betyder nul, hvilket er
rigtigt for en ny bruger: deres tæller starter også dér.

**Ingen hviledag kan ikke bruge et nulpunkt.** `longestStreak` er et
MAKSIMUM, ikke en optælling: en bruger med nulpunkt 7 ville stå på nul for
evigt, uanset hvor mange gange de siden lavede syv dage i træk. Den måler
derfor `currentDayStreak`, som nulstiller sig selv efter en manglende dag.

At mærket **bliver stående**, når den ottende dag udebliver, klares af rækken
i `achievements` — den er ikke gentagelig, så `beregnOplaasninger` springer
den over, så snart den findes én gang. Varigheden ligger altså i rækken, ikke
i tallet.

> **Start forfra:** Admin → Oversigt → *Start forfra for alle*. Den sætter
> nulpunktet til dagens tal og sletter de to oplåsninger. Det er ikke nok at
> slette rækkerne alene — tællerne står der stadig, og motoren ville tildele
> mærkerne igen ved næste genstand. Kaldet er destruktivt og kræver derfor en
> bekræftelse, i modsætning til `genberegnForAlle`, som kun kan tilføje.

**"Vin-achievement for en Guinness".** Præcis det skete efter migreringen, og
det var to fejl oven i hinanden:

1. Den gamle app kunne aldrig tælle vin (se `variationType` nedenfor), så de
   migrerede rækker stod på et tal, der intet havde med virkeligheden at
   gøre. En bruger kunne have 32 vine bag sig og ingen oplåsning.
2. Den **første** oplåsning satte altid `count` til 1 — også når 32 vine med
   en tærskel på 5 var seks milepæle værd. Næste gang brugeren loggede hvad
   som helst, opdagede milepælsregningen de manglende fem og låste op igen.

Begge veje ind sætter nu `count` til antallet af passerede milepæle, så en
pukkel afvikles i ét hug frem for at dryppe ud over de næste logninger.
Run-baserede sættes stadig til 1: et run er én oplåsning, uanset hvor langt
over tærsklen man kom.

**Fremdriften viser vej mod den NÆSTE.** For en kumulativ, gentagelig
achievement trækkes de allerede opnåede milepæle fra, før tallet vises. Uden
det stod der "32 af 5" over en bjælke, der havde været fyldt siden den femte
vin — sandt, og fuldstændig uden information. Med det står der "2 af 5".
Run-baserede rører ikke `count`: den tæller runs gennem tiden, og runnet er
allerede startet forfra af sig selv.

Er der en pukkel til gode — flere hele tærskler end oplåsninger — vises den
som fuld ("5 af 5"), ikke som "27 af 5". Den bliver ikke stående: se næste
afsnit.

**Nået er det samme som givet.** Fremdriften er altid frisk, men mærket blev
kun givet, når nogen loggede noget. Var målet nået på en anden måde — med
historikken fra den gamle app eller efter en ny regel — stod det som "5/5" under
"Mangler". Appen kalder derfor `indhentAchievements`, når den åbnes, og igen, når
man åbner hylden. Andre ser først mærket, når man selv har åbnet appen.

**En række er ikke det samme som et mærke.** Rækkerne fra den gamle app er
kopieret, som de stod, og nogle kan have et tidspunkt, men tallet 0. Dem tæller
`optjentAntal` som optjent én gang. En række med hverken tal eller tidspunkt
tæller som ingen række, så mærket stadig kan gives.

**Et mærke, man har, viser ikke, hvor langt man er.** Tallet følger nuet, så en
brudt stime stod som "0 af 7" under "Optjent". Kan mærket gentages, står der
"Mod næste gang". Ellers står der intet.

> **Efter en ændring i reglerne:** tryk Admin → Oversigt → **Genberegn for
> alle brugere**. Den afvikler puklen stille, uden at nogen får en oplåsning
> i hovedet, næste gang de logger en øl. Skal det kun gælde én, ligger
> `genberegnForBruger` stadig under Brugere.
>
> Begge kan kun låse op, aldrig fjerne, så de er sikre at trykke på igen.
> `genberegnForAlle` kører alle i ÉN transaktion — enten er alle
> genberegnet, eller ingen — og afviser over 100 brugere frem for at ramme
> Convex' læsegrænse midtvejs. Se `GENBEREGN_ALLE_LOFT`.

### Alt måles på `drinkLogs`

Den gamle motor læste de denormaliserede tællere på brugerdokumentet
(`currentRunDrinkCount`, `drinkVariations`, `allTimeDrinkVariations`,
`drinkTypes`). Netop dem udelod vi bevidst i fase 1, fordi de kunne komme ud
af trit med logrækkerne. Alt tælles derfor direkte på `drinkLogs`.

Livstidstallene hentes via `by_user_and_category` og kun for de kategorier
definitionerne faktisk bruger — i dag `wine` og `cocktail` — i stedet for at
læse hver eneste logning brugeren nogensinde har lavet.

### Rettede fejl fra det gamle repo

**`variationType` indeholdt en kategori.** Feltet hed noget andet end det var,
og klienten troede på navnet: den ledte efter `variationName.includes("wine")`
blandt variantnavnene. Danske vin-varianter hedder "Rødvin" og "Hvidvin", så
"Like Fine Wine" kunne reelt aldrig låses op. Cloud Function-kopien slog
rigtigt op i kategorien. Feltet hedder nu `categoryId`.

**To uenige implementeringer.** Der lå en anden, ufuldstændig motor i
`functions/src/utils/achievements.ts` — fuld af `// Let's assume`-kommentarer,
og uenig med klienten om flere regler. Hvor de var uenige, følger vi
**klienten**; den var den der faktisk kørte. Uenighederne er noteret ved hver
enkelt regel i `achievementRules.ts`.

**Gentagelse af run-baserede achievements.** Det gamle repo sammenlignede
*antallet af nulstillinger*, så man kun kunne få fx Obeerma igen ved at trykke
nulstil. Drak man 10 øl i går og 10 i dag uden at nulstille, kom den ikke igen
— selvom det var to forskellige runs. Nu sammenlignes runnets
**starttidspunkt**, som flytter sig både ved en nulstilling og ved
drikkedagens skift kl. 10:00. Feltet hedder `achievements.lastRunStart`;
mangler den (migrerede rækker), tæller det som et nyt run.

**Flere milepæle på én gang.** Kumulative achievements sættes til antallet af
passerede milepæle frem for `count + 1`, så en stor logning der springer to
milepæle ikke efterlader en oplåsning i kø til næste gang brugeren rører
noget. Det gælder nu også den **første** oplåsning — se "Hvornår låses hvad
op" ovenfor for, hvad det kostede, da det kun gjaldt gentagelserne.

### Ikke porteret

Typerne `total_all_drinks`, `time_specific` og `streak` stod i det gamle
repos type-union og havde hver sin gren i klienten, men **ingen definition
brugte dem** — grenene kunne aldrig køre. De er udeladt frem for at stå som
utestet kode. Skal en af dem bruges, er det en ny gren i `maalFor` og en post
i `ACHIEVEMENTS`.

---

## 3. Promille

Formlen kommer fra det gamle repo (`src/services/promilleService.ts`, Widmark
med kategori-specifikke gramtal). Det var kun *scoreboardet* der brugte
pladsholderen
`genstande × 0,18` fra `useLeaderboard.ts` — samme tal for alle, uanset vægt
og køn.

```
én genstand lægger   alkoholgram / (vægt_kg × r)   oven i
hver time trækker    0,15                          fra, men aldrig under 0
r = 0,68 (mand) / 0,55 (kvinde)
```

**Genstand for genstand.** Det gamle repo trak forbrænding fra for hver time
siden dagens første genstand. Én øl til frokost og fem om aftenen gav derfor
0,00 ‰. En fortrudt genstand tæller heller ikke med som den første længere: både
den og dens modpost bliver taget ud, før der regnes.

**Promillen falder på skærmen.** Convex kører kun en query igen, når dens data
ændrer sig. Svaret bærer derfor tidspunktet (`beregnetAt`, og `promilleAt` på
stillingen), og klienten trækker forbrændingen fra derfra med `promilleNu`.

Gramtallene per kategori er overtaget uændret: øl, cider, vin og shot 12 g,
cocktail 16 g, skaleret med `sizeMultiplier`. Fortrydelser bærer negativ
multiplier og trækker sig selv fra.

| Funktion | Bemærkning |
|---|---|
| `promille.getMinPromille` | Egen promille. ALLE ens logninger i runnet, uanset Kanal. |
| `promille.setPromilleIndstilling` | Vægt og køn. Kun ens egne. |

**Scoreboardets promille er `undefined`** for brugere der ikke har slået
promille til eller ikke har udfyldt vægt og køn. At vise et opdigtet tal ved
siden af et rigtigt ville være værre end at vise ingenting.

Scoreboardet regner af de samme logninger som `getMinPromille`: alle i det
igangværende run, uanset Kanal.

**Om persondata:** vægt og køn skrives kun af brugeren selv og udleveres
aldrig. Kun det *beregnede* tal forlader serveren, og indstillingerne logges
ikke.

> Beregningen er et estimat til underholdning. Widmark tager ikke højde for
> mavesæk, optagelsestid eller individuel forbrænding.

---

## 4. `removeDrink`

`logDrink` havde ingen modpart. Den findes nu, og den bevarer det gamle repos
form: historikken slettes ikke, der indsættes en modpost med
`action: "remove"` og en **negativ** `sizeMultiplier`, så enhver aggregering
trækker den fra af sig selv.

**To nye spærrer.** Den gamle `removeDrink` tog kategori og variantnavn løst
og skrev en negativ række uden reference til noget:

1. Man fortryder en **bestemt** logning (`logId`). Modposten peger tilbage
   med `removesLogId`.
2. Den samme logning kan ikke fortrydes to gange, og kun logninger i det
   **igangværende run** kan fortrydes.

Uden dem kunne man skrive negative rækker i det uendelige og trække både
stillingen og livstidspointene under nul.

Strækken røres ikke ved en fortrydelse: at fortryde en genstand gør ikke
gårsdagens stræk ugyldig, og `computeStreak` afviser i forvejen at forlænge en
stræk på en negativ multiplier (fase 5).

---

## 5. Skema

- `achievements.lastRunStart` — valgfri, se afsnit 2.
- `drinkLogs.removesLogId` — valgfri, se afsnit 4.
- `constants.PROMILLE_PER_DRINK` er **fjernet**. Pladsholderen har ingen
  brugere længere.

Begge nye felter er valgfrie, så migreret data er urørt.

---

## 6. Test

`npm run test:logic`: **185 grønne** (67 nye). Run-grænsen, aggregeringens
vægtning og fortrydelser, Widmark mod håndregnede tal, forbrænding over tid,
beruselsesniveauer, samt hver enkelt achievement-type, gentagelsesreglerne og
næste-milepæl.

Smoke-testen har et nyt afsnit der kører hele kæden mod dev-deploymentet:
oplåsning fra en logning, kumulativ gen-oplåsning, run-baseret gen-oplåsning
efter en nulstilling, promille i det forventede leje, at en nulstilling
nulstiller både stilling og promille, og alle fire afvisninger omkring
`removeDrink`.

---

## 7. Tilbage efter denne fase

Backenden er nu færdig i den forstand, at alle datafunktioner fra det gamle
repo har en modpart. Det der mangler er ikke længere forretningslogik:

- **Levering af varslinger** (Web Push — se `docs/beskeder-og-beacons.md`, afsnit 3).
- **Frontend.** `src/` er stadig et skelet.
- **Produktions-deployment, Vercel og cutover.**
- **Oprydning:** `convex/migrering.ts` og `convex/testing.ts` skal slettes,
  og `MIGRATION_SECRET` fjernes, når produktionen er skiftet over.
