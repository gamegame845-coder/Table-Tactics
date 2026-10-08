export const DEFAULT_DATA = {
  users: {},
  identities: {},
  sessions: {},
  rankSeason: null,
  rankSeasonBase: null,
  rankSeasonArchive: {},
  rankPlacementVersion: null,
  players: { gomoku: {}, chess: {}, baduk: {}, go: {} },
  matches: {},
  reports: {},
  feedback: {},
  systemNotices: {},
  noticeReads: {},
  blocks: {},
  friends: {},
  wallets: {},
  inventory: {},
  equippedCosmetics: {},
  economyTransactions: {},
  recordResets: {},
  directMessages: [],
  lobbyChat: [],
};

export const CATEGORIES = ["gomoku", "chess", "baduk", "go"];
export const NICKNAME_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
export const KOREA_TIME_OFFSET_MS = 9 * 60 * 60 * 1000;
export const MAX_TIMEOUT_MS = 2_147_483_647;
export const RANK_PLACEMENT_SCHEMA_KEY = "rank_placement_schema";
export const RANK_PLACEMENT_SCHEMA_VERSION = "v2";
export const PLACEMENT_MATCHES = 6;
export const PLACEMENT_MAX_LP = 499;
export const PLACEMENT_PREVIOUS_SEASON_FACTOR = 0.55;
export const PLACEMENT_OPPONENT_SCORE_CAP = 120;

export const DEFAULT_EQUIPPED_COSMETICS = {
  boardSkin: "board_royal",
  stoneSkin: "stone_classic",
  pieceSkin: "piece_classic",
  profileFrame: "frame_none",
  emotePack: "emote_courtesy",
};
