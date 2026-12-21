'use strict';

const db = require('../db/pool');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const { absoluteMediaUrl } = require('../utils/mediaUrl');

// A code-owned whitelist: no key outside this list is ever read or written
// through this service, whatever else ends up in app_settings by other means
// (issue #85). Adding a setting later means adding its key here — never
// loosening the check itself.
const SETTING_KEYS = {
  SUPPORT_WHATSAPP_NUMBER: 'support_whatsapp_number',
  // Stored relative (`/uploads/<file>`) like every other media column, and
  // only ever written by the upload route — never as free text through PUT.
  DEFAULT_EVENT_AUDIO_URL: 'default_event_audio_url',
  // The permanent channel link (any platform), and the three fields that
  // describe "there is a live right now" — see getLiveChannel below for how
  // they combine. None of the four is in PUBLIC_KEYS, but that does NOT make
  // them private: their values are derived and served unauthenticated by
  // getLiveChannel below, through GET /api/live. PUBLIC_KEYS guards the raw
  // settings route only — this feature has its own shaped public surface.
  // Renamed from the tiktok_* keys by the add-live-episodes-2026-09 step.
  LIVE_CHANNEL_URL: 'live_channel_url',
  LIVE_TITLE: 'live_title',
  LIVE_UNTIL: 'live_until',
  LIVE_STREAM_URL: 'live_stream_url',
  // معرّف قصة «بطاقة الدخول» التي يضبطها سوبر أدمن، أو فارغ = «أول قصة نشِطة
  // تلقائياً» — والاختيار نفسه في stories.service.entryCard.
  ENTRY_PROMO_STORY_ID: 'entry_promo_story_id',
  // وضع ترتيب الإعلانات والستوريات في GET /api/stories: `random` (افتراضي)
  // يخلط النشِطة عشوائياً مع كل طلب، و`manual` يلتزم بترتيب stories.position
  // الذي يحفظه السوبر أدمن من اللوحة. ليس في PUBLIC_KEYS لأن الخادم وحده يطبّقه.
  STORIES_ORDER_MODE: 'stories_order_mode',
  // شكل عرض مزوّدي «خدمات الأعراس» (تذكرة #158): `compact` صفوف قصيرة تُظهر
  // ٤–٥ مزوّدين في الشاشة، أو `cards` الكروت الكبيرة. القيمتان أدناه وحدهما
  // المقبولتان، وما عداهما يقرأ الشكل المختصر.
  PROVIDERS_DISPLAY: 'providers_display',
  // رسالة الترحيب في الرئيسية: عنوان ونصّ حرّان. **ظهور البطاقة يحكمه صفّ
  // الرسالة وحده** — لا صفّ يعني «لم تُضبط قطّ» فتخرج الافتراضية، وصفٌّ فارغ
  // يعني «أخفاها الأدمن» (انظر readHomeWelcome أدناه). وليسا في PUBLIC_KEYS
  // لأنهما يخرجان للعامة عبر الوجه المشكَّل `home_welcome` وحده.
  HOME_WELCOME_TITLE: 'home_welcome_title',
  HOME_WELCOME_MESSAGE: 'home_welcome_message'
};

const WHITELISTED_KEYS = Object.values(SETTING_KEYS);

// القيمتان المقبولتان لـ`providers_display`، وقيمة الغياب/الجهل — تُستعمل في
// التحقق عند الكتابة (settings.routes.js) وفي قراءة القيمة الافتراضية أدناه.
const PROVIDERS_DISPLAY_MODES = ['compact', 'cards'];
const PROVIDERS_DISPLAY_DEFAULT = 'compact';

// القيمتان المقبولتان لوضع ترتيب الإعلانات والستوريات، والافتراضي عشوائي.
const STORIES_ORDER_MODES = ['random', 'manual'];
const STORIES_ORDER_DEFAULT = 'random';

/** رسالة الترحيب الافتراضية في الرئيسية — تُقرأ حين لا صفّ للرسالة بعد. */
const HOME_WELCOME_DEFAULT = {
  title: 'أهلاً بكم في أعراسنا!',
  message: 'نطوّر التطبيق دائماً لتكون تجربتكم أسهل وأجمل — تابعوا الجديد وكونوا جزءاً منه'
};

// The only keys GET /api/settings/public may ever expose, kept as their own
// list separate from WHITELISTED_KEYS so a future admin-only setting never
// leaks through the public route just because it joined the general whitelist.
const PUBLIC_KEYS = [
  SETTING_KEYS.SUPPORT_WHATSAPP_NUMBER,
  SETTING_KEYS.DEFAULT_EVENT_AUDIO_URL,
  SETTING_KEYS.PROVIDERS_DISPLAY
];

// Settings holding a stored-relative media path, made absolute on the way out
// for the same reason withAbsoluteMedia exists (CLAUDE.md, «الوسائط»).
const MEDIA_KEYS = [SETTING_KEYS.DEFAULT_EVENT_AUDIO_URL];

/**
 * Keys whose stored value may be absent or stale, and what they mean then —
 * resolved on every read so the web, the app and the admin panel all agree on
 * the effective value instead of each repeating the fallback. `providers_display`
 * is the first of these: a missing row (or a value that is not one of
 * PROVIDERS_DISPLAY_MODES) reads as the compact layout, and a setting cleared
 * from the panel therefore returns to it too. Keys absent from this map keep
 * the raw stored value, `null` included.
 */
const RESOLVED_KEYS = {
  [SETTING_KEYS.PROVIDERS_DISPLAY]: value =>
    (PROVIDERS_DISPLAY_MODES.includes(value) ? value : PROVIDERS_DISPLAY_DEFAULT),
  [SETTING_KEYS.STORIES_ORDER_MODE]: value =>
    (STORIES_ORDER_MODES.includes(value) ? value : STORIES_ORDER_DEFAULT)
};

// The single source of truth for the whitelist rule — the route layer calls
// this directly (instead of re-checking `WHITELISTED_KEYS.includes(key)`
// itself) so the rule and its message exist in exactly one place.
function assertWhitelisted(key) {
  if (!WHITELISTED_KEYS.includes(key)) {
    throw ApiError.badRequest('إعداد غير معروف');
  }
}

async function readKeys(keys) {
  if (!keys.length) return {};
  const placeholders = keys.map(() => '?').join(',');
  const rows = await db.query(
    `SELECT setting_key, setting_value FROM app_settings WHERE setting_key IN (${placeholders})`,
    keys
  );
  const byKey = {};
  for (const row of rows) byKey[row.setting_key] = row.setting_value;

  const settings = {};
  for (const key of keys) {
    const stored = key in byKey ? byKey[key] : null;
    const value = MEDIA_KEYS.includes(key) ? absoluteMediaUrl(stored) : stored;
    settings[key] = RESOLVED_KEYS[key] ? RESOLVED_KEYS[key](value) : value;
  }
  return settings;
}

/**
 * Resolves the home-page welcome pair from the two stored settings, keeping
 * the one distinction the feature depends on: a MISSING
 * `home_welcome_message` row means "never set", so the code default applies,
 * while a row holding an empty value means the admin hid the card. `|| ''`
 * keeps an explicitly empty title readable as '' — the card then shows the
 * message alone — and treats a NULL message (written by some other path) as
 * the same "hidden" an empty string means.
 */
async function readHomeWelcome() {
  const rows = await db.query(
    `SELECT setting_key, setting_value FROM app_settings WHERE setting_key IN (?, ?)`,
    [SETTING_KEYS.HOME_WELCOME_TITLE, SETTING_KEYS.HOME_WELCOME_MESSAGE]
  );
  const stored = new Map(rows.map(row => [row.setting_key, row.setting_value]));

  if (!stored.has(SETTING_KEYS.HOME_WELCOME_MESSAGE)) {
    return { title: HOME_WELCOME_DEFAULT.title, message: HOME_WELCOME_DEFAULT.message };
  }

  return {
    title: stored.get(SETTING_KEYS.HOME_WELCOME_TITLE) || '',
    message: stored.get(SETTING_KEYS.HOME_WELCOME_MESSAGE) || ''
  };
}

/**
 * The public shape of the welcome card: `{ title, message }`, or `null` once
 * the admin saved an empty message — clients then draw no card at all. The
 * default is NOT returned as null: a fresh installation must show its
 * welcome, and only an explicit empty save hides it.
 */
async function getHomeWelcome() {
  const welcome = await readHomeWelcome();
  return welcome.message ? welcome : null;
}

/**
 * Every whitelisted setting, for the admin panel. An unset key comes back as
 * null, except one whose effective value is derived rather than stored: a
 * RESOLVED_KEYS key reads as its default, and the home-welcome pair below as
 * the pair the public route would serve — so the panel shows what is actually
 * in force.
 */
async function getAllForAdmin() {
  const settings = await readKeys(WHITELISTED_KEYS);
  // رسالة الترحيب تُعرض كما يراها الزائر بالضبط: الافتراضية ما دام لا صفّ لها،
  // وفارغةً حين أخفاها الأدمن. بغير هذا كان حفظُ نموذج لا علاقة له بها (رقم
  // الدعم مثلاً) يكتب نصاً فارغاً ويُخفي البطاقة الافتراضية بلا أن يقصد أحد.
  const welcome = await readHomeWelcome();
  settings[SETTING_KEYS.HOME_WELCOME_TITLE] = welcome.title;
  settings[SETTING_KEYS.HOME_WELCOME_MESSAGE] = welcome.message;
  return settings;
}

/** The PUBLIC_KEYS only, for the public unauthenticated route — RESOLVED_KEYS applied. */
async function getPublicSettings() {
  return readKeys(PUBLIC_KEYS);
}

/**
 * The story the entry card pins, or `null` meaning "none pinned" — the caller
 * then falls back to the first active story (stories.service.entryCard). The
 * route stores a validated id as text, so this is the one place that turns
 * the stored value back into a positive integer; anything else reads as null
 * rather than throwing, since a bad stored value must not break the card.
 */
async function getEntryPromoStoryId() {
  const raw = await readKeys([SETTING_KEYS.ENTRY_PROMO_STORY_ID]);
  const parsed = Number.parseInt(raw[SETTING_KEYS.ENTRY_PROMO_STORY_ID], 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * The active story ordering mode: `'random'` (default) or `'manual'`.
 * Missing/invalid stored values resolve safely to `'random'` via RESOLVED_KEYS.
 */
async function getStoriesOrderMode() {
  const raw = await readKeys([SETTING_KEYS.STORIES_ORDER_MODE]);
  return raw[SETTING_KEYS.STORIES_ORDER_MODE];
}

const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com'];
const EMBED_BASE = 'https://www.youtube-nocookie.com/embed/';

/**
 * What a YouTube link names: `{ videoId }` for exactly one video (watch?v=,
 * youtu.be, /live/<id>, /embed/<id>, /shorts/<id>), `{ channelId }` for a
 * /channel/UC… link, or null for anything else — a YouTube @handle, TikTok,
 * Facebook, a malformed string. Both ids are re-validated against a strict
 * pattern, so callers can rebuild a URL from them and nothing else.
 */
function parseYoutubeLink(url) {
  if (!url) return null;
  let parsed;
  try {
    parsed = new URL(String(url));
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;

  const host = parsed.hostname.toLowerCase();
  const segments = parsed.pathname.split('/').filter(Boolean);
  let videoId = null;

  if (host === 'youtu.be') {
    videoId = segments[0] || null;
  } else if (YOUTUBE_HOSTS.includes(host)) {
    if (segments[0] === 'watch' && segments.length === 1) {
      videoId = parsed.searchParams.get('v');
    } else if (['live', 'embed', 'shorts'].includes(segments[0]) && segments.length === 2) {
      videoId = segments[1];
    } else if (segments[0] === 'channel' && segments.length >= 2 && YOUTUBE_CHANNEL_ID.test(segments[1])) {
      return { channelId: segments[1] };
    }
  }

  return videoId && YOUTUBE_VIDEO_ID.test(videoId) ? { videoId } : null;
}

/**
 * The one place a stored stream link becomes an embeddable player URL
 * (plan26-9 §3.1). Only link shapes that name exactly one video or one
 * channel's live are recognised; anything else returns null, and clients
 * fall back to a plain link. The output is rebuilt from scratch, so nothing
 * from the input but the validated id ever reaches the embed URL.
 */
function toEmbedUrl(url) {
  const link = parseYoutubeLink(url);
  if (!link) return null;
  if (link.channelId) return `${EMBED_BASE}live_stream?channel=${link.channelId}&autoplay=1&playsinline=1`;
  return `${EMBED_BASE}${link.videoId}?autoplay=1&playsinline=1`;
}

/**
 * The permanent link of ONE video — what an episode keeps (ADR-0008): a
 * YouTube live and its recording share one video id, so this same URL plays
 * the broadcast while it is on and the replay after. A channel link is null
 * on purpose: it always points at whatever that channel streams next.
 */
function toWatchUrl(url) {
  const link = parseYoutubeLink(url);
  return link && link.videoId ? `https://www.youtube.com/watch?v=${link.videoId}` : null;
}

/**
 * Derives the public "is there a live right now" state from the four
 * whitelisted keys. `live` is null unless both a title and an end time are
 * set, and its `active` flag is computed here — once, on the server — by
 * comparing `until` against the current time, so a forgotten flag can never
 * leave a stale "live now" state visible: it simply expires on its own.
 *
 * The `url` guard below is NOT redundant with assertLiveConsistency, which
 * rejects the same state on write. That check reads the current settings in
 * the route and writes in a separate transaction, so two concurrent PUTs —
 * one clearing the live url, one clearing the profile url — can each see the
 * other still set and both commit, leaving a titled live with nowhere to go.
 * That write-side check is therefore an admin-facing guard against saving a
 * state that does nothing; THIS read-side guard is the integrity one, and it
 * cannot race because it derives the answer at read time. The race stays
 * harmless precisely because this guard exists: the result is `live: null`,
 * never a broken link handed to a visitor.
 */
async function getLiveChannel() {
  const raw = await readKeys([
    SETTING_KEYS.LIVE_CHANNEL_URL,
    SETTING_KEYS.LIVE_TITLE,
    SETTING_KEYS.LIVE_UNTIL,
    SETTING_KEYS.LIVE_STREAM_URL
  ]);

  const profileUrl = raw[SETTING_KEYS.LIVE_CHANNEL_URL];
  const title = raw[SETTING_KEYS.LIVE_TITLE];
  const until = raw[SETTING_KEYS.LIVE_UNTIL];
  const liveUrl = raw[SETTING_KEYS.LIVE_STREAM_URL];

  let live = null;
  if (title && until) {
    const url = liveUrl || profileUrl;
    if (url) {
      live = { title, until, url, active: new Date(until) > new Date() };
    }
  }

  // `profile_url` and `live` keep their pre-rename shape for every APK
  // already published; `live_channel_url` is the same value under its new
  // name, and `embed_url` is null whenever there is no live or its link is
  // not a recognisable YouTube one (the client then shows a plain link).
  return {
    profile_url: profileUrl,
    live,
    embed_url: live ? toEmbedUrl(live.url) : null,
    live_channel_url: profileUrl
  };
}

/**
 * An admin-facing guard against a half-configured live being saved silently:
 * without an end time (or the reverse) is meaningless, and a fully-timed
 * live with nowhere to send anyone (no live URL and no profile URL to fall
 * back to) would produce no visible result and no error — a dead end the
 * admin has no way to diagnose. `next` is the FULL post-merge settings
 * object (current values with the request's updates applied), not just the
 * keys being changed, so clearing one half of an already-saved pair is
 * caught too.
 */
function assertLiveConsistency(next) {
  const title = next[SETTING_KEYS.LIVE_TITLE];
  const until = next[SETTING_KEYS.LIVE_UNTIL];

  if (title && !until) {
    throw ApiError.badRequest('حدّد موعد انتهاء البث المباشر، أو امسح عنوانه');
  }
  if (until && !title) {
    throw ApiError.badRequest('حدّد عنوان البث المباشر، أو امسح موعد انتهائه');
  }
  if (title && until && !next[SETTING_KEYS.LIVE_STREAM_URL] && !next[SETTING_KEYS.LIVE_CHANNEL_URL]) {
    throw ApiError.badRequest('لا يمكن تفعيل البث المباشر بلا رابط — أضف رابط البث أو رابط الحساب الدائم');
  }
}

/**
 * Writes every key in `updates` ({ key: value | null }) in one transaction —
 * a multi-key PUT must not be able to half-apply. `value` is assumed already
 * validated by the route layer; `null` clears a setting back to unset — it reads
 * back as `null` from getAllForAdmin/getPublicSettings unless the key is in
 * RESOLVED_KEYS, which then reads as its effective default — while a
 * key simply absent from `updates` is untouched, same distinction the route
 * layer already keeps. `connection.execute` inside `db.transaction` bypasses
 * pool.js's `normalise()` and mysql2 throws on an `undefined` bind, so every
 * value is coerced to `null` here rather than trusted to already be one.
 */
async function setSettings(updates, updatedBy) {
  const entries = Object.entries(updates);
  if (!entries.length) return;
  for (const [key] of entries) assertWhitelisted(key);

  await db.transaction(async connection => {
    for (const [key, value] of entries) {
      await connection.execute(
        `INSERT INTO app_settings (setting_key, setting_value, updated_by)
           VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
        [key, value === undefined ? null : value, updatedBy === undefined ? null : updatedBy]
      );
    }
  });

  // Logged only after the transaction actually commits — see
  // admin.service.js's promoteToAdmin/demoteToUser for the same pattern. No
  // value (a phone number is PII) — only who changed which keys.
  logger.info('settings.update', { updatedBy, keys: entries.map(([key]) => key) });
}

module.exports = {
  SETTING_KEYS,
  WHITELISTED_KEYS,
  PROVIDERS_DISPLAY_MODES,
  STORIES_ORDER_MODES,
  assertWhitelisted,
  getAllForAdmin,
  getPublicSettings,
  getHomeWelcome,
  getEntryPromoStoryId,
  getStoriesOrderMode,
  getLiveChannel,
  toEmbedUrl,
  toWatchUrl,
  assertLiveConsistency,
  setSettings
};
