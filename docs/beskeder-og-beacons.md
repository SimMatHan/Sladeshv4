# Beskeder og beacons — porteret til Convex (fase 7)

Denne fase flytter de to sidste rene datafunktioner fra det gamle repo:
kanal-chatten og stress-beacons. Begge fandtes kun som tabeller i schemaet
efter fase 1 — nu har de mutations, queries, regler og planlagte job.

Kilderne i `SimMatHan/Sladesh2.0` (læst, aldrig ændret):

| Ny fil | Afløser |
|---|---|
| `convex/messages.ts` | `src/services/messageService.ts` |
| `convex/messageRules.ts` | — (rene regler, udtrukket) |
| `convex/beacons.ts` | `src/services/adminService.ts` (`createStressSignal`), `functions/src/scheduled/beaconNotifications.ts` |
| `convex/beaconRules.ts` | `functions/src/scheduled/beaconNotifications.ts` (`calculateDistance` m.fl.) |
| `convex/crons.ts` | `functions/src/scheduled/deleteOldMessages.ts`, `sendBeaconNotifications` |

---

## 1. Chat

### Hvad der findes nu

| Funktion | Type | Bemærkning |
|---|---|---|
| `messages.sendMessage` | mutation | Kræver medlemskab. Trimmer, afviser tom og for lang tekst. `svarPaa` er valgfri. |
| `messages.reager` | mutation | Én reaktion per person. Siger, hvad den skal være; `null` fjerner den. Ingen push. |
| `messages.sletBesked` | mutation | Kun ens egen. Slettes for alle. |
| `messages.getMessages` | query | Ældste først. Loft på 200. |
| `messages.markerLaest` | mutation | Sætter `users.lastMessageViewedAt[channelId]`. |
| `messages.getUlaeste` | query | Ulæst-status for alle brugerens Kanaler. |
| `messages.setAktivChat` | mutation | Tilstedeværelse — hvilken chat er åben lige nu. |
| `messages.getVarslingsmodtagere` | query | Hvem der SKULLE varsles (se afsnit 3). |
| `messages.ryddGamleBeskeder` | internalMutation | 24-timers oprydning, batchet. |

`subscribeToChannelMessages` har ingen modpart: Convex-queries er reaktive af
sig selv. `getMessages` **er** abonnementet, når den kaldes med `useQuery`.

### Nye felter på `users`

- `lastMessageViewedAt: Record<Id<"kanaler">, number>` — driver ulæst-markeringen.
- `activeChatChannelId: Id<"kanaler">?` — tilstedeværelse.

Ingen af dem blev migreret. Chat-historik blev heller ikke migreret (den lever
kun 24 timer, så der var intet at flytte), og uden beskeder er der intet at
være ulæst. Første gang en bruger åbner en Kanal, sættes feltet.

### Bevidste afvigelser fra det gamle repo

**Oprydningen kører hver time, ikke dagligt.** `runDeleteOldMessages` kørte
én gang i døgnet kl. 10:00 og slettede beskeder ældre end 24 timer. En besked
skrevet kl. 10:05 blev altså først slettet efter næsten 48 timer — det
dobbelte af den lovede levetid, og løftet var begrundet i privatliv. Timevis
kørsel holder loftet på 25 timer. Sidegevinst: intervallet har intet
klokkeslæt, så cron-udtrykket skal ikke oversættes mellem UTC og dansk
sommer-/vintertid.

**Oprydningen er batchet.** 200 beskeder per kørsel, og resten planlægges som
en ny kørsel. En Convex-mutation har en øvre grænse for hvor mange dokumenter
den må røre; uden batchning ville en ophobning få hele transaktionen til at
fejle og efterlade **alt**.

**Længdegrænse på 2000 tegn.** Det gamle repo havde ingen. Hele kanalens
historik hentes i ét svar, så få lange beskeder kunne ellers sprænge svaret
for alle.

**At sende markerer også som læst.** Ellers ville ens egen besked stå som
ulæst for én selv, indtil chatten blev åbnet igen.

**Reaktioner og svar er nye.** Reaktionerne ligger på selve beskeden og
forsvinder med den. Et svar gemmer kun id'et på den besked, der svares på,
aldrig teksten. Ellers kunne et citat overleve, at den oprindelige blev slettet.

**Avataren er den, man selv har valgt.** Beskederne brugte det gamle repos
`profileEmoji`, som ingen kan vælge mere, så alle stod som 👤.

**Adgangskontrollen ligger i koden.** I det gamle repo lå den kun i
`firestore.rules` — altså ét sted uden for koden, som ingen test rørte.

---

## 2. Beacons

### Hvad der findes nu

| Funktion | Type | Bemærkning |
|---|---|---|
| `beacons.opretBeacon` | mutation | **Admin only.** Sender med det samme og svarer med, hvor mange der fik den. |
| `beacons.getBeacons` | query | De aktive, til Kanalens medlemmer. Uden `notifiedUsers`. |
| `beacons.deaktiverBeacon` | mutation | Admin only. Idempotent. |
| `beacons.koerRunde` | internalMutation | Én runde af én beacon. Planlægger selv den næste. |
| `beacons.evaluerBeacons` | internalMutation | Cron hvert 5. minut. Sikkerhedsnet for `koerRunde`. |

**En beacon betyder "kom herhen".** Den går til alle i Kanalen, der er ude i
aften, i det øjeblik den aktiveres. Den er tændt i en halv time og melder sig hvert
femte minut med noget nyt (`BEACON_TEKSTER` i `beaconRules.ts`), til den slukker:

| Minut | Besked |
|---|---|
| 0 | Den første: hvem, hvor, og adminens egen besked |
| 5, 10, 15, 20 | En ny tekst hver gang, med hvor lang tid der er tilbage |
| 25 | Sidste udkald |
| 30 | Slukket. Ingen besked |

- Går nogen ud imens, er de med fra næste runde og får den FØRSTE besked, så de ved,
  hvad det handler om.
- Opretteren får ikke den første, men de næste.
- Runderne har samme `tag` og afløser hinanden på telefonen, men bipper hver gang
  (`bipIgen`). De udløber hos push-tjenesten sammen med beaconen, så en slukket
  telefon ikke får "kom nu" dagen efter.
- Hver runde planlægger den næste. `sidsteRunde` på beaconen gør, at jobbet og cron
  ikke kan sende den samme to gange.

**Mærket Stressramt** får man ved at være inde i en tændt beacon: inden for dens
område, eller 200 m hvis den ikke har et (`erIBeacon`). Det afgøres på serveren, når
telefonen sender sin position (`users.opdaterPosition`, mens kortet er åbent), og ved
hver logning. Positionen skal være højst et kvarter gammel. Telefonen sender ikke
sin position, mens appen er lukket, så man skal åbne den, mens man er der.

En admin sætter den fra Admin (hvor man står) eller fra kortet (hvor man vil) og
slukker den begge steder. Man får at vide, hvor mange der fik den, og alle ser den som en bjælke i appen.

Reglerne kom oprindeligt fra Cloud Functionen: 50 m radius, positioner højst 15
minutter gamle, højst 6 runder, og første besked ved næste cron-kørsel. Telefonen
sender kun positionen, når man logger eller har kortet åbent, så i praksis fik
ingen noget. "Kun i nærheden" kan stadig vælges (`kunNaer`): 500 m, eller det område, der er
trukket på kortet (50 m til 5 km), og en position højst en time gammel.
Loftet på 6 runder er væk, for det slukkede bare beaconen, når den sjette gik ud.

**Oprettelse er nu en serverregel.** Det var admin-only i praksis også før —
admin-portalen og kortets admin-tilstand var de eneste to skriveveje — men
spærren lå i UI'et.

### Bevidste afvigelser

**Position og tidsstempel følges ad.** Cloud Functionen hentede
*koordinaterne* fra `currentLocation` først, men *alderen* fra
`location.lastUpdated` først. Havde en bruger checket ind i mandags og siden
bevæget sig med kortet åbent, parrede den mandagens koordinater med et frisk
tidsstempel — og brugeren talte som til stede et sted, hun ikke var. Nu
foretrækkes `location` (som kortet skriver løbende), og hvert koordinatsæt
følges af sit eget tidsstempel.

**Beacons kan bindes til en Kanal.** `beacons.channelId` fandtes i schemaet
fra fase 1, men blev aldrig brugt. Er den sat, gælder beaconen kun Kanalens
medlemmer — både når der varsles, og når kortet henter dem. `isAdmin` styrer
ikke, om man må se på tværs af Kanaler; admins slipper bevidst ikke uden om kanalspærren, jf.
`convex/identity.ts`.

**`lastLocation` er væk.** Legacy-felt, indgår ikke i Convex-schemaet.

### Om `notifiedUsers` på migrerede rækker

Map'et er nøglet på **Convex-bruger-id** for alt denne app selv skriver, men
de migrerede rækker bærer **Firebase-UID'er**, fordi migreringen kopierede
map'et ordret. De to kan ikke forveksles i praksis: evalueringen slukker en
udløbet beacon **før** den ser på `notifiedUsers`, og hver migreret beacon er
for længst udløbet. Ingen migreret række kan nå varslingsstien.
Derfor er feltet `v.record(v.string(), …)` — så begge former rummes uden at
skulle omskrive migreret data.

### Nyt index

`users.by_check_in` på `["checkInStatus"]`. Evalueringen skal finde alle
indcheckede brugere på tværs af Kanaler; uden index ville den scanne hele
`users` hvert 5. minut.

---

## 3. Leveringen

Bygget. Både chat og beacons går gennem `push.sendTilBrugere`; hvem der får hvad,
og hvor et tryk fører hen, står i `docs/notifikationer.md`.

---

## 4. Test

**`npm run test:logic`** (kræver intet deployment) dækker de rene regler:
tekstvalidering, ulæst-detektionens grænsetilfælde, oprydningsgrænsen,
Haversine mod kendte afstande, positionsopslagets forrang, forældelse, udløb,
titel-fallbacks og rækkefølgen af varslingsspærrerne.

**`npm run smoke-test`** dækker resten mod dev-deploymentet: adgangskontrol
begge veje, snapshots, ulæst-status, tilstedeværelses-signalet, beacon-
defaults, en varslingsrunde, deduplikering i anden runde, radius og udløb.

To ting i `convex/testing.ts` gør beacon-afsnittet muligt, begge spærret til
`smoke-test+`-emails og kun for den kaldende bruger selv:

- `setSmokeTestAdmin` — beacons kan kun oprettes af admins, og uden dette
  kunne testen kun afprøve at oprettelse bliver *afvist*.
- `koerBeaconEvaluering` — kalder præcis den samme funktion som cron-jobbet,
  så det der afprøves er produktionsstien. At vente på næste 5-minutters
  kørsel ville gøre testen både langsom og upålidelig.

> `convex/testing.ts` bør slettes sammen med `convex/migrering.ts`, når
> produktionen er skiftet over.

**Advarsel:** beacon-evalueringen ser på **alle** aktive beacons i
deploymentet, ikke kun testens egne, og sidste kørsel bruger et `now` tre
timer frem. Det er den samme oprydning cron-jobbet foretager af sig selv, men
kør aldrig smoke-testen mod produktion.

---

## 5. Tilbage efter denne fase

- **Levering af varslinger** (afsnit 3).
- **Produktions-deployment, Vercel og cutover.**

> Achievements-motoren, promilleberegningen og `removeDrink` stod også på
> denne liste. De kom med i fase 8 — se `docs/achievements-og-promille.md`.
