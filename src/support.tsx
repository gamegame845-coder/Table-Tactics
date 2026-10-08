import { useEffect, useRef, useState } from "react";
import { Bell, Check, LogIn, Send, X } from "lucide-react";
import type { SystemNotice } from "./app-types";

export function normalizeSystemNotices(value: unknown): SystemNotice[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is SystemNotice => Boolean(item && typeof item.id === "string" &&
    typeof item.title === "string" && typeof item.body === "string" && typeof item.createdAt === "string"))
    .map((item) => ({ ...item, delivery: item.delivery === "popup" ? "popup" : "notification", readAt: typeof item.readAt === "string" ? item.readAt : null }));
}

export function mergeSystemNotices(current: SystemNotice[], incoming: SystemNotice[]) {
  const notices = new Map(current.map((notice) => [notice.id, notice]));
  for (const notice of incoming) notices.set(notice.id, { ...notice, readAt: notice.readAt ?? notices.get(notice.id)?.readAt ?? null });
  return [...notices.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id)).slice(0, 100);
}

export function applyNoticeReadReceipts(current: SystemNotice[], value: unknown) {
  if (!Array.isArray(value)) return current;
  const receipts = new Map(value.filter((item) => item && typeof item.id === "string" && typeof item.readAt === "string")
    .map((item) => [item.id, item.readAt as string]));
  return current.map((notice) => receipts.has(notice.id) ? { ...notice, readAt: receipts.get(notice.id)! } : notice);
}

export function getNextPopupNotice(notices: SystemNotice[]) {
  return notices.filter((notice) => notice.delivery === "popup" && !notice.readAt)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))[0] ?? null;
}

function useSupportDialog(onClose: () => void) {
  const dialogRef = useRef<HTMLElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault(); event.stopImmediatePropagation(); closeRef.current();
      }
      if (event.key !== "Tab") return;
      const elements = [...(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[href]') ?? [])];
      const first = elements[0];
      const last = elements.at(-1);
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first?.focus();
      }
    }
    document.addEventListener("keydown", keydown);
    return () => { document.removeEventListener("keydown", keydown); document.body.style.overflow = previousOverflow; previousFocus?.focus(); };
  }, []);
  return dialogRef;
}

export function SystemNoticePopupQueue({ notices, locale, onRead }: {
  notices: SystemNotice[]; locale: "ko" | "en"; onRead: (ids: string[]) => Promise<void>;
}) {
  const next = getNextPopupNotice(notices);
  const hasPending = Boolean(next);
  const [blocked, setBlocked] = useState(true);
  useEffect(() => {
    if (!hasPending) { setBlocked(true); return; }
    // Wait for existing dialogs to close so focus and scroll locks do not compete.
    const checkDialogs = () => setBlocked([...document.querySelectorAll<HTMLElement>('[role="dialog"], .profile-overlay-backdrop')]
      .some((element) => !element.closest(".system-notice-backdrop") && !element.closest('[hidden], [aria-hidden="true"]') && element.getClientRects().length > 0));
    checkDialogs();
    const observer = new MutationObserver(checkDialogs);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "aria-hidden"] });
    return () => observer.disconnect();
  }, [hasPending]);
  return next && !blocked ? <SystemNoticePopup key={next.id} notice={next} locale={locale} onRead={onRead} /> : null;
}

function SystemNoticePopup({ notice, locale, onRead }: {
  notice: SystemNotice; locale: "ko" | "en"; onRead: (ids: string[]) => Promise<void>;
}) {
  const en = locale === "en";
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const dialogRef = useSupportDialog(() => { void acknowledge(); });
  async function acknowledge() {
    if (submitting.current) return;
    submitting.current = true; setPending(true); setError("");
    try { await onRead([notice.id]); }
    catch { setError(en ? "Could not confirm this notice. Please try again." : "안내 확인을 저장하지 못했습니다. 다시 시도해 주세요."); }
    finally { submitting.current = false; setPending(false); }
  }
  return <div className="notice-modal-backdrop system-notice-backdrop">
    <section className="support-dialog system-notice-popup" role="dialog" aria-modal="true" aria-label={en ? "Notice from Table Tactics" : "운영자 안내"} tabIndex={-1} ref={dialogRef}>
      <div className="system-notice-heading"><Bell size={18} /><span>{en ? "Table Tactics Team" : "Table Tactics 운영자"}</span></div>
      <h2>{notice.title}</h2><small>{new Date(notice.createdAt).toLocaleString(en ? "en-US" : "ko-KR", { timeZone: "Asia/Seoul", hour12: false })}</small>
      <p className="system-notice-message">{notice.body}</p>
      {error && <p className="support-error" role="alert">{error}</p>}
      <div className="system-notice-actions"><button type="button" onClick={() => { void acknowledge(); }} disabled={pending}><Check size={16} />{pending ? (en ? "Confirming…" : "확인 중") : (en ? "Confirm" : "확인")}</button></div>
    </section>
  </div>;
}

export function FeedbackDialog({ locale, authenticated, onClose, onLogin }: {
  locale: "ko" | "en"; authenticated: boolean; onClose: () => void; onLogin: () => void;
}) {
  const en = locale === "en";
  const [category, setCategory] = useState("bug");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [pending, setPending] = useState(false);
  const [sentId, setSentId] = useState("");
  const [error, setError] = useState("");
  const requestId = useRef<string | null>(null);
  const submitting = useRef(false);
  const dialogRef = useSupportDialog(onClose);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current || !title.trim() || !body.trim()) return;
    submitting.current = true; setPending(true); setError("");
    requestId.current ??= crypto.randomUUID();
    try {
      const response = await fetch("/api/feedback", { method: "POST", credentials: "include", headers: { "content-type": "application/json" },
        body: JSON.stringify({ category, title: title.trim(), body: body.trim(), pagePath: window.location.pathname, requestId: requestId.current }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(en ? (response.status === 429 ? "Too many reports. Please try again later." : response.status === 401 ? "Please sign in again." : "Could not submit your report. Please try again.") : payload.message || "제보를 전송하지 못했습니다.");
      setSentId(payload.id);
    } catch (failure) { setError(failure instanceof Error ? failure.message : en ? "Could not submit your report." : "제보를 전송하지 못했습니다."); }
    finally { submitting.current = false; setPending(false); }
  }

  return (
    <div className="notice-modal-backdrop support-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="support-dialog" role="dialog" aria-modal="true" aria-label={en ? "Report a Bug or Send Feedback" : "버그 및 피드백 제보"} tabIndex={-1} ref={dialogRef}>
        <div className="mailbox-heading"><strong id="feedback-title">{en ? "Report a Bug or Send Feedback" : "버그 및 피드백 제보"}</strong>
          <button type="button" onClick={onClose} aria-label={en ? "Close feedback" : "제보 창 닫기"}><X size={18} /></button></div>
        {!authenticated ? <div className="support-result"><p>{en ? "Please sign in to submit a report." : "로그인 후 제보를 보낼 수 있습니다."}</p>
          <button type="button" onClick={onLogin}><LogIn size={16} />{en ? "Sign In" : "로그인"}</button></div>
          : sentId ? <div className="support-result" role="status"><Check size={28} /><strong>{en ? "Your report has been submitted." : "제보가 접수되었습니다."}</strong>
            <p>{en ? "The team will review it. Any reply will appear in Activity → Notices." : "운영자가 확인한 뒤 필요한 안내를 활동의 운영자 안내로 보내드립니다."}</p>
            <button type="button" onClick={onClose}>{en ? "Close" : "닫기"}</button></div>
          : <form className="support-form" onSubmit={submit} onChange={() => { requestId.current = null; }}>
            <label>{en ? "Type" : "유형"}<select value={category} onChange={(event) => setCategory(event.target.value)} disabled={pending}><option value="bug">{en ? "Bug" : "버그"}</option><option value="feedback">{en ? "Feedback" : "피드백"}</option></select></label>
            <label>{en ? "Title" : "제목"}<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={80} required disabled={pending} /></label>
            <label>{en ? "Message" : "내용"}<textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={3000} rows={7} required disabled={pending} /></label>
            <div className="support-form-bottom"><small>{body.length}/3000</small><button type="submit" disabled={pending || !title.trim() || !body.trim()}><Send size={16} />{pending ? (en ? "Sending…" : "전송 중") : (en ? "Submit" : "제보 보내기")}</button></div>
            {error && <p className="support-error" role="alert">{error}</p>}
          </form>}
      </section>
    </div>
  );
}

export function SystemNoticeList({ notices, locale, onRead }: {
  notices: SystemNotice[]; locale: "ko" | "en"; onRead: (ids: string[]) => Promise<void>;
}) {
  const [error, setError] = useState("");
  const pendingIds = useRef(new Set<string>());
  const en = locale === "en";
  return <div className="system-notice-list">
    {notices.length === 0 && <div className="notification-empty">{en ? "No notices yet." : "받은 운영자 안내가 없습니다."}</div>}
    {notices.map((notice) => <details className={`system-notice ${notice.readAt ? "" : "unread"}`} key={notice.id} onToggle={(event) => {
      if (!event.currentTarget.open || notice.readAt || pendingIds.current.has(notice.id)) return;
      pendingIds.current.add(notice.id);
      void onRead([notice.id]).then(() => setError("")).catch(() => setError(en ? "Could not save read status. Please try again." : "읽음 상태를 저장하지 못했습니다. 다시 시도해 주세요."))
        .finally(() => pendingIds.current.delete(notice.id));
    }}><summary><Bell size={14} /><strong>{notice.title}</strong>{!notice.readAt && <span>{en ? "New" : "새 안내"}</span>}</summary>
      <small>{en ? "Table Tactics Team" : "Table Tactics 운영자"} · {new Date(notice.createdAt).toLocaleString(en ? "en-US" : "ko-KR", { timeZone: "Asia/Seoul", hour12: false })}</small><p>{notice.body}</p></details>)}
    {error && <p className="support-error" role="alert">{error}</p>}
  </div>;
}
