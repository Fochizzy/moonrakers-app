import { belongsToPlayer, type OnlineDataGame, type OnlineDataSeat } from "@/lib/online-data/onlineGameStats";

/** One player asked for help by another, over many games. */
export type HelpLine = {
  helper: OnlineDataSeat;
  leader: OnlineDataSeat;
  /** Missions flown together with this one leading. */
  helped: number;
  helpedWon: number;
  refused: number;
  /** What the helper was paid. */
  prestige: number;
  credits: number;
};

export type FriendLine = {
  key: string;
  name: string;
  games: number;
  iWon: number;
  theyWon: number;
  /** Games with more prestige at the end than the other. The rest were even. */
  ahead: number;
  behind: number;
  theyHelpedMe: HelpLine;
  iHelpedThem: HelpLine;
};

export type OnlineFriendStats = { friends: FriendLine[]; help: HelpLine[] };

const byName = (a: string, b: string) => a.localeCompare(b);

/**
 * How the signed-in player does against each friend, and who helps whom at
 * their tables. Pure, and never part of any ranking.
 */
export function buildOnlineFriendStats(games: readonly OnlineDataGame[]): OnlineFriendStats {
  const lines = new Map<string, HelpLine>();
  const friends = new Map<string, FriendLine>();
  const getHelp = (helper: OnlineDataSeat, leader: OnlineDataSeat): HelpLine => {
    const id = JSON.stringify([helper.key, leader.key]);
    let line = lines.get(id);
    if (!line) {
      line = { helper, leader, helped: 0, helpedWon: 0, refused: 0, prestige: 0, credits: 0 };
      lines.set(id, line);
    }
    return line;
  };

  for (const { seats, log, mySeat, prestige, winner } of games) {
    for (const mission of log.missions) {
      const leader = seats[mission.leader];
      if (!leader || mission.contest || !belongsToPlayer(log, mission.leader, mission.turn)) continue;
      const won = mission.outcome === "success" ? 1 : 0;
      for (const member of mission.crew.slice(1)) {
        const helper = seats[member.seat];
        if (!helper || !belongsToPlayer(log, member.seat, mission.turn)) continue;
        const line = getHelp(helper, leader);
        line.helped += 1;
        line.helpedWon += won;
        line.prestige += member.prestige;
        line.credits += member.credits;
      }
      for (const seat of mission.refused) {
        const helper = seats[seat];
        // A leader who gives up a deal said no to nobody.
        if (helper && seat !== mission.leader && belongsToPlayer(log, seat, mission.turn)) {
          getHelp(helper, leader).refused += 1;
        }
      }
    }

    const me = seats[mySeat];
    if (!me) continue;
    seats.forEach((seat, index) => {
      if (index === mySeat) return;
      let friend = friends.get(seat.key);
      if (!friend) {
        friend = {
          key: seat.key, name: seat.name, games: 0, iWon: 0, theyWon: 0, ahead: 0, behind: 0,
          theyHelpedMe: getHelp(seat, me), iHelpedThem: getHelp(me, seat),
        };
        friends.set(seat.key, friend);
      }
      const lead = (prestige[mySeat] ?? 0) - (prestige[index] ?? 0);
      friend.games += 1;
      if (winner === mySeat) friend.iWon += 1;
      if (winner === index) friend.theyWon += 1;
      if (lead > 0) friend.ahead += 1;
      if (lead < 0) friend.behind += 1;
    });
  }

  return {
    friends: [...friends.values()].sort((a, b) => b.games - a.games || byName(a.name, b.name)),
    help: [...lines.values()]
      .filter((line) => line.helped || line.refused)
      .sort((a, b) =>
        b.helped - a.helped || b.helpedWon - a.helpedWon || a.refused - b.refused ||
        byName(a.helper.name, b.helper.name) || byName(a.leader.name, b.leader.name)),
  };
}
