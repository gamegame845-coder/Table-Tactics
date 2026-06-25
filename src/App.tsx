import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Chess,
  type Color,
  type Move,
  type PieceSymbol,
  type Square,
} from "chess.js";
import {
  ArrowLeft,
  Bell,
  Bot,
  Check,
  ChevronRight,
  Circle,
  Clock,
  Crown,
  DoorOpen,
  Eye,
  Flag,
  History,
  Info,
  LayoutGrid,
  ListPlus,
  LogIn,
  LogOut,
  Mail,
  Medal,
  MessageCircle,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShoppingBag,
  Gem,
  Palette,
  Swords,
  Trash2,
  Trophy,
  UserPen,
  UserPlus,
  UserRound,
  Users,
  Wifi,
  X,
} from "lucide-react";

if (typeof window !== "undefined" && "scrollRestoration" in window.history) {
  window.history.scrollRestoration = "manual";
}

type GameCategory = "gomoku" | "chess" | "baduk";
type MatchMode = "casual" | "ranked" | "ai";
type ProfileRecordScope = "total" | "casual" | "ranked";
type PlayerColor = "black" | "white";
type MatchWinner = PlayerColor | "draw";
type Stone = PlayerColor | null;
type AiDifficultyId = "beginner" | "normal" | "hard";
type AuthProviderId = "kakao" | "discord" | "google";
type ActivityTab = "overview" | "messages" | "friends";
type ShopItemType = "cosmetic" | "consumable";
type CosmeticSlot = "boardSkin" | "stoneSkin" | "pieceSkin" | "profileFrame" | "emotePack";

type AuthProvider = {
  id: AuthProviderId;
  label: string;
  configured: boolean;
};

type RankRecord = {
  rp: number;
  wins: number;
  losses: number;
  draws: number;
  winStreak?: number;
};

type Tier = {
  name: string;
  min: number;
  accent: string;
};

type LeaderboardSeed = {
  id: string;
  name: string;
  rp: number;
  wins: number;
  draws: number;
  losses: number;
  winStreak?: number;
  online?: boolean;
};

type LeaderboardEntry = LeaderboardSeed & {
  rank: number;
  tier: Tier;
  isCurrent?: boolean;
  placement?: PlacementSummary;
};

type ChessHistoryMove = {
  color: Color;
  from: Square;
  to: Square;
  piece: PieceSymbol;
  captured?: PieceSymbol;
  promotion?: PieceSymbol;
  san: string;
  lan: string;
};

type ServerLeaderboardEntry = {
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

type Cutline = {
  name: string;
  lp: number;
  accent: string;
};

type DistributionRow = {
  name: string;
  count: number;
  accent: string;
};

type RankSeason = {
  id: string;
  seasonNumber?: number;
  label: string;
  nextResetAt: string;
};

type PlacementSummary = {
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

type RankingSnapshot = {
  season?: RankSeason;
  leaderboard: ServerLeaderboardEntry[];
  current: ServerLeaderboardEntry;
  cutlines: Cutline[];
  distribution: DistributionRow[];
  pointLabel: string;
};

type RankPromotionNotice = {
  category: GameCategory;
  fromTier: Tier;
  toTier: Tier;
  direction: "promotion" | "demotion";
  previousLp: number;
  lp: number;
  rank: number;
};

type RankResultNotice = {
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

type MatchCoinReward = {
  coins: number;
  credits: number;
  outcome: "win" | "loss" | "draw";
};

type PlacementNotice = {
  category: GameCategory;
  tier: Tier;
  lp: number;
  rank: number;
  placement: PlacementSummary;
};

type OnlineRankings = Record<GameCategory, RankingSnapshot>;

type ChatMessage = {
  id: string;
  userId: string;
  nickname: string;
  body: string;
  createdAt: string;
};

type DirectMessage = {
  id: string;
  senderUserId: string;
  receiverUserId: string;
  senderNickname: string;
  receiverNickname: string;
  body: string;
  createdAt: string;
};

type FriendshipStatus = "self" | "none" | "sent" | "received" | "friends";

type ProfileRelationship = {
  isSelf: boolean;
  isBlockedByViewer: boolean;
  isBlockedByTarget: boolean;
  friendship: FriendshipStatus;
};

type PublicRank = {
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

type MatchRecordStats = {
  wins: number;
  draws: number;
  losses: number;
  winStreak: number;
};

type ProfileRecordSummary = MatchRecordStats & {
  categories: Record<GameCategory, MatchRecordStats>;
};

type PublicProfile = {
  id: string;
  nickname: string;
  joinedAt: string;
  ranks: Record<GameCategory, PublicRank>;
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

type EquippedCosmetics = Record<CosmeticSlot, string> & {
  updatedAt?: string;
};

type ShopItem = {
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

type ShopState = {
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

type SocialTarget = {
  id: string;
  nickname: string;
};

type ReportReasonId = "cheating" | "abuse" | "stalling" | "exploit" | "ranking";

type ReportTarget = SocialTarget & {
  matchId?: string;
};

type ModerationNotice = {
  tone: "report" | "block";
  title: string;
  detail: string;
};

type AuthUser = {
  id: string;
  nickname: string;
  status: string;
  nicknameChangedAt: string | null;
  nextNicknameChangeAt: string | null;
  canChangeNickname: boolean;
  needsNicknameSetup: boolean;
};

type CasualRoomStatus = "waiting" | "playing";

type CasualRoomParticipant = {
  id: string;
  name: string;
  tier: string;
  rank: number;
  lp: number;
};

type CasualRoomSummary = {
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

type CasualRooms = Record<GameCategory, CasualRoomSummary[]>;

type RankedActivitySummary = {
  rooms: number;
  players: number;
  waiting: number;
};

type RankedActivity = Record<GameCategory, RankedActivitySummary>;

type DrawOffer = {
  fromColor: PlayerColor;
  fromUserId: string;
  fromName: string;
  createdAt: string;
};

type OnlineRoom = {
  id: string;
  category: GameCategory;
  mode: MatchMode;
  role?: "player" | "spectator";
  createdAt?: string;
  yourColor: PlayerColor | null;
  turn: PlayerColor | null;
  turnExpiresAt?: string | null;
  players: Record<PlayerColor, { id: string; name: string } | null>;
  board?: Stone[][];
  moves?: GomokuMove[];
  baduk?: BadukRoomState;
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

type OnlineClient = {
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
  friendRequests: PublicProfile[];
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
  sendChessMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
  offerDraw: () => void;
  respondDrawOffer: (accept: boolean) => void;
  cancelDrawOffer: () => void;
  resign: () => void;
};

type MatchResult = {
  winner: MatchWinner;
  title: string;
  detail: string;
};

type GomokuMove = {
  row?: number;
  col?: number;
  color: PlayerColor;
  number: number;
  pass?: boolean;
  captures?: number;
};

type BadukRoomState = {
  captures: Record<PlayerColor, number>;
  komi: number;
  passCount: number;
  previousBoardKey?: string | null;
};

type AiMatchConfig = {
  id: string;
  category: GameCategory;
  difficulty: AiDifficultyId;
  playerSide: PlayerColor;
  startedAt: number;
};

type PendingPromotion = {
  from: Square;
  to: Square;
  color: Color;
};

type BoardPoint = {
  row: number;
  col: number;
};

type ScoredPoint = BoardPoint & {
  score: number;
};

type ScoredChessMove = {
  from: Square;
  to: Square;
  promotion?: PieceSymbol;
  score: number;
};

type GomokuThreatSummary = {
  maxLength: number;
  openFour: number;
  four: number;
  openThree: number;
  three: number;
};

const GAME_CATEGORIES: GameCategory[] = ["gomoku", "chess", "baduk"];
const BOARD_SIZE = 15;
const BADUK_BOARD_SIZE = 9;
const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const BADUK_KOMI = 5.5;
const DIRECTIONS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
] as const;
const ORTHOGONAL_DIRECTIONS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

const TIERS: Tier[] = [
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

const UNRANKED_TIER: Tier = { name: "Unranked", min: 0, accent: "#9b9286" };
const RANK_SYSTEM_TIERS: Tier[] = [UNRANKED_TIER, ...TIERS];

const GRANDMASTER_LIMIT = 8;
const CHALLENGER_LIMIT = 3;
const PRO_LIMIT = 1;
const POINT_LABEL = "LP";
const DEFAULT_EQUIPPED_COSMETICS: EquippedCosmetics = {
  boardSkin: "board_royal",
  stoneSkin: "stone_classic",
  pieceSkin: "piece_classic",
  profileFrame: "frame_none",
  emotePack: "emote_courtesy",
};
const EMPTY_SHOP_STATE: ShopState = {
  items: [],
  wallet: { coins: 0, credits: 0 },
  inventory: {},
  equipped: DEFAULT_EQUIPPED_COSMETICS,
  recordResetAt: null,
  emotes: [],
};
const SITE_EFFECT_VOLUME = 0.42;
const SITE_EFFECT_VOICE_VOLUME = 0.26;
const MATCH_END_EFFECT_VOLUME = 0.58;
const MATCH_END_VOICE_VOLUME = 0.36;
const CHAT_NOTIFICATION_VOLUME = 0.34;
const MAX_PENDING_AUDIO_PLAYS = 12;
const ROOM_RECONNECT_VIEW_GRACE_MS = 17_000;
const DEFAULT_AUTH_PROVIDERS: AuthProvider[] = [
  { id: "kakao", label: "Kakao", configured: true },
  { id: "discord", label: "Discord", configured: true },
  { id: "google", label: "Google", configured: true },
];

const EMPTY_CASUAL_ROOMS: CasualRooms = {
  gomoku: [],
  chess: [],
  baduk: [],
};
const EMPTY_RANKED_ACTIVITY: RankedActivity = {
  gomoku: { rooms: 0, players: 0, waiting: 0 },
  chess: { rooms: 0, players: 0, waiting: 0 },
  baduk: { rooms: 0, players: 0, waiting: 0 },
};
const PRIVACY_POLICY_PATH = "/privacy";
const PROFILE_RECORD_SCOPE_OPTIONS: Array<{ id: ProfileRecordScope; label: string }> = [
  { id: "total", label: "전체 전적" },
  { id: "casual", label: "일반전 전적" },
  { id: "ranked", label: "랭크 전적" },
];

const REPORT_REASON_OPTIONS: Array<{ id: ReportReasonId; label: string; detail: string }> = [
  { id: "cheating", label: "부정행위", detail: "엔진, 외부 프로그램, 대리 플레이 의심" },
  { id: "abuse", label: "욕설 및 비매너", detail: "채팅, 쪽지, 프로필을 통한 모욕 행위" },
  { id: "stalling", label: "고의 지연", detail: "시간 끌기, 비정상 종료 반복, 대국 방해" },
  { id: "exploit", label: "버그 악용", detail: "규칙, 매칭, 점수 구조의 취약점 악용" },
  { id: "ranking", label: "랭킹 조작", detail: "어뷰징, 승부 조작, 부계정 의심" },
];

const CHESS_GLYPHS: Record<Color, Record<PieceSymbol, string>> = {
  w: {
    p: "♙",
    n: "♘",
    b: "♗",
    r: "♖",
    q: "♕",
    k: "♔",
  },
  b: {
    p: "♟",
    n: "♞",
    b: "♝",
    r: "♜",
    q: "♛",
    k: "♚",
  },
};

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: "폰",
  n: "나이트",
  b: "비숍",
  r: "룩",
  q: "퀸",
  k: "킹",
};

const CHESS_PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

function App() {
  const [category, setCategory] = useState<GameCategory>("gomoku");
  const [mode, setMode] = useState<MatchMode>("casual");
  const [profileId, setProfileId] = useState<string | null>(null);
  const [messageTarget, setMessageTarget] = useState<SocialTarget | null>(null);
  const [mailboxOpen, setMailboxOpen] = useState(false);
  const [friendListOpen, setFriendListOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [moderationNotice, setModerationNotice] = useState<ModerationNotice | null>(null);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [accountDeleteOpen, setAccountDeleteOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(() => isPrivacyPolicyPath());
  const [activeAiMatch, setActiveAiMatch] = useState<AiMatchConfig | null>(null);
  const online = useOnlineClient();
  useSiteAudioUnlock();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const serverSnapshot = online.rankings?.[category] ?? null;
  const leaderboard = useMemo(
    () =>
      serverSnapshot
        ? serverSnapshot.leaderboard.map((entry) => toLeaderboardEntry(entry, entry.id === serverSnapshot.current.id))
        : [],
    [serverSnapshot],
  );
  const currentEntry = serverSnapshot
    ? !serverSnapshot.leaderboard.some((entry) => entry.id === serverSnapshot.current.id)
      ? toLeaderboardEntry(serverSnapshot.current, true)
      : leaderboard.find((entry) => entry.isCurrent) ?? toLeaderboardEntry(serverSnapshot.current, true)
    : makeGuestEntry(online.playerName);
  const currentRecord = {
    rp: currentEntry.rp,
    wins: currentEntry.wins,
    draws: currentEntry.draws,
    losses: currentEntry.losses,
    winStreak: currentEntry.winStreak ?? 0,
  };
  const cutlines = serverSnapshot?.cutlines ?? getDefaultCutlines();
  const distribution = serverSnapshot?.distribution ?? getEmptyDistribution();
  const currentTier = currentEntry.tier;
  const rankTarget = getRankTarget(currentEntry);
  const progress = getTierProgress(currentEntry);
  const totalMatches = currentRecord.wins + currentRecord.draws + currentRecord.losses;
  const activeOnlineRoom = online.room;
  const isSpectatingRoom = activeOnlineRoom?.role === "spectator";
  const playerSide = activeOnlineRoom?.yourColor ?? (category === "chess" ? "white" : "black");
  const activeOpponentColor = activeOnlineRoom?.yourColor === "black" ? "white" : "black";
  const activeOpponent = activeOnlineRoom && !isSpectatingRoom ? activeOnlineRoom.players[activeOpponentColor] : null;
  const nicknameDirty = online.user ? online.playerName.trim() !== online.user.nickname : false;
  const visibleCasualRooms = online.casualRooms[category];
  const selectionLocked = Boolean(activeOnlineRoom || activeAiMatch) || online.queueStatus !== "idle";
  const activeQueueCategory = online.queueCategory ?? category;
  const showRankedQueueModal =
    !activeOnlineRoom && online.queueStatus === "waiting" && online.queueMode === "ranked";

  useEffect(() => {
    if (online.room) {
      setActiveAiMatch(null);
      setCategory(online.room.category);
      setMode(online.room.mode);
      setProfileId(null);
    }
  }, [online.room]);

  useEffect(() => {
    if (online.authenticated) {
      setAuthDialogOpen(false);
    }
  }, [online.authenticated]);

  useEffect(() => {
    function handlePopState() {
      setPrivacyOpen(isPrivacyPolicyPath());
    }
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  function openProfile(nextProfileId: string) {
    setProfileId(nextProfileId);
  }

  function openReportDialog(target: ReportTarget) {
    setModerationNotice(null);
    setReportTarget(target);
  }

  async function submitReport(target: ReportTarget, reasons: ReportReasonId[]) {
    const reasonLabels = reasons.map(getReportReasonLabel).join(", ");
    await online.reportUser(
      target.id,
      target.matchId,
      reasons,
      `${target.nickname} 신고 분야: ${reasonLabels}`,
    );
    setReportTarget(null);
    setModerationNotice({
      tone: "report",
      title: "신고 완료",
      detail: `${target.nickname}님의 신고가 접수되었습니다. 운영 기준에 따라 검토됩니다.`,
    });
  }

  async function blockProfileTarget(target: SocialTarget) {
    await online.blockUser(target.id);
    setModerationNotice({
      tone: "block",
      title: "차단되었습니다",
      detail: `${target.nickname}님과의 매칭 및 상호작용이 제한됩니다.`,
    });
  }

  function openPrivacyPolicy() {
    if (!isPrivacyPolicyPath()) {
      window.history.pushState({ panel: "privacy" }, "", PRIVACY_POLICY_PATH);
    }
    setPrivacyOpen(true);
  }

  function closePrivacyPolicy() {
    setPrivacyOpen(false);
    if (isPrivacyPolicyPath()) {
      window.history.pushState({}, "", "/");
    }
  }

  function goHome() {
    setActiveAiMatch(null);
    setProfileId(null);
    setMessageTarget(null);
    setFriendListOpen(false);
    setReportTarget(null);
    setModerationNotice(null);
    setAuthDialogOpen(false);
    setAccountDeleteOpen(false);
    setPrivacyOpen(false);
    if (isPrivacyPolicyPath()) {
      window.history.pushState({}, "", "/");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function applyRankedResult(_winner: MatchWinner) {
    // Ranked results are applied by the server after online matches finish.
  }

  function startAiMatch(nextCategory: GameCategory, difficulty: AiDifficultyId) {
    if (!online.authenticated) {
      setAuthDialogOpen(true);
      return;
    }

    const nextPlayerSide: PlayerColor = Math.random() < 0.5 ? "black" : "white";
    setCategory(nextCategory);
    setMode("ai");
    setProfileId(null);
    setActiveAiMatch({
      id: `ai-${nextCategory}-${difficulty}-${Date.now()}`,
      category: nextCategory,
      difficulty,
      playerSide: nextPlayerSide,
      startedAt: Date.now(),
    });
  }

  function leaveAiMatch() {
    setActiveAiMatch(null);
  }

  return (
    <div className="app-shell lobby-shell">
      <div className="grain" />
      <header className="top-nav" aria-label="주요 메뉴">
        <button type="button" className="brand-lockup" onClick={goHome} aria-label="Table Tactics 홈으로 이동">
          <img className="brand-mark" src="/table-tactics-mark.png" alt="" aria-hidden="true" />
          <strong className="brand-wordmark">Table Tactics</strong>
        </button>

        <div className="top-controls">
          <div className="segmented top-segmented top-game-segmented" aria-label="게임 선택">
            <button
              className={category === "gomoku" ? "active" : ""}
              onClick={() => setCategory("gomoku")}
              disabled={selectionLocked}
            >
              <Swords size={18} />
              오목
            </button>
            <button
              className={category === "chess" ? "active" : ""}
              onClick={() => setCategory("chess")}
              disabled={selectionLocked}
            >
              <Crown size={18} />
              체스
            </button>
            <button
              className={category === "baduk" ? "active" : ""}
              onClick={() => setCategory("baduk")}
              disabled={selectionLocked}
            >
              <Circle size={18} />
              미니 바둑
            </button>
          </div>

          <div className="segmented top-segmented top-mode-segmented" aria-label="모드 선택">
            <button
              className={mode === "casual" ? "active" : ""}
              onClick={() => setMode("casual")}
              disabled={selectionLocked}
            >
              <Shield size={18} />
              일반
            </button>
            <button
              className={mode === "ranked" ? "active" : ""}
              onClick={() => setMode("ranked")}
              disabled={selectionLocked}
            >
              <Trophy size={18} />
              랭크
            </button>
            <button
              className={mode === "ai" ? "active" : ""}
              onClick={() => setMode("ai")}
              disabled={selectionLocked}
            >
              <Bot size={18} />
              AI
            </button>
          </div>
        </div>

        <div className="top-auth">
          <span className={`connection-dot ${online.connected ? "on" : ""}`}>
            <Wifi size={15} />
            {online.onlineCount}
          </span>
          {online.authenticated ? (
            <>
              <ActivityCenterButton
                online={online}
                onOpenProfile={openProfile}
                onOpenMailbox={() => setMailboxOpen(true)}
              />
              <button
                className="nav-profile"
                onClick={() => online.user && openProfile(online.user.id)}
                style={{ "--tier": currentTier.accent } as React.CSSProperties}
              >
                <UserRound size={17} />
                <div>
                  <strong>{online.user?.nickname ?? "Player"}</strong>
                  <span><InlineTierName name={getRankTierLabel(currentEntry)} /> · {currentEntry.rp} {POINT_LABEL}</span>
                </div>
              </button>
              <button className="auth-button secondary" onClick={online.logout}>
                <LogOut size={16} />
                로그아웃
              </button>
            </>
          ) : (
            <button
              className="auth-button login-entry-button"
              onClick={() => setAuthDialogOpen(true)}
              disabled={online.authLoading}
            >
              <LogIn size={17} />
              로그인
            </button>
          )}
        </div>
      </header>

      {!online.authenticated && authDialogOpen && (
        <AuthProviderDialog online={online} onClose={() => setAuthDialogOpen(false)} />
      )}

      <main className={`arena ${activeOnlineRoom || activeAiMatch ? "match-arena" : "lobby-arena"}`}>
        {activeOnlineRoom ? (
          <>
            <div className="match-kicker">
              <div>
                <span>{activeOnlineRoom.mode === "ranked" ? "Ranked Match" : "Casual Match"}</span>
                <strong>{getCategoryLabel(activeOnlineRoom.category)} 온라인 대국</strong>
              </div>
              {activeOpponent && (
                <div className="moderation-actions compact">
                  <button className="social-action" onClick={() => openProfile(activeOpponent.id)}>
                    <UserRound size={15} />
                    프로필
                  </button>
                  <FriendActionButton
                    online={online}
                    target={{ id: activeOpponent.id, nickname: activeOpponent.name }}
                    compact
                  />
                  <button
                    className="social-action"
                    onClick={() => setMessageTarget({ id: activeOpponent.id, nickname: activeOpponent.name })}
                  >
                    <Mail size={15} />
                    쪽지
                  </button>
                  <button
                    onClick={() =>
                      openReportDialog({
                        id: activeOpponent.id,
                        nickname: activeOpponent.name,
                        matchId: activeOnlineRoom.id,
                      })
                    }
                  >
                    <ShieldAlert size={15} />
                    신고
                  </button>
                  <button
                    onClick={() =>
                      void blockProfileTarget({ id: activeOpponent.id, nickname: activeOpponent.name }).catch(() => {})
                    }
                  >
                    <Shield size={15} />
                    차단
                  </button>
                </div>
              )}
            </div>

            {activeOnlineRoom.category === "gomoku" ? (
              <GomokuGame
                mode={activeOnlineRoom.mode}
                playerSide={playerSide}
                onlineRoom={activeOnlineRoom}
                online={online}
                onRankedResult={applyRankedResult}
              />
            ) : activeOnlineRoom.category === "chess" ? (
              <ChessGame
                mode={activeOnlineRoom.mode}
                playerSide={playerSide}
                onlineRoom={activeOnlineRoom}
                online={online}
                onRankedResult={applyRankedResult}
              />
            ) : (
              <BadukGame
                mode={activeOnlineRoom.mode}
                playerSide={playerSide}
                onlineRoom={activeOnlineRoom}
                online={online}
                onRankedResult={applyRankedResult}
              />
            )}
          </>
        ) : activeAiMatch ? (
          <>
            <div className="match-kicker">
              <div>
                <span>AI 연습전</span>
                <strong>{getCategoryLabel(activeAiMatch.category)} AI 대국</strong>
              </div>
            </div>

            {activeAiMatch.category === "gomoku" ? (
              <GomokuGame
                mode="ai"
                playerSide={activeAiMatch.playerSide}
                onlineRoom={null}
                online={online}
                onRankedResult={applyRankedResult}
                aiMatch={activeAiMatch}
                onReturnToLobby={leaveAiMatch}
              />
            ) : activeAiMatch.category === "chess" ? (
              <ChessGame
                mode="ai"
                playerSide={activeAiMatch.playerSide}
                onlineRoom={null}
                online={online}
                onRankedResult={applyRankedResult}
                aiMatch={activeAiMatch}
                onReturnToLobby={leaveAiMatch}
              />
            ) : (
              <BadukGame
                mode="ai"
                playerSide={activeAiMatch.playerSide}
                onlineRoom={null}
                online={online}
                onRankedResult={applyRankedResult}
                aiMatch={activeAiMatch}
                onReturnToLobby={leaveAiMatch}
              />
            )}
          </>
        ) : profileId ? (
          <ProfileDetailPage
            profileId={profileId}
            online={online}
            onMessageProfile={setMessageTarget}
            onReportProfile={openReportDialog}
            onBlockProfile={blockProfileTarget}
            onBack={() => setProfileId(null)}
          />
        ) : (
          <>
            {online.placementNotice && (
              <PlacementNoticeModal
                notice={online.placementNotice}
                onDismiss={online.dismissPlacementNotice}
              />
            )}
            {online.promotionNotice && (
              <PromotionNotice
                notice={online.promotionNotice}
                onDismiss={online.dismissPromotionNotice}
              />
            )}
            {showRankedQueueModal && (
              <RankedQueueModal
                category={activeQueueCategory}
                online={online}
              />
            )}
            <section className="lobby-hero">
              <div>
                <h1>
                  {mode === "casual"
                    ? "공개 방에서 상대를 선택하세요"
                    : mode === "ranked"
                      ? "비슷한 티어와 랭크 매칭"
                      : "AI 상대와 연습 대국"}
                </h1>
                <p>
                  {mode === "casual"
                    ? "일반 대국은 방을 만들거나 공개 방 목록에서 열린 방을 골라 입장하는 방식으로 진행됩니다."
                    : mode === "ranked"
                      ? "랭크 대국은 방 선택 없이 현재 티어와 LP가 가까운 유저와만 랜덤 매칭됩니다."
                      : "AI 대국은 일반전과 랭크전에서 분리된 연습 모드로 운영되며 전적, LP, 랭킹에 반영되지 않습니다."}
                </p>
              </div>
              <LobbyActions
                category={category}
                mode={mode}
                online={online}
                roomCount={visibleCasualRooms.length}
              />
            </section>

            <div className="lobby-grid">
              <section className="lobby-main-panel">
                {mode === "casual" ? (
                  <CasualRoomBrowser
                    rooms={visibleCasualRooms}
                    online={online}
                    category={category}
                  />
                ) : mode === "ranked" ? (
                  <RankedMatchPanel
                    online={online}
                    currentEntry={currentEntry}
                    rankTarget={rankTarget}
                    season={serverSnapshot?.season}
                  />
                ) : (
                  <AiPracticePanel
                    category={category}
                    authenticated={online.authenticated}
                    onStart={(difficulty) => startAiMatch(category, difficulty)}
                  />
                )}
                <RulePanel category={category} />
                {mode !== "ai" && (
                  <LeaderboardPanel
                    category={category}
                    leaderboard={leaderboard}
                    currentTier={currentTier}
                    cutlines={cutlines}
                    distribution={distribution}
                    hasServerRanking={Boolean(serverSnapshot)}
                    onOpenProfile={openProfile}
                  />
                )}
              </section>

              <aside className="lobby-side-panel">
                <ProfilePanel
                  online={online}
                  currentEntry={currentEntry}
                  currentTier={currentTier}
                  currentRecord={currentRecord}
                  totalMatches={totalMatches}
                  progress={progress}
                  rankTarget={rankTarget}
                  nicknameDirty={nicknameDirty}
                  onOpenProfile={openProfile}
                  onOpenFriends={() => setFriendListOpen(true)}
                  onDeleteAccount={() => setAccountDeleteOpen(true)}
                />
                <ShopPanel online={online} />
                <ProfileSearchPanel
                  online={online}
                  onOpenProfile={openProfile}
                  onMessageProfile={setMessageTarget}
                />
                <LobbyChatPanel online={online} />
              </aside>
            </div>
          </>
        )}
      </main>
      {activeOnlineRoom && online.reconnectDeadlineAt && (
        <ReconnectNoticeModal deadlineAt={online.reconnectDeadlineAt} />
      )}
      {activeOnlineRoom && profileId && (
        <div className="profile-overlay-backdrop" role="presentation" onMouseDown={() => setProfileId(null)}>
          <div className="profile-overlay-panel" onMouseDown={(event) => event.stopPropagation()}>
            <ProfileDetailPage
              profileId={profileId}
              online={online}
              onMessageProfile={setMessageTarget}
              onReportProfile={openReportDialog}
              onBlockProfile={blockProfileTarget}
              onBack={() => setProfileId(null)}
            />
          </div>
        </div>
      )}
      {messageTarget && (
        <QuickMessageDialog
          online={online}
          target={messageTarget}
          onClose={() => setMessageTarget(null)}
        />
      )}
      {mailboxOpen && (
        <MailboxDialog
          online={online}
          onClose={() => setMailboxOpen(false)}
          onMessageProfile={(target) => {
            setMailboxOpen(false);
            setMessageTarget(target);
          }}
        />
      )}
      {friendListOpen && (
        <FriendListDialog
          online={online}
          onClose={() => setFriendListOpen(false)}
          onOpenProfile={(profileId) => {
            setFriendListOpen(false);
            openProfile(profileId);
          }}
          onMessageProfile={(target) => {
            setFriendListOpen(false);
            setMessageTarget(target);
          }}
        />
      )}
      {reportTarget && (
        <ReportDialog
          target={reportTarget}
          onClose={() => setReportTarget(null)}
          onSubmit={submitReport}
        />
      )}
      {moderationNotice && (
        <ModerationNoticeDialog
          notice={moderationNotice}
          onClose={() => setModerationNotice(null)}
        />
      )}
      {online.user?.needsNicknameSetup && <NicknameSetupDialog online={online} />}
      {accountDeleteOpen && (
        <AccountDeleteDialog
          online={online}
          onClose={() => setAccountDeleteOpen(false)}
        />
      )}
      <SiteFooter onOpenPrivacy={openPrivacyPolicy} />
      {privacyOpen && <PrivacyPolicyDialog onClose={closePrivacyPolicy} />}
    </div>
  );

}

function isPrivacyPolicyPath() {
  return typeof window !== "undefined" && window.location.pathname.replace(/\/+$/, "") === PRIVACY_POLICY_PATH;
}

function getCategoryLabel(category: GameCategory) {
  if (category === "gomoku") {
    return "오목";
  }
  if (category === "chess") {
    return "체스";
  }
  return "미니 바둑";
}

function getShopCategoryLabel(category: string) {
  if (category === "board") {
    return "보드 스킨";
  }
  if (category === "stone") {
    return "돌 스킨";
  }
  if (category === "piece") {
    return "체스 말";
  }
  if (category === "profile") {
    return "프로필 장식";
  }
  if (category === "emote") {
    return "대국 문구";
  }
  if (category === "utility") {
    return "기능 아이템";
  }
  return "컬렉션";
}

function isGameCategory(value: unknown): value is GameCategory {
  return typeof value === "string" && GAME_CATEGORIES.includes(value as GameCategory);
}

function isMatchMode(value: unknown): value is MatchMode {
  return value === "casual" || value === "ranked" || value === "ai";
}

function formatQueueElapsed(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

function getCategoryRankLabel(category: GameCategory) {
  if (category === "gomoku") {
    return "오목";
  }
  if (category === "chess") {
    return "체스";
  }
  return "미니 바둑";
}

function getCategoryLadderLabel(category: GameCategory) {
  if (category === "gomoku") {
    return "오목 래더";
  }
  if (category === "chess") {
    return "체스 래더";
  }
  return "미니 바둑 래더";
}

function getCategoryRuleLabel(category: GameCategory) {
  if (category === "gomoku") {
    return "오목 규칙";
  }
  if (category === "chess") {
    return "체스 규칙";
  }
  return "미니 바둑 규칙";
}

function SiteFooter({ onOpenPrivacy }: { onOpenPrivacy: () => void }) {
  return (
    <footer className="site-footer">
      <div>
        <strong>© 2026 Table Tactics.</strong>
        <span>All rights reserved.</span>
      </div>
      <div className="site-footer-actions">
        <span>Contact: Discord @thilde_7</span>
        <a
          href={PRIVACY_POLICY_PATH}
          onClick={(event) => {
            event.preventDefault();
            onOpenPrivacy();
          }}
        >
          개인정보처리방침
        </a>
      </div>
    </footer>
  );
}

function PrivacyPolicyDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="privacy-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="privacy-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button type="button" className="privacy-close" onClick={onClose} aria-label="개인정보처리방침 닫기">
          <X size={18} />
        </button>
        <div className="privacy-heading">
          <span>Table Tactics</span>
          <h2 id="privacy-title">개인정보처리방침</h2>
          <p>시행일: 2026년 6월 21일</p>
        </div>

        <div className="privacy-body">
          <section>
            <h3>1. 처리하는 개인정보 항목</h3>
            <p>
              Table Tactics는 로그인과 온라인 대국 제공을 위해 OAuth 제공자 식별자, 닉네임,
              서비스 내부 회원 ID, 세션 쿠키, 랭크/LP/승무패/연승 기록, 대국 기록, 신고/차단/친구요청,
              로비 채팅, 대국 채팅, 쪽지 내용을 처리합니다.
            </p>
            <p>
              서비스 보안과 오남용 방지를 위해 접속 IP, 접속 시각, 브라우저 정보, 요청 기록이 일시적으로
              처리될 수 있습니다.
            </p>
          </section>

          <section>
            <h3>2. 개인정보 처리 목적</h3>
            <p>
              회원 식별, 로그인 유지, 온라인 대국 매칭, 랭킹 산정, 프로필 표시, 채팅/쪽지/친구 기능 제공,
              부정행위 신고 및 차단 정책 운영, 비정상 접속과 서비스 남용 방지를 위해 개인정보를 처리합니다.
            </p>
          </section>

          <section>
            <h3>3. 보유 및 이용 기간</h3>
            <p>
              회원 정보와 랭크 기록은 서비스 이용 기간 동안 보관합니다. 로비 채팅은 최근 80건, 쪽지는 최근
              500건 범위로 보관되며, 신고/차단/대국 기록은 분쟁 대응과 서비스 안정성 유지를 위해 필요한
              기간 동안 보관할 수 있습니다.
            </p>
          </section>

          <section>
            <h3>4. 외부 서비스 및 제3자 제공</h3>
            <p>
              Table Tactics는 로그인 처리를 위해 카카오, Discord, Google OAuth를 사용할 수 있습니다.
              각 제공자는 로그인 인증 과정에서 자체 정책에 따라 정보를 처리합니다. 법령상 요구가 있거나
              이용자의 동의가 있는 경우를 제외하고 개인정보를 임의로 제3자에게 판매하거나 제공하지 않습니다.
            </p>
          </section>

          <section>
            <h3>5. 개인정보의 안전성 확보 조치</h3>
            <p>
              세션 쿠키는 HttpOnly와 SameSite 속성을 사용하며, 운영 환경에서는 HTTPS와 Secure 쿠키를
              사용합니다. 서버는 Origin 검증, 요청 빈도 제한, WebSocket 연결 제한, 차단 관계 반영,
              데이터베이스 접근 제한을 통해 개인정보와 대국 환경을 보호합니다.
            </p>
          </section>

          <section>
            <h3>6. 이용자의 권리</h3>
            <p>
              이용자는 본인 프로필 확인, 닉네임 변경, 차단 해제, 쪽지 및 친구 요청 관리, 개인정보 처리 관련
              문의를 할 수 있습니다. 개인정보 열람, 정정, 삭제 또는 처리 정지 요청은 아래 문의 창구로
              요청할 수 있습니다.
            </p>
          </section>

          <section>
            <h3>7. 문의 및 개인정보 보호 담당</h3>
            <p>
              개인정보 처리 관련 문의, 신고, 삭제 요청은 Discord <strong>@thilde_7</strong>로 연락해 주세요.
              요청 내용 확인을 위해 본인 계정 식별이 필요한 경우 추가 정보를 요청할 수 있습니다.
            </p>
          </section>
        </div>
      </section>
    </div>
  );
}

function LobbyActions({
  category,
  mode,
  online,
  roomCount,
}: {
  category: GameCategory;
  mode: MatchMode;
  online: OnlineClient;
  roomCount: number;
}) {
  if (!online.authenticated) {
    return (
      <div className="lobby-action-card">
        <strong>로그인이 필요합니다</strong>
        <span>일반전, 랭크전, AI 연습 모두 로그인 후 이용할 수 있습니다.</span>
        <p>우측 상단의 로그인 버튼으로 입장하세요.</p>
      </div>
    );
  }

  if (mode === "ai") {
    return (
      <div className="lobby-action-card">
        <strong>AI 연습 모드</strong>
        <span>사람과의 일반/랭크 대국에서 분리된 개인 연습 공간입니다.</span>
        <p>전적, LP, 랭킹에는 반영되지 않습니다.</p>
      </div>
    );
  }

  if (mode === "ranked") {
    return (
      <div className="lobby-action-card">
        <strong>랭크 매칭</strong>
        <span>상대평가 티어와 LP 기준으로 상대를 찾습니다.</span>
        {online.queueStatus === "waiting" ? (
          <button onClick={online.cancelQueue}>
            <Users size={17} />
            대기 취소
          </button>
        ) : (
          <button onClick={() => online.findMatch(category, "ranked")} disabled={!online.connected}>
            <Search size={17} />
            랭크 매칭 시작
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="lobby-action-card">
      <strong>{roomCount}개 공개 방</strong>
      <span>열린 방을 골라 입장하거나 직접 방을 만들어 상대를 기다릴 수 있습니다. 흑/백은 서버가 랜덤 배정합니다.</span>
      <div className="lobby-action-row">
        {online.queueStatus !== "idle" ? (
          <button onClick={online.cancelQueue}>
            <Users size={17} />
            방 대기 취소
          </button>
        ) : (
          <button onClick={() => online.createCasualRoom(category)} disabled={!online.connected}>
            <ListPlus size={17} />
            방 만들기
          </button>
        )}
      </div>
    </div>
  );
}

function AiPracticePanel({
  category,
  authenticated,
  onStart,
}: {
  category: GameCategory;
  authenticated: boolean;
  onStart: (difficulty: AiDifficultyId) => void;
}) {
  const profile = getAiPracticeProfile(category);
  const [selectedLevel, setSelectedLevel] = useState<AiDifficultyId>("normal");
  const selectedProfile = profile.levels.find((level) => level.id === selectedLevel) ?? profile.levels[1] ?? profile.levels[0];

  return (
    <section className="ai-practice-panel lobby-card" aria-label={`${getCategoryLabel(category)} AI 난이도 선택`}>
      <div className="panel-heading ai-practice-heading">
        <div>
          <span className="section-label">{getCategoryLabel(category)} AI 연습</span>
          <strong>난이도 선택</strong>
        </div>
        <Bot size={24} />
      </div>

      <div className="ai-practice-grid">
        {profile.levels.map((level) => (
          <button
            className={`ai-level-card ${selectedProfile.id === level.id ? "selected" : ""}`}
            key={level.name}
            type="button"
            onClick={() => setSelectedLevel(level.id)}
            aria-pressed={selectedProfile.id === level.id}
          >
            <span>
              <i>{level.name}</i>
              <b aria-hidden="true">{selectedProfile.id === level.id ? <Check size={13} /> : null}</b>
            </span>
            <strong>{level.title}</strong>
            <p>{level.detail}</p>
          </button>
        ))}
      </div>

      <div className="ai-practice-note">
        <Info size={17} />
        <span>{profile.note}</span>
      </div>
      <button className="ai-practice-button" type="button" onClick={() => onStart(selectedProfile.id)} disabled={!authenticated}>
        <Bot size={17} />
        {authenticated ? `${selectedProfile.name} 난이도로 AI 대국 시작` : "로그인 후 AI 대국 시작"}
      </button>
    </section>
  );
}

function getAiPracticeProfile(category: GameCategory) {
  if (category === "gomoku") {
    return {
      title: "오목 AI 상대",
      note: "렌주룰 금수와 마지막 수 표시를 유지한 채 연습 대국으로 연결됩니다.",
      levels: [
        { id: "beginner" as const, name: "입문", title: "기초 응수", detail: "열린 3, 열린 4를 우선 차단하는 연습 상대" },
        { id: "normal" as const, name: "보통", title: "공격 균형", detail: "연속 위협과 방어 수를 같이 계산하는 상대" },
        { id: "hard" as const, name: "어려움", title: "전술 탐색", detail: "후보 수를 좁혀 몇 수 앞을 탐색하는 상대" },
      ],
    };
  }

  if (category === "chess") {
    return {
      title: "체스 AI 상대",
      note: "체스는 향후 엔진 연결로 난이도와 사고 시간을 안정적으로 분리할 수 있습니다.",
      levels: [
        { id: "beginner" as const, name: "입문", title: "합법수 중심", detail: "기본 규칙과 기물 이동을 익히는 상대" },
        { id: "normal" as const, name: "보통", title: "기물 가치", detail: "교환과 체크 위협을 반영하는 상대" },
        { id: "hard" as const, name: "어려움", title: "전술 계산", detail: "체크, 포획, 기물 손익을 깊게 계산하는 상대" },
      ],
    };
  }

  return {
    title: "미니 바둑 AI 상대",
    note: "9x9 미니 바둑은 포획, 패스, 계가 흐름을 연습하는 대국으로 운영됩니다.",
    levels: [
      { id: "beginner" as const, name: "입문", title: "합법수 중심", detail: "둘 수 있는 자리와 포획 흐름을 익히는 상대" },
      { id: "normal" as const, name: "보통", title: "영역 감각", detail: "집과 포획 가능성을 함께 보는 상대" },
      { id: "hard" as const, name: "어려움", title: "끝내기 판단", detail: "패스와 영역 집계를 고려하는 상대" },
    ],
  };
}

function PromotionNotice({
  notice,
  onDismiss,
}: {
  notice: RankPromotionNotice;
  onDismiss: () => void;
}) {
  const isDemotion = notice.direction === "demotion";
  const Icon = isDemotion ? ShieldAlert : Trophy;
  const title = isDemotion ? `${notice.toTier.name} 강등` : `${notice.toTier.name} 승급`;
  const detail = isDemotion
    ? `${notice.fromTier.name}에서 ${notice.toTier.name}로 내려갔습니다.`
    : `${notice.fromTier.name}에서 ${notice.toTier.name}로 올라갔습니다.`;

  return (
    <div className="notice-modal-backdrop rank-change-backdrop" role="dialog" aria-modal="true">
      <section
        className={`promotion-notice-card ${notice.direction}`}
        style={{ "--tier": notice.toTier.accent } as React.CSSProperties}
      >
        <div className="promotion-medal">
          <Icon size={26} />
        </div>
        <div>
          <span>{getCategoryRankLabel(notice.category)} 랭크</span>
          <strong>{title}</strong>
          <p>
            {detail} {notice.previousLp} → {notice.lp} {POINT_LABEL}
            {notice.rank ? ` · 현재 #${notice.rank}` : ""}
          </p>
        </div>
        <button className="rank-change-confirm" onClick={onDismiss}>
          <Check size={16} />
          확인
        </button>
      </section>
    </div>
  );
}

function PlacementNoticeModal({
  notice,
  onDismiss,
}: {
  notice: PlacementNotice;
  onDismiss: () => void;
}) {
  const soundPlayedRef = useRef(false);

  useEffect(() => {
    if (soundPlayedRef.current) {
      return;
    }
    soundPlayedRef.current = true;
    playPlacementCompleteSound();
  }, []);

  const winRate = getPlacementWinRate(notice.placement);
  return (
    <div className="notice-modal-backdrop rank-change-backdrop" role="dialog" aria-modal="true">
      <section
        className="promotion-notice-card placement-result-card"
        style={{ "--tier": notice.tier.accent } as React.CSSProperties}
      >
        <div className="promotion-medal placement-medal">
          <Trophy size={27} />
        </div>
        <div>
          <span>{getCategoryRankLabel(notice.category)} 배치</span>
          <strong>{notice.tier.name} 배치 완료</strong>
          <p>
            6게임 배치 평가 결과 {notice.lp} {POINT_LABEL}로 {notice.tier.name} 티어에 배치되었습니다.
            {notice.rank ? ` 현재 #${notice.rank}` : ""}
          </p>
        </div>
        <div className="placement-result-grid">
          <div>
            <span>전적</span>
            <strong>{formatPlacementRecord(notice.placement)}</strong>
          </div>
          <div>
            <span>승률</span>
            <strong>{winRate}%</strong>
          </div>
          <div>
            <span>빠른 승리 보정</span>
            <strong>{notice.placement.moveScore >= 0 ? "+" : ""}{notice.placement.moveScore}</strong>
          </div>
          <div>
            <span>상대 티어 보너스</span>
            <strong>+{notice.placement.opponentScore}</strong>
          </div>
        </div>
        <button className="rank-change-confirm" onClick={onDismiss}>
          <Check size={16} />
          확인
        </button>
      </section>
    </div>
  );
}

function getLiveRoomAgeSeconds(room: CasualRoomSummary, now: number) {
  return Math.max(0, Math.floor(room.ageSeconds + (now - room.snapshotAt) / 1000));
}

function formatRoomElapsed(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${minutes}분 ${remainingSeconds}초`;
}

function formatWaitingRoomAge(seconds: number) {
  if (seconds < 60) {
    return "방금 생성";
  }
  return `${Math.floor(seconds / 60)}분 대기`;
}

function CasualRoomBrowser({
  rooms,
  online,
  category,
}: {
  rooms: CasualRoomSummary[];
  online: OnlineClient;
  category: GameCategory;
}) {
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [profileRoomId, setProfileRoomId] = useState<string | null>(null);
  const [spectatorRoomId, setSpectatorRoomId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <section className="room-browser lobby-card">
      <div className="panel-heading">
        <div>
          <span className="section-label">{getCategoryLabel(category)} 일반전</span>
          <strong>방 목록</strong>
        </div>
        <span className="room-count">{rooms.length}</span>
      </div>
      <div className={`room-list expanded ${rooms.length > 0 ? "has-rooms" : "is-empty"}`}>
        {rooms.length > 0 ? (
          rooms.map((room) => {
            const elapsedSeconds = getLiveRoomAgeSeconds(room, nowTick);
            const isWaiting = room.status === "waiting";
            const isOwnWaitingRoom = isWaiting && room.hostId === online.playerId;
            const showProfiles = profileRoomId === room.id;
            const showSpectators = spectatorRoomId === room.id;
            const participantNames = room.participants.map((participant) => participant.name).join(" vs ");
            return (
              <div
                className={`room-row ${room.status === "playing" ? "playing" : ""} ${isOwnWaitingRoom ? "waiting-owned" : ""}`}
                key={room.id}
              >
                <div className="room-main">
                  <strong>{participantNames || room.hostName}</strong>
                  <span className="room-subtitle">
                    {room.status === "playing"
                      ? `진행 중 · ${formatRoomElapsed(elapsedSeconds)}`
                      : isOwnWaitingRoom
                        ? `내가 만든 방 · ${formatWaitingRoomAge(elapsedSeconds)}`
                        : formatWaitingRoomAge(elapsedSeconds)}
                  </span>
                </div>
                <div className="room-meta">
                  <div
                    className="room-occupancy"
                    tabIndex={0}
                    onFocus={() => setProfileRoomId(room.id)}
                    onBlur={() => setProfileRoomId(null)}
                    onMouseEnter={() => setProfileRoomId(room.id)}
                    onMouseLeave={() => setProfileRoomId(null)}
                    aria-label={`${room.playerCount}명 접속 중`}
                  >
                    <Users size={14} />
                    <span>{room.playerCount}/{room.capacity}</span>
                  </div>
                  {!isWaiting && (
                    <div
                      className="room-occupancy room-spectator-count"
                      tabIndex={0}
                      onFocus={() => setSpectatorRoomId(room.id)}
                      onBlur={() => setSpectatorRoomId(null)}
                      onMouseEnter={() => setSpectatorRoomId(room.id)}
                      onMouseLeave={() => setSpectatorRoomId(null)}
                      aria-label={`${room.spectatorCount}명 관전 중`}
                    >
                      <Eye size={14} />
                      <span>{room.spectatorCount}</span>
                    </div>
                  )}
                  {isWaiting ? (
                    <button
                      onClick={() => online.joinCasualRoom(room.id)}
                      disabled={isOwnWaitingRoom || !online.authenticated || !online.connected || online.queueStatus !== "idle"}
                    >
                      {isOwnWaitingRoom ? <Clock size={15} /> : <DoorOpen size={15} />}
                      {isOwnWaitingRoom ? "대기 중" : "입장"}
                    </button>
                  ) : (
                    <>
                      <span className="room-status-pill">
                        <Swords size={14} />
                        대국 중
                      </span>
                      <button
                        onClick={() => online.spectateCasualRoom(room.id)}
                        disabled={!online.authenticated || !online.connected || online.queueStatus !== "idle"}
                      >
                        <Eye size={15} />
                        관전
                      </button>
                    </>
                  )}
                </div>
                {showProfiles && room.participants.length > 0 && (
                  <div className="room-profile-strip">
                    {room.participants.map((participant) => (
                      <div className="room-profile-mini" key={participant.id}>
                        <strong>{participant.name}</strong>
                        <span>
                          {participant.tier} · {participant.rank > 0 ? `#${participant.rank}` : "Unranked"} · {participant.lp} {POINT_LABEL}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {showSpectators && (
                  <div className="room-profile-strip spectator-strip">
                    {room.spectators.length > 0 ? (
                      room.spectators.map((spectator) => (
                        <div className="room-profile-mini" key={spectator.id}>
                          <strong>{spectator.name}</strong>
                          <span>
                            {spectator.tier} · {spectator.rank > 0 ? `#${spectator.rank}` : "Unranked"} · {spectator.lp} {POINT_LABEL}
                          </span>
                        </div>
                      ))
                    ) : (
                      <div className="room-profile-mini empty-spectator">
                        <strong>관전 중인 유저 없음</strong>
                        <span>첫 관전자가 될 수 있습니다.</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        ) : (
          <div className="room-empty large">
            <LayoutGrid size={22} />
            <strong>열린 방이 없습니다</strong>
            <span>방을 만들고 상대가 들어오길 기다리거나, 열린 방을 선택해 입장하세요.</span>
          </div>
        )}
      </div>
    </section>
  );
}

function RankedMatchPanel({
  online,
  currentEntry,
  rankTarget,
  season,
}: {
  online: OnlineClient;
  currentEntry: LeaderboardEntry;
  rankTarget: string;
  season?: RankSeason;
}) {
  const placement = currentEntry.placement;
  const isPlacement = Boolean(placement && !placement.complete);
  const projectedTier = placement ? getPlacementProjectedTier(placement) : null;
  return (
    <section className="ranked-lobby lobby-card" style={{ "--tier": currentEntry.tier.accent } as React.CSSProperties}>
      <div className="panel-heading">
        <div>
          <span className="section-label">Ranked Queue</span>
          <strong>{isPlacement ? "Placement Match" : `${currentEntry.tier.name} 매칭`}</strong>
          {season && <em>{season.label}</em>}
        </div>
        <Trophy size={26} />
      </div>
      {placement && !placement.complete ? (
        <>
          <div className="placement-lobby-intro">
            <strong>배치 평가 진행 중</strong>
            <p>6게임 동안 전적, 승률, 빠른 정상 승리, 높은 티어 상대 승리 기록을 반영해 최대 Emerald까지 배치됩니다.</p>
          </div>
          <div className="placement-lobby-stats">
            <div>
              <span>전적</span>
              <strong>{formatPlacementRecord(placement)}</strong>
            </div>
            <div>
              <span>승률</span>
              <strong>{getPlacementWinRate(placement)}%</strong>
            </div>
            <div>
              <span>예상 티어</span>
              <strong className="placement-projected-tier" style={{ "--tier": projectedTier?.accent ?? "#d7b46a" } as React.CSSProperties}>
                {projectedTier?.name ?? "Bronze"}
              </strong>
            </div>
          </div>
          <div className="placement-summary-card">
            <div>
              <span>배치 진행</span>
              <strong>{placement.games}/{placement.required}</strong>
            </div>
            <p>현재 성과 기준 예상이며, 남은 경기 결과에 따라 배치 티어가 달라질 수 있습니다.</p>
          </div>
        </>
      ) : (
        <>
          <div className="ranked-lobby-body">
            <div>
              <span>현재 LP</span>
              <strong>{currentEntry.rp} {POINT_LABEL}</strong>
            </div>
            <div>
              <span>승급 조건</span>
              <strong>{rankTarget}</strong>
            </div>
          </div>
          <p>브론즈부터 다이아몬드까지는 100 LP 단위로 승급하며, 마스터 이상은 상위권 상대평가로 그랜드마스터와 챌린저가 결정됩니다. 진영은 시작 시 서버가 랜덤 배정합니다.</p>
        </>
      )}
      {online.queueStatus === "waiting" && (
        <div className="queue-banner">
          <Clock size={16} />
          상대를 찾는 중입니다.
        </div>
      )}
    </section>
  );
}

function RankedQueueModal({
  category,
  online,
}: {
  category: GameCategory;
  online: OnlineClient;
}) {
  const [now, setNow] = useState(() => Date.now());
  const rankedActivity = online.rankedActivity[category] ?? { rooms: 0, players: 0, waiting: 0 };
  const currentTier = online.rankings?.[category]?.current?.tier ?? UNRANKED_TIER;
  const startedAt = online.queueStartedAt ?? now;
  const elapsedSeconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  const phaseProgress = Math.min(100, Math.round(((elapsedSeconds % 30) / 30) * 100));
  const phaseText =
    elapsedSeconds < 30
      ? "가장 가까운 티어와 LP 범위를 확인 중"
      : elapsedSeconds < 90
        ? "공정 범위 안에서 후보군을 세밀하게 확장 중"
        : "대기 시간이 길어져 허용 범위 안에서 더 넓게 탐색 중";

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="notice-modal-backdrop ranked-queue-backdrop" role="dialog" aria-modal="true">
      <section
        className="ranked-queue-modal"
        style={{ "--tier": currentTier.accent } as React.CSSProperties}
        aria-live="polite"
      >
        <div className="ranked-queue-loader" aria-hidden="true">
          <div className="ranked-queue-ring" />
          <div className="ranked-queue-core">
            <Search size={24} />
          </div>
        </div>

        <div className="ranked-queue-copy">
          <span>{getCategoryLabel(category)} 랭크 매칭</span>
          <strong>상대를 찾고 있습니다</strong>
          <p>{phaseText}</p>
        </div>

        <div className="ranked-queue-timer">
          <span>대기 시간</span>
          <strong>{formatQueueElapsed(elapsedSeconds)}</strong>
        </div>

        <div className="ranked-queue-progress" aria-hidden="true">
          <i style={{ width: `${phaseProgress}%` }} />
        </div>

        <div className="ranked-queue-stats">
          <div>
            <Users size={16} />
            <span>매칭 대기</span>
            <strong>{rankedActivity.waiting}명</strong>
          </div>
          <div>
            <Swords size={16} />
            <span>대국 중</span>
            <strong>{rankedActivity.players}명</strong>
          </div>
          <div>
            <Trophy size={16} />
            <span>진행 대국</span>
            <strong>{rankedActivity.rooms}개</strong>
          </div>
        </div>

        <button className="ranked-queue-cancel" onClick={online.cancelQueue}>
          <X size={16} />
          대기 취소
        </button>
      </section>
    </div>
  );
}

function ProfilePanel({
  online,
  currentEntry,
  currentTier,
  currentRecord,
  totalMatches,
  progress,
  rankTarget,
  nicknameDirty,
  onOpenProfile,
  onOpenFriends,
  onDeleteAccount,
}: {
  online: OnlineClient;
  currentEntry: LeaderboardEntry;
  currentTier: Tier;
  currentRecord: RankRecord;
  totalMatches: number;
  progress: number;
  rankTarget: string;
  nicknameDirty: boolean;
  onOpenProfile: (profileId: string) => void;
  onOpenFriends: () => void;
  onDeleteAccount: () => void;
}) {
  const placement = currentEntry.placement;
  const isPlacement = Boolean(placement && !placement.complete);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const showNicknameSave = nicknameDirty || Boolean(online.user?.needsNicknameSetup);
  const profileFrameClass = getProfileFrameClass(online.shop?.equipped.profileFrame);
  return (
    <section
      className={["profile-panel rank-panel", profileFrameClass].filter(Boolean).join(" ")}
      style={{ "--tier": currentTier.accent } as React.CSSProperties}
    >
      <div className="rank-heading">
        <div>
          <span>프로필</span>
          <strong>{online.authenticated ? online.user?.nickname ?? "Player" : "Guest"}</strong>
        </div>
        <TierBadge tier={currentTier} />
      </div>

      {online.authenticated ? (
        <>
          <label className="name-field">
            <span>닉네임</span>
            <input
              value={online.playerName}
              maxLength={20}
              onChange={(event) => online.setPlayerName(event.target.value)}
            />
          </label>
          <div className="profile-actions">
            {showNicknameSave ? (
              <button
                onClick={() => void online.saveNickname()}
                disabled={!nicknameDirty || (!online.user?.canChangeNickname && !online.user?.needsNicknameSetup)}
              >
                <UserPen size={15} />
                저장
              </button>
            ) : (
              <span className="profile-save-state">
                <Check size={14} />
                저장됨
              </span>
            )}
            <div className="profile-management-menu">
              <button
                className="profile-management-trigger"
                type="button"
                onClick={() => setProfileMenuOpen((current) => !current)}
                aria-expanded={profileMenuOpen}
              >
                <UserRound size={15} />
                프로필 관리
              </button>
              {profileMenuOpen && (
                <div className="profile-management-popover" role="menu" aria-label="프로필 관리">
                  <button
                    type="button"
                    onClick={() => {
                      if (online.user) {
                        onOpenProfile(online.user.id);
                      }
                      setProfileMenuOpen(false);
                    }}
                  >
                    <UserRound size={15} />
                    내 프로필
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenFriends();
                      setProfileMenuOpen(false);
                    }}
                  >
                    <Users size={15} />
                    친구 목록
                  </button>
                  <button
                    className="danger"
                    type="button"
                    onClick={() => {
                      onDeleteAccount();
                      setProfileMenuOpen(false);
                    }}
                  >
                    <Trash2 size={15} />
                    계정 탈퇴
                  </button>
                </div>
              )}
            </div>
          </div>
          {!online.user?.needsNicknameSetup && !online.user?.canChangeNickname && online.user?.nextNicknameChangeAt && (
            <div className="profile-note">
              다음 닉네임 변경: {new Date(online.user.nextNicknameChangeAt).toLocaleDateString("ko-KR")}
            </div>
          )}
          {online.error && <div className="profile-note error">{online.error}</div>}
        </>
      ) : (
        <div className="profile-login-note">
          <LogIn size={17} />
          <span>우측 상단에서 로그인 후 프로필과 랭크가 활성화됩니다.</span>
        </div>
      )}

      <div className="rp-row">
        <span>{isPlacement ? `Placement ${placement?.games ?? 0}/${placement?.required ?? 6}` : `${currentEntry.rp} ${POINT_LABEL}`}</span>
        <span>{rankTarget}</span>
      </div>
      <div className="rank-meter" aria-label="티어 진행도">
        <div style={{ width: `${progress}%` }} />
      </div>
      {placement && !placement.complete && (
        <div className="placement-note">
          <Trophy size={15} />
          <span>배치 완료까지 {placement.remaining}게임 · 최대 Emerald 배치</span>
        </div>
      )}
      <RecordStrip
        className="rank-stats"
        stats={[
          { label: "전", value: totalMatches },
          { label: "승", value: currentRecord.wins },
          { label: "무", value: currentRecord.draws },
          { label: "패", value: currentRecord.losses },
          { label: "연승", value: currentRecord.winStreak ?? 0 },
        ]}
      />
    </section>
  );
}

function ShopPanel({ online }: { online: OnlineClient }) {
  const shop = online.shop ?? EMPTY_SHOP_STATE;
  const [open, setOpen] = useState(false);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const groupedItems = useMemo(() => {
    const groups = new Map<string, ShopItem[]>();
    for (const item of shop.items.filter((shopItem) => shopItem.category !== "emote")) {
      groups.set(item.category, [...(groups.get(item.category) ?? []), item]);
    }
    return [...groups.entries()];
  }, [shop.items]);
  const visibleItemCount = groupedItems.reduce((sum, [, items]) => sum + items.length, 0);

  async function runShopAction(item: ShopItem) {
    if (!online.authenticated) {
      return;
    }
    setBusyItemId(item.id);
    try {
      if (item.type === "consumable" && (shop.inventory[item.id] ?? 0) > 0) {
        await online.useShopItem(item.id);
      } else if (item.type === "cosmetic" && item.slot && (item.defaultOwned || (shop.inventory[item.id] ?? 0) > 0)) {
        await online.equipShopItem(item.id);
      } else {
        await online.purchaseShopItem(item.id);
      }
    } finally {
      setBusyItemId(null);
    }
  }

  if (!open) {
    return (
      <section className="shop-panel shop-launch-card lobby-card">
        <div className="panel-heading">
          <div>
            <span className="section-label">상점</span>
            <strong>Collection Shop</strong>
          </div>
          <ShoppingBag size={18} />
        </div>

        <div className="shop-wallet">
          <div>
            <Gem size={15} />
            <span>{shop.wallet.coins.toLocaleString("ko-KR")}</span>
            <em>Coin</em>
          </div>
          <p>보드, 돌, 체스 말, 프로필 장식과 기능 아이템을 확인합니다.</p>
        </div>

        <button className="shop-open-button" type="button" onClick={() => setOpen(true)}>
          <ShoppingBag size={16} />
          상점 열기
          <span>{visibleItemCount}개</span>
        </button>
      </section>
    );
  }

  return (
    <div className="notice-modal-backdrop shop-modal-backdrop" role="presentation" onMouseDown={() => setOpen(false)}>
      <section className="shop-panel shop-dialog" role="dialog" aria-modal="true" aria-label="Collection Shop" onMouseDown={(event) => event.stopPropagation()}>
      <div className="panel-heading">
        <div>
          <span className="section-label">상점</span>
          <strong>Collection Shop</strong>
        </div>
        <button className="shop-dialog-close" type="button" onClick={() => setOpen(false)} aria-label="상점 닫기">
          <X size={18} />
        </button>
      </div>

      <div className="shop-wallet">
        <div>
          <Gem size={15} />
          <span>{shop.wallet.coins.toLocaleString("ko-KR")}</span>
          <em>Coin</em>
        </div>
        <p>대국 보상으로 모아 꾸미기 아이템을 구매합니다.</p>
      </div>

      {!online.authenticated ? (
        <div className="compact-empty">로그인 후 상점과 인벤토리를 이용할 수 있습니다.</div>
      ) : groupedItems.length ? (
        <div className="shop-groups">
          {groupedItems.map(([category, items]) => (
            <div className="shop-group" key={category}>
              <div className="shop-group-title">
                <Palette size={14} />
                <span>{getShopCategoryLabel(category)}</span>
              </div>
              <div className="shop-items">
                {items.map((item) => {
                  const quantity = shop.inventory[item.id] ?? 0;
                  const owned = Boolean(item.defaultOwned || quantity > 0);
                  const equipped = Boolean(item.slot && shop.equipped[item.slot] === item.id);
                  const usable = item.type === "consumable" && quantity > 0;
                  const affordable = shop.wallet.coins >= item.price.coins && shop.wallet.credits >= item.price.credits;
                  const disabled = busyItemId === item.id || equipped || (!owned && !affordable);
                  return (
                    <article className={`shop-item ${equipped ? "equipped" : ""}`} key={item.id}>
                      <div className="shop-item-copy">
                        <strong>{item.name}</strong>
                        <span>{item.description}</span>
                      </div>
                      <div className="shop-preview-popover" aria-hidden="true">
                        <ShopItemPreview item={item} />
                      </div>
                      <div className="shop-item-action">
                        <em>{item.defaultOwned ? "기본" : `${item.price.coins.toLocaleString("ko-KR")} Coin`}</em>
                        <button type="button" disabled={disabled} onClick={() => void runShopAction(item)}>
                          {busyItemId === item.id
                            ? "처리 중"
                            : equipped
                              ? "장착됨"
                              : usable
                                ? "사용"
                                : owned
                                  ? "장착"
                                  : affordable
                                    ? "구매"
                                    : "부족"}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="compact-empty">상점 정보를 불러오는 중입니다.</div>
      )}
      </section>
    </div>
  );
}

function ShopItemPreview({ item }: { item: ShopItem }) {
  if (item.slot === "boardSkin") {
    return (
      <div className="shop-preview-card" data-kind="board">
        <div className={["shop-preview-board", getBoardCosmeticClass(item.id)].filter(Boolean).join(" ")}>
          {Array.from({ length: 25 }, (_, index) => (
            <span key={index} />
          ))}
        </div>
        <strong>{item.name}</strong>
      </div>
    );
  }

  if (item.slot === "stoneSkin") {
    return (
      <div className="shop-preview-card" data-kind="stone">
        <div className={["shop-preview-stones", getStoneCosmeticClass(item.id)].filter(Boolean).join(" ")}>
          <span className="black primary" />
          <span className="white primary" />
          <span className="black small" />
          <span className="white small" />
        </div>
        <strong>{item.name}</strong>
      </div>
    );
  }

  if (item.slot === "pieceSkin") {
    return (
      <div className="shop-preview-card" data-kind="piece">
        <div className={["shop-preview-pieces", getPieceCosmeticClass(item.id)].filter(Boolean).join(" ")}>
          <span className="white">{"\u2658"}</span>
          <span className="black">{"\u265E"}</span>
        </div>
        <strong>{item.name}</strong>
      </div>
    );
  }

  if (item.slot === "profileFrame") {
    return (
      <div className="shop-preview-card" data-kind="profile">
        <div className={["shop-preview-profile", getProfileFrameClass(item.id)].filter(Boolean).join(" ")}>
          <div className="shop-preview-frame-ornaments">
            <i />
            <i />
          </div>
          <div className="shop-preview-avatar">
            <UserRound size={24} />
          </div>
          <div className="shop-preview-profile-lines">
            <strong>Player</strong>
            <span>Platinum</span>
          </div>
          <div className="shop-preview-profile-strip">
            <i />
            <i />
            <i />
          </div>
        </div>
        <strong>{item.name}</strong>
      </div>
    );
  }

  return (
    <div className="shop-preview-card" data-kind="utility">
      <div className="shop-preview-ticket">
        <History size={22} />
        <span />
      </div>
      <strong>{item.name}</strong>
    </div>
  );
}

function NicknameSetupDialog({ online }: { online: OnlineClient }) {
  const [saving, setSaving] = useState(false);
  const currentNickname = online.user?.nickname ?? "";
  const nextNickname = online.playerName.trim();
  const canSubmit =
    nextNickname.length >= 2 &&
    nextNickname.length <= 20 &&
    nextNickname !== currentNickname &&
    !saving;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }
    setSaving(true);
    try {
      await online.saveNickname();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="notice-modal-backdrop account-modal-backdrop" role="dialog" aria-modal="true">
      <form className="account-modal nickname-setup-dialog" onSubmit={handleSubmit}>
        <div className="account-modal-icon">
          <UserPen size={22} />
        </div>
        <div className="account-modal-heading">
          <span>Nickname Setup</span>
          <strong>닉네임 설정이 필요합니다</strong>
          <p>
            로그인 제공자에서 가져온 닉네임이 이미 사용 중이거나 비어 있습니다.
            대국 전에 사용할 고유 닉네임을 정해주세요.
          </p>
        </div>
        <label className="name-field account-name-field">
          <span>닉네임</span>
          <input
            value={online.playerName}
            maxLength={20}
            autoFocus
            onChange={(event) => online.setPlayerName(event.target.value)}
          />
        </label>
        {online.error && <div className="profile-note error">{online.error}</div>}
        <div className="account-modal-actions">
          <button type="submit" disabled={!canSubmit}>
            <Check size={15} />
            저장
          </button>
        </div>
      </form>
    </div>
  );
}

function AccountDeleteDialog({
  online,
  onClose,
}: {
  online: OnlineClient;
  onClose: () => void;
}) {
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const nickname = online.user?.nickname ?? "";
  const isInMatch = Boolean(online.room);
  const canDelete = confirmText.trim() === nickname && !isInMatch && !deleting;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canDelete) {
      return;
    }
    setDeleting(true);
    try {
      await online.deleteAccount();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="notice-modal-backdrop account-modal-backdrop" role="dialog" aria-modal="true">
      <form className="account-modal account-delete-dialog" onSubmit={handleSubmit}>
        <button className="auth-dialog-close" type="button" onClick={onClose} aria-label="닫기">
          <X size={18} />
        </button>
        <div className="account-modal-icon danger">
          <Trash2 size={22} />
        </div>
        <div className="account-modal-heading">
          <span>Account Deletion</span>
          <strong>계정을 탈퇴하시겠습니까?</strong>
          <p>
            로그인 연결, 랭크 정보, 친구, 쪽지, 채팅 기록이 삭제됩니다.
            완료된 대국 기록은 운영 기록 보존을 위해 익명 처리될 수 있습니다.
          </p>
        </div>
        <label className="name-field account-name-field">
          <span>확인을 위해 현재 닉네임을 입력하세요</span>
          <input
            value={confirmText}
            placeholder={nickname}
            maxLength={20}
            onChange={(event) => setConfirmText(event.target.value)}
          />
        </label>
        {isInMatch && (
          <div className="profile-note error">
            대국 중에는 탈퇴할 수 없습니다. 대국 종료 후 다시 시도하세요.
          </div>
        )}
        {online.error && <div className="profile-note error">{online.error}</div>}
        <div className="account-modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            취소
          </button>
          <button type="submit" className="danger" disabled={!canDelete}>
            <Trash2 size={15} />
            탈퇴
          </button>
        </div>
      </form>
    </div>
  );
}

function RecordStrip({
  stats,
  className = "",
}: {
  stats: Array<{ label: string; value: number }>;
  className?: string;
}) {
  return (
    <div className={`record-strip ${className}`} aria-label="전적 요약">
      {stats.map((stat) => (
        <div className="record-strip-item" key={stat.label}>
          <strong>
            {stat.value}
            <span>{stat.label}</span>
          </strong>
        </div>
      ))}
    </div>
  );
}

function getProfileRecordSummary(profile: PublicProfile, scope: ProfileRecordScope) {
  return profile.records?.[scope] ?? getFallbackProfileRecords(profile)[scope];
}

function getFallbackProfileRecords(profile: PublicProfile): Record<ProfileRecordScope, ProfileRecordSummary> {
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

function createRecordSummary(categories: Record<GameCategory, MatchRecordStats>): ProfileRecordSummary {
  const summary = mergeRecordStats(...Object.values(categories));
  return {
    ...summary,
    categories,
  };
}

function mergeRecordStats(...records: MatchRecordStats[]): MatchRecordStats {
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

function getRecordStatsFromRank(rank: PublicRank): MatchRecordStats {
  return {
    wins: rank.wins,
    draws: rank.draws,
    losses: rank.losses,
    winStreak: rank.winStreak,
  };
}

function createEmptyRecordStats(): MatchRecordStats {
  return { wins: 0, draws: 0, losses: 0, winStreak: 0 };
}

function getRecordTotal(record: MatchRecordStats) {
  return record.wins + record.draws + record.losses;
}

function getRecordWinRate(record: MatchRecordStats) {
  const total = getRecordTotal(record);
  if (total === 0) {
    return "-";
  }
  return `${Math.round((record.wins / total) * 100)}%`;
}

function getPublicProfileWinRate(profile: PublicProfile) {
  const record = profile.records?.total ?? profile.totals;
  return getRecordWinRate(record);
}

function getRecordStats(record: MatchRecordStats) {
  return [
    { label: "전", value: getRecordTotal(record) },
    { label: "승", value: record.wins },
    { label: "무", value: record.draws },
    { label: "패", value: record.losses },
    { label: "연승", value: record.winStreak },
  ];
}

function getRecordDetailStats(record: MatchRecordStats) {
  return [
    { label: "승", value: record.wins },
    { label: "무", value: record.draws },
    { label: "패", value: record.losses },
    { label: "연승", value: record.winStreak },
  ];
}

function ProfileSearchPanel({
  online,
  onOpenProfile,
  onMessageProfile,
}: {
  online: OnlineClient;
  onOpenProfile: (profileId: string) => void;
  onMessageProfile: (target: SocialTarget) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PublicProfile[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const clean = query.trim();
    if (!online.authenticated || clean.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      online
        .searchProfiles(clean)
        .then((profiles) => {
          if (!cancelled) {
            setResults(profiles);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setResults([]);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setLoading(false);
          }
        });
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [online.authenticated, query]);

  function updateFriendship(profileId: string, friendship: FriendshipStatus) {
    setResults((current) =>
      current.map((profile) =>
        profile.id === profileId
          ? {
              ...profile,
              relationship: {
                isSelf: profile.relationship?.isSelf ?? false,
                isBlockedByViewer: profile.relationship?.isBlockedByViewer ?? false,
                isBlockedByTarget: profile.relationship?.isBlockedByTarget ?? false,
                friendship,
              },
            }
          : profile,
      ),
    );
  }

  return (
    <section className="profile-search-panel lobby-card">
      <div className="panel-heading">
        <div>
          <span className="section-label">프로필 검색</span>
          <strong>플레이어 찾기</strong>
        </div>
        <Search size={18} />
      </div>
      <label className="search-field">
        <Search size={16} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="닉네임 2글자 이상"
          disabled={!online.authenticated}
        />
      </label>
      {!online.authenticated ? (
        <div className="compact-empty">로그인 후 프로필을 검색할 수 있습니다.</div>
      ) : loading ? (
        <div className="compact-empty">검색 중입니다.</div>
      ) : results.length > 0 ? (
        <div className="profile-results">
          {results.map((profile) => (
            <div
              className="profile-result-row"
              key={profile.id}
              style={{ "--tier": profile.primaryTier.accent } as React.CSSProperties}
            >
              <button className="profile-result-main" onClick={() => onOpenProfile(profile.id)}>
                <UserRound size={16} />
                <span>
                  <strong>{profile.nickname}</strong>
                  <em>
                    <InlineTierName name={profile.primaryTier.name} />
                    {` · ${Math.max(...Object.values(profile.ranks).map((rank) => rank.lp))} ${POINT_LABEL}`}
                  </em>
                </span>
              </button>
              {!profile.relationship?.isSelf && !profile.relationship?.isBlockedByViewer && !profile.relationship?.isBlockedByTarget && (
                <div className="profile-result-actions">
                  <FriendActionButton
                    online={online}
                    target={{ id: profile.id, nickname: profile.nickname }}
                    friendship={profile.relationship?.friendship ?? "none"}
                    onFriendshipChange={(friendship) => updateFriendship(profile.id, friendship)}
                    compact
                  />
                  <button
                    type="button"
                    onClick={() => onMessageProfile({ id: profile.id, nickname: profile.nickname })}
                    aria-label="Send direct message"
                    title="쪽지"
                  >
                    <Mail size={15} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="compact-empty">{query.trim().length >= 2 ? "검색 결과가 없습니다." : "닉네임을 입력하세요."}</div>
      )}
    </section>
  );
}

function ProfileDetailPage({
  profileId,
  online,
  onMessageProfile,
  onReportProfile,
  onBlockProfile,
  onBack,
}: {
  profileId: string;
  online: OnlineClient;
  onMessageProfile: (target: SocialTarget) => void;
  onReportProfile: (target: ReportTarget) => void;
  onBlockProfile: (target: SocialTarget) => Promise<void>;
  onBack: () => void;
}) {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [recordScope, setRecordScope] = useState<ProfileRecordScope>("total");
  const selectedRecords = profile ? getProfileRecordSummary(profile, recordScope) : null;
  const selectedRecordLabel = PROFILE_RECORD_SCOPE_OPTIONS.find((option) => option.id === recordScope)?.label ?? "전체 전적";

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActionMessage(null);
    setRecordScope("total");
    online
      .loadProfile(profileId)
      .then((nextProfile) => {
        if (!cancelled) {
          setProfile(nextProfile);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setProfile(null);
          setError(err instanceof Error ? err.message : "프로필을 불러오지 못했습니다.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [profileId]);

  return (
    <section className="profile-detail-page">
      <button className="back-button" onClick={onBack}>
        <ArrowLeft size={17} />
        로비
      </button>
      {loading ? (
        <div className="profile-detail-card loading">프로필을 불러오는 중입니다.</div>
      ) : error || !profile ? (
        <div className="profile-detail-card loading">{error ?? "프로필을 찾을 수 없습니다."}</div>
      ) : (
        <div
          className={["profile-detail-card", getProfileFrameClass(profile.cosmetics?.profileFrame)].filter(Boolean).join(" ")}
          style={{ "--tier": profile.primaryTier.accent } as React.CSSProperties}
        >
          <div className="profile-detail-hero">
            <div className="profile-avatar">
              <UserRound size={36} />
            </div>
            <div>
              <span>Player Profile</span>
              <h1>{profile.nickname}</h1>
              <p>
                가입일 {profile.joinedAt ? new Date(profile.joinedAt).toLocaleDateString("ko-KR") : "-"} ·
                {selectedRecordLabel} {selectedRecords ? getRecordTotal(selectedRecords) : 0}전 ·
                현재 최고 {selectedRecords?.winStreak ?? 0}연승
              </p>
            </div>
            <TierBadge tier={profile.primaryTier} />
          </div>

          {!profile.relationship?.isSelf && (
            <div className="profile-detail-actions">
              {!profile.relationship?.isBlockedByViewer && !profile.relationship?.isBlockedByTarget && (
                <>
                  <FriendActionButton
                    online={online}
                    target={{ id: profile.id, nickname: profile.nickname }}
                    friendship={profile.relationship?.friendship ?? "none"}
                    onFriendshipChange={(friendship) => {
                      setProfile((current) =>
                        current
                          ? {
                              ...current,
                              relationship: {
                                isSelf: current.relationship?.isSelf ?? false,
                                isBlockedByViewer: current.relationship?.isBlockedByViewer ?? false,
                                isBlockedByTarget: current.relationship?.isBlockedByTarget ?? false,
                                friendship,
                              },
                            }
                          : current,
                      );
                      setActionMessage(getFriendshipActionMessage(friendship));
                    }}
                  />
                  <button
                    className="social-action"
                    onClick={() => onMessageProfile({ id: profile.id, nickname: profile.nickname })}
                  >
                    <Mail size={15} />
                    쪽지
                  </button>
                </>
              )}
              {profile.relationship?.isBlockedByViewer ? (
                <button
                  onClick={() => {
                    void online
                      .unblockUser(profile.id)
                      .then(() => {
                        setProfile({
                          ...profile,
                          relationship: {
                            isSelf: false,
                            isBlockedByViewer: false,
                            isBlockedByTarget: profile.relationship?.isBlockedByTarget ?? false,
                            friendship: profile.relationship?.friendship ?? "none",
                          },
                        });
                        setActionMessage("차단을 해제했습니다.");
                      })
                      .catch((err) => {
                        setActionMessage(err instanceof Error ? err.message : "차단을 해제하지 못했습니다.");
                      });
                  }}
                >
                  <Shield size={15} />
                  차단 해제
                </button>
              ) : (
                <button
                  onClick={() => {
                    void onBlockProfile({ id: profile.id, nickname: profile.nickname })
                      .then(() => {
                        setProfile({
                          ...profile,
                          relationship: {
                            isSelf: false,
                            isBlockedByViewer: true,
                            isBlockedByTarget: profile.relationship?.isBlockedByTarget ?? false,
                            friendship: profile.relationship?.friendship ?? "none",
                          },
                        });
                        setActionMessage("차단했습니다.");
                      })
                      .catch((err) => {
                        setActionMessage(err instanceof Error ? err.message : "차단하지 못했습니다.");
                      });
                  }}
                >
                  <Shield size={15} />
                  차단
                </button>
              )}
              {profile.relationship?.isBlockedByTarget && <span>상대가 회원님을 차단한 상태입니다.</span>}
              <button className="danger" onClick={() => onReportProfile({ id: profile.id, nickname: profile.nickname })}>
                <ShieldAlert size={15} />
                신고
              </button>
              {actionMessage && <span>{actionMessage}</span>}
            </div>
          )}

          {selectedRecords && (
            <>
              <div className="profile-record-tabs" aria-label="전적 범위 선택">
                {PROFILE_RECORD_SCOPE_OPTIONS.map((option) => (
                  <button
                    type="button"
                    className={recordScope === option.id ? "active" : ""}
                    key={option.id}
                    onClick={() => setRecordScope(option.id)}
                  >
                    {option.label}
                  </button>
                ))}
              </div>

              <div className="profile-total-summary">
                <div className="profile-total-lp">
                  <span>{selectedRecordLabel}</span>
                  <strong>{getRecordTotal(selectedRecords)}전</strong>
                  <em>승률 {getRecordWinRate(selectedRecords)}</em>
                </div>
                <div className="profile-total-breakdown" aria-label="전적 상세">
                  {getRecordDetailStats(selectedRecords).map((stat) => (
                    <div className="profile-total-metric" key={stat.label}>
                      <strong>
                        {stat.value}
                        <span>{stat.label}</span>
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="profile-rank-grid">
            {GAME_CATEGORIES.map((profileCategory) => {
              const rank = profile.ranks[profileCategory];
              const categoryRecord = selectedRecords?.categories[profileCategory] ?? getRecordStatsFromRank(rank);
              const categoryLabel = getCategoryLabel(profileCategory);
              return (
                <div
                  className={`profile-rank-card ${recordScope === "ranked" ? "ranked-scope" : ""}`}
                  key={profileCategory}
                  style={{ "--tier": rank.tier.accent } as React.CSSProperties}
                >
                  <span>{categoryLabel} · {selectedRecordLabel}</span>
                  <p>
                    {recordScope === "ranked" ? (
                      <>
                        <InlineTierName name={getRankTierLabel(rank)} />
                        {` · #${rank.rank} · ${rank.lp} ${POINT_LABEL}`}
                      </>
                    ) : (
                      `승률 ${getRecordWinRate(categoryRecord)}`
                    )}
                  </p>
                  <RecordStrip
                    className="profile-rank-record"
                    stats={getRecordStats(categoryRecord)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

function FriendListDialog({
  online,
  onClose,
  onOpenProfile,
  onMessageProfile,
}: {
  online: OnlineClient;
  onClose: () => void;
  onOpenProfile: (profileId: string) => void;
  onMessageProfile: (target: SocialTarget) => void;
}) {
  const [friends, setFriends] = useState<PublicProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<PublicProfile | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setStatus(null);
    fetch("/api/friends", { credentials: "include" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.message ?? "친구 목록을 불러오지 못했습니다.");
        }
        if (!cancelled) {
          setFriends(normalizePublicProfiles(payload.friends));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setStatus(err instanceof Error ? err.message : "친구 목록을 불러오지 못했습니다.");
          setFriends([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function removeFriend(profile: PublicProfile) {
    setRemovingId(profile.id);
    setStatus(null);
    try {
      await online.removeFriend(profile.id);
      setFriends((current) => current.filter((friend) => friend.id !== profile.id));
      setStatus(`${profile.nickname}님을 친구 목록에서 삭제했습니다.`);
      setRemoveTarget(null);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "친구를 삭제하지 못했습니다.");
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="message-dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="quick-message-dialog friend-list-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="친구 목록"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="quick-message-heading">
          <div>
            <span>Friends</span>
            <strong>친구 목록</strong>
          </div>
          <button type="button" onClick={onClose} aria-label="친구 목록 닫기">
            <X size={16} />
          </button>
        </div>

        <div className="friend-list-content">
          {loading ? (
            <div className="notification-empty">친구 목록을 불러오는 중입니다.</div>
          ) : (
            <>
              {status && <div className="friend-list-status">{status}</div>}
              {friends.length > 0 ? (
                friends.map((profile) => (
                  <div
                    className="friend-list-row"
                    key={profile.id}
                    style={{ "--tier": profile.primaryTier?.accent ?? "#d7b46a" } as React.CSSProperties}
                  >
                    <button
                      type="button"
                      className="friend-list-main"
                      onClick={() => onOpenProfile(profile.id)}
                    >
                      <UserRound size={17} />
                      <span>
                        <strong>{profile.nickname}</strong>
                        <em>
                          <InlineTierName name={profile.primaryTier?.name ?? "Unranked"} />
                          {` · ${getPublicProfileWinRate(profile)} 승률`}
                        </em>
                      </span>
                    </button>
                    <div className="friend-list-actions">
                      <button type="button" onClick={() => onOpenProfile(profile.id)} aria-label={`${profile.nickname} 프로필`}>
                        <UserRound size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMessageProfile({ id: profile.id, nickname: profile.nickname })}
                        aria-label={`${profile.nickname} 쪽지`}
                      >
                        <Mail size={15} />
                      </button>
                      <button
                        type="button"
                        className="danger"
                        disabled={removingId === profile.id}
                        onClick={() => setRemoveTarget(profile)}
                        aria-label={`${profile.nickname} 친구 삭제`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="notification-empty">아직 친구가 없습니다.</div>
              )}
            </>
          )}
        </div>

        {removeTarget && (
          <div className="friend-remove-confirm" role="alertdialog" aria-modal="false">
            <div>
              <span>친구 삭제</span>
              <strong>{removeTarget.nickname}님을 친구 목록에서 삭제할까요?</strong>
            </div>
            <div>
              <button type="button" className="secondary" onClick={() => setRemoveTarget(null)}>
                취소
              </button>
              <button
                type="button"
                className="danger"
                disabled={removingId === removeTarget.id}
                onClick={() => void removeFriend(removeTarget)}
              >
                삭제
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function FriendActionButton({
  online,
  target,
  friendship = "none",
  onFriendshipChange,
  compact = false,
}: {
  online: OnlineClient;
  target: SocialTarget;
  friendship?: FriendshipStatus;
  onFriendshipChange?: (friendship: FriendshipStatus) => void;
  compact?: boolean;
}) {
  const [status, setStatus] = useState<FriendshipStatus>(friendship);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setStatus(friendship);
  }, [friendship]);

  if (status === "self") {
    return null;
  }

  const disabled = pending || status === "sent" || status === "friends";
  const label = getFriendshipButtonLabel(status, pending);
  const Icon = status === "friends" || status === "received" ? Check : UserPlus;

  return (
    <button
      type="button"
      className={`friend-action ${status} ${compact ? "compact" : ""}`}
      disabled={disabled}
      title={label}
      onClick={() => {
        if (disabled) {
          return;
        }
        setPending(true);
        void online
          .sendFriendRequest(target.id)
          .then((relationship) => {
            setStatus(relationship.friendship);
            onFriendshipChange?.(relationship.friendship);
          })
          .catch(() => {})
          .finally(() => setPending(false));
      }}
      aria-label={`${target.nickname} friend action`}
    >
      <Icon size={15} />
      {label}
    </button>
  );
}

function QuickMessageDialog({
  online,
  target,
  onClose,
}: {
  online: OnlineClient;
  target: SocialTarget;
  onClose: () => void;
}) {
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    setBody("");
    setStatus(null);
    setSending(false);
  }, [target.id]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const clean = body.trim();
    if (!clean || sending) {
      return;
    }
    setSending(true);
    setStatus(null);
    void online
      .sendDirectMessage(target.id, clean)
      .then(() => {
        setBody("");
        setStatus("쪽지를 보냈습니다.");
      })
      .catch((err) => {
        setStatus(err instanceof Error ? err.message : "쪽지를 보내지 못했습니다.");
      })
      .finally(() => setSending(false));
  }

  return (
    <div className="message-dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <form
        className="quick-message-dialog"
        onSubmit={submit}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="quick-message-heading">
          <div>
            <span>Direct Message</span>
            <strong>{target.nickname}</strong>
          </div>
          <button type="button" onClick={onClose} aria-label="Close message dialog">
            ×
          </button>
        </div>
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={1000}
          placeholder="쪽지 내용을 입력하세요."
          autoFocus
        />
        <div className="quick-message-footer">
          {status && <span>{status}</span>}
          <button type="button" className="secondary" onClick={onClose}>
            취소
          </button>
          <button type="submit" disabled={!body.trim() || sending}>
            <Send size={15} />
            보내기
          </button>
        </div>
      </form>
    </div>
  );
}

function ReportDialog({
  target,
  onClose,
  onSubmit,
}: {
  target: ReportTarget;
  onClose: () => void;
  onSubmit: (target: ReportTarget, reasons: ReportReasonId[]) => Promise<void>;
}) {
  const [selectedReasons, setSelectedReasons] = useState<ReportReasonId[]>([]);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    setSelectedReasons([]);
    setStatus(null);
    setSending(false);
  }, [target.id, target.matchId]);

  function toggleReason(reason: ReportReasonId) {
    setSelectedReasons((current) =>
      current.includes(reason) ? current.filter((item) => item !== reason) : [...current, reason],
    );
    setStatus(null);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (selectedReasons.length === 0 || sending) {
      setStatus("신고 분야를 하나 이상 선택해주세요.");
      return;
    }
    setSending(true);
    setStatus(null);
    void onSubmit(target, selectedReasons)
      .catch((err) => {
        setStatus(err instanceof Error ? err.message : "신고를 접수하지 못했습니다.");
      })
      .finally(() => setSending(false));
  }

  return (
    <div className="message-dialog-backdrop moderation-dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <form
        className="quick-message-dialog report-dialog"
        onSubmit={submit}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="quick-message-heading">
          <div>
            <span>Report Player</span>
            <strong>{target.nickname}</strong>
          </div>
          <button type="button" onClick={onClose} aria-label="신고 창 닫기">
            <X size={17} />
          </button>
        </div>
        <div className="report-reason-list" aria-label="신고 분야 선택">
          {REPORT_REASON_OPTIONS.map((option) => (
            <label className="report-reason-option" key={option.id}>
              <input
                type="checkbox"
                checked={selectedReasons.includes(option.id)}
                onChange={() => toggleReason(option.id)}
              />
              <span>
                <strong>{option.label}</strong>
                <em>{option.detail}</em>
              </span>
            </label>
          ))}
        </div>
        <div className="quick-message-footer">
          {status && <span>{status}</span>}
          <button type="button" className="secondary" onClick={onClose}>
            취소
          </button>
          <button type="submit" disabled={selectedReasons.length === 0 || sending}>
            <ShieldAlert size={15} />
            신고 완료
          </button>
        </div>
      </form>
    </div>
  );
}

function ModerationNoticeDialog({
  notice,
  onClose,
}: {
  notice: ModerationNotice;
  onClose: () => void;
}) {
  const Icon = notice.tone === "report" ? ShieldAlert : Shield;

  return (
    <div className="notice-modal-backdrop moderation-notice-backdrop" role="dialog" aria-modal="true">
      <section className={`moderation-notice ${notice.tone}`}>
        <div className="moderation-notice-icon">
          <Icon size={21} />
        </div>
        <div>
          <span>{notice.tone === "report" ? "Report Submitted" : "Player Blocked"}</span>
          <strong>{notice.title}</strong>
          <p>{notice.detail}</p>
        </div>
        <button type="button" onClick={onClose}>
          <Check size={16} />
          확인
        </button>
      </section>
    </div>
  );
}

function AuthProviderDialog({ online, onClose }: { online: OnlineClient; onClose: () => void }) {
  const providers = getOrderedAuthProviders(online.authProviders);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="auth-dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="auth-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button type="button" className="auth-dialog-close" onClick={onClose} aria-label="로그인 창 닫기">
          <X size={18} />
        </button>
        <div className="auth-dialog-heading">
          <span>Table Tactics</span>
          <h2 id="auth-dialog-title">로그인</h2>
        </div>

        {providers.length > 0 ? (
          <div className="auth-provider-list" aria-label="로그인 선택">
            {providers.map((provider) => {
              return (
                <button
                  className={`auth-provider-option provider-${provider.id}`}
                  key={provider.id}
                  onClick={() => online.login(provider.id)}
                  disabled={online.authLoading}
                >
                  <AuthProviderLogo providerId={provider.id} />
                  <span className="auth-provider-label">{getAuthProviderLabel(provider)}</span>
                  <ChevronRight size={17} />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="auth-provider-empty">
            <LogIn size={18} />
            <span>로그인 설정 필요</span>
          </div>
        )}
      </section>
    </div>
  );
}

function getOrderedAuthProviders(providers: AuthProvider[]) {
  const order: AuthProviderId[] = ["kakao", "google", "discord"];
  return providers
    .filter((provider) => provider.configured)
    .sort((left, right) => order.indexOf(left.id) - order.indexOf(right.id));
}

function AuthProviderLogo({ providerId }: { providerId: AuthProviderId }) {
  if (providerId === "google") {
    return (
      <span className="auth-provider-logo auth-provider-logo-google" aria-hidden="true">
        <svg viewBox="0 0 18 18" focusable="false">
          <path
            fill="#4285F4"
            d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"
          />
          <path
            fill="#34A853"
            d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.81.54-1.84.86-3.04.86-2.34 0-4.33-1.58-5.04-3.7H.94v2.33A9 9 0 0 0 9 18z"
          />
          <path
            fill="#FBBC05"
            d="M3.96 10.72A5.41 5.41 0 0 1 3.68 9c0-.6.1-1.18.28-1.72V4.95H.94A9 9 0 0 0 0 9c0 1.45.35 2.82.94 4.05l3.02-2.33z"
          />
          <path
            fill="#EA4335"
            d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A8.66 8.66 0 0 0 9 0 9 9 0 0 0 .94 4.95l3.02 2.33C4.67 5.16 6.66 3.58 9 3.58z"
          />
        </svg>
      </span>
    );
  }

  if (providerId === "discord") {
    return (
      <span className="auth-provider-logo auth-provider-logo-discord" aria-hidden="true">
        <svg viewBox="0 0 127.14 96.36" focusable="false">
          <path
            fill="currentColor"
            d="M107.7 8.07A105.15 105.15 0 0 0 81.47 0a72.06 72.06 0 0 0-3.36 6.83 97.68 97.68 0 0 0-29.11 0A72.37 72.37 0 0 0 45.64 0 105.89 105.89 0 0 0 19.39 8.09C2.79 32.65-1.71 56.6.54 80.21a105.73 105.73 0 0 0 32.17 16.15 77.7 77.7 0 0 0 6.89-11.11 68.42 68.42 0 0 1-10.85-5.18c.91-.66 1.8-1.34 2.66-2a75.57 75.57 0 0 0 64.32 0c.87.71 1.76 1.39 2.66 2a68.68 68.68 0 0 1-10.87 5.19 77 77 0 0 0 6.89 11.1 105.25 105.25 0 0 0 32.19-16.14c2.64-27.38-4.51-51.11-18.9-72.15ZM42.45 65.69C36.18 65.69 31 60 31 53s5-12.74 11.43-12.74S54 46 53.89 53s-5.05 12.69-11.44 12.69Zm42.24 0C78.41 65.69 73.25 60 73.25 53s5-12.74 11.44-12.74S96.23 46 96.12 53s-5.04 12.69-11.43 12.69Z"
          />
        </svg>
      </span>
    );
  }

  return (
    <span className="auth-provider-logo auth-provider-logo-kakao" aria-hidden="true">
      <svg viewBox="0 0 24 24" focusable="false">
        <path
          fill="currentColor"
          d="M12 4C6.48 4 2 7.58 2 11.99c0 2.83 1.85 5.31 4.64 6.73l-.67 2.48c-.09.34.29.61.58.41l3.05-2.03c.77.14 1.57.21 2.4.21 5.52 0 10-3.58 10-7.8C22 7.58 17.52 4 12 4Z"
        />
      </svg>
    </span>
  );
}

function getAuthProviderLabel(provider: AuthProvider) {
  if (provider.id === "kakao") {
    return "Kakao";
  }
  if (provider.id === "google") {
    return "Google";
  }
  if (provider.id === "discord") {
    return "Discord";
  }
  return provider.label;
}

function useDirectMessageUnreadState(online: OnlineClient) {
  const storageKey = `tt_messages_seen_at:${online.playerId || "guest"}`;
  const [seenAt, setSeenAt] = useState(() => Number(window.localStorage.getItem(storageKey) ?? 0));

  useEffect(() => {
    const nextSeenAt = Number(window.localStorage.getItem(storageKey) ?? 0);
    setSeenAt(Number.isFinite(nextSeenAt) ? nextSeenAt : 0);
  }, [storageKey]);

  const unreadCount = online.directMessages.filter(
    (message) => message.receiverUserId === online.playerId && new Date(message.createdAt).getTime() > seenAt,
  ).length;

  const markSeen = useCallback(() => {
    const now = Date.now();
    setSeenAt(now);
    window.localStorage.setItem(storageKey, String(now));
  }, [storageKey]);

  return { markSeen, unreadCount };
}

function ActivityCenterButton({
  online,
  onOpenProfile,
  onOpenMailbox,
}: {
  online: OnlineClient;
  onOpenProfile: (profileId: string) => void;
  onOpenMailbox: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ActivityTab>("overview");
  const { markSeen, unreadCount } = useDirectMessageUnreadState(online);
  const friendRequestCount = online.friendRequests.length;
  const activityCount = friendRequestCount + unreadCount;
  const recentMessages = online.directMessages.slice().reverse().slice(0, 4);

  function toggleOpen() {
    setOpen((current) => !current);
  }

  function selectTab(tab: ActivityTab) {
    setActiveTab(tab);
    if (tab === "messages") {
      markSeen();
    }
  }

  function openMailbox() {
    markSeen();
    setOpen(false);
    onOpenMailbox();
  }

  return (
    <div className="notification-menu activity-center">
      <button
        type="button"
        className={`notification-trigger activity-trigger ${activityCount > 0 ? "has-items" : ""}`}
        onClick={toggleOpen}
        aria-expanded={open}
        aria-label="활동 확인"
        title="활동"
      >
        <Bell size={17} />
        {activityCount > 0 && <span>{activityCount > 99 ? "99+" : activityCount}</span>}
      </button>
      {open && (
        <div className="notification-popover activity-popover" role="dialog" aria-label="활동">
          <div className="notification-heading">
            <div>
              <span>Activity</span>
              <strong>활동</strong>
            </div>
            <button type="button" onClick={() => setOpen(false)}>
              닫기
            </button>
          </div>

          <div className="activity-tabs" role="tablist" aria-label="활동 종류">
            <button
              type="button"
              className={activeTab === "overview" ? "active" : ""}
              onClick={() => selectTab("overview")}
            >
              전체
            </button>
            <button
              type="button"
              className={activeTab === "messages" ? "active" : ""}
              onClick={() => selectTab("messages")}
            >
              쪽지
              {unreadCount > 0 && <span>{unreadCount > 9 ? "9+" : unreadCount}</span>}
            </button>
            <button
              type="button"
              className={activeTab === "friends" ? "active" : ""}
              onClick={() => selectTab("friends")}
            >
              친구 요청
              {friendRequestCount > 0 && <span>{friendRequestCount > 9 ? "9+" : friendRequestCount}</span>}
            </button>
          </div>

          {activeTab === "overview" && (
            <div className="notification-section">
              <div className="activity-summary-grid">
                <button type="button" onClick={() => selectTab("messages")}>
                  <Mail size={16} />
                  <strong>{unreadCount}</strong>
                  <span>읽지 않은 쪽지</span>
                </button>
                <button type="button" onClick={() => selectTab("friends")}>
                  <UserPlus size={16} />
                  <strong>{friendRequestCount}</strong>
                  <span>친구 요청</span>
                </button>
              </div>
              {activityCount === 0 && <div className="notification-empty">새 활동이 없습니다.</div>}
            </div>
          )}

          {activeTab === "messages" && (
            <div className="notification-section">
              <div className="notification-section-title">
                <Mail size={15} />
                쪽지
              </div>
              {recentMessages.length > 0 ? (
                recentMessages.map((message) => {
                  const sent = message.senderUserId === online.playerId;
                  const otherNickname = sent ? message.receiverNickname : message.senderNickname;
                  return (
                    <button className="activity-message-row" type="button" key={message.id} onClick={openMailbox}>
                      <span>{sent ? "보냄" : "받음"} · {formatChatTime(message.createdAt)}</span>
                      <strong>{otherNickname}</strong>
                      <p>{message.body}</p>
                    </button>
                  );
                })
              ) : (
                <div className="notification-empty">아직 주고받은 쪽지가 없습니다.</div>
              )}
              <button className="activity-panel-action" type="button" onClick={openMailbox}>
                <Mail size={15} />
                쪽지함 열기
              </button>
            </div>
          )}

          {activeTab === "friends" && (
            <div className="notification-section">
              <div className="notification-section-title">
                <UserPlus size={15} />
                친구 요청
              </div>
              {online.friendRequests.length > 0 ? (
                online.friendRequests.slice(0, 5).map((profile) => (
                  <div
                    className="notification-row"
                    key={profile.id}
                    style={{ "--tier": profile.primaryTier?.accent ?? "#d7b46a" } as React.CSSProperties}
                  >
                    <button
                      type="button"
                      className="notification-main"
                      onClick={() => {
                        setOpen(false);
                        onOpenProfile(profile.id);
                      }}
                    >
                      <strong>{profile.nickname}</strong>
                      <span>
                        <InlineTierName name={profile.primaryTier?.name ?? "Unranked"} /> · 친구 요청
                      </span>
                    </button>
                    <button
                      type="button"
                      className="notification-action"
                      onClick={() => void online.sendFriendRequest(profile.id).catch(() => {})}
                    >
                      수락
                    </button>
                  </div>
                ))
              ) : (
                <div className="notification-empty">새 친구 요청이 없습니다.</div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function getFriendshipButtonLabel(status: FriendshipStatus, pending: boolean) {
  if (pending) {
    return "처리 중";
  }
  if (status === "friends") {
    return "친구";
  }
  if (status === "sent") {
    return "요청 보냄";
  }
  if (status === "received") {
    return "요청 수락";
  }
  return "친구 추가";
}

function getFriendshipActionMessage(status: FriendshipStatus) {
  if (status === "friends") {
    return "친구가 되었습니다.";
  }
  if (status === "sent") {
    return "친구 요청을 보냈습니다.";
  }
  if (status === "received") {
    return "친구 요청을 확인했습니다.";
  }
  return "친구 상태가 업데이트되었습니다.";
}

function getReportReasonLabel(reason: ReportReasonId) {
  return REPORT_REASON_OPTIONS.find((option) => option.id === reason)?.label ?? "기타";
}

function MailboxDialog({
  online,
  onClose,
  onMessageProfile,
}: {
  online: OnlineClient;
  onClose: () => void;
  onMessageProfile: (target: SocialTarget) => void;
}) {
  const recentMessages = online.directMessages.slice().reverse();

  return (
    <div className="notice-modal-backdrop mailbox-modal-backdrop" role="dialog" aria-modal="true">
      <section className="mailbox-dialog">
        <div className="mailbox-heading">
          <div>
            <span>Messages</span>
            <strong>쪽지함</strong>
          </div>
          <button type="button" onClick={onClose} aria-label="쪽지함 닫기">
            <X size={17} />
          </button>
        </div>
        {!online.authenticated ? (
          <div className="compact-empty">로그인 후 쪽지를 사용할 수 있습니다.</div>
        ) : recentMessages.length > 0 ? (
          <div className="direct-message-list mailbox-message-list">
            {recentMessages.map((message) => {
              const sent = message.senderUserId === online.playerId;
              const otherId = sent ? message.receiverUserId : message.senderUserId;
              const otherNickname = sent ? message.receiverNickname : message.senderNickname;
              return (
                <div className="direct-message-row" key={message.id}>
                  <div>
                    <span>{sent ? "보냄" : "받음"} · {formatChatTime(message.createdAt)}</span>
                    <strong>{otherNickname}</strong>
                    <p>{message.body}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onMessageProfile({ id: otherId, nickname: otherNickname })}
                    aria-label="쪽지 답장"
                    title="답장"
                  >
                    <Send size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="compact-empty">아직 주고받은 쪽지가 없습니다.</div>
        )}
      </section>
    </div>
  );
}

function LobbyChatPanel({ online }: { online: OnlineClient }) {
  const [draft, setDraft] = useState("");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body) {
      return;
    }
    if (online.sendLobbyChat(body)) {
      setDraft("");
    }
  }

  return (
    <section className="lobby-chat-panel lobby-card">
      <div className="panel-heading">
        <div>
          <span className="section-label">공용 채팅</span>
          <strong>Lobby Chat</strong>
        </div>
        <MessageCircle size={18} />
      </div>
      <ChatMessageList messages={online.lobbyChat} empty="아직 로비 메시지가 없습니다." showDate />
      <form className="chat-form" onSubmit={submit}>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={300}
          placeholder={online.authenticated ? "로비에 메시지 보내기" : "로그인이 필요합니다"}
          disabled={!online.authenticated}
        />
        <button disabled={!online.authenticated || !draft.trim()} aria-label="로비 채팅 보내기">
          <Send size={16} />
        </button>
      </form>
    </section>
  );
}

function MatchChatPanel({
  online,
  room,
  disabled,
}: {
  online: OnlineClient;
  room: OnlineRoom;
  disabled: boolean;
}) {
  const [draft, setDraft] = useState("");

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body) {
      return;
    }
    if (online.sendRoomChat(body)) {
      setDraft("");
    }
  }

  return (
    <div className="match-chat-panel">
      <div className="panel-title">
        <MessageCircle size={17} />
        1대1 채팅
      </div>
      <ChatMessageList messages={room.chat ?? []} empty="상대와 첫 메시지를 나눠보세요." compact />
      <form className="chat-form" onSubmit={submit}>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={300}
          placeholder={room.role === "spectator" ? "관전 중에는 1대1 채팅 제한" : disabled ? "대국 중에만 채팅 가능" : "상대에게 메시지 보내기"}
          disabled={disabled}
        />
        <button disabled={disabled || !draft.trim()} aria-label="대국 채팅 보내기">
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}

function SpectatorPanel({ room }: { room: OnlineRoom }) {
  const spectators = room.spectators ?? [];
  return (
    <div className="spectator-panel">
      <div
        className="spectator-count-badge"
        tabIndex={0}
        aria-label={`${room.spectatorCount ?? spectators.length}명 관전 중`}
      >
        <Eye size={16} />
        <span>관전 {room.spectatorCount ?? spectators.length}명</span>
      </div>
      <div className="spectator-popover">
        {spectators.length > 0 ? (
          spectators.map((spectator) => (
            <div className="room-profile-mini" key={spectator.id}>
              <strong>{spectator.name}</strong>
              <span>
                {spectator.tier} · {spectator.rank > 0 ? `#${spectator.rank}` : "Unranked"} · {spectator.lp} {POINT_LABEL}
              </span>
            </div>
          ))
        ) : (
          <div className="room-profile-mini empty-spectator">
            <strong>관전 중인 유저 없음</strong>
            <span>일반전만 관전 인원이 표시됩니다.</span>
          </div>
        )}
      </div>
    </div>
  );
}

function MatchPlayersPanel({ room }: { room: OnlineRoom }) {
  return (
    <div className="match-side-panel" aria-label="색상별 플레이어 정보">
      {(["black", "white"] as PlayerColor[]).map((color) => {
        const player = room.players[color];
        const label = room.category === "chess" ? (color === "black" ? "블랙" : "화이트") : formatPlayer(color);
        return (
          <div className={`side-player-row ${color}`} key={color}>
            <span className="side-stone" aria-hidden="true" />
            <div>
              <span>{label}</span>
              <strong>{player?.name ?? "대기 중"}</strong>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ChatMessageList({
  messages,
  empty,
  compact = false,
  showDate = false,
}: {
  messages: ChatMessage[];
  empty: string;
  compact?: boolean;
  showDate?: boolean;
}) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const visibleMessages = messages.slice(-80);
  const lastMessageId = visibleMessages.at(-1)?.id ?? "";

  useEffect(() => {
    const list = listRef.current;
    if (!list) {
      return;
    }
    list.scrollTop = list.scrollHeight;
  }, [lastMessageId]);

  return (
    <div ref={listRef} className={`chat-list ${compact ? "compact" : ""}`}>
      {visibleMessages.length > 0 ? (
        visibleMessages.map((message) => (
          <div className="chat-message" key={message.id}>
            <div>
              <strong>{message.nickname}</strong>
              <span>{formatChatTime(message.createdAt, { includeDate: showDate })}</span>
            </div>
            <p>{message.body}</p>
          </div>
        ))
      ) : (
        <div className="compact-empty">{empty}</div>
      )}
    </div>
  );
}

function TierBadge({ tier }: { tier: Tier }) {
  return (
    <div className="tier-badge" style={{ "--tier": tier.accent } as React.CSSProperties}>
      <TierEmblem name={tier.name} />
      <span>{tier.name}</span>
    </div>
  );
}

function InlineTierName({ name }: { name: string }) {
  const tier = getTierByName(name);
  return (
    <span className="inline-tier-name" style={{ "--tier": tier.accent } as React.CSSProperties}>
      <TierEmblem name={tier.name} compact />
      <span>{tier.name}</span>
    </span>
  );
}

function TierEmblem({ name, compact = false }: { name: string; compact?: boolean }) {
  const tier = getTierByName(name);
  return (
    <span
      className={`tier-emblem ${compact ? "compact" : ""} ${getTierEmblemClass(tier.name)}`}
      style={{ "--tier": tier.accent } as React.CSSProperties}
      aria-hidden="true"
    >
      <i />
      <b />
      <em />
    </span>
  );
}

function getTierEmblemClass(name: string) {
  return `tier-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

function getBoardCosmeticClass(itemId?: string | null) {
  return getCosmeticClass("board-skin", itemId);
}

function getStoneCosmeticClass(itemId?: string | null) {
  return getCosmeticClass("stone-skin", itemId);
}

function getPieceCosmeticClass(itemId?: string | null) {
  return getCosmeticClass("piece-skin", itemId);
}

function getProfileFrameClass(itemId?: string | null) {
  return getCosmeticClass("profile-frame", itemId);
}

function getCosmeticClass(prefix: string, itemId?: string | null) {
  if (!itemId) {
    return "";
  }
  return `${prefix}-${itemId.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}`;
}

function getRankTierLabel(entry: LeaderboardEntry | PublicRank) {
  if (entry.placement && !entry.placement.complete) {
    return "Unranked";
  }
  return entry.tier.name;
}

function LeaderboardPanel({
  category,
  leaderboard,
  currentTier,
  cutlines,
  distribution,
  hasServerRanking,
  onOpenProfile,
}: {
  category: GameCategory;
  leaderboard: LeaderboardEntry[];
  currentTier: Tier;
  cutlines: Cutline[];
  distribution: DistributionRow[];
  hasServerRanking: boolean;
  onOpenProfile: (profileId: string) => void;
}) {
  return (
    <section className="leaderboard-panel">
      <div className="leaderboard-title">
        <div>
          <span className="section-label">실시간 유저 랭킹</span>
          <strong>{getCategoryLadderLabel(category)}</strong>
        </div>
        <span className="live-pill" aria-label="실시간 랭킹" title="실시간 랭킹" />
      </div>
      {hasServerRanking ? (
        <div className="leaderboard-list">
          {leaderboard.slice(0, 100).map((entry) => (
            <button
              className={`leaderboard-row ${entry.isCurrent ? "current" : ""}`}
              key={entry.id}
              onClick={() => onOpenProfile(entry.id)}
              style={{ "--tier": entry.tier.accent } as React.CSSProperties}
            >
              <span className="rank-number">#{entry.rank}</span>
              <div className="rank-user">
                <strong>{entry.name}</strong>
                <InlineTierName name={getRankTierLabel(entry)} />
              </div>
              <div className="leaderboard-season-record" aria-label="이번 시즌 승무패">
                <span><strong>{entry.wins}</strong>승</span>
                <span><strong>{entry.draws}</strong>무</span>
                <span><strong>{entry.losses}</strong>패</span>
              </div>
              <div className="leaderboard-lp">
                <em>{entry.rp} {POINT_LABEL}</em>
                <span
                  className={`presence-pill ${entry.online ? "online" : "offline"}`}
                  aria-label={entry.online ? "접속 중" : "오프라인"}
                  title={entry.online ? "접속 중" : "오프라인"}
                >
                  <i />
                </span>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="leaderboard-empty">
          <UserRound size={20} />
          <strong>로그인 후 실제 랭킹을 불러옵니다</strong>
          <span>계정의 랭크, LP, 승무패 기록이 서버 기준으로 표시됩니다.</span>
        </div>
      )}
      <RankSystemPanel
        currentTier={currentTier}
        cutlines={cutlines}
        distribution={distribution}
      />
    </section>
  );
}

function RankSystemPanel({
  currentTier,
  cutlines,
  distribution,
}: {
  currentTier: Tier;
  cutlines: Cutline[];
  distribution: DistributionRow[];
}) {
  return (
    <div className="rank-system-panel">
      <div className="mini-title">티어 커트라인</div>
      <div className="cutline-grid">
        {cutlines.map((cutline) => (
          <div
            className={`cutline-row ${cutline.name === currentTier.name ? "current" : ""}`}
            key={cutline.name}
            style={{ "--tier": cutline.accent } as React.CSSProperties}
          >
            <InlineTierName name={cutline.name} />
            <strong>{cutline.lp} {POINT_LABEL}</strong>
          </div>
        ))}
      </div>
      <div className="mini-title">티어 분포</div>
      <div className="distribution-list">
        {distribution.map((row) => {
          const maxCount = Math.max(...distribution.map((item) => item.count), 1);
          return (
            <div
              className="distribution-row"
              key={row.name}
              style={{ "--tier": row.accent } as React.CSSProperties}
            >
              <InlineTierName name={row.name} />
              <div className="distribution-track">
                <div style={{ width: `${Math.max(5, (row.count / maxCount) * 100)}%` }} />
              </div>
              <strong>{row.count}</strong>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function RulePanel({ category }: { category: GameCategory }) {
  return (
    <section className="rule-panel lobby-card">
      <div className="panel-heading">
        <div>
          <span className="section-label">국제 규정</span>
          <strong>{getCategoryRuleLabel(category)}</strong>
        </div>
        <ChevronRight size={18} />
      </div>
      {category === "gomoku" ? (
        <ul>
          <li>15x15 렌주 보드, 흑 선공</li>
          <li>흑: 3-3, 4-4, 장목 금수</li>
          <li>흑은 정확한 5목, 백은 5목 이상 승리</li>
        </ul>
      ) : category === "chess" ? (
        <ul>
          <li>표준 8x8 체스, 백 선공</li>
          <li>캐슬링, 앙파상, 프로모션 처리</li>
          <li>체크메이트, 스테일메이트, 무승부 판정</li>
        </ul>
      ) : (
        <ul>
          <li>9x9 미니 바둑판, 흑 선공, 백 5.5집 덤</li>
          <li>포획, 자살수 금지, 단순 패 금지 적용</li>
          <li>양측 연속 패스 시 영역 집계로 승패 판정</li>
        </ul>
      )}
    </section>
  );
}

function GomokuGame({
  mode,
  playerSide,
  onlineRoom,
  online,
  onRankedResult,
  aiMatch,
  onReturnToLobby,
}: {
  mode: MatchMode;
  playerSide: PlayerColor;
  onlineRoom: OnlineRoom | null;
  online: OnlineClient;
  onRankedResult: (winner: MatchWinner) => void;
  aiMatch?: AiMatchConfig | null;
  onReturnToLobby?: () => void;
}) {
  const [board, setBoard] = useState<Stone[][]>(() => createEmptyGomokuBoard());
  const [turn, setTurn] = useState<PlayerColor>("black");
  const [moves, setMoves] = useState<GomokuMove[]>([]);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [rankCommitted, setRankCommitted] = useState(false);
  const isOnline = onlineRoom?.category === "gomoku";
  const boardView = isOnline ? onlineRoom.board ?? createEmptyGomokuBoard() : board;
  const turnView = isOnline ? onlineRoom.turn ?? "black" : turn;
  const movesView = isOnline ? onlineRoom.moves ?? [] : moves;
  const resultView = isOnline ? onlineRoom.result ?? null : result;
  const isAiMatch = !isOnline && mode === "ai" && Boolean(aiMatch);
  const aiSide = isAiMatch ? getOppositeColor(playerSide) : null;
  const isAiTurn = Boolean(aiSide && turnView === aiSide && !resultView);
  const isSpectator = isOnline && onlineRoom.role === "spectator";
  const isMyOnlineTurn = isOnline && !isSpectator && onlineRoom.turn === onlineRoom.yourColor && !resultView;
  const remainingSeconds = useTurnTimer(isOnline && !resultView ? onlineRoom.turnExpiresAt : null);
  const aiStartedAt = aiMatch ? new Date(aiMatch.startedAt).toISOString() : null;
  const elapsedSeconds = useElapsedMatchSeconds(
    isOnline && !resultView ? onlineRoom.createdAt : isAiMatch && !resultView ? aiStartedAt : null,
  );
  const lastGomokuMove = movesView.at(-1) ?? null;
  const boardCosmeticClass = getBoardCosmeticClass(online.shop?.equipped.boardSkin);
  const stoneCosmeticClass = getStoneCosmeticClass(online.shop?.equipped.stoneSkin);
  const previousOnlineMoveCountRef = useRef<number | null>(null);
  useMatchEndSound(resultView, playerSide, onlineRoom?.id ?? aiMatch?.id ?? "local-gomoku");

  const forbiddenMap = useMemo(() => {
    const map = new Map<string, string>();
    if (turnView !== "black" || resultView) {
      return map;
    }
    for (let row = 0; row < BOARD_SIZE; row += 1) {
      for (let col = 0; col < BOARD_SIZE; col += 1) {
        if (!boardView[row][col]) {
          const reason = getForbiddenReason(boardView, row, col);
          if (reason) {
            map.set(`${row}-${col}`, reason);
          }
        }
      }
    }
    return map;
  }, [boardView, resultView, turnView]);

  useEffect(() => {
    if (!isOnline && mode === "ranked" && result && !rankCommitted) {
      onRankedResult(result.winner);
      setRankCommitted(true);
    }
  }, [isOnline, mode, onRankedResult, rankCommitted, result]);

  useEffect(() => {
    if (!isAiMatch || !aiMatch || !aiSide || result || turn !== aiSide) {
      return;
    }

    const timer = window.setTimeout(() => {
      const aiMove = chooseGomokuAiMove(board, aiSide, aiMatch.difficulty);
      if (aiMove) {
        commitLocalGomokuMove(aiMove.row, aiMove.col, aiSide);
      }
    }, getAiMoveDelay(aiMatch.difficulty));

    return () => window.clearTimeout(timer);
  }, [aiMatch, aiSide, board, isAiMatch, result, turn]);

  useEffect(() => {
    if (!isOnline) {
      previousOnlineMoveCountRef.current = null;
      return;
    }
    const previous = previousOnlineMoveCountRef.current;
    previousOnlineMoveCountRef.current = movesView.length;
    if (previous !== null && movesView.length > previous) {
      playTableMoveSound();
    }
  }, [isOnline, movesView.length]);

  function resetGame() {
    if (isOnline) {
      return;
    }
    setBoard(createEmptyGomokuBoard());
    setTurn("black");
    setMoves([]);
    setResult(null);
    setWarning(null);
    setRankCommitted(false);
  }

  function resignGame() {
    if (isOnline) {
      online.resign();
      return;
    }

    if (result) {
      return;
    }
    const winner = turn === "black" ? "white" : "black";
    setResult({
      winner,
      title: `${formatPlayer(winner)} 기권승`,
      detail: `${formatPlayer(turn)}이 기권했습니다.`,
    });
  }

  function commitLocalGomokuMove(row: number, col: number, color: PlayerColor) {
    if (result || board[row][col] || turn !== color) {
      return;
    }

    const forbiddenReason = color === "black" ? getForbiddenReason(board, row, col) : null;
    if (forbiddenReason) {
      setWarning(forbiddenReason);
      window.setTimeout(() => setWarning(null), 2100);
      return;
    }

    const nextBoard = cloneGomokuBoard(board);
    nextBoard[row][col] = color;
    const moveNumber = moves.length + 1;
    const nextMoves = [...moves, { row, col, color, number: moveNumber }];
    const nextResult = evaluateGomokuResult(nextBoard, row, col, color);

    setBoard(nextBoard);
    setMoves(nextMoves);
    setWarning(null);
    playTableMoveSound();

    if (nextResult) {
      setResult(nextResult);
      return;
    }

    setTurn(getOppositeColor(color));
  }

  function playMove(row: number, col: number) {
    if (isOnline) {
      if (!isMyOnlineTurn || resultView || boardView[row][col]) {
        return;
      }
      online.sendGomokuMove(row, col);
      return;
    }

    if (isAiTurn) {
      return;
    }

    commitLocalGomokuMove(row, col, turn);
  }

  return (
    <div className="game-layout">
      <section className="board-stage" aria-label="오목 보드">
        <div className={["wood-frame", boardCosmeticClass, stoneCosmeticClass].filter(Boolean).join(" ")}>
          <div className="gomoku-board">
            {boardView.map((rowCells, row) =>
              rowCells.map((stone, col) => {
                const move = movesView.find((entry) => entry.row === row && entry.col === col);
                const isLastMove = Boolean(move && lastGomokuMove?.number === move.number);
                const isForbidden = forbiddenMap.has(`${row}-${col}`);
                return (
                  <button
                    className={[
                      "gomoku-cell",
                      isStarPoint(row, col) ? "star" : "",
                      stone ? `occupied ${stone}` : "",
                      isForbidden ? "forbidden" : "",
                      isLastMove ? "last-move" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    key={`${row}-${col}`}
                    onClick={() => playMove(row, col)}
                    title={isForbidden ? forbiddenMap.get(`${row}-${col}`) : `${row + 1}, ${col + 1}`}
                    aria-label={`오목 ${row + 1}행 ${col + 1}열`}
                    >
                      {stone && <span className="stone-piece" />}
                      {move && <span className="move-index">{move.number}</span>}
                      {isLastMove && <span className="last-move-dot" aria-hidden="true" />}
                      {!stone && !isForbidden && isStarPoint(row, col) && <span className="star-dot" />}
                      {!stone && isForbidden && <span className="forbidden-mark" />}
                    </button>
                );
              }),
            )}
          </div>
        </div>
        {warning && (
          <div className="toast-alert" role="status">
            <Info size={18} />
            {warning}
          </div>
        )}
      </section>

      <aside className="match-console" aria-label="오목 대국 정보">
        <StatusBlock
          title={resultView ? resultView.title : `${formatPlayer(turnView)} 차례`}
          detail={
            resultView
              ? resultView.detail
              : isSpectator
                ? "관전 중 · 착수와 1대1 채팅은 제한됩니다."
              : isAiMatch && aiMatch
                ? `${formatPlayer(playerSide)} 진영 · ${isAiTurn ? "AI가 수를 고르는 중" : "내 차례"} · ${getAiDifficultyLabel(aiMatch.difficulty)}`
              : isOnline
                ? `${formatPlayer(onlineRoom.yourColor ?? playerSide)} 진영 · ${isMyOnlineTurn ? "내 차례" : "상대 차례"}`
                : mode === "ranked"
                ? `${formatPlayer(playerSide)} 기준으로 랭크가 반영됩니다.`
                : "일반 대국은 랭크 변동 없이 진행됩니다."
          }
          result={resultView}
        />
        {isOnline && isSpectator && <MatchPlayersPanel room={onlineRoom} />}
        <MatchEndNotice
          result={resultView}
          playerSide={playerSide}
          mode={mode}
          rankResult={isOnline ? onlineRoom?.rankResult ?? null : null}
          coinReward={isOnline ? onlineRoom?.coinReward ?? null : null}
          onReturnToLobby={isOnline ? online.leaveRoom : onReturnToLobby}
          isSpectator={isSpectator}
        />
        {isOnline && !resultView && (
          <TurnTimerBadge seconds={remainingSeconds} isMine={isMyOnlineTurn} />
        )}
        {(isOnline || isAiMatch) && !resultView && <MatchElapsedBadge seconds={elapsedSeconds} />}
        {isOnline && onlineRoom.mode === "casual" && <SpectatorPanel room={onlineRoom} />}
        <div className="console-actions">
          {resultView ? (
            <button onClick={isOnline ? online.leaveRoom : onReturnToLobby ?? resetGame}>
              <DoorOpen size={18} />
              로비로 돌아가기
            </button>
          ) : isSpectator ? (
            <button onClick={online.leaveRoom}>
              <DoorOpen size={18} />
              관전 나가기
            </button>
          ) : (
            <>
              {isOnline && onlineRoom && !isSpectator && <DrawOfferControls room={onlineRoom} online={online} />}
              <button onClick={resignGame} disabled={isSpectator || (isAiMatch && isAiTurn)}>
                <Flag size={18} />
                기권
              </button>
            </>
          )}
        </div>
        <div className="history-panel">
          <div className="panel-title">
            <History size={17} />
            수순
          </div>
          <div className="move-list">
            {movesView.length === 0 ? (
              <span className="empty-history">첫 수를 기다리는 중</span>
            ) : (
              movesView
                .slice()
                .reverse()
                .slice(0, 12)
                .map((move) => (
                  <div key={move.number} className="history-row">
                    <span>{move.number}</span>
                    <strong>{formatPlayer(move.color)}</strong>
                    <em>
                      {formatBoardMovePoint(move)}
                    </em>
                  </div>
                ))
            )}
          </div>
        </div>
        {isOnline && onlineRoom && (
          <MatchChatPanel online={online} room={onlineRoom} disabled={Boolean(resultView) || isSpectator} />
        )}
      </aside>
    </div>
  );
}

function BadukGame({
  mode,
  playerSide,
  onlineRoom,
  online,
  onRankedResult,
  aiMatch,
  onReturnToLobby,
}: {
  mode: MatchMode;
  playerSide: PlayerColor;
  onlineRoom: OnlineRoom | null;
  online: OnlineClient;
  onRankedResult: (winner: MatchWinner) => void;
  aiMatch?: AiMatchConfig | null;
  onReturnToLobby?: () => void;
}) {
  const [board, setBoard] = useState<Stone[][]>(() => createEmptyBadukBoard());
  const [turn, setTurn] = useState<PlayerColor>("black");
  const [moves, setMoves] = useState<GomokuMove[]>([]);
  const [localBadukState, setLocalBadukState] = useState<BadukRoomState>(() => createLocalBadukState());
  const [result, setResult] = useState<MatchResult | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [rankCommitted, setRankCommitted] = useState(false);
  const isOnline = onlineRoom?.category === "baduk";
  const boardView = isOnline ? onlineRoom.board ?? createEmptyBadukBoard() : board;
  const turnView = isOnline ? onlineRoom.turn ?? "black" : turn;
  const movesView = isOnline ? onlineRoom.moves ?? [] : moves;
  const resultView = isOnline ? onlineRoom.result ?? null : result;
  const badukState = isOnline ? onlineRoom?.baduk ?? createLocalBadukState() : localBadukState;
  const isAiMatch = !isOnline && mode === "ai" && Boolean(aiMatch);
  const aiSide = isAiMatch ? getOppositeColor(playerSide) : null;
  const isAiTurn = Boolean(aiSide && turnView === aiSide && !resultView);
  const isSpectator = isOnline && onlineRoom.role === "spectator";
  const isMyOnlineTurn = isOnline && !isSpectator && onlineRoom.turn === onlineRoom.yourColor && !resultView;
  const remainingSeconds = useTurnTimer(isOnline && !resultView ? onlineRoom.turnExpiresAt : null);
  const aiStartedAt = aiMatch ? new Date(aiMatch.startedAt).toISOString() : null;
  const elapsedSeconds = useElapsedMatchSeconds(
    isOnline && !resultView ? onlineRoom.createdAt : isAiMatch && !resultView ? aiStartedAt : null,
  );
  const lastBoardMove = movesView.filter((move) => !move.pass).at(-1) ?? null;
  const boardCosmeticClass = getBoardCosmeticClass(online.shop?.equipped.boardSkin);
  const stoneCosmeticClass = getStoneCosmeticClass(online.shop?.equipped.stoneSkin);
  const previousOnlineMoveCountRef = useRef<number | null>(null);
  useMatchEndSound(resultView, playerSide, onlineRoom?.id ?? aiMatch?.id ?? "local-baduk");

  useEffect(() => {
    if (!isOnline && mode === "ranked" && resultView && !rankCommitted) {
      onRankedResult(resultView.winner);
      setRankCommitted(true);
    }
  }, [isOnline, mode, onRankedResult, rankCommitted, resultView]);

  useEffect(() => {
    if (!isAiMatch || !aiMatch || !aiSide || result || turn !== aiSide) {
      return;
    }

    const timer = window.setTimeout(() => {
      const aiMove = chooseBadukAiMove(board, localBadukState, aiSide, aiMatch.difficulty, moves.length);
      if (!aiMove || "pass" in aiMove) {
        commitLocalBadukPass(aiSide);
      } else {
        commitLocalBadukMove(aiMove.row, aiMove.col, aiSide);
      }
    }, getAiMoveDelay(aiMatch.difficulty));

    return () => window.clearTimeout(timer);
  }, [aiMatch, aiSide, board, isAiMatch, localBadukState, moves.length, result, turn]);

  useEffect(() => {
    if (!isOnline) {
      previousOnlineMoveCountRef.current = null;
      return;
    }
    const previous = previousOnlineMoveCountRef.current;
    previousOnlineMoveCountRef.current = movesView.length;
    if (previous !== null && movesView.length > previous) {
      playTableMoveSound();
    }
  }, [isOnline, movesView.length]);

  function playMove(row: number, col: number) {
    if (isOnline) {
      if (!isMyOnlineTurn || resultView || boardView[row][col]) {
        return;
      }
      online.sendBadukMove(row, col);
      return;
    }

    if (isAiTurn || resultView || boardView[row][col]) {
      return;
    }
    commitLocalBadukMove(row, col, turn);
  }

  function passTurn() {
    if (isOnline) {
      if (!isMyOnlineTurn || resultView) {
        return;
      }
      online.passBadukTurn();
      return;
    }

    if (isAiTurn || resultView) {
      return;
    }
    commitLocalBadukPass(turn);
  }

  function commitLocalBadukMove(row: number, col: number, color: PlayerColor) {
    if (result || turn !== color) {
      return;
    }

    const applied = applyBadukMoveToBoard(board, localBadukState, color, row, col);
    if (!applied.ok) {
      setWarning(applied.message);
      window.setTimeout(() => setWarning(null), 2100);
      return;
    }

    const moveNumber = moves.length + 1;
    setBoard(applied.board);
    setMoves([...moves, { row, col, color, number: moveNumber, captures: applied.captures }]);
    setLocalBadukState({
      ...localBadukState,
      captures: {
        ...localBadukState.captures,
        [color]: localBadukState.captures[color] + applied.captures,
      },
      passCount: 0,
      previousBoardKey: applied.previousBoardKey,
    });
    setWarning(null);
    setTurn(getOppositeColor(color));
    playTableMoveSound();
  }

  function commitLocalBadukPass(color: PlayerColor) {
    if (result || turn !== color) {
      return;
    }

    const nextPassCount = localBadukState.passCount + 1;
    setMoves([...moves, { color, number: moves.length + 1, pass: true }]);
    setLocalBadukState({ ...localBadukState, passCount: nextPassCount });
    playTableMoveSound();

    if (nextPassCount >= 2) {
      setResult(evaluateBadukResult(board));
      return;
    }

    setTurn(getOppositeColor(color));
  }

  return (
    <div className="game-layout baduk-layout">
      <section className="board-stage" aria-label="바둑 보드">
        <div className={["wood-frame baduk-frame", boardCosmeticClass, stoneCosmeticClass].filter(Boolean).join(" ")}>
          <div className="baduk-board">
            {boardView.map((rowCells, row) =>
              rowCells.map((stone, col) => {
                const move = movesView.find((entry) => entry.row === row && entry.col === col);
                const isLastMove = Boolean(move && lastBoardMove?.number === move.number);
                return (
                  <button
                    className={[
                      "baduk-cell",
                      isBadukStarPoint(row, col) ? "star" : "",
                      stone ? `occupied ${stone}` : "",
                      isLastMove ? "last-move" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    key={`${row}-${col}`}
                    onClick={() => playMove(row, col)}
                    title={`${row + 1}, ${col + 1}`}
                    aria-label={`바둑 ${row + 1}행 ${col + 1}열`}
                  >
                    {stone && <span className="stone-piece" />}
                    {isLastMove && <span className="last-move-dot" aria-hidden="true" />}
                    {!stone && isBadukStarPoint(row, col) && <span className="star-dot" />}
                  </button>
                );
              }),
            )}
          </div>
        </div>
        {warning && (
          <div className="toast-alert" role="status">
            <Info size={18} />
            {warning}
          </div>
        )}
      </section>

      <aside className="match-console" aria-label="바둑 대국 정보">
        <StatusBlock
          title={resultView ? resultView.title : `${formatPlayer(turnView)} 차례`}
          detail={
            resultView
              ? resultView.detail
              : isSpectator
                ? "관전 중 · 착수와 1대1 채팅은 제한됩니다."
              : isAiMatch && aiMatch
                ? `${formatPlayer(playerSide)} 진영 · ${isAiTurn ? "AI가 수를 고르는 중" : "내 차례"} · ${getAiDifficultyLabel(aiMatch.difficulty)}`
              : isOnline
                ? `${formatPlayer(onlineRoom.yourColor ?? playerSide)} 진영 · ${isMyOnlineTurn ? "내 차례" : "상대 차례"}`
                : mode === "ranked"
                  ? `${formatPlayer(playerSide)} 기준으로 랭크가 반영됩니다.`
                  : "일반 대국은 랭크 변화 없이 진행됩니다."
          }
          result={resultView}
        />
        {isOnline && isSpectator && <MatchPlayersPanel room={onlineRoom} />}
        <MatchEndNotice
          result={resultView}
          playerSide={playerSide}
          mode={mode}
          rankResult={isOnline ? onlineRoom?.rankResult ?? null : null}
          coinReward={isOnline ? onlineRoom?.coinReward ?? null : null}
          onReturnToLobby={isOnline ? online.leaveRoom : onReturnToLobby}
          isSpectator={isSpectator}
        />
        {isOnline && !resultView && (
          <TurnTimerBadge seconds={remainingSeconds} isMine={isMyOnlineTurn} />
        )}
        {(isOnline || isAiMatch) && !resultView && <MatchElapsedBadge seconds={elapsedSeconds} />}
        {isOnline && onlineRoom.mode === "casual" && <SpectatorPanel room={onlineRoom} />}
        <div className="captured-panel baduk-score-panel">
          <div>
            <span>포획</span>
            <strong>흑 {badukState.captures.black} · 백 {badukState.captures.white}</strong>
          </div>
          <div>
            <span>덤</span>
            <strong>백 {badukState.komi}집</strong>
          </div>
          <div>
            <span>패스</span>
            <strong>{badukState.passCount}/2</strong>
          </div>
        </div>
        <div className="console-actions">
          {resultView ? (
            <button onClick={isOnline ? online.leaveRoom : onReturnToLobby ?? (() => setResult(null))}>
              <DoorOpen size={18} />
              로비로 돌아가기
            </button>
          ) : isSpectator ? (
            <button onClick={online.leaveRoom}>
              <DoorOpen size={18} />
              관전 나가기
            </button>
          ) : (
            <>
              {isOnline && onlineRoom && !isSpectator && <DrawOfferControls room={onlineRoom} online={online} />}
              <button onClick={passTurn} disabled={isOnline ? !isMyOnlineTurn : isAiTurn}>
                <Check size={18} />
                패스
              </button>
              <button
                onClick={
                  isOnline
                    ? online.resign
                    : () =>
                        setResult({
                          winner: getOppositeColor(playerSide),
                          title: `${formatPlayer(getOppositeColor(playerSide))} 기권승`,
                          detail: `${formatPlayer(playerSide)}이 기권했습니다.`,
                        })
                }
                disabled={isSpectator || (isAiMatch && isAiTurn)}
              >
                <Flag size={18} />
                기권
              </button>
            </>
          )}
        </div>
        <div className="history-panel">
          <div className="panel-title">
            <History size={17} />
            수순
          </div>
          <div className="move-list">
            {movesView.length === 0 ? (
              <span className="empty-history">첫 수를 기다리는 중</span>
            ) : (
              movesView
                .slice()
                .reverse()
                .slice(0, 14)
                .map((move) => (
                  <div key={move.number} className="history-row">
                    <span>{move.number}</span>
                    <strong>{formatPlayer(move.color)}</strong>
                    <em>{formatBoardMovePoint(move)}</em>
                  </div>
                ))
            )}
          </div>
        </div>
        {isOnline && onlineRoom && (
          <MatchChatPanel online={online} room={onlineRoom} disabled={Boolean(resultView) || isSpectator} />
        )}
      </aside>
    </div>
  );
}

function ChessGame({
  mode,
  playerSide,
  onlineRoom,
  online,
  onRankedResult,
  aiMatch,
  onReturnToLobby,
}: {
  mode: MatchMode;
  playerSide: PlayerColor;
  onlineRoom: OnlineRoom | null;
  online: OnlineClient;
  onRankedResult: (winner: MatchWinner) => void;
  aiMatch?: AiMatchConfig | null;
  onReturnToLobby?: () => void;
}) {
  const [game, setGame] = useState(() => new Chess());
  const [selected, setSelected] = useState<Square | null>(null);
  const [lastMove, setLastMove] = useState<{ from: Square; to: Square } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [rankCommitted, setRankCommitted] = useState(false);
  const isOnline = onlineRoom?.category === "chess";
  const displayGame = useMemo(() => {
    if (!isOnline || !onlineRoom.fen) {
      return game;
    }
    return new Chess(onlineRoom.fen);
  }, [game, isOnline, onlineRoom]);
  const resultView = isOnline ? onlineRoom.result ?? null : result;
  const isAiMatch = !isOnline && mode === "ai" && Boolean(aiMatch);
  const aiSide = isAiMatch ? getOppositeColor(playerSide) : null;
  const aiChessColor: Color | null = aiSide === "white" ? "w" : aiSide === "black" ? "b" : null;
  const humanChessColor: Color = playerSide === "white" ? "w" : "b";
  const isAiTurn = Boolean(aiChessColor && displayGame.turn() === aiChessColor && !resultView);
  const isSpectator = isOnline && onlineRoom.role === "spectator";
  const isMyOnlineTurn = isOnline && !isSpectator && onlineRoom.turn === onlineRoom.yourColor && !resultView;
  const boardPerspective: PlayerColor = isOnline ? onlineRoom.yourColor ?? "white" : playerSide;
  const isBoardFlipped = boardPerspective === "black";
  const boardCosmeticClass = getBoardCosmeticClass(online.shop?.equipped.boardSkin);
  const pieceCosmeticClass = getPieceCosmeticClass(online.shop?.equipped.pieceSkin);
  const remainingSeconds = useTurnTimer(isOnline && !resultView ? onlineRoom.turnExpiresAt : null);
  const aiStartedAt = aiMatch ? new Date(aiMatch.startedAt).toISOString() : null;
  const elapsedSeconds = useElapsedMatchSeconds(
    isOnline && !resultView ? onlineRoom.createdAt : isAiMatch && !resultView ? aiStartedAt : null,
  );
  const previousOnlineHistoryLengthRef = useRef<number | null>(null);
  useMatchEndSound(resultView, playerSide, onlineRoom?.id ?? aiMatch?.id ?? "local-chess");

  const legalMoves = useMemo(() => {
    if (!selected || resultView) {
      return [];
    }
    return displayGame.moves({ square: selected, verbose: true }) as Move[];
  }, [displayGame, resultView, selected]);

  const moveHistory = useMemo(
    () => (isOnline ? onlineRoom.history ?? [] : (game.history({ verbose: true }) as Move[])),
    [game, isOnline, onlineRoom],
  );
  const displayedLastMove = useMemo(() => {
    if (!isOnline) {
      return lastMove;
    }
    const move = moveHistory.at(-1);
    return move ? { from: move.from, to: move.to } : null;
  }, [isOnline, lastMove, moveHistory]);
  const captured = useMemo(() => getCapturedPieces(moveHistory), [moveHistory]);
  const boardMatrix = displayGame.board();

  useEffect(() => {
    if (!isOnline) {
      previousOnlineHistoryLengthRef.current = null;
      return;
    }
    const previous = previousOnlineHistoryLengthRef.current;
    previousOnlineHistoryLengthRef.current = moveHistory.length;
    if (previous !== null && moveHistory.length > previous) {
      playTableMoveSound();
    }
  }, [isOnline, moveHistory.length]);

  useEffect(() => {
    if (!isOnline && mode === "ranked" && result && !rankCommitted) {
      onRankedResult(result.winner);
      setRankCommitted(true);
    }
  }, [isOnline, mode, onRankedResult, rankCommitted, result]);

  useEffect(() => {
    if (!isAiMatch || !aiMatch || !aiChessColor || result || pendingPromotion || game.turn() !== aiChessColor) {
      return;
    }

    const timer = window.setTimeout(() => {
      const aiMove = chooseChessAiMove(game, aiChessColor, aiMatch.difficulty);
      if (aiMove) {
        commitChessMove(aiMove.from, aiMove.to, aiMove.promotion);
      }
    }, getAiMoveDelay(aiMatch.difficulty));

    return () => window.clearTimeout(timer);
  }, [aiChessColor, aiMatch, game, isAiMatch, pendingPromotion, result]);

  useEffect(() => {
    if (isOnline) {
      setSelected(null);
      setPendingPromotion(null);
    }
  }, [isOnline, onlineRoom?.fen]);

  function resetGame() {
    if (isOnline) {
      return;
    }
    setGame(new Chess());
    setSelected(null);
    setLastMove(null);
    setPendingPromotion(null);
    setResult(null);
    setRankCommitted(false);
  }

  function resignGame() {
    if (isOnline) {
      online.resign();
      return;
    }

    if (result) {
      return;
    }
    const resigning = game.turn() === "w" ? "white" : "black";
    const winner = resigning === "white" ? "black" : "white";
    setResult({
      winner,
      title: `${formatPlayer(winner)} 기권승`,
      detail: `${formatPlayer(resigning)}이 기권했습니다.`,
    });
  }

  function handleSquareClick(square: Square) {
    if (resultView || pendingPromotion || isAiTurn) {
      return;
    }

    const piece = displayGame.get(square);
    const turnColor = displayGame.turn();
    const myColor = onlineRoom?.yourColor === "white" ? "w" : "b";

    if (!selected) {
      if (
        piece?.color === turnColor &&
        (!isOnline
          ? !isAiMatch || piece.color === humanChessColor
          : isMyOnlineTurn && piece.color === myColor)
      ) {
        setSelected(square);
      }
      return;
    }

    if (selected === square) {
      setSelected(null);
      return;
    }

    const matchingMoves = legalMoves.filter((move) => move.to === square);

    if (matchingMoves.length === 0) {
      if (
        piece?.color === turnColor &&
        (!isOnline
          ? !isAiMatch || piece.color === humanChessColor
          : isMyOnlineTurn && piece.color === myColor)
      ) {
        setSelected(square);
      } else {
        setSelected(null);
      }
      return;
    }

    if (matchingMoves.some((move) => move.isPromotion())) {
      setPendingPromotion({ from: selected, to: square, color: turnColor });
      return;
    }

    commitChessMove(selected, square);
  }

  function commitChessMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (isOnline) {
      online.sendChessMove(from, to, promotion);
      setSelected(null);
      setPendingPromotion(null);
      return;
    }

    const nextGame = cloneChessGame(game);
    const move = nextGame.move({ from, to, promotion });

    setGame(nextGame);
    setSelected(null);
    setPendingPromotion(null);
    setLastMove({ from: move.from, to: move.to });
    playTableMoveSound();

    const nextResult = evaluateChessResult(nextGame);
    if (nextResult) {
      setResult(nextResult);
    }
  }

  function finishPromotion(piece: PieceSymbol) {
    if (!pendingPromotion) {
      return;
    }
    commitChessMove(pendingPromotion.from, pendingPromotion.to, piece);
  }

  return (
    <div className="game-layout chess-layout">
      <section className="board-stage" aria-label="체스 보드">
        <div className={["wood-frame chess-frame", boardCosmeticClass, pieceCosmeticClass].filter(Boolean).join(" ")}>
          <div className="chess-board">
            {boardMatrix.map((_, rowIndex) =>
              FILES.map((__, colIndex) => {
                const boardRowIndex = isBoardFlipped ? 7 - rowIndex : rowIndex;
                const fileIndex = isBoardFlipped ? 7 - colIndex : colIndex;
                const piece = boardMatrix[boardRowIndex][fileIndex];
                const rankLabel = 8 - boardRowIndex;
                const square = `${FILES[fileIndex]}${rankLabel}` as Square;
                const isLight = (boardRowIndex + fileIndex) % 2 === 0;
                const isSelected = selected === square;
                const isLegal = legalMoves.some((move) => move.to === square);
                const isLast = displayedLastMove?.from === square || displayedLastMove?.to === square;
                const isLastTo = displayedLastMove?.to === square;
                const isKingInCheck =
                  displayGame.isCheck() && piece?.type === "k" && piece.color === displayGame.turn();

                return (
                  <button
                    className={[
                      "chess-square",
                      isLight ? "light" : "dark",
                      isSelected ? "selected" : "",
                      isLegal ? "legal" : "",
                      isLast ? "last" : "",
                      isKingInCheck ? "check" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    key={square}
                    onClick={() => handleSquareClick(square)}
                    aria-label={`체스 ${square}`}
                  >
                    {piece && (
                      <span className={`chess-piece ${piece.color === "w" ? "white" : "black"}`}>
                        {CHESS_GLYPHS[piece.color][piece.type]}
                      </span>
                    )}
                    {rowIndex === 7 && <span className="file-label">{FILES[fileIndex]}</span>}
                    {colIndex === 0 && <span className="rank-label">{rankLabel}</span>}
                    {isLastTo && <span className="chess-last-move-dot" aria-hidden="true" />}
                  </button>
                );
              }),
            )}
          </div>
        </div>

        {pendingPromotion && (
          <div className="promotion-popover" role="dialog" aria-label="프로모션 선택">
            {(["q", "r", "b", "n"] as PieceSymbol[]).map((piece) => (
              <button key={piece} onClick={() => finishPromotion(piece)}>
                <span>{CHESS_GLYPHS[pendingPromotion.color][piece]}</span>
                {PIECE_NAMES[piece]}
              </button>
            ))}
          </div>
        )}
      </section>

      <aside className="match-console" aria-label="체스 대국 정보">
        <StatusBlock
          title={resultView ? resultView.title : `${formatChessTurn(displayGame.turn())} 차례`}
          detail={
            resultView
              ? resultView.detail
              : isSpectator
                ? "관전 중 · 착수와 1대1 채팅은 제한됩니다."
              : isAiMatch && aiMatch
                ? `${formatPlayer(playerSide)} 진영 · ${isAiTurn ? "AI가 수를 고르는 중" : "내 차례"} · ${getAiDifficultyLabel(aiMatch.difficulty)}`
              : displayGame.isCheck()
                ? "체크 상태입니다."
                : isOnline
                  ? `${formatPlayer(onlineRoom.yourColor ?? playerSide)} 진영 · ${isMyOnlineTurn ? "내 차례" : "상대 차례"}`
                : mode === "ranked"
                  ? `${formatPlayer(playerSide)} 기준으로 랭크가 반영됩니다.`
                  : "일반 대국은 랭크 변동 없이 진행됩니다."
          }
          result={resultView}
        />
        {isOnline && isSpectator && <MatchPlayersPanel room={onlineRoom} />}
        <MatchEndNotice
          result={resultView}
          playerSide={playerSide}
          mode={mode}
          rankResult={isOnline ? onlineRoom?.rankResult ?? null : null}
          coinReward={isOnline ? onlineRoom?.coinReward ?? null : null}
          onReturnToLobby={isOnline ? online.leaveRoom : onReturnToLobby}
          isSpectator={isSpectator}
        />
        {isOnline && !resultView && (
          <TurnTimerBadge seconds={remainingSeconds} isMine={isMyOnlineTurn} />
        )}
        {(isOnline || isAiMatch) && !resultView && <MatchElapsedBadge seconds={elapsedSeconds} />}
        {isOnline && onlineRoom.mode === "casual" && <SpectatorPanel room={onlineRoom} />}
        <div className="console-actions">
          {resultView ? (
            <button onClick={isOnline ? online.leaveRoom : onReturnToLobby ?? resetGame}>
              <DoorOpen size={18} />
              로비로 돌아가기
            </button>
          ) : isSpectator ? (
            <button onClick={online.leaveRoom}>
              <DoorOpen size={18} />
              관전 나가기
            </button>
          ) : (
            <>
              {isOnline && onlineRoom && !isSpectator && <DrawOfferControls room={onlineRoom} online={online} />}
              <button onClick={resignGame} disabled={isSpectator || (isAiMatch && isAiTurn)}>
                <Flag size={18} />
                기권
              </button>
            </>
          )}
        </div>
        <div className="captured-panel">
          <div>
            <span>화이트가 잡은 기물</span>
            <strong>{captured.w.join(" ") || "없음"}</strong>
          </div>
          <div>
            <span>블랙이 잡은 기물</span>
            <strong>{captured.b.join(" ") || "없음"}</strong>
          </div>
        </div>
        <div className="history-panel">
          <div className="panel-title">
            <History size={17} />
            기보
          </div>
          <div className="move-list">
            {moveHistory.length === 0 ? (
              <span className="empty-history">첫 수를 기다리는 중</span>
            ) : (
              moveHistory
                .slice()
                .reverse()
                .slice(0, 12)
                .map((move, index) => (
                  <div key={`${move.lan}-${index}`} className="history-row">
                    <span>{moveHistory.length - index}</span>
                    <strong>{move.color === "w" ? "화이트" : "블랙"}</strong>
                    <em>{move.san}</em>
                  </div>
                ))
            )}
          </div>
        </div>
        {isOnline && onlineRoom && (
          <MatchChatPanel online={online} room={onlineRoom} disabled={Boolean(resultView) || isSpectator} />
        )}
      </aside>
    </div>
  );
}

function StatusBlock({
  title,
  detail,
  result,
}: {
  title: string;
  detail: string;
  result: MatchResult | null;
}) {
  return (
    <div className={`status-block ${result ? "finished" : ""}`}>
      <div className="status-icon">{result ? <Trophy size={24} /> : <Swords size={24} />}</div>
      <div>
        <strong>{title}</strong>
        <span>{detail}</span>
      </div>
    </div>
  );
}

function MatchEndNotice({
  result,
  playerSide,
  mode,
  rankResult,
  coinReward,
  onReturnToLobby,
  isSpectator = false,
}: {
  result: MatchResult | null;
  playerSide: PlayerColor;
  mode: MatchMode;
  rankResult?: RankResultNotice | null;
  coinReward?: MatchCoinReward | null;
  onReturnToLobby?: () => void;
  isSpectator?: boolean;
}) {
  const resultKey = result ? `${result.winner}:${result.title}:${result.detail}` : null;
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!resultKey) {
      setDismissedKey(null);
    }
  }, [resultKey]);

  if (!result || !resultKey || dismissedKey === resultKey) {
    return null;
  }

  const outcome = isSpectator ? "draw" : rankResult?.outcome ?? getPlayerOutcome(result, playerSide);
  const Icon = outcome === "win" ? Trophy : outcome === "loss" ? Flag : Medal;
  const title = isSpectator ? "대국 종료" : outcome === "win" ? "승리" : outcome === "loss" ? "패배" : "무승부";
  const pointText = getMatchPointText(mode, rankResult);

  return (
    <div className="notice-modal-backdrop result-modal-backdrop" role="dialog" aria-modal="true">
      <section className={`match-end-notice ${outcome}`}>
        <div className="match-end-icon">
          <Icon size={22} />
        </div>
        <div>
          <span>{mode === "ranked" ? "랭크 대국 결과" : mode === "ai" ? "AI 대국 결과" : "일반 대국 결과"}</span>
          <strong>{title}</strong>
          <p className="match-end-detail">{result.detail}</p>
          <p>{pointText}</p>
        </div>
        {!isSpectator && coinReward && (
          <div className="match-coin-reward">
            <Gem size={16} />
            <span>Coin</span>
            <strong>+{coinReward.coins.toLocaleString("ko-KR")}</strong>
          </div>
        )}
        {rankResult && (
          <em>
            {rankResult.placementCompleted ? "배치 완료 · " : ""}
            {rankResult.previousLp} → {rankResult.lp} {POINT_LABEL}
          </em>
        )}
        <div className="match-end-actions">
          <button className="secondary" onClick={() => setDismissedKey(resultKey)}>
            <Check size={16} />
            계속 보기
          </button>
          {onReturnToLobby && (
            <button onClick={onReturnToLobby}>
              <DoorOpen size={16} />
              로비로 돌아가기
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function ReconnectNoticeModal({ deadlineAt }: { deadlineAt: string }) {
  const remainingSeconds = useTurnTimer(deadlineAt) ?? 0;

  return (
    <div className="notice-modal-backdrop reconnect-modal-backdrop" role="dialog" aria-modal="true">
      <section className="reconnect-notice-card">
        <div className="reconnect-icon">
          <Wifi size={24} />
        </div>
        <div>
          <span>재접속 중</span>
          <strong>대국을 복구하고 있습니다</strong>
          <p>일시적으로 연결이 끊겼습니다. 대국 화면을 유지한 채 서버와 다시 연결을 시도합니다.</p>
        </div>
        <em>{remainingSeconds}초</em>
      </section>
    </div>
  );
}

function getPlayerOutcome(result: MatchResult, playerSide: PlayerColor): RankResultNotice["outcome"] {
  if (result.winner === "draw") {
    return "draw";
  }
  return result.winner === playerSide ? "win" : "loss";
}

function getMatchPointText(mode: MatchMode, rankResult?: RankResultNotice | null) {
  if (mode !== "ranked") {
    return "일반전은 LP 변동이 없습니다.";
  }
  if (!rankResult) {
    return "LP 정산 정보를 확인 중입니다.";
  }
  if (rankResult.placement && !rankResult.placement.complete) {
    return `배치 평가 ${rankResult.placement.games}/${rankResult.placement.required} · ${rankResult.placement.remaining}게임 남음`;
  }
  if (rankResult.placementCompleted) {
    return `배치 완료 · ${rankResult.lp} ${POINT_LABEL} 확정`;
  }
  if (rankResult.lpDelta > 0) {
    return `${rankResult.lpDelta} ${POINT_LABEL} 획득`;
  }
  if (rankResult.lpDelta < 0) {
    return `${Math.abs(rankResult.lpDelta)} ${POINT_LABEL} 감소`;
  }
  return `${POINT_LABEL} 변동 없음`;
}

function TurnTimerBadge({
  seconds,
  isMine,
}: {
  seconds: number | null;
  isMine: boolean;
}) {
  const safeSeconds = Math.max(0, seconds ?? 0);
  const urgent = safeSeconds <= 10;
  return (
    <div className={`turn-timer ${urgent ? "urgent" : ""}`}>
      <Clock size={17} />
      <span>{isMine ? "내 제한 시간" : "상대 제한 시간"}</span>
      <strong>{formatTurnSeconds(safeSeconds)}</strong>
    </div>
  );
}

function MatchElapsedBadge({ seconds }: { seconds: number | null }) {
  return (
    <div className="match-elapsed">
      <Clock size={17} />
      <span>대국 진행 시간</span>
      <strong>{formatRoomElapsed(seconds ?? 0)}</strong>
    </div>
  );
}

function DrawOfferControls({
  room,
  online,
}: {
  room: OnlineRoom;
  online: OnlineClient;
}) {
  const offer = room.drawOffer ?? null;
  const isMine = offer?.fromUserId === online.playerId;

  if (!offer) {
    return (
      <button className="secondary" onClick={online.offerDraw}>
        <Medal size={18} />
        무승부 제의
      </button>
    );
  }

  if (isMine) {
    return (
      <button className="secondary draw-offer-pending" onClick={online.cancelDrawOffer}>
        <Clock size={18} />
        제의 취소
      </button>
    );
  }

  return (
    <div className="draw-offer-response" role="group" aria-label="무승부 제의 응답">
      <span>{offer.fromName || formatPlayer(offer.fromColor)}의 무승부 제의</span>
      <button onClick={() => online.respondDrawOffer(true)}>
        <Check size={16} />
        수락
      </button>
      <button className="secondary" onClick={() => online.respondDrawOffer(false)}>
        <X size={16} />
        거절
      </button>
    </div>
  );
}

function useOnlineClient(): OnlineClient {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectRef = useRef<number | null>(null);
  const activeRoomRef = useRef<OnlineRoom | null>(null);
  const roomReconnectClearRef = useRef<number | null>(null);
  const shouldReconnectRef = useRef(true);
  const [connected, setConnected] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [authProviders, setAuthProviders] = useState<AuthProvider[]>(DEFAULT_AUTH_PROVIDERS);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [playerName, setPlayerNameState] = useState("Guest");
  const [onlineCount, setOnlineCount] = useState(0);
  const [queueStatus, setQueueStatus] = useState<"idle" | "waiting" | "room">("idle");
  const [queueCategory, setQueueCategory] = useState<GameCategory | null>(null);
  const [queueMode, setQueueMode] = useState<MatchMode | null>(null);
  const [queueStartedAt, setQueueStartedAt] = useState<number | null>(null);
  const [room, setRoom] = useState<OnlineRoom | null>(null);
  const [reconnectDeadlineAt, setReconnectDeadlineAt] = useState<string | null>(null);
  const [casualRooms, setCasualRooms] = useState<CasualRooms>(EMPTY_CASUAL_ROOMS);
  const [rankedActivity, setRankedActivity] = useState<RankedActivity>(EMPTY_RANKED_ACTIVITY);
  const [rankings, setRankings] = useState<OnlineRankings | null>(null);
  const [shop, setShop] = useState<ShopState | null>(null);
  const [lobbyChat, setLobbyChat] = useState<ChatMessage[]>([]);
  const [directMessages, setDirectMessages] = useState<DirectMessage[]>([]);
  const [friendRequests, setFriendRequests] = useState<PublicProfile[]>([]);
  const [promotionNotice, setPromotionNotice] = useState<RankPromotionNotice | null>(null);
  const [placementNotice, setPlacementNotice] = useState<PlacementNotice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastRoomChatSoundRef = useRef<{ roomId: string; messageId: string } | null>(null);

  useEffect(() => {
    activeRoomRef.current = room;
  }, [room]);

  const clearRoomReconnectTimer = useCallback(() => {
    if (roomReconnectClearRef.current) {
      window.clearTimeout(roomReconnectClearRef.current);
      roomReconnectClearRef.current = null;
    }
    setReconnectDeadlineAt(null);
  }, []);

  useEffect(() => {
    if (!room) {
      lastRoomChatSoundRef.current = null;
      return;
    }

    const latestMessage = room.chat?.at(-1) ?? null;
    const latestMessageId = latestMessage?.id ?? "";
    const previous = lastRoomChatSoundRef.current;
    if (!previous || previous.roomId !== room.id) {
      lastRoomChatSoundRef.current = { roomId: room.id, messageId: latestMessageId };
      return;
    }
    if (previous.messageId === latestMessageId) {
      return;
    }

    lastRoomChatSoundRef.current = { roomId: room.id, messageId: latestMessageId };
    if (latestMessage && latestMessage.userId !== user?.id) {
      playChatNotificationSound();
    }
  }, [room, user?.id]);

  const sendJson = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    setError("온라인 서버에 연결되어 있지 않습니다.");
    return false;
  }, []);

  const loadMe = useCallback(async () => {
    setAuthLoading(true);
    try {
      const response = await fetch("/api/me", { credentials: "include" });
      if (!response.ok) {
        throw new Error("failed to load current user");
      }
      const payload = await response.json();
      const nextUser = normalizeAuthUser(payload.user);
      setAuthenticated(Boolean(payload.authenticated));
      setAuthProviders(normalizeAuthProviders(payload.authProviders));
      setUser(nextUser);
      if (nextUser?.nickname) {
        setPlayerNameState(nextUser.nickname);
      } else {
        setPlayerNameState("Guest");
      }
      if (payload.rankings) {
        setRankings(payload.rankings);
      } else {
        setRankings(null);
      }
      setShop(normalizeShopState(payload.shop));
      setFriendRequests(normalizePublicProfiles(payload.friendRequests));
    } catch {
      setAuthenticated(false);
      setUser(null);
      setPlayerNameState("Guest");
      setRankings(null);
      setShop(null);
      setFriendRequests([]);
      setPromotionNotice(null);
      setPlacementNotice(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const connect = useCallback(() => {
    const existing = wsRef.current;
    if (existing?.readyState === WebSocket.OPEN || existing?.readyState === WebSocket.CONNECTING) {
      return;
    }
    if (reconnectRef.current) {
      window.clearTimeout(reconnectRef.current);
      reconnectRef.current = null;
    }

    const ws = new WebSocket(getWebSocketUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      setError(null);
      ws.send(JSON.stringify({ type: "hello" }));
    };

    ws.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        setError("서버 메시지를 읽지 못했습니다.");
        return;
      }
      if (typeof message.authenticated === "boolean") {
        setAuthenticated(message.authenticated);
        if (!message.authenticated) {
          setUser(null);
          setRankings(null);
          setShop(null);
          setLobbyChat([]);
          setDirectMessages([]);
          setFriendRequests([]);
          setPromotionNotice(null);
          setPlacementNotice(null);
          setPlayerNameState("Guest");
          setQueueStatus("idle");
          setQueueCategory(null);
          setQueueMode(null);
          setQueueStartedAt(null);
        }
      }
      if (message.user) {
        const nextUser = normalizeAuthUser(message.user);
        setUser(nextUser);
        if (nextUser?.nickname) {
          setPlayerNameState(nextUser.nickname);
        }
      }
      if (message.rankings) {
        setRankings(message.rankings);
      }
      if (message.shop) {
        setShop(normalizeShopState(message.shop));
      }
      if (Array.isArray(message.authProviders)) {
        setAuthProviders(normalizeAuthProviders(message.authProviders));
      }
      if (Array.isArray(message.friendRequests)) {
        setFriendRequests(normalizePublicProfiles(message.friendRequests));
      }
      if (Array.isArray(message.lobbyChat)) {
        setLobbyChat(normalizeChatMessages(message.lobbyChat));
      }
      if (typeof message.onlineCount === "number") {
        setOnlineCount(message.onlineCount);
      }
      if (message.casualRooms) {
        setCasualRooms(normalizeCasualRooms(message.casualRooms));
      }
      if (message.rankedActivity) {
        setRankedActivity(normalizeRankedActivity(message.rankedActivity));
      }

      if (message.type === "hello") {
        setConnected(true);
        setAuthLoading(false);
        setError(null);
        return;
      }

      if (message.type === "lobby") {
        return;
      }

      if (message.type === "shop") {
        setShop(normalizeShopState(message.shop));
        return;
      }

      if (message.type === "lobbyChat" && message.message) {
        const nextMessage = normalizeChatMessage(message.message);
        if (nextMessage) {
          setLobbyChat((current) => appendUniqueChatMessage(current, nextMessage));
        }
        return;
      }

      if (message.type === "queue") {
        if (message.status === "waiting") {
          setQueueStatus("waiting");
          setQueueCategory(isGameCategory(message.category) ? message.category : null);
          setQueueMode(isMatchMode(message.mode) ? message.mode : "ranked");
          setQueueStartedAt((current) => current ?? Date.now());
        } else {
          setQueueStatus("idle");
          setQueueCategory(null);
          setQueueMode(null);
          setQueueStartedAt(null);
        }
        setError(null);
        return;
      }

      if (message.type === "casualRoom") {
        setQueueStatus(message.status === "waiting" ? "room" : "idle");
        setQueueCategory(null);
        setQueueMode(null);
        setQueueStartedAt(null);
        setError(null);
        return;
      }

      if (message.type === "room") {
        clearRoomReconnectTimer();
        if (!message.room) {
          setRoom(null);
          setQueueStatus("idle");
          setQueueCategory(null);
          setQueueMode(null);
          setQueueStartedAt(null);
          setError(null);
          return;
        }
        const spectators = normalizeCasualRoomParticipants(message.room.spectators);
        setRoom({
          ...message.room,
          role: message.room.role === "spectator" ? "spectator" : "player",
          createdAt: typeof message.room.createdAt === "string" ? message.room.createdAt : undefined,
          yourColor: message.room.yourColor === "black" || message.room.yourColor === "white" ? message.room.yourColor : null,
          chat: normalizeChatMessages(message.room?.chat),
          drawOffer: normalizeDrawOffer(message.room?.drawOffer),
          spectators,
          spectatorCount: normalizeRoomCount(message.room.spectatorCount, spectators.length, 0),
          promotion: normalizeRankPromotionNotice(message.room?.promotion),
          rankResult: normalizeRankResultNotice(message.room?.rankResult),
          coinReward: normalizeMatchCoinReward(message.room?.coinReward),
        });
        setQueueStatus("idle");
        setQueueCategory(null);
        setQueueMode(null);
        setQueueStartedAt(null);
        setError(null);
        return;
      }

      if (message.type === "friendship") {
        const profile = normalizePublicProfile(message.profile);
        if (profile) {
          setFriendRequests((current) => updateFriendRequestList(current, profile));
        }
        setError(message.message ?? "친구 상태가 업데이트되었습니다.");
        return;
      }

      if (message.type === "directMessage" && message.message) {
        const nextMessage = normalizeDirectMessage(message.message);
        if (nextMessage) {
          setDirectMessages((current) => appendUniqueDirectMessage(current, nextMessage));
          setError(`${nextMessage.senderNickname}님에게 쪽지가 도착했습니다.`);
        }
        return;
      }

      if (message.type === "error") {
        setQueueStatus((current) => {
          if (current === "waiting") {
            setQueueCategory(null);
            setQueueMode(null);
            setQueueStartedAt(null);
            return "idle";
          }
          return current;
        });
        setError(message.message ?? "온라인 요청을 처리하지 못했습니다.");
      }
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      const hadActiveRoom = Boolean(activeRoomRef.current);
      setConnected(false);
      setQueueStatus("idle");
      setQueueCategory(null);
      setQueueMode(null);
      setQueueStartedAt(null);
      if (hadActiveRoom && shouldReconnectRef.current) {
        const reconnectDeadline = new Date(Date.now() + ROOM_RECONNECT_VIEW_GRACE_MS).toISOString();
        setError("대국 서버 연결이 끊겨 재접속 중입니다. 잠시만 기다려주세요.");
        clearRoomReconnectTimer();
        setReconnectDeadlineAt(reconnectDeadline);
        roomReconnectClearRef.current = window.setTimeout(() => {
          setRoom(null);
          setQueueStatus("idle");
          setError("재접속 유예 시간이 지나 로비로 돌아왔습니다.");
          setReconnectDeadlineAt(null);
          roomReconnectClearRef.current = null;
        }, ROOM_RECONNECT_VIEW_GRACE_MS);
      } else {
        clearRoomReconnectTimer();
        setRoom(null);
      }
      setCasualRooms(EMPTY_CASUAL_ROOMS);
      setRankedActivity(EMPTY_RANKED_ACTIVITY);
      setLobbyChat([]);
      if (shouldReconnectRef.current) {
        reconnectRef.current = window.setTimeout(connect, 2500);
      }
    };

    ws.onerror = () => {
      setError("온라인 서버 연결을 확인하세요.");
    };
  }, [clearRoomReconnectTimer]);

  useEffect(() => {
    shouldReconnectRef.current = true;
    loadMe();
    connect();
    return () => {
      shouldReconnectRef.current = false;
      clearRoomReconnectTimer();
      if (reconnectRef.current) {
        window.clearTimeout(reconnectRef.current);
        reconnectRef.current = null;
      }
      const ws = wsRef.current;
      wsRef.current = null;
      ws?.close();
    };
  }, [clearRoomReconnectTimer, connect, loadMe]);

  useEffect(() => {
    if (!authenticated) {
      setDirectMessages([]);
      setFriendRequests([]);
      return;
    }

    let cancelled = false;
    fetch("/api/messages", { credentials: "include" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.message ?? "failed to load messages");
        }
        if (!cancelled) {
          setDirectMessages(normalizeDirectMessages(payload.messages));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDirectMessages([]);
        }
      });

    fetch("/api/friends/requests", { credentials: "include" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.message ?? "failed to load friend requests");
        }
        if (!cancelled) {
          setFriendRequests(normalizePublicProfiles(payload.requests));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFriendRequests([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authenticated]);

  const postJson = useCallback(async (url: string, body: unknown) => {
    const response = await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.message ?? "요청을 처리하지 못했습니다.");
    }
    return payload;
  }, []);

  return {
    connected,
    authenticated,
    authLoading,
    authProviders,
    user,
    playerId: user?.id ?? "",
    playerName,
    onlineCount,
    queueStatus,
    queueCategory,
    queueMode,
    queueStartedAt,
    room,
    reconnectDeadlineAt,
    casualRooms,
    rankedActivity,
    rankings,
    shop,
    lobbyChat,
    directMessages,
    friendRequests,
    promotionNotice,
    placementNotice,
    error,
    login: (provider) => {
      window.location.href = `/auth/${provider}/start`;
    },
    logout: () => {
      void fetch("/auth/logout", {
        method: "POST",
        credentials: "include",
      }).finally(() => {
        window.location.href = "/";
      });
    },
    setPlayerName: setPlayerNameState,
    saveNickname: async () => {
      try {
        const payload = await postJson("/api/profile/nickname", { nickname: playerName });
        const nextUser = normalizeAuthUser(payload.user);
        setUser(nextUser);
        setAuthenticated(true);
        if (nextUser?.nickname) {
          setPlayerNameState(nextUser.nickname);
        }
        if (payload.rankings) {
          setRankings(payload.rankings);
        }
        sendJson({ type: "hello" });
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "닉네임을 저장하지 못했습니다.");
      }
    },
    deleteAccount: async () => {
      try {
        const response = await fetch("/api/account", {
          method: "DELETE",
          credentials: "include",
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.message ?? "탈퇴를 처리하지 못했습니다.");
        }
        window.location.href = "/";
      } catch (err) {
        setError(err instanceof Error ? err.message : "탈퇴를 처리하지 못했습니다.");
        throw err;
      }
    },
    findMatch: (category, mode) => {
      if (!authenticated) {
        setError("로그인 후 이용할 수 있습니다.");
        return;
      }
      if (mode === "casual") {
        setError("일반전은 방 목록에서 열린 방을 선택하거나 방을 만들어 진행하세요.");
        return;
      }
      if (mode === "ai") {
        setError("AI 연습은 일반/랭크 매칭과 분리된 별도 모드입니다.");
        return;
      }
      setRoom(null);
      setPromotionNotice(null);
      setPlacementNotice(null);
      if (sendJson({ type: "queue", category, mode })) {
        setQueueStatus("waiting");
        setQueueCategory(category);
        setQueueMode(mode);
        setQueueStartedAt(Date.now());
      }
    },
    createCasualRoom: (category) => {
      if (!authenticated) {
        setError("로그인 후 이용할 수 있습니다.");
        return;
      }
      setRoom(null);
      setPromotionNotice(null);
      setPlacementNotice(null);
      if (sendJson({ type: "createCasualRoom", category })) {
        setQueueStatus("room");
        setQueueCategory(null);
        setQueueMode(null);
        setQueueStartedAt(null);
      }
    },
    joinCasualRoom: (roomId) => {
      if (!authenticated) {
        setError("로그인 후 이용할 수 있습니다.");
        return;
      }
      setRoom(null);
      setPromotionNotice(null);
      setPlacementNotice(null);
      sendJson({ type: "joinCasualRoom", roomId });
    },
    spectateCasualRoom: (roomId) => {
      if (!authenticated) {
        setError("로그인 후 이용할 수 있습니다.");
        return;
      }
      setRoom(null);
      setPromotionNotice(null);
      setPlacementNotice(null);
      if (sendJson({ type: "spectateRoom", roomId })) {
        setQueueStatus("idle");
        setQueueCategory(null);
        setQueueMode(null);
        setQueueStartedAt(null);
      }
    },
    reportUser: async (reportedUserId, matchId, reasons = ["cheating"], detail) => {
      try {
        const reasonLabels = reasons.map(getReportReasonLabel).join(", ");
        await postJson("/api/reports", {
          reportedUserId,
          matchId,
          reason: reasons.join(","),
          detail: detail?.trim() || `신고 분야: ${reasonLabels}`,
        });
        setError("신고가 접수되었습니다.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "신고를 접수하지 못했습니다.");
        throw err;
      }
    },
    blockUser: async (blockedUserId) => {
      try {
        await postJson("/api/blocks", { blockedUserId });
        setError("차단되었습니다. 이후 해당 유저와 매칭되지 않습니다.");
        sendJson({ type: "cancelQueue" });
        setQueueStatus("idle");
        setQueueCategory(null);
        setQueueMode(null);
        setQueueStartedAt(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "차단하지 못했습니다.");
        throw err;
      }
    },
    unblockUser: async (blockedUserId) => {
      try {
        const response = await fetch(`/api/blocks/${encodeURIComponent(blockedUserId)}`, {
          method: "DELETE",
          credentials: "include",
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.message ?? "차단을 해제하지 못했습니다.");
        }
        setError("차단을 해제했습니다.");
        sendJson({ type: "hello" });
      } catch (err) {
        setError(err instanceof Error ? err.message : "차단을 해제하지 못했습니다.");
        throw err;
      }
    },
    sendFriendRequest: async (friendUserId) => {
      try {
        const payload = await postJson("/api/friends", { friendUserId });
        const relationship = payload.relationship as ProfileRelationship | undefined;
        if (relationship?.friendship !== "received") {
          setFriendRequests((current) => current.filter((profile) => profile.id !== friendUserId));
        }
        setError(getFriendshipActionMessage(relationship?.friendship ?? "sent"));
        return relationship ?? { isSelf: false, isBlockedByViewer: false, isBlockedByTarget: false, friendship: "sent" };
      } catch (err) {
        setError(err instanceof Error ? err.message : "친구 요청을 보내지 못했습니다.");
        throw err;
      }
    },
    removeFriend: async (friendUserId) => {
      try {
        const response = await fetch(`/api/friends/${encodeURIComponent(friendUserId)}`, {
          method: "DELETE",
          credentials: "include",
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.message ?? "친구를 삭제하지 못했습니다.");
        }
        setFriendRequests((current) => current.filter((profile) => profile.id !== friendUserId));
        setError("친구 목록에서 삭제했습니다.");
        return payload.relationship ?? { isSelf: false, isBlockedByViewer: false, isBlockedByTarget: false, friendship: "none" };
      } catch (err) {
        setError(err instanceof Error ? err.message : "친구를 삭제하지 못했습니다.");
        throw err;
      }
    },
    sendDirectMessage: async (receiverUserId, body) => {
      try {
        const payload = await postJson("/api/messages", { receiverUserId, body });
        const message = normalizeDirectMessage(payload.message);
        if (message) {
          setDirectMessages((current) => appendUniqueDirectMessage(current, message));
        }
        setError("쪽지를 보냈습니다.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "쪽지를 보내지 못했습니다.");
        throw err;
      }
    },
    purchaseShopItem: async (itemId) => {
      try {
        const payload = await postJson("/api/shop/purchase", { itemId });
        setShop(normalizeShopState(payload.shop));
        setError(payload.message ?? "아이템을 구매했습니다.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "아이템을 구매하지 못했습니다.");
        throw err;
      }
    },
    equipShopItem: async (itemId) => {
      try {
        const payload = await postJson("/api/shop/equip", { itemId });
        setShop(normalizeShopState(payload.shop));
        setError("아이템을 장착했습니다.");
      } catch (err) {
        setError(err instanceof Error ? err.message : "아이템을 장착하지 못했습니다.");
        throw err;
      }
    },
    useShopItem: async (itemId) => {
      try {
        const payload = await postJson("/api/shop/use", { itemId });
        setShop(normalizeShopState(payload.shop));
        setError("아이템을 사용했습니다.");
        if (payload.profile) {
          sendJson({ type: "hello" });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "아이템을 사용하지 못했습니다.");
        throw err;
      }
    },
    searchProfiles: async (query) => {
      const response = await fetch(`/api/profiles/search?q=${encodeURIComponent(query)}`, {
        credentials: "include",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.message ?? "프로필을 검색하지 못했습니다.");
      }
      return normalizePublicProfiles(payload.profiles);
    },
    loadProfile: async (profileId) => {
      const response = await fetch(`/api/profiles/${encodeURIComponent(profileId)}`, {
        credentials: "include",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.message ?? "프로필을 불러오지 못했습니다.");
      }
      const profile = normalizePublicProfile(payload.profile);
      if (!profile) {
        throw new Error("?꾨줈?꾩쓣 遺덈윭?ㅼ? 紐삵뻽?듬땲??");
      }
      return profile;
    },
    sendLobbyChat: (body) => {
      if (!authenticated) {
        setError("로그인 후 이용할 수 있습니다.");
        return false;
      }
      return sendJson({ type: "lobbyChat", body });
    },
    sendRoomChat: (body) => {
      if (!room) {
        setError("진행 중인 대국에서만 채팅할 수 있습니다.");
        return false;
      }
      if (room.role === "spectator") {
        setError("관전 중에는 1대1 채팅을 사용할 수 없습니다.");
        return false;
      }
      return sendJson({ type: "roomChat", body });
    },
    cancelQueue: () => {
      sendJson({ type: "cancelQueue" });
      setQueueStatus("idle");
      setQueueCategory(null);
      setQueueMode(null);
      setQueueStartedAt(null);
    },
    leaveRoom: () => {
      if (room?.role === "spectator") {
        sendJson({ type: "leaveRoom" });
      }
      if (room?.rankResult?.placementCompleted && room.rankResult.placement) {
        setPlacementNotice({
          category: room.rankResult.category,
          tier: room.rankResult.tier,
          lp: room.rankResult.lp,
          rank: room.rankResult.rank,
          placement: room.rankResult.placement,
        });
      } else if (room?.promotion) {
        setPromotionNotice(room.promotion);
      }
      setRoom(null);
      setQueueStatus("idle");
      setQueueCategory(null);
      setQueueMode(null);
      setQueueStartedAt(null);
    },
    dismissPromotionNotice: () => {
      setPromotionNotice(null);
    },
    dismissPlacementNotice: () => {
      setPlacementNotice(null);
    },
    sendGomokuMove: (row, col) => {
      sendJson({ type: "move", row, col });
    },
    sendBadukMove: (row, col) => {
      sendJson({ type: "move", row, col });
    },
    passBadukTurn: () => {
      sendJson({ type: "move", pass: true });
    },
    sendChessMove: (from, to, promotion) => {
      sendJson({ type: "move", from, to, promotion });
    },
    offerDraw: () => {
      sendJson({ type: "offerDraw" });
    },
    respondDrawOffer: (accept) => {
      sendJson({ type: "respondDraw", accept });
    },
    cancelDrawOffer: () => {
      sendJson({ type: "cancelDrawOffer" });
    },
    resign: () => {
      sendJson({ type: "resign" });
    },
  };
}

function getWebSocketUrl() {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const host = window.location.port && window.location.port !== "8787"
    ? `${window.location.hostname}:8787`
    : window.location.host;
  return `${protocol}//${host}/ws`;
}

function normalizeCasualRooms(value: unknown): CasualRooms {
  const source = value as Partial<Record<GameCategory, unknown>> | null;
  return {
    gomoku: normalizeCasualRoomList(source?.gomoku, "gomoku"),
    chess: normalizeCasualRoomList(source?.chess, "chess"),
    baduk: normalizeCasualRoomList(source?.baduk, "baduk"),
  };
}

function normalizeRankedActivity(value: unknown): RankedActivity {
  const source = value as Partial<Record<GameCategory, Partial<RankedActivitySummary>>> | null;
  return {
    gomoku: normalizeRankedActivitySummary(source?.gomoku),
    chess: normalizeRankedActivitySummary(source?.chess),
    baduk: normalizeRankedActivitySummary(source?.baduk),
  };
}

function normalizeRankedActivitySummary(value: Partial<RankedActivitySummary> | undefined): RankedActivitySummary {
  return {
    rooms: normalizeRoomCount(value?.rooms, 0, 0),
    players: normalizeRoomCount(value?.players, 0, 0),
    waiting: normalizeRoomCount(value?.waiting, 0, 0),
  };
}

function normalizeDrawOffer(value: unknown): DrawOffer | null {
  const offer = value as Partial<DrawOffer> | null;
  if (
    !offer ||
    (offer.fromColor !== "black" && offer.fromColor !== "white") ||
    typeof offer.fromUserId !== "string" ||
    typeof offer.fromName !== "string" ||
    typeof offer.createdAt !== "string"
  ) {
    return null;
  }
  return {
    fromColor: offer.fromColor,
    fromUserId: offer.fromUserId,
    fromName: offer.fromName,
    createdAt: offer.createdAt,
  };
}

function normalizeChatMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.flatMap((item) => {
    const message = normalizeChatMessage(item);
    return message ? [message] : [];
  });
}

function normalizeChatMessage(value: unknown): ChatMessage | null {
  const message = value as Partial<ChatMessage> | null;
  if (
    !message ||
    typeof message.id !== "string" ||
    typeof message.userId !== "string" ||
    typeof message.nickname !== "string" ||
    typeof message.body !== "string" ||
    typeof message.createdAt !== "string"
  ) {
    return null;
  }

  return {
    id: message.id,
    userId: message.userId,
    nickname: message.nickname,
    body: message.body,
    createdAt: message.createdAt,
  };
}

function appendUniqueChatMessage(current: ChatMessage[], message: ChatMessage) {
  if (current.some((item) => item.id === message.id)) {
    return current;
  }
  return [...current, message].slice(-80);
}

function normalizeDirectMessages(value: unknown): DirectMessage[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map(normalizeDirectMessage).filter((message): message is DirectMessage => Boolean(message));
}

function normalizeAuthProviders(value: unknown): AuthProvider[] {
  if (!Array.isArray(value)) {
    return DEFAULT_AUTH_PROVIDERS;
  }
  const providers = value
    .map((item) => {
      const provider = item as Partial<AuthProvider> | null;
      if (!provider || !isAuthProviderId(provider.id) || typeof provider.label !== "string") {
        return null;
      }
      return {
        id: provider.id,
        label: provider.label,
        configured: Boolean(provider.configured),
      };
    })
    .filter((provider): provider is AuthProvider => Boolean(provider));
  return providers.length ? providers : DEFAULT_AUTH_PROVIDERS;
}

function normalizeShopState(value: unknown): ShopState | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const shop = value as Partial<ShopState>;
  const inventorySource = shop.inventory && typeof shop.inventory === "object" ? shop.inventory : {};
  const inventory = Object.fromEntries(
    Object.entries(inventorySource).map(([itemId, quantity]) => [
      itemId,
      Math.max(0, Math.floor(Number(quantity) || 0)),
    ]),
  );
  return {
    items: Array.isArray(shop.items) ? shop.items.map(normalizeShopItem).filter((item): item is ShopItem => Boolean(item)) : [],
    wallet: {
      coins: Math.max(0, Math.floor(Number(shop.wallet?.coins) || 0)),
      credits: Math.max(0, Math.floor(Number(shop.wallet?.credits) || 0)),
    },
    inventory,
    equipped: normalizeEquippedCosmetics(shop.equipped),
    recordResetAt: typeof shop.recordResetAt === "string" ? shop.recordResetAt : null,
    emotes: Array.isArray(shop.emotes) ? shop.emotes.filter((item): item is string => typeof item === "string").slice(0, 6) : [],
  };
}

function normalizeShopItem(value: unknown): ShopItem | null {
  const item = value as Partial<ShopItem> | null;
  if (!item || typeof item.id !== "string" || typeof item.name !== "string" || typeof item.description !== "string") {
    return null;
  }
  if (item.type !== "cosmetic" && item.type !== "consumable") {
    return null;
  }
  return {
    id: item.id,
    type: item.type,
    slot: isCosmeticSlot(item.slot) ? item.slot : undefined,
    category: typeof item.category === "string" ? item.category : "misc",
    name: item.name,
    description: item.description,
    price: {
      coins: Math.max(0, Math.floor(Number(item.price?.coins) || 0)),
      credits: Math.max(0, Math.floor(Number(item.price?.credits) || 0)),
    },
    defaultOwned: Boolean(item.defaultOwned),
  };
}

function normalizeEquippedCosmetics(value: unknown): EquippedCosmetics {
  const equipped = value as Partial<EquippedCosmetics> | null;
  return {
    ...DEFAULT_EQUIPPED_COSMETICS,
    ...(equipped && typeof equipped === "object" ? equipped : {}),
  };
}

function isCosmeticSlot(value: unknown): value is CosmeticSlot {
  return value === "boardSkin" || value === "stoneSkin" || value === "pieceSkin" || value === "profileFrame" || value === "emotePack";
}

function normalizeAuthUser(value: unknown): AuthUser | null {
  const user = value as Partial<AuthUser> | null;
  if (!user || typeof user.id !== "string" || typeof user.nickname !== "string") {
    return null;
  }
  return {
    id: user.id,
    nickname: user.nickname,
    status: typeof user.status === "string" ? user.status : "active",
    nicknameChangedAt: typeof user.nicknameChangedAt === "string" ? user.nicknameChangedAt : null,
    nextNicknameChangeAt: typeof user.nextNicknameChangeAt === "string" ? user.nextNicknameChangeAt : null,
    canChangeNickname: user.canChangeNickname !== false,
    needsNicknameSetup: Boolean(user.needsNicknameSetup),
  };
}

function isAuthProviderId(value: unknown): value is AuthProviderId {
  return value === "kakao" || value === "discord" || value === "google";
}

function normalizePublicProfiles(value: unknown): PublicProfile[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map(normalizePublicProfile).filter((profile): profile is PublicProfile => Boolean(profile));
}

function normalizePublicProfile(value: unknown): PublicProfile | null {
  const profile = value as Partial<PublicProfile> | null;
  if (!profile || typeof profile.id !== "string" || typeof profile.nickname !== "string") {
    return null;
  }
  return {
    ...(profile as PublicProfile),
    cosmetics: normalizeEquippedCosmetics(profile.cosmetics),
    recordResetAt: typeof profile.recordResetAt === "string" ? profile.recordResetAt : null,
  };
}

function updateFriendRequestList(current: PublicProfile[], profile: PublicProfile) {
  if (profile.relationship?.friendship !== "received") {
    return current.filter((request) => request.id !== profile.id);
  }
  return [profile, ...current.filter((request) => request.id !== profile.id)].slice(0, 20);
}

function normalizeDirectMessage(value: unknown): DirectMessage | null {
  const message = value as Partial<DirectMessage> | null;
  if (
    !message ||
    typeof message.id !== "string" ||
    typeof message.senderUserId !== "string" ||
    typeof message.receiverUserId !== "string" ||
    typeof message.senderNickname !== "string" ||
    typeof message.receiverNickname !== "string" ||
    typeof message.body !== "string" ||
    typeof message.createdAt !== "string"
  ) {
    return null;
  }
  return {
    id: message.id,
    senderUserId: message.senderUserId,
    receiverUserId: message.receiverUserId,
    senderNickname: message.senderNickname,
    receiverNickname: message.receiverNickname,
    body: message.body,
    createdAt: message.createdAt,
  };
}

function appendUniqueDirectMessage(current: DirectMessage[], message: DirectMessage) {
  if (current.some((item) => item.id === message.id)) {
    return current;
  }
  return [...current, message].slice(-60);
}

function normalizeRankPromotionNotice(value: unknown): RankPromotionNotice | null {
  const notice = value as Partial<RankPromotionNotice> | null;
  if (
    !notice ||
    !isCategory(notice.category) ||
    !isTier(notice.fromTier) ||
    !isTier(notice.toTier) ||
    typeof notice.previousLp !== "number" ||
    typeof notice.lp !== "number" ||
    typeof notice.rank !== "number"
  ) {
    return null;
  }
  const direction = isRankTierDirection(notice.direction)
    ? notice.direction
    : getTierOrder(notice.toTier.name) < getTierOrder(notice.fromTier.name)
      ? "demotion"
      : "promotion";
  return {
    category: notice.category,
    fromTier: notice.fromTier,
    toTier: notice.toTier,
    direction,
    previousLp: notice.previousLp,
    lp: notice.lp,
    rank: notice.rank,
  };
}

function normalizeRankResultNotice(value: unknown): RankResultNotice | null {
  const notice = value as Partial<RankResultNotice> | null;
  if (
    !notice ||
    !isCategory(notice.category) ||
    !isRankOutcome(notice.outcome) ||
    !isTier(notice.tier) ||
    typeof notice.lpDelta !== "number" ||
    typeof notice.previousLp !== "number" ||
    typeof notice.lp !== "number" ||
    typeof notice.rank !== "number"
  ) {
    return null;
  }
  return {
    category: notice.category,
    outcome: notice.outcome,
    lpDelta: notice.lpDelta,
    previousLp: notice.previousLp,
    lp: notice.lp,
    rank: notice.rank,
    tier: notice.tier,
    placement: normalizePlacementSummary(notice.placement),
    placementCompleted: notice.placementCompleted === true,
  };
}

function normalizeMatchCoinReward(value: unknown): MatchCoinReward | null {
  const reward = value as Partial<MatchCoinReward> | null;
  if (!reward || !isRankOutcome(reward.outcome)) {
    return null;
  }
  const coins = Math.max(0, Math.floor(Number(reward.coins) || 0));
  const credits = Math.max(0, Math.floor(Number(reward.credits) || 0));
  if (coins <= 0 && credits <= 0) {
    return null;
  }
  return {
    coins,
    credits,
    outcome: reward.outcome,
  };
}

function normalizePlacementSummary(value: unknown): PlacementSummary | null {
  const placement = value as Partial<PlacementSummary> | null;
  if (
    !placement ||
    typeof placement.games !== "number" ||
    typeof placement.required !== "number" ||
    typeof placement.complete !== "boolean"
  ) {
    return null;
  }

  const required = Math.max(1, Math.floor(placement.required));
  const games = Math.min(required, Math.max(0, Math.floor(placement.games)));
  return {
    games,
    required,
    remaining: typeof placement.remaining === "number" ? Math.max(0, Math.floor(placement.remaining)) : Math.max(0, required - games),
    complete: placement.complete,
    wins: typeof placement.wins === "number" ? Math.max(0, Math.floor(placement.wins)) : 0,
    draws: typeof placement.draws === "number" ? Math.max(0, Math.floor(placement.draws)) : 0,
    losses: typeof placement.losses === "number" ? Math.max(0, Math.floor(placement.losses)) : 0,
    moveScore: typeof placement.moveScore === "number" ? Math.floor(placement.moveScore) : 0,
    opponentScore: typeof placement.opponentScore === "number" ? Math.max(0, Math.floor(placement.opponentScore)) : 0,
    totalMoves: typeof placement.totalMoves === "number" ? Math.max(0, Math.floor(placement.totalMoves)) : 0,
    baseLp: typeof placement.baseLp === "number" ? Math.max(0, Math.floor(placement.baseLp)) : 0,
    previousLp: typeof placement.previousLp === "number" ? Math.max(0, Math.floor(placement.previousLp)) : 0,
    maxLp: typeof placement.maxLp === "number" ? Math.max(0, Math.floor(placement.maxLp)) : 499,
  };
}

function isRankOutcome(value: unknown): value is RankResultNotice["outcome"] {
  return value === "win" || value === "loss" || value === "draw";
}

function isRankTierDirection(value: unknown): value is RankPromotionNotice["direction"] {
  return value === "promotion" || value === "demotion";
}

function isTier(value: unknown): value is Tier {
  const tier = value as Partial<Tier> | null;
  return Boolean(
    tier &&
      typeof tier.name === "string" &&
      typeof tier.min === "number" &&
      typeof tier.accent === "string",
  );
}

function isCategory(value: unknown): value is GameCategory {
  return value === "gomoku" || value === "chess" || value === "baduk";
}

function getTierOrder(name: string) {
  return Math.max(0, RANK_SYSTEM_TIERS.findIndex((tier) => tier.name === name));
}

let siteAudioContext: AudioContext | null = null;
let pendingSiteAudioPlays: Array<(context: AudioContext) => void> = [];
let siteAudioResumePromise: Promise<void> | null = null;

function useSiteAudioUnlock() {
  useEffect(() => {
    const unlock = () => {
      const context = getSiteAudioContext();
      if (!context) {
        return;
      }
      resumeSiteAudioContext(context);
    };
    const options: AddEventListenerOptions = { passive: true };

    window.addEventListener("pointerdown", unlock, options);
    window.addEventListener("touchstart", unlock, options);
    window.addEventListener("keydown", unlock);
    window.addEventListener("focus", unlock);
    document.addEventListener("visibilitychange", unlock);

    return () => {
      window.removeEventListener("pointerdown", unlock, options);
      window.removeEventListener("touchstart", unlock, options);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("focus", unlock);
      document.removeEventListener("visibilitychange", unlock);
    };
  }, []);
}

function getSiteAudioContext() {
  const AudioContextClass =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) {
    return null;
  }

  try {
    if (!siteAudioContext || siteAudioContext.state === "closed") {
      siteAudioContext = new AudioContextClass();
    }
    return siteAudioContext;
  } catch {
    return null;
  }
}

function playWithSiteAudioContext(context: AudioContext, play: (context: AudioContext) => void) {
  if (context.state !== "running") {
    queuePendingSiteAudioPlay(play);
    resumeSiteAudioContext(context);
    return;
  }

  try {
    play(context);
  } catch {
    queuePendingSiteAudioPlay(play);
    resumeSiteAudioContext(context);
  }
}

function queuePendingSiteAudioPlay(play: (context: AudioContext) => void) {
  pendingSiteAudioPlays = [...pendingSiteAudioPlays, play].slice(-MAX_PENDING_AUDIO_PLAYS);
}

function flushPendingSiteAudioPlays() {
  const context = siteAudioContext;
  if (!context || context.state !== "running" || pendingSiteAudioPlays.length === 0) {
    return;
  }

  const plays = pendingSiteAudioPlays;
  pendingSiteAudioPlays = [];
  plays.forEach((play) => playWithSiteAudioContext(context, play));
}

function resumeSiteAudioContext(context: AudioContext) {
  if (context.state === "running") {
    flushPendingSiteAudioPlays();
    return;
  }
  if (context.state !== "suspended") {
    return;
  }
  siteAudioResumePromise ??= context
    .resume()
    .then(() => {
      siteAudioResumePromise = null;
      flushPendingSiteAudioPlays();
    })
    .catch(() => {
      siteAudioResumePromise = null;
    });
}

function runWithSiteAudioContext(play: (context: AudioContext) => void) {
  const context = getSiteAudioContext();
  if (!context) {
    return;
  }

  if (context.state === "running") {
    flushPendingSiteAudioPlays();
    playWithSiteAudioContext(context, play);
    return;
  }

  queuePendingSiteAudioPlay(play);
  resumeSiteAudioContext(context);
}

function useMatchEndSound(result: MatchResult | null, playerSide: PlayerColor, scope: string) {
  const playedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!result) {
      playedKeyRef.current = null;
      return;
    }

    const key = `${scope}:${result.winner}:${result.title}:${result.detail}`;
    if (playedKeyRef.current === key) {
      return;
    }

    playedKeyRef.current = key;
    playMatchEndSound(getPlayerOutcome(result, playerSide));
  }, [playerSide, result, scope]);
}

function useTurnTimer(expiresAt?: string | null) {
  const [seconds, setSeconds] = useState<number | null>(() => getRemainingSeconds(expiresAt));

  useEffect(() => {
    setSeconds(getRemainingSeconds(expiresAt));
    if (!expiresAt) {
      return;
    }

    const interval = window.setInterval(() => {
      setSeconds(getRemainingSeconds(expiresAt));
    }, 250);

    return () => window.clearInterval(interval);
  }, [expiresAt]);

  return seconds;
}

function useElapsedMatchSeconds(startedAt?: string | null) {
  const [seconds, setSeconds] = useState<number | null>(() => getElapsedSeconds(startedAt));

  useEffect(() => {
    setSeconds(getElapsedSeconds(startedAt));
    if (!startedAt) {
      return;
    }

    const interval = window.setInterval(() => {
      setSeconds(getElapsedSeconds(startedAt));
    }, 1000);

    return () => window.clearInterval(interval);
  }, [startedAt]);

  return seconds;
}

function getElapsedSeconds(startedAt?: string | null) {
  if (!startedAt) {
    return null;
  }
  const startedTime = new Date(startedAt).getTime();
  if (Number.isNaN(startedTime)) {
    return null;
  }
  return Math.max(0, Math.floor((Date.now() - startedTime) / 1000));
}

function getRemainingSeconds(expiresAt?: string | null) {
  if (!expiresAt) {
    return null;
  }
  const deadline = new Date(expiresAt).getTime();
  if (Number.isNaN(deadline)) {
    return null;
  }
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}

function formatTurnSeconds(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

function playTableMoveSound() {
  runWithSiteAudioContext((context) => {
    const now = context.currentTime + 0.006;
    const oscillator = context.createOscillator();
    const tapOscillator = context.createOscillator();
    const gain = context.createGain();
    const tapGain = context.createGain();
    const filter = context.createBiquadFilter();
    const tapFilter = context.createBiquadFilter();

    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(170, now);
    oscillator.frequency.exponentialRampToValueAtTime(72, now + 0.055);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(900, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(SITE_EFFECT_VOLUME, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);

    tapOscillator.type = "square";
    tapOscillator.frequency.setValueAtTime(620, now);
    tapOscillator.frequency.exponentialRampToValueAtTime(420, now + 0.035);
    tapFilter.type = "bandpass";
    tapFilter.frequency.setValueAtTime(760, now);
    tapFilter.Q.setValueAtTime(1.4, now);
    tapGain.gain.setValueAtTime(0.0001, now);
    tapGain.gain.exponentialRampToValueAtTime(SITE_EFFECT_VOLUME * 0.18, now + 0.004);
    tapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);

    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    tapOscillator.connect(tapFilter);
    tapFilter.connect(tapGain);
    tapGain.connect(context.destination);
    oscillator.start(now);
    tapOscillator.start(now);
    oscillator.stop(now + 0.095);
    tapOscillator.stop(now + 0.05);
  });
}

function playMatchEndSound(outcome: RankResultNotice["outcome"]) {
  runWithSiteAudioContext((context) => {
    const now = context.currentTime + 0.01;
    const master = context.createGain();
    const filter = context.createBiquadFilter();
    const compressor = context.createDynamicsCompressor();
    const frequencies =
      outcome === "win"
        ? [146.83, 196, 246.94, 392]
        : outcome === "loss"
          ? [174.61, 146.83, 110]
          : [146.83, 196, 293.66];

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1200, now);
    filter.frequency.exponentialRampToValueAtTime(620, now + 0.72);
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(MATCH_END_EFFECT_VOLUME, now + 0.05);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.86);

    frequencies.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const voiceGain = context.createGain();
      oscillator.type = index === 0 ? "sawtooth" : "triangle";
      oscillator.frequency.setValueAtTime(frequency, now + index * 0.035);
      oscillator.frequency.exponentialRampToValueAtTime(frequency * (outcome === "loss" ? 0.92 : 1.08), now + 0.48);
      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.exponentialRampToValueAtTime(MATCH_END_VOICE_VOLUME / frequencies.length, now + 0.06 + index * 0.035);
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.84);
      oscillator.connect(voiceGain);
      voiceGain.connect(filter);
      oscillator.start(now + index * 0.035);
      oscillator.stop(now + 0.9);
    });

    filter.connect(master);
    master.connect(compressor);
    compressor.connect(context.destination);
  });
}

function playChatNotificationSound() {
  runWithSiteAudioContext((context) => {
    const now = context.currentTime + 0.01;
    const master = context.createGain();
    const filter = context.createBiquadFilter();
    const frequencies = [659.25, 880];

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1800, now);
    filter.frequency.exponentialRampToValueAtTime(980, now + 0.28);
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(CHAT_NOTIFICATION_VOLUME, now + 0.018);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    frequencies.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(frequency, now + index * 0.055);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(CHAT_NOTIFICATION_VOLUME / frequencies.length, now + 0.025 + index * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22 + index * 0.05);
      oscillator.connect(gain);
      gain.connect(filter);
      oscillator.start(now + index * 0.055);
      oscillator.stop(now + 0.32 + index * 0.05);
    });

    filter.connect(master);
    master.connect(context.destination);
  });
}

function playPlacementCompleteSound() {
  runWithSiteAudioContext((context) => {
    const now = context.currentTime + 0.01;
    const master = context.createGain();
    const filter = context.createBiquadFilter();
    const compressor = context.createDynamicsCompressor();
    const frequencies = [196, 246.94, 329.63, 392, 523.25];

    filter.type = "lowpass";
    filter.frequency.setValueAtTime(1480, now);
    filter.frequency.exponentialRampToValueAtTime(760, now + 0.95);
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(SITE_EFFECT_VOLUME, now + 0.045);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);

    frequencies.forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const voiceGain = context.createGain();
      oscillator.type = index % 2 === 0 ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(frequency, now + index * 0.055);
      oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.045, now + 0.72);
      voiceGain.gain.setValueAtTime(0.0001, now);
      voiceGain.gain.exponentialRampToValueAtTime(SITE_EFFECT_VOICE_VOLUME / frequencies.length, now + 0.06 + index * 0.045);
      voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
      oscillator.connect(voiceGain);
      voiceGain.connect(filter);
      oscillator.start(now + index * 0.055);
      oscillator.stop(now + 1.08);
    });

    filter.connect(master);
    master.connect(compressor);
    compressor.connect(context.destination);
  });
}

function normalizeCasualRoomList(value: unknown, category: GameCategory): CasualRoomSummary[] {
  if (!Array.isArray(value)) {
    return [];
  }

  const snapshotAt = Date.now();
  return value.flatMap((item) => {
    const room = item as {
      id?: unknown;
      status?: unknown;
      hostId?: unknown;
      hostName?: unknown;
      ageSeconds?: unknown;
      playerCount?: unknown;
      capacity?: unknown;
      participants?: unknown;
      spectatorCount?: unknown;
      spectators?: unknown;
    };
    if (
      typeof room.id !== "string" ||
      typeof room.hostId !== "string" ||
      typeof room.hostName !== "string"
    ) {
      return [];
    }

    const status: CasualRoomStatus = room.status === "playing" ? "playing" : "waiting";
    const capacity = normalizeRoomCount(room.capacity, 2, 1);
    const participants = normalizeCasualRoomParticipants(room.participants);
    const spectators = normalizeCasualRoomParticipants(room.spectators);
    const normalizedParticipants = participants.length > 0
      ? participants
      : [
          {
            id: room.hostId,
            name: room.hostName,
            tier: "Unranked",
            rank: 0,
            lp: 0,
          },
        ];
    const fallbackPlayerCount = status === "waiting" ? 1 : normalizedParticipants.length;
    const playerCount = Math.min(capacity, normalizeRoomCount(room.playerCount, fallbackPlayerCount, 0));
    const spectatorCount = normalizeRoomCount(room.spectatorCount, spectators.length, 0);

    return [
      {
        id: room.id,
        category,
        status,
        hostId: room.hostId,
        hostName: room.hostName,
        ageSeconds: typeof room.ageSeconds === "number" ? Math.max(0, room.ageSeconds) : 0,
        snapshotAt,
        playerCount,
        capacity,
        participants: normalizedParticipants,
        spectatorCount,
        spectators,
      },
    ];
  });
}

function normalizeCasualRoomParticipants(value: unknown): CasualRoomParticipant[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => {
    const participant = item as {
      id?: unknown;
      name?: unknown;
      tier?: unknown;
      rank?: unknown;
      lp?: unknown;
    };
    if (typeof participant.id !== "string" || typeof participant.name !== "string") {
      return [];
    }
    return [
      {
        id: participant.id,
        name: participant.name,
        tier: typeof participant.tier === "string" && participant.tier.trim() ? participant.tier : "Unranked",
        rank: normalizeRoomCount(participant.rank, 0, 0),
        lp: normalizeRoomCount(participant.lp, 0, 0),
      },
    ];
  });
}

function normalizeRoomCount(value: unknown, fallback: number, min: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.floor(value));
}

function toLeaderboardEntry(entry: ServerLeaderboardEntry, isCurrent = false): LeaderboardEntry {
  return {
    id: entry.id,
    name: entry.name,
    rp: entry.lp,
    wins: entry.wins,
    draws: entry.draws,
    losses: entry.losses,
    winStreak: entry.winStreak ?? 0,
    online: entry.online === true,
    rank: entry.rank,
    tier: entry.tier,
    isCurrent,
    placement: normalizePlacementSummary(entry.placement) ?? undefined,
  };
}

function makeGuestEntry(name: string): LeaderboardEntry {
  return {
    id: "guest",
    name: name || "Guest",
    rp: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    winStreak: 0,
    online: false,
    rank: 0,
    tier: UNRANKED_TIER,
    isCurrent: true,
  };
}

function getDefaultCutlines(): Cutline[] {
  return TIERS.map((tier) => ({
    name: tier.name,
    lp: tier.min,
    accent: tier.accent,
  }));
}

function getEmptyDistribution(): DistributionRow[] {
  return RANK_SYSTEM_TIERS.map((tier) => ({
    name: tier.name,
    count: 0,
    accent: tier.accent,
  }));
}

function getTier(rp: number, rank = Number.POSITIVE_INFINITY) {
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

function getTierByName(name: string) {
  return RANK_SYSTEM_TIERS.find((tier) => tier.name === name) ?? TIERS[0];
}

function getRankTarget(entry: LeaderboardEntry) {
  if (entry.placement && !entry.placement.complete) {
    return `배치 ${entry.placement.games}/${entry.placement.required}`;
  }

  if (entry.tier.name === "Pro") {
    return `Top ${PRO_LIMIT} 유지 중`;
  }

  if (entry.tier.name === "Challenger") {
    if (entry.rp < 900) {
      return `Pro까지 ${900 - entry.rp} ${POINT_LABEL} + Top ${PRO_LIMIT}`;
    }
    if (entry.rank > PRO_LIMIT) {
      return `Pro까지 ${entry.rank - PRO_LIMIT}위 상승 필요`;
    }
    return `Top ${CHALLENGER_LIMIT} 유지 중`;
  }

  if (entry.rp < 600) {
    const next = TIERS.find((tier) => tier.min > entry.rp);
    return next ? `${next.name}까지 ${next.min - entry.rp} ${POINT_LABEL}` : "Master 상대평가 대기";
  }

  if (entry.rp < 700) {
    return `Grandmaster까지 ${700 - entry.rp} ${POINT_LABEL} + Top ${GRANDMASTER_LIMIT}`;
  }

  if (entry.rank > GRANDMASTER_LIMIT) {
    return `Grandmaster까지 ${entry.rank - GRANDMASTER_LIMIT}위 상승 필요`;
  }

  if (entry.rp < 800) {
    return `Challenger까지 ${800 - entry.rp} ${POINT_LABEL} + Top ${CHALLENGER_LIMIT}`;
  }

  if (entry.rank > CHALLENGER_LIMIT) {
    return `Challenger까지 ${entry.rank - CHALLENGER_LIMIT}위 상승 필요`;
  }

  return "최상위권 유지 중";
}

function formatPlacementRecord(placement: PlacementSummary) {
  return `${placement.wins}승 ${placement.draws}무 ${placement.losses}패`;
}

function getPlacementWinRate(placement: PlacementSummary) {
  const played = placement.wins + placement.draws + placement.losses;
  if (!played) {
    return 0;
  }
  return Math.round((placement.wins / played) * 100);
}

function getPlacementProjectedTier(placement: PlacementSummary) {
  return getTier(getPlacementProjectedLp(placement));
}

function getPlacementProjectedLp(placement: PlacementSummary) {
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

function getPlacementWinRateBonus(winRate: number) {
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

function formatChatTime(value: string, options: { includeDate?: boolean } = {}) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const time = date.toLocaleTimeString("ko-KR", {
    timeZone: "Asia/Seoul",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  if (!options.includeDate) {
    return time;
  }
  const day = date.toLocaleDateString("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return `${day} ${time}`;
}

function getTierProgress(entry: LeaderboardEntry) {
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

function createEmptyGomokuBoard(): Stone[][] {
  return Array.from({ length: BOARD_SIZE }, () => Array<Stone>(BOARD_SIZE).fill(null));
}

function createEmptyBadukBoard(): Stone[][] {
  return Array.from({ length: BADUK_BOARD_SIZE }, () => Array<Stone>(BADUK_BOARD_SIZE).fill(null));
}

function cloneGomokuBoard(board: Stone[][]): Stone[][] {
  return board.map((row) => [...row]);
}

function isInside(row: number, col: number) {
  return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
}

function isStarPoint(row: number, col: number) {
  const points = [3, 7, 11];
  return points.includes(row) && points.includes(col);
}

function isBadukStarPoint(row: number, col: number) {
  const points = [2, 4, 6];
  return points.includes(row) && points.includes(col);
}

function formatBoardMovePoint(move: GomokuMove) {
  if (move.pass || move.row == null || move.col == null) {
    return "패스";
  }
  return `${String.fromCharCode(65 + move.col)}${move.row + 1}`;
}

function countDirection(
  board: Stone[][],
  row: number,
  col: number,
  dr: number,
  dc: number,
  color: PlayerColor,
) {
  let count = 0;
  let nextRow = row + dr;
  let nextCol = col + dc;
  while (isInside(nextRow, nextCol) && board[nextRow][nextCol] === color) {
    count += 1;
    nextRow += dr;
    nextCol += dc;
  }
  return count;
}

function lineLength(
  board: Stone[][],
  row: number,
  col: number,
  dr: number,
  dc: number,
  color: PlayerColor,
) {
  return (
    1 +
    countDirection(board, row, col, dr, dc, color) +
    countDirection(board, row, col, -dr, -dc, color)
  );
}

function hasExactFive(board: Stone[][], row: number, col: number, color: PlayerColor) {
  return DIRECTIONS.some(([dr, dc]) => lineLength(board, row, col, dr, dc, color) === 5);
}

function hasOverline(board: Stone[][], row: number, col: number, color: PlayerColor) {
  return DIRECTIONS.some(([dr, dc]) => lineLength(board, row, col, dr, dc, color) > 5);
}

function evaluateGomokuResult(
  board: Stone[][],
  row: number,
  col: number,
  color: PlayerColor,
): MatchResult | null {
  const won = color === "black" ? hasExactFive(board, row, col, color) : hasFiveOrMore(board, row, col, color);

  if (won) {
    return {
      winner: color,
      title: `${formatPlayer(color)} 승리`,
      detail: color === "black" ? "정확한 5목을 완성했습니다." : "5목 이상을 완성했습니다.",
    };
  }

  if (board.every((boardRow) => boardRow.every(Boolean))) {
    return {
      winner: "draw",
      title: "무승부",
      detail: "보드가 모두 채워졌습니다.",
    };
  }

  return null;
}

function hasFiveOrMore(board: Stone[][], row: number, col: number, color: PlayerColor) {
  return DIRECTIONS.some(([dr, dc]) => lineLength(board, row, col, dr, dc, color) >= 5);
}

function getForbiddenReason(board: Stone[][], row: number, col: number) {
  if (board[row][col]) {
    return null;
  }

  const nextBoard = cloneGomokuBoard(board);
  nextBoard[row][col] = "black";

  if (hasExactFive(nextBoard, row, col, "black")) {
    return null;
  }

  if (hasOverline(nextBoard, row, col, "black")) {
    return "흑 장목 금수: 6목 이상은 둘 수 없습니다.";
  }

  if (countFourThreats(nextBoard, row, col) >= 2) {
    return "흑 4-4 금수: 두 개 이상의 4를 동시에 만들 수 없습니다.";
  }

  if (countOpenThrees(nextBoard, row, col) >= 2) {
    return "흑 3-3 금수: 두 개 이상의 열린 3을 동시에 만들 수 없습니다.";
  }

  return null;
}

function countFourThreats(board: Stone[][], row: number, col: number) {
  return DIRECTIONS.filter(([dr, dc]) => hasFourThreatInDirection(board, row, col, dr, dc)).length;
}

function hasFourThreatInDirection(
  board: Stone[][],
  row: number,
  col: number,
  dr: number,
  dc: number,
) {
  for (let offset = -4; offset <= 4; offset += 1) {
    const testRow = row + dr * offset;
    const testCol = col + dc * offset;
    if (!isInside(testRow, testCol) || board[testRow][testCol]) {
      continue;
    }

    const testBoard = cloneGomokuBoard(board);
    testBoard[testRow][testCol] = "black";
    if (
      lineLength(testBoard, testRow, testCol, dr, dc, "black") === 5 &&
      isInSameRun(testBoard, row, col, testRow, testCol, dr, dc)
    ) {
      return true;
    }
  }
  return false;
}

function countOpenThrees(board: Stone[][], row: number, col: number) {
  return DIRECTIONS.filter(([dr, dc]) => hasOpenThreeInDirection(board, row, col, dr, dc)).length;
}

function hasOpenThreeInDirection(
  board: Stone[][],
  row: number,
  col: number,
  dr: number,
  dc: number,
) {
  for (let offset = -4; offset <= 4; offset += 1) {
    const testRow = row + dr * offset;
    const testCol = col + dc * offset;
    if (!isInside(testRow, testCol) || board[testRow][testCol]) {
      continue;
    }

    const testBoard = cloneGomokuBoard(board);
    testBoard[testRow][testCol] = "black";
    if (createsStraightOpenFour(testBoard, row, col, testRow, testCol, dr, dc)) {
      return true;
    }
  }
  return false;
}

function createsStraightOpenFour(
  board: Stone[][],
  originRow: number,
  originCol: number,
  testRow: number,
  testCol: number,
  dr: number,
  dc: number,
) {
  const startBack = countDirection(board, testRow, testCol, -dr, -dc, "black");
  const runStartRow = testRow - dr * startBack;
  const runStartCol = testCol - dc * startBack;
  const runLength = lineLength(board, testRow, testCol, dr, dc, "black");

  if (runLength !== 4) {
    return false;
  }

  const runEndRow = runStartRow + dr * (runLength - 1);
  const runEndCol = runStartCol + dc * (runLength - 1);
  const beforeRow = runStartRow - dr;
  const beforeCol = runStartCol - dc;
  const afterRow = runEndRow + dr;
  const afterCol = runEndCol + dc;

  const beforeOpen = isInside(beforeRow, beforeCol) && board[beforeRow][beforeCol] === null;
  const afterOpen = isInside(afterRow, afterCol) && board[afterRow][afterCol] === null;

  return (
    beforeOpen &&
    afterOpen &&
    isPointOnSegment(originRow, originCol, runStartRow, runStartCol, runEndRow, runEndCol, dr, dc)
  );
}

function isInSameRun(
  board: Stone[][],
  originRow: number,
  originCol: number,
  testRow: number,
  testCol: number,
  dr: number,
  dc: number,
) {
  const back = countDirection(board, testRow, testCol, -dr, -dc, "black");
  const startRow = testRow - dr * back;
  const startCol = testCol - dc * back;
  const length = lineLength(board, testRow, testCol, dr, dc, "black");
  const endRow = startRow + dr * (length - 1);
  const endCol = startCol + dc * (length - 1);
  return isPointOnSegment(originRow, originCol, startRow, startCol, endRow, endCol, dr, dc);
}

function isPointOnSegment(
  row: number,
  col: number,
  startRow: number,
  startCol: number,
  endRow: number,
  endCol: number,
  dr: number,
  dc: number,
) {
  for (let cursorRow = startRow, cursorCol = startCol; ; cursorRow += dr, cursorCol += dc) {
    if (cursorRow === row && cursorCol === col) {
      return true;
    }
    if (cursorRow === endRow && cursorCol === endCol) {
      return false;
    }
  }
}

function getAiDifficultyLabel(difficulty: AiDifficultyId) {
  if (difficulty === "beginner") {
    return "입문 난이도";
  }
  if (difficulty === "hard") {
    return "어려움 난이도";
  }
  return "보통 난이도";
}

function getAiMoveDelay(difficulty: AiDifficultyId) {
  if (difficulty === "beginner") {
    return 420;
  }
  if (difficulty === "hard") {
    return 820;
  }
  return 620;
}

function getOppositeColor(color: PlayerColor): PlayerColor {
  return color === "black" ? "white" : "black";
}

function chooseGomokuAiMove(board: Stone[][], color: PlayerColor, difficulty: AiDifficultyId): BoardPoint | null {
  const candidates = getGomokuCandidateMoves(board, color, difficulty);
  if (!candidates.length) {
    return null;
  }
  const opponent = getOppositeColor(color);
  const forcedMove = chooseGomokuForcedMove(board, candidates, color, opponent, difficulty);
  if (forcedMove) {
    return forcedMove;
  }
  const scored = candidates.map((point) => ({
    ...point,
    score: scoreGomokuMove(board, point.row, point.col, color, opponent, difficulty) + Math.random() * 0.25,
  }));
  return pickScoredPoint(scored, difficulty);
}

function getGomokuCandidateMoves(board: Stone[][], color: PlayerColor, difficulty: AiDifficultyId) {
  const occupied: BoardPoint[] = [];
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      if (board[row][col]) {
        occupied.push({ row, col });
      }
    }
  }

  if (!occupied.length) {
    return [{ row: Math.floor(BOARD_SIZE / 2), col: Math.floor(BOARD_SIZE / 2) }];
  }

  const radius = difficulty === "hard" ? 3 : 2;
  const seen = new Set<string>();
  const candidates: BoardPoint[] = [];
  for (const stone of occupied) {
    for (let row = stone.row - radius; row <= stone.row + radius; row += 1) {
      for (let col = stone.col - radius; col <= stone.col + radius; col += 1) {
        const key = `${row}:${col}`;
        if (seen.has(key) || !isInside(row, col) || !isLegalGomokuMove(board, row, col, color)) {
          continue;
        }
        seen.add(key);
        candidates.push({ row, col });
      }
    }
  }
  return candidates;
}

function isLegalGomokuMove(board: Stone[][], row: number, col: number, color: PlayerColor) {
  if (!isInside(row, col) || board[row][col]) {
    return false;
  }
  return color !== "black" || !getForbiddenReason(board, row, col);
}

function scoreGomokuMove(
  board: Stone[][],
  row: number,
  col: number,
  color: PlayerColor,
  opponent: PlayerColor,
  difficulty: AiDifficultyId = "normal",
) {
  const ownBoard = cloneGomokuBoard(board);
  ownBoard[row][col] = color;
  const ownResult = evaluateGomokuResult(ownBoard, row, col, color);
  if (ownResult?.winner === color) {
    return 1_000_000;
  }

  const ownThreat = getGomokuThreatSummary(ownBoard, row, col, color);
  let score =
    getGomokuPotentialScore(ownBoard, row, col, color) * 1.2 +
    scoreGomokuThreatSummary(ownThreat, "attack", difficulty);
  if (isLegalGomokuMove(board, row, col, opponent)) {
    const opponentBoard = cloneGomokuBoard(board);
    opponentBoard[row][col] = opponent;
    const opponentResult = evaluateGomokuResult(opponentBoard, row, col, opponent);
    if (opponentResult?.winner === opponent) {
      score += 920_000;
    }
    const opponentThreat = getGomokuThreatSummary(opponentBoard, row, col, opponent);
    score +=
      getGomokuPotentialScore(opponentBoard, row, col, opponent) * 1.05 +
      scoreGomokuThreatSummary(opponentThreat, "defense", difficulty);
  }

  const center = (BOARD_SIZE - 1) / 2;
  const distanceFromCenter = Math.abs(row - center) + Math.abs(col - center);
  score += Math.max(0, 30 - distanceFromCenter * 2);
  return score;
}

function chooseGomokuForcedMove(
  board: Stone[][],
  candidates: BoardPoint[],
  color: PlayerColor,
  opponent: PlayerColor,
  difficulty: AiDifficultyId,
) {
  const tactical = candidates
    .map((point) => ({
      ...point,
      attack: evaluateGomokuTacticalMove(board, point.row, point.col, color),
      defense: isLegalGomokuMove(board, point.row, point.col, opponent)
        ? evaluateGomokuTacticalMove(board, point.row, point.col, opponent)
        : 0,
    }))
    .sort((a, b) => Math.max(b.attack, b.defense) - Math.max(a.attack, a.defense));

  const winningMove = tactical.find((point) => point.attack >= 1_000_000);
  if (winningMove) {
    return winningMove;
  }

  const blockLoss = tactical.find((point) => point.defense >= 1_000_000);
  if (blockLoss) {
    return blockLoss;
  }

  const ownOpenFour = tactical.find((point) => point.attack >= 620_000);
  if (ownOpenFour) {
    return ownOpenFour;
  }

  const blockOpenFour = tactical.find((point) => point.defense >= 600_000);
  if (blockOpenFour) {
    return blockOpenFour;
  }

  if (difficulty !== "beginner") {
    const strongAttack = tactical.find((point) => point.attack >= 145_000);
    const strongDefense = tactical.find((point) => point.defense >= 135_000);
    return strongAttack ?? strongDefense ?? null;
  }

  return null;
}

function evaluateGomokuTacticalMove(board: Stone[][], row: number, col: number, color: PlayerColor) {
  if (!isLegalGomokuMove(board, row, col, color)) {
    return Number.NEGATIVE_INFINITY;
  }
  const nextBoard = cloneGomokuBoard(board);
  nextBoard[row][col] = color;
  const result = evaluateGomokuResult(nextBoard, row, col, color);
  if (result?.winner === color) {
    return 1_000_000;
  }
  const threat = getGomokuThreatSummary(nextBoard, row, col, color);
  if (threat.openFour > 0) {
    return 640_000;
  }
  if (threat.four > 0) {
    return 320_000;
  }
  if (threat.openThree >= 2) {
    return 180_000;
  }
  if (threat.openThree > 0) {
    return 120_000;
  }
  if (threat.three >= 2) {
    return 70_000;
  }
  return 0;
}

function getGomokuThreatSummary(board: Stone[][], row: number, col: number, color: PlayerColor): GomokuThreatSummary {
  return DIRECTIONS.reduce<GomokuThreatSummary>(
    (summary, [dr, dc]) => {
      const forward = countDirection(board, row, col, dr, dc, color);
      const backward = countDirection(board, row, col, -dr, -dc, color);
      const length = 1 + forward + backward;
      const forwardRow = row + dr * forward + dr;
      const forwardCol = col + dc * forward + dc;
      const backwardRow = row - dr * backward - dr;
      const backwardCol = col - dc * backward - dc;
      const openEnds =
        Number(isInside(forwardRow, forwardCol) && board[forwardRow][forwardCol] === null) +
        Number(isInside(backwardRow, backwardCol) && board[backwardRow][backwardCol] === null);

      summary.maxLength = Math.max(summary.maxLength, length);
      if (length >= 4 && openEnds === 2) {
        summary.openFour += 1;
      }
      if (length >= 4 && openEnds >= 1) {
        summary.four += 1;
      }
      if (length === 3 && openEnds === 2) {
        summary.openThree += 1;
      }
      if (length === 3 && openEnds >= 1) {
        summary.three += 1;
      }
      return summary;
    },
    { maxLength: 0, openFour: 0, four: 0, openThree: 0, three: 0 },
  );
}

function scoreGomokuThreatSummary(
  threat: GomokuThreatSummary,
  intent: "attack" | "defense",
  difficulty: AiDifficultyId,
) {
  const defenseMultiplier = intent === "defense" ? 1.08 : 1;
  const difficultyMultiplier = difficulty === "hard" ? 1.22 : difficulty === "normal" ? 1.12 : 0.96;
  return (
    threat.openFour * 610_000 +
    threat.four * 255_000 +
    threat.openThree * 88_000 +
    threat.three * 24_000 +
    threat.maxLength ** 3 * 18
  ) * defenseMultiplier * difficultyMultiplier;
}

function getGomokuPotentialScore(board: Stone[][], row: number, col: number, color: PlayerColor) {
  return DIRECTIONS.reduce((score, [dr, dc]) => {
    const length = lineLength(board, row, col, dr, dc, color);
    const forwardRow = row + dr * countDirection(board, row, col, dr, dc, color) + dr;
    const forwardCol = col + dc * countDirection(board, row, col, dr, dc, color) + dc;
    const backwardRow = row - dr * countDirection(board, row, col, -dr, -dc, color) - dr;
    const backwardCol = col - dc * countDirection(board, row, col, -dr, -dc, color) - dc;
    const openEnds =
      Number(isInside(forwardRow, forwardCol) && board[forwardRow][forwardCol] === null) +
      Number(isInside(backwardRow, backwardCol) && board[backwardRow][backwardCol] === null);
    return score + length ** 4 * (openEnds + 1) * 7;
  }, 0);
}

function pickScoredPoint(points: ScoredPoint[], difficulty: AiDifficultyId): BoardPoint {
  const sorted = [...points].sort((a, b) => b.score - a.score);
  const windowSize =
    difficulty === "hard"
      ? Math.min(2, sorted.length)
      : difficulty === "normal"
        ? Math.min(3, sorted.length)
        : Math.min(Math.max(4, Math.ceil(sorted.length * 0.18)), sorted.length);
  const pool = sorted.slice(0, Math.max(1, windowSize));
  return pool[Math.floor(Math.random() * pool.length)];
}

function chooseChessAiMove(game: Chess, aiColor: Color, difficulty: AiDifficultyId): ScoredChessMove | null {
  const legalMoves = game.moves({ verbose: true }) as Move[];
  if (!legalMoves.length) {
    return null;
  }

  const scored = legalMoves.flatMap((move) => {
    const nextGame = cloneChessGame(game);
    const promotion = move.isPromotion() ? "q" : move.promotion;
    try {
      const appliedMove = nextGame.move({ from: move.from, to: move.to, promotion });
      if (!appliedMove) {
        return [];
      }
      return [
        {
          from: move.from,
          to: move.to,
          promotion,
          score: scoreChessMove(nextGame, appliedMove, aiColor) + Math.random() * 0.5,
        },
      ];
    } catch {
      return [];
    }
  });

  if (!scored.length) {
    return null;
  }

  const sorted = scored.sort((a, b) => b.score - a.score);
  const windowSize =
    difficulty === "hard"
      ? Math.min(2, sorted.length)
      : difficulty === "normal"
        ? Math.min(4, sorted.length)
        : Math.min(Math.max(6, Math.ceil(sorted.length * 0.25)), sorted.length);
  return sorted[Math.floor(Math.random() * Math.max(1, windowSize))];
}

function scoreChessMove(gameAfterMove: Chess, move: Move, aiColor: Color) {
  if (gameAfterMove.isCheckmate()) {
    return 1_000_000;
  }

  let score = evaluateChessMaterial(gameAfterMove, aiColor);
  if (move.captured) {
    score += CHESS_PIECE_VALUES[move.captured] * 1.8;
  }
  if (move.promotion) {
    score += CHESS_PIECE_VALUES[move.promotion] * 0.8;
  }
  if (gameAfterMove.isCheck()) {
    score += 75;
  }
  score += getChessCenterBonus(move.to);
  score -= getChessOpponentReplyRisk(gameAfterMove, aiColor);
  return score;
}

function getChessOpponentReplyRisk(gameAfterMove: Chess, aiColor: Color) {
  if (gameAfterMove.isGameOver()) {
    return 0;
  }

  const replies = gameAfterMove.moves({ verbose: true }) as Move[];
  return replies.reduce((risk, reply) => {
    const nextGame = cloneChessGame(gameAfterMove);
    try {
      const promotion = reply.isPromotion() ? "q" : reply.promotion;
      const applied = nextGame.move({ from: reply.from, to: reply.to, promotion });
      if (!applied) {
        return risk;
      }
      if (nextGame.isCheckmate()) {
        return Math.max(risk, 900_000);
      }
      let replyRisk = 0;
      if (applied.captured) {
        replyRisk += CHESS_PIECE_VALUES[applied.captured] * 1.55;
      }
      if (nextGame.isCheck()) {
        replyRisk += 65;
      }
      const materialSwing = evaluateChessMaterial(nextGame, aiColor) - evaluateChessMaterial(gameAfterMove, aiColor);
      if (materialSwing < 0) {
        replyRisk += Math.abs(materialSwing) * 0.9;
      }
      return Math.max(risk, replyRisk);
    } catch {
      return risk;
    }
  }, 0);
}

function evaluateChessMaterial(game: Chess, aiColor: Color) {
  return game.board().reduce((score, row) => {
    return row.reduce((sum, piece) => {
      if (!piece) {
        return sum;
      }
      const value = CHESS_PIECE_VALUES[piece.type];
      return sum + (piece.color === aiColor ? value : -value);
    }, score);
  }, 0);
}

function getChessCenterBonus(square: Square) {
  const file = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rank = Number(square[1]) - 1;
  const fileDistance = Math.abs(file - 3.5);
  const rankDistance = Math.abs(rank - 3.5);
  return Math.max(0, 28 - (fileDistance + rankDistance) * 8);
}

function createLocalBadukState(): BadukRoomState {
  return {
    captures: { black: 0, white: 0 },
    komi: BADUK_KOMI,
    passCount: 0,
    previousBoardKey: null,
  };
}

function chooseBadukAiMove(
  board: Stone[][],
  state: BadukRoomState,
  color: PlayerColor,
  difficulty: AiDifficultyId,
  moveCount: number,
): BoardPoint | { pass: true } | null {
  const legalMoves = getLegalBadukMoves(board, state, color);
  if (!legalMoves.length) {
    return { pass: true };
  }

  const currentScore = calculateBadukScore(board);
  const colorScore = currentScore[color];
  const opponentScore = currentScore[getOppositeColor(color)];
  const passThreshold = difficulty === "hard" ? 42 : difficulty === "normal" ? 52 : 62;
  if (state.passCount > 0 && moveCount >= passThreshold && colorScore >= opponentScore - 1) {
    return { pass: true };
  }

  const scored = legalMoves.map((point) => ({
    ...point,
    score: scoreBadukMove(board, state, point.row, point.col, color) + Math.random() * 0.5,
  }));
  const picked = pickScoredPoint(scored, difficulty);
  const bestScore = [...scored].sort((a, b) => b.score - a.score)[0]?.score ?? 0;
  if (state.passCount > 0 && moveCount > 32 && bestScore < 18) {
    return { pass: true };
  }
  return picked;
}

function getLegalBadukMoves(board: Stone[][], state: BadukRoomState, color: PlayerColor) {
  const moves: BoardPoint[] = [];
  for (let row = 0; row < board.length; row += 1) {
    for (let col = 0; col < board[row].length; col += 1) {
      if (applyBadukMoveToBoard(board, state, color, row, col).ok) {
        moves.push({ row, col });
      }
    }
  }
  return moves;
}

function scoreBadukMove(board: Stone[][], state: BadukRoomState, row: number, col: number, color: PlayerColor) {
  const before = calculateBadukScore(board);
  const applied = applyBadukMoveToBoard(board, state, color, row, col);
  if (!applied.ok) {
    return Number.NEGATIVE_INFINITY;
  }
  const after = calculateBadukScore(applied.board);
  const ownDelta = after[color] - before[color];
  const opponent = getOppositeColor(color);
  const opponentDelta = after[opponent] - before[opponent];
  const group = getBadukGroup(applied.board, row, col);
  const center = (BADUK_BOARD_SIZE - 1) / 2;
  const centerBonus = Math.max(0, 12 - (Math.abs(row - center) + Math.abs(col - center)) * 2);
  const adjacentBonus = countAdjacentStones(board, row, col, color) * 8;
  const cutBonus = countAdjacentStones(board, row, col, opponent) * 4;
  const selfAtariPenalty =
    group.liberties.size <= 1 && applied.captures === 0 ? 240 : group.liberties.size === 2 ? 34 : 0;
  const pressureBonus = getBadukPressureBonus(applied.board, row, col, opponent);
  return (
    ownDelta * 24 -
    opponentDelta * 20 +
    applied.captures * 220 +
    group.liberties.size * 10 +
    pressureBonus +
    centerBonus +
    adjacentBonus +
    cutBonus -
    selfAtariPenalty
  );
}

function countAdjacentStones(board: Stone[][], row: number, col: number, color: PlayerColor) {
  return ORTHOGONAL_DIRECTIONS.reduce((count, [dr, dc]) => {
    const nextRow = row + dr;
    const nextCol = col + dc;
    return count + Number(isInsideBoard(board, nextRow, nextCol) && board[nextRow][nextCol] === color);
  }, 0);
}

function getBadukPressureBonus(board: Stone[][], row: number, col: number, opponent: PlayerColor) {
  const checked = new Set<string>();
  return ORTHOGONAL_DIRECTIONS.reduce((bonus, [dr, dc]) => {
    const nextRow = row + dr;
    const nextCol = col + dc;
    if (!isInsideBoard(board, nextRow, nextCol) || board[nextRow][nextCol] !== opponent) {
      return bonus;
    }
    const group = getBadukGroup(board, nextRow, nextCol);
    const key = group.stones.map((stone) => `${stone.row}:${stone.col}`).sort().join("|");
    if (checked.has(key)) {
      return bonus;
    }
    checked.add(key);
    if (group.liberties.size <= 1) {
      return bonus + 160;
    }
    if (group.liberties.size === 2) {
      return bonus + 48;
    }
    return bonus;
  }, 0);
}

function applyBadukMoveToBoard(
  board: Stone[][],
  state: BadukRoomState,
  color: PlayerColor,
  row: number,
  col: number,
):
  | { ok: true; board: Stone[][]; captures: number; previousBoardKey: string }
  | { ok: false; message: string } {
  if (!isInsideBoard(board, row, col)) {
    return { ok: false, message: "둘 수 없는 자리입니다." };
  }
  if (board[row][col]) {
    return { ok: false, message: "이미 돌이 놓인 자리입니다." };
  }

  const opponent = getOppositeColor(color);
  const beforeKey = getBoardKey(board);
  const nextBoard = cloneGomokuBoard(board);
  nextBoard[row][col] = color;
  let captures = 0;
  const checkedOpponentGroups = new Set<string>();

  for (const [dr, dc] of ORTHOGONAL_DIRECTIONS) {
    const nextRow = row + dr;
    const nextCol = col + dc;
    if (!isInsideBoard(nextBoard, nextRow, nextCol) || nextBoard[nextRow][nextCol] !== opponent) {
      continue;
    }
    const group = getBadukGroup(nextBoard, nextRow, nextCol);
    const groupKey = group.stones.map((stone) => `${stone.row}:${stone.col}`).sort().join("|");
    if (checkedOpponentGroups.has(groupKey)) {
      continue;
    }
    checkedOpponentGroups.add(groupKey);
    if (group.liberties.size === 0) {
      captures += group.stones.length;
      for (const stone of group.stones) {
        nextBoard[stone.row][stone.col] = null;
      }
    }
  }

  const ownGroup = getBadukGroup(nextBoard, row, col);
  if (ownGroup.liberties.size === 0) {
    return { ok: false, message: "자살수는 둘 수 없습니다." };
  }

  if (state.previousBoardKey && getBoardKey(nextBoard) === state.previousBoardKey) {
    return { ok: false, message: "패 규칙상 바로 되돌릴 수 없습니다." };
  }

  return { ok: true, board: nextBoard, captures, previousBoardKey: beforeKey };
}

function isInsideBoard(board: Stone[][], row: number, col: number) {
  return row >= 0 && row < board.length && col >= 0 && col < (board[row]?.length ?? 0);
}

function getBadukGroup(board: Stone[][], startRow: number, startCol: number) {
  const color = board[startRow]?.[startCol] ?? null;
  const stones: BoardPoint[] = [];
  const liberties = new Set<string>();
  const visited = new Set<string>();
  const stack: BoardPoint[] = [{ row: startRow, col: startCol }];

  while (stack.length) {
    const point = stack.pop();
    if (!point) {
      continue;
    }
    const key = `${point.row}:${point.col}`;
    if (visited.has(key)) {
      continue;
    }
    visited.add(key);
    stones.push(point);

    for (const [dr, dc] of ORTHOGONAL_DIRECTIONS) {
      const row = point.row + dr;
      const col = point.col + dc;
      if (!isInsideBoard(board, row, col)) {
        continue;
      }
      if (board[row][col] === null) {
        liberties.add(`${row}:${col}`);
      } else if (board[row][col] === color) {
        stack.push({ row, col });
      }
    }
  }

  return { stones, liberties };
}

function calculateBadukScore(board: Stone[][]) {
  let black = 0;
  let white = BADUK_KOMI;
  const visited = new Set<string>();

  for (let row = 0; row < board.length; row += 1) {
    for (let col = 0; col < board[row].length; col += 1) {
      const stone = board[row][col];
      if (stone === "black") {
        black += 1;
        continue;
      }
      if (stone === "white") {
        white += 1;
        continue;
      }

      const key = `${row}:${col}`;
      if (visited.has(key)) {
        continue;
      }
      const territory = collectBadukTerritory(board, row, col, visited);
      if (territory.borderColors.size === 1) {
        const owner = [...territory.borderColors][0];
        if (owner === "black") {
          black += territory.points;
        } else if (owner === "white") {
          white += territory.points;
        }
      }
    }
  }

  return { black, white, komi: BADUK_KOMI };
}

function collectBadukTerritory(board: Stone[][], startRow: number, startCol: number, visited: Set<string>) {
  const stack: BoardPoint[] = [{ row: startRow, col: startCol }];
  const borderColors = new Set<PlayerColor>();
  let points = 0;

  while (stack.length) {
    const point = stack.pop();
    if (!point) {
      continue;
    }
    const key = `${point.row}:${point.col}`;
    if (visited.has(key)) {
      continue;
    }
    visited.add(key);
    points += 1;

    for (const [dr, dc] of ORTHOGONAL_DIRECTIONS) {
      const row = point.row + dr;
      const col = point.col + dc;
      if (!isInsideBoard(board, row, col)) {
        continue;
      }
      const value = board[row][col];
      if (value === null) {
        stack.push({ row, col });
      } else {
        borderColors.add(value);
      }
    }
  }

  return { points, borderColors };
}

function evaluateBadukResult(board: Stone[][]): MatchResult {
  const score = calculateBadukScore(board);
  const winner: PlayerColor = score.black > score.white ? "black" : "white";
  return {
    winner,
    title: `${formatPlayer(winner)} 승`,
    detail: `영역 집계 결과 흑 ${score.black.toFixed(1)}집, 백 ${score.white.toFixed(1)}집입니다.`,
  };
}

function getBoardKey(board: Stone[][]) {
  return board.map((row) => row.map((cell) => (cell ? cell[0] : ".")).join("")).join("/");
}

function cloneChessGame(game: Chess) {
  const next = new Chess();
  const pgn = game.pgn();
  if (pgn) {
    next.loadPgn(pgn);
  }
  return next;
}

function evaluateChessResult(game: Chess): MatchResult | null {
  if (game.isCheckmate()) {
    const winner = game.turn() === "w" ? "black" : "white";
    return {
      winner,
      title: `${formatPlayer(winner)} 체크메이트`,
      detail: "킹이 합법적으로 벗어날 수 없습니다.",
    };
  }

  if (game.isStalemate()) {
    return {
      winner: "draw",
      title: "스테일메이트",
      detail: "체크는 아니지만 둘 수 있는 합법수가 없습니다.",
    };
  }

  if (game.isThreefoldRepetition()) {
    return {
      winner: "draw",
      title: "3회 반복 무승부",
      detail: "동일 포지션이 세 번 반복되었습니다.",
    };
  }

  if (game.isInsufficientMaterial()) {
    return {
      winner: "draw",
      title: "기물 부족 무승부",
      detail: "체크메이트를 만들 수 있는 충분한 기물이 없습니다.",
    };
  }

  if (game.isDrawByFiftyMoves()) {
    return {
      winner: "draw",
      title: "50수 규칙 무승부",
      detail: "폰 이동이나 기물 포획 없이 50수가 진행되었습니다.",
    };
  }

  if (game.isDraw()) {
    return {
      winner: "draw",
      title: "무승부",
      detail: "체스 규정상 무승부 포지션입니다.",
    };
  }

  return null;
}

function getCapturedPieces(moves: Array<Move | ChessHistoryMove>) {
  return moves.reduce<Record<Color, string[]>>(
    (captured, move) => {
      if (!move.captured) {
        return captured;
      }
      const capturedColor = move.color === "w" ? "b" : "w";
      captured[move.color].push(CHESS_GLYPHS[capturedColor][move.captured]);
      return captured;
    },
    { w: [], b: [] },
  );
}

function formatPlayer(color: PlayerColor) {
  return color === "black" ? "흑" : "백";
}

function formatChessTurn(color: Color) {
  return color === "w" ? "화이트" : "블랙";
}

export default App;
