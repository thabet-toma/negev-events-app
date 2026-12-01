'use strict';

const express = require('express');
const rateLimit = require('express-rate-limit');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const config = require('../config');
const events = require('../services/events.service');
const occasionTypes = require('../services/occasionTypes.service');
const villages = require('../services/villages.service');
const townsService = require('../services/towns.service');
const notifications = require('../services/notifications.service');
const diwans = require('../services/diwans.service');
const activity = require('../services/activity.service');
const facebook = require('../services/facebook.service');
const { announceNotification, announceNewEvent } = require('../realtime/announce');
const { isAdminForTown, townScopeClause } = require('../services/adminScope.service');
const logger = require('../utils/logger');
const realtime = require('../realtime');
const { eventMedia } = require('../middleware/upload');
const cloudinary = require('../services/cloudinary.service');
const { authenticate, optionalAuthenticate, ADMIN_ROLES } = require('../middleware/auth');
const { regionIdForRequest } = require('../middleware/region');
const {
  cleanString, requireDate, optionalDate, requireMonth, parseCoordinate, parseId, optionalId, parseHonorees,
  parseEventDays, parseCsvList, parseFlag, parseEventVisibility, parsePartySize,
  parsePublishAt, samePublishMinute, MAX_HONOREES
} = require('../middleware/validate');
const { VILLAGES_TOWN, REACTION_TYPES, MAX_EVENT_DAYS, OCCASION_FIELD_KEYS, INVITE_BATCH_MAX } = require('../constants');

const router = express.Router();

// --- Public reads -------------------------------------------------

/**
 * No `X-App-Version` header at all → a pre-#20 client. Its presence, not its
 * value, is what matters: the platform only needs to know whether the caller
 * declared itself, not compare versions (that comparison is ADR-0004's, and
 * stays client-side) (#20 step 4, decision و).
 */
function isLegacyClient(req) {
  return !req.get('X-App-Version');
}

/**
 * `?occasion_type_id=` and `?village_id=` each accept a single id or a
 * comma-separated list — a lone value is built as a one-element `IN (?)`,
 * the same query MySQL would run for `= ?`, so a caller sending one value
 * (every client today) sees no change at all (#85 batch 5, stories 40/43).
 * Shared by `/events` and `/map/events` so the two can't drift apart.
 */
function parseIdListParam(raw, label) {
  const values = parseCsvList(raw, label);
  if (!values) return null;
  return [...new Set(values.map(value => parseId(value, label)))];
}

/**
 * Same list shape as `parseIdListParam`, for `?town=`. `'الكل'` inside a list
 * still means "no town filter" — the same sentinel a single `?town=الكل`
 * already carried — so a filter UI can add it to a selection without a
 * special case.
 *
 * Deliberately NOT validated against the towns table, unlike publishing an
 * event: towns are duplicated by hand in `mobile/lib/config.dart`, so a
 * published APK can legitimately be filtering on a name the server no longer
 * recognises, and a live APK cannot be pushed a fix. Rejecting the request
 * would take the caller's whole feed down over one stale filter value; the
 * pre-#85 behaviour of matching nothing for an unrecognised town is more
 * forgiving and is kept on purpose — do not "fix" this back to a 400.
 */
function parseTownListParam(raw) {
  const values = parseCsvList(raw, 'البلدة');
  if (!values) return null;
  if (values.includes('الكل')) return null;
  return values;
}

/**
 * ترتيب القائمة `?sort=` (الرئيسية الجديدة): القيمة المقبولة الوحيدة اليوم
 * `newest` — أحدث ما أُضيف أولاً. الغياب بكل أشكاله (`undefined`، `null`، نصّ
 * أبيض) يعني «بلا تغيير» فيبقى الترتيب القائم حرفاً بحرف، وقيمة أخرى **تُرفض
 * 400 عربية** بدل الهبوط الصامت إلى ترتيب آخر لا يطلبه القارئ. والخدمة تستقبل
 * هذه القيمة وتختار بها من قائمة بيضاء ثابتة (`EVENT_SORT_ORDERS`)، فلا يصل
 * نصّ العميل إلى `ORDER BY` إطلاقاً.
 */
function parseEventSort(raw) {
  const cleaned = cleanString(raw, 20);
  if (!cleaned) return null;
  if (cleaned !== 'newest') {
    throw ApiError.badRequest('قيمة الترتيب غير صالحة');
  }
  return cleaned;
}

// `optionalAuthenticate`: an anonymous caller sees the list unchanged, but a
// logged-in one also gets `is_reminded` on every card, so the client knows
// which button state ("ذكّرني" on/off) to render without a second request.
router.get('/events', optionalAuthenticate, asyncHandler(async (req, res) => {
  const towns = parseTownListParam(req.query.town);
  const search = cleanString(req.query.search, 100);
  const date = optionalDate(req.query.date);
  // فلتر التاريخ في العملاء (اليوم، غداً، هذا الأسبوع، الخميس–السبت، يوم مختار).
  const dateFrom = optionalDate(req.query.date_from);
  const dateTo = optionalDate(req.query.date_to);
  if (dateFrom && dateTo && dateFrom > dateTo) {
    throw ApiError.badRequest('نطاق التاريخ غير صالح: البداية بعد النهاية');
  }
  const occasionTypeIds = parseIdListParam(req.query.occasion_type_id, 'نوع المناسبة');
  const villageIds = parseIdListParam(req.query.village_id, 'القرية');
  const archive = req.query.archive === '1' || req.query.archive === 'true';
  const upcoming = req.query.upcoming === '1' || req.query.upcoming === 'true';
  // ترتيب صريح اختياري (`?sort=newest`) — لا يمسّ أي مرشّح أو ترقيم، ويُتحقق
  // منه هنا قبل الخدمة (قيمة غير معروفة ← 400 عربية).
  const sort = parseEventSort(req.query.sort);
  const legacyOnly = isLegacyClient(req);
  // محافظة الاكتشاف (تذكرة #121): تُقرأ دائماً — ترويسة `X-Region`، أو محافظة
  // الحساب لمسجَّل بلا ترويسة، أو الافتراضية. الخدمة وحدها تقرّر كيف تُترجَم
  // إلى شرط استعلام، فتبقى بلا `req`/`res`.
  // و«كل المحافظات» (تذكرة #161): علَم استعلام صريح يتجاوز التقييد لهذا الطلب
  // وحده فيعود `regionId` هنا `null` («بلا تقييد» كما تفهمه الخدمة). الافتراضي
  // بلا العلَم لم يتغيّر.
  const allRegions = parseFlag(req.query.all_regions);
  const regionId = await regionIdForRequest(req, { allRegions });

  const [result, announcements] = await Promise.all([
    events.listPublicEvents({
      towns, search, date, dateFrom, dateTo, occasionTypeIds, villageIds, archive, upcoming, legacyOnly,
      regionId, sort,
      page: req.query.page,
      limit: req.query.limit,
      userId: req.user ? req.user.id : null
    }),
    events.listLiveAnnouncements({ legacyOnly, regionId })
  ]);
  res.json({ success: true, ...result, announcements });
}));

// `optionalAuthenticate` هنا أيضاً كي يرى المسجَّل خريطة محافظة حسابه بلا
// ترويسة، بنفس قاعدة `/events` — لا شيء في الاستجابة يتغيّر لغيره.
router.get('/map/events', optionalAuthenticate, asyncHandler(async (req, res) => {
  const towns = parseTownListParam(req.query.town);
  const occasionTypeIds = parseIdListParam(req.query.occasion_type_id, 'نوع المناسبة');
  const villageIds = parseIdListParam(req.query.village_id, 'القرية');
  // العلَم نفسه في `/events` (تذكرة #161): دبابيس المحافظة وحدها هي الافتراضي،
  // و`all_regions=1` يوسّع الخريطة لهذا الطلب وحده.
  const allRegions = parseFlag(req.query.all_regions);
  const regionId = await regionIdForRequest(req, { allRegions });

  res.json({
    success: true,
    points: await events.listMapPoints({
      towns, occasionTypeIds, villageIds, legacyOnly: isLegacyClient(req), regionId
    })
  });
}));

/**
 * `town_coordinates` lives on this same endpoint (not a new one) — the map
 * picker already calls `GET /api/towns` to fill the town dropdown, so it
 * opens on the right centre from that one response instead of a second
 * round trip or a copy of the town centres hardcoded into the web bundle
 * (#20 step 6, decision ١). 'القرى والتجمعات' has no key here on purpose —
 * it is a catch-all bucket, not a place a map can centre on. Both keys are
 * built from the same `towns` rows, so a town a super_admin adds or
 * disables appears in (or leaves) the two together.
 */
router.get('/towns', asyncHandler(async (req, res) => {
  const [townNames, townCoordinates, discovery] = await Promise.all([
    townsService.activeNames(),
    townsService.coordinatesByName(),
    // قراءة الاكتشاف (تذكرة #127) — صنفان: النشطة بالعدّادين، والموقوفة
    // بالاسم والمعرّف وحدهما. لا تُستعمل للتحقق من مكان نشر.
    townsService.listDiscoveryRegions()
  ]);
  res.json({
    success: true,
    towns: ['الكل', ...townNames],
    town_coordinates: townCoordinates,
    // Additive: each **active** region (محافظة) with its centre, its active
    // towns' names, and its real counts (active towns / approved events). A
    // region's own name is also a publishable place — the fallback when the
    // exact town is not known — so clients offer it after that region's towns.
    //
    // The stopped ones are deliberately NOT here. Every APK published before
    // #127 builds the publish town picker from `regions` without checking any
    // state, so a stopped region in this array would be offered as a valid
    // place and then refused with 400. They travel in `regions_soon` instead.
    regions: discovery.regions,
    // `{ id, name }` only: shown «قريباً» in the discovery picker, never
    // selectable, never published into, never a map centre.
    regions_soon: discovery.soon,
    villages: await villages.listActive(),
    stats: await events.townStats()
  });
}));

/**
 * «الأكثر تفاعلاً هذا الأسبوع» (تذكرة #177) — عام (`optionalAuthenticate`:
 * المجهول يرى الشيء نفسه، والمسجَّل تصل محافظةُ حسابه كما في `/events`)
 * ويغذّي قسم الويب وقسم التطبيق معاً. يعيد `{ events, window_days }`: أعلى
 * **ستّ**
 * مناسبات بمجموع إشاراتها الأربع (تفاعل، تبريكة معتمدة، تذكير، جواب «جاي»)
 * داخل نافذة `TRENDING_WINDOW_DAYS` (٧) وحدها، وصفٌّ بلا إشارة في النافذة
 * لا يظهر أصلاً (`HAVING signal_score > 0`)، فالقسم يختفي حين لا نتيجة بلا
 * حالة خاصة في أي عميل. والبوابة في الخدمة `PUBLIC_EVENT_VISIBLE_SQL_EVENTS`
 * بساعة `publishNowClock()`: غير المعتمدة و«بالرابط فقط» والمجدولة غائبة،
 * **والعزاء مستبعد بالعلم `tone` لا بالاسم**، ولا شرط «قادم» ولا نافذة بقاء.
 *
 * **قبل `/events/calendar` عمداً** وأمام `/events/:id` (ترتيب التسجيل هو الذي
 * يحكم في Express): بغير ذلك التقط `:id` كلمة `trending` فردّ عليها `parseId`
 * بخطأ 400 عن معرّف مناسبة.
 *
 * **و`region_id` مزدوج المصدر عمداً:** الويب والتطبيق يمرّرانه صراحةً من
 * المنتقي (`?region_id=`، و`optionalId` يردّ 400 عربية على غير الرقمي)، وهو
 * **فلتر القارئ** كما في التقويم؛ ومن لا يمرّره (أو يمرّر `all_regions=1`)
 * يأخذ محافظة الاكتشاف من `regionIdForRequest` — ترويسة `X-Region`، أو محافظة
 * الحساب، أو الافتراضية — فتعمل النسخ المنشورة بلا تغيير، والعلَم يوسّع
 * لهذا الطلب وحده.
 *
 * **و`optionalAuthenticate` هنا كما في `/events` و`/map/events`:** بلاها لا
 * يجد `regionIdForRequest` صفَّ `req.user` أصلاً، فيسقط طلبٌ موثَّق بلا ترويسة
 * إلى المحافظة الافتراضية بدل محافظة حسابه — وهو ما ينافيه هذا التعليق نفسه.
 * ولا شيء في الاستجابة يتغيّر لغيره: لا رمز ولا حالة صفّ.
 */
router.get('/events/trending', optionalAuthenticate, asyncHandler(async (req, res) => {
  const explicitRegionId = optionalId(req.query.region_id, 'المحافظة');
  const allRegions = parseFlag(req.query.all_regions);
  const regionId = explicitRegionId !== null
    ? explicitRegionId
    : await regionIdForRequest(req, { allRegions });

  res.json({
    success: true,
    ...(await events.listTrendingEvents({ regionId, legacyOnly: isLegacyClient(req) }))
  });
}));

/**
 * «الأعراس المميزة» — عام (`optionalAuthenticate`: المجهول يرى الشيء نفسه،
 * والمسجَّل تصل محافظةُ حسابه كما في `/events` و`/events/trending`).
 * يعيد `{ success: true, events }` للمناسبات المبرزة النشِطة التي لم تنتهِ
 * بعد، مرتَّبةً تصاعدياً بـ`event_date ASC, id ASC` وبنفس شكل صفّ التغذية
 * وtrending تماماً.
 *
 * **قبل `/events/:id` عمداً** بجانب `/events/trending`: بغير ذلك التقط `:id`
 * كلمة `featured` فردّ عليها `parseId` بخطأ 400 عن معرّف مناسبة.
 */
router.get('/events/featured', optionalAuthenticate, asyncHandler(async (req, res) => {
  const explicitRegionId = optionalId(req.query.region_id, 'المحافظة');
  const allRegions = parseFlag(req.query.all_regions);
  const regionId = explicitRegionId !== null
    ? explicitRegionId
    : await regionIdForRequest(req, { allRegions });

  res.json({
    success: true,
    ...(await events.listFeaturedEvents({ regionId, legacyOnly: isLegacyClient(req) }))
  });
}));

/**
 * تقويم الشهر (تذكرة #175) — عام، بلا مصادقة: `?month=YYYY-MM` إلزامي
 * و`?region_id=` اختياري. يعيد `{ days: [{ date, count }] }` لما فيه مناسبة
 * وحدها، بلا صفوف صفرية.
 *
 * **قبل `/events/:id` عمداً** (ترتيب التسجيل هو الذي يحكم في Express): وإلا
 * التقط `:id` كلمة `calendar` فردّ عليها `parseId` بخطأ 400 عن معرّف مناسبة.
 *
 * و`region_id` يُقرأ من الاستعلام صراحةً، لا من `regionIdForRequest`: تقويم
 * الشهر يفلتره القارئ بنفسه (بينها «كل المحافظات»)، فلا يُقيَّد بمحافظة
 * الاكتشاف المحفوظة التي تحملها ترويسة `X-Region` وحدها التغذية والخريطة.
 *
 * و`legacyOnly` كالتغذية والخريطة: عميل بلا `X-App-Version` لا يرى إلا نوع
 * المناسبة الأول، فلا يُعَدّ له نوع لا يستطيع رسمه.
 */
router.get('/events/calendar', asyncHandler(async (req, res) => {
  const month = requireMonth(req.query.month);
  const regionId = optionalId(req.query.region_id, 'المحافظة');

  res.json({
    success: true,
    ...(await events.listCalendarDays({ month, regionId, legacyOnly: isLegacyClient(req) }))
  });
}));

// `optionalAuthenticate`: an anonymous caller still gets the event (public
// read, unchanged), but a logged-in one also sees their own pending
// congratulation tagged, never anyone else's (#20 step 5, decision 4).
router.get('/events/:id', optionalAuthenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const event = await events.getEventDetails(eventId, {
    legacyOnly: isLegacyClient(req),
    userId: req.user ? req.user.id : null
  });
  res.json({ success: true, event });
}));

/**
 * «أضف إلى تقويم الهاتف» (تذكرة #176) — ملف iCalendar لصفحة المناسبة، **عام
 * بلا مصادقة** (رابط تنزيل عادي في الويب وفي التطبيق). التوليد كله في
 * `events.getEventCalendar` — هنا ترويسات الاستجابة وحدها، ولا حرف من محتوى
 * الملف يُبنى في طبقة المسارات.
 *
 * والبوابة في الخدمة لا هنا: معتمدة **وعامة**، ومجدولةٌ بلغ موعدُها (أو غير
 * مجدولة)، وإلا 404 واحدة للمعلّقة و«بالرابط فقط» والمجدولة التي لم يبلغ موعدها
 * وغير الموجودة. و`filename` من المعرّف الرقمي وحده؛
 * لا شيء يكتبه مستخدم يدخل `Content-Disposition`، فلا حقن ترويسات.
 *
 * ولا علاقة له بـ`/e/:id` (ADR-0006): رابط التقويم لا يُدرج في صفحة المشاركة
 * ولا يُربط منها — هي صفحة معاينة اجتماعية، لا صفحة مناسبة.
 */
router.get('/events/:id/calendar.ics', asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const { filename, body } = await events.getEventCalendar(eventId);
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(body);
}));

// --- Event submission ---------------------------------------------

/**
 * Formatters for every field an occasion type may show/hide, beyond the
 * three structural ones (occasion_type_id, honorees, town, event_date)
 * handled directly above. A field absent from `fieldsByKey` is hidden for
 * this type, so its submitted value — if any — is dropped silently instead
 * of being stored or rejected: an old client sending e.g. `youth_party_date`
 * on a عزا must not have its whole request break over it.
 */
function buildOptionalFieldFormatters(req, posterFile, audioFile, artistImageFile) {
  return {
    title: () => cleanString(req.body.title, 255),
    family_clan: () => cleanString(req.body.family_clan, 150),
    location_name: () => cleanString(req.body.location_name, 1000),
    secondary_location_name: () => cleanString(req.body.secondary_location_name, 1000),
    event_end_date: () => optionalDate(req.body.event_end_date),
    youth_party_date: () => optionalDate(req.body.youth_party_date),
    dinner_time: () => cleanString(req.body.dinner_time, 100),
    poster_url: () => (posterFile ? `/uploads/${posterFile.filename}` : cleanString(req.body.custom_poster_url, 2000)),
    audio_url: () => (audioFile ? `/uploads/${audioFile.filename}` : null),
    audio_title: () => cleanString(req.body.audio_title, 200),
    host_phone: () => cleanString(req.body.host_phone, 30),
    artist_name: () => cleanString(req.body.artist_name, 150),
    // Same pattern as poster_url: an uploaded file wins, otherwise an
    // externally-hosted URL the publisher typed in — never a placeholder
    // when both are absent (#9, #11 — the field must vanish, not blank out).
    artist_image_url: () => (artistImageFile ? `/uploads/${artistImageFile.filename}` : cleanString(req.body.custom_artist_image_url, 2000))
  };
}

router.post('/events', authenticate, eventMedia, asyncHandler(async (req, res) => {
  const occasionTypeId = parseId(req.body.occasion_type_id, 'نوع المناسبة');
  const type = await occasionTypes.getTypeById(occasionTypeId);
  if (!type || !type.is_active) {
    throw ApiError.badRequest('نوع المناسبة غير معروف أو غير نشِط');
  }

  const fieldsByKey = {};
  for (const field of type.fields) fieldsByKey[field.field_key] = field;
  const labelOf = (key, fallback) => fieldsByKey[key]?.label || fallback;

  // Structural fields: always required regardless of is_required — either a
  // NOT NULL column (town, event_date) or the row groom_name is derived from
  // (honorees) — but the message uses this type's own label for the field.
  const honorees = parseHonorees(req.body.honorees, { max: MAX_HONOREES });
  if (!honorees.length) {
    throw ApiError.badRequest(`${labelOf('honorees', 'أصحاب المناسبة')} مطلوب`);
  }

  // Extra days are a child list like honorees, but follow the ordinary
  // optional-field rule: hidden for this type means the input is dropped
  // silently (never rejected), and only a type that marks the field required
  // demands a non-empty list — with its own label, like every other field.
  let extraDays = [];
  if (fieldsByKey.extra_days) {
    extraDays = parseEventDays(req.body.extra_days, { max: MAX_EVENT_DAYS });
    if (fieldsByKey.extra_days.is_required && !extraDays.length) {
      throw ApiError.badRequest(`${labelOf('extra_days', 'أيام إضافية')} مطلوب`);
    }
  }

  // An active town, or a region's own name when the exact town is not known
  // (no fallback pin for the latter — see createEvent).
  const town = cleanString(req.body.town, 100);
  if (!town || !(await townsService.isActivePlace(town))) {
    throw ApiError.badRequest(`قيمة ${labelOf('town', 'البلدة')} غير صالحة`);
  }

  // المحافظة اختيارية (تذكرة #120): تُقرأ فقط إن أُرسلت، ولا تُلزم — عميل
  // 1.21.3 المنشور لا يعرفها أصلاً، وترويسة `X-Region` ليست موضوع هذه التذكرة
  // (#121). الخدمة تتحقق أنها محافظة نشطة وتشتقّ من البلدة أو الافتراضية عند
  // غيابها، فلا يتغيّر سلوك أي طلب لا يرسلها.
  const regionId = optionalId(req.body.region_id, 'المحافظة');

  // الظهور (تذكرة #166): «عام» افتراضاً أو «بالرابط فقط». ليس حقلاً من حقول
  // النوع، فلا يمرّ بجدول `occasion_type_fields` ولا يلزم منه إعداد نوع؛ وغيابه
  // (كل عميل منشور اليوم) يعني «عام» فلا يتغيّر أي نشر قائم.
  const visibility = parseEventVisibility(req.body.visibility);

  // موعد النشر المجدول (تذكرة #167): اختياري، وفي المستقبل حصراً — والماضي
  // يُرفض 400 عربية. ليس حقلاً من حقول النوع ولا يمرّ بجدول
  // `occasion_type_fields`، كالظهور فوقه تماماً؛ وغيابه (كل عميل منشور اليوم)
  // يعني «بلا جدولة: يُنشر متى اعتُمد».
  const publishAt = parsePublishAt(req.body.publish_at);

  // Integrity rule enforced here, not by the schema: `village_id` and
  // `requested_village_name` ("قريتي غير موجودة") may only be set under the
  // villages catch-all, never both at once, and a NEW publish under it must
  // carry one of them (existing pre-villages rows stay NULL forever — never
  // guessed).
  let villageId = req.body.village_id === undefined || req.body.village_id === null || req.body.village_id === ''
    ? null
    : parseId(req.body.village_id, 'القرية');
  let requestedVillageName = cleanString(req.body.requested_village_name, 100);
  if (villageId !== null && town !== VILLAGES_TOWN) {
    throw ApiError.badRequest('لا يمكن اختيار قرية إلا ضمن بند "القرى والتجمعات"');
  }
  if (requestedVillageName !== null && town !== VILLAGES_TOWN) {
    throw ApiError.badRequest('لا يمكن كتابة اسم قرية إلا ضمن بند "القرى والتجمعات"');
  }
  if (villageId !== null && requestedVillageName !== null) {
    throw ApiError.badRequest('اختر القرية من القائمة أو اكتب اسم قريتك — لا الاثنين معاً');
  }
  if (town === VILLAGES_TOWN && villageId === null && requestedVillageName === null) {
    throw ApiError.badRequest('اختر القرية من القائمة أو اكتب اسم قريتك');
  }
  let village = null;
  if (villageId !== null) {
    village = await villages.findActiveById(villageId);
    if (!village) throw ApiError.badRequest('القرية المختارة غير معروفة أو غير نشِطة');
  } else if (requestedVillageName !== null) {
    // A typed name that is already an active village is that village — linked
    // (and its pin inherited) exactly as if it had been picked from the list.
    village = await villages.findActiveByName(requestedVillageName);
    if (village) {
      villageId = village.id;
      requestedVillageName = null;
    }
  }

  const eventDate = requireDate(req.body.event_date, labelOf('event_date', 'تاريخ المناسبة'));

  const posterFile = req.files?.poster?.[0];
  const audioFile = req.files?.audio?.[0];
  const artistImageFile = req.files?.artist_image?.[0];

  const latitude = parseCoordinate(req.body.latitude, 90, 'خط العرض');
  const longitude = parseCoordinate(req.body.longitude, 180, 'خط الطول');
  // Computed on the values as submitted, before createEvent falls back to the
  // town's own centre for a missing pin — that fallback obviously agrees with
  // the chosen town, so it would never have anything to warn about anyway.
  const locationWarning = await events.checkTownMismatch(town, latitude, longitude);

  const payload = {
    occasion_type_id: occasionTypeId,
    occasionTypeName: type.name,
    default_poster_url: type.default_poster_url,
    honorees,
    extra_days: extraDays,
    town,
    village_id: villageId,
    requested_village_name: requestedVillageName,
    villageCoords: village ? { lat: village.latitude, lng: village.longitude } : null,
    region_id: regionId,
    visibility,
    publish_at: publishAt,
    event_date: eventDate,
    latitude,
    longitude
  };

  const formatters = buildOptionalFieldFormatters(req, posterFile, audioFile, artistImageFile);
  for (const [key, formatter] of Object.entries(formatters)) {
    const field = fieldsByKey[key];
    if (!field) continue; // hidden for this occasion type — ignore any submitted value

    const value = formatter();
    if (field.is_required && (value === null || value === undefined)) {
      throw ApiError.badRequest(`${field.label} مطلوب`);
    }
    payload[key] = value;
  }

  // محافظة المناسبة الجديدة تُحسب **مرّة واحدة** هنا بالقاعدة الوحيدة (تذكرة
  // #120)، ويُمرَّر الناتج إلى `createEvent` كما هو وتستعمله موضوعُ الحارس أيضاً
  // (تذكرة #123): المحافظة التي قارن بها الحارس هي نفسها التي تُخزَّن، فلا
  // يفترقان ولو تغيّرت وسائط الحساب لاحقاً (تذكرة #121 — محافظة القرية مثلاً).
  const eventRegionId = await townsService.resolveRegionForEventPlace({ town, regionId });

  // Possible-duplicate guard — only where this publish goes live at once.
  // Anything that lands in the queue is checked by the admin who approves it
  // (PATCH /admin/events/:id/status); an ordinary user is never told and
  // never stopped. An admin goes ahead only by resending with
  // `confirm_duplicate`, and that choice is logged.
  const autoApprove = await isAdminForTown(req.user, town);
  let duplicates = [];
  if (autoApprove) {
    [duplicates] = await events.findPossibleDuplicates([{
      names: honorees.map(honoree => honoree.name),
      // نفس العائلة التي سيكتبها `createEvent` (تذكرة #159) — لا مقدار مخزَّن
      // بعد، فالقاعدة المشتركة وحدها تجعل الحارس يقارن ما سيُكتب فعلاً.
      family_clan: events.familyClanFor(payload.family_clan, honorees),
      region_id: eventRegionId,
      town,
      village_id: villageId,
      requested_village_name: requestedVillageName,
      event_date: eventDate,
      event_end_date: payload.event_end_date ?? null
    }], { scope: await townScopeClause(req.user, 'e') });
    if (duplicates.length && !parseFlag(req.body.confirm_duplicate)) {
      logger.info('events.duplicate_blocked', { duplicateIds: duplicates.map(d => d.id) });
      throw events.possibleDuplicateError(duplicates);
    }
  }

  // Images go on to Cloudinary only once every check above has passed, so a
  // refused publish leaves nothing there. Audio stays on disk (owner's call).
  if (posterFile && payload.poster_url) payload.poster_url = await cloudinary.storeUploadedImage(posterFile, 'posters');
  if (artistImageFile && payload.artist_image_url) {
    payload.artist_image_url = await cloudinary.storeUploadedImage(artistImageFile, 'artists');
  }

  // Ownership is built from the publish itself (authenticate above already
  // rejected an anonymous request). An admin publishing in one of their own
  // towns still publishes straight away; outside their towns — or with no
  // towns assigned at all — the publish lands in the moderation queue like
  // anyone else's, never rejected (services-directory spec, story 25).
  const created = await events.createEvent(payload, {
    autoApprove,
    createdBy: req.user.id,
    // المحلولة أعلاه — لا تُحسب مرّتين.
    regionId: eventRegionId
  });

  realtime.emit('admin_new_pending_event', created);
  await activity.record({ actorId: req.user.id, action: 'event_created', eventId: created.id });
  if (duplicates.length) {
    await activity.record({
      actorId: req.user.id,
      action: 'event_duplicate_override',
      eventId: created.id,
      details: duplicates.map(d => `#${d.id}`).join('، ')
    });
  }
  if (created.status === 'approved') {
    // الإعلان العام لـ«مناسبة جديدة» (تذكرة #166): `notifyNewEvent` يعيد `null`
    // لمناسبة «بالرابط فقط»، فيصمت معه كل ما يحمل عنوانها إلى الناس — الإشارة
    // اللحظية الواحدة التي يعيد كل عميل متّصل بسببها جلبه، وصفّ الإشعار،
    // والدفع. أما تنبيه الناشر («قوّي مناسبتك») فليس إعلاناً عاماً ويبقى.
    //
    // و**المجدولة لا تُعلن الآن** (تذكرة #167): الصفّ معتمد لكن `publish_at` لم
    // يبلغ بعد، فكل قائمة عامة لا تراه — ولا يجوز أن يسمع به أحد قبل موعده.
    // الإشارة اللحظية إعلانٌ كذلك (تحمل عنوانه وبلده وتاريخه)، فتصمت مع الصفّ،
    // والمجدول وحده يُطلقهما حين يبلغ الموعد (`jobs/scheduler.js`).
    if (await events.publishGateOpen(created.id)) {
      const diwan = created.visibility === 'public'
        ? await diwans.resolveOrCreateForEvent({ ...created, region_id: eventRegionId })
        : null;
      const announcement = await notifications.notifyNewEvent({ ...created, created_by: req.user.id });
      if (announcement) {
        realtime.emit('new_event_created', created);
        announceNewEvent(announcement);
        if (diwan) {
          const diwanNotifs = await notifications.notifyDiwanEvent({
            diwan,
            event: { ...created, created_by: req.user.id }
          });
          diwanNotifs.forEach(announceNotification);
        }
      }
    }
    const nudge = await notifications.createEventNudge(created.id, 1);
    if (nudge) announceNotification(nudge);
    facebook.publishEventSafely(created);
  }

  res.status(201).json({
    success: true,
    message: created.status === 'approved'
      ? 'تم نشر المناسبة فوراً بنجاح!'
      : 'تم استلام طلب المناسبة بنجاح! سيتم مراجعته واعتماده من قبل الإدارة خلال دقائق.',
    eventId: created.id,
    status: created.status,
    location_warning: locationWarning
  });
}));

// --- Event edit (owner or admin) -----------------------------------

/**
 * Owner, super_admin, or an admin scoped to this event's town — governs
 * editing an event, reading/moderating its congratulations, and reading its
 * amendment log. `isAdminForTown` already resolves a super_admin to true
 * regardless of town, so a single call covers both admin tiers.
 */
async function assertCanManageEvent(req, existing) {
  if (existing.created_by !== null && existing.created_by === req.user.id) return;

  if (ADMIN_ROLES.includes(req.user.role) && await isAdminForTown(req.user, existing.town)) {
    return;
  }

  if (existing.created_by === null) {
    throw ApiError.forbidden('هذه المناسبة غير مرتبطة بأي حساب — الوصول إليها متاح للإدارة فقط حتى يطالب بها صاحبها');
  }
  throw ApiError.forbidden('لا تملك صلاحية الوصول إلى هذه المناسبة');
}

/** Arabic warning naming the conflicting event and its date — shared by the standalone check and the post-edit recheck. */
function buildCollisionMessage(conflict) {
  return `تعارض محتمل مع مناسبة "${conflict.title}" بتاريخ ${conflict.event_date}${conflict.town ? ` في ${conflict.town}` : ''}`;
}

/**
 * أعمدة الصفّ التي يقرأها حارس التكرار وحدها: العائلة والمكان والتاريخ.
 * والأصحاب فئة منفصلة (متعدّدة القيم) تُقرأ من `event_honorees`، والمحافظة
 * تُحسب بقاعدتها في `editedRegion`. القائمة واحدة يبنى منها قرار «هل تحرّك
 * مدخل؟» وملفّ المقارنة معاً، فلا تفترقان إن أُضيف عمود يوماً (تذكرة #159).
 */
const GUARDED_INPUT_COLUMNS = [
  'family_clan', 'town', 'village_id', 'requested_village_name', 'event_date', 'event_end_date'
];

router.patch('/events/:id', authenticate, eventMedia, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const existing = await events.getEventForEdit(eventId);
  await assertCanManageEvent(req, existing);

  const body = { ...(req.body || {}) };
  const changes = {};

  // An edit honours the type's field visibility exactly as a publish does
  // (buildOptionalFieldFormatters above): a field this occasion type does not
  // show is ignored silently, never written through a PATCH. The hidden keys
  // are dropped from the body copy up front — one lookup, and the same filter
  // applies to every field branch below, extra_days included, instead of a
  // per-field check. An event with no occasion type (a pre-#20 row) has
  // nothing to consult, so nothing is filtered.
  const occasionType = existing.occasion_type_id
    ? await occasionTypes.getTypeById(existing.occasion_type_id)
    : null;
  const visibleFieldKeys = occasionType ? new Set(occasionType.fields.map(field => field.field_key)) : null;
  const isFieldVisible = key => !visibleFieldKeys || visibleFieldKeys.has(key);
  if (visibleFieldKeys) {
    for (const key of OCCASION_FIELD_KEYS) {
      if (!visibleFieldKeys.has(key)) delete body[key];
    }
  }

  // محافظة اختيارية (تذكرة #120) — تُقرأ فقط إن أُرسلت، ولا تدخل `changes`:
  // الخدمة تعيد حساب المحافظة من المكان بنفسها وتكتبها في نفس `UPDATE`، فلا
  // يظهر حقل مشتقّ في سجل التعديلات. غيابها (كل عميل منشور اليوم) يعني «اترك
  // المحافظة كما هي»، إلا إن تحرّك المكان فيُعاد حسابها.
  const regionId = optionalId(body.region_id, 'المحافظة');

  // الظهور (تذكرة #166) — قيمة مغلقة تُتحقَّق في `validate.js`، والغائبة تعني
  // «بلا تعديل» عند كل عميل منشور اليوم. ولا يدخل `changes` بل يُمرَّر وسيطاً
  // كالمحافظة: سجلّ التعديلات يطبع قيمة العمود كما هي، و«public/link_only»
  // مفتاحان إنجليزيان لا يصلحان نصّاً لمستخدم عربي. وتصنيفه تجميليّ أصلاً —
  // `visibility` ليست في `CRITICAL_AMENDMENT_FIELDS` — فلا يُعيد المناسبة إلى
  // المراجعة، وإلا صار رابطها `/e/:id` 404 وهو بالضبط ما يجب أن يبقى يعمل.
  const visibility = body.visibility === undefined
    ? null
    : parseEventVisibility(body.visibility, existing.visibility || 'public');

  // موعد النشر المجدول (تذكرة #167). الغياب والفراغ كلاهما «بلا تعديل» — وهو
  // ما يرسله عميل الموبايل حين لا يُملأ الحقل، ونموذج الويب لا يُرسل مفتاحاً
  // فارغاً أصلاً. وإعادة إرسال الموعد المخزَّن نفسه — وقد حلّ وصار ماضياً —
  // ليست «موعداً في الماضي» بل «كما هو»: `parsePublishAt` يقبلها بمقارنة
  // الدقيقة، فلا يُرفض حفظٌ لم يغيّر شيئاً (وهو نصّ معيار القبول).
  const publishAt = parsePublishAt(body.publish_at, { stored: existing.publish_at });
  if (publishAt !== null && !samePublishMinute(publishAt, existing.publish_at)) {
    // القيمة كما بُنيت في `parsePublishAt` (نصّ العمود نفسه) — فلا تُعاد صياغة.
    changes.publish_at = publishAt;
  }

  if (body.title !== undefined) changes.title = cleanString(body.title, 255) || existing.title;
  if (body.family_clan !== undefined) changes.family_clan = cleanString(body.family_clan, 150) || existing.family_clan;
  // A client that re-sends the event's own town unchanged (web/app.js does on
  // every save) is not choosing a town — so a town disabled after publishing
  // must not block an edit to the title alone.
  if (body.town !== undefined && cleanString(body.town, 100) !== existing.town) {
    const town = cleanString(body.town, 100);
    if (!town || !(await townsService.isActivePlace(town))) throw ApiError.badRequest('البلدة المختارة غير معروفة');
    changes.town = town;
    // Leaving the villages catch-all invalidates any village (picked or
    // typed) already on the row — clear it here unless this same edit sets a
    // new one below.
    if (town !== VILLAGES_TOWN && body.village_id === undefined) {
      changes.village_id = null;
    }
    if (town !== VILLAGES_TOWN && body.requested_village_name === undefined) {
      changes.requested_village_name = null;
    }
  }
  if (body.location_name !== undefined) {
    changes.location_name = cleanString(body.location_name, 1000) || existing.location_name;
  }
  if (body.secondary_location_name !== undefined) {
    changes.secondary_location_name = cleanString(body.secondary_location_name, 1000);
  }
  if (body.latitude !== undefined) changes.latitude = parseCoordinate(body.latitude, 90, 'خط العرض');
  if (body.longitude !== undefined) changes.longitude = parseCoordinate(body.longitude, 180, 'خط الطول');
  if (body.event_date !== undefined) changes.event_date = requireDate(body.event_date, 'تاريخ المناسبة');
  if (body.event_end_date !== undefined) changes.event_end_date = optionalDate(body.event_end_date);
  if (body.youth_party_date !== undefined) changes.youth_party_date = optionalDate(body.youth_party_date);
  // Unlike title/location_name above, an emptied dinner_time is a real edit,
  // not a form glitch: the field is optional per occasion type, so the owner
  // must be able to take back a time they no longer want announced. `?? ''`
  // because the column is NOT NULL — cleanString returns null on a blank.
  if (body.dinner_time !== undefined) changes.dinner_time = cleanString(body.dinner_time, 100) ?? '';
  if (body.poster_url !== undefined) changes.poster_url = cleanString(body.poster_url, 2000) || existing.poster_url;
  if (body.audio_url !== undefined) changes.audio_url = cleanString(body.audio_url, 2000);
  if (body.audio_title !== undefined) changes.audio_title = cleanString(body.audio_title, 200);
  if (body.host_phone !== undefined) changes.host_phone = cleanString(body.host_phone, 30);
  if (body.artist_name !== undefined) changes.artist_name = cleanString(body.artist_name, 150);
  if (body.artist_image_url !== undefined) changes.artist_image_url = cleanString(body.artist_image_url, 2000);

  // An uploaded file wins over the matching URL field, exactly as it does on
  // publish (buildOptionalFieldFormatters above). Until this route carried
  // `eventMedia` an edit could only ever point at a URL, so replacing a poster
  // meant hosting the new one somewhere else first — which is not something an
  // admin can be expected to do. Applied after the URL fields on purpose: a
  // request that carries both means the file.
  const uploads = req.files || {};
  const uploadedMedia = {
    poster_url: uploads.poster && uploads.poster[0],
    audio_url: uploads.audio && uploads.audio[0],
    artist_image_url: uploads.artist_image && uploads.artist_image[0]
  };
  Object.keys(uploadedMedia).forEach(field => {
    const file = uploadedMedia[field];
    // An uploaded file for a field this type hides is ignored too, the same
    // silent drop the URL branch above gets.
    if (file && isFieldVisible(field)) changes[field] = `/uploads/${file.filename}`;
  });

  const requestedVillageName = body.requested_village_name === undefined
    ? undefined
    : cleanString(body.requested_village_name, 100);
  if (body.village_id !== undefined) {
    const villageId = body.village_id === null || body.village_id === '' ? null : parseId(body.village_id, 'القرية');
    const finalTown = changes.town !== undefined ? changes.town : existing.town;
    if (villageId !== null && finalTown !== VILLAGES_TOWN) {
      throw ApiError.badRequest('لا يمكن اختيار قرية إلا ضمن بند "القرى والتجمعات"');
    }
    if (villageId !== null && requestedVillageName) {
      throw ApiError.badRequest('اختر القرية من القائمة أو اكتب اسم قريتك — لا الاثنين معاً');
    }
    if (villageId !== null) {
      // A picked village replaces any name typed earlier.
      changes.requested_village_name = null;
      const village = await villages.findActiveById(villageId);
      if (!village) throw ApiError.badRequest('القرية المختارة غير معروفة أو غير نشِطة');
      // A village is a place, so moving the event to one moves its pin —
      // the same derivation createEvent does. Without this the row keeps the
      // old village's coordinates and Waze sends guests to the wrong place,
      // which is the exact failure villages exist to fix. An explicit map
      // pick in this same request still wins, as it does on create.
      if (body.latitude === undefined) changes.latitude = village.latitude;
      if (body.longitude === undefined) changes.longitude = village.longitude;
    }
    changes.village_id = villageId;
  }

  // "قريتي غير موجودة" on edit — same rules as on publish. A typed name
  // replaces any picked village; one that is already an active village is
  // linked (and moves the pin) exactly like the village_id branch above.
  // An emptied value clears the typed name, as `village_id: null` does.
  if (requestedVillageName !== undefined) {
    const finalTown = changes.town !== undefined ? changes.town : existing.town;
    if (requestedVillageName !== null && finalTown !== VILLAGES_TOWN) {
      throw ApiError.badRequest('لا يمكن كتابة اسم قرية إلا ضمن بند "القرى والتجمعات"');
    }
    const village = requestedVillageName !== null ? await villages.findActiveByName(requestedVillageName) : null;
    if (village) {
      if (body.latitude === undefined) changes.latitude = village.latitude;
      if (body.longitude === undefined) changes.longitude = village.longitude;
      changes.village_id = village.id;
      changes.requested_village_name = null;
    } else {
      if (requestedVillageName !== null) changes.village_id = null;
      changes.requested_village_name = requestedVillageName;
    }
  }

  let honorees = null;
  if (body.honorees !== undefined) {
    honorees = parseHonorees(body.honorees, { max: MAX_HONOREES });
    if (!honorees.length) throw ApiError.badRequest('يجب إدخال اسم واحد على الأقل لأصحاب المناسبة');
  }

  // The key's absence means the caller never sent it — every published APK
  // today — so the existing days stay untouched; an empty array is a
  // deliberate "clear all days". Same visibility rule as on publish, applied
  // by the body filter above: a type without extra_days never receives the
  // list. An event with no occasion type (a pre-#20 row) has nothing to
  // consult, so it is applied.
  let extraDays = null;
  if (body.extra_days !== undefined) {
    extraDays = parseEventDays(body.extra_days, { max: MAX_EVENT_DAYS });
  }

  // موعد نشر مُرسَل صالح يمرّ من هذا الحارس ولو لم يتغيّر: «بلا تعديل» ليست
  // «طلب فارغ»، وإعادة إرسال الموعد المخزَّن نفسه (نموذج التعديل يملأ الحقل)
  // يجب أن تُحفَظ بلا رفض — وهو نصّ معيار القبول (تذكرة #167).
  if (!Object.keys(changes).length && honorees === null && extraDays === null
      && regionId === null && visibility === null && publishAt === null) {
    throw ApiError.badRequest('لم يتم إرسال أي تعديل');
  }

  // Moving a pinless event (typically one filed under a region because its
  // town was unknown) into a real town gives it that town's centre — the same
  // fallback a publish with no pin gets. Without this the row stays off the
  // map even after an admin resolves its town. An existing pin, a pin sent in
  // this same request, or one a village branch above already set is kept.
  if (changes.town !== undefined && body.latitude === undefined && body.longitude === undefined
      && changes.latitude === undefined && (existing.latitude === null || existing.longitude === null)) {
    const centre = (await townsService.coordinatesByName())[changes.town];
    if (centre) {
      changes.latitude = centre.lat;
      changes.longitude = centre.lng;
    }
  }

  // Same check as on publish, run on the values this edit actually lands on
  // — the field(s) that didn't change fall back to what's already on the row
  // — but only when the edit touches location at all, so an edit that never
  // mentions latitude/longitude/town never has anything new to warn about.
  let locationWarning = null;
  if (body.latitude !== undefined || body.longitude !== undefined || body.town !== undefined) {
    const finalTown = changes.town !== undefined ? changes.town : existing.town;
    const finalLatitude = changes.latitude !== undefined ? changes.latitude : existing.latitude;
    const finalLongitude = changes.longitude !== undefined ? changes.longitude : existing.longitude;
    locationWarning = await events.checkTownMismatch(finalTown, finalLatitude, finalLongitude);
  }

  // حارس التكرار على التعديل (تذكرة #159). لحظتا الخروج للعلن قبل اليوم كانتا
  // النشر الفوري والاعتماد؛ وتعديل مناسبة معتمدة باب ثالث يخرج منه التغيير إلى
  // الناس. الأدمن يُرفض بـ409 نفس شكل النشر حتى يُعيد الإرسال مع
  // `confirm_duplicate` (ويسجَّل التجاوز)، والمالك لا يُوقَف أبداً: تعديله
  // المشتبه يعود للمراجعة بدل أن يُنشر (قرار المالك).
  //
  // ولا يُقارَن التعديل إلا حين يغيّر ما يقرأه الحارس فعلاً: `changes` يحمل كل
  // قيمة أرسلها العميل، لا الفروق وحدها — ونموذج الموقع (`web/app.js`) يعيد
  // إرسال العائلة والتاريخ في كل حفظ. فوجود المفتاح ليس تعديلاً، والحكم للقاعدة
  // نفسها التي يصنّف بها `updateEvent` (`columnValueChanged`)، فلا يقول الحارس
  // «تغيّر» عمّا سيعتبره الكاتب «كما هو».
  let duplicates = [];
  let duplicateOverride = false;
  let reviewForDuplicate = false;
  if (existing.status === 'approved') {
    const storedHonorees = (await events.honoreesForEvents([eventId]))[eventId] || [];
    const storedNames = storedHonorees.length
      ? storedHonorees.map(honoree => honoree.name)
      : [existing.groom_name].filter(Boolean);
    const finalNames = honorees === null ? storedNames : honorees.map(honoree => honoree.name);
    // نفس الملفّ الذي سيكتبه `updateEvent`: قيمة الطلب إن جاءت، وإلا المخزَّنة.
    const finalValue = column => (changes[column] !== undefined ? changes[column] : existing[column]);
    const changedGuardInput = column => changes[column] !== undefined
      && events.columnValueChanged(column, existing[column], changes[column]);
    const movesGuardedInput = JSON.stringify(storedNames) !== JSON.stringify(finalNames)
      || GUARDED_INPUT_COLUMNS.some(changedGuardInput)
      || (regionId !== null && regionId !== undefined
        && String(regionId) !== String(existing.region_id ?? ''));

    if (movesGuardedInput) {
      // الصفّ النهائي كما سيكتبه `updateEvent` — لا كما هو مخزَّن اليوم. المحافظة
      // من الدالة نفسها التي يكتب بها، فلا يفترقان.
      const subjectRegionId = (await events.editedRegion(existing, { changes, regionId }))
        ?? existing.region_id;
      // ملفّ المقارنة من القائمة نفسها، لا نسخة يدوية ثانية منها.
      const guardedSubject = Object.fromEntries(
        GUARDED_INPUT_COLUMNS.map(column => [column, finalValue(column)])
      );
      [duplicates] = await events.findPossibleDuplicates([{
        names: finalNames,
        region_id: subjectRegionId,
        ...guardedSubject
      }], { scope: await townScopeClause(req.user, 'e'), excludeEventId: eventId });

      // الأدمن يُقاس ببلدة المناسبة المخزَّنة، كما يقيس `assertCanManageEvent`
      // صلاحيته — لا ببلدة يحملها التعديل الجديد.
      const editsAsAdmin = ADMIN_ROLES.includes(req.user.role)
        && await isAdminForTown(req.user, existing.town);
      if (duplicates.length && editsAsAdmin) {
        if (!parseFlag(req.body.confirm_duplicate)) {
          logger.info('events.duplicate_blocked_on_edit', {
            eventId, duplicateIds: duplicates.map(duplicate => duplicate.id)
          });
          throw events.possibleDuplicateError(duplicates);
        }
        duplicateOverride = true;
      }
      reviewForDuplicate = duplicates.length > 0 && !editsAsAdmin;
    }
  }

  // Same as on publish: images go on to Cloudinary only after every check
  // above — the type's field visibility included, so an upload for a field
  // this type hides is never stored anywhere — and a refused edit leaves
  // nothing there.
  if (uploadedMedia.poster_url && isFieldVisible('poster_url')) {
    changes.poster_url = await cloudinary.storeUploadedImage(uploadedMedia.poster_url, 'posters');
  }
  if (uploadedMedia.artist_image_url && isFieldVisible('artist_image_url')) {
    changes.artist_image_url = await cloudinary.storeUploadedImage(uploadedMedia.artist_image_url, 'artists');
  }

  const result = await events.updateEvent(eventId, existing, {
    changes, honorees, extraDays, regionId, visibility, changedBy: req.user.id, forceReview: reviewForDuplicate
  });
  if (changes.poster_url !== undefined) await events.releaseReplacedImage(existing.poster_url, changes.poster_url);
  if (changes.artist_image_url !== undefined) {
    await events.releaseReplacedImage(existing.artist_image_url, changes.artist_image_url);
  }

  const changedFields = [...result.changedColumns];
  if (result.honoreesChanged) changedFields.push('honorees');
  if (result.extraDaysChanged) changedFields.push('extra_days');
  if (changedFields.length) {
    await activity.record({ actorId: req.user.id, action: 'event_edited', eventId, details: changedFields.join(',') });
  }
  // تجاوز الأدمن حارس التكرار في تعديله — سطر مستقلّ كالاعتماد والنشر الفوري،
  // يسمّي ما حُذّر منه.
  if (duplicateOverride) {
    await activity.record({
      actorId: req.user.id,
      action: 'event_duplicate_override',
      eventId,
      details: duplicates.map(duplicate => `#${duplicate.id}`).join('، ')
    });
  }
  if (result.status === 'approved' && changes.family_clan !== undefined) {
    await diwans.syncEventDiwan(eventId);
  }
  // تعديل بقيت معه المناسبة منشورة يصل متابعيها الآن؛ تعديل أعادها للمراجعة
  // يصلهم عند اعتماده (admin.service.js) لا قبله.
  if (changedFields.length && existing.status === 'approved' && result.status === 'approved') {
    const followerNotifications = await notifications.notifyEventFollowersOnUpdate(eventId, {
      title: changes.title || existing.title,
      changedFields,
      updatedBy: req.user.id
    });
    followerNotifications.forEach(announceNotification);
  }

  // رسالة المالك لا تسمّي المناسبة المشابهة ولا تعرض مقارنة: قرار المالك أن
  // المستخدم العادي لا يرى الحارس — يرى أن تعديله في المراجعة وحسب، وتفصيل
  // الشبه في طابور الأدمن (possible_duplicates على الصفّ المعلّق).
  let message = result.amendment === 'critical'
    ? 'تم حفظ التعديل، ولأنه يمسّ تاريخ أو مكان المناسبة أُعيدت إلى قائمة المراجعة حتى تُعتمد مجدداً'
    : reviewForDuplicate
      ? 'تم حفظ التعديل، وسيُعاد إلى قائمة المراجعة قبل نشره لأنه قد يكون تكراراً لمناسبة قائمة'
      : 'تم حفظ التعديل، والمناسبة تبقى منشورة كما هي';

  if (result.collision?.hasCollision) {
    message += ` — تنبيه: ${buildCollisionMessage(result.collision.conflicts[0])}`;
  }

  res.json({
    success: true,
    message,
    amendment: result.amendment,
    status: result.status,
    collision: result.collision,
    location_warning: locationWarning
  });
}));

// --- "My events" (owner only) ---------------------------------------

router.get('/my-events', authenticate, asyncHandler(async (req, res) => {
  res.json({ success: true, events: await events.listMyEvents(req.user.id) });
}));

// --- "ذكّرني" (follow, not RSVP — no attendance, no "لن أحضر") -----

router.post('/events/:id/remind', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  await events.setReminder(eventId, req.user.id);
  res.json({ success: true, message: 'تم تفعيل التذكير' });
}));

/**
 * Mutes/un-mutes the reminder bell of an event already in «قائمتي», without
 * removing it: `notify` must be a real boolean — a string like "no" is a
 * client bug, not a mute. 404 when the event is not in this user's list, so
 * the endpoint never confirms what a user does not follow.
 */
router.patch('/events/:id/remind', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const notify = req.body.notify;
  if (typeof notify !== 'boolean') throw ApiError.badRequest('قيمة التنبيه غير صالحة');

  await events.setReminderNotify(eventId, req.user.id, notify);
  res.json({ success: true, notify, message: notify ? 'تم تفعيل التنبيه' : 'تم كتم التنبيه' });
}));

router.delete('/events/:id/remind', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  await events.removeReminder(eventId, req.user.id);
  res.json({ success: true, message: 'تم إلغاء التذكير' });
}));

// «قائمتي» — the follow list itself: every approved event this user follows,
// with its span, bucket, mute flag and any date change announced since they
// saved it. `legacyOnly` keeps a pre-#20 client from seeing a type it cannot
// render, the same door the feed and map apply.
router.get('/my-reminders', authenticate, asyncHandler(async (req, res) => {
  const result = await events.listMyReminders(req.user.id, { legacyOnly: isLegacyClient(req) });
  res.json({ success: true, ...result });
}));

// --- تأكيد الحضور بحساب: «جاي / مش جاي» (تذكرة #168، ADR-0015) -----
//
// الفعل هنا **بحساب** فقط: التطبيق وواجهة الويب يملكان جلسة أصلاً، ومن معه
// التطبيق معه حساب. الباب المجهول الوحيد في ADR-0015 هو نموذج HTML في `/e/:id`،
// وهو تذكرة أخرى غير مفتوحة في هذه الشجرة — فلا مسار جديد بلا `authenticate`.

/** الجوابان المقبولان وحدهما — `response` قيمة مغلقة، وأي شيء آخر 400 عربية. */
const RSVP_RESPONSES = ['yes', 'no'];

/**
 * «جاي» أو «مش جاي» — upsert على (event_id, user_id)، فالجواب الثاني يُحدّث ولا
 * يُضيف. `yes` ينشئ «ذكّرني» إن غاب، و`no` لا يمسّه (القاعدة في الخدمة).
 * ونوع `rsvp_enabled = 0`، والمناسبة غير الموجودة أو غير المعتمدة، كلها 404
 * واحدة من الخدمة — فلا يؤكّد المسار وجود ما لا يجيب عنه.
 */
router.put('/events/:id/rsvp', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const response = cleanString(req.body.response, 10);
  if (!RSVP_RESPONSES.includes(response)) {
    throw ApiError.badRequest('الجواب يجب أن يكون «جاي» أو «مش جاي»');
  }
  const partySize = parsePartySize(req.body.party_size);

  const state = await events.setRsvp(eventId, req.user.id, { response, partySize });
  res.json({
    success: true,
    message: response === 'yes' ? 'تم تأكيد حضورك' : 'تم تسجيل أنك لا تستطيع الحضور',
    ...state
  });
}));

/** سحب الجواب — لا يمسّ «ذكّرني»؛ ونوع مطفأ يبقى 404 كالإجابة نفسها. */
router.delete('/events/:id/rsvp', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const state = await events.removeRsvp(eventId, req.user.id);
  res.json({ success: true, message: 'تم سحب جوابك', ...state });
}));

/**
 * «مين جاي» — الأسماء والعدد والجواب والمصدر والمجاميع، لصاحب المناسبة أو
 * أدمن في نطاقه وحدهما (404 لغيرهما). **الحكم في الخدمة** لا هنا: تمرّ
 * `req.user` مع المعرّف، و`listEventRsvps` تبني شرط النطاق في استعلامها.
 * والهاتف لا يدخل الاستعلام أصلاً — لا `guest_phone` ولا `SELECT *`.
 */
router.get('/events/:id/rsvps', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  res.json({ success: true, ...await events.listEventRsvps(eventId, req.user) });
}));

// --- الدعوات الشخصية: «أهلاً فلان» (تذكرة #183) ---------------------
//
// صاحب المناسبة ينشئ لكل ضيف دعوةً برابط `/e/:id/i/<token>`، والضيف يفتحها
// ويجيب بلا حساب. **الحكم في الخدمة** لا هنا: `req.user` يُمرَّر مع المعرّف،
// و`createEventInvites`/`listEventInvites`/`deleteEventInvite` تبني شرط النطاق
// (`adminScope.ownerOrTownScopeClause`) في استعلامها وترمي 404 لغيره — لا 403،
// فلا يُؤكَّد وجود مناسبة لمن لا يملكها. وهذه الطبقة تُتحقّق من الشكل وتَبني
// الروابط وحدها، والهاتف لا يظهر في أي استجابة (لا استعلام هنا ولا هناك).

/**
 * أسماء الدعوات: مصفوفة نصوص غير فارغة، 1..`INVITE_BATCH_MAX`، وكل اسم بعد
 * `cleanString` (‏١٢٠ حرفاً = عرض العمود) غير فارغ. والقصّ وحده لا يكفي: اسم
 * أطول من ١٢٠ يُرفض 400 صريحة بدل أن يُقصّ صامتاً إلى اسم آخر — الاسم هو ما
 * يقوله الضيف لنفسه على صفحة الدعوة.
 */
function parseInviteNames(raw) {
  if (!Array.isArray(raw)) throw ApiError.badRequest('أرسل قائمة أسماء الدعوات');
  if (!raw.length) throw ApiError.badRequest('أضف اسماً واحداً على الأقل');
  if (raw.length > INVITE_BATCH_MAX) {
    throw ApiError.badRequest(`لا يمكن إنشاء أكثر من ${INVITE_BATCH_MAX} دعوة في الطلب الواحد`);
  }

  return raw.map(item => {
    if (typeof item !== 'string') throw ApiError.badRequest('كل دعوة تحتاج اسماً نصّياً');
    const name = cleanString(item, 120);
    if (!name) throw ApiError.badRequest('اسم الدعوة مطلوب — لا تُقبل أسماء فارغة');
    if (item.trim().length > 120) throw ApiError.badRequest('اسم الدعوة يتجاوز 120 حرفاً');
    return name;
  });
}

/** رابط الدعوة المطلق — يُبنى هنا لا في الخدمة: `publicUrl` شأن طبقة النشر. */
function invitePageUrl(eventId, token) {
  return `${config.publicUrl}/e/${eventId}/i/${token}`;
}

/** الصفّ كما يخرج للعميل: صفّ الخدمة + رابطه. الرابط واحد في الإنشاء والقائمة. */
function withInviteUrl(eventId, invite) {
  return { ...invite, url: invitePageUrl(eventId, invite.token) };
}

/** إنشاء دعوة لكل اسم — معاملة واحدة في الخدمة، والردّ 201 برابط كل دعوة. */
router.post('/events/:id/invites', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const names = parseInviteNames(req.body && req.body.names);

  const created = await events.createEventInvites(eventId, names, req.user);
  res.status(201).json({
    success: true,
    message: created.length === 1 ? 'تم إنشاء الدعوة' : `تم إنشاء ${created.length} دعوات`,
    invites: created.map(invite => withInviteUrl(eventId, invite))
  });
}));

/** دعوات المناسبة بترتيب إنشائها، لكل واحدة حالتها (`opened_at`) وجوابها. */
router.get('/events/:id/invites', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');

  const invites = await events.listEventInvites(eventId, req.user);
  res.json({ success: true, invites: invites.map(invite => withInviteUrl(eventId, invite)) });
}));

/**
 * حذف دعوة — والجواب الذي جمعته يبقى: القيد `ON DELETE SET NULL` يفكّ الإشارة
 * وحدها (تذكرة #183). دعوة مناسبة أخرى 404، ولا حذف.
 */
router.delete('/events/:id/invites/:inviteId', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const inviteId = parseId(req.params.inviteId, 'معرّف الدعوة');

  await events.deleteEventInvite(eventId, inviteId, req.user);
  res.json({ success: true, message: 'تم حذف الدعوة' });
}));

/**
 * «نظّف المنتهية» — clears this user's already-ended follows. `scope` must be
 * `ended` today; anything else is a malformed request rather than a silent
 * no-op, so a client cannot one day widen this into "delete everything" by
 * typo. Only the removed count is logged — never who asked.
 */
router.delete('/my-reminders', authenticate, asyncHandler(async (req, res) => {
  const scope = cleanString(req.query.scope, 20);
  if (scope !== 'ended') throw ApiError.badRequest('نطاق الحذف غير صالح');

  const removed = await events.clearEndedReminders(req.user.id);
  logger.info('my-reminders.clear-ended', { removed });
  res.json({ success: true, removed, message: 'تم حذف المناسبات المنتهية من قائمتك' });
}));

// --- Amendment log (owner or admin) ---------------------------------

router.get('/events/:id/amendments', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const existing = await events.getEventForEdit(eventId);
  await assertCanManageEvent(req, existing);

  res.json({ success: true, amendments: await events.listAmendments(eventId) });
}));

// --- Date collision check -----------------------------------------

router.post('/check-collision', asyncHandler(async (req, res) => {
  const date = requireDate(req.body.date, 'التاريخ');
  const town = cleanString(req.body.town, 100);
  const endDate = optionalDate(req.body.event_end_date);
  const occasionTypeId = req.body.occasion_type_id === undefined || req.body.occasion_type_id === null || req.body.occasion_type_id === ''
    ? null
    : parseId(req.body.occasion_type_id, 'نوع المناسبة');

  const conflicts = await events.findCollisions({ date, endDate, town, occasionTypeId });
  res.json({
    success: true,
    hasCollision: conflicts.length > 0,
    count: conflicts.length,
    conflicts,
    message: conflicts.length ? buildCollisionMessage(conflicts[0]) : null
  });
}));

// --- Reactions & congratulations ----------------------------------

router.post('/events/:id/react', asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const reactionType = cleanString(req.body.reaction_type, 30);

  if (!REACTION_TYPES.includes(reactionType)) {
    throw ApiError.badRequest('نوع التفاعل غير صالح');
  }

  await events.addReaction(eventId, reactionType, cleanString(req.body.user_identifier, 100));
  realtime.emit(`event_reaction_${eventId}`, { eventId, reaction_type: reactionType });

  res.json({ success: true });
}));

// Ten congratulations per user per ten minutes — generous for a genuine
// well-wisher, tight enough to blunt a repeat offender who used to just
// resubmit after a delete. Keyed by the authenticated user, not the IP,
// since accountability (not address) is the point of requiring a login here
// (#20 step 5, decision ١).
const congratulateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: req => `congratulate:${req.user.id}`,
  message: { success: false, message: 'عدد التبريكات تجاوز الحد المسموح — يرجى المحاولة لاحقاً' }
});

/**
 * Requires a login (#20 step 5, decision ١): accountability, the ability to
 * block a repeat offender, and a per-person rate limit all need an identity
 * a delete-and-resubmit can't shed. `sender_name` is derived from the account
 * — never the request body — for the same reason; an admin may override it
 * (useful when relaying a message on someone's behalf), everyone else cannot.
 */
router.post('/events/:id/congratulate', authenticate, congratulateLimiter, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const message = cleanString(req.body.message, 2000);
  if (!message) throw ApiError.badRequest('نص التبريكة مطلوب');

  const isAdmin = ADMIN_ROLES.includes(req.user.role);
  const senderNameOverride = isAdmin ? cleanString(req.body.sender_name, 120) : null;

  const comment = await events.addCongratulation(eventId, {
    userId: req.user.id,
    senderName: senderNameOverride || req.user.full_name,
    badgeTitleOverride: cleanString(req.body.badge_title, 80),
    message,
    stickerUrl: cleanString(req.body.sticker_url, 2000)
  });

  // A pending تعزية is the harm itself if it broadcasts — only an approved
  // one reaches every connected client (#20 step 5, decision ٢).
  if (comment.status === 'approved') {
    realtime.emit(`new_congratulation_${eventId}`, comment);
  }

  res.status(201).json({ success: true, comment });
}));

const CONGRATULATION_STATUSES = ['pending', 'approved', 'hidden'];

/** Owner/admin moderation queue for one event's congratulations, optionally filtered by `?status=`. */
router.get('/events/:id/congratulations', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const existing = await events.getEventForEdit(eventId);
  await assertCanManageEvent(req, existing);

  const status = cleanString(req.query.status, 20);
  if (status && !CONGRATULATION_STATUSES.includes(status)) {
    throw ApiError.badRequest('حالة غير صالحة');
  }

  res.json({ success: true, comments: await events.listCongratulationsForModeration(eventId, status) });
}));

/** Owner or admin approves/rejects a pending (or previously hidden) congratulation — same ownership rule as editing the event. */
router.patch('/events/:id/congratulations/:cid', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const congratulationId = parseId(req.params.cid, 'معرّف التبريكة');
  const existing = await events.getEventForEdit(eventId);
  await assertCanManageEvent(req, existing);

  const action = cleanString(req.body.action, 20);
  if (!['approve', 'reject'].includes(action)) {
    throw ApiError.badRequest('إجراء غير صالح — approve أو reject فقط');
  }

  // The owner may not undo a block an admin placed (#38): if this message is
  // currently hidden by someone other than the owner, lifting it back to
  // approved requires being that same admin's scope (or a super_admin) —
  // assertCanManageEvent above already let the owner through on ownership
  // alone, so the extra check happens only here, only for 'approve'. Hiding
  // (action 'reject') is untouched — the owner's own right to hide a message
  // on their page (#37) never needed this gate.
  if (action === 'approve') {
    const congratulation = await events.getCongratulationById(eventId, congratulationId);
    if (!congratulation) throw ApiError.notFound('التعليق غير موجود');

    const blockedByOther = congratulation.status === 'hidden'
      && congratulation.moderated_by !== null
      && congratulation.moderated_by !== existing.created_by;

    if (blockedByOther) {
      const isAdminInScope = ADMIN_ROLES.includes(req.user.role) && await isAdminForTown(req.user, existing.town);
      if (!isAdminInScope) {
        throw ApiError.forbidden('لا يمكنك رفع حجب وضعه أحد المشرفين على هذه الرسالة');
      }
    }
  }

  const comment = await events.moderateCongratulation(eventId, congratulationId, { action, moderatedBy: req.user.id });

  if (action === 'approve') {
    realtime.emit(`new_congratulation_${eventId}`, comment);
  }

  res.json({ success: true, comment });
}));

/** Owner or admin deletes a congratulation on their own event — an ownership right, in every occasion type, not an admin-only power (#20 step 5, decision ٥). */
router.delete('/events/:id/congratulations/:cid', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const congratulationId = parseId(req.params.cid, 'معرّف التبريكة');
  const existing = await events.getEventForEdit(eventId);
  await assertCanManageEvent(req, existing);

  await events.deleteCongratulation(eventId, congratulationId);
  res.json({ success: true, message: 'تم حذف التبريكة بنجاح' });
}));

/** Any logged-in user may report a congratulation once; past the threshold it auto-hides pending human review. */
router.post('/events/:id/congratulations/:cid/report', authenticate, asyncHandler(async (req, res) => {
  const eventId = parseId(req.params.id, 'معرّف المناسبة');
  const congratulationId = parseId(req.params.cid, 'معرّف التبريكة');

  const result = await events.reportCongratulation(eventId, congratulationId, req.user.id);
  res.json({ success: true, ...result });
}));

module.exports = router;

// `assertCanManageEvent` is attached to the exported router rather than moved
// to its own module (تذكرة #180): the card studio's routes
// (`cards.routes.js`) must apply the *same* ownership rule, not a copy of it,
// and both modules already live in the routes layer. A property on the router
// function keeps every existing import of this file (`require('./events.routes')`
// → the router itself) working unchanged.
module.exports.assertCanManageEvent = assertCanManageEvent;
