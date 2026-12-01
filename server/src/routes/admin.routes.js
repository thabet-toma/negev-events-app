'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const admin = require('../services/admin.service');
const adminScope = require('../services/adminScope.service');
const townsService = require('../services/towns.service');
const broadcastsService = require('../services/broadcasts.service');
const events = require('../services/events.service');
const auth = require('../services/auth.service');
const notificationsService = require('../services/notifications.service');
const diwans = require('../services/diwans.service');
const activity = require('../services/activity.service');
const facebook = require('../services/facebook.service');
const scheduler = require('../jobs/scheduler');
const realtime = require('../realtime');
const { announceNotification, announceNewEvent } = require('../realtime/announce');
const { requireAdmin, requireSuperAdmin } = require('../middleware/auth');
const { cleanString, requireFields, parseId, parseFlag, optionalDateTime, requireDate } = require('../middleware/validate');
const logger = require('../utils/logger');
const { EVENT_STATUSES } = require('../constants');

const router = express.Router();

router.post('/admin/login', asyncHandler(async (req, res) => {
  requireFields(req.body, ['pin_code']);

  const result = await auth.adminLogin({
    phone_number: cleanString(req.body.phone_number, 20),
    pin_code: cleanString(req.body.pin_code, 20)
  });

  res.json({ success: true, ...result });
}));

// Everything below requires an admin token.
router.use('/admin', requireAdmin);

/**
 * Who am I and what do I administer. The panel needs this to say «تدير: رهط ·
 * اللقية» and to offer a town picker holding exactly the caller's towns —
 * neither of which can be inferred from the scoped lists, because a town that
 * was assigned but has no events yet would simply be missing from them. That
 * inference would fail worst for a brand-new admin, who is exactly the person
 * an empty panel confuses (#36).
 */
router.get('/admin/me', asyncHandler(async (req, res) => {
  res.json({
    success: true,
    role: req.user.role,
    towns: await adminScope.listTownsFor(req.user)
  });
}));

router.get('/admin/stats', asyncHandler(async (req, res) => {
  res.json({ success: true, stats: await admin.stats(req.user) });
}));

router.get('/admin/events', asyncHandler(async (req, res) => {
  const status = cleanString(req.query.status, 20);
  if (status && !EVENT_STATUSES.includes(status)) {
    throw ApiError.badRequest('حالة غير صالحة');
  }
  res.json({ success: true, events: await admin.listEvents(status, req.user) });
}));

router.patch('/admin/events/:id/status', asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const status = cleanString(req.body.status, 20);

  if (!EVENT_STATUSES.includes(status)) {
    throw ApiError.badRequest('حالة غير صالحة');
  }

  // 404s before touching anything else if this event doesn't exist or sits
  // outside req.user's towns — a 403 here would confirm to an out-of-scope
  // admin that the event exists at all (spec rule 3).
  await adminScope.assertEventInScope(req.user, eventId);

  // Only meaningful on a rejection (story 8) — an approval never needed one,
  // and cleanString on a field the body doesn't carry is already null.
  const reason = status === 'rejected' ? cleanString(req.body.reason, 500) : null;

  // Possible-duplicate guard: nothing goes live while it looks like an event
  // already published or queued, unless the admin resends with
  // `confirm_duplicate` — and that choice is logged (same guard as an
  // admin's own publish in POST /events). Re-approving an approved event
  // publishes nothing new, so it is not checked.
  let duplicates = [];
  if (status === 'approved') {
    const existing = await events.getEventForEdit(eventId);
    if (existing.status !== 'approved') {
      [duplicates] = await events.findPossibleDuplicates([existing], {
        scope: await adminScope.townScopeClause(req.user, 'e')
      });
      if (duplicates.length && !parseFlag(req.body.confirm_duplicate)) {
        logger.info('admin.duplicate_blocked', { eventId, duplicateIds: duplicates.map(d => d.id) });
        throw events.possibleDuplicateError(duplicates);
      }
    }
  }

  const { event, notifications, isFirstApproval } = await admin.updateEventStatus(eventId, status, {
    reason, actingUserId: req.user.id
  });
  if (status === 'approved' || status === 'rejected') {
    await activity.record({ actorId: req.user.id, action: `event_${status}`, eventId, details: reason });
  }
  if (duplicates.length) {
    await activity.record({
      actorId: req.user.id,
      action: 'event_duplicate_override',
      eventId,
      details: duplicates.map(d => `#${d.id}`).join('، ')
    });
  }
  if (status === 'approved' && isFirstApproval) {
    // «بالرابط فقط» لا تُعلَن (تذكرة #166): `notifyNewEvent` يعيد `null`، فتصمت
    // الإشارة اللحظية وصفّ الإشعار والدفع معاً — كما في النشر من التطبيق.
    //
    // و**الاعتماد قبل الموعد لا يُعلن** (تذكرة #167): صفّ له `publish_at` مستقبلي
    // يبقى غائباً عن كل قائمة عامة، ولا يجوز أن يسمع به أحد — ولا إشارةً لحظية
    // تحمل عنوانه — قبل موعده. البوابة تُقرأ من الصفّ نفسه بساعة القدس
    // المُمرَّرة مُعامَلةً (`publishGateOpen`)، والمجدول وحده يُعلنه حين يبلغ موعده.
    if (await events.publishGateOpen(eventId)) {
      const diwan = event.visibility === 'public' ? await diwans.resolveOrCreateForEvent(event) : null;
      const announcement = await notificationsService.notifyNewEvent(event);
      if (announcement) {
        realtime.emit('new_event_created', {
          id: event.id,
          title: event.title,
          groom_name: event.groom_name,
          town: event.town,
          event_date: event.event_date
        });
        announceNewEvent(announcement);
        if (diwan) {
          const diwanNotifs = await notificationsService.notifyDiwanEvent({ diwan, event });
          diwanNotifs.forEach(announceNotification);
        }
      }
    }
    const nudge = await notificationsService.createEventNudge(event.id, 1);
    if (nudge) notifications.push(nudge);
    facebook.publishEventSafely(event);
  }

  // A contentless signal per recipient, never the notification's own
  // title/body: realtime.emit has no rooms and reaches every connected
  // client (realtime/index.js), so any text here would leak to a socket that
  // never should have seen it. A connected client just re-fetches its own
  // GET /api/notifications — the same shape issue #85's town_broadcast uses.
  for (const notification of notifications) {
    announceNotification(notification);
  }

  const label = { approved: 'معتمدة ومنشورة', rejected: 'مرفوضة', pending: 'بانتظار المراجعة' }[status];
  res.json({ success: true, message: `تم تحديث حالة المناسبة إلى (${label})`, event });
}));

router.get('/admin/events/:id/amendments', asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  await adminScope.assertEventInScope(req.user, eventId);
  res.json({ success: true, amendments: await events.listAmendments(eventId) });
}));

router.delete('/admin/events/:id', asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  await adminScope.assertEventInScope(req.user, eventId);
  // يُسجَّل قبل الحذف — السجل يلتقط عنوان المناسبة من صفّها وهو ما زال موجوداً.
  await activity.record({ actorId: req.user.id, action: 'event_deleted', eventId });
  await admin.deleteEvent(eventId);
  res.json({ success: true, message: 'تم حذف المناسبة بالكامل' });
}));

router.patch('/admin/events/:id/owner', asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const newOwnerId = parseId(req.body.user_id, 'معرّف المستخدم الجديد');

  await adminScope.assertEventInScope(req.user, eventId);

  const event = await admin.transferEventOwnership(eventId, newOwnerId);
  const newOwner = await auth.findById(newOwnerId);
  await activity.record({
    actorId: req.user.id, action: 'event_owner_changed', eventId,
    details: newOwner ? newOwner.full_name : null
  });
  res.json({ success: true, message: 'تم نقل ملكية المناسبة بنجاح', event });
}));

/**
 * «مناسبة كبرى» (تذكرة #171): الأدمن يبرز مناسبة حتى تاريخ يحدّده، بلا دفع.
 *
 * خلف `requireAdmin` (حارس الراوتر أعلاه) **وضمن النطاق**: `assertEventInScope`
 * أولاً، فمناسبة خارج بلدات الأدمن تُردّ 404 لا 403 — لا يُؤكَّد وجودُ ما لا
 * يملكه (نفس قاعدة `/status` و`/owner` و`/amendments`). ثم يُتحقَّق من شكل
 * التاريخ في `validate.js` (`requireDate`) لا يدوياً، و`null` (أو نصّ فارغ)
 * إلغاءٌ صريح. والكتابة وإعادة حساب `is_featured` في الخدمة.
 */
router.patch('/admin/events/:id/featured', asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');

  // النطاق قبل قراءة الجسم: طلب من أدمن خارج النطاق يُردّ 404 أياً كان جسمه،
  // فلا يكشف ردُّه أن معرّف المناسبة موجود أصلاً.
  const event = await adminScope.assertEventInScope(req.user, eventId);

  const featuredUntil = req.body.featured_until === null || req.body.featured_until === ''
    ? null
    : requireDate(req.body.featured_until, 'تاريخ انتهاء الإبراز');

  const updated = await events.setEventFeatured(event, featuredUntil);

  res.json({
    success: true,
    message: featuredUntil ? 'تم إبراز المناسبة كمناسبة كبرى' : 'تم إلغاء إبراز المناسبة',
    event: updated
  });
}));

router.get('/admin/comments', asyncHandler(async (req, res) => {
  res.json({ success: true, comments: await admin.listComments(req.user) });
}));

// DELETE /admin/comments/:id is intentionally gone — it hard-deleted a row
// and bypassed the moderation system (`status='hidden'` + `moderated_by`)
// #20 step 5 already built. The replacement is a town-admin-aware widening
// of `PATCH /api/events/:id/congratulations/:cid`, owned by a sibling agent.

router.get('/admin/users', requireSuperAdmin, asyncHandler(async (req, res) => {
  res.json({ success: true, users: await admin.listUsers() });
}));

/**
 * Fulfils an erasure request from the panel — the same deletion the account
 * holder can perform from the app, with no PIN (the super_admin is not the
 * account holder). Guarded by `requireSuperAdmin` here, never by the router's
 * weaker `requireAdmin`: deleting an account is not town-scoped moderation.
 *
 * Self-deletion is refused rather than silently allowed: a super_admin pressing
 * this on their own row would lock the platform out of its own panel, and the
 * app's own «حذف حسابي» already covers that intention with a PIN check.
 */
router.delete('/admin/users/:id', requireSuperAdmin, asyncHandler(async (req, res) => {
  const userId = parseId(req.params.id, 'معرّف المستخدم');

  if (Number(userId) === Number(req.user.id)) {
    throw ApiError.badRequest('استخدم «حذف حسابي» من التطبيق لحذف حسابك');
  }

  await auth.deleteAccountAsAdmin(userId, req.user.id);
  res.json({ success: true, message: 'تم حذف الحساب وبياناته الشخصية' });
}));

/**
 * The only path that changes `users.role` — promotes a user to `admin` or
 * demotes an `admin`/`super_admin` back to `user`. `super_admin` is never
 * grantable here (only `seed.js` creates one). Guarded on this router
 * itself, not via the shared `requireSuperAdmin` middleware: a non-super
 * `admin` caller (who already cleared the router's own `requireAdmin` above)
 * gets 404, not 403 — same reasoning as `adminScope.service.js`, this
 * project never confirms the existence of a capability the caller does not
 * own. `requireAdmin` is attached here too, redundant with line 29's
 * router-wide `router.use('/admin', requireAdmin)` today, but it means this
 * route still rejects cleanly instead of throwing on `req.user` being
 * undefined if that line ever moves or this route is ever relocated.
 */
router.patch('/admin/users/:id/role', requireAdmin, asyncHandler(async (req, res) => {
  if (req.user.role !== 'super_admin') {
    throw ApiError.notFound('المستخدم غير موجود');
  }

  const targetUserId = parseId(req.params.id, 'معرّف المستخدم');
  const role = cleanString(req.body.role, 20);

  if (!['admin', 'user'].includes(role)) {
    throw ApiError.badRequest('رتبة غير صالحة');
  }

  if (role === 'admin') {
    const user = await admin.promoteToAdmin(targetUserId, req.user.id);
    return res.json({
      success: true,
      user,
      message: 'تمت ترقية المستخدم إلى أدمن — أدمن جديد لا يملك أي بلدة هنا، فلن يرى ولا يعتمد شيئاً حتى تُسنِد له بلدة واحدة على الأقل'
    });
  }

  const user = await admin.demoteToUser(targetUserId, req.user.id);
  res.json({ success: true, user, message: 'تم إلغاء صلاحيات الإدارة عن هذا المستخدم' });
}));

/** `duration` (one of broadcastsService.BROADCAST_DURATIONS) wins over a raw `expires_at` when both are sent; neither given means a quiet broadcast (`expires_at = NULL`, story 26). */
function resolveBroadcastExpiry(body) {
  const duration = cleanString(body.duration, 20);
  if (duration) return broadcastsService.durationToExpiresAt(duration);
  if (body.expires_at !== undefined) {
    return broadcastsService.validateExpiresAt(optionalDateTime(body.expires_at, 'موعد انتهاء الشريط'));
  }
  return null;
}

/**
 * Broadcasts a general announcement — no longer super_admin-only (story 23):
 * the guard here is the router-wide `requireAdmin` from line 29, and the
 * AUDIENCE, not the router, decides who reaches whom. Both roles go through
 * the same service call below; this route only hands over `req.user` and the
 * towns the body named.
 *
 * A super_admin naming nothing keeps one row with `scope_town = NULL` (story
 * 22 — everyone). Naming a governorate (issue #128) narrows the audience to
 * that governorate's active towns, one row per town. A town admin names one or
 * more of its OWN towns — a town outside that scope is 404, never 403; naming
 * none defaults to all of the admin's towns; an admin holding zero towns is
 * refused outright, zero rows written, never a silent success (story 24).
 *
 * Every one of those decisions lives in `adminScope.resolveBroadcastTowns`
 * (never here), including the super_admin's global default.
 */
router.post('/admin/broadcast', asyncHandler(async (req, res) => {
  requireFields(req.body, ['message']);

  const title = cleanString(req.body.title, 200) || '📢 تنبيه عام من إدارة أعراسنا (مناسبات النقب)';
  const message = cleanString(req.body.message, 2000);

  const tone = cleanString(req.body.tone, 20) || 'info';
  if (!broadcastsService.BROADCAST_TONES.includes(tone)) {
    throw ApiError.badRequest('نغمة التعميم غير صالحة — الخيارات: عادي، عاجل، وقور');
  }

  const expiresAt = resolveBroadcastExpiry(req.body);

  let requestedTowns = [];
  if (req.body.towns !== undefined) {
    if (!Array.isArray(req.body.towns)) {
      throw ApiError.badRequest('قائمة البلدات غير صالحة');
    }
    requestedTowns = [...new Set(req.body.towns.map(town => cleanString(town, 100)).filter(Boolean))];
  }

  // Who actually receives this — resolved entirely inside adminScope.service.js,
  // never here (CLAUDE.md: "نطاق الأدمن المحلي داخل الاستعلام لا في الراوتر").
  const scopeTowns = await adminScope.resolveBroadcastTowns(req.user, requestedTowns);

  const rows = await broadcastsService.sendBroadcast({
    title, message, sentBy: req.user.id, expiresAt, tone, scopeTowns
  });

  const isGlobal = scopeTowns.length === 1 && scopeTowns[0] === null;
  if (isGlobal) {
    realtime.emit('system_broadcast', {
      title,
      message,
      time: new Date().toLocaleTimeString('ar-EG'),
      created_at: new Date().toISOString()
    });
  } else {
    // realtime.emit has no rooms — it reaches EVERY connected client
    // (realtime/index.js) — so a town-scoped broadcast's text must never
    // travel through it. This channel carries only what a client needs to
    // decide to re-fetch GET /api/broadcasts/live, which is scoped
    // server-side to the towns/user it actually applies to.
    for (const row of rows) {
      realtime.emit('town_broadcast', {
        id: row.id,
        scope_town: row.scope_town,
        tone: row.tone,
        expires_at: row.expires_at
      });
    }
  }

  res.json({ success: true, message: 'تم بث التعميم بنجاح', broadcasts: rows });
}));

router.post('/admin/notifications/run-reminders', asyncHandler(async (req, res) => {
  await scheduler.runDailyPass();
  res.json({ success: true, message: 'تم تشغيل جولة التذكيرات بنجاح' });
}));

// --- Admin ↔ town assignment — super_admin only, guarded on this router too
// so a weaker guard (like this file's own `requireAdmin` above) can never end
// up protecting these paths instead (same reasoning as occasionTypes.routes.js). --
router.use('/admin/admins', requireSuperAdmin);

router.get('/admin/admins', asyncHandler(async (req, res) => {
  res.json({ success: true, admins: await admin.listAdminsWithTowns() });
}));

router.put('/admin/admins/:id/towns', asyncHandler(async (req, res) => {
  const adminId = parseId(req.params.id, 'معرّف الأدمن');

  if (!Array.isArray(req.body.towns)) {
    throw ApiError.badRequest('قائمة البلدات غير صالحة');
  }

  const towns = [...new Set(req.body.towns.map(town => cleanString(town, 100)))];
  // Any town row (a disabled one may still sit in the unchanged set being
  // re-saved) or a region's own name — the latter lets a super_admin hand a
  // local admin the events filed with no known town.
  const knownPlaces = await townsService.knownPlaceNames();
  for (const town of towns) {
    if (!town || !knownPlaces.includes(town)) {
      throw ApiError.badRequest(`بلدة غير معروفة: ${town || ''}`);
    }
  }

  const savedTowns = await admin.setAdminTowns(adminId, towns);
  res.json({ success: true, towns: savedTowns, message: 'تم تحديث بلدات الأدمن بنجاح' });
}));

module.exports = router;
