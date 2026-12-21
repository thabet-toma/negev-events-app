'use strict';

const db = require('../db/pool');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const { withAbsoluteMedia } = require('../utils/mediaUrl');
const cloudinary = require('./cloudinary.service');
const settings = require('./settings.service');
const { STORY_PLACEMENTS, STORY_LEGACY_PLACEMENTS } = require('../constants');

/**
 * The four ready-made expiry lengths the admin panel offers (#20 step 8,
 * decision ٤) — a free `expires_at` datetime is also accepted, this list is
 * only ever a shortcut. "24 hours" is a market convention, not a technical
 * one, so it is data here, never hardcoded anywhere else.
 */
const EXPIRY_PRESETS = [
  { key: 'day', label: 'يوم', hours: 24 },
  { key: '3_days', label: '٣ أيام', hours: 24 * 3 },
  { key: 'week', label: 'أسبوع', hours: 24 * 7 },
  { key: 'month', label: 'شهر', hours: 24 * 30 }
];

/** Resolves a preset key to the DATETIME it expires at, counted from now. */
function presetToExpiresAt(presetKey) {
  const preset = EXPIRY_PRESETS.find(p => p.key === presetKey);
  if (!preset) throw ApiError.badRequest('مدة الانتهاء غير معروفة');
  return new Date(Date.now() + preset.hours * 60 * 60 * 1000);
}

/** Today's date as YYYY-MM-DD, in the same UTC the pool is configured for (timezone: 'Z'). */
function todayDateString() {
  return new Date().toISOString().slice(0, 10);
}

function shapeStory(row) {
  const shaped = { ...withAbsoluteMedia(row), isLive: Boolean(row.is_live), is_ad: Boolean(row.is_ad) };
  // One additive field for the studio's "download the poster" button. It is
  // derived, never stored: the same image URL with Cloudinary's attachment
  // flag downloads instead of rendering, and a non-Cloudinary URL passes
  // through unchanged so the button still means something.
  shaped.download_url = typeof shaped.image === 'string' && shaped.image.includes('res.cloudinary.com/')
    ? shaped.image.replace('/image/upload/', '/image/upload/fl_attachment/')
    : (shaped.image || null);
  return shaped;
}

/**
 * Fisher-Yates shuffle returning a new array without mutating `items`.
 * Done in JS rather than SQL `ORDER BY RAND()` so active-row queries stay
 * deterministic and index-friendly, and shuffling stays easy to reason about.
 */
function shuffleStories(items) {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Active stories only — an expired one drops out of the strip via the query
 * itself, not client-side filtering. Compared against UTC_TIMESTAMP(), not
 * NOW(): the pool is configured with `timezone: 'Z'`, so a JS Date bound as
 * `expires_at` is always serialised as its UTC wall-clock, but NOW() follows
 * the MySQL session/server timezone — which is not guaranteed to be UTC. Two
 * different clocks compared against each other would silently misjudge
 * "expired" whenever the server's timezone isn't UTC.
 *
 * و`regionId` (تذكرة #122) شرط المحافظة في شريط الاكتشاف: ستوري مربوط ببلدة
 * يظهر في محافظتها وحدها، وستوري بلا بلدة — وكذلك إعلان المنصة — يظهر في كل
 * المحافظات (مواصفة #119: «ستوريات منطقتي، وإعلانات المنصة في كل المناطق»).
 * والبلدة تُقارن باسمها في `towns` أو باسم محافظة صريح (ADR-0007)، باستعلامين
 * فرعيين مُعامَلين. `null` = بلا تقييد، فتبقى `entryCard()` عالمية لأنها
 * تستدعي هذه الدالة بلا محافظة.
 *
 * **وموضع الظهور (تذكرة #173) يُرشَّح هنا كذلك:** طلب بلا `X-App-Version`
 * (`legacyOnly`) لا يتلقّى إلا `bar` — الستوري في شريط الستوريات كما يفهمه
 * عميلٌ سبق ترويسة الإصدار (#20). الترشيح في الاستعلام نفسه لا في العميل (نفس قاعدة
 * `legacyOnly` في `occasionTypes`/`events.service.js`)، والقائمة المغلقة من
 * `constants.js` تمرّ معاملات `?` كبقية الشروط.
 */
async function listPublicStories({ regionId = null, legacyOnly = false } = {}) {
  const conditions = ['(expires_at IS NULL OR expires_at > UTC_TIMESTAMP())'];
  const params = [];
  if (regionId !== null && regionId !== undefined) {
    conditions.push(`(town IS NULL OR town = '' OR is_ad = 1
      OR town IN (SELECT name FROM towns WHERE region_id = ?)
      OR town = (SELECT name FROM regions WHERE id = ?))`);
    params.push(regionId, regionId);
  }
  if (legacyOnly) {
    conditions.push(`placement IN (${STORY_LEGACY_PLACEMENTS.map(() => '?').join(',')})`);
    params.push(...STORY_LEGACY_PLACEMENTS);
  }

  const [rows, orderMode] = await Promise.all([
    db.query(
      `SELECT * FROM stories WHERE ${conditions.join(' AND ')}
        ORDER BY position ASC, id DESC`,
      params
    ),
    settings.getStoriesOrderMode()
  ]);
  const shaped = rows.map(shapeStory);
  if (orderMode === 'random' && shaped.length > 1) {
    return shuffleStories(shaped);
  }
  return shaped;
}

/**
 * The one story the entry card shows when the app opens: the pinned
 * `entry_promo_story_id` when it is still among the active stories, otherwise
 * the first of the strip. A pin to a story that has since been deleted or has
 * expired falls back to auto instead of erroring — the card must never be
 * broken by a stale setting. `enabled: false` (with no story) when nothing is
 * active, so the client hides the card rather than drawing an empty frame.
 *
 * `legacyOnly` يصعد إلى `listPublicStories` كي لا يعود عميل بلا `X-App-Version`
 * بستوري موضعٍ لا يعرفه من مسار ثانٍ (تذكرة #173) — البطاقة نفسها لا تتغيّر.
 */
async function entryCard({ legacyOnly = false } = {}) {
  const active = await listPublicStories({ legacyOnly });
  if (!active.length) return { enabled: false, source: null, story: null };

  const pinnedId = await settings.getEntryPromoStoryId();
  if (pinnedId !== null) {
    const pinned = active.find(s => Number(s.id) === pinnedId);
    if (pinned) return { enabled: true, source: 'pinned', story: pinned };
  }

  return { enabled: true, source: 'auto', story: active[0] };
}

async function getStoryOrThrow(storyId) {
  const story = await db.queryOne('SELECT * FROM stories WHERE id = ?', [storyId]);
  if (!story) throw ApiError.notFound('القصة غير موجودة');
  return story;
}

/**
 * Records one view. "Once per person per story per day" is enforced by the
 * UNIQUE key on story_views (story_id, viewer_key, viewed_on) — a second call
 * today for the same identity is a silent no-op, the same
 * insert-then-catch-duplicate pattern as event_reminders, not a pre-check
 * that a race could slip past.
 */
async function recordView(storyId, { userId = null, deviceId = null }) {
  await getStoryOrThrow(storyId);

  // A registered viewer's town is theirs on file — never guessed, never
  // taken from an anonymous request's currently-selected filter, which
  // reflects browsing intent, not identity (#20 step 8, decision ٦).
  let viewerTown = null;
  if (userId) {
    const user = await db.queryOne('SELECT clan_town FROM users WHERE id = ?', [userId]);
    viewerTown = user ? user.clan_town : null;
  }

  try {
    await db.execute(
      `INSERT INTO story_views (story_id, user_id, device_id, viewer_town, viewed_on)
       VALUES (?, ?, ?, ?, ?)`,
      [storyId, userId, userId ? null : deviceId, viewerTown, todayDateString()]
    );
  } catch (err) {
    if (err.code !== 'ER_DUP_ENTRY') throw err;
  }
}

/** Clicks are never deduplicated — every tap-through is a real advertiser event. */
async function recordClick(storyId, { userId = null, deviceId = null }) {
  await getStoryOrThrow(storyId);
  await db.execute(
    'INSERT INTO story_clicks (story_id, user_id, device_id) VALUES (?, ?, ?)',
    [storyId, userId, userId ? null : deviceId]
  );
}

/** One report per (story, user) — the UNIQUE key rejects a repeat outright. */
async function reportStory(storyId, userId) {
  await getStoryOrThrow(storyId);
  try {
    await db.execute('INSERT INTO story_reports (story_id, user_id) VALUES (?, ?)', [storyId, userId]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw ApiError.conflict('لقد أبلغت عن هذه القصة مسبقاً');
    throw err;
  }
}

/** Every story — live, expired, ad or not — in the admin manual order, for the admin panel. */
async function listAllStoriesForAdmin() {
  const rows = await db.query('SELECT * FROM stories ORDER BY position ASC, id DESC');
  return rows.map(shapeStory);
}

/**
 * Saves an explicit manual display order for stories inside one transaction.
 * Any story omitted from `storyIds` keeps its current relative order after
 * them, so every row ends up with a contiguous `0..N-1` position.
 */
async function reorderStories(storyIds, { actorId = null } = {}) {
  const existing = await db.query('SELECT id FROM stories ORDER BY position ASC, id DESC');
  const existingIds = existing.map(row => Number(row.id));
  const existingSet = new Set(existingIds);
  for (const storyId of storyIds) {
    if (!existingSet.has(storyId)) {
      throw ApiError.badRequest('أحد معرّفات الستوريات غير موجود');
    }
  }
  const requestedSet = new Set(storyIds);
  const finalOrder = [...storyIds, ...existingIds.filter(id => !requestedSet.has(id))];

  await db.transaction(async connection => {
    for (let index = 0; index < finalOrder.length; index += 1) {
      await connection.execute('UPDATE stories SET position = ? WHERE id = ?', [index, finalOrder[index]]);
    }
  });
  logger.info('stories.reorder', { count: storyIds.length, actorId });
  return listAllStoriesForAdmin();
}

/**
 * The second layer of ad separation (#20 step 8, decision ٣) isn't optional:
 * an ad story with no advertiser name is rejected outright, on both create
 * and update — `isAd`/`advertiserName` are the values the row will actually
 * land on, not just what this one request happened to send.
 */
function assertAdInvariant({ isAd, advertiserName }) {
  if (isAd && !advertiserName) {
    throw ApiError.badRequest('اسم المعلن مطلوب لأي قصة إعلانية');
  }
}

async function assertEventExists(eventId) {
  if (eventId === null || eventId === undefined) return;
  const event = await db.queryOne('SELECT id FROM events WHERE id = ?', [eventId]);
  if (!event) throw ApiError.notFound('المناسبة المرتبطة غير موجودة');
}

async function getAdminStoryById(id) {
  return shapeStory(await db.queryOne('SELECT * FROM stories WHERE id = ?', [id]));
}

/**
 * موضع الظهور قائمةٌ مغلقة (تذكرة #173)، والقيمة الخامسة لا تصل العمود لأمرين:
 * `ENUM` في وضع MySQL غير الصارم يقبلها كسلسلة فارغة بدل أن يرفضها، والرسالة
 * العربية يجب أن تأتي من هنا لا من خطأ SQL. `undefined` = لا تعديل (PATCH)،
 * و`null`/الفارغ = الموضع الافتراضي `bar` — الأول في القائمة المغلقة.
 * ويستدعيه `storyStudio.publishCampaign` **قبل** رفع الصورة (تذكرة #173)، فلا
 * يُرفع أصل لموضع مرفوض ولا تُنسخ القائمة في خدمة ثانية.
 */
function normalisePlacement(value) {
  if (value === undefined) return undefined;
  const placement = typeof value === 'string' ? value.trim() : '';
  if (!placement) return STORY_PLACEMENTS[0];
  if (!STORY_PLACEMENTS.includes(placement)) throw ApiError.badRequest('موضع الظهور غير معروف');
  return placement;
}

async function createStory(data) {
  assertAdInvariant({ isAd: data.is_ad, advertiserName: data.advertiser_name });
  await assertEventExists(data.event_id);

  const placement = normalisePlacement(data.placement) || STORY_PLACEMENTS[0];
  const posRow = await db.queryOne('SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM stories');
  const position = Number(posRow && posRow.next_pos) || 0;

  const { insertId } = await db.execute(
    `INSERT INTO stories
       (title, clan, town, image, is_live, event_id, expires_at, advertiser_name, is_ad, target_url,
        link_platform, cta_label, slide_duration_seconds, placement, position)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      data.title, data.clan, data.town, data.image, data.is_live ? 1 : 0, data.event_id,
      data.expires_at, data.advertiser_name, data.is_ad ? 1 : 0, data.target_url,
      data.link_platform, data.cta_label, data.slide_duration_seconds || 5, placement, position
    ]
  );
  return getAdminStoryById(insertId);
}

const UPDATABLE_COLUMNS = [
  'title', 'clan', 'town', 'image', 'is_live', 'event_id',
  'expires_at', 'advertiser_name', 'is_ad', 'target_url',
  'link_platform', 'cta_label', 'slide_duration_seconds', 'placement'
];
const BOOLEAN_COLUMNS = ['is_live', 'is_ad'];

/** Partial update — only columns present in `data` are written. */
async function updateStory(id, data) {
  const existing = await db.queryOne('SELECT * FROM stories WHERE id = ?', [id]);
  if (!existing) throw ApiError.notFound('القصة غير موجودة');

  const nextIsAd = data.is_ad !== undefined ? Boolean(data.is_ad) : Boolean(existing.is_ad);
  const nextAdvertiserName = data.advertiser_name !== undefined ? data.advertiser_name : existing.advertiser_name;
  assertAdInvariant({ isAd: nextIsAd, advertiserName: nextAdvertiserName });

  if (data.event_id !== undefined) await assertEventExists(data.event_id);

  // الموضع يُتحقق منه قبل بناء `SET`، فقيمة خارجة عن القائمة المغلقة لا تُكتب.
  const payload = data.placement === undefined
    ? data
    : { ...data, placement: normalisePlacement(data.placement) };

  const assignments = [];
  const params = [];
  for (const column of UPDATABLE_COLUMNS) {
    if (payload[column] === undefined) continue;
    assignments.push(`${column} = ?`);
    params.push(BOOLEAN_COLUMNS.includes(column) ? (payload[column] ? 1 : 0) : payload[column]);
  }
  if (!assignments.length) throw ApiError.badRequest('لم يتم إرسال أي تعديل');

  params.push(id);
  await db.execute(`UPDATE stories SET ${assignments.join(', ')} WHERE id = ?`, params);

  return getAdminStoryById(id);
}

async function deleteStory(id) {
  const story = await db.queryOne('SELECT poster_public_id FROM stories WHERE id = ?', [id]);
  const { affectedRows } = await db.execute('DELETE FROM stories WHERE id = ?', [id]);
  if (!affectedRows) throw ApiError.notFound('القصة غير موجودة');
  if (story && story.poster_public_id) await cloudinary.destroy(story.poster_public_id);
}

/**
 * Records which Cloudinary asset a studio-generated story owns, after the
 * story row exists. Kept separate from createStory so the general create
 * endpoint can never be used to claim (and later delete) another story's
 * asset: only the studio calls this, with a public_id it just uploaded.
 */
async function attachPoster(id, publicId, source) {
  await db.execute(
    'UPDATE stories SET poster_public_id = ?, poster_source = ? WHERE id = ?',
    [publicId, source, id]
  );
}

/**
 * Views · distinct viewers · clicks · per-town breakdown — and nothing an
 * auction would need. No CPM, no eCPM, no frequency: there is no auction
 * here, and those numbers would only confuse a local merchant (#20 step 8,
 * decision ٦).
 */
async function getStoryMetrics(id) {
  await getStoryOrThrow(id);

  const [viewsRow, clicksRow, townRows] = await Promise.all([
    db.queryOne(
      `SELECT COUNT(*) AS views, COUNT(DISTINCT viewer_key) AS distinct_viewers
         FROM story_views WHERE story_id = ?`,
      [id]
    ),
    db.queryOne('SELECT COUNT(*) AS clicks FROM story_clicks WHERE story_id = ?', [id]),
    db.query(
      `SELECT COALESCE(viewer_town, 'غير معروفة') AS town, COUNT(*) AS views
         FROM story_views WHERE story_id = ?
        GROUP BY COALESCE(viewer_town, 'غير معروفة')
        ORDER BY views DESC`,
      [id]
    )
  ]);

  return {
    views: Number(viewsRow.views),
    distinct_viewers: Number(viewsRow.distinct_viewers),
    clicks: Number(clicksRow.clicks),
    town_breakdown: townRows.map(row => ({ town: row.town, views: Number(row.views) }))
  };
}

module.exports = {
  EXPIRY_PRESETS,
  presetToExpiresAt,
  listPublicStories,
  entryCard,
  recordView,
  recordClick,
  reportStory,
  listAllStoriesForAdmin,
  reorderStories,
  normalisePlacement,
  createStory,
  updateStory,
  deleteStory,
  attachPoster,
  getStoryMetrics
};
