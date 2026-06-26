export type CosmeticSlot = "boardSkin" | "stoneSkin" | "pieceSkin" | "profileFrame" | "emotePack";

export type EquippedCosmetics = Record<CosmeticSlot, string> & {
  updatedAt?: string;
};

export const DEFAULT_EQUIPPED_COSMETICS: EquippedCosmetics = {
  boardSkin: "board_royal",
  stoneSkin: "stone_classic",
  pieceSkin: "piece_classic",
  profileFrame: "frame_none",
  emotePack: "emote_courtesy",
};

export function getBoardCosmeticClass(itemId?: string | null) {
  return getCosmeticClass("board-skin", itemId);
}

export function getStoneCosmeticClass(itemId?: string | null) {
  return getCosmeticClass("stone-skin", itemId);
}

export function getPieceCosmeticClass(itemId?: string | null) {
  return getCosmeticClass("piece-skin", itemId);
}

export function getProfileFrameClass(itemId?: string | null) {
  return getCosmeticClass("profile-frame", itemId);
}

function getCosmeticClass(prefix: string, itemId?: string | null) {
  if (!itemId) {
    return "";
  }
  return `${prefix}-${itemId.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}`;
}
