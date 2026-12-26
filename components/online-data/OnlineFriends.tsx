import React, { useMemo } from "react";

import OnlineLines, { count, times } from "@/components/online-data/OnlineLines";
import { buildOnlineFriendStats, type HelpLine } from "@/lib/online-data/onlineFriendStats";
import type { OnlineDataGame } from "@/lib/online-data/onlineGameStats";

const describeHelp = (line: HelpLine) =>
  [
    ...(line.helped ? [`${line.helpedWon} of ${line.helped} succeeded`] : []),
    ...(line.prestige || line.credits
      ? [`paid ${line.prestige} prestige and ${count(line.credits, "credit")}`]
      : []),
    ...(line.refused ? [`said no ${times(line.refused)}`] : []),
  ].join(", ");

const nameLeader = (line: HelpLine) => (line.leader.name === "You" ? "you" : line.leader.name);

/** How you do against each friend online, and who helps whom. */
export default function OnlineFriends({ games }: { games: readonly OnlineDataGame[] }) {
  const { friends, help } = useMemo(() => buildOnlineFriendStats(games), [games]);
  return (
    <>
      {games.length > 1
        ? friends.map((friend) => (
            <OnlineLines
              key={friend.key}
              title={friend.name}
              empty=""
              lines={[
                {
                  key: "games",
                  title: "Games together",
                  value: String(friend.games),
                  detail: `You won ${friend.iWon}, ${friend.name} won ${friend.theyWon}`,
                },
                {
                  key: "ahead",
                  title: "You finished ahead",
                  value: `${friend.ahead} of ${friend.games}`,
                  detail:
                    friend.games > friend.ahead + friend.behind
                      ? `Even on prestige ${times(friend.games - friend.ahead - friend.behind)}`
                      : "",
                },
                {
                  key: "helped-me",
                  title: `${friend.name} helped you`,
                  value: times(friend.theyHelpedMe.helped),
                  detail: describeHelp(friend.theyHelpedMe),
                },
                {
                  key: "helped-them",
                  title: `You helped ${friend.name}`,
                  value: times(friend.iHelpedThem.helped),
                  detail: describeHelp(friend.iHelpedThem),
                },
              ]}
            />
          ))
        : null}
      <OnlineLines
        title="Who helps whom"
        empty="Nobody has helped anybody yet."
        lines={help.map((line) => ({
          key: `${line.helper.key} ${line.leader.key}`,
          title: `${line.helper.name} helped ${nameLeader(line)}`,
          value: times(line.helped),
          detail: describeHelp(line),
        }))}
      />
    </>
  );
}
