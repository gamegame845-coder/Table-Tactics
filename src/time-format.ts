export function formatQueueElapsed(seconds: number) {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

export function formatRoomElapsed(seconds: number, locale: "ko" | "en" = "ko") {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return locale === "en" ? `${minutes}m ${remainingSeconds}s` : `${minutes}분 ${remainingSeconds}초`;
}

export function formatWaitingRoomAge(seconds: number) {
  if (seconds < 60) {
    return "방금 생성";
  }
  return `${Math.floor(seconds / 60)}분 대기`;
}

export function formatTurnSeconds(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function formatChatTime(value: string, options: { includeDate?: boolean } = {}) {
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
