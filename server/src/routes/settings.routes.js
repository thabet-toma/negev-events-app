'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const settings = require('../services/settings.service');
const liveHub = require('../services/liveHub.service');
const notifications = require('../services/notifications.service');
const realtime = require('../realtime');
const { announceLiveStarted } = require('../realtime/announce');
const { jerusalemDateString } = require('../utils/jerusalemTime');
const { requireSuperAdmin } = require('../middleware/auth');
const { cleanString } = require('../middleware/validate');
const { upload, verifyMedia } = require('../middleware/upload');

const router = express.Router();

/** One audio track under the `audio` field — same multer + byte check as event audio. */
const defaultAudioMedia = [
  upload.fields([{ name: 'audio', maxCount: 1 }]),
  verifyMedia
];

// أرقام جوال إسرائيلية فقط (05X-XXXXXXX)، محلياً بصفر بادئ أو دولياً بصيغة
// 972/+972 — وهذا فعلياً ما يقبله رابط واتساب wa.me. يُخزَّن دائماً بصيغة
// دولية بلا علامة + (مثال: 972501234567) كي لا تُضطر أي واجهة لتطبيع الرقم
// بنفسها قبل بناء رابط wa.me/<الرقم>.
const WHATSAPP_NUMBER_PATTERN = /^(?:\+?972|0)5\d{8}$/;

/**
 * `null` (an explicit clear — empty string, whitespace-only, or JSON `null`)
 * is a valid result, distinct from the key being absent from the request
 * body entirely (handled one layer up, before this function is ever called):
 * a saved number can otherwise never be removed once set, and a wrong number
 * is worse than none.
 */
function parseWhatsappNumber(raw) {
  const cleaned = cleanString(raw, 20);
  if (!cleaned) return null;

  const digitsOnly = cleaned.replace(/[\s-]/g, '');
  if (!WHATSAPP_NUMBER_PATTERN.test(digitsOnly)) {
    throw ApiError.badRequest('رقم واتساب غير صالح — أدخل رقم جوال إسرائيلي مثل 0501234567 أو 972501234567، أو أرسل قيمة فارغة لحذف الرقم المحفوظ');
  }

  const nationalPart = digitsOnly.replace(/^\+?972/, '').replace(/^0/, '');
  return `972${nationalPart}`;
}

/**
 * The default audio is a stored `/uploads/<file>` path, never free text: a
 * value typed into PUT could point every event without its own audio at any
 * URL on the internet. It is written only by the upload route below.
 */
function rejectFreeTextAudio() {
  throw ApiError.badRequest('المقطع الصوتي الافتراضي لا يُحفَظ كنص — ارفعه ملفاً عبر POST /api/admin/settings/default-audio');
}

/**
 * Shared by `live_channel_url` and `live_stream_url`. The platform is NOT
 * fixed in code (plan26-9 §3.4): switching from TikTok to YouTube or
 * anything else must not need a release, so any https URL with a real
 * dotted host is accepted. The open-redirect risk that leaves is bounded by
 * who can write it — a super_admin typing the link themselves.
 *
 * What is STORED is `parsed.href`, never the raw string that was validated:
 * the WHATWG URL parser strips tab, CR and LF from its input, so a value
 * carrying a newline validates cleanly while the raw string keeps it — and
 * that newline would later reach a `Location` header, which Node rejects
 * outright (ERR_INVALID_CHAR), turning the redirect into a 500. Storing the
 * parsed form also normalises the shape on disk to exactly one spelling,
 * the same reasoning parseLiveUntil applies with toISOString().
 */
function parseStreamUrl(raw) {
  const cleaned = cleanString(raw, 300);
  if (!cleaned) return null;

  let parsed;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw ApiError.badRequest('رابط البث غير صالح');
  }

  if (parsed.protocol !== 'https:' || !parsed.hostname.includes('.')) {
    throw ApiError.badRequest('رابط البث غير صالح — يجب أن يكون رابط https كاملاً');
  }

  // شكل الرابط المعروض للناس خدعة تصيّد معروفة: العين تقرأ ما قبل الـ@
  // (‏evil.com) والوجهة الحقيقية ما بعده. الرابط الذي يُنسخ ويُشارَك يجب أن
  // يقول وجهته بنفسه.
  if (parsed.username || parsed.password) {
    throw ApiError.badRequest('رابط البث غير صالح — احذف اسم المستخدم وكلمة المرور من الرابط');
  }

  return parsed.href;
}

/** Just the topic of the current live, shown as-is — no format to validate beyond length. */
function parseLiveTitle(raw) {
  return cleanString(raw, 120);
}

/**
 * Stored as `Date#toISOString()` so the format on disk is always one
 * shape regardless of what the admin typed. A past datetime is accepted on
 * purpose — that is how an admin ends a live early — only an unparseable
 * value is rejected.
 */
function parseLiveUntil(raw) {
  const cleaned = cleanString(raw, 40);
  if (!cleaned) return null;

  const date = new Date(cleaned);
  if (Number.isNaN(date.getTime())) {
    throw ApiError.badRequest('موعد انتهاء البث غير صالح');
  }

  return date.toISOString();
}

/**
 * The entry card's pinned story. Kept as text because `app_settings.setting_value`
 * is textual — one spelling on disk, parsed back by
 * settings.service.getEntryPromoStoryId. An empty value is the explicit
 * "nothing pinned" and means «the first active story, automatically»: a cleared
 * setting must never leave the card pointing at a stale story.
 */
function parseEntryPromoStoryId(raw) {
  const cleaned = cleanString(raw, 20);
  if (!cleaned) return null;

  const id = Number.parseInt(cleaned, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw ApiError.badRequest('معرّف القصة غير صالح');
  }

  return String(id);
}

/**
 * شكل عرض مزوّدي «خدمات الأعراس» — القيمتان المقبولتان تعيش في الخدمة وحدها
 * (`PROVIDERS_DISPLAY_MODES`)، فلا نسخة ثانية منها هنا. قيمة فارغة = مسح
 * الإعداد، فيقرأ العميلان الشكل المختصر عبر `RESOLVED_KEYS` في الخدمة نفسها؛
 * وأي قيمة أخرى تُرفض برسالة عربية بدل أن تُحفظ وتُقرأ لاحقاً كأنها غير معروفة.
 */
function parseProvidersDisplay(raw) {
  const cleaned = cleanString(raw, 20);
  if (!cleaned) return null;

  if (!settings.PROVIDERS_DISPLAY_MODES.includes(cleaned)) {
    throw ApiError.badRequest(
      'شكل عرض المزوّدين غير معروف — القيمتان المسموحتان: compact (صفوف مختصرة) أو cards (كروت كبيرة)'
    );
  }

  return cleaned;
}

/**
 * وضع ترتيب الإعلانات والستوريات — القيمتان المقبولتان في الخدمة وحدها
 * (`STORIES_ORDER_MODES`). قيمة فارغة = مسح الإعداد فيعود الوضع إلى `random`
 * عبر `RESOLVED_KEYS`.
 */
function parseStoriesOrderMode(raw) {
  const cleaned = cleanString(raw, 20);
  if (!cleaned) return null;

  if (!settings.STORIES_ORDER_MODES.includes(cleaned)) {
    throw ApiError.badRequest(
      'وضع ترتيب الستوريات غير معروف — القيمتان المسموحتان: random (عشوائي) أو manual (ترتيب مخصّص)'
    );
  }

  return cleaned;
}

/**
 * نصّ حرّ بسقف طول — و**الفراغ يبقى '' لا null**، بخلاف `cleanString`: رسالة
 * الترحيب الفارغة قرار «أخفِ البطاقة» لا «امسح الإعداد»، فترجمتها إلى null كانت
 * ستُعيد الافتراضية وتُظهر البطاقة التي أراد الأدمن إخفاءها. والعنوان الفارغ
 * كذلك يبقى '' (بطاقة بنصّ بلا عنوان).
 */
function parseFreeTextSetting(maxLength) {
  return raw => (raw === undefined || raw === null ? '' : String(raw).trim().slice(0, maxLength));
}

// كل قيمة قابلة للحفظ تمرّ بمُحقِّقها الخاص — إضافة مفتاح جديد لاحقاً تعني
// إضافته هنا وفي SETTING_KEYS معاً، لا تخفيف هذا التحقق.
const VALIDATORS = {
  [settings.SETTING_KEYS.SUPPORT_WHATSAPP_NUMBER]: parseWhatsappNumber,
  [settings.SETTING_KEYS.DEFAULT_EVENT_AUDIO_URL]: rejectFreeTextAudio,
  [settings.SETTING_KEYS.LIVE_CHANNEL_URL]: parseStreamUrl,
  [settings.SETTING_KEYS.LIVE_TITLE]: parseLiveTitle,
  [settings.SETTING_KEYS.LIVE_UNTIL]: parseLiveUntil,
  [settings.SETTING_KEYS.LIVE_STREAM_URL]: parseStreamUrl,
  [settings.SETTING_KEYS.ENTRY_PROMO_STORY_ID]: parseEntryPromoStoryId,
  [settings.SETTING_KEYS.STORIES_ORDER_MODE]: parseStoriesOrderMode,
  [settings.SETTING_KEYS.PROVIDERS_DISPLAY]: parseProvidersDisplay,
  [settings.SETTING_KEYS.HOME_WELCOME_TITLE]: parseFreeTextSetting(80),
  [settings.SETTING_KEYS.HOME_WELCOME_MESSAGE]: parseFreeTextSetting(300)
};

/** The four keys that together describe a live — touching any of them is a live-status change (plan26-9 §3.6). */
const LIVE_KEYS = new Set([
  settings.SETTING_KEYS.LIVE_CHANNEL_URL,
  settings.SETTING_KEYS.LIVE_STREAM_URL,
  settings.SETTING_KEYS.LIVE_TITLE,
  settings.SETTING_KEYS.LIVE_UNTIL
]);

// Guarded on this router itself — a `router.use('/admin', ...)` registered in
// another file (e.g. admin.routes.js's requireAdmin) does not protect these
// paths just because they share the `/admin` prefix (same warning as
// occasionTypes.routes.js and villages.routes.js).
router.use('/admin/settings', requireSuperAdmin);

router.get('/admin/settings', asyncHandler(async (req, res) => {
  res.json({ success: true, settings: await settings.getAllForAdmin() });
}));

router.put('/admin/settings', asyncHandler(async (req, res) => {
  const body = req.body || {};
  const keys = Object.keys(body);
  if (!keys.length) throw ApiError.badRequest('لا توجد إعدادات للحفظ');

  const updates = {};
  for (const key of keys) {
    settings.assertWhitelisted(key);
    updates[key] = VALIDATORS[key](body[key]);
  }

  // A key absent from this PUT keeps its current value in the check below —
  // the current row, with only the requested keys overlaid, is what will
  // actually be true on disk once this write commits.
  const merged = { ...await settings.getAllForAdmin(), ...updates };
  settings.assertLiveConsistency(merged);

  await settings.setSettings(updates, req.user.id);

  // Only after the write committed, and only when it touched the live —
  // saving the WhatsApp number alone is not a live-status change.
  let liveEpisode = null;
  let liveEpisodeNotice = null;
  if (keys.some(key => LIVE_KEYS.has(key))) {
    realtime.emit('live_status', {});

    // «بدأ البث» at most once per Jerusalem day — the service's dedupe key
    // decides, so extending `until` or retitling the same live is silent.
    const { live } = await settings.getLiveChannel();
    if (live && live.active) {
      const outcome = await notifications.notifyLiveStarted({ title: live.title, date: jerusalemDateString() });
      if (outcome.recipients > 0) announceLiveStarted(outcome);

      // Every live is also today's saved episode (ADR-0008) — but only when
      // its link names ONE video: a channel link would later replay whatever
      // that channel streams next, so it is not saved, and the admin is told
      // why rather than finding an empty «الحلقات السابقة» tomorrow.
      const watchUrl = settings.toWatchUrl(live.url);
      if (watchUrl) {
        liveEpisode = await liveHub.recordBroadcast(jerusalemDateString(), { videoUrl: watchUrl, title: live.title }, req.user.id);
      } else {
        liveEpisodeNotice = 'البث يعمل، لكنه لن يُحفظ كحلقة سابقة: الرابط ليس رابط فيديو يوتيوب محدّداً. الصق رابط البث نفسه (youtube.com/live/… أو watch?v=…) في «رابط البث».';
      }
    }
  }

  res.json({
    success: true,
    settings: await settings.getAllForAdmin(),
    live_episode: liveEpisode,
    live_episode_notice: liveEpisodeNotice,
    message: 'تم حفظ الإعدادات بنجاح'
  });
}));

// Both sub-paths sit under the `router.use('/admin/settings', ...)` guard
// above — it is a prefix match, and it runs before multer, so a refused
// caller never gets a file written to disk. A replaced file is left on disk:
// there is no shared helper for removing an old upload.
router.post('/admin/settings/default-audio', defaultAudioMedia, asyncHandler(async (req, res) => {
  const audioFile = req.files && req.files.audio && req.files.audio[0];
  if (!audioFile) throw ApiError.badRequest('اختر ملفاً صوتياً');

  await settings.setSettings(
    { [settings.SETTING_KEYS.DEFAULT_EVENT_AUDIO_URL]: `/uploads/${audioFile.filename}` },
    req.user.id
  );

  res.json({ success: true, settings: await settings.getAllForAdmin(), message: 'تم رفع المقطع الافتراضي' });
}));

router.delete('/admin/settings/default-audio', asyncHandler(async (req, res) => {
  await settings.setSettings({ [settings.SETTING_KEYS.DEFAULT_EVENT_AUDIO_URL]: null }, req.user.id);

  res.json({ success: true, settings: await settings.getAllForAdmin(), message: 'تم حذف المقطع الافتراضي' });
}));

/**
 * `{ success, settings, home_welcome }` — و`home_welcome` كائنٌ مشكَّل خارج
 * `settings` عمداً: مفاتيحه الخام تبقى إعدادات أدمن لا تخرج للعامة، والوجه
 * المنشور هو `{ title, message }` أو `null` حين أخفى الأدمن البطاقة (نصّ
 * فارغ محفوظ). ولا صفّ للرسالة بعد يعني الافتراضية — يحسمها الخادم وحده، فلا
 * نسخة من نصّها الافتراضي في أي عميل.
 */
router.get('/settings/public', asyncHandler(async (req, res) => {
  const [publicSettings, homeWelcome] = await Promise.all([
    settings.getPublicSettings(),
    settings.getHomeWelcome()
  ]);
  res.json({ success: true, settings: publicSettings, home_welcome: homeWelcome });
}));

// Public and unauthenticated on purpose: this is the one surface every
// client (web share page, marketing cover, admin tab, app bubble — steps 2
// to 4) reads to know whether a live is on right now, so it carries
// no admin guard and no X-App-Version gating.
router.get('/live', asyncHandler(async (req, res) => {
  res.json({ success: true, ...await settings.getLiveChannel() });
}));

module.exports = router;
