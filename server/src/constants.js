'use strict';

/**
 * The first region (محافظة) and its towns as they stood when towns moved
 * into the `towns`/`regions` tables. SEED DATA ONLY — dataMigrations.js
 * writes them once into empty tables, and the tables are the runtime source
 * from then on. Never validate against these arrays: that is what
 * `towns.service.js` is for.
 *
 * 'القرى والتجمعات' has no coordinates on purpose: it is a catch-all bucket,
 * not a place, so events filed under it get no pin unless the publisher (or
 * a chosen village) supplies one.
 */
const SEED_REGION = { name: 'النقب', latitude: 31.2858, longitude: 34.8431, map_zoom: 9 };

const SEED_TOWNS = [
  { name: 'رهط', latitude: 31.393364, longitude: 34.754678 },
  { name: 'حورة', latitude: 31.298567, longitude: 34.926782 },
  { name: 'تل السبع', latitude: 31.245649, longitude: 34.857768 },
  { name: 'كسيفة', latitude: 31.245249, longitude: 35.095151 },
  { name: 'شقيب السلام', latitude: 31.194398, longitude: 34.840581 },
  { name: 'اللقية', latitude: 31.324231, longitude: 34.863202 },
  { name: 'عرعرة النقب', latitude: 31.157671, longitude: 35.013021 },
  { name: 'القرى والتجمعات', latitude: null, longitude: null }
];

/**
 * The catch-all bucket — the only town a village may live under
 * (services-directory spec). Identified by this exact name in the server and
 * in every published APK, so its `towns` row must keep this name and stay
 * active.
 */
const VILLAGES_TOWN = 'القرى والتجمعات';

/**
 * نغمة النوع — تحكم العرض لا المنطق: الاحتفالية تحمل صورة وشارة تاريخ فوقها،
 * والوقورة بطاقة هادئة. علَم صريح لأن كل تمييز بين الأنواع يمرّ بعلَم، ولأن
 * استنتاجها من تسمية يكتبها الأدمن يجعل إعادةَ تسميةٍ تقلبُ بطاقة نعي إلى
 * بطاقة فرح بصمت.
 */
const OCCASION_TONES = ['festive', 'solemn'];

/**
 * The `og:image` used by the shareable event page (`GET /e/:id`,
 * server/src/routes/share.routes.js) when an event has no `poster_url` and
 * its occasion type has no `default_poster_url` either — the last link in
 * that fallback chain, keyed by the type's own `tone` (never by name), so a
 * renamed عزا still gets the no-person, muted panel. Paths are relative to
 * the share router's own mount (`/e`); the route makes them absolute with
 * `config.publicUrl`, same as every other media URL (ADR-0002). A tone with
 * no entry here (there is none today — every `OCCASION_TONES` value is
 * covered) would need one added before it could be used as a fallback.
 */
const SHARE_FALLBACK_POSTERS = {
  festive: '/e/assets/festive.png',
  solemn: '/e/assets/solemn.png'
};

const REACTION_TYPES = ['coffee', 'horse', 'fireworks', 'rose', 'hand'];

const EVENT_STATUSES = ['pending', 'approved', 'rejected'];

/**
 * ظهور المناسبة (تذكرة #166، والقرار في #141): عامّة تظهر في كل قائمة، أو
 * «بالرابط فقط» تُفتح برابطها (`/e/:id`) وبمعرّفها في الـAPI ولا تدخل قائمة
 * عامة ولا إشعار «مناسبة جديدة». القيمة المغلقة الوحيدة التي يقبلها
 * `events.visibility`.
 */
const EVENT_VISIBILITIES = ['public', 'link_only'];

const DEFAULT_POSTER =
  'https://images.unsplash.com/photo-1519741497674-611481863552?w=800&auto=format&fit=crop&q=80';

/**
 * Hard ceiling on what an occasion type may show, hide or relabel. A type's
 * field configuration may only pick keys from this list — never invent one —
 * so the UI/search/migrations never have to deal with an unknown field.
 * `core: true` marks the three fields no occasion type may hide: honorees,
 * town, event_date. Keys match existing/new `events` columns.
 */
const OCCASION_FIELDS = [
  { key: 'honorees', label: 'أصحاب المناسبة', core: true },
  { key: 'title', label: 'العنوان', core: false },
  { key: 'family_clan', label: 'العائلة/العشيرة', core: false },
  { key: 'town', label: 'البلدة', core: true },
  { key: 'location_name', label: 'المكان', core: false },
  { key: 'secondary_location_name', label: 'مكان إضافي', core: false },
  { key: 'event_date', label: 'تاريخ المناسبة', core: true },
  { key: 'event_end_date', label: 'تاريخ الانتهاء', core: false },
  { key: 'youth_party_date', label: 'سهرة الشباب', core: false },
  { key: 'extra_days', label: 'أيام إضافية', core: false },
  { key: 'dinner_time', label: 'وقت العشاء', core: false },
  { key: 'poster_url', label: 'صورة الملصق', core: false },
  { key: 'audio_url', label: 'الملف الصوتي', core: false },
  { key: 'audio_title', label: 'عنوان المقطع الصوتي', core: false },
  { key: 'host_phone', label: 'رقم التواصل', core: false },
  { key: 'artist_name', label: 'الفنان', core: false },
  { key: 'artist_image_url', label: 'صورة الفنان', core: false }
];

const OCCASION_FIELD_KEYS = OCCASION_FIELDS.map(field => field.key);
const CORE_OCCASION_FIELDS = OCCASION_FIELDS.filter(field => field.core).map(field => field.key);

/**
 * Ceiling on how many extra days one event may carry. The three-day wedding is
 * the shape this exists for; ten still leaves room for a long عزا or a
 * week-long celebration without accepting an unbounded list in a single
 * INSERT loop — the same reasoning as MAX_HONOREES in middleware/validate.js.
 */
const MAX_EVENT_DAYS = 10;

/**
 * Reports a single congratulation/تعزية needs before it auto-hides itself
 * pending human review (#20 step 5). No keyword filter exists in this domain
 * — reports plus a human are the only signal — so this threshold has to
 * stand on its own: low enough that a small town's real reaction to a
 * genuine insult clears it fast, high enough that one annoyed person alone
 * can't silence someone else's message.
 */
const CONGRATULATION_REPORT_THRESHOLD = 3;

/**
 * How many days apart two events may sit and still be checked as a possible
 * duplicate of each other — one, so a publisher who typed the wrong day is
 * still caught, without every same-name wedding of the season showing up.
 */
const DUPLICATE_DATE_WINDOW_DAYS = 1;

/**
 * نافذة «الأكثر تفاعلاً هذا الأسبوع» (تذكرة #177، وجدول ثوابت المواصفة #156):
 * سبعة أيام تُقاس بها إشارات المناسبة الأربع — تفاعل، تبريكة معتمدة، تذكير،
 * وجواب حضور «جاي» — كلٌّ بتوقيته لا بتاريخ المناسبة، ولا يظهر صفّ بلا إشارة
 * واحدة داخلها. والرقم هنا وحده: `events.service.listTrendingEvents` تمرّره
 * معاملاً مربوطاً (`DATE_SUB(NOW(), INTERVAL ? DAY)`) ولا تكتب سبعة بيدها.
 */
const TRENDING_WINDOW_DAYS = 7;

/**
 * سقف تقني لعدد صفوف قائمة «الأعراس المميزة» (`GET /api/events/featured`) —
 * حماية لحجم الردّ لا سقف إبراز: للأدمن أن يبرز ما يشاء بلا حدّ، والقائمة
 * تُرجع أقصاها هذا العدد مرتّباً بالتاريخ.
 */
const FEATURED_EVENTS_LIST_LIMIT = 30;

/**
 * سقف عدد الحاضرين في جواب حضور واحد («جاي» بعدد) — تذكرة #168 والمواصفة
 * #156. الرقم نفسه في المسار (`PUT /api/events/:id/rsvp`) وفي الترحيل (عمود
 * `party_size`، و`TINYINT UNSIGNED` يتّسع له بلا تعديل). والرقم **إجمالي
 * الحاضرين بمن فيهم صاحب الجواب**، لا المرافقون وحدهم. وعشرون لأن رقمًا مثل
 * ٥٠٠ على عرسٍ واحد يُفسد العدّاد العلني على الجميع — وهو السبب نفسه الذي لأجله
 * وُجد السقف في ADR-0015 للضيف.
 */
const RSVP_PARTY_SIZE_MAX = 20;

/**
 * أقصى طول لنصّ الرسالة الجاهزة الواحدة (تذكرة #170، والمواصفة #156 —
 * «`body VARCHAR(300)`»). العمود في `schema.sql` وفي خطوة الترحيل بهذا العرض
 * نفسه، والمسار يقصّ عليه بـ`cleanString` قبل الكتابة، فلا تصل رسالة أطول إلى
 * MySQL فتفشل بـ«البيانات أطول من العمود» بدل رسالة عربية مفهومة.
 */
const OCCASION_MESSAGE_BODY_MAX = 300;

/**
 * حدّ الطلبات الخاص ببوابة جواب الضيف على صفحة المشاركة (`POST /e/:id/rsvp`،
 * تذكرة #169، ADR-0015 §2): **عشرة في الساعة لكل IP**. وهو فوق الدلو المجهول
 * العام المشترك لا بدلاً منه — العام على `/api` وعلى `POST /e/:id/rsvp` عمداً
 * ليطابق ADR-0015:43؛ فتستهلك البوابة الدلوين معاً، والخاص عليها وحدها.
 * ورقمٌ كهذا، لا متغيّر بيئة: كل مناسبة تُنشَر في
 * واتساب إلى عشرات الضيوف، وعشرة أجوبة من بيت واحد في ساعة تغطّي كل استعمال
 * حقيقي، ويقف عند حدٍّ يمنع نصّاً آلياً من ملء العدّاد العلني.
 */
const RSVP_GUEST_RATE_LIMIT = { windowMs: 60 * 60 * 1000, max: 10 };

/**
 * سقف أسماء الدعوات الشخصية في الطلب الواحد (تذكرة #183):
 * `POST /api/events/:id/invites` يقبل 1..هذا الرقم اسماً، وما خارجه 400 عربية.
 * **ليس سقفاً على عدد دعوات المناسبة** — صاحب المناسبة ينشئ ما يشاء على دفعات،
 * كما في صور الألبوم (`ALBUM_UPLOAD_BATCH_MAX`): الرقم يحمي الطلب الواحد من
 * مصفوفة آلاف الأسماء، لا الميزة. وخمسون تغطّي عائلة كبيرة في دفعة واحدة.
 */
const INVITE_BATCH_MAX = 50;

/**
 * Closed list of analytics event names (issue #44). The governing rule is:
 * we record what a person DID in the app, never what they READ in it — a row
 * saying "this named person opened this particular عزاء" reads as
 * family-life information under Israeli Privacy Protection Law Amendment 13,
 * which raises the required security tier and doubles the notice obligation.
 * A name outside this list is rejected by analytics.service.js — that is
 * what stops a client writing whatever it likes into analytics_events, and
 * it is also what makes a privacy notice about this table writable at all
 * (you can only describe a closed, known set of things to a regulator).
 *
 * `countOnly: true` is written with user_id and device_id forced to NULL
 * regardless of what the caller sent — analytics.service.js enforces this in
 * the layer closest to the write, not just here. Two kinds of event carry it.
 * The first is the kind that describes someone OPENING a specific piece of
 * content (share_page_viewed), where an identified row would be a record of
 * what a named person read. The second is a click on a marketing surface we
 * ourselves published (tiktok_page_viewed, tiktok_click_through): knowing
 * WHICH person tapped a "follow us" link answers no question anyone here is
 * asking, and identity you never collect is identity you can never leak — so
 * the count is taken and the person is not. An event stays identity-bearing
 * only where the identity is actually used for something (a login, a publish
 * attempt, a reminder the user set).
 *
 * Adding an event name is a product decision, same as OCCASION_FIELDS above
 * — never invent one inline in a route or service.
 */
// Each carries an Arabic label because this list is what the privacy notice
// is generated from, and a notice that lists 'share_page_viewed' at a reader
// in Rahat has not informed anyone — which is the entire point of the notice.
// Same shape as OCCASION_FIELDS: key, human label, one flag.
const ANALYTICS_EVENTS = [
  { key: 'share_clicked', label: 'الضغط على زرّ المشاركة', countOnly: false },
  { key: 'app_download_clicked', label: 'الضغط على «حمّل التطبيق»', countOnly: false },
  { key: 'publish_started', label: 'بدء نشر مناسبة', countOnly: false },
  { key: 'publish_failed', label: 'فشل نشر مناسبة', countOnly: false },
  { key: 'image_upload_failed', label: 'فشل رفع صورة', countOnly: false },
  { key: 'login', label: 'تسجيل الدخول', countOnly: false },
  { key: 'register', label: 'إنشاء حساب جديد', countOnly: false },
  { key: 'share_page_viewed', label: 'فتح صفحة رابط مناسبة مشارَكة', countOnly: true },
  { key: 'app_opened', label: 'فتح التطبيق أو زيارة الموقع', countOnly: false },
  { key: 'event_viewed', label: 'مشاهدة تفاصيل مناسبة', countOnly: false },
  { key: 'location_clicked', label: 'الضغط على الاتجاهات أو الخريطة', countOnly: false },
  { key: 'contact_clicked', label: 'الضغط على الاتصال بأصحاب المناسبة', countOnly: false },
  { key: 'reminder_clicked', label: 'الضغط على زرّ ذكّرني بالمناسبة', countOnly: false },
  { key: 'tiktok_page_viewed', label: 'فتح صفحة البث المباشر', countOnly: true },
  { key: 'tiktok_click_through', label: 'الانتقال إلى البث', countOnly: true }
];

const ANALYTICS_EVENT_KEYS = ANALYTICS_EVENTS.map(event => event.key);
const COUNT_ONLY_ANALYTICS_EVENTS = ANALYTICS_EVENTS.filter(event => event.countOnly).map(event => event.key);

/**
 * The two request kinds the privacy request queue (issue #44, part 3)
 * accepts. "access" has no self-service fulfilment in this version — a
 * super_admin fulfils it by hand — while "erasure" also has an immediate
 * self-service endpoint (POST /api/privacy/analytics-erasure). A user may
 * still file a formal erasure request instead of/in addition to that button.
 * A formal erasure filed from an authenticated session is the only kind the
 * scheduled job executes after this deadline; the public phone-only form
 * queues a request for human review (see privacy.service.js).
 */
const PRIVACY_REQUEST_TYPES = ['access', 'erasure'];

/**
 * The deadline stated back to a user who files a formal privacy request.
 * This is this project's own declared SLA, not a figure copied from the
 * statute (the brief only requires that some deadline be stated) — 30 days
 * matches the general timeframe used across Israeli data-subject-request
 * practice, and is deliberately short enough to be a real commitment, not a
 * shrug.
 */
const PRIVACY_REQUEST_DEADLINE_DAYS = 30;

/**
 * Photos only — deliberately NOT an album cap. The owner's decision (2026-10)
 * is that an album may hold as many photos as the family uploads; the only
 * ceiling is Cloudinary's storage plan. These two numbers protect a single
 * request, not the album: one signatures call signs at most this many
 * uploads, and one imported remote image may not exceed this size.
 */
const ALBUM_UPLOAD_BATCH_MAX = 20;
const PHOTO_IMPORT_MAX_BYTES = 15 * 1024 * 1024;

/**
 * Hosts a Facebook image URL may come from. A Facebook POST link cannot be
 * turned into its photos by any API (oEmbed returns embed HTML only, and its
 * thumbnail fields were removed in 2025-11); the admin copies the image's own
 * address from the browser, and those addresses live on Facebook's CDN. The
 * allowlist is what keeps a pasted URL from making the server fetch an
 * internal address (SSRF).
 */
const PHOTO_IMPORT_HOSTS = ['fbcdn.net', 'fbsbx.com'];

/** The report reasons the UI offers; the SQL ENUM repeats them by hand, so keep both in sync. */
const PHOTO_REPORT_REASONS = ['privacy', 'inappropriate', 'wrong_event', 'other'];

/**
 * Distinct reporters a photo needs before it hides itself pending human
 * review — same shape and same reasoning as CONGRATULATION_REPORT_THRESHOLD:
 * low enough for a small town's genuine reaction to a private photo, high
 * enough that one annoyed person cannot silence a wedding album alone.
 */
const PHOTO_REPORT_HIDE_THRESHOLD = 3;

/**
 * Distinct reporters a provider review needs before it hides itself — same
 * shape and same reasoning as CONGRATULATION_REPORT_THRESHOLD and
 * PHOTO_REPORT_HIDE_THRESHOLD: low enough that a small town's genuine reaction
 * to a real abuse clears it fast, high enough that one annoyed person cannot
 * silence someone else's review alone. A hidden review leaves the average and
 * the count as well as the list.
 */
const PROVIDER_REVIEW_REPORT_THRESHOLD = 3;

/** تصنيفات منشورات مجلس الديوان وتفاعلاتها وحدّ الإبلاغ التلقائي. */
const DIWAN_POST_CATEGORIES = ['congrats', 'gathering', 'memory', 'dua', 'general'];
const DIWAN_POST_REACTION_TYPES = ['heart', 'dua', 'clap', 'coffee'];
const DIWAN_POST_REPORT_THRESHOLD = 3;

/**
 * The link platforms the story studio recognises. `website` is the fallback
 * for any other valid http(s) link; a value outside this list is rejected by
 * stories.routes.js, never stored.
 */
const STORY_LINK_PLATFORMS = ['youtube', 'tiktok', 'facebook', 'instagram', 'website'];

/**
 * مواضع ظهور الستوري (تذكرة #173): شريط الستوريات، كاروسيل البانرات أعلى
 * التغذية، أو إعلان بين الكروت كل `FEED_AD_INTERVAL` كرتاً. قائمة مغلقة —
 * القيمة الخامسة لا تدخل `stories.placement`، وخدمة الستوريات ترفضها برسالة
 * عربية قبل أن تصل قاعدة البيانات.
 */
const STORY_PLACEMENTS = ['bar', 'carousel', 'feed'];

/**
 * الموضع الوحيد الذي يتلقّاه عميل لا يرسل `X-App-Version` — عميل سبق ترويسة
 * الإصدار (#20)، لا كل APK منشور: التطبيق يرسلها فتُقرأ وجوداً لا قيمة.
 * الستوري في الشريط كما كان، ويُرشَّح في الاستعلام نفسه لا في العميل — نفس
 * قاعدة `legacyOnly` في `occasionTypes`/`events.service.js`.
 */
const STORY_LEGACY_PLACEMENTS = ['bar'];

/**
 * كل كم كرت مناسبة يتكرّر إعلان الموضع `feed` في التغذية — يُعاد في ردّ
 * `GET /api/stories` مع المواضع، ومصدره هذا الثابت وحده لا نسخة في الخادم.
 */
const FEED_AD_INTERVAL = 8;

/**
 * Where a video's own thumbnail may be fetched from when the studio draws a
 * story card. These are the CDNs YouTube/TikTok/Meta actually return from
 * oEmbed; an allowlist is what keeps a hostile oEmbed response from making
 * the server fetch an internal address.
 */
const STORY_THUMB_HOSTS = [
  'ytimg.com',
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'ibytedtos.com',
  'fbcdn.net',
  'fbsbx.com'
];

/**
 * وجه «آخر خبر» في «خدماتنا» — مفتاح منطقة منصة كترا الإخبارية مقابل **اسم
 * المحافظة** القادم من `towns.service` (الاسم هو المفتاح المخزَّن، ADR-0007).
 * اسم لا مفتاح له هنا يسقط إلى الوجه العام، لا إلى خطأ: محافظة تُضاف غداً من
 * اللوحة يجب أن تفتح الشاشة على أخبار عامة، لا أن تكسرها.
 */
const NEWS_AREA_BY_REGION_NAME = {
  // **مفاتيح المصدر عربية، لا لاتينية:** `GET {KATRA_NEWS_BASE_URL}/api/news.php?zones=1`
  // يعيد `slug` بالعربية (`النقب`، `طولكرم`، `اللد-والرملة-ويافا`)، وأي مفتاح
  // آخر يردّ بـ`{"ok":false,"error":"zone_not_found"}` — وهو ما كان يجعل كل طلب
  // أخبار 502 في الإنتاج (تحقّق حيّ 2026-11-02). الاسم الأيسر اسم محافظتنا كما
  // في جدول `regions` (ADR-0007)، واليمين ما ينشره المصدر.
  'النقب': 'النقب',
  'محافظة طولكرم': 'طولكرم',
  'اللد والرملة ويافا': 'اللد-والرملة-ويافا'
};

/** الوجه العام حين لا منطقة للمحافظة — أو حين يطلبه العميل صراحةً (`general=1`). */
const NEWS_AREA_GENERAL = 'general';

/** صفحة الأخبار الواحدة: الافتراضي والسقف الصلب نفسهما — خمسون خبراً في الطلب. */
const NEWS_PAGE_DEFAULT = 50;
const NEWS_PAGE_MAX = 50;

/**
 * طريقة حساب مواقيت الصلاة (M3) — **المفتاح وحده** هنا، و`prayerTimes.service.js`
 * هو القارئ الوحيد له: يختار به `CalculationMethod` من adhan واسمَها العربي في
 * الاستجابة معاً، فلا تبقى الطريقة في مكان والاسم في آخر. تبديل الطريقة قرارٌ
 * في هذا السطر وحده.
 *
 * 'egyptian' = `CalculationMethod.Egyptian()` — **اختيارُ طريقة حسابٍ لهذه
 * المنصّة** (اسمها في adhan «الهيئة المصرية العامة للمساحة»)، لا مرجعية محلية
 * ولا إقرار ديني. مفتاح لا يعرفه التطبيق ← خطأ عند الإقلاع (لا 500 في أوّل
 * طلب): القيمة ثابتة في الكود لا إعداد وقت تشغيل.
 */
const PRAYER_CALC_METHOD = 'egyptian';

/**
 * مدة كاش شريط الإحصائيات بالثواني (#172). الرقم طلبٌ صريح في التذكرة: خمس
 * دقائق تكفي كي لا يضرب كل زائر الرئيسية استعلام عدّ المحافظات على قاعدة
 * البيانات، وقصيرةٌ كفايةً كي لا يقف الشريط ساعةً على رقم بتوقيت قديم. وهو
 * **حدّ صلاحية كاش الذاكرة في العملية** لا فترة تحديث دورية: لا مؤقّت يقرأ
 * القاعدة في الخلفية، والطلب التالي بعد انتهائه هو ما يعيد التعبئة.
 */
const STATS_TICKER_CACHE_SECONDS = 300;

/**
 * تاريخ آخر تعديل جوهري على الصفحة الرئيسية (web/index.html) وعلى web/about.html.
 * يُستخدم `lastmod` لهذين المدخلين في خريطة الموقع وحدها. **حدّثه عند تغيير المحتوى** —
 * لا يُشتقّ من تاريخ اليوم: lastmod يتغيّر كل يوم معناه أنه لا يعني شيئاً لمحرك البحث.
 */
const ABOUT_LASTMOD = '2026-10-24';

module.exports = {
  SEED_REGION,
  SEED_TOWNS,
  VILLAGES_TOWN,
  REACTION_TYPES,
  EVENT_STATUSES,
  EVENT_VISIBILITIES,
  DEFAULT_POSTER,
  OCCASION_FIELDS,
  OCCASION_FIELD_KEYS,
  CORE_OCCASION_FIELDS,
  MAX_EVENT_DAYS,
  CONGRATULATION_REPORT_THRESHOLD,
  DUPLICATE_DATE_WINDOW_DAYS,
  TRENDING_WINDOW_DAYS,
  FEATURED_EVENTS_LIST_LIMIT,
  RSVP_PARTY_SIZE_MAX,
  OCCASION_MESSAGE_BODY_MAX,
  RSVP_GUEST_RATE_LIMIT,
  INVITE_BATCH_MAX,
  OCCASION_TONES,
  SHARE_FALLBACK_POSTERS,
  ANALYTICS_EVENTS,
  ANALYTICS_EVENT_KEYS,
  COUNT_ONLY_ANALYTICS_EVENTS,
  PRIVACY_REQUEST_TYPES,
  PRIVACY_REQUEST_DEADLINE_DAYS,
  ALBUM_UPLOAD_BATCH_MAX,
  PHOTO_IMPORT_MAX_BYTES,
  PHOTO_IMPORT_HOSTS,
  PHOTO_REPORT_REASONS,
  PHOTO_REPORT_HIDE_THRESHOLD,
  PROVIDER_REVIEW_REPORT_THRESHOLD,
  DIWAN_POST_CATEGORIES,
  DIWAN_POST_REACTION_TYPES,
  DIWAN_POST_REPORT_THRESHOLD,
  STORY_LINK_PLATFORMS,
  STORY_THUMB_HOSTS,
  STORY_PLACEMENTS,
  STORY_LEGACY_PLACEMENTS,
  FEED_AD_INTERVAL,
  NEWS_AREA_BY_REGION_NAME,
  NEWS_AREA_GENERAL,
  NEWS_PAGE_DEFAULT,
  NEWS_PAGE_MAX,
  PRAYER_CALC_METHOD,
  STATS_TICKER_CACHE_SECONDS,
  ABOUT_LASTMOD
};
