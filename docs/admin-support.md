# Administrator Messages And Feedback

## User Flow

- The footer places a bug/feedback button immediately after Privacy Policy.
- Signed-in users submit a type (bug or feedback), title and message in a centered
  dialog. Guests are offered the existing sign-in dialog.
- Submissions include the current pathname, not URL query strings or fragments.
- Titles are limited to 80 characters and bodies to 3,000 characters. An account
  may submit five reports per ten minutes. Retrying a submission with the same
  request ID does not create another report or consume another quota slot.
- Administrator notices appear in Activity's Notices tab, with an unread badge.
  Opening a notice marks it read. Read state is stored server-side and synchronized
  to the user's other connected tabs. Notification-only delivery does not open a modal.
- Administrators choose notification or popup delivery. Unread popup notices open
  in a centered dialog, oldest first, after other dialogs close. Confirmation
  stores the same read receipt; acknowledged popups do not reopen on refresh or
  reconnect. Failed confirmations remain visible for retry. Popup notices also
  remain available in Activity's Notices history.

## Administrator Flow

Open `/admin` and authenticate using the Railway application's `ADMIN_TOKEN`
(at least 32 characters). It is never included in the HTML or public responses.
The console stores a successfully authenticated token in sessionStorage only;
the deauthentication button removes it and clears protected lists.

The console is in Korean and separates operations, users, user reports, feedback
and outgoing notices. It refreshes visible authenticated sessions every 15 seconds.
Operational values use the existing health/event APIs, not simulated data.

The user tab searches existing active users by nickname or ID. A report can
select its target for nickname reset/deletion. Both destructive actions require
confirmation and retain the existing server-side moderation behavior.

Feedback can be filtered by type and status, marked completed, or reopened.
Reply selects the submitter and opens a prefilled notice form; the administrator
still writes and explicitly sends the reply. Individual and whole-community
notices are supported, with a notification/popup delivery selector and delivery
type shown in the outgoing history. Whole-community delivery requires an additional explicit
confirmation. The outgoing list shows recent persisted notices.

Offline recipients receive notices at the next authenticated connection. Global
notices are visible to accounts created by the notice timestamp, not future
registrations. Each recipient's read state is independent. Administrator notices
are separate from private player messages and cannot be forged using chat or
WebSocket message types.

## Storage And Boundaries

No new environment variables are needed. Server startup creates the additive
PostgreSQL tables `support_feedback`, `system_notices` and `system_notice_reads`
with indexes. Local JSON storage has equivalent fields and supports older files
without them. Startup adds a `delivery` column to existing `system_notices` tables;
older notices default to notification-only delivery. The backend deploy must be allowed to create/alter tables, as with the
existing startup schema initialization.

User-linked feedback, private notices and read receipts are removed atomically
with account deletion. Global notices remain available to other recipients.
Failed writes do not publish uncommitted cache entries. Support writes share the
account-mutation boundary to avoid resurrecting deleted data.

All administrator endpoints require the admin header; user endpoints require a
valid session. Existing Origin validation, HTTP quotas and body-size limits
apply. The server rejects non-object JSON bodies. User-supplied content is plain
text, escaped in the console and rendered as text in the game UI. Logs record
IDs and actions, not the submitted message bodies or authentication token.

Recent list responses are bounded to 100 entries; user search returns at most
20 active users. Records remain stored until the account is deleted; this is not
an external email, Discord webhook, push notification or ticketing integration.

## Verification

Automated coverage includes validation, duplicate retry handling, concurrent
quota enforcement, per-user isolation, read receipts, offline/reconnect delivery,
restart persistence, account cleanup, JSON rollback and mocked PostgreSQL write
failures/hydration. Administrator nickname reset and forced deletion are exercised
against all four games in casual and ranked modes, including active-room and
waiting-queue cleanup.

Browser QA covers guest sign-in prompting, Korean/English feedback submission,
administrator filtering/processing/reply, live notice display, persisted reads,
health API values, report target selection, nickname reset, forced deletion,
deauthentication, mobile overflow and literal rendering of HTML-like content.

Run `npm test` and `npm run build`. Browser scripts and screenshots are local
ignored files under `output/playwright/`. Test accounts and databases are isolated;
production Railway credentials and real user records are not used by these tests.
PostgreSQL failure tests are mocked, not a live production-database exercise.
