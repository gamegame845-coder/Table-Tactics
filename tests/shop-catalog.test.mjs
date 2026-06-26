import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_SHOP_ITEM_IDS,
  EMOTE_PACKS,
  MATCH_COIN_REWARDS,
  SHOP_ITEM_BY_ID,
  SHOP_ITEMS,
} from "../server/shop-catalog.js";

test("shop catalog keeps one lookup entry per item", () => {
  assert.equal(SHOP_ITEM_BY_ID.size, SHOP_ITEMS.length);

  for (const item of SHOP_ITEMS) {
    assert.equal(SHOP_ITEM_BY_ID.get(item.id), item);
    assert.ok(item.price);
    assert.equal(typeof item.price.coins, "number");
  }
});

test("shop catalog includes default owned cosmetics for each equip slot", () => {
  const defaultSlots = new Set(
    SHOP_ITEMS.filter((item) => DEFAULT_SHOP_ITEM_IDS.has(item.id)).map((item) => item.slot),
  );

  assert.ok(defaultSlots.has("boardSkin"));
  assert.ok(defaultSlots.has("stoneSkin"));
  assert.ok(defaultSlots.has("pieceSkin"));
  assert.ok(defaultSlots.has("profileFrame"));
  assert.ok(defaultSlots.has("emotePack"));
});

test("match coin rewards cover supported result modes", () => {
  for (const mode of ["casual", "ranked"]) {
    for (const outcome of ["win", "draw", "loss"]) {
      assert.equal(typeof MATCH_COIN_REWARDS[mode][outcome], "number");
      assert.ok(MATCH_COIN_REWARDS[mode][outcome] > 0);
    }
  }
});

test("emote packs are ready for equipped chat shortcuts", () => {
  for (const [packId, phrases] of Object.entries(EMOTE_PACKS)) {
    assert.ok(SHOP_ITEM_BY_ID.has(packId));
    assert.ok(Array.isArray(phrases));
    assert.ok(phrases.length > 0);
  }
});
