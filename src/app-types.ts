import type { Color, PieceSymbol, Square } from "chess.js";
import type { CosmeticSlot, EquippedCosmetics } from "./cosmetics";
import type { Tier } from "./rank-system";
import type { ServerClock } from "./match-clock";
import type { GoState } from "../shared/go-rules.js";

export type GameCategory = (typeof import("./game-constants").GAME_CATEGORIES)[number];
export type MatchMode = "casual" | "ranked" | "ai";
export type ProfileRecordScope = "total" | "casual" | "ranked";
export type PlayerColor = "black" | "white";
export type MatchWinner = PlayerColor | "draw";
export type Stone = PlayerColor | null;
export type AiDifficultyId = "beginner" | "normal" | "hard";
export type AuthProviderId = "kakao" | "discord" | "google";
export type ActivityTab = "overview" | "messages" | "friends" | "notices";

export type SystemNotice = { id: string; title: string; body: string; delivery: "notification" | "popup"; createdAt: string; readAt: string | null };
export type ShopItemType = "cosmetic" | "consumable";
export type AuthProvider = {
  id: AuthProviderId;
  label: string;
  configured: boolean;
};

export type RankRecord = {
  rp: number;
  wins: number;
  losses: number;
  draws: number;
  winStreak?: number;
};

export type LeaderboardSeed = {
  id: string;
  name: string;
  rp: number;
  wins: number;
  draws: number;
  losses: number;
  winStreak?: number;
  online?: boolean;
};

export type LeaderboardEntry = LeaderboardSeed & {
  rank: number;
  tier: Tier;
  isCurrent?: boolean;
  placement?: PlacementSummary;
};

export type ChessHistoryMove = {
  color: Color;
  from: Square;
  to: Square;
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  san: string;
  lan: string;
};

export type ServerLeaderboardEntry = {
  id: string;
  name: string;
  lp: number;
  wins: number;
  draws: number;
  losses: number;
  winStreak?: number;
  online?: boolean;
  rank: number;
  tier: Tier;
  placement?: PlacementSummary;
};

export type Cutline = {
  name: string;
  lp: number;
  accent: string;
};

export type DistributionRow = {
  name: string;
  count: number;
  accent: string;
};

export type RankSeason = {
  id: string;
  seasonNumber?: number;
  label: string;
  nextResetAt: string;
  startsAt?: string | null;
  endsAt?: string | null;
  archivedAt?: string | null;
  current?: boolean;
};

export type SeasonRankingSnapshot = {
  season?: RankSeason;
  leaderboard: ServerLeaderboardEntry[];
  cutlines: Cutline[];
  distribution: DistributionRow[];
  pointLabel: string;
};

export type PlacementSummary = {
  games: number;
  required: number;
  remaining: number;
  complete: boolean;
  wins: number;
  draws: number;
  losses: number;
  moveScore: number;
  opponentScore: number;
  totalMoves: number;
  baseLp: number;
  previousLp: number;
  maxLp: number;
};

export type RankingSnapshot = {
  season?: RankSeason;
  seasons?: RankSeason[];
  seasonRankings?: Record<string, SeasonRankingSnapshot>;
  currentBySeason?: Record<string, ServerLeaderboardEntry>;
  leaderboard: ServerLeaderboardEntry[];
  current: ServerLeaderboardEntry;
  cutlines: Cutline[];
  distribution: DistributionRow[];
  pointLabel: string;
};

export type RankPromotionNotice = {
  category: GameCategory;
  fromTier: Tier;
  toTier: Tier;
  direction: "promotion" | "demotion";
  previousLp: number;
  lp: number;
  rank: number;
};

export type RankResultNotice = {
  category: GameCategory;
  outcome: "win" | "loss" | "draw";
  lpDelta: number;
  previousLp: number;
  lp: number;
  rank: number;
  tier: Tier;
  placement?: PlacementSummary | null;
  placementCompleted?: boolean;
};

export type MatchCoinReward = {
  coins: number;
  credits: number;
  outcome: "win" | "loss" | "draw";
};

export type PlacementNotice = {
  category: GameCategory;
  tier: Tier;
  lp: number;
  rank: number;
  placement: PlacementSummary;
};

export type OnlineRankings = Record<GameCategory, RankingSnapshot>;

export type ChatMessage = {
  id: string;
  userId: string;
  nickname: string;
  body: string;
  createdAt: string;
};

export type DirectMessage = {
  id: string;
  senderUserId: string;
  receiverUserId: string;
  senderNickname: string;
  receiverNickname: string;
  body: string;
  createdAt: string;
};

export type FriendshipStatus = "self" | "none" | "sent" | "received" | "friends";

export type ProfileRelationship = {
  isSelf: boolean;
  isBlockedByViewer: boolean;
  isBlockedByTarget: boolean;
  friendship: FriendshipStatus;
};

export type PublicRank = {
  category: GameCategory;
  rank: number;
  tier: Tier;
  lp: number;
  wins: number;
  draws: number;
  losses: number;
  winStreak: number;
  placement?: PlacementSummary;
};

export type MatchRecordStats = {
  wins: number;
  draws: number;
  losses: number;
  winStreak: number;
};

export type ProfileRecordSummary = MatchRecordStats & {
  categories: Record<GameCategory, MatchRecordStats>;
};

export type PublicProfile = {
  id: string;
  nickname: string;
  authProviders: AuthProviderId[];
  joinedAt: string;
  rankSeasons?: RankSeason[];
  ranks: Record<GameCategory, PublicRank>;
  rankHistory?: Record<GameCategory, Record<string, PublicRank>>;
  records?: Record<ProfileRecordScope, ProfileRecordSummary>;
  totals: {
    lp: number;
    wins: number;
    draws: number;
    losses: number;
    winStreak: number;
  };
  primaryTier: Tier;
  cosmetics?: EquippedCosmetics;
  recordResetAt?: string | null;
  relationship?: ProfileRelationship | null;
};

export type ShopItem = {
  id: string;
  type: ShopItemType;
  slot?: CosmeticSlot;
  category: string;
  name: string;
  description: string;
  price: {
    coins: number;
    credits: number;
  };
  defaultOwned?: boolean;
};

export type ShopState = {
  items: ShopItem[];
  wallet: {
    coins: number;
    credits: number;
  };
  inventory: Record<string, number>;
  equipped: EquippedCosmetics;
  recordResetAt?: string | null;
  emotes: string[];
};

export type SocialTarget = {
  id: string;
  nickname: string;
};

export type ReportReasonId = "cheating" | "abuse" | "stalling" | "exploit" | "ranking";

export type ReportTarget = SocialTarget & {
  matchId?: string;
};

export type ModerationNotice = {
  tone: "report" | "block";
  title: string;
  detail: string;
};

export type AuthUser = {
  id: string;
  nickname: string;
  authProviders: AuthProviderId[];
  status: string;
  nicknameChangedAt: string | null;
  nextNicknameChangeAt: string | null;
  canChangeNickname: boolean;
  needsNicknameSetup: boolean;
  onlineAccess: boolean;
};

export type CasualRoomStatus = "waiting" | "playing";

export type CasualRoomParticipant = {
  id: string;
  name: string;
  tier: string;
  rank: number;
  lp: number;
};

export type CasualRoomSummary = {
  id: string;
  category: GameCategory;
  status: CasualRoomStatus;
  hostId: string;
  hostName: string;
  ageSeconds: number;
  snapshotAt: number;
  playerCount: number;
  capacity: number;
  participants: CasualRoomParticipant[];
  spectatorCount: number;
  spectators: CasualRoomParticipant[];
};

export type CasualRooms = Record<GameCategory, CasualRoomSummary[]>;

export type RankedActivitySummary = {
  rooms: number;
  players: number;
  waiting: number;
};

export type RankedActivity = Record<GameCategory, RankedActivitySummary>;

export type DrawOffer = {
  fromColor: PlayerColor;
  fromUserId: string;
  fromName: string;
  createdAt: string;
};

export type OnlineRoom = {
  id: string;
  category: GameCategory;
  mode: MatchMode;
  role?: "player" | "spectator";
  createdAt?: string;
  yourColor: PlayerColor | null;
  turn: PlayerColor | null;
  turnExpiresAt?: string | null;
  clock?: ServerClock | null;
  players: Record<PlayerColor, { id: string; name: string; cosmetics: EquippedCosmetics } | null>;
  boardSkin?: string;
  boardOwnerColor?: PlayerColor | null;
  board?: Stone[][];
  moves?: GomokuMove[];
  baduk?: BadukRoomState;
  go?: Omit<GoState, "positionHistory">;
  fen?: string;
  history?: ChessHistoryMove[];
  chat?: ChatMessage[];
  drawOffer?: DrawOffer | null;
  spectators?: CasualRoomParticipant[];
  spectatorCount?: number;
  result?: MatchResult | null;
  promotion?: RankPromotionNotice | null;
  rankResult?: RankResultNotice | null;
  coinReward?: MatchCoinReward | null;
};

export type OnlineClient = {
  connected: boolean;
  authenticated: boolean;
  authLoading: boolean;
  authProviders: AuthProvider[];
  user: AuthUser | null;
  playerId: string;
  playerName: string;
  onlineCount: number;
  queueStatus: "idle" | "waiting" | "room";
  queueCategory: GameCategory | null;
  queueMode: MatchMode | null;
  queueStartedAt: number | null;
  room: OnlineRoom | null;
  reconnectDeadlineAt: string | null;
  casualRooms: CasualRooms;
  rankedActivity: RankedActivity;
  rankings: OnlineRankings | null;
  shop: ShopState | null;
  lobbyChat: ChatMessage[];
  directMessages: DirectMessage[];
  systemNotices: SystemNotice[];
  markNoticesRead: (ids: string[]) => Promise<void>;
  friendRequests: PublicProfile[];
  socialRevision: number;
  promotionNotice: RankPromotionNotice | null;
  placementNotice: PlacementNotice | null;
  error: string | null;
  login: (provider: AuthProviderId) => void;
  logout: () => void;
  setPlayerName: (name: string) => void;
  saveNickname: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  findMatch: (category: GameCategory, mode: MatchMode) => void;
  createCasualRoom: (category: GameCategory) => void;
  joinCasualRoom: (roomId: string) => void;
  spectateCasualRoom: (roomId: string) => void;
  reportUser: (reportedUserId: string, matchId?: string, reasons?: ReportReasonId[], detail?: string) => Promise<void>;
  blockUser: (blockedUserId: string) => Promise<void>;
  unblockUser: (blockedUserId: string) => Promise<void>;
  sendFriendRequest: (friendUserId: string) => Promise<ProfileRelationship>;
  removeFriend: (friendUserId: string) => Promise<ProfileRelationship>;
  sendDirectMessage: (receiverUserId: string, body: string) => Promise<void>;
  purchaseShopItem: (itemId: string) => Promise<void>;
  equipShopItem: (itemId: string) => Promise<void>;
  useShopItem: (itemId: string) => Promise<void>;
  searchProfiles: (query: string) => Promise<PublicProfile[]>;
  loadProfile: (profileId: string) => Promise<PublicProfile>;
  sendLobbyChat: (body: string) => boolean;
  sendRoomChat: (body: string) => boolean;
  cancelQueue: () => void;
  leaveRoom: () => void;
  dismissPromotionNotice: () => void;
  dismissPlacementNotice: () => void;
  sendGomokuMove: (row: number, col: number) => void;
  sendBadukMove: (row: number, col: number) => void;
  passBadukTurn: () => void;
  updateGoScoring: (action: "toggleDead" | "accept" | "resume", revision: number, row?: number, col?: number) => void;
  sendChessMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
  offerDraw: () => void;
  respondDrawOffer: (accept: boolean) => void;
  cancelDrawOffer: () => void;
  resign: () => void;
};

export type MatchResult = {
  winner: MatchWinner;
  title: string;
  detail: string;
};

export type GomokuMove = {
  row?: number;
  col?: number;
  color: PlayerColor;
  number: number;
  pass?: boolean;
  captures?: number;
};

export type BadukRoomState = {
  captures: Record<PlayerColor, number>;
  komi: number;
  passCount: number;
  previousBoardKey?: string | null;
};

export type AiMatchConfig = {
  id: string;
  category: GameCategory;
  difficulty: AiDifficultyId;
  playerSide: PlayerColor;
  startedAt: number;
};

export type PendingPromotion = {
  from: Square;
  to: Square;
  color: Color;
};

export type BoardPoint = {
  row: number;
  col: number;
};

export type ScoredPoint = BoardPoint & {
  score: number;
};

export type ScoredChessMove = {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
  score: number;
};

export type GomokuThreatSummary = {
  maxLength: number;
  openFour: number;
  four: number;
  openThree: number;
  three: number;
};
