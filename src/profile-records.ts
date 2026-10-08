import { GAME_CATEGORIES } from "./game-constants";
import type { GameCategory } from "./app-types";
export type { GameCategory } from "./app-types";
export type ProfileRecordScope = "total" | "casual" | "ranked";

export type MatchRecordStats = {
  wins: number;
  draws: number;
  losses: number;
  winStreak: number;
};

export type ProfileRecordSummary = MatchRecordStats & {
  categories: Record<GameCategory, MatchRecordStats>;
};

export type PublicRankLike = {
  wins: number;
  draws: number;
  losses: number;
  winStreak: number;
};

export type PublicProfileLike = {
  ranks: Record<GameCategory, PublicRankLike>;
  records?: Record<ProfileRecordScope, ProfileRecordSummary>;
  totals: MatchRecordStats;
};

export function getProfileRecordSummary(profile: PublicProfileLike, scope: ProfileRecordScope) {
  return profile.records?.[scope] ?? getFallbackProfileRecords(profile)[scope];
}

export function getFallbackProfileRecords(
  profile: PublicProfileLike,
): Record<ProfileRecordScope, ProfileRecordSummary> {
  const rankedCategories = Object.fromEntries(
    GAME_CATEGORIES.map((category) => [category, getRecordStatsFromRank(profile.ranks[category])]),
  ) as Record<GameCategory, MatchRecordStats>;
  const casualCategories = Object.fromEntries(
    GAME_CATEGORIES.map((category) => [category, createEmptyRecordStats()]),
  ) as Record<GameCategory, MatchRecordStats>;
  const totalCategories = { ...rankedCategories };
  return {
    total: createRecordSummary(totalCategories),
    casual: createRecordSummary(casualCategories),
    ranked: createRecordSummary(rankedCategories),
  };
}

export function createRecordSummary(categories: Record<GameCategory, MatchRecordStats>): ProfileRecordSummary {
  const summary = mergeRecordStats(...Object.values(categories));
  return {
    ...summary,
    categories,
  };
}

export function mergeRecordStats(...records: MatchRecordStats[]): MatchRecordStats {
  return records.reduce(
    (sum, record) => ({
      wins: sum.wins + record.wins,
      draws: sum.draws + record.draws,
      losses: sum.losses + record.losses,
      winStreak: Math.max(sum.winStreak, record.winStreak ?? 0),
    }),
    createEmptyRecordStats(),
  );
}

export function getRecordStatsFromRank(rank?: PublicRankLike): MatchRecordStats {
  if (!rank) return createEmptyRecordStats();
  return {
    wins: rank.wins,
    draws: rank.draws,
    losses: rank.losses,
    winStreak: rank.winStreak,
  };
}

export function createEmptyRecordStats(): MatchRecordStats {
  return { wins: 0, draws: 0, losses: 0, winStreak: 0 };
}

export function getRecordTotal(record: MatchRecordStats) {
  return record.wins + record.draws + record.losses;
}

export function getRecordWinRate(record: MatchRecordStats) {
  const total = getRecordTotal(record);
  if (total === 0) {
    return "-";
  }
  return `${Math.round((record.wins / total) * 100)}%`;
}

export function getPublicProfileWinRate(profile: PublicProfileLike) {
  const record = profile.records?.total ?? profile.totals;
  return getRecordWinRate(record);
}

export function getRecordStats(record: MatchRecordStats) {
  return [
    { label: "전", value: getRecordTotal(record) },
    { label: "승", value: record.wins },
    { label: "무", value: record.draws },
    { label: "패", value: record.losses },
    { label: "연승", value: record.winStreak },
  ];
}

export function getRecordDetailStats(record: MatchRecordStats) {
  return [
    { label: "승", value: record.wins },
    { label: "무", value: record.draws },
    { label: "패", value: record.losses },
    { label: "연승", value: record.winStreak },
  ];
}
