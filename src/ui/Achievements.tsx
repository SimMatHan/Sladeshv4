import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { AchievementVisning } from "../../convex/achievements";
import type { Id } from "../../convex/_generated/dataModel";
import { Ark } from "./Ark";
import { Maerkebillede } from "./Maerkebillede";

/**
 * Trofæhylden.
 *
 * Alt hvad siden viser kommer fra ÉT kald — `getAchievementsForUser` leverer
 * definitionen, brugerens tilstand og fremdriften samlet. Den gamle app
 * hentede definitionerne fra en konstantfil i klienten og fremdriften fra en
 * React-context, der regnede på denormaliserede tællere på brugerdokumentet.
 * De to kunne komme ud af trit; det kan de ikke længere, fordi det er samme
 * svar.
 *
 * Der er derfor heller INGEN `ACHIEVEMENTS`-konstant i frontenden. Den bor i
 * convex/achievementRules.ts, og billederne slås op via `image`-feltet derfra.
 *
 * `userId` er valgfri: uden den er det ens egne, med den er det en andens —
 * serveren kræver, at man deler mindst én Kanal. Personkortet kan bruge den
 * den dag, det skal vise en anden persons hylde.
 */
export function Achievements({
  userId,
  onLuk,
}: {
  userId?: Id<"users">;
  onLuk: () => void;
}) {
  const achievements = useQuery(
    api.achievements.getAchievementsForUser,
    userId === undefined ? {} : { userId },
  );
  const [valgt, setValgt] = useState<string | undefined>();

  // Hylden henter badgebilleder, hvoraf ét alene fylder 3,8 MB. Logget gør
  // det muligt at se i konsollen, hvornår den regning faktisk bliver betalt.
  useEffect(() => {
    console.log("[UI] trofaehylden aabnet", { andres: userId !== undefined });
  }, [userId]);

  if (achievements === undefined) {
    return (
      <Ark titel="Achievements" onLuk={onLuk}>
        <p className="midtstillet">Henter …</p>
      </Ark>
    );
  }

  const detalje =
    valgt === undefined
      ? undefined
      : achievements.find((a) => a.achievementId === valgt);

  if (detalje !== undefined) {
    // Samme ark som listen, så den ikke kører ind forfra.
    return (
      <Ark
        titel={detalje.title}
        onLuk={onLuk}
        onTilbage={() => setValgt(undefined)}
      >
        <Detalje
          achievement={detalje}
          onTilbage={() => setValgt(undefined)}
        />
      </Ark>
    );
  }

  const optjente = achievements.filter((a) => a.unlocked);
  const manglende = achievements.filter((a) => !a.unlocked);

  /**
   * Den låste achievement man er tættest på — målt i ANDEL af tærsklen, ikke
   * i afstand. 4 ud af 5 er tættere på end 18 ud af 20, selvom afstanden er
   * den samme. Manuelle springes over: de har ingen fremdrift at være tæt på.
   *
   * Bemærk at serveren har sin egen `getNaesteMilepael`, som måler i afstand.
   * Den bruges til den lille "næste milepæl"-visning andre steder; her regner
   * vi selv, fordi svaret allerede ligger i listen og et ekstra kald derfor
   * ikke ville give andet end en runde til serveren.
   */
  let taettestPaa: (typeof achievements)[number] | undefined;
  let bedsteAndel = 0;
  for (const achievement of achievements) {
    if (achievement.unlocked || achievement.manual) continue;
    if (achievement.current === undefined || achievement.threshold === undefined) {
      continue;
    }
    if (achievement.threshold === 0) continue;
    const forhold = achievement.current / achievement.threshold;
    if (forhold <= 0 || forhold >= 1) continue;
    if (forhold <= bedsteAndel) continue;
    bedsteAndel = forhold;
    taettestPaa = achievement;
  }

  return (
    <Ark titel="Achievements" onLuk={onLuk}>
      {/* Samme opstilling som placeringen i Stilling: ét stort tal, og hvad det
          er et tal for. */}
      <div className="placering">
        <span className="placeringstal">{optjente.length}</span>
        <div className="midt">
          <span className="titel">
            {optjente.length === 0
              ? "Kom i gang!"
              : manglende.length === 0
                ? "Alle låst op! 🎉"
                : `af ${achievements.length} låst op`}
          </span>
          <span className="hjaelp">Flere af dem kan optjenes igen.</span>
        </div>
      </div>

      {taettestPaa !== undefined && (
        <button
          className="kort taettest"
          onClick={() => setValgt(taettestPaa.achievementId)}
        >
          <Badgebillede achievement={taettestPaa} />
          <div className="taettestmidt">
            <span className="etiket">Tættest på</span>
            <div className="titel">{taettestPaa.title}</div>
            <div className="bjaelke">
              <div
                className="fyld"
                style={{ width: `${taettestPaa.percentage ?? 0}%` }}
              />
            </div>
          </div>
          <span className="hjaelp taettesttal">
            {taettestPaa.current}/{taettestPaa.threshold}
          </span>
        </button>
      )}

      {/* Hele hylden på én gang, delt i to: det, man har, er store billeder, og
          det, man mangler, er en stille liste med, hvor langt man er. Før var
          alle ens kasser, og forskellen var et lille mærkat. */}
      {optjente.length > 0 && (
        <div className="arkgruppe">
          <h3>Låst op</h3>
          <div className="badgegitter">
            {optjente.map((achievement) => (
              <button
                key={achievement.achievementId}
                className="badge"
                onClick={() => setValgt(achievement.achievementId)}
              >
                <Badgebillede achievement={achievement} />
                <span className="titel">{achievement.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {manglende.length > 0 && (
        <div className="arkgruppe">
          <h3>Mangler</h3>
          {manglende.map((achievement) => (
            <button
              key={achievement.achievementId}
              className="badgeraekke"
              onClick={() => setValgt(achievement.achievementId)}
            >
              <Badgebillede achievement={achievement} lille />
              <span className="titel">{achievement.title}</span>
              <span className="hjaelp taettesttal">
                {achievement.manual
                  ? "Tildeles"
                  : `${achievement.current}/${achievement.threshold}`}
              </span>
            </button>
          ))}
        </div>
      )}
    </Ark>
  );
}

/**
 * Rækken som serveren leverer den.
 *
 * Typen importeres fra `convex/achievements.ts` frem for at blive skrevet af
 * her. `import type` forsvinder ved oversættelsen, så der følger ingen
 * serverkode med i bundtet — kun formen.
 */
type Visning = AchievementVisning;

/**
 * Badgens billede.
 *
 * Låste badges er gråtonede frem for skjulte: man skal kunne se hvad der er
 * at gå efter. `loading="lazy"` betyder noget her — `fullbender.gif` alene
 * fylder 3,8 MB, og hylden ligger bag et ark, de fleste sjældent åbner.
 */
function Badgebillede({
  achievement,
  lille = false,
}: {
  achievement: Visning;
  lille?: boolean;
}) {
  return (
    <span className={lille ? "badgebillede lille" : "badgebillede"}>
      <Maerkebillede image={achievement.image} emoji={achievement.emoji} doven />
      {achievement.count > 1 && <span className="antal">×{achievement.count}</span>}
    </span>
  );
}

function Detalje({
  achievement,
  onTilbage,
}: {
  achievement: Visning;
  onTilbage: () => void;
}) {
  return (
    <>
      <div className="detaljetop">
        <span
          className={
            achievement.unlocked ? "badgebillede stor" : "badgebillede stor laast"
          }
        >
          <Maerkebillede image={achievement.image} emoji={achievement.emoji} />
        </span>
        {achievement.unlocked ? (
          <span className="maerkat optjent">
            Optjent{achievement.count > 1 && ` ${achievement.count} gange`}
          </span>
        ) : (
          <span className="maerkat">Ikke låst op endnu</span>
        )}
      </div>

      <p>{achievement.description}</p>

      <div className="arkgruppe">
        <h3>{achievement.unlocked ? "Sådan får man den" : "Sådan får du den"}</h3>
        <p className="uden-luft">{achievement.howToGet}</p>
      </div>

      <Fremdrift achievement={achievement} />

      {achievement.firstUnlockedAt !== undefined && (
        <div className="arkgruppe">
          <h3>Historik</h3>
          <p className="hjaelp uden-luft">
            Første gang {dato(achievement.firstUnlockedAt)}
            {achievement.lastUnlockedAt !== undefined &&
              achievement.lastUnlockedAt !== achievement.firstUnlockedAt &&
              ` · senest ${dato(achievement.lastUnlockedAt)}`}
          </p>
        </div>
      )}

      <button className="knap knapraekke" onClick={onTilbage}>
        Tilbage til hylden
      </button>
    </>
  );
}

/**
 * Hvor langt man er — mod mærket, eller mod at få det igen.
 *
 * Har man et mærke, der kun gives én gang, er der ingen fremdrift. Tallet
 * følger nuet, så en brudt stime stod som "0 af 7" lige under "Optjent", og det
 * lignede, at man havde mistet det. Et mærke, der kan gentages, siger i stedet,
 * at tallet gælder næste gang.
 *
 * Manuelle har ingen målbar betingelse — det er netop derfor et menneske
 * tildeler dem. En bjælke på 0 % ville antyde, at man selv kunne gøre noget.
 */
function Fremdrift({ achievement }: { achievement: Visning }) {
  const { unlocked, repeatable, manual, current, threshold } = achievement;
  if (manual || current === undefined || threshold === undefined) return null;
  if (unlocked && !repeatable) return null;

  // Nået og givet. Den tæller først igen i et nyt run eller en ny aften.
  if (unlocked && current >= threshold) {
    return (
      <div className="arkgruppe">
        <h3>Næste gang</h3>
        <p className="hjaelp uden-luft">
          Du har den for i aften. Den kan optjenes igen en anden aften.
        </p>
      </div>
    );
  }

  return (
    <div className="arkgruppe">
      <h3>{unlocked ? "Mod næste gang" : "Fremdrift"}</h3>
      <div className="bjaelke">
        <div
          className="fyld"
          style={{ width: `${achievement.percentage ?? 0}%` }}
        />
      </div>
      <p className="hjaelp fremdriftnote">
        {current} af {threshold}
        {!unlocked && repeatable && " · kan optjenes igen"}
      </p>
    </div>
  );
}

function dato(tidspunkt: number): string {
  return new Date(tidspunkt).toLocaleDateString("da-DK", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
