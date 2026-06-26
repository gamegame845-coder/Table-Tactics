export type Tier = {
  name: string;
  min: number;
  accent: string;
};

export type PlacementSummaryLike = {
  games: number;
  required: number;
  complete: boolean;
  wins: number;
  draws: number;
  losses: number;
  moveScore: number;
  opponentScore: number;
  baseLp: number;
  maxLp: number;
};

export type RankProgressEntry = {
  rp: number;
  rank: number;
  tier: Tier;
  placement?: PlacementSummaryLike;
};

export const TIERS: Tier[] = [
  { name: "Bronze", min: 0, accent: "#b87443" },
  { name: "Silver", min: 100, accent: "#b8c1c8" },
  { name: "Gold", min: 200, accent: "#e2b85d" },
  { name: "Platinum", min: 300, accent: "#78d5c3" },
  { name: "Emerald", min: 400, accent: "#2fc77a" },
  { name: "Diamond", min: 500, accent: "#67b7ff" },
  { name: "Master", min: 600, accent: "#c77dff" },
  { name: "Grandmaster", min: 700, accent: "#ff6b6b" },
  { name: "Challenger", min: 800, accent: "#f8f1b8" },
  { name: "Pro", min: 900, accent: "#9fdcff" },
];

export const UNRANKED_TIER: Tier = { name: "Unranked", min: 0, accent: "#9b9286" };
export const RANK_SYSTEM_TIERS: Tier[] = [UNRANKED_TIER, ...TIERS];

export const GRANDMASTER_LIMIT = 8;
export const CHALLENGER_LIMIT = 3;
export const PRO_LIMIT = 1;
export const POINT_LABEL = "LP";

export function getTierOrder(name: string) {
  return Math.max(0, RANK_SYSTEM_TIERS.findIndex((tier) => tier.name === name));
}

export function getDefaultCutlines() {
  return TIERS.map((tier) => ({
    name: tier.name,
    lp: tier.min,
    accent: tier.accent,
  }));
}

export function getEmptyDistribution() {
  return RANK_SYSTEM_TIERS.map((tier) => ({
    name: tier.name,
    count: 0,
    accent: tier.accent,
  }));
}

export function getTier(rp: number, rank = Number.POSITIVE_INFINITY) {
  if (rp >= 900 && rank <= PRO_LIMIT) {
    return getTierByName("Pro");
  }

  if (rp >= 800 && rank <= CHALLENGER_LIMIT) {
    return getTierByName("Challenger");
  }

  if (rp >= 700 && rank <= GRANDMASTER_LIMIT) {
    return getTierByName("Grandmaster");
  }

  if (rp >= 600) {
    return getTierByName("Master");
  }

  return TIERS.filter((tier) => tier.min < 600).reduce(
    (current, tier) => (rp >= tier.min ? tier : current),
    TIERS[0],
  );
}

export function getTierByName(name: string) {
  return RANK_SYSTEM_TIERS.find((tier) => tier.name === name) ?? TIERS[0];
}

export function getPlacementProjectedTier(placement: PlacementSummaryLike) {
  return getTier(getPlacementProjectedLp(placement));
}

export function formatPlacementRecord(placement: PlacementSummaryLike) {
  return `${placement.wins}승 ${placement.draws}무 ${placement.losses}패`;
}

export function getPlacementWinRate(placement: PlacementSummaryLike) {
  const played = placement.wins + placement.draws + placement.losses;
  if (!played) {
    return 0;
  }
  return Math.round((placement.wins / played) * 100);
}

export function getPlacementProjectedLp(placement: PlacementSummaryLike) {
  const played = Math.max(1, placement.wins + placement.draws + placement.losses);
  const winRate = placement.wins / played;
  const outcomeScore = placement.wins * 55 + placement.draws * 22 - placement.losses * 18;
  const rawLp =
    placement.baseLp +
    outcomeScore +
    placement.moveScore +
    placement.opponentScore +
    getPlacementWinRateBonus(winRate);
  return Math.min(placement.maxLp, Math.max(0, Math.round(rawLp)));
}

export function getPlacementWinRateBonus(winRate: number) {
  if (winRate >= 1) {
    return 65;
  }
  if (winRate >= 5 / 6) {
    return 60;
  }
  if (winRate >= 4 / 6) {
    return 30;
  }
  if (winRate >= 0.5) {
    return 10;
  }
  return 0;
}

export function getTierProgress(entry: RankProgressEntry) {
  if (entry.placement && !entry.placement.complete) {
    return Math.round((entry.placement.games / entry.placement.required) * 100);
  }

  if (entry.tier.name === "Pro") {
    return 100;
  }

  if (entry.tier.name === "Challenger") {
    if (entry.rp < 900) {
      return Math.round(((entry.rp - 800) / 100) * 100);
    }
    return Math.max(20, Math.round((PRO_LIMIT / entry.rank) * 100));
  }

  if (entry.rp < 600) {
    const tier = getTier(entry.rp);
    const next = TIERS.find((candidate) => candidate.min > entry.rp);
    if (!next) {
      return 100;
    }
    return Math.round(((entry.rp - tier.min) / (next.min - tier.min)) * 100);
  }

  if (entry.rp < 700) {
    return Math.round(((entry.rp - 600) / 100) * 100);
  }

  if (entry.rank > GRANDMASTER_LIMIT) {
    return Math.max(8, Math.round((GRANDMASTER_LIMIT / entry.rank) * 100));
  }

  if (entry.rp < 800) {
    return Math.round(((entry.rp - 700) / 100) * 100);
  }

  return Math.max(20, Math.round((CHALLENGER_LIMIT / entry.rank) * 100));
}
