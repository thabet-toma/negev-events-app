'use strict';

const db = require('../db/pool');
const ApiError = require('../utils/ApiError');
const broadcasts = require('./broadcasts.service');
const events = require('./events.service');
const logger = require('../utils/logger');
const { runInstantForDate } = require('../utils/jerusalemTime');

/**
 * A user's own notification feed merged with the broadcasts that apply to
 * them (issue #85, story 30), one list sorted newest first — built here in
 * the service layer, never in the route or a client. Nothing is ever fanned
 * out per-user (see broadcasts.service.js), which is also what makes a user
 * who registered after a broadcast went out still see it here.
 *
 * A broadcast entry is shaped so no client can confuse it with a personal
 * one — this matters because `notifications.id` and `broadcasts.id` are two
 * independent AUTO_INCREMENT counters that overlap, so an entry that carried
 * a bare `id` could send a client's "mark read" action at the WRONG table's
 * row of that same number:
 *   - `broadcast_id`, never `id` — a client cannot accidentally reuse it as
 *     a `notifications.id` (and this shape carries no `id` field at all).
 *   - `is_read`, on every entry of both kinds, so existing badge-counting
 *     logic (`!n.is_read`) needs no per-type branch. For a broadcast this is
 *     `broadcast_views.dismissed` (see broadcasts.service.js#dismiss for
 *     why that column, not `seen_at`, is the one reused as "read") — which
 *     is also what lets a user reach a zero badge for an EXPIRED broadcast
 *     they never saw in any ticker: opening it in the centre is the only
 *     "read" action it has, and that action is `PATCH
 *     /api/broadcasts/:id/dismiss`, not `PATCH /api/notifications/:id/read`.
 */
async function listForUser(userId) {
  const [personal, broadcastRows] = await Promise.all([
    db.query('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC', [userId]),
    broadcasts.listForCenter(userId)
  ]);

  const broadcastEntries = broadcastRows.map(row => ({
    broadcast_id: row.id,
    type: 'broadcast',
    title: row.title,
    body: row.message,
    tone: row.tone,
    expires_at: row.expires_at,
    scope_town: row.scope_town,
    is_read: row.dismissed,
    created_at: row.created_at
  }));

  return [...personal, ...broadcastEntries].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

/** Marks one notification read — `WHERE id = ? AND user_id = ?` so a user can never touch anyone else's. */
async function markRead(notificationId, userId) {
  const { affectedRows } = await db.execute(
    'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
    [notificationId, userId]
  );
  if (!affectedRows) throw ApiError.notFound('الإشعار غير موجود');
}

/**
 * «جعل الكل مقروء» — يعلّم كل إشعارات المستخدم الشخصية مقروءة ويغلق كل تعميم
 * لم يقرأه، بلا حذف أي صفّ (بخلاف clearAll أدناه). التعميم «مقروء» هو
 * `broadcast_views.dismissed` نفسه (انظر listForUser أعلاه)، فلا عمود ثانٍ.
 */
async function markAllRead(userId) {
  await db.execute('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [userId]);
  const rows = await broadcasts.listForCenter(userId);
  for (const b of rows) {
    if (!b.dismissed) {
      await broadcasts.dismiss(userId, b.id);
    }
  }
}

/** Deletes one notification — `WHERE id = ? AND user_id = ?` */
async function deleteNotification(notificationId, userId) {
  await db.execute(
    'DELETE FROM notifications WHERE id = ? AND user_id = ?',
    [notificationId, userId]
  );
}

/** Clears all personal notifications and dismisses broadcasts for the user */
async function clearAll(userId) {
  await db.execute('DELETE FROM notifications WHERE user_id = ?', [userId]);
  const rows = await broadcasts.listForCenter(userId);
  for (const b of rows) {
    if (!b.dismissed) {
      await broadcasts.dismiss(userId, b.id);
    }
  }
}

/**
 * The full catalogue of notification `type` strings this codebase writes,
 * and the dedupe_key shape each one uses (issue #85, batch 3) — the one
 * place both are documented, so a new producer has one function
 * (`create`/`createScheduled` below) and one table to check instead of
 * grepping for string literals.
 *
 *   type                 | dedupe_key                        | daily cap?
 *   ---------------------|------------------------------------|-----------
 *   event_soon           | event_soon_<event_id>_<offsetDays>  | yes
 *   moderation_digest    | moderation_digest_<YYYY-MM-DD>      | yes
 *   event_date_changed   | null (always a fresh row)           | no
 *   event_venue_changed  | null (always a fresh row)           | no
 *   event_approved       | null (always a fresh row)           | no
 *   event_rejected       | null (always a fresh row)           | no
 *   event_new            | event_new_<event_id>                | no (3 a day, then the digest)
 *   event_new_digest     | event_new_digest_<YYYY-MM-DD>_<region_id|all> | no — one row per user per day PER GOVERNORATE of the event, updated in place (`all` only when the event's governorate is unknown)
 *   event_updated        | event_updated_<event_id>_<YYYY-MM-DD> | no — one per follower per event per day, updated in place
 *   event_nudge          | event_nudge_<event_id>_<1|2>        | no — the owner's own event, twice at most
 *   quote_request        | quote_request_<quote_id>            | no — one row per request, to the linked account only
 *   quote_offer          | quote_offer_<quote_id>              | no — the offer can be sent once (`awaiting_offer` ⇒ `offered`)
 *   quote_accepted       | quote_accepted_<quote_id>           | no — the decision is taken once (409 on any repeat)
 *
 * The three `quote_*` kinds belong to ADR-0016's light link: a request reaches
 * the provider's linked account, its offer reaches the user who asked, and the
 * accepted decision reaches the linked account. Each is a fresh row about one
 * `quote_requests` row, so its dedupe key carries that quote's id — a repeated
 * write (a double click that slipped past the 409 state guard) still lands once,
 * and the key can never collide between two different requests.
 *
 * Only a NON-exempt `event_soon` row ever competes for DAILY_SCHEDULED_CAP
 * (story 10) — every admin-triggered kind above is written the moment its
 * event happens and is never throttled, and `moderation_digest` is always
 * written `exempt: true` (it is inherently about the publisher's own
 * content): a date/venue change, a publish decision, or anything about the
 * user's own event is «ما لا يجوز أن يفوتني» (story 11), so none of them are
 * ever offered to the cap check, and — just as importantly — none of them
 * are ever COUNTED by it either. See `countScheduledToday`: exempt is "not
 * counted", not merely "not blocked".
 */
const TYPES = {
  EVENT_SOON: 'event_soon',
  MODERATION_DIGEST: 'moderation_digest',
  EVENT_DATE_CHANGED: 'event_date_changed',
  EVENT_VENUE_CHANGED: 'event_venue_changed',
  EVENT_APPROVED: 'event_approved',
  EVENT_REJECTED: 'event_rejected',
  EVENT_NEW: 'event_new',
  EVENT_NEW_DIGEST: 'event_new_digest',
  EVENT_UPDATED: 'event_updated',
  EVENT_NUDGE: 'event_nudge',
  LIVE_STARTED: 'live_started',
  QUOTE_REQUEST: 'quote_request',
  QUOTE_OFFER: 'quote_offer',
  QUOTE_ACCEPTED: 'quote_accepted',
  DIWAN_EVENT: 'diwan_event',
  DIWAN_NOTICE: 'diwan_notice'
};

/** Story 10: at most this many *scheduled* notifications reach one user per day. */
const DAILY_SCHEDULED_CAP = 3;

/** The countdown offsets, in days before an event (stories 1-3). Shared by the scheduler and by `scheduleForUser` so both compute the exact same set — a client is never told a fire time the scheduler itself would not also produce. */
const COUNTDOWN_OFFSETS = [8, 6, 4, 2, 0];

/**
 * The one INSERT every notification producer in this codebase goes through
 * (issue #85, batch 3). `dedupeKey` null always writes a fresh row — the
 * UNIQUE key on (user_id, dedupe_key) never fires on NULL, since MySQL
 * treats every NULL in a unique index as distinct from every other NULL. A
 * non-null `dedupeKey` makes this INSERT-OR-SKIP: writing the exact same
 * (userId, dedupeKey) twice writes ONE row, silently — the database itself
 * enforces this atomically (`ON DUPLICATE KEY UPDATE`), never a "check then
 * insert" race, which is what makes the scheduler safe to run twice. This
 * atomicity is THIS FUNCTION's own guarantee only — `createScheduled` below
 * layers a separate, genuinely non-atomic check (the daily cap) on top of
 * it; see its own comment for why that one is fine to leave as a race.
 *
 * Runs on a raw mysql2 `connection` when a caller passes one, so it can join
 * an already-open transaction (e.g. the amendment-approval path in
 * admin.service.js) — a plain `db.execute` otherwise. Only the two OPTIONAL
 * fields (`eventId`, `dedupeKey`) are coerced with `?? null`: a raw
 * connection skips pool.js's own `normalise()` and mysql2 throws on
 * `undefined`, and these two are the only ones a caller may legitimately
 * omit. `userId`/`type`/`title`/`body` are required by every caller in this
 * codebase and are never coerced — an omitted one is a caller bug that
 * should surface as mysql2's own clear error, not be silently swallowed into
 * a `NULL` write against a `NOT NULL` column.
 */
async function create({ userId, eventId = null, type, title, body, dedupeKey = null }, connection = null) {
  const sql = `INSERT INTO notifications (user_id, event_id, type, title, body, dedupe_key)
               VALUES (?, ?, ?, ?, ?, ?)
               ON DUPLICATE KEY UPDATE id = id`;
  const params = [userId, eventId ?? null, type, title, body, dedupeKey ?? null];

  let insertId;
  let affectedRows;
  if (connection) {
    const [result] = await connection.execute(sql, params);
    insertId = result.insertId;
    affectedRows = result.affectedRows;
  } else {
    const result = await db.execute(sql, params);
    insertId = result.insertId;
    affectedRows = result.affectedRows;
  }

  // A genuine new insert reports affectedRows === 1 AND a fresh insertId. A
  // no-op ON DUPLICATE KEY hit reports insertId 0 — and affectedRows is NOT
  // enough on its own: mysql2 connects with CLIENT_FOUND_ROWS by default, so
  // that hit counts as 1 "found" row too. This is how a caller tells "I
  // actually just created something worth telling a connected client about"
  // apart from "this already existed, stay quiet".
  return { id: insertId, inserted: affectedRows === 1 && insertId > 0, userId, eventId, type };
}

/**
 * How many of `userId`'s `event_soon` notifications about SOMEONE ELSE'S
 * event already exist today — the daily cap's own counter (story 10).
 *
 * "Exempt" (story 11) means NOT COUNTED, not merely "not blocked" — a
 * countdown about the user's own event is written with `exempt: true` in
 * `createScheduled`, but that write still lands in `notifications` like any
 * other `event_soon` row, so a naive `COUNT(*) ... type = 'event_soon'`
 * would still count it and silently spend the very budget it was supposed
 * to be excused from. The `LEFT JOIN` + `created_by <> n.user_id` below is
 * what excludes it AT COUNT TIME, using the same "is this the user's own
 * event" fact `runCountdownPass` used to decide `exempt` in the first place
 * — one source of truth (the event's `created_by`), read twice.
 *
 * `moderation_digest` needs no such join: it carries no `event_id` at all
 * and is always written `exempt: true` (see `createScheduled`), so it is
 * simply never counted here — there is no non-exempt digest to count.
 */
async function countScheduledToday(userId) {
  const row = await db.queryOne(
    `SELECT COUNT(*) AS total
       FROM notifications n
       LEFT JOIN events e ON e.id = n.event_id
      WHERE n.user_id = ? AND n.type = ?
        AND (e.created_by IS NULL OR e.created_by <> n.user_id)
        AND DATE(n.created_at) = CURDATE()`,
    [userId, TYPES.EVENT_SOON]
  );
  return Number(row.total);
}

/**
 * The scheduler's own entry point into `create` — every scheduled
 * notification (event_soon, moderation_digest) goes through here instead of
 * `create` directly, so the daily cap is enforced in exactly one place.
 * `exempt: true` bypasses the cap check outright (story 11): the write still
 * goes through the same dedupe-safe `create`, it just never competes for —
 * and, per `countScheduledToday` above, never consumes — the budget. A
 * capped, non-exempt call never touches the database at all — `inserted:
 * false`, no row, nothing to emit.
 *
 * The read-then-write here (`countScheduledToday` then `create`) is a real
 * check-then-insert, unlike `create`'s own dedupe-key atomicity — two
 * concurrent calls for the same user could both read a count under the cap
 * and both insert, landing one row over budget. Left as is on purpose: this
 * process is the only writer of `event_soon`/`moderation_digest` rows (the
 * scheduler runs inside this single `app` process, per issue #85's own
 * architecture), and the cap itself is an advisory notification-fatigue
 * limit, not a security or billing boundary — an occasional one-over is not
 * worth a `SELECT ... FOR UPDATE` on every candidate.
 */
async function createScheduled({ userId, eventId = null, type, title, body, dedupeKey, exempt = false }) {
  if (!exempt) {
    const alreadySent = await countScheduledToday(userId);
    if (alreadySent >= DAILY_SCHEDULED_CAP) {
      return { id: null, inserted: false, userId, eventId, type, capped: true };
    }
  }
  return create({ userId, eventId, type, title, body, dedupeKey });
}

/** Subtracts `days` from a `YYYY-MM-DD` string, in UTC — a DATE column's own calendar arithmetic, no timezone involved since it never carries a time of day. */
function subtractDays(dateStr, days) {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

/**
 * For every event `userId` follows whose occasion type still has its
 * countdown on, the fire INSTANTS still ahead of today — computed here, once,
 * so no client (today's web centre, tomorrow's mobile alarms) re-derives the
 * offsets, or the 09:00 Asia/Jerusalem hour itself, and drifts from the
 * scheduler's own idea of either (`GET /api/reminders/schedule`). A muted row
 * (`notify = 0`) schedules nothing: the event stays on «قائمتي» but has no
 * alarm. `fires_on` is a full ISO instant (`runInstantForDate`, the same
 * zone-aware conversion the scheduled job itself uses), not a bare
 * `YYYY-MM-DD` — a mobile alarm
 * reading a date alone would have to invent the hour, which is exactly the
 * drift «تحسبها الخادم» exists to prevent. An event whose type has
 * `notify_countdown = 0` is absent from the result entirely — there is
 * nothing to schedule for it (story 4) — and an event with no offset left to
 * fire (it already happened, or every offset already passed) is dropped
 * rather than returned empty.
 */
async function scheduleForUser(userId) {
  const rows = await db.query(
    `SELECT e.id, e.title, e.event_date, DATEDIFF(e.event_date, CURDATE()) AS days_left
       FROM event_reminders r
       JOIN events e ON e.id = r.event_id
       JOIN occasion_types ot ON ot.id = e.occasion_type_id
      WHERE r.user_id = ? AND r.notify = 1 AND ot.notify_countdown = 1
      ORDER BY e.event_date ASC, e.id ASC`,
    [userId]
  );

  return rows
    .map(row => {
      const daysLeft = Number(row.days_left);
      const offsets = COUNTDOWN_OFFSETS
        .filter(offset => offset <= daysLeft)
        .map(offset => ({
          days_before: offset,
          fires_on: runInstantForDate(subtractDays(row.event_date, offset)).toISOString()
        }));
      return { event_id: row.id, title: row.title, event_date: row.event_date, offsets };
    })
    .filter(entry => entry.offsets.length > 0);
}

/** «مناسبة جديدة» فرادى حتى هذا العدد في اليوم لكل محافظة؛ ما بعده يُجمَع في إشعار ملخّص واحد يتحدّث. */
const NEW_EVENTS_DAILY_SINGLES = 3;

async function todayString(connection = null) {
  if (connection) {
    const [rows] = await connection.execute("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today");
    return rows[0].today;
  }
  const { today } = await db.queryOne("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today");
  return today;
}

/**
 * محافظة المناسبة نفسها (`events.region_id`، NOT NULL) — تُقرأ هنا مرّة واحدة
 * لا من حقل يُمرّره المستدعي، فلا تُبنى نسخة ثانية من «محافظة المناسبة» في
 * المسارات، ولا يختلف الحكم بين النشر من التطبيق والاعتماد من اللوحة (#161).
 * `null` لمناسبة غير موجودة — حارسٌ دفاعي يجعل التقييد معطَّلاً كما كان.
 * `connection` اختياري كجارتها `markAnnounced`: يُمرَّر داخل معاملة الإعلان
 * بقراءة قفل حاضرة. القراءة العادية تحت `REPEATABLE READ` تنشئ لقطة قبل انتظار
 * قفل المحافظة، فيبقى عدّاد المعاملة المنتظرة قديماً بعد أن يفرج السابق القفل.
 */
async function eventRegionId(eventId, connection = null) {
  if (connection) {
    const [rows] = await connection.execute('SELECT region_id FROM events WHERE id = ? FOR UPDATE', [eventId]);
    return rows.length ? rows[0].region_id : null;
  }
  const row = await db.queryOne('SELECT region_id FROM events WHERE id = ?', [eventId]);
  return row ? row.region_id : null;
}

/**
 * هل المناسبة «بالرابط فقط» (تذكرة #166)؟ تُقرأ من الصفّ نفسه لا من حقل يُمرّره
 * المستدعي، بالسبب نفسه الذي جعل `eventRegionId` تُقرأ منه: حكم واحد من أي مسار
 * (النشر من التطبيق والاعتماد من اللوحة). `false` لمناسبة غير موجودة — حارس
 * دفاعي كجاره، فلا يصمت إعلان كان يخرج.
 */
async function eventIsLinkOnly(eventId) {
  const row = await db.queryOne("SELECT visibility FROM events WHERE id = ? AND visibility = 'link_only'", [eventId]);
  return Boolean(row);
}

/**
 * «مناسبة جديدة» لكل مستخدم أبقى هذا النوع مفعّلاً (`users.notify_new_events`)،
 * عدا ناشرها — عند أول اعتماد فقط (`events.first_approved_at`، يحرسه
 * المستدعي). أول ثلاث مناسبات في اليوم في المحافظة تصل فرادى (`event_new_<id>`)؛ من
 * الرابعة يتحدّث إشعار ملخّص واحد لكل مستخدم في كل محافظة
 * (`event_new_digest_<اليوم>_<regionId>`) ويعود «غير مقروء»، بدل أن تتكدّس
 * عشرة إشعارات في موسم الأعراس. يعيد ما
 * يحتاجه المُعلِن: النصّ، وهل يستحق دفعاً للأجهزة (الملخّص يُدفَع أول مرّة فقط)،
 * ومحافظة المناسبة كي يقيّد الدفع بها بدوره (`push.service.deliverToAll`).
 *
 * وتُقيَّد الصفوف بمحافظة المناسبة (تذكرة #161): مستخدم محافظته أخرى لا يُكتب
 * له صفّ، ومستخدم بلا محافظة يبقى يتلقّى الكل كما كان (قرار المالك). القيد
 * داخل `INSERT ... SELECT` نفسه لا فلترة بعد الجلب.
 *
 * **وعدّاد اليوم مقيَّد بالمحافظة نفسها** (تذكرة #161): الحصّة اليومية تُعَدّ
 * بمحافظة المناسبة، أي بما يصل أهلها فعلاً لا باعتمادات المنصّة كلها — وإلا
 * استهلكت محافظةٌ حصّةَ غيرها، فصار رابعُ مناسبات محافظةٍ ثانية ملخّصاً عن
 * مناسبات لم تصل أهلها، وأُخذ `push: extra === 1` («أول ملخّص يُدفَع») قبلهم.
 * وحين تغيب محافظة المناسبة (حارس `eventRegionId` الدفاعي) يصل الجميعَ
 * فتُعَدّ كل مناسبات اليوم كما كان.
 *
 * **والملخّص لكل محافظة كذلك** (تذكرة #161): مفتاحه يحمل محافظة المناسبة
 * (`event_new_digest_<اليوم>_<regionId>`، و`all` حين تغيب)، فعدّاد كل محافظة
 * يكتب صفّه هو. ومن بلا محافظة يتلقّى الكل، فيحصل على ملخّص مستقلّ لكل
 * محافظة بعدده الصحيح، لا صفٍّ واحد تكتب فوقه محافظةٌ ما كتبته أخرى، ويُدفَع
 * له ملخّص أول مرّة لكل محافظة (`extra === 1` على عدّاد محافظتها).
 *
 * و**«بالرابط فقط» لا تُعلَن إطلاقاً** (تذكرة #166): تُقرأ من الصفّ قبل أي
 * كتابة، فتخرج `null` فيصمت المسارَان معاً — لا صفّ `event_new`، ولا إشارة
 * لحظية للجميع، ولا دفع للأجهزة. ولا تصل إلى الحجز أدناه أصلاً، فلا تُعلَّم
 * `announced_at` ولا تدخل في عدّاد اليوم.
 *
 * **وعدّاد اليوم يعدّ ما أُعلن فعلاً** (تصحيح جولة #167): `announced_at` لا
 * `first_approved_at`، داخل محافظة المناسبة. اعتمادُ مناسبة بموعد نشر مستقبلي
 * لا يستهلك واحدة من الثلاث الفرادى ولا يدخل في `extra`، لأنها لم تظهر لأحد
 * بعد؛ وحين يبلغ موعدها وتُعلن تُعَدّ في يوم إعلانها لا في يوم اعتمادها.
 * و`visibility = 'public'` باقٍ في الشرط شبكةَ أمان، والمخفيّة لا تصل إلى
 * الحجز أصلاً.
 *
 * **والإعلان وحجزه في معاملة واحدة** (تصحيح جولة #167): بعد قفل صفّ المحافظة المشترك
 * `events.markAnnounced` — `UPDATE ... WHERE announced_at IS NULL` ذرّي، فلا
 * ينجح فيه إلا تشغيل واحد — ثم تُكتب صفوف الإشعارات في المعاملة نفسها. فإن
 * فشل أيُّ جزء بعد الحجز تراجعت المعاملة بالحجز معه، فلم يبقَ صفٌّ معلَّم
 * «أُعلن» بلا إعلان ولا استُبعد من المحاولة التالية (وهو ما كان يفقد الإعلان
 * نهائياً). و`null` تعني: «بالرابط فقط» أو «أعلنها تشغيل آخر للتوّ» — فلا بثّ
 * ولا دفع ثانٍ من المستدعي.
 */
async function notifyNewEvent({ id, title, town, created_by: createdBy = null }) {
  // المخفيّة تُقرأ أولاً وبلا محافظة: إعلانها يُعلِن وجودها لمن لا يراها.
  if (await eventIsLinkOnly(id)) return null;

  return db.transaction(async connection => {
    // صفّ المحافظة هو القفل المشترك لحصتها اليومية: قفل صفّ المناسبة وحده
    // يمنع إعلان المناسبة نفسها مرتين، لكنه لا يرتّب مناسبتين مختلفتين في
    // المحافظة ذاتها؛ بعد إعلانين كانتا تستطيعان كلتاهما رؤية العدد 3 وكتابة
    // إعلان فردي رابع. `events.region_id` غير قابل لـNULL، والصفّ موجود بمفتاح
    // أجنبي، لذلك `FOR UPDATE` يسلّسل تخصيص الحصة بلا قفل عالمي.
    const regionId = await eventRegionId(id, connection);
    if (regionId !== null) {
      await connection.execute('SELECT id FROM regions WHERE id = ? FOR UPDATE', [regionId]);
    }

    // الحجز بعد قفل الحصة وداخل قفل المناسبة: يعيد أيضاً فحص الأهلية الحالية،
    // فلا تُعلن دفعة قديمة صفّاً تأجّل موعده أو عاد للمراجعة أو أُخفي بعد جلبها.
    // مَن حجز الصفّ هو وحده يكتب صفوفه ولو تزامن المجدول ومسار الاعتماد.
    if (!(await events.markAnnounced(id, connection))) return null;

    // العدّاد أدناه مقيَّد بالمحافظة المقفلة، وشرط الإدراج في الفرعين يستعملها
    // هي نفسها — قراءة واحدة تكفي الاثنين.
    // العدّاد يعدّ ما أُعلن اليوم لا ما اعتُمد: الحجز أعلاه كتب `announced_at`
    // على هذا الصفّ، فهو محسوب في عدّاده هو، والاعتماد المستقبلي غير المحسوب
    // أصلاً — كما يقتضي معيار «الاعتماد قبل الموعد لا يُعلن».
    const [countRows] = await connection.execute(
      `SELECT COUNT(*) AS total FROM events
        WHERE announced_at >= CURDATE() AND announced_at < CURDATE() + INTERVAL 1 DAY
          AND visibility = 'public'
          AND (? IS NULL OR region_id = ?)`,
      [regionId, regionId]
    );
    const publishedToday = Number(countRows[0].total);

    if (publishedToday <= NEW_EVENTS_DAILY_SINGLES) {
      const notificationTitle = 'مناسبة جديدة';
      const body = `تم نشر مناسبة جديدة: "${title}" في ${town}`;
      await connection.execute(
        `INSERT INTO notifications (user_id, event_id, type, title, body, dedupe_key)
         SELECT id, ?, ?, ?, ?, ?
           FROM users
          WHERE id <> ? AND notify_new_events = 1
            AND (? IS NULL OR users.region_id IS NULL OR users.region_id = ?)
         ON DUPLICATE KEY UPDATE notifications.id = notifications.id`,
        [id, TYPES.EVENT_NEW, notificationTitle, body, `event_new_${id}`, createdBy ?? 0, regionId, regionId]
      );
      return { title: notificationTitle, body, eventId: id, excludeUserId: createdBy, regionId, push: true };
    }

    const extra = publishedToday - NEW_EVENTS_DAILY_SINGLES;
    const notificationTitle = 'مناسبات جديدة اليوم';
    const body = `نُشرت اليوم مناسبات جديدة أخرى (${extra}) — آخرها "${title}" في ${town}`;
    await connection.execute(
      `INSERT INTO notifications (user_id, event_id, type, title, body, dedupe_key)
       SELECT id, NULL, ?, ?, ?, ?
         FROM users
        WHERE id <> ? AND notify_new_events = 1
          AND (? IS NULL OR users.region_id IS NULL OR users.region_id = ?)
       ON DUPLICATE KEY UPDATE title = ?, body = ?, is_read = 0, created_at = CURRENT_TIMESTAMP`,
      [
        TYPES.EVENT_NEW_DIGEST, notificationTitle, body, `event_new_digest_${await todayString(connection)}_${regionId ?? 'all'}`, createdBy ?? 0,
        regionId, regionId,
        notificationTitle, body
      ]
    );
    return { title: notificationTitle, body, eventId: null, excludeUserId: createdBy, regionId, push: extra === 1 };
  });
}

/**
 * «بدأ البث المباشر» لكل مستخدم أبقى `users.notify_new_events` مفعّلاً
 * (plan26-9 §2) — مرّة واحدة في اليوم كحدّ أقصى: `date` هو تاريخ القدس
 * (`jerusalemDateString`، لا CURDATE الذي يقرأ منطقة جلسة MySQL)، والمفتاح
 * `live_started_<date>` واحد لكل المستخدمين. تمديد الموعد أو تعديل العنوان
 * في اليوم نفسه لا يكتب شيئاً: إن وُجد أي صفّ بهذا المفتاح فالإعلان قد خرج
 * اليوم، فلا صفوف جديدة — ولا لمن فعّل الإشعارات بعده، كي لا يُدفَع الإعلان
 * للجميع مرّة ثانية بسببه. `ON DUPLICATE KEY` يبقى شبكة الأمان لحفظين
 * متزامنين. يعيد ما يحتاجه المُعلِن، و`recipients` = 0 يعني «لا تُعلِن».
 */
async function notifyLiveStarted({ title, date }) {
  const notificationTitle = 'بدأ البث المباشر';
  const body = `${title} — اضغط لمشاهدة البث`;
  const dedupeKey = `live_started_${date}`;

  const alreadySent = await db.queryOne(
    'SELECT id FROM notifications WHERE type = ? AND dedupe_key = ? LIMIT 1',
    [TYPES.LIVE_STARTED, dedupeKey]
  );
  if (alreadySent) return { recipients: 0, title: notificationTitle, body };

  const { affectedRows } = await db.execute(
    `INSERT INTO notifications (user_id, event_id, type, title, body, dedupe_key)
     SELECT id, NULL, ?, ?, ?, ?
       FROM users
      WHERE notify_new_events = 1
     ON DUPLICATE KEY UPDATE notifications.id = notifications.id`,
    [TYPES.LIVE_STARTED, notificationTitle, body, dedupeKey]
  );

  logger.info('live.started.notify', { date, recipients: affectedRows });
  return { recipients: affectedRows, title: notificationTitle, body };
}

/** أسماء الحقول كما يفهمها المتابع في «ما الذي تغيّر» — مفاتيح OCCASION_FIELDS ثابتة، فالعبارة ثابتة معها. */
const CHANGE_PHRASES = {
  title: 'العنوان',
  family_clan: 'العائلة',
  location_name: 'المكان',
  secondary_location_name: 'المكان الإضافي',
  event_date: 'التاريخ',
  event_end_date: 'تاريخ الانتهاء',
  youth_party_date: 'موعد سهرة الشباب',
  extra_days: 'أيام المناسبة',
  dinner_time: 'وقت العشاء',
  poster_url: 'الصورة',
  audio_url: 'المقطع الصوتي',
  audio_title: 'عنوان المقطع',
  artist_name: 'الفنان',
  artist_image_url: 'صورة الفنان',
  host_phone: 'رقم التواصل',
  honorees: 'أصحاب المناسبة'
};

/** «تغيّر المكان والتاريخ» — ما يُفهَم فقط؛ حقل تقني (الإحداثيات مثلاً) لا يُذكر باسمه. */
function describeChanges(changedFields) {
  const phrases = [...new Set(changedFields.map(field => CHANGE_PHRASES[field]).filter(Boolean))];
  return phrases.length ? `تغيّر ${phrases.slice(0, 3).join(' و')}` : 'تحدّثت التفاصيل';
}

/**
 * «ذكّرني» يعني «أبلِغني بما يتغيّر»: كل متابع **غير مكتوم** لمناسبة معتمدة
 * يُبلَّغ بتعديل لم يُرجعها إلى المراجعة — عدا من عدّلها. صفّ مكتوم (`notify = 0`)
 * لا يصل إليه شيء: يبقى في «قائمتي» فقط. تعديل التاريخ أو المكان يصل عند
 * اعتماده (admin.service.js) لا قبله، كي لا يُبلَّغ الناس بما لم يؤكَّد بعد.
 * إشعار واحد لكل متابع في اليوم (`event_updated_<id>_<اليوم>`): عشرة
 * تصحيحات متتالية لا تصير عشرة إشعارات — لكن التعديل اللاحق لا يضيع: يُحدِّث
 * نصّ ذلك الإشعار بآخر ما تغيّر ويعيده غير مقروء (بلا بثّ ولا دفع ثانٍ).
 */
async function notifyEventFollowersOnUpdate(eventId, { title, changedFields = [], updatedBy = null }) {
  const followers = await db.query(
    'SELECT DISTINCT user_id FROM event_reminders WHERE event_id = ? AND notify = 1 AND user_id <> ?',
    [eventId, updatedBy ?? 0]
  );
  if (!followers.length) return [];

  const notificationTitle = `تحديث على "${title}"`;
  const body = `${describeChanges(changedFields)} — اضغط لرؤية التفاصيل`;
  const dedupeKey = `event_updated_${eventId}_${await todayString()}`;

  const results = [];
  for (const { user_id: userId } of followers) {
    const row = await create({ userId, eventId, type: TYPES.EVENT_UPDATED, title: notificationTitle, body, dedupeKey });
    if (row.inserted) results.push({ id: row.id, user_id: userId, title: notificationTitle, body, event_id: eventId });
  }
  if (results.length < followers.length) {
    await db.execute(
      'UPDATE notifications SET title = ?, body = ?, is_read = 0 WHERE type = ? AND dedupe_key = ?',
      [notificationTitle, body, TYPES.EVENT_UPDATED, dedupeKey]
    );
  }
  return results;
}

/**
 * «قوّي مناسبتك»: ما ينقص المناسبة مرتّباً بأثره على ظهورها، وبعبارة تُقرأ
 * بعد «أضف». حقل لا يعرضه نوع المناسبة لا يُطلب أبداً (العزاء بلا سهرة شباب).
 */
const NUDGE_FIELDS = [
  { key: 'youth_party_date', phrase: 'موعد سهرة الشباب', missing: e => !e.youth_party_date },
  { key: 'poster_url', phrase: 'صورة للمناسبة', missing: e => !e.poster_url || e.poster_url === e.default_poster_url },
  { key: 'audio_url', phrase: 'شيلة أو مقطعاً صوتياً', missing: e => !e.audio_url },
  { key: 'artist_name', phrase: 'اسم الفنان', missing: e => !e.artist_name },
  { key: 'host_phone', phrase: 'رقماً للتواصل', missing: e => !e.host_phone },
  { key: 'dinner_time', phrase: 'وقت العشاء', missing: e => !e.dinner_time },
  { key: 'location_name', phrase: 'اسم المكان', missing: e => !e.location_name || e.location_name === 'سيُحدَّد لاحقاً' }
];

/** لا «قوّي مناسبتك» لمناسبة بقي لها أقل من هذا — لا وقت لتحسينها. */
const NUDGE_MIN_DAYS_LEFT = 2;

/**
 * يكتب «قوّي مناسبتك» لناشر مناسبة معتمدة ينقصها شيء يعرضه نوعها —
 * `stage` 1 عند أول اعتماد، و2 مرّة واحدة بعد يومين إن بقي النقص (الجدولة).
 * لا شيء لنوع حزين (العزاء)، ولا لمناسبة بلا ناشر، ولا قبل موعدها بأقل من
 * يومين. المفتاح `event_nudge_<id>_<stage>` يجعل كل مرحلة مرّة واحدة في
 * العمر مهما تكرّر النداء. يعيد صفّ الإشعار للإعلان عنه، أو null.
 */
async function createEventNudge(eventId, stage) {
  const event = await db.queryOne(
    `SELECT e.id, e.title, e.status, e.created_by, e.youth_party_date, e.poster_url, e.audio_url, e.artist_name,
            e.host_phone, e.dinner_time, e.location_name, ot.id AS type_id, ot.tone, ot.default_poster_url,
            DATEDIFF(e.event_date, CURDATE()) AS days_left
       FROM events e
       JOIN occasion_types ot ON ot.id = e.occasion_type_id
      WHERE e.id = ?`,
    [eventId]
  );
  if (!event || event.status !== 'approved' || !event.created_by || event.tone === 'solemn') return null;
  if (Number(event.days_left) < NUDGE_MIN_DAYS_LEFT) return null;

  const visibleRows = await db.query(
    'SELECT field_key FROM occasion_type_fields WHERE occasion_type_id = ? AND is_visible = 1',
    [event.type_id]
  );
  const visible = new Set(visibleRows.map(row => row.field_key));
  const missing = NUDGE_FIELDS.filter(field => visible.has(field.key) && field.missing(event)).slice(0, 2);
  if (!missing.length) return null;

  const wanted = missing.map(field => field.phrase).join(' و');
  const title = 'قوّي مناسبتك';
  const body = stage === 1
    ? `أضف ${wanted} إلى "${event.title}" — المناسبات المكتملة تظهر أجمل وتصل لناس أكثر`
    : `"${event.title}" ما زالت تنقصها: ${wanted} — أضفها الآن لتكتمل قبل الموعد`;
  const row = await create({
    userId: event.created_by,
    eventId,
    type: TYPES.EVENT_NUDGE,
    title,
    body,
    dedupeKey: `event_nudge_${eventId}_${stage}`
  });
  return row.inserted ? { id: row.id, user_id: event.created_by, title, body, event_id: eventId } : null;
}

/** مناسبات حان تذكيرها الثاني: وصل ناشرَها الأولُ قبل يومين على الأقل، ولم يمضِ على اعتمادها شهر. */
async function listEventsDueSecondNudge() {
  const rows = await db.query(
    `SELECT e.id
       FROM events e
      WHERE e.status = 'approved' AND e.created_by IS NOT NULL
        AND e.first_approved_at <= NOW() - INTERVAL ? DAY
        AND e.first_approved_at >= NOW() - INTERVAL 30 DAY
        AND DATEDIFF(e.event_date, CURDATE()) >= ?
        AND EXISTS (SELECT 1 FROM notifications n
                     WHERE n.user_id = e.created_by AND n.dedupe_key = CONCAT('event_nudge_', e.id, '_1'))
      ORDER BY e.id ASC`,
    [NUDGE_MIN_DAYS_LEFT, NUDGE_MIN_DAYS_LEFT]
  );
  return rows.map(row => row.id);
}

/** تفضيلات الإشعارات لصاحب الحساب نفسه — اليوم مفتاح واحد: «مناسبة جديدة» للجميع. */
async function getPreferences(userId) {
  const row = await db.queryOne('SELECT notify_new_events FROM users WHERE id = ?', [userId]);
  if (!row) throw ApiError.notFound('المستخدم غير موجود');
  return { notify_new_events: Boolean(row.notify_new_events) };
}

async function setPreferences(userId, { notifyNewEvents }) {
  await db.execute('UPDATE users SET notify_new_events = ? WHERE id = ?', [notifyNewEvents ? 1 : 0, userId]);
  return getPreferences(userId);
}

/**
 * يُنشئ إشعاراً لمتابعي ديوان العائلة عند نشر مناسبة جديدة تابعة له
 * (بإقصاء صاحب المناسبة، وبمفتاح `dedupe_key` يمنع التكرار).
 * يعيد الصفوف المُدرجة فعلاً ليُبثّ لكل متابع عبر `announceNotification`.
 */
async function notifyDiwanEvent({ diwan, event }) {
  if (!diwan || !event || event.visibility === 'link_only') return [];
  const followers = await db.query(
    'SELECT user_id FROM diwan_follows WHERE diwan_id = ? AND user_id <> ?',
    [diwan.id, event.created_by ?? 0]
  );
  if (!followers.length) return [];

  const title = `مناسبة جديدة في ${diwan.name}`;
  const body = `${event.title}${event.town ? ` — ${event.town}` : ''}`;
  const dedupeKey = `diwan_event_${event.id}`;
  const inserted = [];

  for (const row of followers) {
    const res = await create({
      userId: row.user_id,
      eventId: event.id,
      type: TYPES.DIWAN_EVENT,
      title,
      body,
      dedupeKey
    });
    if (res.inserted) {
      inserted.push({ id: res.id, user_id: row.user_id, title, body, event_id: event.id });
    }
  }
  return inserted;
}

/**
 * يُنشئ إشعاراً لمتابعي ديوان العائلة عند نشر تنويه جديد داخل الديوان
 * (بإقصاء كاتب التنويه، وبمفتاح `dedupe_key` يمنع التكرار).
 */
async function notifyDiwanNotice({ diwan, notice, actorUserId = null }) {
  if (!diwan || !notice) return [];
  const followers = await db.query(
    'SELECT user_id FROM diwan_follows WHERE diwan_id = ? AND user_id <> ?',
    [diwan.id, actorUserId ?? 0]
  );
  if (!followers.length) return [];

  const title = `تنويه من ${diwan.name}`;
  const body = notice.title;
  const dedupeKey = `diwan_notice_${notice.id}`;
  const inserted = [];

  for (const row of followers) {
    const res = await create({
      userId: row.user_id,
      eventId: null,
      type: TYPES.DIWAN_NOTICE,
      title,
      body,
      dedupeKey
    });
    if (res.inserted) {
      inserted.push({ id: res.id, user_id: row.user_id, title, body, event_id: null });
    }
  }
  return inserted;
}

module.exports = {
  listForUser,
  markRead,
  markAllRead,
  deleteNotification,
  clearAll,
  TYPES,
  DAILY_SCHEDULED_CAP,
  COUNTDOWN_OFFSETS,
  create,
  createScheduled,
  scheduleForUser,
  NEW_EVENTS_DAILY_SINGLES,
  notifyNewEvent,
  notifyLiveStarted,
  notifyDiwanEvent,
  notifyDiwanNotice,
  notifyEventFollowersOnUpdate,
  createEventNudge,
  listEventsDueSecondNudge,
  getPreferences,
  setPreferences,
  describeChanges
};

