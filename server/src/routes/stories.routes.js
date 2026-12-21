'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const stories = require('../services/stories.service');
const storyStudio = require('../services/storyStudio.service');
const { authenticate, optionalAuthenticate, requireSuperAdmin } = require('../middleware/auth');
const { regionIdForRequest } = require('../middleware/region');
const { cleanString, parseId, optionalDateTime, parseHttpUrl } = require('../middleware/validate');
const { STORY_LINK_PLATFORMS, FEED_AD_INTERVAL } = require('../constants');

const router = express.Router();

/**
 * طلب بلا `X-App-Version` هو عميل سبق ترويسة الإصدار (#20)، لا عميل #173: وجود
 * الترويسة لا قيمتها هو ما يهم — نفس قاعدة `isLegacyClient` في
 * `events.routes.js`، والقيمة تُقارَن في العميل وحده (ADR-0004).
 */
function isLegacyClient(req) {
  return !req.get('X-App-Version');
}

// Public and anonymous, and each call writes a row — same reasoning as
// congratulateLimiter, keyed by IP (via express-rate-limit's default
// keyGenerator) since there is no login to key on for an anonymous viewer.
const storyWriteLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'عدد الطلبات تجاوز الحد المسموح — يرجى المحاولة لاحقاً' }
});

// --- Public reads/writes --------------------------------------------

/**
 * شريط الستوريات هو سطح اكتشاف، فيتقيّد بمحافظة الطلب (تذكرة #122): ستوري
 * بلدة في محافظتها، وستوري بلا بلدة وإعلان المنصة في كل المحافظات.
 * `optionalAuthenticate` كي يرى المسجَّل محافظة حسابه بلا ترويسة، كما في
 * `/api/events`. **ولا يتقيّد** بطاقةُ الدخول أدناه (ستوري واحد مثبَّت
 * للمنصة كلها) ولا `/:id/view`.
 *
 * **وموضع الظهور (تذكرة #173):** كل ستوري يحمل `placement`، وردّ الطلب بلا
 * `X-App-Version` يحمل موضع `bar` وحده — مرشَّحاً في استعلام الخدمة لا هنا.
 */
router.get('/stories', optionalAuthenticate, asyncHandler(async (req, res) => {
  const regionId = await regionIdForRequest(req);
  res.json({
    success: true,
    stories: await stories.listPublicStories({ regionId, legacyOnly: isLegacyClient(req) }),
    // فاصل إعلان الموضع `feed` — مصدره `constants.js` وحده، ويُرسَل في الردّ
    // مع المواضع كي يبنيه العميل على قيمة الخادم (تذكرة #173). ويصل للعميل
    // القديم أيضاً: لا يضرّ، ويريده عميلٌ قادم يعرف المواضع بلا نشر خادم.
    feed_ad_interval: FEED_AD_INTERVAL
  });
}));

// The entry card: one story to show when the app opens — a super_admin's
// pinned one when it is still active, else the first of the strip. Registered
// right after the strip and before any `/stories/:id` GET route on purpose, so
// it can never be swallowed by an id pattern (there is none today).
router.get('/stories/entry-card', asyncHandler(async (req, res) => {
  res.json({ success: true, ...await stories.entryCard({ legacyOnly: isLegacyClient(req) }) });
}));

/**
 * The 2-second "watched" threshold this endpoint exists to enforce is
 * measured by the viewer's device, not the server — so this call is the
 * client reporting "this slide was watched", and the once-per-person-per-day
 * rule is what keeps that self-report honest (#20 step 8, decision ٥).
 */
router.post('/stories/:id/view', optionalAuthenticate, storyWriteLimiter, asyncHandler(async (req, res) => {
  const storyId = parseId(req.params.id, 'معرّف القصة');
  const deviceId = cleanString(req.body.device_id, 100);
  const userId = req.user ? req.user.id : null;

  if (!userId && !deviceId) {
    throw ApiError.badRequest('معرّف الجهاز مطلوب لتسجيل مشاهدة بلا حساب');
  }

  await stories.recordView(storyId, { userId, deviceId });
  res.json({ success: true });
}));

router.post('/stories/:id/click', optionalAuthenticate, storyWriteLimiter, asyncHandler(async (req, res) => {
  const storyId = parseId(req.params.id, 'معرّف القصة');
  const deviceId = cleanString(req.body.device_id, 100);
  const userId = req.user ? req.user.id : null;

  await stories.recordClick(storyId, { userId, deviceId });
  res.json({ success: true });
}));

router.post('/stories/:id/report', authenticate, asyncHandler(async (req, res) => {
  const storyId = parseId(req.params.id, 'معرّف القصة');
  await stories.reportStory(storyId, req.user.id);
  res.json({ success: true, message: 'تم استلام بلاغك' });
}));

// --- Admin -----------------------------------------------------------
// super_admin only (spec rule: stories rise to the structural/super_admin
// tier, not town-scoped moderation) — guarded on this router too, so a
// weaker guard registered elsewhere (e.g. admin.routes.js's requireAdmin)
// can never end up protecting these paths instead.

router.use('/admin/stories', requireSuperAdmin);

/** `expiry_preset` (one of stories.EXPIRY_PRESETS) wins over a raw `expires_at` when both are sent. */
function resolveExpiry(body) {
  const preset = cleanString(body.expiry_preset, 20);
  if (preset) return stories.presetToExpiresAt(preset);
  if (body.expires_at !== undefined) return optionalDateTime(body.expires_at, 'تاريخ الانتهاء');
  return undefined;
}

function parseOptionalEventId(value) {
  if (value === undefined || value === null || value === '') return null;
  return parseId(value, 'معرّف المناسبة');
}

/**
 * `target_url` reaches `href`, `window.open` and Flutter's `launchUrl`.
 * Every client already refuses non-http schemes except the mobile launcher
 * (which accepts any URI), so the scheme is enforced here — the one place
 * all three clients pass through. Empty clears the link; absent leaves it.
 */
function optionalTargetUrl(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  return parseHttpUrl(value, 'رابط الوجهة');
}

/** A closed list, same as occasion tones and broadcast tones — never free text. */
function optionalLinkPlatform(value) {
  if (value === undefined) return undefined;
  const platform = cleanString(value, 20);
  if (!platform) return null;
  if (!STORY_LINK_PLATFORMS.includes(platform)) {
    throw ApiError.badRequest('منصة الرابط غير معروفة');
  }
  return platform;
}

/**
 * The studio's two-step handshake: preview draws the exact card the publish
 * call will upload, so the admin approves the picture they will see rather
 * than a text description of it. Both steps are super_admin only through the
 * router guard above, and both accept the same free-text fields.
 */
function studioPayload(body) {
  const url = cleanString(body.url, 2000);
  if (!url) throw ApiError.badRequest('رابط الفيديو مطلوب');
  return {
    url,
    title: cleanString(body.title, 200),
    subtitle: cleanString(body.subtitle, 150),
    cta_label: cleanString(body.cta_label, 40),
    // الموضع خاماً حتى يتحقق منه `createStory` في الخدمة (قائمة مغلقة).
    placement: cleanString(body.placement, 20),
    clan: cleanString(body.clan, 150),
    town: cleanString(body.town, 100),
    is_ad: Boolean(body.is_ad),
    advertiser_name: cleanString(body.advertiser_name, 150),
    event_id: parseOptionalEventId(body.event_id),
    slide_duration_seconds: body.slide_duration_seconds === undefined
      ? undefined
      : parseId(body.slide_duration_seconds, 'مدة الشريحة')
  };
}

router.post('/admin/stories/studio/preview', asyncHandler(async (req, res) => {
  res.json({ success: true, ...await storyStudio.previewCampaign(studioPayload(req.body || {})) });
}));

router.post('/admin/stories/studio', asyncHandler(async (req, res) => {
  const input = studioPayload(req.body || {});
  if (input.is_ad && !input.advertiser_name) {
    throw ApiError.badRequest('اسم المعلن مطلوب لأي قصة إعلانية');
  }
  const { story, info } = await storyStudio.publishCampaign(req.user, input, {
    expiresAt: resolveExpiry(req.body || {})
  });
  res.status(201).json({ success: true, story, info, message: 'تم إنشاء قصة التسويق' });
}));

router.get('/admin/stories', asyncHandler(async (req, res) => {
  res.json({
    success: true,
    stories: await stories.listAllStoriesForAdmin(),
    expiry_presets: stories.EXPIRY_PRESETS
  });
}));

router.post('/admin/stories', asyncHandler(async (req, res) => {
  const title = cleanString(req.body.title, 200);
  if (!title) throw ApiError.badRequest('عنوان القصة مطلوب');

  const isAd = Boolean(req.body.is_ad);
  const advertiserName = cleanString(req.body.advertiser_name, 150);
  if (isAd && !advertiserName) {
    throw ApiError.badRequest('اسم المعلن مطلوب لأي قصة إعلانية');
  }

  const story = await stories.createStory({
    title,
    clan: cleanString(req.body.clan, 150),
    town: cleanString(req.body.town, 100),
    image: cleanString(req.body.image, 2000),
    is_live: Boolean(req.body.is_live),
    event_id: parseOptionalEventId(req.body.event_id),
    expires_at: resolveExpiry(req.body),
    advertiser_name: advertiserName,
    is_ad: isAd,
    target_url: optionalTargetUrl(req.body.target_url),
    link_platform: optionalLinkPlatform(req.body.link_platform),
    cta_label: cleanString(req.body.cta_label, 40),
    // الموضع يُترك خاماً للخدمة: التحقق من القائمة المغلقة في
    // `stories.service.js` وحده، فيمرّ عليه كل مسار إنشاء (عام وستوديو).
    placement: cleanString(req.body.placement, 20),
    slide_duration_seconds: req.body.slide_duration_seconds === undefined
      ? undefined
      : parseId(req.body.slide_duration_seconds, 'مدة الشريحة')
  });

  res.status(201).json({ success: true, story, message: 'تم إنشاء القصة بنجاح' });
}));

// Registered before `/:id` so `order` is never matched as a story id.
router.put('/admin/stories/order', asyncHandler(async (req, res) => {
  const body = req.body || {};
  if (!Array.isArray(body.story_ids) || !body.story_ids.length) {
    throw ApiError.badRequest('قائمة ترتيب الستوريات مطلوبة');
  }
  const storyIds = body.story_ids.map(id => parseId(id, 'معرّف القصة'));
  if (new Set(storyIds).size !== storyIds.length) {
    throw ApiError.badRequest('ترتيب الستوريات يجب ألا يحتوي على معرّفات مكرّرة');
  }
  const list = await stories.reorderStories(storyIds, { actorId: req.user.id });
  res.json({ success: true, stories: list, message: 'تم حفظ ترتيب الستوريات' });
}));

router.patch('/admin/stories/:id', asyncHandler(async (req, res) => {
  const storyId = parseId(req.params.id, 'معرّف القصة');
  const body = req.body || {};
  const payload = {};

  if (body.title !== undefined) {
    const title = cleanString(body.title, 200);
    if (!title) throw ApiError.badRequest('عنوان القصة مطلوب');
    payload.title = title;
  }
  if (body.clan !== undefined) payload.clan = cleanString(body.clan, 150);
  if (body.town !== undefined) payload.town = cleanString(body.town, 100);
  if (body.image !== undefined) payload.image = cleanString(body.image, 2000);
  if (body.is_live !== undefined) payload.is_live = Boolean(body.is_live);
  if (body.event_id !== undefined) payload.event_id = parseOptionalEventId(body.event_id);
  if (body.is_ad !== undefined) payload.is_ad = Boolean(body.is_ad);
  if (body.advertiser_name !== undefined) payload.advertiser_name = cleanString(body.advertiser_name, 150);
  if (body.target_url !== undefined) payload.target_url = optionalTargetUrl(body.target_url);
  if (body.link_platform !== undefined) payload.link_platform = optionalLinkPlatform(body.link_platform);
  if (body.cta_label !== undefined) payload.cta_label = cleanString(body.cta_label, 40);
  if (body.placement !== undefined) payload.placement = cleanString(body.placement, 20);
  if (body.slide_duration_seconds !== undefined) {
    payload.slide_duration_seconds = parseId(body.slide_duration_seconds, 'مدة الشريحة');
  }
  if (body.expiry_preset !== undefined || body.expires_at !== undefined) {
    payload.expires_at = resolveExpiry(body);
  }

  const story = await stories.updateStory(storyId, payload);
  res.json({ success: true, story, message: 'تم تحديث القصة بنجاح' });
}));

router.delete('/admin/stories/:id', asyncHandler(async (req, res) => {
  await stories.deleteStory(parseId(req.params.id, 'معرّف القصة'));
  res.json({ success: true, message: 'تم حذف القصة بنجاح' });
}));

router.get('/admin/stories/:id/metrics', asyncHandler(async (req, res) => {
  const storyId = parseId(req.params.id, 'معرّف القصة');
  res.json({ success: true, metrics: await stories.getStoryMetrics(storyId) });
}));

module.exports = router;
