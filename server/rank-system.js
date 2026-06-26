export const GRANDMASTER_LIMIT = 8;
export const CHALLENGER_LIMIT = 3;
export const PRO_LIMIT = 1;
export const PLACEMENT_MATCHES = 6;
export const PLACEMENT_MAX_LP = 499;

export const TIERS = [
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

export const UNRANKED_TIER = { name: "Unranked", min: 0, accent: "#9b9286" };
export const RANK_SYSTEM_TIERS = [UNRANKED_TIER, ...TIERS];

export function getTierByRawLp(lp) {
  return TIERS.reduce((current, tier) => (lp >= tier.min ? tier : current), TIERS[0]);
}

export function getTierIndex(name) {
  return Math.max(0, RANK_SYSTEM_TIERS.findIndex((tier) => tier.name === name));
}

export function getDisplayTier(entry, rank = Number.POSITIVE_INFINITY) {
  if (isPlacementEntry(entry)) {
    return UNRANKED_TIER;
  }
  return getTier(entry?.lp ?? 0, rank);
}

export function getMatchTierIndex(entry) {
  if (isPlacementEntry(entry)) {
    return getTierIndex(UNRANKED_TIER.name);
  }
  return getTierIndex(getTier(entry?.lp ?? 0, entry?.rank ?? Number.POSITIVE_INFINITY).name);
}

export function getTier(lp, rank = Number.POSITIVE_INFINITY) {
  if (lp >= 900 && rank <= PRO_LIMIT) {
    return getTierByName("Pro");
  }
  if (lp >= 800 && rank <= CHALLENGER_LIMIT) {
    return getTierByName("Challenger");
  }
  if (lp >= 700 && rank <= GRANDMASTER_LIMIT) {
    return getTierByName("Grandmaster");
  }
  if (lp >= 600) {
    return getTierByName("Master");
  }
  return TIERS.filter((tier) => tier.min < 600).reduce(
    (current, tier) => (lp >= tier.min ? tier : current),
    TIERS[0],
  );
}

export function getTierByName(name) {
  return RANK_SYSTEM_TIERS.find((tier) => tier.name === name) ?? TIERS[0];
}

export function isPlacementEntry(entry) {
  return Boolean(entry?.placement && !entry.placement.complete);
}
