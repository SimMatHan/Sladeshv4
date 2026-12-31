# Staging-tjekliste

Manuel gennemgang af `beta.sladeshapp.dk`, før domænet flyttes. Opsætningen
af selve underdomænet står i [`deployment.md`](deployment.md), afsnit 4.

**Gør det på en telefon.** Appen er en telefonapp. Halvdelen af punkterne
herunder findes ikke på et skrivebord, og de fejl, der kun rammer en lille
skærm, er netop dem, en desktoptest ikke finder.

> **Beta kører mod produktionsdata.** Det, du logger, logges for alvor, og
> det, du sletter, er væk. Log gerne noget — det er sådan man tester — men
> gør det på din egen konto, og ryd op efter dig. Rør ikke andres rækker fra
> Admin, med mindre det er selve pointen med prøven.

Går et punkt galt: **stop, og skriv det ned.** Alt kan rettes nu, hvor
`sladeshapp.dk` stadig peger det gamle sted hen. Bagefter retter man det med
brugerne kiggende på.

---

## Før du går i gang

- [ ] `beta.sladeshapp.dk` åbner overhovedet — ingen certifikatadvarsel,
      ingen Vercel-fejlside.
- [ ] `sladeshapp.dk` **uden** `beta.` foran viser stadig den **gamle** app.
      Det er det vigtigste punkt på hele listen: staging må ikke have
      kostet noget for dem, der bruger appen i aften.
- [ ] Åbn med browserkonsollen fremme, og lad den være åben listen igennem.
      `Content Security Policy … Report Only`-linjer er forventede og
      blokerer ingenting — men **notér dem**. De er hele grunden til, at
      politikken kører i Report-Only. Se
      [`produktion.md`](produktion.md), afsnit 4.

---

## Login

- [ ] Log ind med en rigtig konto: email og adgangskode.
- [ ] Der er **ingen Google-knap**. Den blev fjernet; er den der, er beta
      bygget fra en gammel commit.
- [ ] Forkert adgangskode giver en læselig fejl på dansk — ikke en rå
      Firebase-kode og ikke en tom skærm.
- [ ] Genindlæs siden. Du er **stadig** logget ind.
- [ ] Log ud (Mig → Log ud), og log ind igen.

> Fejler login med `auth/unauthorized-domain`, er det ikke appen:
> `beta.sladeshapp.dk` mangler i Firebases authorized domains. Se
> [`deployment.md`](deployment.md), afsnit 4.

## Førstegangsforløbet

Kun hvis du har en konto, der aldrig har været i v4 — ellers spring over.

- [ ] En ny bruger bliver ført gennem forløbet frem for at lande på en tom
      skærm.
- [ ] Man kan melde sig ind i en Kanal med en invitationskode.
- [ ] En bruger uden Kanal får skærmen med 👋 og knappen "Meld dig ind i en
      Kanal" — ikke en stilling uden rækker.

## Check ind og check ud

Der er **ingen Check ind-knap** længere. Aftenens første loggede genstand
gør det samme, og `Check ins`-tallet på Mig tælles derfra.

- [ ] Log en genstand (se næste afsnit). Bagefter tæller `Check ins` på Mig
      én op.
- [ ] Åbn Kort. Din egen nål er der, og browseren har spurgt om
      placeringstilladelse.
- [ ] **Check ud**-knappen er der, mens du deler position.
- [ ] Tryk Check ud. Nålen forsvinder fra kortet, også for de andre.
- [ ] Efter check ud deles positionen ikke længere — genåbn kortet og
      bekræft, at du ikke er der.

## Drikkelogning

- [ ] Åbn "Log en genstand".
- [ ] Under Vin står der Rødvin, Hvidvin og Bobler. Ingen engelske navne.
- [ ] De sædvanlige — dem du plejer at logge — står øverst.
- [ ] Søgefeltet finder en variant på en del af navnet.
- [ ] Tryk en variant. Arket lukker, og **stillingen flytter sig med det
      samme** — ikke efter et øjebliks venten.
- [ ] Kvitteringen nævner det, du loggede.
- [ ] Fortryd den igen. Den forsvinder ligeså hurtigt, som den kom.
- [ ] Genindlæs. Tallet er det, det skal være — den optimistiske opdatering
      og serveren er enige.

## Kanal-skift

- [ ] Knappen ved siden af kanalnavnet i toppen åbner kanalvælgeren.
- [ ] Dine Kanaler står der, og den aktive er markeret.
- [ ] Skift til en anden Kanal. Titlen, stillingen og underteksten skifter
      alle sammen — ingen af dem hænger fast på den forrige.
- [ ] Der er **ingen "Opret ny"** i arket. Kanaler oprettes i
      førstegangsforløbet og i Admin, ikke her.
- [ ] Meld dig ind med en invitationskode. En forkert kode giver en fejl,
      ikke en ny Kanal ved navn "SLA-4821".
- [ ] Kanalvælgeren findes **ikke** på Mig-fanen. Det er med vilje.

## Stillingen

- [ ] Stillingen er det første, man ser i Kanal-fanen — ingen tryk for at nå
      den.
- [ ] Tallene ligner virkeligheden. Sammenlign med din egen historik.
- [ ] Log en genstand, mens stillingen er synlig: rækkerne **glider** på
      plads, de hopper ikke.
- [ ] Få en anden til at logge noget. Din skærm flytter sig, uden at du
      henter noget.
- [ ] Tryk en række. Personkortet åbner med den rigtige person.
- [ ] Promillen vises. Er den tom, mangler kontoen et køn under Mig →
      Indstillinger — det er forventet for de brugere, migreringen fandt
      uden.

## Achievements

- [ ] Mig → trofæhylden åbner.
- [ ] Åbn et trofæ, og luk det: man er tilbage på hylden, samme sted på listen.
- [ ] Android: telefonens tilbage-knap lukker det øverste og ikke appen.
- [ ] Tryk på profilbilledet på Mig og på et personkort: det vokser op.
- [ ] Låste og oplåste trofæer kan skelnes fra hinanden.
- [ ] Fremdriften på et lukket trofæ passer med dine rigtige tal.
- [ ] Intet mærke står under »Mangler« med fuldt tal (fx 5/5).
- [ ] Billederne er der — ingen brudte ikoner.
- [ ] Log noget, der låser et trofæ op, hvis du kan: oplåsningen vises.

## Admin

Kræver en konto med `isAdmin`. Admin-knappen er skjult for alle andre.

- [ ] Admin-knappen er **ikke** synlig på en almindelig konto.
- [ ] Admin åbner, og alle otte områder kan vælges: Oversigt, Drikkevarer,
      Brugere, Kanaler, Beacons, Broadcast, Donorer, Tema.
- [ ] **Oversigt** viser tal, ikke nuller.
- [ ] **Drikkevarer** viser kataloget. Opret en variant, se den dukke op i
      logarket, og slet den igen.
- [ ] **Brugere** kan slå en bruger op.
- [ ] **Kanaler** viser Kanalerne med deres invitationskoder.
- [ ] **Tema** kan sættes og fjernes, og skiftet ses i appen.
- [ ] Log ind som en almindelig bruger og prøv at nå en admin-handling.
      Serveren afviser — `requireAdmin` er spærren, ikke den skjulte knap.

## Er den en app

- [ ] Chrome/Android: menuen tilbyder "Installer app" eller "Føj til
      startskærm". Safari/iOS: Del → Føj til hjemmeskærm.
- [ ] Ikonet på hjemmeskærmen er den hvide shaka på flaskegrøn — ikke et
      skærmbillede af siden.
- [ ] Åbnet fra hjemmeskærmen er der **ingen adresselinje**.
- [ ] Den installerede app hedder det, den skal, under ikonet.

> Beta og `sladeshapp.dk` er to forskellige origins. En app installeret fra
> beta bliver liggende som sin egen efter cutoveren og peger stadig på beta.
> Afinstallér den, når prøven er ovre.

## Uden net

- [ ] Åbn appen, slå flytilstand til, genindlæs. Der kommer en app frem —
      ikke en hvid skærm og ikke dinosauren.
- [ ] Stillingen står der stadig, med sidste kendte tal.
- [ ] Efter et par sekunder står der *"Ingen forbindelse · det du logger,
      sendes når der er dækning"*.
- [ ] Log en genstand i flytilstand. Den lægger sig på stillingen.
- [ ] Slå flytilstand fra. Genstanden bliver **liggende** — nu er den sendt
      for alvor. Genindlæs og bekræft.

## Til sidst

- [ ] Gennemgangen efterlod ingen `Report Only`-linjer i konsollen, du ikke
      har skrevet ned.
- [ ] `sladeshapp.dk` viser **stadig** den gamle app, og den virker.
- [ ] Ryd op efter dig: fortryd de testlogninger, der ikke skulle have været
      der.

---

## Tillæg: det der også findes

Denne liste blev bestilt uden Chat, beacons og Sladesh, ud fra at de ikke
var i UI'et endnu. **Det er de.** `src/ui/Chat.tsx`,
`src/ui/SladeshOvertagelse.tsx` og beacon-visningen i `src/ui/Kort.tsx` er
merged, og Chat og Kort er to af de fire faner, en tester vil trykke på med
det samme.

De står derfor her, adskilt, så listen ovenfor er den, der blev bedt om, og
det her er det, der ellers vil blive prøvet af. Slet afsnittet, hvis de
skal testes for sig senere.

- [ ] **Chat:** skriv en besked. Den står der med det samme, og en anden
      kan se den.
- [ ] Ulæst-prikken kommer på Chat-fanen, når en anden skriver, og går væk,
      når du har set beskeden.
- [ ] **Kort:** aktive beacons vises. Åbn en, og se hvad den siger.
- [ ] **Mig:** log op til 20 genstande. Øllen stiger helt til toppen, og navn og tal
      kan stadig læses. Fortryd den 20., og den falder igen.
- [ ] Opret en beacon fra Admin → Beacons. Admin skriver, hvor mange der fik den,
      og en anden, der er ude, får en notifikation med det samme. Et tryk på den
      åbner kortet lige over beaconen.
- [ ] Tryk på 🚨 Beacon på kortet som admin, træk 🚨 på plads, træk i
      ↔, så cirklen bliver større, og sæt den. Cirklen skal kunne ses af de andre. Tryk på den,
      og sluk den igen. En, der ikke er admin, ser hverken knap eller »Sluk«.
- [ ] En, der ikke har notifikationer, ser beaconen som en bjælke i appen.
- [ ] Lad beaconen stå. Hvert femte minut kommer der en ny tekst, som afløser den
      forrige og bipper igen. Efter en halv time er den væk fra kortet og bjælken.
- [ ] Åbn kortet, mens du er inden for beaconen: Stressramt låses op.
- [ ] **Bunden, på en iPhone fra hjemmeskærmen:** luk appen helt og åbn den. Øllet på
      opstartsskærmen går helt ned. Skriv i chatten, og luk tastaturet igen.
      Skriveren sidder lige over tastaturet, og bagefter er der ingen mørk stribe
      under menuen. Prøv det samme med et ark.
- [ ] Kl. 10 dagen efter en aften med mindst to personer og fire genstande får
      alle i Kanalen »📰 <Kanal> Tidende« med overskriften. Et tryk slår avisen op.
- [ ] Efter en stille aften kommer der ingen.
- [ ] Under Indstillinger kan man tage et billede eller vælge et, trække og zoome
      det på plads og trykke »Brug billedet«. Det ses med det samme på Mig,
      Stilling, chatten, kortet, profilen og avisen, også hos de andre.
- [ ] **Aftenens billeder:** er man ude, står der en cirkel med + øverst på
      Stilling. Et tryk åbner KAMERAET og ikke kamerarullen, på iPhone og Android.
- [ ] Skriv en linje og del. De andre i Kanalen får »📸 … har taget aftenens
      første billede«, og et tryk åbner det. Det næste billede giver ingen besked.
- [ ] Man kan ikke tage et til, heller ikke i en anden Kanal. Fjerner man sit,
      kan man. Den Åbne Kanal har ingen cirkler.
- [ ] Billederne skifter selv, står stille, mens man holder, og lukker, når man
      trækker ned. Den, der tog et, kan se, hvem der har set det.
- [ ] En anden i Kanalen kan fjerne et billede, og det er væk hos alle.
- [ ] Kl. 10 har avisen op til tre af dem, og cirklerne er væk. Efter en stille
      aften uden avis er de også væk. Se efter i Convex under Files.
- [ ] Et billede fra en iPhones kamerarulle (HEIC) kan vælges og vender rigtigt.
- [ ] »Del forsiden« har billedet med, når den på forsiden har et.
- [ ] »Fjern billedet« giver emojien tilbage. En admin kan fjerne andres i Admin.
- [ ] **Sladesh:** send en fra et personkort. Modtageren får bjælken
      "🍺 … har sladeshet dig" med et ur, der tæller ned.
- [ ] Afsenderen ser "Venter på at … gennemfører".
- [ ] Gennemfør den som modtager, med et bevisbillede. Afsenderen får at
      vide, hvordan det gik.
- [ ] Modtageren bliver spurgt "Hvad drak du?" efter billederne. Svaret giver
      én genstand på stillingen, og "Allerede logget" giver ingen.
- [ ] Lad en løbe ud uden at gøre noget. Uret tømmes, og bjælken forsvinder.
- [ ] **Broadcast:** send et fra Admin → Broadcast. Bjælken vises i appen.
