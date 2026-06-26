import assert from "node:assert/strict";
import { test } from "node:test";

import {
  CHALLENGER_LIMIT,
  GRANDMASTER_LIMIT,
  PLACEMENT_MATCHES,
  PLACEMENT_MAX_LP,
  PRO_LIMIT,
  RANK_SYSTEM_TIERS,
  TIERS,
  UNRANKED_TIER,
  getDisplayTier,
  getMatchTierIndex,
  getTier,
  getTierByName,
  getTierByRawLp,
  getTierIndex,
  isPlacementEntry,
} from "../server/rank-system.js";

test("tier constants preserve the public ladder order", () => {
  assert.equal(PLACEMENT_MATCHES, 6);
  assert.equal(PLACEMENT_MAX_LP, 499);
  assert.deepEqual(
    RANK_SYSTEM_TIERS.map((tier) => tier.name),
    [
      "Unranked",
      "Bronze",
      "Silver",
      "Gold",
      "Platinum",
      "Emerald",
      "Diamond",
      "Master",
      "Grandmaster",
      "Challenger",
      "Pro",
    ],
  );
  assert.deepEqual(
    TIERS.map((tier) => tier.min),
    [0, 100, 200, 300, 400, 500, 600, 700, 800, 900],
  );
});

test("absolute tiers are calculated by raw LP before relative elite tiers", () => {
  assert.equal(getTierByRawLp(0).name, "Bronze");
  assert.equal(getTierByRawLp(299).name, "Gold");
  assert.equal(getTierByRawLp(300).name, "Platinum");
  assert.equal(getTierByRawLp(499).name, "Emerald");
  assert.equal(getTierByRawLp(500).name, "Diamond");
  assert.equal(getTierByRawLp(600).name, "Master");
});

test("elite tiers require both LP and leaderboard rank", () => {
  assert.equal(getTier(700, GRANDMASTER_LIMIT).name, "Grandmaster");
  assert.equal(getTier(700, GRANDMASTER_LIMIT + 1).name, "Master");
  assert.equal(getTier(800, CHALLENGER_LIMIT).name, "Challenger");
  assert.equal(getTier(800, CHALLENGER_LIMIT + 1).name, "Grandmaster");
  assert.equal(getTier(900, PRO_LIMIT).name, "Pro");
  assert.equal(getTier(900, PRO_LIMIT + 1).name, "Challenger");
});

test("placement entries remain unranked until placement is complete", () => {
  const placementEntry = { lp: 900, rank: 1, placement: { complete: false } };
  assert.equal(isPlacementEntry(placementEntry), true);
  assert.equal(getDisplayTier(placementEntry, 1), UNRANKED_TIER);
  assert.equal(getMatchTierIndex(placementEntry), getTierIndex("Unranked"));
});

test("tier lookup falls back safely for unknown names", () => {
  assert.equal(getTierIndex("Bronze"), 1);
  assert.equal(getTierByName("Diamond").name, "Diamond");
  assert.equal(getTierByName("Nope").name, "Bronze");
});
