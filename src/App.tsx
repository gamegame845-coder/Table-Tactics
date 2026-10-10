import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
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
  ChevronDown,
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
  Languages,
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
import type { ReactNode } from "react";
import { FeedbackDialog, SystemNoticeList, SystemNoticePopupQueue, applyNoticeReadReceipts, mergeSystemNotices, normalizeSystemNotices } from "./support";
import { applyGoMove, createGoBoard, createGoState, evaluateGoResult, passGoTurn, updateGoScoring } from "../shared/go-rules.js";
import type { GoState } from "../shared/go-rules.js";
import {
  CHALLENGER_LIMIT,
  GRANDMASTER_LIMIT,
  POINT_LABEL,
  PRO_LIMIT,
  TIERS,
  UNRANKED_TIER,
  formatPlacementRecord,
  getDefaultCutlines,
  getEmptyDistribution,
  getPlacementProjectedTier,
  getPlacementWinRate,
  getTier,
  getTierByName,
  getTierOrder,
  getTierProgress,
} from "./rank-system";
import type { Tier } from "./rank-system";
import {
  getProfileRecordSummary,
  getPublicProfileWinRate,
  getRecordStatsFromRank,
  getRecordTotal,
  getRecordWinRate,
} from "./profile-records";
import {
  DEFAULT_EQUIPPED_COSMETICS,
  getBoardCosmeticClass,
  getPieceCosmeticClass,
  getProfileFrameClass,
  getStoneCosmeticClass,
} from "./cosmetics";
import type { CosmeticSlot, EquippedCosmetics } from "./cosmetics";
import {
  BADUK_BOARD_SIZE,
  BADUK_KOMI,
  BOARD_SIZE,
  CHESS_GLYPHS,
  CHESS_PIECE_VALUES,
  DIRECTIONS,
  FILES,
  ORTHOGONAL_DIRECTIONS,
  GAME_CATEGORIES,
} from "./game-constants";
import {
  formatChatTime,
  formatQueueElapsed,
  formatRoomElapsed,
  formatTurnSeconds,
  formatWaitingRoomAge,
} from "./time-format";
import { createServerClock, getClockTime, getElapsedSeconds, getRemainingSeconds } from "./match-clock";
import type { ServerClock } from "./match-clock";
import {
  applyBadukMoveToBoard,
  chooseBadukAiMove,
  chooseChessAiMove,
  chooseGomokuAiMove,
  cloneChessGame,
  cloneGomokuBoard,
  createEmptyBadukBoard,
  createEmptyGomokuBoard,
  createLocalBadukState,
  evaluateBadukResult,
  evaluateChessResult,
  evaluateGomokuResult,
  formatBoardMovePoint,
  formatChessTurn,
  formatPlayer,
  getAiDifficultyLabel,
  getAiMoveDelay,
  getCapturedPieces,
  getForbiddenReason,
  getOppositeColor,
  isBadukStarPoint,
  isStarPoint,
} from "./local-game-logic";
import type {
  ActivityTab,
  AiDifficultyId,
  AiMatchConfig,
  AuthProvider,
  AuthProviderId,
  AuthUser,
  BadukRoomState,
  BoardPoint,
  CasualRoomParticipant,
  CasualRoomStatus,
  CasualRoomSummary,
  CasualRooms,
  ChatMessage,
  ChessHistoryMove,
  Cutline,
  DirectMessage,
  SystemNotice,
  DistributionRow,
  DrawOffer,
  FriendshipStatus,
  GameCategory,
  GomokuMove,
  GomokuThreatSummary,
  LeaderboardEntry,
  LeaderboardSeed,
  MatchCoinReward,
  MatchMode,
  MatchRecordStats,
  MatchResult,
  MatchWinner,
  ModerationNotice,
  OnlineClient,
  OnlineRankings,
  OnlineRoom,
  PendingPromotion,
  PlacementNotice,
  PlacementSummary,
  PlayerColor,
  ProfileRecordScope,
  ProfileRecordSummary,
  ProfileRelationship,
  PublicProfile,
  PublicRank,
  RankPromotionNotice,
  RankRecord,
  RankResultNotice,
  RankSeason,
  RankedActivity,
  RankedActivitySummary,
  RankingSnapshot,
  ReportReasonId,
  ReportTarget,
  ScoredChessMove,
  ScoredPoint,
  ServerLeaderboardEntry,
  ShopItem,
  ShopItemType,
  ShopState,
  SocialTarget,
  Stone,
} from "./app-types";

if (typeof window !== "undefined" && "scrollRestoration" in window.history) {
  window.history.scrollRestoration = "manual";
}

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
const AUTH_PROVIDER_DISPLAY_ORDER: AuthProviderId[] = ["kakao", "google", "discord"];
type Locale = "ko" | "en";
const LOCALE_STORAGE_KEY = "tt_locale";
const LOCALES: Locale[] = ["ko", "en"];
const DEFAULT_LOCALE: Locale = "ko";
const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);
const UI_TEXT = {
  ko: {
    nav: {
      mainMenu: "주요 메뉴",
      homeLabel: "Table Tactics 홈으로 이동",
      gameCategory: "게임 종목",
      gameMode: "게임 모드",
      login: "로그인",
      logout: "로그아웃",
      language: "언어",
      languageMenu: "언어 선택",
    },
    categories: {
      gomoku: "오목",
      chess: "체스",
      baduk: "미니 바둑",
      go: "바둑",
    },
    categoryDescriptions: {
      gomoku: "15x15 렌주",
      chess: "FIDE 규정",
      baduk: "9x9 빠른 승부",
      go: "19x19 정식 대국",
    },
    modes: {
      casual: "일반",
      ranked: "랭크",
      ai: "AI",
    },
    modeDescriptions: {
      casual: "방 선택 입장",
      ranked: "실시간 매칭",
      ai: "난이도 선택",
    },
    hero: {
      casual: {
        title: "공개 방에서 상대를 선택하세요",
        description: "일반 대국은 방을 만들거나 공개 방 목록에서 열린 방을 골라 입장하는 방식으로 진행됩니다.",
      },
      ranked: {
        title: "비슷한 티어와 랭크 매칭",
        description: "랭크 대국은 방 선택 없이 현재 티어와 LP가 가까운 유저와만 랜덤 매칭됩니다.",
      },
      ai: {
        title: "AI 상대와 연습 대국",
        description: "AI 대국은 일반전과 랭크전에서 분리된 연습 모드로 운영되며 전적, LP, 랭킹에 반영되지 않습니다.",
      },
    },
    auth: {
      dialogTitle: "로그인",
      dialogClose: "로그인 창 닫기",
      providerEmpty: "로그인 설정 필요",
    },
    profile: {
      section: "프로필",
      nickname: "닉네임",
      save: "저장",
      saved: "저장됨",
      manage: "프로필 관리",
      managementMenu: "프로필 관리",
      myProfile: "내 프로필",
      friends: "친구 목록",
      deleteAccount: "계정 탈퇴",
      nextNicknameChange: "다음 닉네임 변경",
      loginNote: "우측 상단에서 로그인 후 프로필과 랭크가 활성화됩니다.",
      loginPlatform: "로그인 플랫폼",
      noPlatform: "연결 정보 없음",
      playerProfile: "Player Profile",
      joinedAt: "가입일",
      currentBestStreak: "현재 최고",
      lobby: "로비",
      unblock: "차단 해제",
      block: "차단",
      report: "신고",
      message: "쪽지",
      blockedByTarget: "상대가 회원님을 차단한 상태입니다.",
      unblockDone: "차단을 해제했습니다.",
      unblockFailed: "차단을 해제하지 못했습니다.",
      blockDone: "차단했습니다.",
      blockFailed: "차단하지 못했습니다.",
      loading: "프로필을 불러오는 중입니다.",
      missing: "프로필을 찾을 수 없습니다.",
      loadFailed: "프로필을 불러오지 못했습니다.",
    },
    recordScopes: {
      total: "전체 전적",
      casual: "일반전 전적",
      ranked: "랭크 전적",
    },
    records: {
      games: "전",
      wins: "승",
      draws: "무",
      losses: "패",
      winStreak: "연승",
      winRate: "승률",
      detailLabel: "전적 상세",
      scopeLabel: "전적 범위 선택",
    },
    lobbyAction: {
      loginRequiredTitle: "로그인이 필요합니다",
      loginRequiredCopy: "일반전, 랭크전, AI 연습 모두 로그인 후 이용할 수 있습니다.",
      loginRequiredHelp: "우측 상단의 로그인 버튼으로 입장하세요.",
      aiTitle: "연습 대국",
      aiCopy: "사람과의 일반/랭크 대국에서 분리된 개인 연습 공간입니다.",
      aiHelp: "전적, LP, 랭킹에는 반영되지 않습니다.",
      rankedTitle: "랭크 매칭",
      rankedCopy: "시즌 랭크 · 흑/백 무작위 배정",
      cancelQueue: "대기 취소",
      startRanked: "매칭 시작",
      publicRooms: "개 공개 방",
      casualCopy: "2인 대국 · 흑/백 무작위 배정",
      cancelRoomWait: "방 대기 취소",
      createRoom: "방 만들기",
    },
    rooms: {
      section: "일반전",
      title: "방 목록",
      playing: "진행 중",
      ownRoom: "내가 만든 방",
      occupancyLabel: "명 접속 중",
      spectatorLabel: "명 관전 중",
      waiting: "대기 중",
      enter: "입장",
      inGame: "대국 중",
      spectate: "관전",
      noSpectators: "관전 중인 유저 없음",
      firstSpectator: "첫 관전자가 될 수 있습니다.",
      emptyTitle: "열린 방이 없습니다",
      emptyCopy: "방을 만들고 상대가 들어오길 기다리거나, 열린 방을 선택해 입장하세요.",
    },
    ranked: {
      queueTitle: "랭크 매칭",
      finding: "상대를 찾고 있습니다",
      elapsed: "대기 시간",
      waitingPlayers: "매칭 대기",
      playingPlayers: "대국 중",
      activeRooms: "진행 대국",
      phaseEarly: "가장 가까운 티어와 LP 범위를 확인 중",
      phaseMid: "공정 범위 안에서 후보군을 세밀하게 확장 중",
      phaseLate: "대기 시간이 길어져 허용 범위 안에서 더 넓게 탐색 중",
      placementTitle: "배치 평가 진행 중",
      placementCopy: "6게임 동안 전적, 승률, 빠른 정상 승리, 높은 티어 상대 승리 기록을 반영해 최대 Emerald까지 배치됩니다.",
      record: "전적",
      winRate: "승률",
      projectedTier: "예상 티어",
      placementProgress: "배치 진행",
      placementNotice: "현재 성과 기준 예상이며, 남은 경기 결과에 따라 배치 티어가 달라질 수 있습니다.",
      currentLp: "현재 LP",
      promotionCondition: "승급 조건",
      rankedRule: "브론즈부터 다이아몬드까지는 100 LP 단위로 승급하며, 마스터 이상은 상위권 상대평가로 그랜드마스터와 챌린저가 결정됩니다. 진영은 시작 시 서버가 랜덤 배정합니다.",
      searching: "상대를 찾는 중입니다.",
    },
    ai: {
      section: "AI 연습",
      difficultyTitle: "난이도 선택",
      start: "난이도로 AI 대국 시작",
      loginStart: "로그인 후 AI 대국 시작",
      matchType: "AI 연습전",
      matchTitle: "AI 대국",
    },
    leaderboard: {
      section: "실시간 유저 랭킹",
      liveLabel: "실시간 랭킹",
      online: "접속 중",
      offline: "오프라인",
      emptyTitle: "로그인 후 실제 랭킹을 불러옵니다",
      emptyCopy: "계정의 랭크, LP, 승무패 기록이 서버 기준으로 표시됩니다.",
      cutline: "티어 커트라인",
      distribution: "티어 분포",
      seasonRecord: "이번 시즌 승무패",
      season: "시즌",
    },
    rules: {
      section: "국제 규정",
      gomoku: ["15x15 렌주 보드, 흑 선공", "흑: 3-3, 4-4, 장목 금수", "흑은 정확한 5목, 백은 5목 이상 승리"],
      chess: ["표준 8x8 체스, 백 선공", "캐슬링, 앙파상, 프로모션 처리", "체크메이트, 스테일메이트, 무승부 판정"],
      baduk: ["9x9 미니 바둑판, 흑 선공, 백 5.5집 덤", "포획, 자살수 금지, 단순 패 금지 적용", "양측 연속 패스 시 영역 집계로 승패 판정"],
      go: ["19x19 바둑판, 흑 선공, 백 7.5집 덤", "중국식 면적 계가, 자살수·동일 판 반복 금지", "양측 연속 패스 후 사석 확인, 양측 동의로 종국", "계가 중 대국 재개 가능, 착수·계가 확인 각 40초"],
    },
    shopCategories: {
      board: "보드 스킨",
      stone: "돌 스킨",
      piece: "체스 말",
      profile: "프로필 장식",
      emote: "대국 문구",
      utility: "기능 아이템",
      fallback: "컬렉션",
    },
  },
  en: {
    nav: {
      mainMenu: "Main menu",
      homeLabel: "Go to Table Tactics home",
      gameCategory: "Game",
      gameMode: "Mode",
      login: "Log in",
      logout: "Log out",
      language: "Language",
      languageMenu: "Choose language",
    },
    categories: {
      gomoku: "Gomoku",
      chess: "Chess",
      baduk: "Mini Baduk",
      go: "Go",
    },
    categoryDescriptions: {
      gomoku: "15x15 Renju",
      chess: "FIDE rules",
      baduk: "Fast 9x9 game",
      go: "Standard 19x19 game",
    },
    modes: {
      casual: "Casual",
      ranked: "Ranked",
      ai: "AI",
    },
    modeDescriptions: {
      casual: "Choose a room",
      ranked: "Live matchmaking",
      ai: "Pick difficulty",
    },
    hero: {
      casual: {
        title: "Choose an opponent from public rooms",
        description: "Casual games are played by creating a room or entering an open public room from the list.",
      },
      ranked: {
        title: "Ranked matchmaking by nearby tier",
        description: "Ranked games use live random matchmaking with players near your current tier and LP.",
      },
      ai: {
        title: "Practice against AI opponents",
        description: "AI practice is separated from casual and ranked play, and does not affect records, LP, or rankings.",
      },
    },
    auth: {
      dialogTitle: "Log in",
      dialogClose: "Close login dialog",
      providerEmpty: "Login providers need setup",
    },
    profile: {
      section: "Profile",
      nickname: "Nickname",
      save: "Save",
      saved: "Saved",
      manage: "Manage",
      managementMenu: "Profile management",
      myProfile: "My profile",
      friends: "Friends",
      deleteAccount: "Delete account",
      nextNicknameChange: "Next nickname change",
      loginNote: "Log in from the top right to activate your profile and rank.",
      loginPlatform: "Login platform",
      noPlatform: "No linked platform",
      playerProfile: "Player Profile",
      joinedAt: "Joined",
      currentBestStreak: "Best current streak",
      lobby: "Lobby",
      unblock: "Unblock",
      block: "Block",
      report: "Report",
      message: "Message",
      blockedByTarget: "This player has blocked you.",
      unblockDone: "Block removed.",
      unblockFailed: "Could not remove the block.",
      blockDone: "Blocked.",
      blockFailed: "Could not block this player.",
      loading: "Loading profile.",
      missing: "Profile not found.",
      loadFailed: "Could not load profile.",
    },
    recordScopes: {
      total: "All Records",
      casual: "Casual Records",
      ranked: "Ranked Records",
    },
    records: {
      games: "G",
      wins: "W",
      draws: "D",
      losses: "L",
      winStreak: "Streak",
      winRate: "Win rate",
      detailLabel: "Record detail",
      scopeLabel: "Record scope",
    },
    lobbyAction: {
      loginRequiredTitle: "Login required",
      loginRequiredCopy: "Casual, ranked, and AI practice all require login.",
      loginRequiredHelp: "Use the login button in the top right to enter.",
      aiTitle: "Practice Match",
      aiCopy: "A private practice space separated from human casual and ranked matches.",
      aiHelp: "Records, LP, and rankings are not affected.",
      rankedTitle: "Ranked Matchmaking",
      rankedCopy: "Seasonal rank · Random sides",
      cancelQueue: "Cancel queue",
      startRanked: "Find Match",
      publicRooms: "public rooms",
      casualCopy: "2 players · Random sides",
      cancelRoomWait: "Cancel room wait",
      createRoom: "Create room",
    },
    rooms: {
      section: "Casual",
      title: "Room List",
      playing: "Playing",
      ownRoom: "Your room",
      occupancyLabel: "players connected",
      spectatorLabel: "spectators",
      waiting: "Waiting",
      enter: "Enter",
      inGame: "In game",
      spectate: "Spectate",
      noSpectators: "No spectators",
      firstSpectator: "You can be the first spectator.",
      emptyTitle: "No open rooms",
      emptyCopy: "Create a room and wait for an opponent, or enter an open room from the list.",
    },
    ranked: {
      queueTitle: "Ranked Queue",
      finding: "Finding an opponent",
      elapsed: "Wait time",
      waitingPlayers: "Waiting",
      playingPlayers: "Playing",
      activeRooms: "Active games",
      phaseEarly: "Checking the closest tier and LP range",
      phaseMid: "Expanding candidates within a fair range",
      phaseLate: "Wait is longer, searching more broadly within limits",
      placementTitle: "Placement in progress",
      placementCopy: "Across 6 games, records, win rate, quick legitimate wins, and wins against higher-tier opponents can place you up to Emerald.",
      record: "Record",
      winRate: "Win rate",
      projectedTier: "Projected tier",
      placementProgress: "Placement progress",
      placementNotice: "This is a projection based on current results. Remaining games can change your placement tier.",
      currentLp: "Current LP",
      promotionCondition: "Promotion",
      rankedRule: "Bronze through Diamond promote every 100 LP. Master and above are determined by relative standing for Grandmaster and Challenger. Sides are randomly assigned by the server.",
      searching: "Finding an opponent.",
    },
    ai: {
      section: "AI Practice",
      difficultyTitle: "Difficulty",
      start: "start AI game",
      loginStart: "Log in to start AI game",
      matchType: "AI Practice",
      matchTitle: "AI Game",
    },
    leaderboard: {
      section: "Live User Ranking",
      liveLabel: "Live ranking",
      online: "Online",
      offline: "Offline",
      emptyTitle: "Log in to load live rankings",
      emptyCopy: "Rank, LP, wins, draws, and losses are shown from the server.",
      cutline: "Tier Cutline",
      distribution: "Tier Distribution",
      seasonRecord: "Season wins draws losses",
      season: "Season",
    },
    rules: {
      section: "Rules",
      gomoku: ["15x15 Renju board, black moves first", "Black: 3-3, 4-4, and overlines are forbidden", "Black wins with exactly five; white wins with five or more"],
      chess: ["Standard 8x8 chess, white moves first", "Castling, en passant, and promotion are handled", "Checkmate, stalemate, and draw results are judged"],
      baduk: ["9x9 mini Baduk, black moves first, white receives 5.5 komi", "Captures, suicide prevention, and simple ko are applied", "Two consecutive passes trigger territory scoring"],
      go: ["19x19 board, black moves first, white receives 7.5 komi", "Chinese area scoring, no suicide or repeated positions", "Two consecutive passes open dead-stone review; both players confirm the score", "Play can resume during review; moves and score confirmation have a 40-second limit"],
    },
    shopCategories: {
      board: "Board Skins",
      stone: "Stone Skins",
      piece: "Chess Pieces",
      profile: "Profile Frames",
      emote: "Game Phrases",
      utility: "Utility Items",
      fallback: "Collection",
    },
  },
} as const;
type RecordText = Record<keyof typeof UI_TEXT.ko.records, string>;
const KO_TEXT: Record<string, string> = {
  "개인정보처리방침": "Privacy Policy",
  "버그 및 피드백 제보": "Report a Bug or Send Feedback",
  "운영자 안내": "Notices",
  "안내": "Notices",
  "읽지 않은 안내": "Unread Notices",
  "개인정보처리방침 닫기": "Close privacy policy",
  "닫기": "Close",
  "확인": "Confirm",
  "취소": "Cancel",
  "저장": "Save",
  "삭제": "Delete",
  "상점": "Shop",
  "상점 열기": "Open Shop",
  "상점 닫기": "Close shop",
  "기본": "Default",
  "처리 중": "Processing",
  "장착됨": "Equipped",
  "사용": "Use",
  "장착": "Equip",
  "구매": "Buy",
  "부족": "Not enough",
  "로그인 후 상점과 인벤토리를 이용할 수 있습니다.": "Log in to use the shop and inventory.",
  "상점 정보를 불러오는 중입니다.": "Loading shop information.",
  "닉네임": "Nickname",
  "보드, 돌, 체스 말, 프로필 장식과 기능 아이템을 확인합니다.": "Browse board, stone, chess piece, profile frame, and utility items.",
  "대국 보상으로 모아 꾸미기 아이템을 구매합니다.": "Use match rewards to purchase collection items.",
  "닉네임 설정이 필요합니다": "Nickname setup required",
  "로그인 제공자에서 가져온 닉네임이 이미 사용 중이거나 비어 있습니다. 대국 전에 사용할 고유 닉네임을 정해주세요.": "The nickname from your login provider is already taken or empty. Choose a unique nickname before playing.",
  "계정을 탈퇴하시겠습니까?": "Delete your account?",
  "로그인 연결, 랭크 정보, 친구, 쪽지, 채팅 기록이 삭제됩니다. 완료된 대국 기록은 운영 기록 보존을 위해 익명 처리될 수 있습니다.": "Login links, rank data, friends, messages, and chat records will be deleted. Completed match records may be anonymized for operational records.",
  "확인을 위해 현재 닉네임을 입력하세요": "Enter your current nickname to confirm",
  "대국 중에는 탈퇴할 수 없습니다. 대국 종료 후 다시 시도하세요.": "You cannot delete your account during a match. Try again after the match ends.",
  "탈퇴": "Delete account",
  "전적": "Record",
  "전적 요약": "Record summary",
  "티어 진행도": "Tier progress",
  "프로필 검색": "Profile Search",
  "플레이어 찾기": "Find Player",
  "닉네임 2글자 이상": "At least 2 nickname characters",
  "로그인 후 프로필을 검색할 수 있습니다.": "Log in to search profiles.",
  "검색 중입니다.": "Searching.",
  "검색 결과가 없습니다.": "No results found.",
  "닉네임을 입력하세요.": "Enter a nickname.",
  "프로필": "Profile",
  "승률": "Win rate",
  "친구 목록": "Friends",
  "친구 목록 닫기": "Close friends",
  "친구 목록을 불러오는 중입니다.": "Loading friends.",
  "친구 목록을 불러오지 못했습니다.": "Could not load friends.",
  "친구를 삭제하지 못했습니다.": "Could not remove friend.",
  "아직 친구가 없습니다.": "No friends yet.",
  "친구 삭제": "Remove Friend",
  "쪽지": "Message",
  "쪽지를 보냈습니다.": "Message sent.",
  "쪽지를 보내지 못했습니다.": "Could not send message.",
  "쪽지 내용을 입력하세요.": "Write a message.",
  "보내기": "Send",
  "신고 분야를 하나 이상 선택해주세요.": "Select at least one report reason.",
  "신고를 접수하지 못했습니다.": "Could not submit the report.",
  "신고 창 닫기": "Close report dialog",
  "신고 분야 선택": "Select report reasons",
  "신고 완료": "Submit Report",
  "활동 확인": "Open activity",
  "활동": "Activity",
  "활동 종류": "Activity type",
  "전체": "All",
  "친구 요청": "Friend Requests",
  "읽지 않은 쪽지": "Unread Messages",
  "새 활동이 없습니다.": "No new activity.",
  "아직 주고받은 쪽지가 없습니다.": "No messages yet.",
  "쪽지함 열기": "Open Mailbox",
  "새 친구 요청이 없습니다.": "No new friend requests.",
  "수락": "Accept",
  "친구": "Friends",
  "요청 보냄": "Requested",
  "요청 수락": "Accept",
  "친구 추가": "Add Friend",
  "친구가 되었습니다.": "You are now friends.",
  "친구 요청을 보냈습니다.": "Friend request sent.",
  "친구 요청을 확인했습니다.": "Friend request accepted.",
  "친구 상태가 업데이트되었습니다.": "Friend status updated.",
  "기타": "Other",
  "쪽지함": "Mailbox",
  "쪽지함 닫기": "Close mailbox",
  "로그인 후 쪽지를 사용할 수 있습니다.": "Log in to use messages.",
  "쪽지 답장": "Reply to message",
  "답장": "Reply",
  "보냄": "Sent",
  "받음": "Received",
  "공용 채팅": "Lobby Chat",
  "아직 로비 메시지가 없습니다.": "No lobby messages yet.",
  "로비에 메시지 보내기": "Send a lobby message",
  "로그인이 필요합니다": "Login required",
  "로비 채팅 보내기": "Send lobby chat",
  "1대1 채팅": "1:1 Chat",
  "상대와 첫 메시지를 나눠보세요.": "Send the first message to your opponent.",
  "관전 중에는 1대1 채팅 제한": "1:1 chat is limited while spectating",
  "대국 중에만 채팅 가능": "Chat is available only during a match",
  "상대에게 메시지 보내기": "Message your opponent",
  "대국 채팅 보내기": "Send match chat",
  "관전 중인 유저 없음": "No spectators",
  "일반전만 관전 인원이 표시됩니다.": "Spectators are shown only for casual games.",
  "색상별 플레이어 정보": "Players by side",
  "대기 중": "Waiting",
  "블랙": "Black",
  "화이트": "White",
  "흑": "Black",
  "백": "White",
  "내 차례": "My turn",
  "상대 차례": "Opponent turn",
  "AI가 수를 고르는 중": "AI is choosing a move",
  "관전 중 · 착수와 1대1 채팅은 제한됩니다.": "Spectating · moves and 1:1 chat are limited.",
  "체크 상태입니다.": "Check.",
  "일반 대국은 랭크 변동 없이 진행됩니다.": "Casual matches do not affect rank.",
  "일반 대국은 랭크 변화 없이 진행됩니다.": "Casual matches do not affect rank.",
  "로비로 돌아가기": "Return to Lobby",
  "관전 나가기": "Leave Spectating",
  "기권": "Resign",
  "패스": "Pass",
  "수순": "Move List",
  "기보": "Notation",
  "첫 수를 기다리는 중": "Waiting for the first move",
  "포획": "Captures",
  "덤": "Komi",
  "없음": "None",
  "대국 종료": "Match Ended",
  "승리": "Victory",
  "패배": "Defeat",
  "무승부": "Draw",
  "랭크 대국 결과": "Ranked Match Result",
  "AI 대국 결과": "AI Match Result",
  "일반 대국 결과": "Casual Match Result",
  "계속 보기": "Keep Watching",
  "재접속 중": "Reconnecting",
  "대국을 복구하고 있습니다": "Restoring match",
  "일시적으로 연결이 끊겼습니다. 대국 화면을 유지한 채 서버와 다시 연결을 시도합니다.": "Connection was interrupted. Keep this screen open while the server reconnects.",
  "일반전은 LP 변동이 없습니다.": "Casual matches do not change LP.",
  "LP 정산 정보를 확인 중입니다.": "Checking LP settlement.",
  "획득": "gained",
  "감소": "lost",
  "변동 없음": "unchanged",
  "내 제한 시간": "My turn timer",
  "상대 제한 시간": "Opponent timer",
  "대국 진행 시간": "Match duration",
  "무승부 제의": "Offer Draw",
  "제의 취소": "Cancel Offer",
  "무승부 제의 응답": "Draw offer response",
  "거절": "Decline",
  "프로모션 선택": "Choose promotion",
  "화이트가 잡은 기물": "Captured by White",
  "블랙이 잡은 기물": "Captured by Black",
  "부정행위": "Cheating",
  "엔진, 외부 프로그램, 대리 플레이 의심": "Engine, external program, or account sharing suspicion",
  "욕설 및 비매너": "Abuse or Unsportsmanlike Conduct",
  "채팅, 쪽지, 프로필을 통한 모욕 행위": "Insults through chat, messages, or profiles",
  "고의 지연": "Intentional Stalling",
  "시간 끌기, 비정상 종료 반복, 대국 방해": "Time wasting, repeated disconnects, or match disruption",
  "버그 악용": "Exploit Abuse",
  "규칙, 매칭, 점수 구조의 취약점 악용": "Abusing rule, matchmaking, or scoring flaws",
  "랭킹 조작": "Rank Manipulation",
  "어뷰징, 승부 조작, 부계정 의심": "Boosting, match fixing, or suspicious alternate accounts",
  "온라인 서버에 연결되어 있지 않습니다.": "Not connected to the online server.",
  "서버 메시지를 읽지 못했습니다.": "Could not read the server message.",
  "온라인 요청을 처리하지 못했습니다.": "Could not process the online request.",
  "대국 서버 연결이 끊겨 재접속 중입니다. 잠시만 기다려주세요.": "Match server disconnected. Reconnecting now.",
  "재접속 유예 시간이 지나 로비로 돌아왔습니다.": "Reconnect grace period ended. Returned to the lobby.",
  "온라인 서버 연결을 확인하세요.": "Check the online server connection.",
  "요청을 처리하지 못했습니다.": "Could not process the request.",
  "닉네임을 저장하지 못했습니다.": "Could not save nickname.",
  "탈퇴를 처리하지 못했습니다.": "Could not delete account.",
  "로그인 후 이용할 수 있습니다.": "Log in to continue.",
  "온라인 기능은 운영자 승인 후 이용할 수 있습니다.": "Online features require administrator approval.",
  "운영자 승인 대기": "Awaiting approval",
  "서버 오류가 발생했습니다. 잠시 후 다시 시도하세요.": "A server error occurred. Please try again shortly.",
  "일반전은 방 목록에서 열린 방을 선택하거나 방을 만들어 진행하세요.": "For casual matches, choose an open room or create one.",
  "AI 연습은 일반/랭크 매칭과 분리된 별도 모드입니다.": "AI practice is separate from casual and ranked matchmaking.",
  "신고가 접수되었습니다.": "Report submitted.",
  "신고 분야": "Report reasons",
  "차단되었습니다. 이후 해당 유저와 매칭되지 않습니다.": "Blocked. You will no longer be matched with this user.",
  "차단하지 못했습니다.": "Could not block user.",
  "차단을 해제하지 못했습니다.": "Could not unblock user.",
  "차단을 해제했습니다.": "User unblocked.",
  "친구 요청을 보내지 못했습니다.": "Could not send friend request.",
  "친구 목록에서 삭제했습니다.": "Removed from friends.",
  "아이템을 구매했습니다.": "Item purchased.",
  "아이템을 구매하지 못했습니다.": "Could not purchase item.",
  "아이템을 장착했습니다.": "Item equipped.",
  "아이템을 장착하지 못했습니다.": "Could not equip item.",
  "아이템을 사용했습니다.": "Item used.",
  "아이템을 사용하지 못했습니다.": "Could not use item.",
  "프로필을 검색하지 못했습니다.": "Could not search profiles.",
  "프로필을 불러오지 못했습니다.": "Could not load profile.",
  "진행 중인 대국에서만 채팅할 수 있습니다.": "Chat is available only during an active match.",
  "관전 중에는 1대1 채팅을 사용할 수 없습니다.": "1:1 chat is not available while spectating.",
  "계가 중에는 착수할 수 없습니다.": "Moves are paused during score review.",
  "동일한 판 모양을 반복하는 수는 둘 수 없습니다.": "A move cannot repeat a previous board position (superko).",
  "지금은 패스할 수 없습니다.": "You cannot pass at this stage.",
  "계가 확인 단계가 아닙니다.": "The game is not in score review.",
  "계가 내용이 변경되었습니다. 다시 확인해 주세요.": "The score review has changed. Please check it again.",
  "사석으로 표시할 돌을 선택하세요.": "Select a stone to mark its group as dead.",
  "대국 참가자만 계가를 확인할 수 있습니다.": "Only players in this match can confirm the score.",
  "양쪽 모두 한 수 이상 두기 전의 계가는 전적, 배치 평가, LP 및 코인에 반영되지 않습니다.": "Scoring before both players have placed a stone does not affect records, placement, LP, or coins.",
};

const EMPTY_CASUAL_ROOMS: CasualRooms = {
  gomoku: [],
  chess: [],
  baduk: [],
  go: [],
};
const EMPTY_RANKED_ACTIVITY: RankedActivity = {
  gomoku: { rooms: 0, players: 0, waiting: 0 },
  chess: { rooms: 0, players: 0, waiting: 0 },
  baduk: { rooms: 0, players: 0, waiting: 0 },
  go: { rooms: 0, players: 0, waiting: 0 },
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

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: "폰",
  n: "나이트",
  b: "비숍",
  r: "룩",
  q: "퀸",
  k: "킹",
};

function readInitialLocale(): Locale {
  if (typeof window === "undefined") {
    return DEFAULT_LOCALE;
  }
  const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
  return LOCALES.includes(stored as Locale) ? (stored as Locale) : DEFAULT_LOCALE;
}

function getDateLocale(locale: Locale) {
  return locale === "en" ? "en-US" : "ko-KR";
}

function useLocale() {
  return useContext(LocaleContext);
}

function useUiText() {
  return UI_TEXT[useLocale()];
}

function translateKo(locale: Locale, text: string) {
  return locale === "en" ? KO_TEXT[text] ?? text : text;
}

function useKoText() {
  const locale = useLocale();
  return useCallback((text: string) => translateKo(locale, text), [locale]);
}

function formatPlayerLabel(color: PlayerColor, locale: Locale) {
  return locale === "en" ? (color === "black" ? "Black" : "White") : formatPlayer(color);
}

function formatChessTurnLabel(color: Color, locale: Locale) {
  return locale === "en" ? (color === "w" ? "White" : "Black") : formatChessTurn(color);
}

function getAiDifficultyDisplay(difficulty: AiDifficultyId, locale: Locale) {
  if (locale === "en") {
    if (difficulty === "beginner") {
      return "Beginner";
    }
    if (difficulty === "hard") {
      return "Hard";
    }
    return "Normal";
  }
  return getAiDifficultyLabel(difficulty);
}

function formatPlayerTurnTitle(color: PlayerColor, locale: Locale) {
  return locale === "en" ? `${formatPlayerLabel(color, locale)} to move` : `${formatPlayer(color)} 차례`;
}

function formatChessTurnTitle(color: Color, locale: Locale) {
  return locale === "en" ? `${formatChessTurnLabel(color, locale)} to move` : `${formatChessTurn(color)} 차례`;
}

function formatSideStatus(side: PlayerColor, status: string, locale: Locale) {
  if (locale === "en") {
    return `${formatPlayerLabel(side, locale)} side · ${status}`;
  }
  return `${formatPlayer(side)} 진영 · ${status}`;
}

function formatRankedSideStatus(side: PlayerColor, locale: Locale) {
  return locale === "en"
    ? `${formatPlayerLabel(side, locale)} side is used for ranked results.`
    : `${formatPlayer(side)} 기준으로 랭크가 반영됩니다.`;
}

function createResignationResult(winner: PlayerColor, resigning: PlayerColor, locale: Locale): MatchResult {
  return {
    winner,
    title:
      locale === "en"
        ? `${formatPlayerLabel(winner, locale)} wins by resignation`
        : `${formatPlayer(winner)} 기권승`,
    detail:
      locale === "en"
        ? `${formatPlayerLabel(resigning, locale)} resigned.`
        : `${formatPlayer(resigning)}이 기권했습니다.`,
  };
}

function translateMatchResultText(locale: Locale, text: string) {
  if (locale !== "en") {
    return text;
  }

  const exact: Record<string, string> = {
    "흑 승리": "Black wins",
    "백 승리": "White wins",
    "흑 승": "Black wins",
    "백 승": "White wins",
    "무승부": "Draw",
    "합의 무승부": "Agreed draw",
    "스테일메이트": "Stalemate",
    "3회 반복 무승부": "Threefold repetition draw",
    "기물 부족 무승부": "Insufficient material draw",
    "50수 규칙 무승부": "Fifty-move rule draw",
    "정확한 5목을 완성했습니다.": "An exact five-in-a-row was completed.",
    "5목 이상을 완성했습니다.": "Five or more stones in a row were completed.",
    "보드가 모두 채워졌습니다.": "The board is full.",
    "킹이 합법적으로 벗어날 수 없습니다.": "The king has no legal escape.",
    "둘 수 있는 합법수가 없습니다.": "There are no legal moves.",
    "동일 포지션이 세 번 반복되었습니다.": "The same position occurred three times.",
    "체크메이트를 만들 수 없습니다.": "Checkmate is no longer possible.",
    "폰 이동이나 포획 없이 50수가 진행되었습니다.": "Fifty moves passed without a pawn move or capture.",
    "체스 규정상 무승부 포지션입니다.": "This is a drawn position under chess rules.",
    "양측이 무승부에 합의했습니다.": "Both players agreed to a draw.",
    "양쪽 모두 한 수 이상 두기 전의 무승부는 전적, 배치 평가, LP 및 코인에 반영되지 않습니다.": "Draws before both players have made a move do not count toward records, placements, LP, or coins.",
  };

  if (exact[text]) {
    return exact[text];
  }

  const sidePattern = "(흑|백)";
  const sideName = (side: string) => (side === "흑" ? "Black" : "White");
  const resignationTitle = text.match(new RegExp(`^${sidePattern} 기권승$`));
  if (resignationTitle) {
    return `${sideName(resignationTitle[1])} wins by resignation`;
  }
  const timeTitle = text.match(new RegExp(`^${sidePattern} 시간승$`));
  if (timeTitle) {
    return `${sideName(timeTitle[1])} wins on time`;
  }
  const disconnectTitle = text.match(new RegExp(`^${sidePattern} 연결승$`));
  if (disconnectTitle) {
    return `${sideName(disconnectTitle[1])} wins by disconnection`;
  }
  const resigned = text.match(new RegExp(`^${sidePattern}이 기권했습니다\\.$`));
  if (resigned) {
    return `${sideName(resigned[1])} resigned.`;
  }
  const timedOut = text.match(new RegExp(`^${sidePattern}의 제한 시간이 초과되었습니다\\.$`));
  if (timedOut) {
    return `${sideName(timedOut[1])}'s timer expired.`;
  }
  const disconnected = text.match(new RegExp(`^${sidePattern}의 연결이 끊어졌습니다\\.$`));
  if (disconnected) {
    return `${sideName(disconnected[1])} disconnected.`;
  }
  const badukScore = text.match(/^영역 집계 결과 흑 ([0-9.]+)집, 백 ([0-9.]+)집입니다\.$/);
  if (badukScore) {
    return `Territory scoring: Black ${badukScore[1]} points, White ${badukScore[2]} points.`;
  }
  return text;
}

function localizeMatchResult(result: MatchResult, locale: Locale): MatchResult {
  if (locale === "ko") {
    return result;
  }
  return {
    ...result,
    title: translateMatchResultText(locale, result.title),
    detail: translateMatchResultText(locale, result.detail),
  };
}

function getSelectedSeasonId(seasons: RankSeason[], preferredSeasonId?: string | null) {
  if (!seasons.length) {
    return null;
  }
  if (preferredSeasonId && seasons.some((season) => season.id === preferredSeasonId)) {
    return preferredSeasonId;
  }
  return seasons[0].id;
}

function formatSeasonRemaining(season: RankSeason, now: number, locale: Locale) {
  const endTime = Date.parse(season.endsAt ?? season.nextResetAt ?? "");
  if (!Number.isFinite(endTime)) {
    return season.current ? (locale === "en" ? "Current season" : "현재 시즌") : (locale === "en" ? "Season ended" : "종료된 시즌");
  }
  if (!season.current || endTime <= now) {
    const ended = new Date(endTime).toLocaleDateString(getDateLocale(locale));
    return locale === "en" ? `Ended ${ended}` : `${ended} 종료`;
  }
  const remainingMs = Math.max(0, endTime - now);
  const days = Math.floor(remainingMs / 86_400_000);
  const hours = Math.floor((remainingMs % 86_400_000) / 3_600_000);
  if (locale === "en") {
    return days > 0 ? `${days}d ${hours}h left` : `${Math.max(1, hours)}h left`;
  }
  return days > 0 ? `${days}일 ${hours}시간 남음` : `${Math.max(1, hours)}시간 남음`;
}

function getSeasonDisplayName(season: RankSeason, locale: Locale) {
  if (locale === "ko" && season.seasonNumber) {
    return `시즌 ${season.seasonNumber}`;
  }
  return season.label;
}

function App() {
  const [locale, setLocale] = useState<Locale>(readInitialLocale);
  const [category, setCategory] = useState<GameCategory>("gomoku");
  const [mode, setMode] = useState<MatchMode>("casual");
  const [selectedRankSeasonIds, setSelectedRankSeasonIds] = useState<Partial<Record<GameCategory, string>>>({});
  const [profileId, setProfileId] = useState<string | null>(null);
  const [messageTarget, setMessageTarget] = useState<SocialTarget | null>(null);
  const [mailboxOpen, setMailboxOpen] = useState(false);
  const [friendListOpen, setFriendListOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [moderationNotice, setModerationNotice] = useState<ModerationNotice | null>(null);
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [accountDeleteOpen, setAccountDeleteOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(() => isPrivacyPolicyPath());
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [activeAiMatch, setActiveAiMatch] = useState<AiMatchConfig | null>(null);
  const online = useOnlineClient(locale);
  useSiteAudioUnlock();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const serverSnapshot = online.rankings?.[category] ?? null;
  const rankSeasons = serverSnapshot?.seasons?.length
    ? serverSnapshot.seasons
    : serverSnapshot?.season
      ? [serverSnapshot.season]
      : [];
  const selectedRankSeasonId = getSelectedSeasonId(rankSeasons, selectedRankSeasonIds[category]);
  const selectedSeasonSnapshot =
    selectedRankSeasonId && serverSnapshot?.seasonRankings?.[selectedRankSeasonId]
      ? serverSnapshot.seasonRankings[selectedRankSeasonId]
      : serverSnapshot;
  const selectedSeason = selectedSeasonSnapshot?.season ?? serverSnapshot?.season ?? null;
  const selectedSeasonCurrent = selectedRankSeasonId
    ? serverSnapshot?.currentBySeason?.[selectedRankSeasonId] ?? serverSnapshot?.current ?? null
    : serverSnapshot?.current ?? null;
  const leaderboard = useMemo(
    () =>
      selectedSeasonSnapshot && selectedSeasonCurrent
        ? selectedSeasonSnapshot.leaderboard.map((entry) => toLeaderboardEntry(entry, entry.id === selectedSeasonCurrent.id))
        : [],
    [selectedSeasonCurrent, selectedSeasonSnapshot],
  );
  const selectedCurrentEntry = selectedSeasonCurrent ? toLeaderboardEntry(selectedSeasonCurrent, true) : null;
  const currentEntry = serverSnapshot
    ? !serverSnapshot.leaderboard.some((entry) => entry.id === serverSnapshot.current.id)
      ? toLeaderboardEntry(serverSnapshot.current, true)
      : toLeaderboardEntry(serverSnapshot.current, true)
    : makeGuestEntry(online.playerName);
  const leaderboardCurrentEntry = selectedCurrentEntry
    ? !leaderboard.some((entry) => entry.id === selectedCurrentEntry.id)
      ? selectedCurrentEntry
      : leaderboard.find((entry) => entry.isCurrent) ?? selectedCurrentEntry
    : currentEntry;
  const currentRecord = {
    rp: currentEntry.rp,
    wins: currentEntry.wins,
    draws: currentEntry.draws,
    losses: currentEntry.losses,
    winStreak: currentEntry.winStreak ?? 0,
  };
  const cutlines = selectedSeasonSnapshot?.cutlines ?? getDefaultCutlines();
  const distribution = selectedSeasonSnapshot?.distribution ?? getEmptyDistribution();
  const currentTier = currentEntry.tier;
  const rankTarget = getRankTarget(currentEntry, locale);
  const progress = getTierProgress(currentEntry);
  const totalMatches = currentRecord.wins + currentRecord.draws + currentRecord.losses;
  const activeOnlineRoom = online.room;
  const isSpectatingRoom = activeOnlineRoom?.role === "spectator";
  const activePlayerColor = getOnlinePlayerColor(activeOnlineRoom, online.playerId);
  const playerSide = activePlayerColor ?? (category === "chess" ? "white" : "black");
  const activeOpponentColor = activePlayerColor === "black" ? "white" : "black";
  const activeOpponent = activeOnlineRoom && !isSpectatingRoom ? activeOnlineRoom.players[activeOpponentColor] : null;
  const nicknameDirty = online.user ? online.playerName.trim() !== online.user.nickname : false;
  const visibleCasualRooms = online.casualRooms[category];
  const selectionLocked = Boolean(activeOnlineRoom || activeAiMatch) || online.queueStatus !== "idle";
  const activeQueueCategory = online.queueCategory ?? category;
  const showRankedQueueModal =
    !activeOnlineRoom && online.queueStatus === "waiting" && online.queueMode === "ranked";
  const text = UI_TEXT[locale];

  useEffect(() => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    document.documentElement.lang = locale;
  }, [locale]);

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
    const reasonLabels = reasons.map((reason) => getReportReasonLabel(reason, locale)).join(", ");
    await online.reportUser(
      target.id,
      target.matchId,
      reasons,
      locale === "en" ? `${target.nickname} report reasons: ${reasonLabels}` : `${target.nickname} 신고 분야: ${reasonLabels}`,
    );
    setReportTarget(null);
    setModerationNotice({
      tone: "report",
      title: locale === "en" ? "Report Submitted" : "신고 완료",
      detail:
        locale === "en"
          ? `The report for ${target.nickname} has been submitted and will be reviewed.`
          : `${target.nickname}님의 신고가 접수되었습니다. 운영 기준에 따라 검토됩니다.`,
    });
  }

  async function blockProfileTarget(target: SocialTarget) {
    await online.blockUser(target.id);
    setModerationNotice({
      tone: "block",
      title: locale === "en" ? "Blocked" : "차단되었습니다",
      detail:
        locale === "en"
          ? `Matchmaking and interactions with ${target.nickname} are now limited.`
          : `${target.nickname}님과의 매칭 및 상호작용이 제한됩니다.`,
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
    <LocaleContext.Provider value={locale}>
    <div className="app-shell lobby-shell">
      <header className="top-nav" aria-label={text.nav.mainMenu}>
        <button type="button" className="brand-lockup" onClick={goHome} aria-label={text.nav.homeLabel}>
          <img className="brand-mark" src="/table-tactics-mark.png" alt="" aria-hidden="true" />
          <strong className="brand-wordmark">Table Tactics</strong>
        </button>

        <div className="top-controls">
          <TopNavSelect
            label={text.nav.gameCategory}
            value={category}
            disabled={selectionLocked}
            options={[
              { value: "gomoku", label: text.categories.gomoku, description: text.categoryDescriptions.gomoku, icon: <Swords size={18} /> },
              { value: "chess", label: text.categories.chess, description: text.categoryDescriptions.chess, icon: <Crown size={18} /> },
              { value: "baduk", label: text.categories.baduk, description: text.categoryDescriptions.baduk, icon: <Circle size={18} /> },
              { value: "go", label: text.categories.go, description: text.categoryDescriptions.go, icon: <LayoutGrid size={18} /> },
            ]}
            onChange={(nextValue) => setCategory(nextValue as GameCategory)}
          />
          <TopNavSelect
            label={text.nav.gameMode}
            value={mode}
            disabled={selectionLocked}
            options={[
              { value: "casual", label: text.modes.casual, description: text.modeDescriptions.casual, icon: <Shield size={18} /> },
              { value: "ranked", label: text.modes.ranked, description: text.modeDescriptions.ranked, icon: <Trophy size={18} /> },
              { value: "ai", label: text.modes.ai, description: text.modeDescriptions.ai, icon: <Bot size={18} /> },
            ]}
            onChange={(nextValue) => setMode(nextValue as MatchMode)}
          />
        </div>

        <div className="top-auth">
          <LanguageSelector locale={locale} onChange={setLocale} />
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
              <button
                className="auth-button secondary logout-button"
                onClick={online.logout}
                aria-label={text.nav.logout}
                title={text.nav.logout}
              >
                <LogOut size={16} />
                <span>{text.nav.logout}</span>
              </button>
            </>
          ) : (
            <button
              className="auth-button login-entry-button"
              onClick={() => setAuthDialogOpen(true)}
              disabled={online.authLoading}
            >
              <LogIn size={17} />
              {text.nav.login}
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
                <strong>{getCategoryLabel(activeOnlineRoom.category, locale)} {locale === "en" ? "Online Match" : "온라인 대국"}</strong>
              </div>
              {activeOpponent && (
                <div className="moderation-actions compact">
                  <button className="social-action" onClick={() => openProfile(activeOpponent.id)}>
                    <UserRound size={15} />
                    {text.profile.section}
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
                    {text.profile.message}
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
                    {text.profile.report}
                  </button>
                  <button
                    onClick={() =>
                      void blockProfileTarget({ id: activeOpponent.id, nickname: activeOpponent.name }).catch(() => {})
                    }
                  >
                    <Shield size={15} />
                    {text.profile.block}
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
                <span>{text.ai.matchType}</span>
                <strong>{getCategoryLabel(activeAiMatch.category, locale)} {text.ai.matchTitle}</strong>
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
              <div className="lobby-title">
                <span className="lobby-mode-label">{text.modes[mode]}</span>
                <h1>{getCategoryLabel(category, locale)}</h1>
                <p>{text.categoryDescriptions[category]}</p>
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
                    currentTier={leaderboardCurrentEntry.tier}
                    cutlines={cutlines}
                    distribution={distribution}
                    hasServerRanking={Boolean(serverSnapshot)}
                    seasons={rankSeasons}
                    selectedSeasonId={selectedRankSeasonId}
                    selectedSeason={selectedSeason}
                    currentEntry={leaderboardCurrentEntry}
                    onSeasonChange={(seasonId) =>
                      setSelectedRankSeasonIds((current) => ({ ...current, [category]: seasonId }))
                    }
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
      <SiteFooter onOpenPrivacy={openPrivacyPolicy} onOpenFeedback={() => setFeedbackOpen(true)} />
      {feedbackOpen && <FeedbackDialog locale={locale} authenticated={online.authenticated} onClose={() => setFeedbackOpen(false)} onLogin={() => { setFeedbackOpen(false); setAuthDialogOpen(true); }} />}
      {privacyOpen && <PrivacyPolicyDialog onClose={closePrivacyPolicy} />}
      {online.authenticated && <SystemNoticePopupQueue notices={online.systemNotices} locale={locale} onRead={online.markNoticesRead} />}
    </div>
    </LocaleContext.Provider>
  );

}

type TopNavOption = {
  value: string;
  label: string;
  description: string;
  icon: ReactNode;
};

function TopNavSelect({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  options: TopNavOption[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const selected = options.find((option) => option.value === value) ?? options[0];

  useEffect(() => {
    if (disabled) {
      setOpen(false);
    }
  }, [disabled]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    function closeOnOutsidePointer(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function chooseOption(option: TopNavOption) {
    if (disabled) {
      return;
    }
    onChange(option.value);
    setOpen(false);
  }

  return (
    <div className={`top-select ${open ? "open" : ""} ${disabled ? "disabled" : ""}`} ref={rootRef}>
      <button
        type="button"
        className="top-select-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        <span className="top-select-icon">{selected.icon}</span>
        <span className="top-select-copy">
          <span>{label}</span>
          <strong>{selected.label}</strong>
        </span>
        <ChevronDown className="top-select-chevron" size={17} />
      </button>

      {open && (
        <div className="top-select-menu" role="menu" aria-label={label}>
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              className={option.value === value ? "active" : ""}
              role="menuitemradio"
              aria-checked={option.value === value}
              onClick={() => chooseOption(option)}
            >
              <span className="top-select-option-icon">{option.icon}</span>
              <span className="top-select-option-copy">
                <strong>{option.label}</strong>
                <small>{option.description}</small>
              </span>
              {option.value === value && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function LanguageSelector({
  locale,
  onChange,
}: {
  locale: Locale;
  onChange: (locale: Locale) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const text = UI_TEXT[locale];

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    function closeOnOutsidePointer(event: PointerEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function chooseLocale(nextLocale: Locale) {
    onChange(nextLocale);
    setOpen(false);
  }

  return (
    <div className={`language-menu ${open ? "open" : ""}`} ref={rootRef}>
      <button
        type="button"
        className="language-trigger"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={text.nav.languageMenu}
        title={text.nav.languageMenu}
      >
        <Languages size={15} />
        <span>{locale.toUpperCase()}</span>
        <ChevronDown size={13} />
      </button>
      {open && (
        <div className="language-popover" role="menu" aria-label={text.nav.languageMenu}>
          {LOCALES.map((option) => (
            <button
              key={option}
              type="button"
              className={option === locale ? "active" : ""}
              role="menuitemradio"
              aria-checked={option === locale}
              onClick={() => chooseLocale(option)}
            >
              <span>{option === "ko" ? (locale === "en" ? "Korean" : "한국어") : "English"}</span>
              {option === locale && <Check size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function isPrivacyPolicyPath() {
  return typeof window !== "undefined" && window.location.pathname.replace(/\/+$/, "") === PRIVACY_POLICY_PATH;
}

function getCategoryLabel(category: GameCategory, locale: Locale = DEFAULT_LOCALE) {
  return UI_TEXT[locale].categories[category];
}

function getShopCategoryLabel(category: string, locale: Locale = DEFAULT_LOCALE) {
  const labels = UI_TEXT[locale].shopCategories;
  if (category in labels) {
    return labels[category as keyof typeof labels];
  }
  return labels.fallback;
}

function isGameCategory(value: unknown): value is GameCategory {
  return typeof value === "string" && GAME_CATEGORIES.includes(value as GameCategory);
}

function isMatchMode(value: unknown): value is MatchMode {
  return value === "casual" || value === "ranked" || value === "ai";
}

function getOnlinePlayerColor(room: OnlineRoom | null | undefined, playerId: string): PlayerColor | null {
  if (!room || room.role === "spectator") {
    return null;
  }
  if (room.yourColor === "black" || room.yourColor === "white") {
    return room.yourColor;
  }
  if (playerId && room.players.black?.id === playerId) {
    return "black";
  }
  if (playerId && room.players.white?.id === playerId) {
    return "white";
  }
  return null;
}

function getCategoryRankLabel(category: GameCategory, locale: Locale = DEFAULT_LOCALE) {
  return getCategoryLabel(category, locale);
}

function getCategoryLadderLabel(category: GameCategory, locale: Locale = DEFAULT_LOCALE) {
  return `${getCategoryLabel(category, locale)} ${locale === "en" ? "Ladder" : "래더"}`;
}

function getCategoryRuleLabel(category: GameCategory, locale: Locale = DEFAULT_LOCALE) {
  return `${getCategoryLabel(category, locale)} ${locale === "en" ? "Rules" : "규칙"}`;
}

function getProfileRecordScopeLabel(scope: ProfileRecordScope, locale: Locale = DEFAULT_LOCALE) {
  return UI_TEXT[locale].recordScopes[scope];
}

function getLocalizedRecordStats(record: MatchRecordStats, recordsText: RecordText) {
  return [
    { label: recordsText.games, value: getRecordTotal(record) },
    { label: recordsText.wins, value: record.wins },
    { label: recordsText.draws, value: record.draws },
    { label: recordsText.losses, value: record.losses },
    { label: recordsText.winStreak, value: record.winStreak },
  ];
}

function getLocalizedRecordDetailStats(record: MatchRecordStats, recordsText: RecordText) {
  return [
    { label: recordsText.wins, value: record.wins },
    { label: recordsText.draws, value: record.draws },
    { label: recordsText.losses, value: record.losses },
    { label: recordsText.winStreak, value: record.winStreak },
  ];
}

function localeCountLabel(count: number, label: string) {
  return label.startsWith("개") ? `${count}${label}` : `${count} ${label}`;
}

function SiteFooter({ onOpenPrivacy, onOpenFeedback }: { onOpenPrivacy: () => void; onOpenFeedback: () => void }) {
  const t = useKoText();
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
          {t("개인정보처리방침")}
        </a>
        <button className="feedback-trigger" type="button" onClick={onOpenFeedback}>{t("버그 및 피드백 제보")}</button>
      </div>
    </footer>
  );
}

function PrivacyPolicyDialog({ onClose }: { onClose: () => void }) {
  const locale = useLocale();
  const t = useKoText();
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
        <button type="button" className="privacy-close" onClick={onClose} aria-label={t("개인정보처리방침 닫기")}>
          <X size={18} />
        </button>
        <div className="privacy-heading">
          <span>Table Tactics</span>
          <h2 id="privacy-title">{t("개인정보처리방침")}</h2>
          <p>{locale === "en" ? "Effective date: June 21, 2026" : "시행일: 2026년 6월 21일"}</p>
        </div>

        <div className="privacy-body">
          {locale === "en" ? (
            <>
              <section>
                <h3>1. Personal Information We Process</h3>
                <p>
                  Table Tactics processes OAuth provider identifiers, nicknames, internal member IDs,
                  session cookies, rank/LP/win-draw-loss/streak records, match records, reports, blocks,
                  friend requests, lobby chat, match chat, direct messages, bug/feedback submissions and
                  administrator notices with read status to provide login, online play and support.
                </p>
                <p>
                  For service security and abuse prevention, IP address, access time, browser information,
                  and request logs may be processed temporarily.
                </p>
              </section>
              <section>
                <h3>2. Purpose of Processing</h3>
                <p>
                  Data is processed for member identification, session maintenance, matchmaking, rankings,
                  profile display, chat, messages, friends, reports, block policy enforcement, abnormal access
                  prevention, and service abuse prevention.
                </p>
              </section>
              <section>
                <h3>3. Retention Period</h3>
                <p>
                  Member and rank records are retained while the service is used. Lobby chat keeps recent
                  messages, direct messages are retained within operational limits, and reports, blocks, and
                  match records may be kept as needed for dispute response and service stability.
                  Account-linked feedback, individual notices and notice read receipts are removed on account deletion.
                </p>
              </section>
              <section>
                <h3>4. External Services and Third Parties</h3>
                <p>
                  Table Tactics may use Kakao, Discord, and Google OAuth for login. Each provider handles
                  authentication data under its own policy. Personal information is not sold or provided to
                  third parties unless required by law or with user consent.
                </p>
              </section>
              <section>
                <h3>5. Security Measures</h3>
                <p>
                  Session cookies use HttpOnly and SameSite attributes, with HTTPS and Secure cookies in
                  production. The server protects personal data and matches through Origin validation, rate
                  limiting, WebSocket limits, block relationship enforcement, and database access controls.
                </p>
              </section>
              <section>
                <h3>6. User Rights</h3>
                <p>
                  Users may view profiles, change nicknames, unblock users, manage messages and friend
                  requests, and ask privacy-related questions. Requests for access, correction, deletion, or
                  suspension of processing can be made through the contact below.
                </p>
              </section>
              <section>
                <h3>7. Contact</h3>
                <p>
                  For privacy questions, reports, or deletion requests, contact Discord <strong>@thilde_7</strong>.
                  Additional account verification may be requested to confirm the request.
                </p>
              </section>
            </>
          ) : (
            <>
              <section>
                <h3>1. 처리하는 개인정보 항목</h3>
                <p>
                  Table Tactics는 로그인과 온라인 대국 제공을 위해 OAuth 제공자 식별자, 닉네임,
                  서비스 내부 회원 ID, 세션 쿠키, 랭크/LP/승무패/연승 기록, 대국 기록, 신고/차단/친구요청,
                  로비 채팅, 대국 채팅, 쪽지, 버그·피드백 제보, 운영자 안내와 읽음 상태를 처리합니다.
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
                  계정에 연결된 제보, 개별 안내와 안내 읽음 기록은 탈퇴 시 삭제합니다.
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
            </>
          )}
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
  const locale = useLocale();
  const text = useUiText();
  const t = useKoText();
  if (!online.authenticated) {
    return (
      <div className="lobby-action-card">
        <strong>{text.lobbyAction.loginRequiredTitle}</strong>
        <span>{text.lobbyAction.loginRequiredCopy}</span>
      </div>
    );
  }

  if (mode === "ai") {
    return (
      <div className="lobby-action-card">
        <strong>{text.lobbyAction.aiTitle}</strong>
        <p>{text.lobbyAction.aiHelp}</p>
      </div>
    );
  }

  if (online.user?.onlineAccess === false) {
    return (
      <div className="lobby-action-card" role="status">
        <strong>{t("운영자 승인 대기")}</strong>
        <span>{t("온라인 기능은 운영자 승인 후 이용할 수 있습니다.")}</span>
      </div>
    );
  }

  if (mode === "ranked") {
    return (
      <div className="lobby-action-card">
        <strong>{text.lobbyAction.rankedTitle}</strong>
        <span>{text.lobbyAction.rankedCopy}</span>
        {online.queueStatus === "waiting" ? (
          <button onClick={online.cancelQueue}>
            <Users size={17} />
            {text.lobbyAction.cancelQueue}
          </button>
        ) : (
          <button onClick={() => online.findMatch(category, "ranked")} disabled={!online.connected}>
            <Search size={17} />
            {text.lobbyAction.startRanked}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="lobby-action-card">
      <strong>{localeCountLabel(roomCount, text.lobbyAction.publicRooms)}</strong>
      <span>{text.lobbyAction.casualCopy}</span>
      <div className="lobby-action-row">
        {online.queueStatus !== "idle" ? (
          <button onClick={online.cancelQueue}>
            <Users size={17} />
            {text.lobbyAction.cancelRoomWait}
          </button>
        ) : (
          <button onClick={() => online.createCasualRoom(category)} disabled={!online.connected}>
            <ListPlus size={17} />
            {text.lobbyAction.createRoom}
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
  const locale = useLocale();
  const text = useUiText();
  const profile = getAiPracticeProfile(category, locale);
  const [selectedLevel, setSelectedLevel] = useState<AiDifficultyId>("normal");
  const selectedProfile = profile.levels.find((level) => level.id === selectedLevel) ?? profile.levels[1] ?? profile.levels[0];

  return (
    <section className="ai-practice-panel lobby-card" aria-label={`${getCategoryLabel(category, locale)} AI ${text.ai.difficultyTitle}`}>
      <div className="panel-heading ai-practice-heading">
        <div>
          <span className="section-label">{getCategoryLabel(category, locale)} {text.ai.section}</span>
          <strong>{text.ai.difficultyTitle}</strong>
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
        {authenticated ? `${selectedProfile.name} ${text.ai.start}` : text.ai.loginStart}
      </button>
    </section>
  );
}

function getAiPracticeProfile(category: GameCategory, locale: Locale = DEFAULT_LOCALE) {
  if (locale === "en") {
    if (category === "gomoku") {
      return {
        title: "Gomoku AI Opponent",
        note: "Practice keeps Renju forbidden-move rules and last-move markers active.",
        levels: [
          { id: "beginner" as const, name: "Beginner", title: "Basic Replies", detail: "Blocks open threes and open fours first" },
          { id: "normal" as const, name: "Normal", title: "Balanced Attack", detail: "Considers connected threats and defensive moves" },
          { id: "hard" as const, name: "Hard", title: "Tactical Search", detail: "Narrows candidate moves and searches several turns ahead" },
        ],
      };
    }

    if (category === "chess") {
      return {
        title: "Chess AI Opponent",
        note: "Chess difficulty can later be separated by engine strength and thinking time.",
        levels: [
          { id: "beginner" as const, name: "Beginner", title: "Legal Moves", detail: "A rules-focused opponent for learning piece movement" },
          { id: "normal" as const, name: "Normal", title: "Material Value", detail: "Considers trades and checking threats" },
          { id: "hard" as const, name: "Hard", title: "Tactical Calculation", detail: "Looks deeper at checks, captures, and material balance" },
        ],
      };
    }

    return {
      title: category === "go" ? "Go AI Opponent" : "Mini Baduk AI Opponent",
      note: category === "go" ? "19x19 Go with captures, superko, and agreed area scoring." : "9x9 Mini Baduk practice covers captures, passing, and territory scoring.",
      levels: [
        { id: "beginner" as const, name: "Beginner", title: "Legal Moves", detail: "Learns playable points and basic capture flow" },
        { id: "normal" as const, name: "Normal", title: "Territory Sense", detail: "Balances territory and capture chances" },
        { id: "hard" as const, name: "Hard", title: "Endgame Judgment", detail: "Considers passes and territory scoring" },
      ],
    };
  }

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
    title: category === "go" ? "바둑 AI 상대" : "미니 바둑 AI 상대",
    note: category === "go" ? "19x19 바둑에서 포획, 반복 금지, 사석 확인과 면적 계가를 적용합니다." : "9x9 미니 바둑은 포획, 패스, 계가 흐름을 연습하는 대국으로 운영됩니다.",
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
  const locale = useLocale();
  const t = useKoText();
  const isDemotion = notice.direction === "demotion";
  const Icon = isDemotion ? ShieldAlert : Trophy;
  const title = isDemotion
    ? locale === "en" ? `Demoted to ${notice.toTier.name}` : `${notice.toTier.name} 강등`
    : locale === "en" ? `Promoted to ${notice.toTier.name}` : `${notice.toTier.name} 승급`;
  const detail = isDemotion
    ? locale === "en" ? `Moved down from ${notice.fromTier.name} to ${notice.toTier.name}.` : `${notice.fromTier.name}에서 ${notice.toTier.name}로 내려갔습니다.`
    : locale === "en" ? `Moved up from ${notice.fromTier.name} to ${notice.toTier.name}.` : `${notice.fromTier.name}에서 ${notice.toTier.name}로 올라갔습니다.`;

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
          <span>{getCategoryRankLabel(notice.category, locale)} {locale === "en" ? "Ranked" : "랭크"}</span>
          <strong>{title}</strong>
          <p>
            {detail} {notice.previousLp} → {notice.lp} {POINT_LABEL}
            {notice.rank ? (locale === "en" ? ` · Current #${notice.rank}` : ` · 현재 #${notice.rank}`) : ""}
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
  const locale = useLocale();
  const t = useKoText();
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
          <span>{getCategoryRankLabel(notice.category, locale)} {locale === "en" ? "Placement" : "배치"}</span>
          <strong>{locale === "en" ? `${notice.tier.name} Placement Complete` : `${notice.tier.name} 배치 완료`}</strong>
          <p>
            {locale === "en"
              ? `After 6 placement matches, you placed into ${notice.tier.name} at ${notice.lp} ${POINT_LABEL}.`
              : `6게임 배치 평가 결과 ${notice.lp} ${POINT_LABEL}로 ${notice.tier.name} 티어에 배치되었습니다.`}
            {notice.rank ? (locale === "en" ? ` Current #${notice.rank}` : ` 현재 #${notice.rank}`) : ""}
          </p>
        </div>
        <div className="placement-result-grid">
          <div>
            <span>{t("전적")}</span>
            <strong>{formatPlacementRecord(notice.placement)}</strong>
          </div>
          <div>
            <span>{t("승률")}</span>
            <strong>{winRate}%</strong>
          </div>
          <div>
            <span>{locale === "en" ? "Fast win bonus" : "빠른 승리 보정"}</span>
            <strong>{notice.placement.moveScore >= 0 ? "+" : ""}{notice.placement.moveScore}</strong>
          </div>
          <div>
            <span>{locale === "en" ? "Opponent tier bonus" : "상대 티어 보너스"}</span>
            <strong>+{notice.placement.opponentScore}</strong>
          </div>
        </div>
        <button className="rank-change-confirm" onClick={onDismiss}>
          <Check size={16} />
          {t("확인")}
        </button>
      </section>
    </div>
  );
}

function getLiveRoomAgeSeconds(room: CasualRoomSummary, now: number) {
  return Math.max(0, Math.floor(room.ageSeconds + (now - room.snapshotAt) / 1000));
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
  const locale = useLocale();
  const text = useUiText();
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
          <span className="section-label">{getCategoryLabel(category, locale)} {text.rooms.section}</span>
          <strong>{text.rooms.title}</strong>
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
                      ? `${text.rooms.playing} · ${formatRoomElapsed(elapsedSeconds, locale)}`
                      : isOwnWaitingRoom
                        ? `${text.rooms.ownRoom} · ${formatWaitingRoomAge(elapsedSeconds)}`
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
                    aria-label={locale === "ko" ? `${room.playerCount}${text.rooms.occupancyLabel}` : `${room.playerCount} ${text.rooms.occupancyLabel}`}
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
                      aria-label={locale === "ko" ? `${room.spectatorCount}${text.rooms.spectatorLabel}` : `${room.spectatorCount} ${text.rooms.spectatorLabel}`}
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
                      {isOwnWaitingRoom ? text.rooms.waiting : text.rooms.enter}
                    </button>
                  ) : (
                    <>
                      <span className="room-status-pill">
                        <Swords size={14} />
                        {text.rooms.inGame}
                      </span>
                      <button
                        onClick={() => online.spectateCasualRoom(room.id)}
                        disabled={!online.authenticated || !online.connected || online.queueStatus !== "idle"}
                      >
                        <Eye size={15} />
                        {text.rooms.spectate}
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
                        <strong>{text.rooms.noSpectators}</strong>
                        <span>{text.rooms.firstSpectator}</span>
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
            <strong>{text.rooms.emptyTitle}</strong>
            <span>{text.rooms.emptyCopy}</span>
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
  const locale = useLocale();
  const text = useUiText();
  const t = useKoText();
  const placement = currentEntry.placement;
  const isPlacement = Boolean(placement && !placement.complete);
  const projectedTier = placement ? getPlacementProjectedTier(placement) : null;
  return (
    <section className="ranked-lobby lobby-card" style={{ "--tier": currentEntry.tier.accent } as React.CSSProperties}>
      <div className="panel-heading">
        <div>
          <span className="section-label">Ranked Queue</span>
          <strong>{isPlacement ? "Placement Match" : `${currentEntry.tier.name} ${locale === "en" ? "Queue" : "매칭"}`}</strong>
          {season && <em>{season.label}</em>}
        </div>
        <Trophy size={26} />
      </div>
      {placement && !placement.complete ? (
        <>
          <div className="placement-lobby-intro">
            <strong>{text.ranked.placementTitle}</strong>
            <p>{text.ranked.placementCopy}</p>
          </div>
          <div className="placement-lobby-stats">
            <div>
              <span>{text.ranked.record}</span>
              <strong>{formatPlacementRecord(placement)}</strong>
            </div>
            <div>
              <span>{text.ranked.winRate}</span>
              <strong>{getPlacementWinRate(placement)}%</strong>
            </div>
            <div>
              <span>{text.ranked.projectedTier}</span>
              <strong className="placement-projected-tier" style={{ "--tier": projectedTier?.accent ?? "#d7b46a" } as React.CSSProperties}>
                {projectedTier?.name ?? "Bronze"}
              </strong>
            </div>
          </div>
          <div className="placement-summary-card">
            <div>
              <span>{text.ranked.placementProgress}</span>
              <strong>{placement.games}/{placement.required}</strong>
            </div>
            <p>{text.ranked.placementNotice}</p>
          </div>
        </>
      ) : (
        <>
          <div className="ranked-lobby-body">
            <div>
              <span>{text.ranked.currentLp}</span>
              <strong>{currentEntry.rp} {POINT_LABEL}</strong>
            </div>
            <div>
              <span>{text.ranked.promotionCondition}</span>
              <strong>{rankTarget}</strong>
            </div>
          </div>
          <p>{text.ranked.rankedRule}</p>
        </>
      )}
      {online.queueStatus === "waiting" && (
        <div className="queue-banner">
          <Clock size={16} />
          {text.ranked.searching}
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
  const locale = useLocale();
  const text = useUiText();
  const [now, setNow] = useState(() => Date.now());
  const rankedActivity = online.rankedActivity[category] ?? { rooms: 0, players: 0, waiting: 0 };
  const currentTier = online.rankings?.[category]?.current?.tier ?? UNRANKED_TIER;
  const startedAt = online.queueStartedAt ?? now;
  const elapsedSeconds = Math.max(0, Math.floor((now - startedAt) / 1000));
  const phaseProgress = Math.min(100, Math.round(((elapsedSeconds % 30) / 30) * 100));
  const phaseText =
    elapsedSeconds < 30
      ? text.ranked.phaseEarly
      : elapsedSeconds < 90
        ? text.ranked.phaseMid
        : text.ranked.phaseLate;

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
          <span>{getCategoryLabel(category, locale)} {text.ranked.queueTitle}</span>
          <strong>{text.ranked.finding}</strong>
          <p>{phaseText}</p>
        </div>

        <div className="ranked-queue-timer">
          <span>{text.ranked.elapsed}</span>
          <strong>{formatQueueElapsed(elapsedSeconds)}</strong>
        </div>

        <div className="ranked-queue-progress" aria-hidden="true">
          <i style={{ width: `${phaseProgress}%` }} />
        </div>

        <div className="ranked-queue-stats">
          <div>
            <Users size={16} />
            <span>{text.ranked.waitingPlayers}</span>
            <strong>{locale === "ko" ? `${rankedActivity.waiting}명` : rankedActivity.waiting}</strong>
          </div>
          <div>
            <Swords size={16} />
            <span>{text.ranked.playingPlayers}</span>
            <strong>{locale === "ko" ? `${rankedActivity.players}명` : rankedActivity.players}</strong>
          </div>
          <div>
            <Trophy size={16} />
            <span>{text.ranked.activeRooms}</span>
            <strong>{locale === "ko" ? `${rankedActivity.rooms}개` : rankedActivity.rooms}</strong>
          </div>
        </div>

        <button className="ranked-queue-cancel" onClick={online.cancelQueue}>
          <X size={16} />
          {text.lobbyAction.cancelQueue}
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
  const locale = useLocale();
  const text = useUiText();
  const t = useKoText();
  const placement = currentEntry.placement;
  const isPlacement = Boolean(placement && !placement.complete);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const showNicknameSave = nicknameDirty || Boolean(online.user?.needsNicknameSetup);
  const profileFrameClass = getProfileFrameClass(online.shop?.equipped.profileFrame);
  return (
    <section
      className={["profile-panel rank-panel", profileFrameClass].filter(Boolean).join(" ")}
      data-tier={online.authenticated ? currentTier.name : "Unranked"}
      style={{ "--tier": currentTier.accent } as React.CSSProperties}
    >
      <span className="profile-tier-sheen" aria-hidden="true" />
      <div className="rank-heading">
        <div>
          <span>{text.profile.section}</span>
          <strong>{online.authenticated ? online.user?.nickname ?? "Player" : "Guest"}</strong>
          {online.authenticated && <AuthProviderBadgeList providers={online.user?.authProviders ?? []} compact />}
        </div>
        <TierBadge tier={currentTier} />
      </div>

      {online.authenticated ? (
        <>
          <label className="name-field">
            <span>{text.profile.nickname}</span>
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
                {text.profile.save}
              </button>
            ) : (
              <span className="profile-save-state">
                <Check size={14} />
                {text.profile.saved}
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
                {text.profile.manage}
              </button>
              {profileMenuOpen && (
                <div className="profile-management-popover" role="menu" aria-label={text.profile.managementMenu}>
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
                    {text.profile.myProfile}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onOpenFriends();
                      setProfileMenuOpen(false);
                    }}
                  >
                    <Users size={15} />
                    {text.profile.friends}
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
                    {text.profile.deleteAccount}
                  </button>
                </div>
              )}
            </div>
          </div>
          {!online.user?.needsNicknameSetup && !online.user?.canChangeNickname && online.user?.nextNicknameChangeAt && (
            <div className="profile-note">
              {text.profile.nextNicknameChange}: {new Date(online.user.nextNicknameChangeAt).toLocaleDateString(getDateLocale(locale))}
            </div>
          )}
          {online.error && <div className="profile-note error">{online.error}</div>}
        </>
      ) : (
        <div className="profile-login-note">
          <LogIn size={17} />
          <span>{text.profile.loginNote}</span>
        </div>
      )}

      <div className="rp-row">
        <span>{isPlacement ? `Placement ${placement?.games ?? 0}/${placement?.required ?? 6}` : `${currentEntry.rp} ${POINT_LABEL}`}</span>
        <span>{rankTarget}</span>
      </div>
      <div className="rank-meter" aria-label={t("티어 진행도")}>
        <div style={{ width: `${progress}%` }} />
      </div>
      {placement && !placement.complete && (
        <div className="placement-note">
          <Trophy size={15} />
          <span>
            {locale === "en"
              ? `${placement.remaining} games until placement · Up to Emerald`
              : `배치 완료까지 ${placement.remaining}게임 · 최대 Emerald 배치`}
          </span>
        </div>
      )}
      <RecordStrip
        className="rank-stats"
        stats={[
          { label: text.records.games, value: totalMatches },
          { label: text.records.wins, value: currentRecord.wins },
          { label: text.records.draws, value: currentRecord.draws },
          { label: text.records.losses, value: currentRecord.losses },
          { label: text.records.winStreak, value: currentRecord.winStreak ?? 0 },
        ]}
      />
    </section>
  );
}

function ShopPanel({ online }: { online: OnlineClient }) {
  const locale = useLocale();
  const t = useKoText();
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
            <span className="section-label">{t("상점")}</span>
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
          <p>{t("보드, 돌, 체스 말, 프로필 장식과 기능 아이템을 확인합니다.")}</p>
        </div>

        <button className="shop-open-button" type="button" onClick={() => setOpen(true)}>
          <ShoppingBag size={16} />
          {t("상점 열기")}
          <span>{locale === "en" ? visibleItemCount : `${visibleItemCount}개`}</span>
        </button>
      </section>
    );
  }

  return (
    <div className="notice-modal-backdrop shop-modal-backdrop" role="presentation" onMouseDown={() => setOpen(false)}>
      <section className="shop-panel shop-dialog" role="dialog" aria-modal="true" aria-label="Collection Shop" onMouseDown={(event) => event.stopPropagation()}>
      <div className="panel-heading">
        <div>
          <span className="section-label">{t("상점")}</span>
          <strong>Collection Shop</strong>
        </div>
        <button className="shop-dialog-close" type="button" onClick={() => setOpen(false)} aria-label={t("상점 닫기")}>
          <X size={18} />
        </button>
      </div>

      <div className="shop-wallet">
        <div>
          <Gem size={15} />
          <span>{shop.wallet.coins.toLocaleString("ko-KR")}</span>
          <em>Coin</em>
        </div>
        <p>{t("대국 보상으로 모아 꾸미기 아이템을 구매합니다.")}</p>
      </div>

      {!online.authenticated ? (
        <div className="compact-empty">{t("로그인 후 상점과 인벤토리를 이용할 수 있습니다.")}</div>
      ) : groupedItems.length ? (
        <div className="shop-groups">
          {groupedItems.map(([category, items]) => (
            <div className="shop-group" key={category}>
              <div className="shop-group-title">
                <Palette size={14} />
                <span>{getShopCategoryLabel(category, locale)}</span>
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
                    <article
                      className={`shop-item ${equipped ? "equipped" : ""}`}
                      key={item.id}
                      tabIndex={0}
                      aria-label={locale === "en" ? `${item.name} preview` : `${item.name} 미리보기`}
                    >
                      <div className="shop-item-copy">
                        <strong>{item.name}</strong>
                        <span>{item.description}</span>
                      </div>
                      <div className="shop-preview-popover" aria-hidden="true">
                        <ShopItemPreview item={item} />
                      </div>
                      <div className="shop-item-action">
                        <em>{item.defaultOwned ? t("기본") : `${item.price.coins.toLocaleString(getDateLocale(locale))} Coin`}</em>
                        <button type="button" disabled={disabled} onClick={() => void runShopAction(item)}>
                          {busyItemId === item.id
                            ? t("처리 중")
                            : equipped
                              ? t("장착됨")
                              : usable
                                ? t("사용")
                                : owned
                                  ? t("장착")
                                  : affordable
                                    ? t("구매")
                                    : t("부족")}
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
        <div className="compact-empty">{t("상점 정보를 불러오는 중입니다.")}</div>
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
          <span className="white">
            <i aria-hidden="true">{"\u2658"}</i>
          </span>
          <span className="black">
            <i aria-hidden="true">{"\u265E"}</i>
          </span>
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
  const t = useKoText();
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
          <strong>{t("닉네임 설정이 필요합니다")}</strong>
          <p>{t("로그인 제공자에서 가져온 닉네임이 이미 사용 중이거나 비어 있습니다. 대국 전에 사용할 고유 닉네임을 정해주세요.")}</p>
        </div>
        <label className="name-field account-name-field">
          <span>{t("닉네임")}</span>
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
            {t("저장")}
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
  const locale = useLocale();
  const t = useKoText();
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
        <button className="auth-dialog-close" type="button" onClick={onClose} aria-label={t("닫기")}>
          <X size={18} />
        </button>
        <div className="account-modal-icon danger">
          <Trash2 size={22} />
        </div>
        <div className="account-modal-heading">
          <span>Account Deletion</span>
          <strong>{t("계정을 탈퇴하시겠습니까?")}</strong>
          <p>{t("로그인 연결, 랭크 정보, 친구, 쪽지, 채팅 기록이 삭제됩니다. 완료된 대국 기록은 운영 기록 보존을 위해 익명 처리될 수 있습니다.")}</p>
        </div>
        <label className="name-field account-name-field">
          <span>{t("확인을 위해 현재 닉네임을 입력하세요")}</span>
          <input
            value={confirmText}
            placeholder={nickname}
            maxLength={20}
            onChange={(event) => setConfirmText(event.target.value)}
          />
        </label>
        {isInMatch && (
          <div className="profile-note error">
            {t("대국 중에는 탈퇴할 수 없습니다. 대국 종료 후 다시 시도하세요.")}
          </div>
        )}
        {online.error && <div className="profile-note error">{online.error}</div>}
        <div className="account-modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            {t("취소")}
          </button>
          <button type="submit" className="danger" disabled={!canDelete}>
            <Trash2 size={15} />
            {t("탈퇴")}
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
  const t = useKoText();
  return (
    <div className={`record-strip ${className}`} aria-label={t("전적 요약")}>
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

function ProfileSearchPanel({
  online,
  onOpenProfile,
  onMessageProfile,
}: {
  online: OnlineClient;
  onOpenProfile: (profileId: string) => void;
  onMessageProfile: (target: SocialTarget) => void;
}) {
  const t = useKoText();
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
  }, [online.authenticated, online.socialRevision, query]);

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
          <span className="section-label">{t("프로필 검색")}</span>
          <strong>{t("플레이어 찾기")}</strong>
        </div>
        <Search size={18} />
      </div>
      <label className="search-field">
        <Search size={16} />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("닉네임 2글자 이상")}
          disabled={!online.authenticated}
        />
      </label>
      {!online.authenticated ? (
        <div className="compact-empty">{t("로그인 후 프로필을 검색할 수 있습니다.")}</div>
      ) : loading ? (
        <div className="compact-empty">{t("검색 중입니다.")}</div>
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
                <div className="profile-result-copy">
                  <strong>{profile.nickname}</strong>
                  <em>
                    <InlineTierName name={profile.primaryTier.name} />
                    {` · ${Math.max(...Object.values(profile.ranks).map((rank) => rank.lp))} ${POINT_LABEL}`}
                  </em>
                  <AuthProviderBadgeList providers={profile.authProviders ?? []} compact />
                </div>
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
                    title={t("쪽지")}
                  >
                    <Mail size={15} />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="compact-empty">{query.trim().length >= 2 ? t("검색 결과가 없습니다.") : t("닉네임을 입력하세요.")}</div>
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
  const locale = useLocale();
  const text = useUiText();
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [recordScope, setRecordScope] = useState<ProfileRecordScope>("total");
  const [selectedProfileSeasonId, setSelectedProfileSeasonId] = useState<string | null>(null);
  const selectedRecords = profile ? getProfileRecordSummary(profile, recordScope) : null;
  const selectedRecordLabel = getProfileRecordScopeLabel(recordScope, locale);
  const profileSeasons = profile?.rankSeasons?.length
    ? profile.rankSeasons
    : online.rankings?.gomoku?.seasons ?? [];
  const activeProfileSeasonId = getSelectedSeasonId(profileSeasons, selectedProfileSeasonId);

  useEffect(() => {
    setRecordScope("total");
    setSelectedProfileSeasonId(null);
    setActionMessage(null);
  }, [profileId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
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
          setError(err instanceof Error ? err.message : text.profile.loadFailed);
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
  }, [profileId, online.socialRevision, text.profile.loadFailed]);

  return (
    <section className="profile-detail-page">
      <button className="back-button" onClick={onBack}>
        <ArrowLeft size={17} />
        {text.profile.lobby}
      </button>
      {loading ? (
        <div className="profile-detail-card loading">{text.profile.loading}</div>
      ) : error || !profile ? (
        <div className="profile-detail-card loading">{error ?? text.profile.missing}</div>
      ) : (
        <div
          className={["profile-detail-card", getProfileFrameClass(profile.cosmetics?.profileFrame)].filter(Boolean).join(" ")}
          data-tier={profile.primaryTier.name}
          style={{ "--tier": profile.primaryTier.accent } as React.CSSProperties}
        >
          <span className="profile-tier-sheen" aria-hidden="true" />
          <div className="profile-detail-hero">
            <div className="profile-avatar">
              <UserRound size={36} />
            </div>
            <div>
              <span>{text.profile.playerProfile}</span>
              <h1>{profile.nickname}</h1>
              <p>
                {text.profile.joinedAt} {profile.joinedAt ? new Date(profile.joinedAt).toLocaleDateString(getDateLocale(locale)) : "-"}
                {" · "}{selectedRecordLabel} {selectedRecords ? getRecordTotal(selectedRecords) : 0}{text.records.games}
                {" · "}
                {text.profile.currentBestStreak} {selectedRecords?.winStreak ?? 0}{text.records.winStreak}
              </p>
              <AuthProviderBadgeList providers={profile.authProviders ?? []} />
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
                      setActionMessage(getFriendshipActionMessage(friendship, locale));
                    }}
                  />
                  <button
                    className="social-action"
                    onClick={() => onMessageProfile({ id: profile.id, nickname: profile.nickname })}
                  >
                    <Mail size={15} />
                    {text.profile.message}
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
                        setActionMessage(text.profile.unblockDone);
                      })
                      .catch((err) => {
                        setActionMessage(err instanceof Error ? err.message : text.profile.unblockFailed);
                      });
                  }}
                >
                  <Shield size={15} />
                  {text.profile.unblock}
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
                        setActionMessage(text.profile.blockDone);
                      })
                      .catch((err) => {
                        setActionMessage(err instanceof Error ? err.message : text.profile.blockFailed);
                      });
                  }}
                >
                  <Shield size={15} />
                  {text.profile.block}
                </button>
              )}
              {profile.relationship?.isBlockedByTarget && <span>{text.profile.blockedByTarget}</span>}
              <button className="danger" onClick={() => onReportProfile({ id: profile.id, nickname: profile.nickname })}>
                <ShieldAlert size={15} />
                {text.profile.report}
              </button>
              {actionMessage && <span>{actionMessage}</span>}
            </div>
          )}

          {selectedRecords && (
            <>
              <div className="profile-record-tabs" aria-label={text.records.scopeLabel}>
                {PROFILE_RECORD_SCOPE_OPTIONS.map((option) => (
                  <button
                    type="button"
                    className={recordScope === option.id ? "active" : ""}
                    key={option.id}
                    onClick={() => setRecordScope(option.id)}
                  >
                    {getProfileRecordScopeLabel(option.id, locale)}
                  </button>
                ))}
              </div>
              {profileSeasons.length > 0 && (
                <div className="profile-season-toolbar">
                  <SeasonPicker
                    seasons={profileSeasons}
                    selectedSeasonId={activeProfileSeasonId}
                    selectedSeason={profileSeasons.find((season) => season.id === activeProfileSeasonId) ?? null}
                    onSeasonChange={setSelectedProfileSeasonId}
                  />
                </div>
              )}

              <div className="profile-total-summary">
                <div className="profile-total-lp">
                  <span>{selectedRecordLabel}</span>
                  <strong>{getRecordTotal(selectedRecords)}{text.records.games}</strong>
                  <em>{text.records.winRate} {getRecordWinRate(selectedRecords)}</em>
                </div>
                <div className="profile-total-breakdown" aria-label={text.records.detailLabel}>
                  {getLocalizedRecordDetailStats(selectedRecords, text.records).map((stat) => (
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
              const rank =
                activeProfileSeasonId && profile.rankHistory?.[profileCategory]?.[activeProfileSeasonId]
                  ? profile.rankHistory[profileCategory][activeProfileSeasonId]
                  : profile.ranks[profileCategory];
              const categoryRecord =
                recordScope === "ranked"
                  ? getRecordStatsFromRank(rank)
                  : selectedRecords?.categories[profileCategory] ?? getRecordStatsFromRank(rank);
              const categoryLabel = getCategoryLabel(profileCategory, locale);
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
                      `${text.records.winRate} ${getRecordWinRate(categoryRecord)}`
                    )}
                  </p>
                  <RecordStrip
                    className="profile-rank-record"
                    stats={getLocalizedRecordStats(categoryRecord, text.records)}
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
  const locale = useLocale();
  const t = useKoText();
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
          throw new Error(payload.message ?? t("친구 목록을 불러오지 못했습니다."));
        }
        if (!cancelled) {
          const nextFriends = normalizePublicProfiles(payload.friends);
          setFriends(nextFriends);
          setRemoveTarget((current) => current && nextFriends.some((friend) => friend.id === current.id) ? current : null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setStatus(err instanceof Error ? err.message : t("친구 목록을 불러오지 못했습니다."));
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
  }, [online.socialRevision, t]);

  async function removeFriend(profile: PublicProfile) {
    setRemovingId(profile.id);
    setStatus(null);
    try {
      await online.removeFriend(profile.id);
      setFriends((current) => current.filter((friend) => friend.id !== profile.id));
      setStatus(locale === "en" ? `${profile.nickname} removed from friends.` : `${profile.nickname}님을 친구 목록에서 삭제했습니다.`);
      setRemoveTarget(null);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : t("친구를 삭제하지 못했습니다."));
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
        aria-label={t("친구 목록")}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="quick-message-heading">
          <div>
            <span>Friends</span>
            <strong>{t("친구 목록")}</strong>
          </div>
          <button type="button" onClick={onClose} aria-label={t("친구 목록 닫기")}>
            <X size={16} />
          </button>
        </div>

        <div className="friend-list-content">
          {loading ? (
            <div className="notification-empty">{t("친구 목록을 불러오는 중입니다.")}</div>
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
                          {` · ${getPublicProfileWinRate(profile)} ${t("승률")}`}
                        </em>
                      </span>
                    </button>
                    <div className="friend-list-actions">
                      <button type="button" onClick={() => onOpenProfile(profile.id)} aria-label={`${profile.nickname} ${t("프로필")}`}>
                        <UserRound size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMessageProfile({ id: profile.id, nickname: profile.nickname })}
                        aria-label={`${profile.nickname} ${t("쪽지")}`}
                      >
                        <Mail size={15} />
                      </button>
                      <button
                        type="button"
                        className="danger"
                        disabled={removingId === profile.id}
                        onClick={() => setRemoveTarget(profile)}
                        aria-label={`${profile.nickname} ${t("친구 삭제")}`}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="notification-empty">{t("아직 친구가 없습니다.")}</div>
              )}
            </>
          )}
        </div>

        {removeTarget && (
          <div className="friend-remove-confirm" role="alertdialog" aria-modal="false">
            <div>
              <span>{t("친구 삭제")}</span>
              <strong>{locale === "en" ? `Remove ${removeTarget.nickname} from friends?` : `${removeTarget.nickname}님을 친구 목록에서 삭제할까요?`}</strong>
            </div>
            <div>
              <button type="button" className="secondary" onClick={() => setRemoveTarget(null)}>
                {t("취소")}
              </button>
              <button
                type="button"
                className="danger"
                disabled={removingId === removeTarget.id}
                onClick={() => void removeFriend(removeTarget)}
              >
                {t("삭제")}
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
  const locale = useLocale();
  const [status, setStatus] = useState<FriendshipStatus>(friendship);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setStatus(friendship);
  }, [friendship]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/profiles/${encodeURIComponent(target.id)}`, { credentials: "include", signal: controller.signal })
      .then(async (response) => response.ok ? response.json() : null)
      .then((payload) => {
        const profile = normalizePublicProfile(payload?.profile);
        if (!controller.signal.aborted && profile?.relationship) setStatus(profile.relationship.friendship);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [target.id, online.socialRevision]);

  if (status === "self") {
    return null;
  }

  const disabled = pending || status === "sent" || status === "friends";
  const label = getFriendshipButtonLabel(status, pending, locale);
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
  const t = useKoText();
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
        setStatus(t("쪽지를 보냈습니다."));
      })
      .catch((err) => {
        setStatus(err instanceof Error ? err.message : t("쪽지를 보내지 못했습니다."));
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
          placeholder={t("쪽지 내용을 입력하세요.")}
          autoFocus
        />
        <div className="quick-message-footer">
          {status && <span>{status}</span>}
          <button type="button" className="secondary" onClick={onClose}>
            {t("취소")}
          </button>
          <button type="submit" disabled={!body.trim() || sending}>
            <Send size={15} />
            {t("보내기")}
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
  const t = useKoText();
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
      setStatus(t("신고 분야를 하나 이상 선택해주세요."));
      return;
    }
    setSending(true);
    setStatus(null);
    void onSubmit(target, selectedReasons)
      .catch((err) => {
        setStatus(err instanceof Error ? err.message : t("신고를 접수하지 못했습니다."));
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
          <button type="button" onClick={onClose} aria-label={t("신고 창 닫기")}>
            <X size={17} />
          </button>
        </div>
        <div className="report-reason-list" aria-label={t("신고 분야 선택")}>
          {REPORT_REASON_OPTIONS.map((option) => (
            <label className="report-reason-option" key={option.id}>
              <input
                type="checkbox"
                checked={selectedReasons.includes(option.id)}
                onChange={() => toggleReason(option.id)}
              />
              <span>
                <strong>{t(option.label)}</strong>
                <em>{t(option.detail)}</em>
              </span>
            </label>
          ))}
        </div>
        <div className="quick-message-footer">
          {status && <span>{status}</span>}
          <button type="button" className="secondary" onClick={onClose}>
            {t("취소")}
          </button>
          <button type="submit" disabled={selectedReasons.length === 0 || sending}>
            <ShieldAlert size={15} />
            {t("신고 완료")}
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
  const locale = useLocale();
  const t = useKoText();
  const Icon = notice.tone === "report" ? ShieldAlert : Shield;

  return (
    <div className="notice-modal-backdrop moderation-notice-backdrop" role="dialog" aria-modal="true">
      <section className={`moderation-notice ${notice.tone}`}>
        <div className="moderation-notice-icon">
          <Icon size={21} />
        </div>
        <div>
          <span>{notice.tone === "report" ? (locale === "en" ? "Report Submitted" : "신고 완료") : (locale === "en" ? "Player Blocked" : "차단 완료")}</span>
          <strong>{notice.title}</strong>
          <p>{notice.detail}</p>
        </div>
        <button type="button" onClick={onClose}>
          <Check size={16} />
          {t("확인")}
        </button>
      </section>
    </div>
  );
}

function AuthProviderDialog({ online, onClose }: { online: OnlineClient; onClose: () => void }) {
  const text = useUiText();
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
        <button type="button" className="auth-dialog-close" onClick={onClose} aria-label={text.auth.dialogClose}>
          <X size={18} />
        </button>
        <div className="auth-dialog-heading">
          <span>Table Tactics</span>
          <h2 id="auth-dialog-title">{text.auth.dialogTitle}</h2>
        </div>

        {providers.length > 0 ? (
          <div className="auth-provider-list" aria-label={text.auth.dialogTitle}>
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
            <span>{text.auth.providerEmpty}</span>
          </div>
        )}
      </section>
    </div>
  );
}

function getOrderedAuthProviders(providers: AuthProvider[]) {
  return providers
    .filter((provider) => provider.configured)
    .sort((left, right) => AUTH_PROVIDER_DISPLAY_ORDER.indexOf(left.id) - AUTH_PROVIDER_DISPLAY_ORDER.indexOf(right.id));
}

function getOrderedAuthProviderIds(providers: AuthProviderId[]) {
  const providerSet = new Set(providers);
  return AUTH_PROVIDER_DISPLAY_ORDER.filter((provider) => providerSet.has(provider));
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
      <svg viewBox="0 0 32 32" focusable="false">
        <path
          fill="#191600"
          d="M16 5.2C9.37 5.2 4 9.47 4 14.74c0 3.39 2.22 6.34 5.58 8.03l-.8 2.95c-.12.44.37.79.74.54l3.66-2.43c.91.17 1.86.26 2.82.26 6.63 0 12-4.16 12-9.35C28 9.47 22.63 5.2 16 5.2Z"
        />
        <text
          x="16"
          y="17.6"
          fill="#fee500"
          fontFamily="Arial, Helvetica, sans-serif"
          fontSize="6"
          fontWeight="900"
          letterSpacing="0"
          textAnchor="middle"
        >
          TALK
        </text>
      </svg>
    </span>
  );
}

function AuthProviderBadgeList({
  providers,
  compact = false,
}: {
  providers: AuthProviderId[];
  compact?: boolean;
}) {
  const text = useUiText();
  const orderedProviders = getOrderedAuthProviderIds(providers);

  return (
    <div className={`auth-provider-badge-row ${compact ? "compact" : ""}`}>
      <span>{text.profile.loginPlatform}</span>
      <div>
        {orderedProviders.length > 0 ? (
          orderedProviders.map((providerId) => (
            <span className={`auth-provider-chip provider-${providerId}`} key={providerId}>
              <AuthProviderLogo providerId={providerId} />
              {getAuthProviderName(providerId)}
            </span>
          ))
        ) : (
          <em>{text.profile.noPlatform}</em>
        )}
      </div>
    </div>
  );
}

function getAuthProviderName(providerId: AuthProviderId) {
  if (providerId === "kakao") {
    return "Kakao";
  }
  if (providerId === "google") {
    return "Google";
  }
  if (providerId === "discord") {
    return "Discord";
  }
  return "OAuth";
}

function getAuthProviderLabel(provider: AuthProvider) {
  return getAuthProviderName(provider.id) || provider.label;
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
  const t = useKoText();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ActivityTab>("overview");
  const { markSeen, unreadCount } = useDirectMessageUnreadState(online);
  const friendRequestCount = online.friendRequests.length;
  const unreadNoticeCount = online.systemNotices.filter((notice) => !notice.readAt).length;
  const activityCount = friendRequestCount + unreadCount + unreadNoticeCount;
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
        aria-label={t("활동 확인")}
        title={t("활동")}
      >
        <Bell size={17} />
        {activityCount > 0 && <span>{activityCount > 99 ? "99+" : activityCount}</span>}
      </button>
      {open && (
        <div className="notification-popover activity-popover" role="dialog" aria-label={t("활동")}>
          <div className="notification-heading">
            <div>
              <span>Activity</span>
              <strong>{t("활동")}</strong>
            </div>
            <button type="button" onClick={() => setOpen(false)}>
              {t("닫기")}
            </button>
          </div>

          <div className="activity-tabs" role="tablist" aria-label={t("활동 종류")}>
            <button type="button" aria-label={t("운영자 안내")} className={activeTab === "notices" ? "active" : ""} onClick={() => selectTab("notices")}>
              {t("안내")}{unreadNoticeCount > 0 && <span>{unreadNoticeCount > 9 ? "9+" : unreadNoticeCount}</span>}
            </button>
            <button
              type="button"
              className={activeTab === "overview" ? "active" : ""}
              onClick={() => selectTab("overview")}
            >
              {t("전체")}
            </button>
            <button
              type="button"
              className={activeTab === "messages" ? "active" : ""}
              onClick={() => selectTab("messages")}
            >
              {t("쪽지")}
              {unreadCount > 0 && <span>{unreadCount > 9 ? "9+" : unreadCount}</span>}
            </button>
            <button
              type="button"
              className={activeTab === "friends" ? "active" : ""}
              onClick={() => selectTab("friends")}
              aria-label={t("친구 요청")}
            >
              {t("친구")}
              {friendRequestCount > 0 && <span>{friendRequestCount > 9 ? "9+" : friendRequestCount}</span>}
            </button>
          </div>

          {activeTab === "overview" && (
            <div className="notification-section">
              <div className="activity-summary-grid">
                <button type="button" onClick={() => selectTab("notices")}>
                  <Bell size={16} /><strong>{unreadNoticeCount}</strong><span>{t("읽지 않은 안내")}</span>
                </button>
                <button type="button" onClick={() => selectTab("messages")}>
                  <Mail size={16} />
                  <strong>{unreadCount}</strong>
                  <span>{t("읽지 않은 쪽지")}</span>
                </button>
                <button type="button" onClick={() => selectTab("friends")}>
                  <UserPlus size={16} />
                  <strong>{friendRequestCount}</strong>
                  <span>{t("친구 요청")}</span>
                </button>
              </div>
              {activityCount === 0 && <div className="notification-empty">{t("새 활동이 없습니다.")}</div>}
            </div>
          )}

          {activeTab === "messages" && (
            <div className="notification-section">
              <div className="notification-section-title">
                <Mail size={15} />
                {t("쪽지")}
              </div>
              {recentMessages.length > 0 ? (
                recentMessages.map((message) => {
                  const sent = message.senderUserId === online.playerId;
                  const otherNickname = sent ? message.receiverNickname : message.senderNickname;
                  return (
                    <button className="activity-message-row" type="button" key={message.id} onClick={openMailbox}>
                      <span>{sent ? t("보냄") : t("받음")} · {formatChatTime(message.createdAt)}</span>
                      <strong>{otherNickname}</strong>
                      <p>{message.body}</p>
                    </button>
                  );
                })
              ) : (
                <div className="notification-empty">{t("아직 주고받은 쪽지가 없습니다.")}</div>
              )}
              <button className="activity-panel-action" type="button" onClick={openMailbox}>
                <Mail size={15} />
                {t("쪽지함 열기")}
              </button>
            </div>
          )}

          {activeTab === "notices" && <div className="notification-section"><SystemNoticeList notices={online.systemNotices} locale={locale} onRead={online.markNoticesRead} /></div>}

          {activeTab === "friends" && (
            <div className="notification-section">
              <div className="notification-section-title">
                <UserPlus size={15} />
                {t("친구 요청")}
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
                        <InlineTierName name={profile.primaryTier?.name ?? "Unranked"} /> · {t("친구 요청")}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="notification-action"
                      onClick={() => void online.sendFriendRequest(profile.id).catch(() => {})}
                    >
                      {t("수락")}
                    </button>
                  </div>
                ))
              ) : (
                <div className="notification-empty">{t("새 친구 요청이 없습니다.")}</div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function getFriendshipButtonLabel(status: FriendshipStatus, pending: boolean, locale: Locale = DEFAULT_LOCALE) {
  if (pending) {
    return translateKo(locale, "처리 중");
  }
  if (status === "friends") {
    return translateKo(locale, "친구");
  }
  if (status === "sent") {
    return translateKo(locale, "요청 보냄");
  }
  if (status === "received") {
    return translateKo(locale, "요청 수락");
  }
  return translateKo(locale, "친구 추가");
}

function getFriendshipActionMessage(status: FriendshipStatus, locale: Locale = DEFAULT_LOCALE) {
  if (status === "friends") {
    return translateKo(locale, "친구가 되었습니다.");
  }
  if (status === "sent") {
    return translateKo(locale, "친구 요청을 보냈습니다.");
  }
  if (status === "received") {
    return translateKo(locale, "친구 요청을 확인했습니다.");
  }
  return translateKo(locale, "친구 상태가 업데이트되었습니다.");
}

function getReportReasonLabel(reason: ReportReasonId, locale: Locale = DEFAULT_LOCALE) {
  return translateKo(locale, REPORT_REASON_OPTIONS.find((option) => option.id === reason)?.label ?? "기타");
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
  const t = useKoText();
  const recentMessages = online.directMessages.slice().reverse();

  return (
    <div className="notice-modal-backdrop mailbox-modal-backdrop" role="dialog" aria-modal="true">
      <section className="mailbox-dialog">
        <div className="mailbox-heading">
          <div>
            <span>Messages</span>
            <strong>{t("쪽지함")}</strong>
          </div>
          <button type="button" onClick={onClose} aria-label={t("쪽지함 닫기")}>
            <X size={17} />
          </button>
        </div>
        {!online.authenticated ? (
          <div className="compact-empty">{t("로그인 후 쪽지를 사용할 수 있습니다.")}</div>
        ) : recentMessages.length > 0 ? (
          <div className="direct-message-list mailbox-message-list">
            {recentMessages.map((message) => {
              const sent = message.senderUserId === online.playerId;
              const otherId = sent ? message.receiverUserId : message.senderUserId;
              const otherNickname = sent ? message.receiverNickname : message.senderNickname;
              return (
                <div className="direct-message-row" key={message.id}>
                  <div>
                    <span>{sent ? t("보냄") : t("받음")} · {formatChatTime(message.createdAt)}</span>
                    <strong>{otherNickname}</strong>
                    <p>{message.body}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onMessageProfile({ id: otherId, nickname: otherNickname })}
                    aria-label={t("쪽지 답장")}
                    title={t("답장")}
                  >
                    <Send size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="compact-empty">{t("아직 주고받은 쪽지가 없습니다.")}</div>
        )}
      </section>
    </div>
  );
}

function LobbyChatPanel({ online }: { online: OnlineClient }) {
  const t = useKoText();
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
          <span className="section-label">{t("공용 채팅")}</span>
          <strong>Lobby Chat</strong>
        </div>
        <MessageCircle size={18} />
      </div>
      <ChatMessageList messages={online.lobbyChat} empty={t("아직 로비 메시지가 없습니다.")} showDate />
      <form className="chat-form" onSubmit={submit}>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={300}
          placeholder={online.authenticated ? t("로비에 메시지 보내기") : t("로그인이 필요합니다")}
          disabled={!online.authenticated}
        />
        <button disabled={!online.authenticated || !draft.trim()} aria-label={t("로비 채팅 보내기")}>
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
  const t = useKoText();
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
        {t("1대1 채팅")}
      </div>
      <ChatMessageList messages={room.chat ?? []} empty={t("상대와 첫 메시지를 나눠보세요.")} compact />
      <form className="chat-form" onSubmit={submit}>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          maxLength={300}
          placeholder={
            room.role === "spectator"
              ? t("관전 중에는 1대1 채팅 제한")
              : disabled
                ? t("대국 중에만 채팅 가능")
                : t("상대에게 메시지 보내기")
          }
          disabled={disabled}
        />
        <button disabled={disabled || !draft.trim()} aria-label={t("대국 채팅 보내기")}>
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}

function SpectatorPanel({ room }: { room: OnlineRoom }) {
  const locale = useLocale();
  const t = useKoText();
  const spectators = room.spectators ?? [];
  return (
    <div className="spectator-panel">
      <div
        className="spectator-count-badge"
        tabIndex={0}
        aria-label={
          locale === "en"
            ? `${room.spectatorCount ?? spectators.length} spectators`
            : `${room.spectatorCount ?? spectators.length}명 관전 중`
        }
      >
        <Eye size={16} />
        <span>{locale === "en" ? `Spectators ${room.spectatorCount ?? spectators.length}` : `관전 ${room.spectatorCount ?? spectators.length}명`}</span>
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
            <strong>{t("관전 중인 유저 없음")}</strong>
            <span>{t("일반전만 관전 인원이 표시됩니다.")}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function MatchPlayersPanel({ room }: { room: OnlineRoom }) {
  const locale = useLocale();
  const t = useKoText();
  return (
    <div className="match-side-panel" aria-label={t("색상별 플레이어 정보")}>
      {(["black", "white"] as PlayerColor[]).map((color) => {
        const player = room.players[color];
        const label = room.category === "chess" ? translateKo(locale, color === "black" ? "블랙" : "화이트") : formatPlayerLabel(color, locale);
        return (
          <div
            className={["side-player-row", color, getProfileFrameClass(player?.cosmetics.profileFrame)].filter(Boolean).join(" ")}
            key={color}
          >
            <span className="side-stone" aria-hidden="true" />
            <div>
              <span>{label}</span>
              <strong>{player?.name ?? t("대기 중")}</strong>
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
  seasons,
  selectedSeasonId,
  selectedSeason,
  currentEntry,
  onSeasonChange,
  onOpenProfile,
}: {
  category: GameCategory;
  leaderboard: LeaderboardEntry[];
  currentTier: Tier;
  cutlines: Cutline[];
  distribution: DistributionRow[];
  hasServerRanking: boolean;
  seasons: RankSeason[];
  selectedSeasonId: string | null;
  selectedSeason: RankSeason | null;
  currentEntry: LeaderboardEntry;
  onSeasonChange: (seasonId: string) => void;
  onOpenProfile: (profileId: string) => void;
}) {
  const locale = useLocale();
  const text = useUiText();
  const visibleLeaderboard = leaderboard.some((entry) => entry.id === currentEntry.id)
    ? leaderboard
    : currentEntry.id !== "guest"
      ? [...leaderboard, currentEntry].sort((a, b) => a.rank - b.rank)
      : leaderboard;

  return (
    <section className="leaderboard-panel">
      <div className="leaderboard-title">
        <div>
          <span className="section-label">{text.leaderboard.section}</span>
          <strong>{getCategoryLadderLabel(category, locale)}</strong>
        </div>
        <span className="live-pill" aria-label={text.leaderboard.liveLabel} title={text.leaderboard.liveLabel} />
      </div>
      {seasons.length > 0 && (
        <div className="season-toolbar">
          <SeasonPicker
            seasons={seasons}
            selectedSeasonId={selectedSeasonId}
            selectedSeason={selectedSeason}
            onSeasonChange={onSeasonChange}
          />
        </div>
      )}
      {hasServerRanking ? (
        <div className="leaderboard-list">
          {visibleLeaderboard.slice(0, 101).map((entry) => (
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
              <div className="leaderboard-season-record" aria-label={text.leaderboard.seasonRecord}>
                <span><strong>{entry.wins}</strong>{text.records.wins}</span>
                <span><strong>{entry.draws}</strong>{text.records.draws}</span>
                <span><strong>{entry.losses}</strong>{text.records.losses}</span>
              </div>
              <div className="leaderboard-lp">
                <em>{entry.rp} {POINT_LABEL}</em>
                <span
                  className={`presence-pill ${entry.online ? "online" : "offline"}`}
                  aria-label={entry.online ? text.leaderboard.online : text.leaderboard.offline}
                  title={entry.online ? text.leaderboard.online : text.leaderboard.offline}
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
          <strong>{text.leaderboard.emptyTitle}</strong>
          <span>{text.leaderboard.emptyCopy}</span>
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

function SeasonPicker({
  seasons,
  selectedSeasonId,
  selectedSeason,
  onSeasonChange,
}: {
  seasons: RankSeason[];
  selectedSeasonId: string | null;
  selectedSeason: RankSeason | null;
  onSeasonChange: (seasonId: string) => void;
}) {
  const locale = useLocale();
  const text = useUiText();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const activeSeason =
    selectedSeason ??
    seasons.find((season) => season.id === selectedSeasonId) ??
    seasons[0] ??
    null;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!pickerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!activeSeason) {
    return null;
  }

  return (
    <div className="season-picker" ref={pickerRef}>
      <button
        type="button"
        className="season-picker-trigger"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
      >
        <span>{text.leaderboard.season}</span>
        <strong>{getSeasonDisplayName(activeSeason, locale)}</strong>
        <ChevronDown size={15} />
      </button>
      <em>{formatSeasonRemaining(activeSeason, now, locale)}</em>
      {open && (
        <div className="season-picker-popover" role="menu">
          {seasons.map((season) => (
            <button
              type="button"
              className={season.id === activeSeason.id ? "active" : ""}
              key={season.id}
              onClick={() => {
                onSeasonChange(season.id);
                setOpen(false);
              }}
            >
              <strong>{getSeasonDisplayName(season, locale)}</strong>
              <span>{formatSeasonRemaining(season, now, locale)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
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
  const text = useUiText();
  return (
    <div className="rank-system-panel">
      <section className="rank-system-section">
        <div className="mini-title">{text.leaderboard.cutline}</div>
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
      </section>
      <section className="rank-system-section">
        <div className="mini-title">{text.leaderboard.distribution}</div>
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
                  <div style={{ width: `${row.count > 0 ? Math.max(5, (row.count / maxCount) * 100) : 0}%` }} />
                </div>
                <strong>{row.count}</strong>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function RulePanel({ category }: { category: GameCategory }) {
  const locale = useLocale();
  const text = useUiText();
  const rules = text.rules[category];
  return (
    <section className="rule-panel lobby-card">
      <div className="panel-heading">
        <div>
          <span className="section-label">{text.rules.section}</span>
          <strong>{getCategoryRuleLabel(category, locale)}</strong>
        </div>
      </div>
      <ul>
        {rules.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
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
  const locale = useLocale();
  const t = useKoText();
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
  const localizedResultView = resultView ? localizeMatchResult(resultView, locale) : null;
  const isAiMatch = !isOnline && mode === "ai" && Boolean(aiMatch);
  const aiSide = isAiMatch ? getOppositeColor(playerSide) : null;
  const isAiTurn = Boolean(aiSide && turnView === aiSide && !resultView);
  const isSpectator = isOnline && onlineRoom.role === "spectator";
  const onlinePlayerColor = getOnlinePlayerColor(onlineRoom, online.playerId);
  const isMyOnlineTurn = isOnline && Boolean(onlinePlayerColor) && onlineRoom.turn === onlinePlayerColor && !resultView;
  const remainingSeconds = useTurnTimer(
    isOnline && !resultView ? onlineRoom.turnExpiresAt : null,
    isOnline ? onlineRoom.clock : null,
  );
  const aiStartedAt = aiMatch ? new Date(aiMatch.startedAt).toISOString() : null;
  const elapsedSeconds = useElapsedMatchSeconds(
    isOnline && !resultView ? onlineRoom.createdAt : isAiMatch && !resultView ? aiStartedAt : null,
    isOnline ? onlineRoom.clock : null,
  );
  const lastGomokuMove = movesView.at(-1) ?? null;
  const boardCosmeticClass = getBoardCosmeticClass(
    isOnline ? onlineRoom.boardSkin : online.shop?.equipped.boardSkin,
  );
  const localStoneCosmeticClass = getStoneCosmeticClass(online.shop?.equipped.stoneSkin);
  const blackStoneCosmeticClass = isOnline
    ? getStoneCosmeticClass(onlineRoom.players.black?.cosmetics.stoneSkin)
    : "";
  const whiteStoneCosmeticClass = isOnline
    ? getStoneCosmeticClass(onlineRoom.players.white?.cosmetics.stoneSkin)
    : "";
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
    setResult(createResignationResult(winner, turn, locale));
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
      <section className="board-stage" aria-label={locale === "en" ? "Gomoku board" : "오목 보드"}>
        <div className={["wood-frame", boardCosmeticClass, !isOnline ? localStoneCosmeticClass : ""].filter(Boolean).join(" ")}>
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
                      stone === "black" ? blackStoneCosmeticClass : stone === "white" ? whiteStoneCosmeticClass : "",
                      isForbidden ? "forbidden" : "",
                      isLastMove ? "last-move" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    key={`${row}-${col}`}
                    onClick={() => playMove(row, col)}
                    title={isForbidden ? forbiddenMap.get(`${row}-${col}`) : `${row + 1}, ${col + 1}`}
                    aria-label={locale === "en" ? `Gomoku row ${row + 1}, column ${col + 1}` : `오목 ${row + 1}행 ${col + 1}열`}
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

      <aside className="match-console" aria-label={locale === "en" ? "Gomoku match information" : "오목 대국 정보"}>
        <StatusBlock
          title={localizedResultView ? localizedResultView.title : formatPlayerTurnTitle(turnView, locale)}
          detail={
            localizedResultView
              ? localizedResultView.detail
              : isSpectator
                ? t("관전 중 · 착수와 1대1 채팅은 제한됩니다.")
              : isAiMatch && aiMatch
                ? `${formatSideStatus(playerSide, isAiTurn ? t("AI가 수를 고르는 중") : t("내 차례"), locale)} · ${getAiDifficultyDisplay(aiMatch.difficulty, locale)}`
              : isOnline
                ? formatSideStatus(onlinePlayerColor ?? playerSide, isMyOnlineTurn ? t("내 차례") : t("상대 차례"), locale)
                : mode === "ranked"
                ? formatRankedSideStatus(playerSide, locale)
                : t("일반 대국은 랭크 변동 없이 진행됩니다.")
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
              {t("로비로 돌아가기")}
            </button>
          ) : isSpectator ? (
            <button onClick={online.leaveRoom}>
              <DoorOpen size={18} />
              {t("관전 나가기")}
            </button>
          ) : (
            <>
              {isOnline && onlineRoom && !isSpectator && <DrawOfferControls room={onlineRoom} online={online} />}
              <button onClick={resignGame} disabled={isSpectator || (isAiMatch && isAiTurn)}>
                <Flag size={18} />
                {t("기권")}
              </button>
            </>
          )}
        </div>
        <div className="history-panel">
          <div className="panel-title">
            <History size={17} />
            {t("수순")}
          </div>
          <div className="move-list">
            {movesView.length === 0 ? (
              <span className="empty-history">{t("첫 수를 기다리는 중")}</span>
            ) : (
              movesView
                .slice()
                .reverse()
                .slice(0, 12)
                .map((move) => (
                  <div key={move.number} className="history-row">
                    <span>{move.number}</span>
                    <strong>{formatPlayerLabel(move.color, locale)}</strong>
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
  const locale = useLocale();
  const t = useKoText();
  const gameCategory = onlineRoom?.category ?? aiMatch?.category ?? "baduk";
  const isFullGo = gameCategory === "go";
  const [board, setBoard] = useState<Stone[][]>(() => isFullGo ? createGoBoard() : createEmptyBadukBoard());
  const [turn, setTurn] = useState<PlayerColor>("black");
  const [moves, setMoves] = useState<GomokuMove[]>([]);
  const [localBadukState, setLocalBadukState] = useState<BadukRoomState>(() => createLocalBadukState());
  const [localGoState, setLocalGoState] = useState<GoState>(() => createGoState());
  const [pendingGoMove, setPendingGoMove] = useState<BoardPoint | null>(null);
  const [result, setResult] = useState<MatchResult | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [rankCommitted, setRankCommitted] = useState(false);
  const isOnline = onlineRoom?.category === "baduk" || onlineRoom?.category === "go";
  const boardView = isOnline ? onlineRoom.board ?? (isFullGo ? createGoBoard() : createEmptyBadukBoard()) : board;
  const turnView = isOnline ? onlineRoom.turn ?? "black" : turn;
  const movesView = isOnline ? onlineRoom.moves ?? [] : moves;
  const resultView = isOnline ? onlineRoom.result ?? null : result;
  const localizedResultView = resultView ? localizeMatchResult(resultView, locale) : null;
  const goState = isOnline ? onlineRoom.go ?? localGoState : localGoState;
  const badukState = isFullGo ? goState : isOnline ? onlineRoom?.baduk ?? createLocalBadukState() : localBadukState;
  const scoring = isFullGo ? goState.scoring : null;
  const isScoring = isFullGo && goState.phase === "scoring" && !resultView;
  const isAiMatch = !isOnline && mode === "ai" && Boolean(aiMatch);
  const aiSide = isAiMatch ? getOppositeColor(playerSide) : null;
  const isAiTurn = Boolean(aiSide && turnView === aiSide && !resultView && !isScoring);
  const isSpectator = isOnline && onlineRoom.role === "spectator";
  const onlinePlayerColor = getOnlinePlayerColor(onlineRoom, online.playerId);
  const isMyOnlineTurn = isOnline && Boolean(onlinePlayerColor) && onlineRoom.turn === onlinePlayerColor && !resultView;
  const remainingSeconds = useTurnTimer(
    isOnline && !resultView ? onlineRoom.turnExpiresAt : null,
    isOnline ? onlineRoom.clock : null,
  );
  const aiStartedAt = aiMatch ? new Date(aiMatch.startedAt).toISOString() : null;
  const elapsedSeconds = useElapsedMatchSeconds(
    isOnline && !resultView ? onlineRoom.createdAt : isAiMatch && !resultView ? aiStartedAt : null,
    isOnline ? onlineRoom.clock : null,
  );
  const lastBoardMove = movesView.filter((move) => !move.pass).at(-1) ?? null;
  const boardCosmeticClass = getBoardCosmeticClass(
    isOnline ? onlineRoom.boardSkin : online.shop?.equipped.boardSkin,
  );
  const localStoneCosmeticClass = getStoneCosmeticClass(online.shop?.equipped.stoneSkin);
  const blackStoneCosmeticClass = isOnline
    ? getStoneCosmeticClass(onlineRoom.players.black?.cosmetics.stoneSkin)
    : "";
  const whiteStoneCosmeticClass = isOnline
    ? getStoneCosmeticClass(onlineRoom.players.white?.cosmetics.stoneSkin)
    : "";
  const previousOnlineMoveCountRef = useRef<number | null>(null);
  useMatchEndSound(resultView, playerSide, onlineRoom?.id ?? aiMatch?.id ?? "local-baduk");

  useEffect(() => {
    setPendingGoMove(null);
  }, [movesView.length, turnView, isScoring, resultView]);

  useEffect(() => {
    if (!isOnline && mode === "ranked" && resultView && !rankCommitted) {
      onRankedResult(resultView.winner);
      setRankCommitted(true);
    }
  }, [isOnline, mode, onRankedResult, rankCommitted, resultView]);

  useEffect(() => {
    if (!isAiMatch || !aiMatch || !aiSide || result || turn !== aiSide || isScoring) {
      return;
    }

    let worker: Worker | null = null;
    let cancelled = false;
    let completed = false;
    let watchdog: number | undefined;
    function commitAiMove(move: BoardPoint | { pass: true } | null) {
      if (cancelled || completed || !aiSide) return;
      completed = true;
      window.clearTimeout(watchdog);
      worker?.terminate();
      if (!move || "pass" in move) commitLocalBadukPass(aiSide);
      else commitLocalBadukMove(move.row, move.col, aiSide);
    }
    function recoverWorker() {
      if (cancelled || completed || !aiSide) return;
      for (let row = 0; row < board.length; row += 1) {
        for (let col = 0; col < board.length; col += 1) {
          if (applyGoMove(board, localGoState, aiSide, row, col).ok) {
            commitAiMove({ row, col });
            return;
          }
        }
      }
      commitAiMove({ pass: true });
    }
    const timer = window.setTimeout(() => {
      if (isFullGo) {
        try {
          worker = new Worker(new URL("./go-ai.worker.ts", import.meta.url), { type: "module" });
          worker.onmessage = (event: MessageEvent<BoardPoint | { pass: true }>) => commitAiMove(event.data);
          worker.onerror = recoverWorker;
          watchdog = window.setTimeout(recoverWorker, 8000);
          worker.postMessage({ board, state: localGoState, color: aiSide, difficulty: aiMatch.difficulty, moveCount: moves.length });
        } catch {
          recoverWorker();
        }
      } else {
        commitAiMove(chooseBadukAiMove(board, localBadukState, aiSide, aiMatch.difficulty, moves.length));
      }
    }, getAiMoveDelay(aiMatch.difficulty));

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearTimeout(watchdog);
      worker?.terminate();
    };
  }, [aiMatch, aiSide, board, isAiMatch, isFullGo, isScoring, localGoState, localBadukState, moves.length, result, turn]);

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
    if (isScoring) {
      if (!isSpectator && boardView[row][col]) handleScoreAction("toggleDead", row, col);
      return;
    }
    if (isFullGo && (window.innerWidth <= 700 || window.matchMedia("(pointer: coarse)").matches)) {
      if (!resultView && !isAiTurn && !isSpectator && (!isOnline || isMyOnlineTurn) && !boardView[row][col]) {
        setPendingGoMove({ row, col });
      }
      return;
    }
    placeMove(row, col);
  }

  function placeMove(row: number, col: number) {
    if (isScoring || isSpectator) return;
    setPendingGoMove(null);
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
    if (isScoring) return;
    setPendingGoMove(null);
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

    if (isFullGo) {
      const applied = applyGoMove(board, localGoState, color, row, col);
      if (!applied.ok) {
        setWarning(t(applied.message));
        return;
      }
      setBoard(applied.board);
      setMoves([...moves, { row, col, color, number: moves.length + 1, captures: applied.captures }]);
      setLocalGoState(applied.state);
      setWarning(null);
      setTurn(getOppositeColor(color));
      playTableMoveSound();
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

    if (isFullGo) {
      const applied = passGoTurn(board, localGoState, color);
      if (!applied.ok) return;
      const next = applied.state;
      if (next.scoring && aiSide) next.scoring.accepted[aiSide] = true;
      setLocalGoState(next);
      setMoves([...moves, { color, number: moves.length + 1, pass: true }]);
      setTurn(getOppositeColor(color));
      setWarning(null);
      playTableMoveSound();
      return;
    }
    const nextPassCount = localBadukState.passCount + 1;
    setMoves([...moves, { color, number: moves.length + 1, pass: true }]);
    setLocalBadukState({ ...localBadukState, passCount: nextPassCount, previousBoardKey: null });
    playTableMoveSound();

    if (nextPassCount >= 2) {
      setResult(evaluateBadukResult(board));
      return;
    }

    setTurn(getOppositeColor(color));
  }

  function handleScoreAction(action: "toggleDead" | "accept" | "resume", row?: number, col?: number) {
    if (!isScoring || !scoring || isSpectator) return;
    if (isOnline) {
      online.updateGoScoring(action, scoring.revision, row, col);
      return;
    }
    const applied = updateGoScoring(board, localGoState, playerSide, action, scoring.revision, row, col);
    if (!applied.ok) {
      setWarning(t(applied.message));
      return;
    }
    const next = applied.state;
    if (next.scoring && aiSide) next.scoring.accepted[aiSide] = true;
    setLocalGoState(next);
    setWarning(null);
    if (action === "resume") setTurn(next.resumeColor);
    else if (next.scoring?.accepted.black && next.scoring.accepted.white) {
      setResult(evaluateGoResult(board, next.scoring.deadStones));
    }
  }

  return (
    <div className={`game-layout baduk-layout${isFullGo ? " standard-go-layout" : ""}`}>
      <section className="board-stage" aria-label={locale === "en" ? isFullGo ? "Go board" : "Mini Go board" : isFullGo ? "바둑 보드" : "미니 바둑 보드"}>
        <div className={["wood-frame baduk-frame", boardCosmeticClass, !isOnline ? localStoneCosmeticClass : ""].filter(Boolean).join(" ")}>
          <div className={`baduk-board${isFullGo ? " standard-go-board" : ""}`}>
            {boardView.map((rowCells, row) =>
              rowCells.map((stone, col) => {
                const isLastMove = Boolean(stone && lastBoardMove?.row === row && lastBoardMove?.col === col
                  && lastBoardMove.color === stone);
                const star = isFullGo ? [3, 9, 15].includes(row) && [3, 9, 15].includes(col) : isBadukStarPoint(row, col);
                const dead = Boolean(scoring?.deadStones.some((point) => point.row === row && point.col === col));
                const territory = isScoring && scoring ? scoring.score.ownership[row]?.[col] : null;
                const pending = pendingGoMove?.row === row && pendingGoMove?.col === col;
                return (
                  <button
                    className={[
                      "baduk-cell",
                      star ? "star" : "",
                      row === 0 ? "edge-top" : row === boardView.length - 1 ? "edge-bottom" : "",
                      col === 0 ? "edge-left" : col === boardView.length - 1 ? "edge-right" : "",
                      stone ? `occupied ${stone}` : "",
                      dead ? "dead-stone" : "",
                      pending ? `pending-stone ${turnView}` : "",
                      stone === "black" ? blackStoneCosmeticClass : stone === "white" ? whiteStoneCosmeticClass : "",
                      isLastMove ? "last-move" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    key={`${row}-${col}`}
                    onClick={() => playMove(row, col)}
                    title={`${row + 1}, ${col + 1}`}
                    aria-label={locale === "en" ? `${isFullGo ? "Go" : "Mini Go"} row ${row + 1}, column ${col + 1}${dead ? ", dead group" : ""}` : `${isFullGo ? "바둑" : "미니 바둑"} ${row + 1}행 ${col + 1}열${dead ? ", 사석" : ""}`}
                    aria-pressed={isScoring && stone ? dead : undefined}
                    aria-disabled={Boolean(resultView || isSpectator || (!isScoring && (isOnline ? !isMyOnlineTurn : isAiTurn)))}
                  >
                    {(stone || pending) && <span className="stone-piece" />}
                    {isLastMove && !isScoring && <span className="last-move-dot" aria-hidden="true" />}
                    {!stone && !pending && star && <span className="star-dot" />}
                    {isScoring && territory && (!stone || dead) && <span className={`territory-marker ${territory}`} aria-hidden="true" />}
                    {dead && <X className="dead-stone-mark" aria-hidden="true" />}
                  </button>
                );
              }),
            )}
          </div>
        </div>
        {pendingGoMove && !isScoring && !resultView && (
          <div className="go-move-confirm" role="group" aria-label={locale === "en" ? "Confirm move" : "착수 확정"}>
            <strong>{formatBoardMovePoint({ ...pendingGoMove, color: turnView, number: movesView.length + 1 })}</strong>
            <button type="button" onClick={() => placeMove(pendingGoMove.row, pendingGoMove.col)}>
              <Check size={17} />{locale === "en" ? "Place Stone" : "착수"}
            </button>
            <button type="button" onClick={() => setPendingGoMove(null)} aria-label={locale === "en" ? "Cancel move" : "착수 취소"} title={locale === "en" ? "Cancel move" : "착수 취소"}>
              <X size={17} />
            </button>
          </div>
        )}
        {warning && (
          <div className="toast-alert" role="status">
            <Info size={18} />
            {warning}
          </div>
        )}
      </section>

      <aside className="match-console" aria-label={locale === "en" ? isFullGo ? "Go match information" : "Mini Go match information" : "바둑 대국 정보"}>
        <StatusBlock
          title={localizedResultView ? localizedResultView.title : isScoring ? locale === "en" ? "Score Review" : "계가 확인" : formatPlayerTurnTitle(turnView, locale)}
          detail={
            localizedResultView
              ? localizedResultView.detail
              : isScoring
                ? locale === "en" ? "Chinese area scoring · White +7.5" : "중국식 면적 계가 · 백 덤 7.5집"
              : isSpectator
                ? t("관전 중 · 착수와 1대1 채팅은 제한됩니다.")
              : isAiMatch && aiMatch
                ? `${formatSideStatus(playerSide, isAiTurn ? t("AI가 수를 고르는 중") : t("내 차례"), locale)} · ${getAiDifficultyDisplay(aiMatch.difficulty, locale)}`
              : isOnline
                ? formatSideStatus(onlinePlayerColor ?? playerSide, isMyOnlineTurn ? t("내 차례") : t("상대 차례"), locale)
                : mode === "ranked"
                  ? formatRankedSideStatus(playerSide, locale)
                  : t("일반 대국은 랭크 변화 없이 진행됩니다.")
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
            <span>{t("포획")}</span>
            <strong>
              {isFullGo ? (
                <>
                  <span className="go-capture-count">{formatPlayerLabel("black", locale)} {badukState.captures.black}</span>
                  {" · "}
                  <span className="go-capture-count">{formatPlayerLabel("white", locale)} {badukState.captures.white}</span>
                </>
              ) : locale === "en"
                ? `Black ${badukState.captures.black} · White ${badukState.captures.white}`
                : `흑 ${badukState.captures.black} · 백 ${badukState.captures.white}`}
            </strong>
          </div>
          <div>
            <span>{t("덤")}</span>
            <strong>{locale === "en" ? `White ${badukState.komi} points` : `백 ${badukState.komi}집`}</strong>
          </div>
          <div>
            <span>{t("패스")}</span>
            <strong>{badukState.passCount}/2</strong>
          </div>
        </div>
        {isScoring && scoring && (
          <section className="go-scoring-panel" aria-label={locale === "en" ? "Score agreement" : "계가 동의"}>
            <div className="go-score-total">
              <span>{formatPlayerLabel("black", locale)} <strong>{scoring.score.black.toFixed(1)}</strong></span>
              <span>{formatPlayerLabel("white", locale)} <strong>{scoring.score.white.toFixed(1)}</strong></span>
            </div>
            <div className="go-score-confirmations" role="status">
              {(["black", "white"] as const).map((color) => (
                <span key={color} className={scoring.accepted[color] ? "accepted" : ""}>
                  {scoring.accepted[color] ? <Check size={15} /> : <Clock size={15} />}
                  {formatPlayerLabel(color, locale)} {scoring.accepted[color] ? locale === "en" ? "confirmed" : "동의" : locale === "en" ? "pending" : "확인 중"}
                </span>
              ))}
            </div>
            {isOnline && <span className="go-review-clock-owner">{locale === "en" ? `${formatPlayerLabel(turnView, locale)} confirmation clock` : `${formatPlayerLabel(turnView, locale)} 계가 확인 시간`}</span>}
            {!isSpectator && (
              <div className="console-actions">
                <button type="button" onClick={() => handleScoreAction("accept")} disabled={scoring.accepted[onlinePlayerColor ?? playerSide]}>
                  <Check size={17} />{locale === "en" ? "Confirm Score" : "계가 동의"}
                </button>
                <button type="button" onClick={() => handleScoreAction("resume")}>
                  <Swords size={17} />{locale === "en" ? "Resume Play" : "대국 재개"}
                </button>
              </div>
            )}
          </section>
        )}
        <div className="console-actions">
          {resultView ? (
            <button onClick={isOnline ? online.leaveRoom : onReturnToLobby ?? (() => setResult(null))}>
              <DoorOpen size={18} />
              {t("로비로 돌아가기")}
            </button>
          ) : isSpectator ? (
            <button onClick={online.leaveRoom}>
              <DoorOpen size={18} />
              {t("관전 나가기")}
            </button>
          ) : (
            <>
              {isOnline && onlineRoom && !isSpectator && !isScoring && <DrawOfferControls room={onlineRoom} online={online} />}
              <button onClick={passTurn} disabled={isScoring || (isOnline ? !isMyOnlineTurn : isAiTurn)}>
                <Check size={18} />
                {t("패스")}
              </button>
              <button
                onClick={
                  isOnline
                    ? online.resign
                    : () =>
                        setResult(createResignationResult(getOppositeColor(playerSide), playerSide, locale))
                }
                disabled={isSpectator || (isAiMatch && isAiTurn)}
              >
                <Flag size={18} />
                {t("기권")}
              </button>
            </>
          )}
        </div>
        <div className="history-panel">
          <div className="panel-title">
            <History size={17} />
            {t("수순")}
          </div>
          <div className="move-list">
            {movesView.length === 0 ? (
              <span className="empty-history">{t("첫 수를 기다리는 중")}</span>
            ) : (
              movesView
                .slice()
                .reverse()
                .slice(0, 14)
                .map((move) => (
                  <div key={move.number} className="history-row">
                    <span>{move.number}</span>
                    <strong>{formatPlayerLabel(move.color, locale)}</strong>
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
  const locale = useLocale();
  const t = useKoText();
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
  const localizedResultView = resultView ? localizeMatchResult(resultView, locale) : null;
  const isAiMatch = !isOnline && mode === "ai" && Boolean(aiMatch);
  const aiSide = isAiMatch ? getOppositeColor(playerSide) : null;
  const aiChessColor: Color | null = aiSide === "white" ? "w" : aiSide === "black" ? "b" : null;
  const humanChessColor: Color = playerSide === "white" ? "w" : "b";
  const isAiTurn = Boolean(aiChessColor && displayGame.turn() === aiChessColor && !resultView);
  const isSpectator = isOnline && onlineRoom.role === "spectator";
  const onlinePlayerColor = getOnlinePlayerColor(onlineRoom, online.playerId);
  const onlineChessColor: Color | null = onlinePlayerColor === "white" ? "w" : onlinePlayerColor === "black" ? "b" : null;
  const isMyOnlineTurn = isOnline && Boolean(onlinePlayerColor) && onlineRoom.turn === onlinePlayerColor && !resultView;
  const boardPerspective: PlayerColor = isOnline ? onlinePlayerColor ?? "white" : playerSide;
  const isBoardFlipped = boardPerspective === "black";
  const boardCosmeticClass = getBoardCosmeticClass(
    isOnline ? onlineRoom.boardSkin : online.shop?.equipped.boardSkin,
  );
  const localPieceCosmeticClass = getPieceCosmeticClass(online.shop?.equipped.pieceSkin);
  const blackPieceCosmeticClass = isOnline
    ? getPieceCosmeticClass(onlineRoom.players.black?.cosmetics.pieceSkin)
    : "";
  const whitePieceCosmeticClass = isOnline
    ? getPieceCosmeticClass(onlineRoom.players.white?.cosmetics.pieceSkin)
    : "";
  const remainingSeconds = useTurnTimer(
    isOnline && !resultView ? onlineRoom.turnExpiresAt : null,
    isOnline ? onlineRoom.clock : null,
  );
  const aiStartedAt = aiMatch ? new Date(aiMatch.startedAt).toISOString() : null;
  const elapsedSeconds = useElapsedMatchSeconds(
    isOnline && !resultView ? onlineRoom.createdAt : isAiMatch && !resultView ? aiStartedAt : null,
    isOnline ? onlineRoom.clock : null,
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
    setResult(createResignationResult(winner, resigning, locale));
  }

  function handleSquareClick(square: Square) {
    if (resultView || pendingPromotion || isAiTurn) {
      return;
    }

    const piece = displayGame.get(square);
    const turnColor = displayGame.turn();
    const myColor = onlineChessColor;

    if (!selected) {
      if (
        piece?.color === turnColor &&
        (!isOnline
          ? !isAiMatch || piece.color === humanChessColor
          : Boolean(myColor) && isMyOnlineTurn && piece.color === myColor)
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
          : Boolean(myColor) && isMyOnlineTurn && piece.color === myColor)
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
      <section className="board-stage" aria-label={locale === "en" ? "Chess board" : "체스 보드"}>
        <div className={["wood-frame chess-frame", boardCosmeticClass, !isOnline ? localPieceCosmeticClass : ""].filter(Boolean).join(" ")}>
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
                    aria-label={locale === "en" ? `Chess ${square}` : `체스 ${square}`}
                  >
                    {piece && (
                      <span
                        className={[
                          "chess-piece",
                          piece.color === "w" ? "white" : "black",
                          piece.color === "w" ? whitePieceCosmeticClass : blackPieceCosmeticClass,
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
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
          <div className="promotion-popover" role="dialog" aria-label={t("프로모션 선택")}>
            {(["q", "r", "b", "n"] as PieceSymbol[]).map((piece) => (
              <button key={piece} onClick={() => finishPromotion(piece)}>
                <span>{CHESS_GLYPHS[pendingPromotion.color][piece]}</span>
                {PIECE_NAMES[piece]}
              </button>
            ))}
          </div>
        )}
      </section>

      <aside className="match-console" aria-label={locale === "en" ? "Chess match information" : "체스 대국 정보"}>
        <StatusBlock
          title={localizedResultView ? localizedResultView.title : formatChessTurnTitle(displayGame.turn(), locale)}
          detail={
            localizedResultView
              ? localizedResultView.detail
              : isSpectator
                ? t("관전 중 · 착수와 1대1 채팅은 제한됩니다.")
              : isAiMatch && aiMatch
                ? `${formatSideStatus(playerSide, isAiTurn ? t("AI가 수를 고르는 중") : t("내 차례"), locale)} · ${getAiDifficultyDisplay(aiMatch.difficulty, locale)}`
              : displayGame.isCheck()
                ? t("체크 상태입니다.")
                : isOnline
                  ? formatSideStatus(onlinePlayerColor ?? playerSide, isMyOnlineTurn ? t("내 차례") : t("상대 차례"), locale)
                : mode === "ranked"
                  ? formatRankedSideStatus(playerSide, locale)
                  : t("일반 대국은 랭크 변동 없이 진행됩니다.")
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
              {t("로비로 돌아가기")}
            </button>
          ) : isSpectator ? (
            <button onClick={online.leaveRoom}>
              <DoorOpen size={18} />
              {t("관전 나가기")}
            </button>
          ) : (
            <>
              {isOnline && onlineRoom && !isSpectator && <DrawOfferControls room={onlineRoom} online={online} />}
              <button onClick={resignGame} disabled={isSpectator || (isAiMatch && isAiTurn)}>
                <Flag size={18} />
                {t("기권")}
              </button>
            </>
          )}
        </div>
        <div className="captured-panel">
          <div>
            <span>{t("화이트가 잡은 기물")}</span>
            <strong>{captured.w.join(" ") || t("없음")}</strong>
          </div>
          <div>
            <span>{t("블랙이 잡은 기물")}</span>
            <strong>{captured.b.join(" ") || t("없음")}</strong>
          </div>
        </div>
        <div className="history-panel">
          <div className="panel-title">
            <History size={17} />
            {t("기보")}
          </div>
          <div className="move-list">
            {moveHistory.length === 0 ? (
              <span className="empty-history">{t("첫 수를 기다리는 중")}</span>
            ) : (
              moveHistory
                .slice()
                .reverse()
                .slice(0, 12)
                .map((move, index) => (
                  <div key={`${move.lan}-${index}`} className="history-row">
                    <span>{moveHistory.length - index}</span>
                    <strong>{formatChessTurnLabel(move.color, locale)}</strong>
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
  const locale = useLocale();
  const t = useKoText();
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

  const localizedResult = localizeMatchResult(result, locale);
  const outcome = isSpectator ? "draw" : rankResult?.outcome ?? getPlayerOutcome(result, playerSide);
  const Icon = outcome === "win" ? Trophy : outcome === "loss" ? Flag : Medal;
  const title = isSpectator ? t("대국 종료") : outcome === "win" ? t("승리") : outcome === "loss" ? t("패배") : t("무승부");
  const pointText = getMatchPointText(mode, rankResult, locale);

  return (
    <div className="notice-modal-backdrop result-modal-backdrop" role="dialog" aria-modal="true">
      <section className={`match-end-notice ${outcome}`}>
        <div className="match-end-icon">
          <Icon size={22} />
        </div>
        <div>
          <span>{mode === "ranked" ? t("랭크 대국 결과") : mode === "ai" ? t("AI 대국 결과") : t("일반 대국 결과")}</span>
          <strong>{title}</strong>
          <p className="match-end-detail">{localizedResult.detail}</p>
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
            {rankResult.placementCompleted ? (locale === "en" ? "Placement complete · " : "배치 완료 · ") : ""}
            {rankResult.previousLp} → {rankResult.lp} {POINT_LABEL}
          </em>
        )}
        <div className="match-end-actions">
          <button className="secondary" onClick={() => setDismissedKey(resultKey)}>
            <Check size={16} />
            {t("계속 보기")}
          </button>
          {onReturnToLobby && (
            <button onClick={onReturnToLobby}>
              <DoorOpen size={16} />
              {t("로비로 돌아가기")}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

function ReconnectNoticeModal({ deadlineAt }: { deadlineAt: string }) {
  const locale = useLocale();
  const t = useKoText();
  const remainingSeconds = useTurnTimer(deadlineAt) ?? 0;

  return (
    <div className="notice-modal-backdrop reconnect-modal-backdrop" role="dialog" aria-modal="true">
      <section className="reconnect-notice-card">
        <div className="reconnect-icon">
          <Wifi size={24} />
        </div>
        <div>
          <span>{t("재접속 중")}</span>
          <strong>{t("대국을 복구하고 있습니다")}</strong>
          <p>{t("일시적으로 연결이 끊겼습니다. 대국 화면을 유지한 채 서버와 다시 연결을 시도합니다.")}</p>
        </div>
        <em>{locale === "en" ? `${remainingSeconds}s` : `${remainingSeconds}초`}</em>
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

function getMatchPointText(mode: MatchMode, rankResult?: RankResultNotice | null, locale: Locale = DEFAULT_LOCALE) {
  if (mode === "ai") {
    return locale === "en" ? "Practice does not affect records, LP, or coins." : "연습 대국은 전적, LP, 코인에 반영되지 않습니다.";
  }
  if (mode !== "ranked") {
    return translateKo(locale, "일반전은 LP 변동이 없습니다.");
  }
  if (!rankResult) {
    return translateKo(locale, "LP 정산 정보를 확인 중입니다.");
  }
  if (rankResult.placement && !rankResult.placement.complete) {
    return locale === "en"
      ? `Placement ${rankResult.placement.games}/${rankResult.placement.required} · ${rankResult.placement.remaining} games left`
      : `배치 평가 ${rankResult.placement.games}/${rankResult.placement.required} · ${rankResult.placement.remaining}게임 남음`;
  }
  if (rankResult.placementCompleted) {
    return locale === "en"
      ? `Placement complete · ${rankResult.lp} ${POINT_LABEL} confirmed`
      : `배치 완료 · ${rankResult.lp} ${POINT_LABEL} 확정`;
  }
  if (rankResult.lpDelta > 0) {
    return locale === "en" ? `${rankResult.lpDelta} ${POINT_LABEL} gained` : `${rankResult.lpDelta} ${POINT_LABEL} 획득`;
  }
  if (rankResult.lpDelta < 0) {
    return locale === "en" ? `${Math.abs(rankResult.lpDelta)} ${POINT_LABEL} lost` : `${Math.abs(rankResult.lpDelta)} ${POINT_LABEL} 감소`;
  }
  return locale === "en" ? `${POINT_LABEL} unchanged` : `${POINT_LABEL} 변동 없음`;
}

function TurnTimerBadge({
  seconds,
  isMine,
}: {
  seconds: number | null;
  isMine: boolean;
}) {
  const t = useKoText();
  const urgent = seconds !== null && seconds <= 10;
  return (
    <div className={`turn-timer ${urgent ? "urgent" : ""}`}>
      <Clock size={17} />
      <span>{isMine ? t("내 제한 시간") : t("상대 제한 시간")}</span>
      <strong>{seconds === null ? "--:--" : formatTurnSeconds(seconds)}</strong>
    </div>
  );
}

function MatchElapsedBadge({ seconds }: { seconds: number | null }) {
  const locale = useLocale();
  const t = useKoText();
  return (
    <div className="match-elapsed">
      <Clock size={17} />
      <span>{t("대국 진행 시간")}</span>
      <strong>{formatRoomElapsed(seconds ?? 0, locale)}</strong>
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
  const locale = useLocale();
  const t = useKoText();
  const offer = room.drawOffer ?? null;
  const isMine = offer?.fromUserId === online.playerId;

  if (!offer) {
    return (
      <button className="secondary" onClick={online.offerDraw}>
        <Medal size={18} />
        {t("무승부 제의")}
      </button>
    );
  }

  if (isMine) {
    return (
      <button className="secondary draw-offer-pending" onClick={online.cancelDrawOffer}>
        <Clock size={18} />
        {t("제의 취소")}
      </button>
    );
  }

  return (
    <div className="draw-offer-response" role="group" aria-label={t("무승부 제의 응답")}>
      <span>
        {locale === "en"
          ? `Draw offer from ${offer.fromName || formatPlayerLabel(offer.fromColor, locale)}`
          : `${offer.fromName || formatPlayer(offer.fromColor)}의 무승부 제의`}
      </span>
      <button onClick={() => online.respondDrawOffer(true)}>
        <Check size={16} />
        {t("수락")}
      </button>
      <button className="secondary" onClick={() => online.respondDrawOffer(false)}>
        <X size={16} />
        {t("거절")}
      </button>
    </div>
  );
}

function useOnlineClient(locale: Locale): OnlineClient {
  const localeRef = useRef(locale);
  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);
  const t = useCallback((text: string) => translateKo(localeRef.current, text), []);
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
  const [systemNotices, setSystemNotices] = useState<SystemNotice[]>([]);
  const [friendRequests, setFriendRequests] = useState<PublicProfile[]>([]);
  const [socialRevision, setSocialRevision] = useState(0);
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
    if (user?.onlineAccess === false && (payload as { type?: string })?.type !== "hello") {
      setError(t("온라인 기능은 운영자 승인 후 이용할 수 있습니다."));
      return false;
    }
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    setError(t("온라인 서버에 연결되어 있지 않습니다."));
    return false;
  }, [t, user?.onlineAccess]);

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
      setSystemNotices((current) => nextUser ? mergeSystemNotices(current, normalizeSystemNotices(payload.systemNotices)) : []);
    } catch {
      setAuthenticated(false);
      setUser(null);
      setPlayerNameState("Guest");
      setRankings(null);
      setShop(null);
      setFriendRequests([]);
      setSystemNotices([]);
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
      if (wsRef.current !== ws) {
        return;
      }
      setConnected(true);
      setError(null);
      ws.send(JSON.stringify({ type: "hello" }));
    };

    ws.onmessage = (event) => {
      if (wsRef.current !== ws) {
        return;
      }
      let message;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        setError(t("서버 메시지를 읽지 못했습니다."));
        return;
      }
      if (typeof message.authenticated === "boolean") {
        setAuthenticated(message.authenticated);
        if (!message.authenticated) {
          clearRoomReconnectTimer();
          setRoom(null);
          setUser(null);
          setRankings(null);
          setShop(null);
          setLobbyChat([]);
          setDirectMessages([]);
          setSystemNotices([]);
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
      if (Array.isArray(message.systemNotices)) {
        setSystemNotices((current) => mergeSystemNotices(current, normalizeSystemNotices(message.systemNotices)));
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
        setSocialRevision((current) => current + 1);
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
          clock: createServerClock(message.room.serverTime),
          role: message.room.role === "spectator" ? "spectator" : "player",
          createdAt: typeof message.room.createdAt === "string" ? message.room.createdAt : undefined,
          yourColor: message.room.yourColor === "black" || message.room.yourColor === "white" ? message.room.yourColor : null,
          players: normalizeOnlineRoomPlayers(message.room.players),
          boardSkin: typeof message.room.boardSkin === "string" ? message.room.boardSkin : DEFAULT_EQUIPPED_COSMETICS.boardSkin,
          boardOwnerColor:
            message.room.boardOwnerColor === "black" || message.room.boardOwnerColor === "white"
              ? message.room.boardOwnerColor
              : null,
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

      if (message.type === "userRemoved" && typeof message.userId === "string") {
        setSocialRevision((current) => current + 1);
        setFriendRequests((current) => current.filter((profile) => profile.id !== message.userId));
        setDirectMessages((current) => current.filter((item) => item.senderUserId !== message.userId && item.receiverUserId !== message.userId));
        setLobbyChat((current) => current.filter((item) => item.userId !== message.userId));
        return;
      }

      if (message.type === "friendship") {
        setSocialRevision((current) => current + 1);
        const profile = normalizePublicProfile(message.profile);
        if (profile) {
          setFriendRequests((current) => updateFriendRequestList(current, profile));
        }
        setError(message.message ?? t("친구 상태가 업데이트되었습니다."));
        return;
      }

      if (message.type === "directMessage" && message.message) {
        const nextMessage = normalizeDirectMessage(message.message);
        if (nextMessage) {
          setDirectMessages((current) => appendUniqueDirectMessage(current, nextMessage));
          setError(localeRef.current === "en" ? `New message from ${nextMessage.senderNickname}.` : `${nextMessage.senderNickname}님에게 쪽지가 도착했습니다.`);
        }
        return;
      }

      if (message.type === "systemNotice") {
        setSystemNotices((current) => mergeSystemNotices(current, normalizeSystemNotices([message.notice])));
        return;
      }
      if (message.type === "noticesRead") {
        setSystemNotices((current) => applyNoticeReadReceipts(current, message.receipts));
        return;
      }

      if (message.type === "error") {
        const queue = message.queueState;
        if (queue?.status === "waiting" && isGameCategory(queue.category)) {
          setQueueStatus("waiting");
          setQueueCategory(queue.category);
          setQueueMode("ranked");
          setQueueStartedAt((current) => current ?? Date.now());
        } else if (queue?.status === "idle" || queue?.status === "room") {
          setQueueStatus(queue.status);
          setQueueCategory(null);
          setQueueMode(null);
          setQueueStartedAt(null);
        }
        setError(message.message ?? t("온라인 요청을 처리하지 못했습니다."));
      }
    };

    ws.onclose = () => {
      if (wsRef.current !== ws) {
        return;
      }
      wsRef.current = null;
      const hadActiveRoom = Boolean(activeRoomRef.current);
      setConnected(false);
      setQueueStatus("idle");
      setQueueCategory(null);
      setQueueMode(null);
      setQueueStartedAt(null);
      if (hadActiveRoom && shouldReconnectRef.current) {
        const reconnectDeadline = new Date(Date.now() + ROOM_RECONNECT_VIEW_GRACE_MS).toISOString();
        setError(t("대국 서버 연결이 끊겨 재접속 중입니다. 잠시만 기다려주세요."));
        clearRoomReconnectTimer();
        setReconnectDeadlineAt(reconnectDeadline);
        roomReconnectClearRef.current = window.setTimeout(() => {
          setRoom(null);
          setQueueStatus("idle");
          setError(t("재접속 유예 시간이 지나 로비로 돌아왔습니다."));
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
      if (wsRef.current !== ws) {
        return;
      }
      setError(t("온라인 서버 연결을 확인하세요."));
    };
  }, [clearRoomReconnectTimer, t]);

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
    if (!authenticated || user?.onlineAccess === false) {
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
  }, [authenticated, user?.onlineAccess]);

  const postJson = useCallback(async (url: string, body: unknown) => {
    const response = await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(t(payload.message ?? "요청을 처리하지 못했습니다."));
    }
    return payload;
  }, [t]);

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
    systemNotices,
    markNoticesRead: async (ids) => {
      const payload = await postJson("/api/notices/read", { ids });
      setSystemNotices((current) => applyNoticeReadReceipts(current, payload.receipts));
    },
    friendRequests,
    socialRevision,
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
        setError(err instanceof Error ? err.message : t("닉네임을 저장하지 못했습니다."));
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
          throw new Error(payload.message ?? t("탈퇴를 처리하지 못했습니다."));
        }
        window.location.href = "/";
      } catch (err) {
        setError(err instanceof Error ? err.message : t("탈퇴를 처리하지 못했습니다."));
        throw err;
      }
    },
    findMatch: (category, mode) => {
      if (!authenticated) {
        setError(t("로그인 후 이용할 수 있습니다."));
        return;
      }
      if (mode === "casual") {
        setError(t("일반전은 방 목록에서 열린 방을 선택하거나 방을 만들어 진행하세요."));
        return;
      }
      if (mode === "ai") {
        setError(t("AI 연습은 일반/랭크 매칭과 분리된 별도 모드입니다."));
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
        setError(t("로그인 후 이용할 수 있습니다."));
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
        setError(t("로그인 후 이용할 수 있습니다."));
        return;
      }
      setRoom(null);
      setPromotionNotice(null);
      setPlacementNotice(null);
      sendJson({ type: "joinCasualRoom", roomId });
    },
    spectateCasualRoom: (roomId) => {
      if (!authenticated) {
        setError(t("로그인 후 이용할 수 있습니다."));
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
        const reasonLabels = reasons.map((reason) => getReportReasonLabel(reason, localeRef.current)).join(", ");
        await postJson("/api/reports", {
          reportedUserId,
          matchId,
          reason: reasons.join(","),
          detail: detail?.trim() || (localeRef.current === "en" ? `Report reasons: ${reasonLabels}` : `신고 분야: ${reasonLabels}`),
        });
        setError(t("신고가 접수되었습니다."));
      } catch (err) {
        setError(err instanceof Error ? err.message : t("신고를 접수하지 못했습니다."));
        throw err;
      }
    },
    blockUser: async (blockedUserId) => {
      try {
        await postJson("/api/blocks", { blockedUserId });
        setError(t("차단되었습니다. 이후 해당 유저와 매칭되지 않습니다."));
        sendJson({ type: "cancelQueue" });
        setQueueStatus("idle");
        setQueueCategory(null);
        setQueueMode(null);
        setQueueStartedAt(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : t("차단하지 못했습니다."));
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
          throw new Error(payload.message ?? t("차단을 해제하지 못했습니다."));
        }
        setError(t("차단을 해제했습니다."));
        sendJson({ type: "hello" });
      } catch (err) {
        setError(err instanceof Error ? err.message : t("차단을 해제하지 못했습니다."));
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
        setError(getFriendshipActionMessage(relationship?.friendship ?? "sent", localeRef.current));
        return relationship ?? { isSelf: false, isBlockedByViewer: false, isBlockedByTarget: false, friendship: "sent" };
      } catch (err) {
        setError(err instanceof Error ? err.message : t("친구 요청을 보내지 못했습니다."));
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
          throw new Error(payload.message ?? t("친구를 삭제하지 못했습니다."));
        }
        setFriendRequests((current) => current.filter((profile) => profile.id !== friendUserId));
        setError(t("친구 목록에서 삭제했습니다."));
        return payload.relationship ?? { isSelf: false, isBlockedByViewer: false, isBlockedByTarget: false, friendship: "none" };
      } catch (err) {
        setError(err instanceof Error ? err.message : t("친구를 삭제하지 못했습니다."));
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
        setError(t("쪽지를 보냈습니다."));
      } catch (err) {
        setError(err instanceof Error ? err.message : t("쪽지를 보내지 못했습니다."));
        throw err;
      }
    },
    purchaseShopItem: async (itemId) => {
      try {
        const payload = await postJson("/api/shop/purchase", { itemId });
        setShop(normalizeShopState(payload.shop));
        setError(payload.message ?? t("아이템을 구매했습니다."));
      } catch (err) {
        setError(err instanceof Error ? err.message : t("아이템을 구매하지 못했습니다."));
        throw err;
      }
    },
    equipShopItem: async (itemId) => {
      try {
        const payload = await postJson("/api/shop/equip", { itemId });
        setShop(normalizeShopState(payload.shop));
        setError(t("아이템을 장착했습니다."));
      } catch (err) {
        setError(err instanceof Error ? err.message : t("아이템을 장착하지 못했습니다."));
        throw err;
      }
    },
    useShopItem: async (itemId) => {
      try {
        const payload = await postJson("/api/shop/use", { itemId });
        setShop(normalizeShopState(payload.shop));
        setError(t("아이템을 사용했습니다."));
        if (payload.profile) {
          sendJson({ type: "hello" });
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t("아이템을 사용하지 못했습니다."));
        throw err;
      }
    },
    searchProfiles: async (query) => {
      const response = await fetch(`/api/profiles/search?q=${encodeURIComponent(query)}`, {
        credentials: "include",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.message ?? t("프로필을 검색하지 못했습니다."));
      }
      return normalizePublicProfiles(payload.profiles);
    },
    loadProfile: async (profileId) => {
      const response = await fetch(`/api/profiles/${encodeURIComponent(profileId)}`, {
        credentials: "include",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.message ?? t("프로필을 불러오지 못했습니다."));
      }
      const profile = normalizePublicProfile(payload.profile);
      if (!profile) {
        throw new Error(t("프로필을 불러오지 못했습니다."));
      }
      return profile;
    },
    sendLobbyChat: (body) => {
      if (!authenticated) {
        setError(t("로그인 후 이용할 수 있습니다."));
        return false;
      }
      return sendJson({ type: "lobbyChat", body });
    },
    sendRoomChat: (body) => {
      if (!room) {
        setError(t("진행 중인 대국에서만 채팅할 수 있습니다."));
        return false;
      }
      if (room.role === "spectator") {
        setError(t("관전 중에는 1대1 채팅을 사용할 수 없습니다."));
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
    updateGoScoring: (action, revision, row, col) => {
      sendJson({ type: "goScoring", action, revision, row, col });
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
  return `${protocol}//${window.location.host}/ws`;
}

function normalizeCasualRooms(value: unknown): CasualRooms {
  const source = value as Partial<Record<GameCategory, unknown>> | null;
  return {
    gomoku: normalizeCasualRoomList(source?.gomoku, "gomoku"),
    chess: normalizeCasualRoomList(source?.chess, "chess"),
    baduk: normalizeCasualRoomList(source?.baduk, "baduk"),
    go: normalizeCasualRoomList(source?.go, "go"),
  };
}

function normalizeRankedActivity(value: unknown): RankedActivity {
  const source = value as Partial<Record<GameCategory, Partial<RankedActivitySummary>>> | null;
  return {
    gomoku: normalizeRankedActivitySummary(source?.gomoku),
    chess: normalizeRankedActivitySummary(source?.chess),
    baduk: normalizeRankedActivitySummary(source?.baduk),
    go: normalizeRankedActivitySummary(source?.go),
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

function normalizeOnlineRoomPlayers(value: unknown): OnlineRoom["players"] {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    black: normalizeOnlineRoomPlayer(source.black),
    white: normalizeOnlineRoomPlayer(source.white),
  };
}

function normalizeOnlineRoomPlayer(value: unknown): OnlineRoom["players"][PlayerColor] {
  if (!value || typeof value !== "object") {
    return null;
  }
  const player = value as { id?: unknown; name?: unknown; cosmetics?: unknown };
  if (typeof player.id !== "string" || typeof player.name !== "string") {
    return null;
  }
  return {
    id: player.id,
    name: player.name,
    cosmetics: normalizeEquippedCosmetics(player.cosmetics),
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

function normalizeAuthProviderIds(value: unknown): AuthProviderId[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const providerSet = new Set<AuthProviderId>();
  for (const item of value) {
    if (isAuthProviderId(item)) {
      providerSet.add(item);
    }
  }
  return AUTH_PROVIDER_DISPLAY_ORDER.filter((provider) => providerSet.has(provider));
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
    authProviders: normalizeAuthProviderIds(user.authProviders),
    status: typeof user.status === "string" ? user.status : "active",
    nicknameChangedAt: typeof user.nicknameChangedAt === "string" ? user.nicknameChangedAt : null,
    nextNicknameChangeAt: typeof user.nextNicknameChangeAt === "string" ? user.nextNicknameChangeAt : null,
    canChangeNickname: user.canChangeNickname !== false,
    needsNicknameSetup: Boolean(user.needsNicknameSetup),
    onlineAccess: user.onlineAccess !== false,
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
    authProviders: normalizeAuthProviderIds(profile.authProviders),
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
  return isGameCategory(value);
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

function useTurnTimer(expiresAt?: string | null, clock?: ServerClock | null) {
  return useClockSeconds(expiresAt, clock, true);
}

function useElapsedMatchSeconds(startedAt?: string | null, clock?: ServerClock | null) {
  return useClockSeconds(startedAt, clock, false);
}

function useClockSeconds(timestamp: string | null | undefined, clock: ServerClock | null | undefined, countdown: boolean) {
  const readSeconds = () => (countdown ? getRemainingSeconds : getElapsedSeconds)(timestamp, getClockTime(clock));
  const [snapshot, setSnapshot] = useState(() => ({ timestamp, clock, countdown, seconds: readSeconds() }));

  useEffect(() => {
    const update = () => {
      const seconds = (countdown ? getRemainingSeconds : getElapsedSeconds)(timestamp, getClockTime(clock));
      setSnapshot((previous) =>
        previous.timestamp === timestamp && previous.clock === clock && previous.countdown === countdown && previous.seconds === seconds
          ? previous
          : { timestamp, clock, countdown, seconds },
      );
    };
    update();
    if (!timestamp) {
      return;
    }

    const interval = window.setInterval(update, countdown ? 250 : 1000);
    return () => window.clearInterval(interval);
  }, [timestamp, clock, countdown]);

  return snapshot.timestamp === timestamp && snapshot.clock === clock && snapshot.countdown === countdown
    ? snapshot.seconds
    : readSeconds();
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

function getRankTarget(entry: LeaderboardEntry, locale: Locale = DEFAULT_LOCALE) {
  if (entry.placement && !entry.placement.complete) {
    return locale === "en"
      ? `Placement ${entry.placement.games}/${entry.placement.required}`
      : `배치 ${entry.placement.games}/${entry.placement.required}`;
  }

  if (entry.tier.name === "Pro") {
    return locale === "en" ? `Holding Top ${PRO_LIMIT}` : `Top ${PRO_LIMIT} 유지 중`;
  }

  if (entry.tier.name === "Challenger") {
    if (entry.rp < 900) {
      return locale === "en"
        ? `${900 - entry.rp} ${POINT_LABEL} + Top ${PRO_LIMIT} to Pro`
        : `Pro까지 ${900 - entry.rp} ${POINT_LABEL} + Top ${PRO_LIMIT}`;
    }
    if (entry.rank > PRO_LIMIT) {
      return locale === "en"
        ? `Climb ${entry.rank - PRO_LIMIT} ranks to Pro`
        : `Pro까지 ${entry.rank - PRO_LIMIT}위 상승 필요`;
    }
    return locale === "en" ? `Holding Top ${CHALLENGER_LIMIT}` : `Top ${CHALLENGER_LIMIT} 유지 중`;
  }

  if (entry.rp < 600) {
    const next = TIERS.find((tier) => tier.min > entry.rp);
    return next
      ? locale === "en"
        ? `${next.min - entry.rp} ${POINT_LABEL} to ${next.name}`
        : `${next.name}까지 ${next.min - entry.rp} ${POINT_LABEL}`
      : locale === "en"
        ? "Waiting for Master relative ranking"
        : "Master 상대평가 대기";
  }

  if (entry.rp < 700) {
    return locale === "en"
      ? `${700 - entry.rp} ${POINT_LABEL} + Top ${GRANDMASTER_LIMIT} to Grandmaster`
      : `Grandmaster까지 ${700 - entry.rp} ${POINT_LABEL} + Top ${GRANDMASTER_LIMIT}`;
  }

  if (entry.rank > GRANDMASTER_LIMIT) {
    return locale === "en"
      ? `Climb ${entry.rank - GRANDMASTER_LIMIT} ranks to Grandmaster`
      : `Grandmaster까지 ${entry.rank - GRANDMASTER_LIMIT}위 상승 필요`;
  }

  if (entry.rp < 800) {
    return locale === "en"
      ? `${800 - entry.rp} ${POINT_LABEL} + Top ${CHALLENGER_LIMIT} to Challenger`
      : `Challenger까지 ${800 - entry.rp} ${POINT_LABEL} + Top ${CHALLENGER_LIMIT}`;
  }

  if (entry.rank > CHALLENGER_LIMIT) {
    return locale === "en"
      ? `Climb ${entry.rank - CHALLENGER_LIMIT} ranks to Challenger`
      : `Challenger까지 ${entry.rank - CHALLENGER_LIMIT}위 상승 필요`;
  }

  return locale === "en" ? "Relative ranking active" : "상대평가 진행 중";
}
export default App;
