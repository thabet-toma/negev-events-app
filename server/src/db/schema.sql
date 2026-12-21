-- ==========================================================
-- Negev Events Platform — MySQL 8 schema
-- Charset: utf8mb4 (full Arabic + emoji support)
-- ==========================================================

-- الشخص كائنٌ هويّته الاسم (ADR-0011، تذكرة #105). `name_key` فريد: اسمان
-- يتطابقان بعد توحيد الإملاء شخصٌ واحد. تُغذّيه ثلاث خزائن — الحسابات، الوسوم،
-- أصحاب المناسبات — ولا يكتبه أي مسار بنفسه: الكل يمرّ بـpeople.resolveByName.
-- ويُعرَّف **قبل** الجداول الثلاثة التي تشير إليه، كي تُبنى مفاتيحها الأجنبية.
CREATE TABLE IF NOT EXISTS people (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name       VARCHAR(150) NOT NULL,
  name_key   VARCHAR(150) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_people_name_key (name_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Regions (محافظات) sit above towns so the platform can grow past the Negev
-- one region at a time. The centre/zoom open a map picker on a region-level
-- place, and is never written onto an event as a pin (a pin in the middle
-- of a region sends a guest nowhere useful).
--
-- تُعرَّف **قبل** كل جدول يشير إليها (users, villages, towns, events) كي
-- تُبنى مفاتيحها الأجنبية، فلا تنقل هذا التعريف إلى أسفل الملف.
CREATE TABLE IF NOT EXISTS regions (
  id         INT UNSIGNED     NOT NULL AUTO_INCREMENT,
  name       VARCHAR(100)     NOT NULL,
  latitude   DECIMAL(10,7)    NOT NULL,
  longitude  DECIMAL(10,7)    NOT NULL,
  map_zoom   TINYINT UNSIGNED NOT NULL DEFAULT 9,
  position   INT              NOT NULL DEFAULT 0,
  is_active  TINYINT(1)       NOT NULL DEFAULT 1,
  created_at TIMESTAMP        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_regions_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  phone_number      VARCHAR(20)  NOT NULL,
  full_name         VARCHAR(120) NOT NULL,
  pin_code          VARCHAR(255) NOT NULL,
  clan_town         VARCHAR(100) DEFAULT NULL,
  role              ENUM('user','admin','super_admin') NOT NULL DEFAULT 'user',
  -- Refusing behavioural analytics (issue #44, privacy layer). A switch, never
  -- a condition of use: nothing in the app is gated on this flag, and it is
  -- read at the write in analytics.service.js — an opted-out signed-in user's
  -- identified events are never inserted at all, not written anonymised.
  analytics_opt_out TINYINT(1)   NOT NULL DEFAULT 0,
  -- «مناسبة جديدة» للجميع قابلة للإطفاء من صاحب الحساب وحده؛ التذكيرات وما
  -- يخصّ مناسباته هو تبقى تصله دائماً (notifications.service.js).
  notify_new_events TINYINT(1)   NOT NULL DEFAULT 1,
  -- الشخص الذي هو هذا الحساب (ADR-0011). NULLable عن قصد: الحساب سجلّ هوية،
  -- والشخص صفٌّ يُنشأ عند التسجيل عبر people.resolveByName، لا هنا.
  person_id         INT UNSIGNED DEFAULT NULL,
  -- محافظة الحساب (تذكرة #120). NULL تعني «لم يختر محافظة بعد» — ولا تُستنتج
  -- من clan_town أبداً: تلك بلدة يكتبها صاحب الحساب عن نفسه، وهذه اختيار صريح.
  -- ON DELETE SET NULL كي لا يمنع حذف محافظةٌ حذفَ حساب، ولا يمحو الحسابَ معها.
  region_id         INT UNSIGNED DEFAULT NULL,
  -- صورة الملف الشخصي: رابط Cloudinary مطلق، أو `/uploads/…` حين Cloudinary متوقّف.
  -- ووسم المستخدم نفسه في صورة ألبوم يتطلّب وجودها (photo_tags من الحساب).
  avatar_url        VARCHAR(500) DEFAULT NULL,
  created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_phone (phone_number),
  KEY idx_users_role (role),
  KEY idx_users_person (person_id),
  KEY idx_users_region (region_id),
  CONSTRAINT fk_users_person FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE SET NULL,
  CONSTRAINT fk_users_region FOREIGN KEY (region_id) REFERENCES regions(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- سجلّ تدقيق دمج شخصين (تذكرة #107). `from_id`/`into_id` أعداد صحيحة بلا مفتاح
-- أجنبي إلى `people` عمداً: `from` يُحذف بالدمج و`into` قد يُحذف بدمجٍ لاحق،
-- فالمفتاح إمّا يمنع الدمج أو يمحو الأثر. والاسمان لقطة وقت الدمج، والفاعل قد
-- يُحذف فيبقى الصفّ بـ`actor_id = NULL`.
CREATE TABLE IF NOT EXISTS people_merges (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_id   INT UNSIGNED DEFAULT NULL,
  from_id    INT UNSIGNED NOT NULL,
  from_name  VARCHAR(150) NOT NULL,
  into_id    INT UNSIGNED NOT NULL,
  into_name  VARCHAR(150) NOT NULL,
  moved      VARCHAR(120) DEFAULT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_people_merges_created (created_at),
  CONSTRAINT fk_people_merges_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Local admin scope. Deliberately separate from users.clan_town: that column
-- is a self-reported profile fact, so making it a permission would turn
-- editing one's own profile into a privilege escalation (services-directory
-- spec, decision #22).
CREATE TABLE IF NOT EXISTS admin_towns (
  id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  town    VARCHAR(100) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_admin_towns (user_id, town),
  CONSTRAINT fk_admin_towns_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Occasion types are runtime data, not an ENUM: a super_admin adds one from
-- the admin panel with no deploy and no migration. occasion_type_fields and
-- occasion_type_reactions cap what an admin controls per type — the field_key
-- values are only ever drawn from OCCASION_FIELDS in src/constants.js.
CREATE TABLE IF NOT EXISTS occasion_types (
  id                          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name                        VARCHAR(60)  NOT NULL,
  icon                        VARCHAR(60)  NOT NULL,
  color                       VARCHAR(20)  NOT NULL,
  position                    INT          NOT NULL DEFAULT 0,
  is_active                   TINYINT(1)   NOT NULL DEFAULT 1,
  creates_collision           TINYINT(1)   NOT NULL DEFAULT 0,
  warns_others                TINYINT(1)   NOT NULL DEFAULT 0,
  premoderate_messages        TINYINT(1)   NOT NULL DEFAULT 0,
  show_congratulations_count  TINYINT(1)   NOT NULL DEFAULT 1,
  show_followers_count        TINYINT(1)   NOT NULL DEFAULT 1,
  show_views_count            TINYINT(1)   NOT NULL DEFAULT 1,
  congratulations_label       VARCHAR(40)  NOT NULL DEFAULT 'تبريكات',
  default_badge_title         VARCHAR(80)  DEFAULT NULL,
  default_poster_url          TEXT         DEFAULT NULL,
  legacy_client_supported     TINYINT(1)   NOT NULL DEFAULT 0,
  tone                        VARCHAR(20)  NOT NULL DEFAULT 'festive',
  -- Whether this type's events ever produce the scheduler's `event_soon`
  -- countdown notifications (issue #85). Defaults to 1 here, but for a type
  -- whose tone is 'solemn' this is DERIVED from the tone, not independently
  -- settable: dataMigrations.js's add-reach-and-usability-schema-2026-09 step
  -- unconditionally re-asserts notify_countdown = 0 for every solemn type on
  -- EVERY migrate run (not a one-time backfill) — "باقي ٣ أيام" reads as an
  -- insult on a funeral. An admin toggle for this column on a solemn type
  -- would be silently reverted on the next deploy; to get a countdown,
  -- change the type's tone instead.
  notify_countdown            TINYINT(1)   NOT NULL DEFAULT 1,
  -- Whether an ended event of this type gets a photo gallery in «أرشيف
  -- الأعراس» (ADR-0008). NULL means "not decided yet": the
  -- add-episode-media-and-archive-photos-2026-09 step turns every NULL into
  -- 1 for the wedding type and 0 for the rest, and every write after that
  -- (createType, the admin toggle) stores 0 or 1 — so a super_admin's choice
  -- is never overridden by a later deploy. A funeral's photos are not
  -- something the platform should invite.
  archive_gallery             TINYINT(1)   DEFAULT NULL,
  -- «جاي / مش جاي» بالحساب (تذكرة #168، ADR-0015). Defaults to 0 here so a type
  -- created before the admin opts in carries no attendance buttons. The
  -- add-rsvp-2026-11 step turns it on for عرس and خطوبة BY NAME exactly ONCE in
  -- a database's life (the marker it leaves in app_settings is what tells the
  -- next run the fill already happened), so a later deploy never overwrites a
  -- super_admin's own choice for a type.
  rsvp_enabled                TINYINT(1)   NOT NULL DEFAULT 0,
  -- Whether an event of this type shows its public «كم جاي» counter. Defaults to
  -- 1 here, but for a type whose tone is 'solemn' this is DERIVED from the tone
  -- and re-asserted on EVERY migrate run by add-rsvp-2026-11 — the exact
  -- pattern, and the exact reasoning, the notify_countdown comment above
  -- records: an attendance counter has no meaning on a funeral.
  show_rsvp_count             TINYINT(1)   NOT NULL DEFAULT 1,
  -- نافذة بقاء المناسبة في التغذية (تذكرة #167): بعد انتهاء أيامها تبقى ظاهرةً
  -- في «القادم» هذا العدد من الأيام، وكرتها تحمل «انتهت»؛ صفر = تختفي في اليوم
  -- التالي لانتهائها. **التغذية وحدها** (`EVENT_FEED_WINDOW_SQL_EVENTS` في
  -- events.service.js) — الخريطة والتقويم والتذكيرات على `span_end >= CURDATE()`
  -- كما هي.
  feed_linger_days            INT          NOT NULL DEFAULT 0,
  created_at                  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_occasion_types_name (name),
  KEY idx_occasion_types_position (position)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS occasion_type_fields (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  occasion_type_id  INT UNSIGNED NOT NULL,
  field_key         VARCHAR(60)  NOT NULL,
  label             VARCHAR(80)  NOT NULL,
  is_visible        TINYINT(1)   NOT NULL DEFAULT 1,
  is_required       TINYINT(1)   NOT NULL DEFAULT 0,
  position           INT         NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_occasion_type_fields (occasion_type_id, field_key),
  CONSTRAINT fk_occasion_type_fields_type FOREIGN KEY (occasion_type_id) REFERENCES occasion_types(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS occasion_type_reactions (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  occasion_type_id  INT UNSIGNED NOT NULL,
  reaction_type     ENUM('coffee','horse','fireworks','rose','hand') NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_occasion_type_reactions (occasion_type_id, reaction_type),
  CONSTRAINT fk_occasion_type_reactions_type FOREIGN KEY (occasion_type_id) REFERENCES occasion_types(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- الرسائل الجاهزة لكل نوع مناسبة (تذكرة #170، المواصفة #156 — المرحلة ٢):
-- يقرأها العميل من `messages` في ردّ الأنواع العام ويرسمها ورقة «اختر رسالة»
-- خلف «بارك»/«عزّي»، ويديرها السوبر أدمن من اللوحة. بيانات وقت تشغيل كأخواتها:
-- نصّ عربي يكتبه الأدمن، لا ثابت في الكود ولا نسخة في أي عميل. `is_active`
-- يخفيها بلا حذف، و`position` ترتيبها في الورقة. البذرة الأولى في
-- add-occasion-type-messages-2026-11 في dataMigrations.js.
CREATE TABLE IF NOT EXISTS occasion_type_messages (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  occasion_type_id  INT UNSIGNED NOT NULL,
  body              VARCHAR(300) NOT NULL,
  position          INT          NOT NULL DEFAULT 0,
  is_active         TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  KEY idx_occasion_type_messages_type (occasion_type_id, position),
  CONSTRAINT fk_occasion_type_messages_type FOREIGN KEY (occasion_type_id) REFERENCES occasion_types(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The village is a real place, unlike the catch-all bucket it sits under:
-- coordinates are NOT NULL because a village without them reproduces the pin
-- bug the catch-all town has today (services-directory spec, decision #23).
CREATE TABLE IF NOT EXISTS villages (
  id        INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  -- محافظة القرية (تذكرة #120). كل قرى اليوم تحت بند «القرى والتجمعات»،
  -- ومحافظتها محافظة ذلك البند — نسخة على صفّ القرية كي تُنقل القرية مع
  -- بلدتها ولا تحتاج كل قراءة إلى المرور بجدول البلدات.
  region_id INT UNSIGNED  NOT NULL,
  name      VARCHAR(100)  NOT NULL,
  latitude  DECIMAL(10,7) NOT NULL,
  longitude DECIMAL(10,7) NOT NULL,
  position  INT           NOT NULL DEFAULT 0,
  is_active TINYINT(1)    NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_villages_name (name),
  KEY idx_villages_region (region_id),
  CONSTRAINT fk_villages_region FOREIGN KEY (region_id) REFERENCES regions(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Towns are runtime data (rows, not constants). Every other
-- table keeps storing the town by NAME (events.town, admin_towns.town, …),
-- because published APKs carry those names hardcoded — the name is the key,
-- this row is where it is defined. latitude/longitude are NULL only for the
-- villages catch-all — a rule of the code that writes towns, not of the schema.
CREATE TABLE IF NOT EXISTS towns (
  id         INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  region_id  INT UNSIGNED  NOT NULL,
  name       VARCHAR(100)  NOT NULL,
  latitude   DECIMAL(10,7) DEFAULT NULL,
  longitude  DECIMAL(10,7) DEFAULT NULL,
  position   INT           NOT NULL DEFAULT 0,
  is_active  TINYINT(1)    NOT NULL DEFAULT 1,
  created_at TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_towns_name (name),
  KEY idx_towns_region_position (region_id, position),
  CONSTRAINT fk_towns_region FOREIGN KEY (region_id) REFERENCES regions(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- دواوين العائلات: يُعرَّف قبل `events` لأنّ العمود `events.diwan_id` يشير إليه.
-- لكل عائلة (`family_key`) ديوانٌ جامعٌ لأفراحها ومناسباتها وتنويهاتها، يُنشَأ
-- تلقائياً عند نشر أول مناسبة معتمدة عامة أو يدوياً من لوحة الإدارة.
CREATE TABLE IF NOT EXISTS diwans (
  id              INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  name            VARCHAR(150)  NOT NULL,
  family_key      VARCHAR(150)  NOT NULL,
  region_id       INT UNSIGNED  DEFAULT NULL,
  town            VARCHAR(100)  DEFAULT NULL,
  description     VARCHAR(500)  DEFAULT NULL,
  cover_url       VARCHAR(500)  DEFAULT NULL,
  location_name   VARCHAR(255)  DEFAULT NULL,
  latitude        DECIMAL(10,7) DEFAULT NULL,
  longitude       DECIMAL(10,7) DEFAULT NULL,
  manager_user_id INT UNSIGNED  DEFAULT NULL,
  is_active       TINYINT(1)    NOT NULL DEFAULT 1,
  is_featured     TINYINT(1)    NOT NULL DEFAULT 0,
  is_auto         TINYINT(1)    NOT NULL DEFAULT 0,
  position        INT           NOT NULL DEFAULT 0,
  created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_diwans_family_key (family_key),
  KEY idx_diwans_region (region_id, is_active),
  KEY idx_diwans_town (town),
  KEY idx_diwans_manager (manager_user_id),
  CONSTRAINT fk_diwans_region FOREIGN KEY (region_id) REFERENCES regions(id) ON DELETE SET NULL,
  CONSTRAINT fk_diwans_manager FOREIGN KEY (manager_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS diwan_aliases (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  diwan_id   INT UNSIGNED NOT NULL,
  family_key VARCHAR(150) NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_diwan_aliases_key (family_key),
  KEY idx_diwan_aliases_diwan (diwan_id),
  CONSTRAINT fk_diwan_aliases_diwan FOREIGN KEY (diwan_id) REFERENCES diwans(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS diwan_follows (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  diwan_id   INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_diwan_follows (diwan_id, user_id),
  KEY idx_diwan_follows_user (user_id),
  CONSTRAINT fk_diwan_follows_diwan FOREIGN KEY (diwan_id) REFERENCES diwans(id) ON DELETE CASCADE,
  CONSTRAINT fk_diwan_follows_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS diwan_notices (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  diwan_id   INT UNSIGNED NOT NULL,
  title      VARCHAR(150) NOT NULL,
  body       TEXT         NOT NULL,
  is_pinned  TINYINT(1)   NOT NULL DEFAULT 0,
  expires_at DATE         DEFAULT NULL,
  created_by INT UNSIGNED DEFAULT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_diwan_notices_diwan (diwan_id, is_pinned, created_at),
  CONSTRAINT fk_diwan_notices_diwan FOREIGN KEY (diwan_id) REFERENCES diwans(id) ON DELETE CASCADE,
  CONSTRAINT fk_diwan_notices_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS diwan_posts (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  diwan_id      INT UNSIGNED NOT NULL,
  user_id       INT UNSIGNED DEFAULT NULL,
  category      ENUM('congrats','gathering','memory','dua','general') NOT NULL DEFAULT 'general',
  body          TEXT         NOT NULL,
  image_url     VARCHAR(500) DEFAULT NULL,
  is_pinned     TINYINT(1)   NOT NULL DEFAULT 0,
  status        ENUM('approved','hidden') NOT NULL DEFAULT 'approved',
  reports_count INT UNSIGNED NOT NULL DEFAULT 0,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_diwan_posts_feed (diwan_id, status, is_pinned, created_at),
  KEY idx_diwan_posts_user (user_id),
  CONSTRAINT fk_diwan_posts_diwan FOREIGN KEY (diwan_id) REFERENCES diwans(id) ON DELETE CASCADE,
  CONSTRAINT fk_diwan_posts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS diwan_post_reactions (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  post_id       INT UNSIGNED NOT NULL,
  user_id       INT UNSIGNED NOT NULL,
  reaction_type ENUM('heart','dua','clap','coffee') NOT NULL DEFAULT 'heart',
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_diwan_post_react (post_id, user_id),
  KEY idx_diwan_post_react_user (user_id),
  CONSTRAINT fk_diwan_post_react_post FOREIGN KEY (post_id) REFERENCES diwan_posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_diwan_post_react_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS diwan_post_comments (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  post_id    INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED DEFAULT NULL,
  body       VARCHAR(1000) NOT NULL,
  status     ENUM('approved','hidden') NOT NULL DEFAULT 'approved',
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_diwan_post_comments_post (post_id, status, created_at),
  KEY idx_diwan_post_comments_user (user_id),
  CONSTRAINT fk_diwan_post_comment_post FOREIGN KEY (post_id) REFERENCES diwan_posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_diwan_post_comment_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS diwan_post_reports (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  post_id    INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  reason     VARCHAR(255) DEFAULT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_diwan_post_report (post_id, user_id),
  CONSTRAINT fk_diwan_post_report_post FOREIGN KEY (post_id) REFERENCES diwan_posts(id) ON DELETE CASCADE,
  CONSTRAINT fk_diwan_post_report_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS events (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title            VARCHAR(255) NOT NULL,
  groom_name       VARCHAR(150) NOT NULL,
  family_clan      VARCHAR(150) NOT NULL,
  diwan_id         INT UNSIGNED DEFAULT NULL,
  occasion_type_id INT UNSIGNED DEFAULT NULL,
  -- محافظة المناسبة (تذكرة #120) — **منسوخة على صفّ المناسبة** وقت الكتابة،
  -- لا مشتقّة وقت القراءة. السبب: اسم القرية الحرّ (`requested_village_name`)
  -- لا يحمل محافظة أصلاً، واشتقاقها عند كل قراءة يعني ربطاً بجدول البلدات ثم
  -- سقوطاً إلى محافظة افتراضية — عملٌ يتكرّر في كل استعلام بدل مرّة واحدة هنا.
  -- وهي أيضاً لقطة صحيحة للمناسبة: نقل بلدة بين محافظتين يحدّث صفوفها معها
  -- (towns.service.js#updateTown) لا أن يتركها تُقرأ بمحافظة جديدة صامتة.
  region_id        INT UNSIGNED NOT NULL,
  town             VARCHAR(100) NOT NULL,
  village_id       INT UNSIGNED NULL,
  -- "قريتي غير موجودة": free text typed under the villages catch-all while
  -- village_id stays NULL; a super_admin later promotes it into a real
  -- village, which clears it back to NULL on every event that asked for it.
  requested_village_name VARCHAR(100) NULL DEFAULT NULL,
  location_name    TEXT         NOT NULL,
  secondary_location_name TEXT  DEFAULT NULL,
  latitude         DECIMAL(10,7) DEFAULT NULL,
  longitude        DECIMAL(10,7) DEFAULT NULL,
  event_date       DATE         NOT NULL,
  event_end_date   DATE         DEFAULT NULL,
  youth_party_date DATE         DEFAULT NULL,
  -- فارغ = لم يُحدَّد؛ لا ساعة افتراضية تُفرَض على مناسبة لم يعلن صاحبها عشاءها
  dinner_time      VARCHAR(100) NOT NULL DEFAULT '',
  poster_url       TEXT,
  audio_url        TEXT,
  audio_title      VARCHAR(200) DEFAULT NULL,
  artist_name      VARCHAR(150) NULL,
  artist_image_url TEXT         NULL,
  host_phone       VARCHAR(30)  DEFAULT NULL,
  status           ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  -- «بالرابط فقط» (تذكرة #166، والقرار في #141): المناسبة عامة افتراضاً، أو
  -- مخفيّة عن **كل** قائمة عامة (التغذية والخريطة والبحث و«مناسبات أخرى»
  -- وخريطة الموقع وعدّادات الاكتشاف وإشعار «مناسبة جديدة») ولا تُفتح إلا
  -- برابطها: `/e/:id` وبالمعرّف في الـAPI. الشرط يكتبه موضع واحد في
  -- events.service.js (PUBLIC_EVENT_VISIBLE_SQL_*) فلا يُكرَّر هنا.
  visibility       ENUM('public','link_only') NOT NULL DEFAULT 'public',
  views_count      INT UNSIGNED NOT NULL DEFAULT 0,
  -- أول اعتماد فعلي — «مناسبة جديدة» تُعلَن مرّة واحدة في عمر المناسبة، لا
  -- عند كل إعادة اعتماد بعد رفض أو تعديل (admin.service.js#updateEventStatus).
  first_approved_at DATETIME    DEFAULT NULL,
  -- جدولة النشر (تذكرة #167): موعد اختياري يبقى معه الصفّ غائباً عن كل قائمة
  -- عامة حتى يبلغه — الشرط في `PUBLIC_EVENT_VISIBLE_SQL_*` وحده
  -- (events.service.js) — ولا يُعلَن «مناسبة جديدة» عند الاعتماد قبله بل حين
  -- يبلغه المجدول. NULL = بلا جدولة: يُنشر متى اعتُمد.
  publish_at       DATETIME     DEFAULT NULL,
  -- تعليم «أُعلنت» (تذكرة #167): يُكتب مرّة واحدة لحظة كتابة صفوف «مناسبة جديدة»
  -- (notifications.service.js#notifyNewEvent) — فلا يُعلن المجدول مناسبةً أُعلنت
  -- عند الاعتماد، ولا يُعلن الواحدة مرّتين. NULL في كل صفّ قائم: لا إعلان
  -- بأثر رجعي (المجدول لا يقرأ إلا ما له `publish_at`).
  announced_at     DATETIME     DEFAULT NULL,
  -- «مناسبة كبرى» (تذكرة #171): تاريخ ينتهي عنده الإبراز الذي يضبطه الأدمن، بلا
  -- دفع. NULL = غير مبرزة، و«النشِطة» = `featured_until IS NOT NULL AND
  -- featured_until >= CURDATE()` — الشرط في events.service.js وحده، وبلا سقف
  -- للعدد في المحافظة. عمود DATE لا DATETIME: ما
  -- يحدّده الأدمن يومٌ («حتى هذا اليوم»)، لا لحظة.
  featured_until   DATE         DEFAULT NULL,
  created_by       INT UNSIGNED DEFAULT NULL,
  created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_events_date (event_date),
  KEY idx_events_town (town),
  KEY idx_events_status (status),
  KEY idx_events_status_date (status, event_date),
  -- فهرس الظهور (تذكرة #166): كل قراءة عامة تقطعه مع `status`، ومعه يبقى
  -- العدّ والتغذية بعيدين عن صفوف «بالرابط فقط» بلا مسح كامل.
  KEY idx_events_visibility (visibility),
  KEY idx_events_groom (groom_name),
  KEY idx_events_clan (family_clan),
  KEY idx_events_occasion_type (occasion_type_id),
  KEY idx_events_village (village_id),
  KEY idx_events_region_date (region_id, event_date),
  -- فهرس الإبراز (تذكرة #171): ترتيب التغذية وقائمة «الأعراس المميزة»
  -- كلاهما يقطع بـ`(region_id, featured_until)`، فلا يُمسح الجدول كاملاً لهما.
  KEY idx_events_featured (region_id, featured_until),
  KEY idx_events_diwan (diwan_id),
  CONSTRAINT fk_events_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_events_occasion_type FOREIGN KEY (occasion_type_id) REFERENCES occasion_types(id) ON DELETE RESTRICT,
  CONSTRAINT fk_events_region FOREIGN KEY (region_id) REFERENCES regions(id) ON DELETE RESTRICT,
  CONSTRAINT fk_events_village FOREIGN KEY (village_id) REFERENCES villages(id) ON DELETE RESTRICT,
  CONSTRAINT fk_events_diwan FOREIGN KEY (diwan_id) REFERENCES diwans(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Honorees are a 1..N relation so search can match every name on an event
-- (e.g. the fifth pilgrim on a حج wedge, not just whichever name lived on
-- events.groom_name before this table existed).
CREATE TABLE IF NOT EXISTS event_honorees (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id   INT UNSIGNED NOT NULL,
  name       VARCHAR(150) NOT NULL,
  role       VARCHAR(60)  DEFAULT NULL,
  position   INT          NOT NULL DEFAULT 0,
  -- صاحب المناسبة شخصٌ أيضاً، والعروس ليست حالة خاصة: الدور نصّ حرّ، والتحليل
  -- إلى شخص لا يفرّق بينه وبين غيره (ADR-0011).
  person_id  INT UNSIGNED DEFAULT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_event_honorees_event (event_id),
  KEY idx_event_honorees_name (name),
  KEY idx_event_honorees_person (person_id),
  CONSTRAINT fk_event_honorees_person FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE SET NULL,
  CONSTRAINT fk_event_honorees_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The named days of a multi-day occasion — «الحنّة» Thursday, «الغداء» Friday,
-- «العرس» Saturday — each with its own optional place and time. An addition,
-- not a replacement: event_date, event_end_date and youth_party_date keep the
-- meaning they always had. A child table like event_honorees, so one event may
-- carry any number of days, read back ordered by date, then time, then position
-- (#176).
CREATE TABLE IF NOT EXISTS event_days (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id   INT UNSIGNED NOT NULL,
  name       VARCHAR(100) NOT NULL,
  day_date   DATE         NOT NULL,
  place      TEXT         DEFAULT NULL,
  day_time   VARCHAR(100) DEFAULT NULL,
  position   INT          NOT NULL DEFAULT 0,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_event_days_event_date (event_id, day_date),
  CONSTRAINT fk_event_days_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per changed field, not per edit: an admin reads "التاريخ تغيّر من
-- X إلى Y", not a compressed diff blob. Values are stored as text so the log
-- stays readable after the row underneath changes again. Also the substrate
-- a later public "amendment announcement" feature reuses without a rewrite
-- (#20 step 4) — this step only owns the internal audit read.
CREATE TABLE IF NOT EXISTS event_amendments (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id       INT UNSIGNED NOT NULL,
  field          VARCHAR(60)  NOT NULL,
  old_value      TEXT         DEFAULT NULL,
  new_value      TEXT         DEFAULT NULL,
  changed_by     INT UNSIGNED DEFAULT NULL,
  classification ENUM('critical','cosmetic') NOT NULL,
  status         ENUM('pending','approved','rejected') NOT NULL DEFAULT 'approved',
  created_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_event_amendments_event (event_id),
  KEY idx_event_amendments_status (status),
  CONSTRAINT fk_event_amendments_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_amendments_user FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- "ذكّرني" is a follow, never an RSVP: no attendance is implied and no "لن
-- أحضر" exists anywhere in this domain. UNIQUE (user_id, event_id) is what
-- makes toggling the button on twice a no-op instead of a duplicate row.
CREATE TABLE IF NOT EXISTS event_reminders (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NOT NULL,
  event_id   INT UNSIGNED NOT NULL,
  -- muted = still in «قائمتي», no reminder notifications
  notify     TINYINT(1)   NOT NULL DEFAULT 1,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_event_reminders (user_id, event_id),
  KEY idx_event_reminders_event (event_id),
  CONSTRAINT fk_event_reminders_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_reminders_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The personal invite behind «أهلاً فلان» (تذكرة #183): one row per guest the
-- owner names, opened at `/e/:id/i/<token>`. `token` is 32 hex characters from
-- `crypto.randomBytes(16)` and never derived from the name or the id — a
-- guessable token would hand anyone the owner's guest list — and it is the only
-- thing that URL carries. `opened_at` is written once, on the first open, by
-- `UPDATE … WHERE opened_at IS NULL`, and never again; a wrong token answers
-- with the same page-not-found as a missing event, so it never confirms one.
CREATE TABLE IF NOT EXISTS event_invites (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id   INT UNSIGNED NOT NULL,
  name       VARCHAR(120) NOT NULL,
  token      CHAR(32)     NOT NULL,
  opened_at  TIMESTAMP    NULL DEFAULT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_event_invites_token (token),
  KEY idx_event_invites_event (event_id),
  CONSTRAINT fk_event_invites_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- «جاي / مش جاي» — a real attendance answer, unlike the follow above (#140/#146,
-- ADR-0015). Two faces share the table and are told apart by `source`:
--   account     a signed-in user answers from the app or web/ (تذكرة #168).
--               UNIQUE (event_id, user_id) makes the second answer an UPDATE.
--   share_page  a guest with no account answers the form on /e/:id (تذكرة #169),
--               which POSTs to `/e/:id/rsvp`. UNIQUE (event_id, guest_phone) is
--               what makes re-submitting the same phone an UPDATE, not a second row.
-- `guest_phone` is the guest face's duplicate key and its abuse control, and it
-- never leaves the server: no response of any route selects it.
-- `invite_id` points at the personal invite this answer came from
-- (`event_invites` above, تذكرة #183). `ON DELETE SET NULL` is the whole point
-- of the reference: deleting an invite must never delete the answer it
-- collected — the row keeps its name and count in «مين جاي» and simply stops
-- naming an invite that no longer exists. A plain answer (account, or the share
-- page opened without an invite) keeps it NULL.
CREATE TABLE IF NOT EXISTS event_rsvps (
  id          INT UNSIGNED    NOT NULL AUTO_INCREMENT,
  event_id    INT UNSIGNED    NOT NULL,
  user_id     INT UNSIGNED    DEFAULT NULL,
  guest_name  VARCHAR(120)    DEFAULT NULL,
  guest_phone VARCHAR(30)     DEFAULT NULL,
  invite_id   INT UNSIGNED    DEFAULT NULL,
  response    ENUM('yes','no') NOT NULL,
  party_size  TINYINT UNSIGNED NOT NULL DEFAULT 1,
  source      ENUM('account','share_page') NOT NULL DEFAULT 'account',
  created_at  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_event_rsvps_user (event_id, user_id),
  UNIQUE KEY uq_event_rsvps_guest_phone (event_id, guest_phone),
  KEY idx_event_rsvps_event_response (event_id, response),
  -- `user_id` و`invite_id` ليس أيّ منهما أوّل عمود في مفتاح فريد، فمفتاحهما
  -- الأجنبي يحتاج فهرساً صريحاً بدل الفهرس الضمني الذي تنشئه MySQL باسمها.
  KEY idx_event_rsvps_user (user_id),
  KEY idx_event_rsvps_invite (invite_id),
  CONSTRAINT fk_event_rsvps_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_rsvps_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_rsvps_invite FOREIGN KEY (invite_id) REFERENCES event_invites(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The public trace of a critical date amendment, written only once an admin
-- approves it — never before. is_current = 1 marks the one announcement shown
-- per event; publishing a newer one flips the older row's flag off, but
-- neither row is ever deleted, so the table stays a full audit trail (#20
-- step 7).
CREATE TABLE IF NOT EXISTS event_announcements (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id     INT UNSIGNED NOT NULL,
  amendment_id INT UNSIGNED DEFAULT NULL,
  old_value    TEXT         DEFAULT NULL,
  new_value    TEXT         DEFAULT NULL,
  published_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  is_current   TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  KEY idx_event_announcements_event (event_id),
  KEY idx_event_announcements_current (event_id, is_current),
  CONSTRAINT fk_event_announcements_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_announcements_amendment FOREIGN KEY (amendment_id) REFERENCES event_amendments(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per person notified: a follower or the event's owner, never the
-- person who made the edit themself. delivered_at stays NULL until FCM
-- delivery lands (#19 — see README) — this table only ever records who
-- earned a notification and when, not whether a device actually received it.
CREATE TABLE IF NOT EXISTS notifications (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      INT UNSIGNED NOT NULL,
  event_id     INT UNSIGNED DEFAULT NULL,
  type         VARCHAR(40)  NOT NULL,
  title        VARCHAR(200) NOT NULL,
  body         TEXT         NOT NULL,
  is_read      TINYINT(1)   NOT NULL DEFAULT 0,
  -- The scheduler's (issue #85) "insert or skip" primitive — a stable string
  -- like `event_soon_<event_id>_7` per notification occurrence. NULL for
  -- every notification kind that isn't produced by the scheduler, which is
  -- why the UNIQUE key below is on (user_id, dedupe_key) rather than
  -- dedupe_key alone: MySQL treats every NULL in a unique index as distinct,
  -- so ordinary notifications keep inserting freely while a scheduler run
  -- that fires twice for the same (user, key) collides on the second insert.
  dedupe_key   VARCHAR(80)  DEFAULT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  delivered_at TIMESTAMP    NULL DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_notifications_user (user_id),
  KEY idx_notifications_user_read (user_id, is_read),
  UNIQUE KEY uq_notifications_dedupe (user_id, dedupe_key),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- سجل النشاط في «التتبّع والتحليلات» (سوبر أدمن): من فعل ماذا بأي مناسبة.
-- بلا مفتاح أجنبي على events عمداً، وعنوانها وبلدتها ونوعها لقطة وقت الفعل —
-- كي يبقى سطر «حذف فلان مناسبة كذا» مقروءاً بعد أن تختفي المناسبة نفسها.
CREATE TABLE IF NOT EXISTS activity_log (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_user_id      INT UNSIGNED DEFAULT NULL,
  action             VARCHAR(40)  NOT NULL,
  event_id           INT UNSIGNED DEFAULT NULL,
  event_title        VARCHAR(255) DEFAULT NULL,
  event_town         VARCHAR(100) DEFAULT NULL,
  occasion_type_name VARCHAR(60)  DEFAULT NULL,
  details            VARCHAR(500) DEFAULT NULL,
  created_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_activity_log_created (created_at),
  KEY idx_activity_log_action (action, created_at),
  KEY idx_activity_log_event (event_id),
  CONSTRAINT fk_activity_log_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS nokoot_ledger (
  id             INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  user_id        INT UNSIGNED  NOT NULL,
  recipient_name VARCHAR(150)  NOT NULL,
  clan_town      VARCHAR(100)  DEFAULT NULL,
  amount         DECIMAL(12,2) NOT NULL,
  currency       VARCHAR(10)   NOT NULL DEFAULT 'ILS',
  occasion_type  VARCHAR(50)   NOT NULL DEFAULT 'عرس',
  event_date     DATE          NOT NULL,
  notes          TEXT,
  is_settled     TINYINT(1)    NOT NULL DEFAULT 0,
  created_at     TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_nokoot_user (user_id),
  KEY idx_nokoot_user_date (user_id, event_date),
  CONSTRAINT fk_nokoot_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reactions (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id        INT UNSIGNED NOT NULL,
  reaction_type   ENUM('coffee','horse','fireworks','rose','hand') NOT NULL,
  user_identifier VARCHAR(100) DEFAULT NULL,
  created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_reactions_event (event_id),
  KEY idx_reactions_event_type (event_id, reaction_type),
  CONSTRAINT fk_reactions_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- status defaults to 'approved' so a fresh install (and the pre-#20 step 5
-- rows an ALTER backfills) never goes silent; only a type with
-- premoderate_messages on (عزا) ever inserts 'pending'. user_id is the
-- accountability #20 step 5 exists for — NULL only for rows written before
-- congratulating required a login.
CREATE TABLE IF NOT EXISTS congratulations (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id      INT UNSIGNED NOT NULL,
  sender_name   VARCHAR(120) NOT NULL,
  badge_title   VARCHAR(80)  NOT NULL DEFAULT 'مبارك الفرح',
  message       TEXT         NOT NULL,
  sticker_url   TEXT,
  status        ENUM('pending','approved','hidden') NOT NULL DEFAULT 'approved',
  user_id       INT UNSIGNED DEFAULT NULL,
  reports_count INT UNSIGNED NOT NULL DEFAULT 0,
  moderated_by  INT UNSIGNED DEFAULT NULL,
  moderated_at  TIMESTAMP    NULL DEFAULT NULL,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_congrats_event (event_id),
  KEY idx_congrats_status (status),
  CONSTRAINT fk_congrats_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_congrats_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_congrats_moderator FOREIGN KEY (moderated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per (congratulation, reporter) — the UNIQUE key is what stops one
-- person reporting the same message ten times to force it into hiding alone.
CREATE TABLE IF NOT EXISTS congratulation_reports (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  congratulation_id INT UNSIGNED NOT NULL,
  user_id           INT UNSIGNED NOT NULL,
  created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_congrats_reports (congratulation_id, user_id),
  KEY idx_congrats_reports_congrats (congratulation_id),
  CONSTRAINT fk_congrats_reports_congrats FOREIGN KEY (congratulation_id) REFERENCES congratulations(id) ON DELETE CASCADE,
  CONSTRAINT fk_congrats_reports_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Additive over the pre-#20-step-8 shape: title/clan/town/image/is_live/event_id
-- are untouched, so an already-published client reading GET /api/stories keeps
-- working unmodified. expires_at NULL means "never expires" — the ad columns
-- (advertiser_name/is_ad/target_url) exist on every row, not just ads, since a
-- non-ad story simply leaves them NULL/0 (#20 step 8).
CREATE TABLE IF NOT EXISTS stories (
  id                     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title                  VARCHAR(200) NOT NULL,
  clan                   VARCHAR(150) DEFAULT NULL,
  town                   VARCHAR(100) DEFAULT NULL,
  image                  TEXT,
  is_live                TINYINT(1)   NOT NULL DEFAULT 0,
  event_id               INT UNSIGNED DEFAULT NULL,
  expires_at             DATETIME     DEFAULT NULL,
  advertiser_name        VARCHAR(150) DEFAULT NULL,
  is_ad                  TINYINT(1)   NOT NULL DEFAULT 0,
  target_url             TEXT         DEFAULT NULL,
  -- ستوريو التسويق (ADR-0010): منصة الرابط المعروفة، تسمية زرّ CTA، ومصدر
  -- الصورة (رفع/توليد/جلب من oEmbed) مع public_id لحذف المولَّدة من
  -- Cloudinary عند استبدالها. كلها NULL للصفوف القديمة، فلا يتغيّر شكلها.
  link_platform          VARCHAR(20)  DEFAULT NULL,
  cta_label              VARCHAR(40)  DEFAULT NULL,
  poster_public_id       VARCHAR(255) DEFAULT NULL,
  poster_source          VARCHAR(20)  DEFAULT NULL,
  slide_duration_seconds INT UNSIGNED NOT NULL DEFAULT 5,
  -- موضع الظهور (تذكرة #173): شريط الستوريات، كاروسيل أعلى التغذية، أو إعلان
  -- بين الكروت كل FEED_AD_INTERVAL كرتاً. القائمة المغلقة في `constants.js`،
  -- وصفوف ما قبل #173 تأخذ `bar` فتبقى على شكلها القديم.
  placement              ENUM('bar','carousel','feed') NOT NULL DEFAULT 'bar',
  position               INT UNSIGNED NOT NULL DEFAULT 0,
  created_at             TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_stories_live (is_live),
  KEY idx_stories_expires (expires_at),
  CONSTRAINT fk_stories_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per (story, person, day). `viewer_key` is a STORED generated column
-- — COALESCE(u:<user_id>, d:<device_id>) — so the UNIQUE key below treats a
-- registered viewer and an anonymous device identically, which a plain
-- UNIQUE(story_id, user_id, device_id, viewed_on) could not do: MySQL treats
-- every NULL in a unique index as distinct from every other NULL, so two
-- views by the same logged-in user (user_id set, device_id always NULL) on
-- the same day would never collide on that column pair alone. The 'u:'/'d:'
-- prefixes keep a user id and a device id that happen to share the same raw
-- value from ever colliding with each other (#20 step 8, decision ٥).
-- user_id carries no FK on purpose: InnoDB refuses ON DELETE SET NULL (or
-- CASCADE) on a column a generated column depends on, and CASCADE would
-- quietly undercount a story's already-recorded, already-reported view
-- history the moment a viewer's account is deleted — the opposite of the
-- honest counting this table exists for.
CREATE TABLE IF NOT EXISTS story_views (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  story_id    INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED DEFAULT NULL,
  device_id   VARCHAR(100) DEFAULT NULL,
  viewer_town VARCHAR(100) DEFAULT NULL,
  viewed_on   DATE         NOT NULL,
  viewer_key  VARCHAR(140) GENERATED ALWAYS AS (COALESCE(CONCAT('u:', user_id), CONCAT('d:', device_id))) STORED,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_story_views_identity (story_id, viewer_key, viewed_on),
  KEY idx_story_views_story (story_id),
  CONSTRAINT fk_story_views_story FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Clicks are not deduplicated — every tap-through is a real advertiser event,
-- unlike a view which the once-per-day rule exists to keep honest.
CREATE TABLE IF NOT EXISTS story_clicks (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  story_id   INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED DEFAULT NULL,
  device_id  VARCHAR(100) DEFAULT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_story_clicks_story (story_id),
  CONSTRAINT fk_story_clicks_story FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
  CONSTRAINT fk_story_clicks_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One report per (story, user) — same UNIQUE-key pattern as congratulation_reports.
CREATE TABLE IF NOT EXISTS story_reports (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  story_id   INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_story_reports (story_id, user_id),
  KEY idx_story_reports_story (story_id),
  CONSTRAINT fk_story_reports_story FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
  CONSTRAINT fk_story_reports_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS broadcasts (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title      VARCHAR(200) NOT NULL,
  message    TEXT         NOT NULL,
  sent_by    INT UNSIGNED DEFAULT NULL,
  -- The ticker's own lifetime (issue #85, story 25/26) — NULL means "no
  -- ticker at all", a quiet broadcast that only ever sits in the
  -- notification centre. Independent of the row's own created_at, which
  -- never changes.
  expires_at TIMESTAMP    NULL DEFAULT NULL,
  -- 'info' | 'urgent' | 'solemn' — content-driven, chosen by whoever sends
  -- the broadcast (story 27); never inferred from the message text.
  tone       VARCHAR(20)  NOT NULL DEFAULT 'info',
  -- NULL = everyone. Set only when a town-scoped admin sends one (story 23) —
  -- a super_admin broadcast (story 22) always leaves this NULL.
  scope_town VARCHAR(100) DEFAULT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_broadcasts_created (created_at),
  CONSTRAINT fk_broadcasts_sender FOREIGN KEY (sent_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per (broadcast, user) who actually SAW or DISMISSED it — never one
-- row per (broadcast, every user) up front. A user who registered after a
-- broadcast went out and never opens the app simply has no row here at all
-- (issue #85, decision "صفّ واحد + broadcast_views — لا فَرْد على المستخدمين").
CREATE TABLE IF NOT EXISTS broadcast_views (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  broadcast_id INT UNSIGNED NOT NULL,
  user_id      INT UNSIGNED NOT NULL,
  seen_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  dismissed    TINYINT(1)   NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_broadcast_views (broadcast_id, user_id),
  KEY idx_broadcast_views_user (user_id),
  CONSTRAINT fk_broadcast_views_broadcast FOREIGN KEY (broadcast_id) REFERENCES broadcasts(id) ON DELETE CASCADE,
  CONSTRAINT fk_broadcast_views_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Platform-wide settings behind a code-owned whitelist (settings.service.js)
-- — a key that isn't on that list can never be read or written through it,
-- whatever ends up in this table by other means. setting_value is TEXT, not
-- typed, because every setting this batch or the next needs (a phone number
-- today) is a plain string; a future non-string setting is that setting's
-- own problem to encode, not this table's.
CREATE TABLE IF NOT EXISTS app_settings (
  setting_key   VARCHAR(60)  NOT NULL,
  setting_value TEXT         DEFAULT NULL,
  updated_by    INT UNSIGNED DEFAULT NULL,
  updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (setting_key),
  CONSTRAINT fk_app_settings_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One row per device, not per user (UNIQUE (user_id, endpoint)) — the same
-- person signed in on a phone and a laptop gets two rows, both reachable.
-- `endpoint` is sized for a real Web Push endpoint URL (well over 255 chars
-- on some browsers), and is a secret capability URL: it must never leave
-- this table in any API response (issue #85, Web Push decision).
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id    INT UNSIGNED NOT NULL,
  endpoint   VARCHAR(500) NOT NULL,
  p256dh     VARCHAR(255) NOT NULL,
  auth       VARCHAR(255) NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_push_subscriptions (user_id, endpoint),
  CONSTRAINT fk_push_subscriptions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS service_categories (
  id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name      VARCHAR(60)  NOT NULL,
  icon      VARCHAR(60)  NOT NULL,
  color     VARCHAR(20)  NOT NULL,
  position  INT          NOT NULL DEFAULT 0,
  is_active TINYINT(1)   NOT NULL DEFAULT 1,
  PRIMARY KEY (id),
  UNIQUE KEY uq_service_categories_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS service_category_attributes (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_id  INT UNSIGNED NOT NULL,
  attr_key     VARCHAR(60)  NOT NULL,
  label        VARCHAR(80)  NOT NULL,
  attr_type    ENUM('number', 'text', 'boolean') NOT NULL DEFAULT 'text',
  unit         VARCHAR(30)  DEFAULT NULL,
  sample_value VARCHAR(100) DEFAULT NULL,
  position     INT          NOT NULL DEFAULT 0,
  is_required  TINYINT(1)   NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_service_cat_attr (category_id, attr_key),
  CONSTRAINT fk_service_cat_attr FOREIGN KEY (category_id)
    REFERENCES service_categories(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- consent_* are not cosmetic fields: they are the only guard once exposing a
-- provider's phone on request was decided. No provider is published without
-- a recorded consent (services-directory spec, decision #25).
CREATE TABLE IF NOT EXISTS service_providers (
  id                  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_id         INT UNSIGNED NOT NULL,
  name                VARCHAR(150) NOT NULL,
  phone               VARCHAR(30)  DEFAULT NULL,
  description         TEXT         DEFAULT NULL,
  image_url           TEXT         DEFAULT NULL,
  price               VARCHAR(100) DEFAULT NULL,
  price_type          ENUM('estimated', 'fixed', 'starting_at', 'contact') NOT NULL DEFAULT 'estimated',
  price_estimate_desc VARCHAR(255) DEFAULT NULL,
  attributes          JSON         DEFAULT NULL,
  status              ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'approved',
  rejection_reason    VARCHAR(255) DEFAULT NULL,
  is_active           TINYINT(1)   NOT NULL DEFAULT 1,
  -- صفحة المزوّد الغنية (تذكرة #184): صورتان، وساعات العمل، وشارتان.
  -- `hours` مصفوفة 0..6 كما يكتبها الأدمن (`{ day, closed?, from?, to? }`)،
  -- والتحقّق الصارم في طبقة المسار وحده — لا تخمين في الخدمة.
  logo_url            VARCHAR(500) DEFAULT NULL,
  cover_url           VARCHAR(500) DEFAULT NULL,
  hours               JSON         DEFAULT NULL,
  is_verified         TINYINT(1)   NOT NULL DEFAULT 0,
  is_featured         TINYINT(1)   NOT NULL DEFAULT 0,
  -- عدّاد مشاهدات صفحة المزوّد (تذكرة #185): يزيد صفاً واحداً لكل مفتاح زائر
  -- في اليوم. لا عمود IP ولا معرّف جهاز هنا — المفتاح معرّف حساب أو معرّف
  -- زائر عشوائي يولّده العميل، والتفصيل في `service_provider_views`.
  views_count         INT UNSIGNED NOT NULL DEFAULT 0,
  consent_at       TIMESTAMP    NOT NULL,
  consent_by       INT UNSIGNED DEFAULT NULL,
  consent_channel  VARCHAR(20)  NOT NULL,
  -- الربط بحساب مستخدم (ADR-0016، تذكرة #187): «المزوّد المربوط» حسابُ مستخدمٍ
  -- عاديّ (`users.role = 'user'`) يردّ على تقييمات مزوّديه من داخل التطبيق.
  -- عمودٌ واحد قابل للفراغ، ويربطه السوبر أدمن وحده ويفكّه. **ولا دور رابع
  -- في `users.role`**: الصلاحية تُشتقّ من هذا العمود داخل الاستعلام نفسه،
  -- ولا يمنح الربط تحرير ملف المزوّد. وحذف الحساب يفكّ الربط ولا يحذف المزوّد.
  linked_user_id      INT UNSIGNED DEFAULT NULL,
  created_by       INT UNSIGNED DEFAULT NULL,
  created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_service_providers_category (category_id),
  KEY idx_service_providers_status (status),
  KEY idx_service_providers_linked_user (linked_user_id),
  CONSTRAINT fk_service_providers_category FOREIGN KEY (category_id)
    REFERENCES service_categories(id) ON DELETE RESTRICT,
  CONSTRAINT fk_service_providers_consent_by FOREIGN KEY (consent_by)
    REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_service_providers_creator FOREIGN KEY (created_by)
    REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_service_providers_linked_user FOREIGN KEY (linked_user_id)
    REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS service_provider_towns (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  provider_id INT UNSIGNED NOT NULL,
  town        VARCHAR(100) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_service_provider_towns (provider_id, town),
  CONSTRAINT fk_spt_provider FOREIGN KEY (provider_id)
    REFERENCES service_providers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- معرض المزوّد (تذكرة #184): صور أعماله، لكلٍّ تعليق اختياري وموضع في الشبكة.
CREATE TABLE IF NOT EXISTS service_provider_photos (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  provider_id INT UNSIGNED NOT NULL,
  image_url   VARCHAR(500) NOT NULL,
  caption     VARCHAR(200) DEFAULT NULL,
  position    INT          NOT NULL DEFAULT 0,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_service_provider_photos_provider (provider_id),
  CONSTRAINT fk_spp_provider FOREIGN KEY (provider_id)
    REFERENCES service_providers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- عروض المزوّد (تذكرة #184): تخفيض بمدّة. المنتهي والمطفأ لا يخرج للعامة —
-- الشرط في استعلام القراءة العامة في `services.service.js` وحده.
CREATE TABLE IF NOT EXISTS service_provider_offers (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  provider_id INT UNSIGNED NOT NULL,
  title       VARCHAR(160) NOT NULL,
  description VARCHAR(500) DEFAULT NULL,
  price       DECIMAL(10,2) DEFAULT NULL,
  ends_at     DATETIME     DEFAULT NULL,
  is_active   TINYINT(1)   NOT NULL DEFAULT 1,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_service_provider_offers_provider (provider_id),
  CONSTRAINT fk_spo_provider FOREIGN KEY (provider_id)
    REFERENCES service_providers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- منتجات المزوّد (تذكرة #184): سعر «تبدأ من». و`image_url` نسبي أو Cloudinary
-- ويخرج مطلقاً عبر `withAbsoluteMedia` عند القراءة.
CREATE TABLE IF NOT EXISTS service_provider_products (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  provider_id INT UNSIGNED NOT NULL,
  name        VARCHAR(160) NOT NULL,
  description VARCHAR(500) DEFAULT NULL,
  price       DECIMAL(10,2) DEFAULT NULL,
  image_url   VARCHAR(500) DEFAULT NULL,
  position    INT          NOT NULL DEFAULT 0,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_service_provider_products_provider (provider_id),
  CONSTRAINT fk_sppr_provider FOREIGN KEY (provider_id)
    REFERENCES service_providers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- مشاهدات صفحة المزوّد (تذكرة #185): صفّ واحد لكل (مزوّد، مفتاح زائر، يوم).
-- **لا عمود IP هنا ولا في أي مفتاح**: المفتاح `u:<user_id>` للمسجَّل أو
-- `v:<معرّف عشوائي>` يولّده جهاز الزائر، و`view_date` من `CURDATE()` على
-- الخادم. التكرار في اليوم نفسه يُتجاهَل (`INSERT IGNORE`)، والعدّاد في
-- `service_providers.views_count` لا يزيد إلا مع صفّ جديد.
CREATE TABLE IF NOT EXISTS service_provider_views (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  provider_id INT UNSIGNED NOT NULL,
  visitor_key VARCHAR(64) NOT NULL,
  view_date   DATE        NOT NULL,
  created_at  TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_provider_views_day (provider_id, visitor_key, view_date),
  KEY idx_provider_views_provider (provider_id),
  CONSTRAINT fk_spv_provider FOREIGN KEY (provider_id)
    REFERENCES service_providers(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- مفضّلة المستخدمين (تذكرة #185): صفّ واحد لكل (مزوّد، مستخدم)، والحذف
-- متكرّر بلا خطأ. العدّاد يُحسب من هذا الجدول نفسه لا من عمود مرآة.
CREATE TABLE IF NOT EXISTS provider_favorites (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  provider_id INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_provider_favorites (provider_id, user_id),
  CONSTRAINT fk_spf_provider FOREIGN KEY (provider_id)
    REFERENCES service_providers(id) ON DELETE CASCADE,
  CONSTRAINT fk_spf_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- تقييمات المزوّدين (تذكرة #186): صفّ واحد لكل (مزوّد، مستخدم) — التقييم
-- الثاني يعدّل الأول (`ON DUPLICATE KEY UPDATE`) ولا يضيف صفّاً ثانياً.
-- `phone_confirmed_at` إقرار صاحبه أن الرقم شخصي (ADR-0014) يكتبه الخادم
-- بـ`NOW()` ولا يأتي من العميل. و`status = 'visible'` هو النشر الفوري: لا
-- طابور مراجعة مسبق، والإبلاغ وحده يخفي بعد العتبة.
-- **`reply_body`/`reply_at` ردّ الحساب المربوط بمزوّد التقييم (تذكرة #187،
-- ADR-0016): عمودان يملأهما `replyToProviderReview` وحده ولا يقبلهما أي نموذج
-- تقييم — ردّ واحد لكل تقييم، والتعديل يستبدل النصّ ويجدّد `reply_at` ولا
-- يضيف صفّاً ثانياً.**
CREATE TABLE IF NOT EXISTS provider_reviews (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  provider_id        INT UNSIGNED NOT NULL,
  user_id            INT UNSIGNED NOT NULL,
  rating             TINYINT UNSIGNED NOT NULL,
  body               VARCHAR(1000) DEFAULT NULL,
  phone_confirmed_at DATETIME     NOT NULL,
  status             ENUM('visible', 'hidden') NOT NULL DEFAULT 'visible',
  reply_body         VARCHAR(1000) DEFAULT NULL,
  reply_at           DATETIME     DEFAULT NULL,
  created_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_provider_reviews (provider_id, user_id),
  KEY idx_provider_reviews_status (provider_id, status),
  CONSTRAINT fk_spr_provider FOREIGN KEY (provider_id)
    REFERENCES service_providers(id) ON DELETE CASCADE,
  CONSTRAINT fk_spr_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- بلاغات التقييمات (تذكرة #186): صفّ واحد لكل (تقييم، مبلِّغ) — المفتاح الفريد
-- هو ما يمنع شخصاً واحداً من تكرار بلاغه لبلوغ العتبة وحده، فلا حاجة إلى عمود
-- عدّاد مرآة: العدّ يُقرأ من هذا الجدول.
CREATE TABLE IF NOT EXISTS provider_review_reports (
  id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  review_id  INT UNSIGNED NOT NULL,
  user_id    INT UNSIGNED NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_provider_review_reports (review_id, user_id),
  KEY idx_provider_review_reports_review (review_id),
  CONSTRAINT fk_sprr_review FOREIGN KEY (review_id)
    REFERENCES provider_reviews(id) ON DELETE CASCADE,
  CONSTRAINT fk_sprr_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- طلبات عروض الأسعار (تذكرة #188، ADR-0016): الزبون يطلب عرضاً من مزوّد،
-- والمزوّد المربوط بحساب يردّ بسعر وملاحظة، ثم يقبل الزبون أو يرفض أو يلغي.
--
-- **الخمس حالات هي الانتقالات المسموحة حصراً** (`services.service.js` وحدها تكتبها):
-- `awaiting_offer` ← `offered` (عرض المزوّد) ← `accepted` | `declined` (قرار
-- الزبون)، و`cancel` من `awaiting_offer` أو `offered` ← `cancelled`. وأي انتقال
-- آخر 409، والحكم على الحالة **في قراءة مقفولة** (`SELECT … FOR UPDATE` على
-- الصفّ في المعاملة نفسها) ثم تحديث لا يحمل شرط حالة — كي لا يعتمد الحكم على
-- `affectedRows` الذي يعدّ الصفّ الموجود صفاً «متأثّراً» (`CLIENT_FOUND_ROWS`).
--
-- **ولا صفّ لمزوّد غير مربوط أبداً** (ADR-0016 §3): طلبه يعود رابط واتساب بلا
-- كتابة، وعلى هذا الجدول وحده تُبنى «العروض المستلمة» — لا ما لا يمكن أن يأتي
-- ردّه داخل التطبيق. و`user_id` مفتاح الفلترة داخل الاستعلام (`WHERE user_id = ?`)،
-- و`provider_id` هو مفتاح نطاق الحساب المربوط (`JOIN service_providers … WHERE
-- sp.linked_user_id = ?`)، فلا فلترة بعد الجلب.
--
-- و`offer_price` **نصّ** كما يكتبه المزوّد (`VARCHAR(100)`، قد يحمل «تبدأ من»
-- أو عملة) — لا تحويل ولا عمود رقم، و`offered_at`/`decided_at` يكتبهما الخادم
-- بـ`NOW()`. و`event_id` اختياري (`ON DELETE SET NULL`): حذف المناسبة لا يحذف
-- طلب عرض السعر الذي بُنِي عليها.
CREATE TABLE IF NOT EXISTS quote_requests (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  provider_id  INT UNSIGNED  NOT NULL,
  user_id      INT UNSIGNED  NOT NULL,
  event_id     INT UNSIGNED  DEFAULT NULL,
  wanted_date  DATE          DEFAULT NULL,
  guests_count INT UNSIGNED  DEFAULT NULL,
  note         VARCHAR(1000) DEFAULT NULL,
  status       ENUM('awaiting_offer', 'offered', 'accepted', 'declined', 'cancelled') NOT NULL DEFAULT 'awaiting_offer',
  offer_price  VARCHAR(100)  DEFAULT NULL,
  offer_note   VARCHAR(1000) DEFAULT NULL,
  offered_at   DATETIME      DEFAULT NULL,
  decided_at   DATETIME      DEFAULT NULL,
  created_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_quote_requests_provider (provider_id, status),
  KEY idx_quote_requests_user (user_id, status),
  CONSTRAINT fk_quote_requests_provider FOREIGN KEY (provider_id)
    REFERENCES service_providers(id) ON DELETE CASCADE,
  CONSTRAINT fk_quote_requests_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_quote_requests_event FOREIGN KEY (event_id)
    REFERENCES events(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Behavioural analytics (issue #44). The governing rule this table is built
-- around: we record what a person DID in the app, never what they READ in
-- it — a row saying "this named person opened this particular عزاء" reads as
-- family-life information under Israeli Privacy Protection Law Amendment 13,
-- which raises the required security tier and doubles the notice obligation.
-- There is deliberately NO `event_id`, NO `ip`, and NO `user_agent` column:
-- their absence is what makes an identified "read" row structurally
-- impossible to write here, not merely a convention someone has to remember.
-- `event_name` is a closed list (ANALYTICS_EVENTS in src/constants.js) —
-- analytics.service.js rejects any name outside it, and forces user_id and
-- device_id to NULL for every count-only name regardless of what the caller
-- sent, in the layer closest to the write.
CREATE TABLE IF NOT EXISTS analytics_events (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_name   VARCHAR(60)  NOT NULL,
  user_id      INT UNSIGNED DEFAULT NULL,
  device_id    VARCHAR(100) DEFAULT NULL,
  platform     VARCHAR(20)  NOT NULL,
  app_version  VARCHAR(20)  DEFAULT NULL,
  -- The town the CONTENT belongs to (e.g. the event being shared/downloaded
  -- for) — never the viewer's own town.
  content_town VARCHAR(100) DEFAULT NULL,
  -- Inherited verbatim from story_views.viewer_key, not reinvented: one person
  -- is one key whether they were signed in or not, and two spellings of that
  -- idea in one database is how the two stop agreeing. VIRTUAL, not STORED,
  -- and the distinction is load-bearing: InnoDB refuses a CASCADE foreign key
  -- on a column a *stored* generated column reads — which is why story_views
  -- carries no FK at all — but allows it for a virtual one. Verified against
  -- MySQL 8 directly rather than assumed, so this table keeps both.
  viewer_key   VARCHAR(140) GENERATED ALWAYS AS (COALESCE(CONCAT('u:', user_id), CONCAT('d:', device_id))) VIRTUAL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_analytics_events_created (created_at),
  KEY idx_analytics_events_name (event_name),
  KEY idx_analytics_events_viewer (viewer_key),
  KEY idx_analytics_events_device (device_id),
  -- Erasure by the database, not by remembering to: deleting an account
  -- removes its identified rows with it. This is why user_id here carries a
  -- real FK — unlike story_views.user_id, whose viewer_key is STORED and so
  -- blocks one. See the note on viewer_key above.
  CONSTRAINT fk_analytics_events_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The retention fold's target (server/src/services/analytics.service.js,
-- server/scripts/analytics-retention.js): every analytics_events row older
-- than the retention window is grouped into one counter row here and the
-- identified source rows deleted — see RETENTION_DAYS in analytics.service.js
-- for why 90 days specifically. content_town is NOT NULL DEFAULT '' rather
-- than NULL on purpose: MySQL treats every NULL in a UNIQUE index as distinct
-- from every other NULL (the same reasoning documented on
-- story_views.viewer_key above), which would let two folds of the same
-- NULL-content_town day/event/platform group each insert their own row
-- instead of the second one incrementing the first.
CREATE TABLE IF NOT EXISTS analytics_daily_counters (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  day          DATE         NOT NULL,
  event_name   VARCHAR(60)  NOT NULL,
  platform     VARCHAR(20)  NOT NULL,
  content_town VARCHAR(100) NOT NULL DEFAULT '',
  count        INT UNSIGNED NOT NULL DEFAULT 0,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_analytics_daily_counters (day, event_name, platform, content_town)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The access/erasure request queue (issue #44, privacy layer part 3).
-- Erasure of one's own analytics rows already has an immediate self-service
-- endpoint (POST /api/privacy/analytics-erasure) — this table is for the
-- formal requests: who asked, what kind, when, and — once handled — when and
-- by whom. `source` records whether control of the account was proved: an
-- 'account' row comes only from the authenticated POST /api/privacy/requests
-- (identity built from req.user), and the scheduled erasure job may execute
-- it after PRIVACY_REQUEST_DEADLINE_DAYS. A 'public' row comes from the
-- no-app phone form, which proves nothing, so it is reviewed by a human and
-- is never executed by the job. Access requests are fulfilled by a
-- human in this version either way.
CREATE TABLE IF NOT EXISTS privacy_requests (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id      INT UNSIGNED NOT NULL,
  request_type ENUM('access','erasure') NOT NULL,
  -- DEFAULT 'public' is deliberate: pre-existing/unknown provenance is
  -- unverified, never proof. The authenticated route writes 'account'
  -- explicitly, and no client can set this column.
  source       ENUM('account','public') NOT NULL DEFAULT 'public',
  status       ENUM('pending','completed') NOT NULL DEFAULT 'pending',
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  handled_at   TIMESTAMP    NULL DEFAULT NULL,
  handled_by   INT UNSIGNED DEFAULT NULL,
  PRIMARY KEY (id),
  KEY idx_privacy_requests_status (status),
  KEY idx_privacy_requests_user (user_id),
  CONSTRAINT fk_privacy_requests_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_privacy_requests_handler FOREIGN KEY (handled_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The daily app discussion that runs beside the live (plan26-9 §3.3). One
-- row per Asia/Jerusalem calendar day (episode_date), never a UTC day — the
-- "today" it is matched against is computed in utils/jerusalemTime.js and
-- passed as a parameter, never CURDATE(). poll_options is a JSON array of
-- 2..4 strings, or NULL together with poll_question for "no poll today".
CREATE TABLE IF NOT EXISTS live_episodes (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  episode_date     DATE         NOT NULL,
  topic            VARCHAR(200) DEFAULT NULL,
  episode_question VARCHAR(255) DEFAULT NULL,
  poll_question    VARCHAR(255) DEFAULT NULL,
  poll_options     JSON         DEFAULT NULL,
  -- The broadcast itself (ADR-0008): ONE YouTube video's own link — never
  -- the channel's /live, which moves on to the next stream — so the same
  -- URL keeps playing the recording once the live ends. The share image is
  -- optional; its Cloudinary public_id is kept to delete it when replaced.
  video_url             VARCHAR(300) DEFAULT NULL,
  share_image_url       VARCHAR(500) DEFAULT NULL,
  share_image_public_id VARCHAR(255) DEFAULT NULL,
  created_by       INT UNSIGNED DEFAULT NULL,
  created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_live_episodes_date (episode_date),
  CONSTRAINT fk_live_episodes_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One vote per account per episode, enforced by uq_live_poll_vote rather
-- than a read-then-write check in the service (which two concurrent requests
-- could both pass). Deleting an account deletes its votes (privacy), and
-- deleting an episode deletes its votes with it.
CREATE TABLE IF NOT EXISTS live_poll_votes (
  id           INT UNSIGNED     NOT NULL AUTO_INCREMENT,
  episode_id   INT UNSIGNED     NOT NULL,
  user_id      INT UNSIGNED     NOT NULL,
  option_index TINYINT UNSIGNED NOT NULL,
  created_at   TIMESTAMP        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_live_poll_vote (episode_id, user_id),
  KEY idx_live_poll_votes_user (user_id),
  CONSTRAINT fk_live_poll_votes_episode FOREIGN KEY (episode_id) REFERENCES live_episodes(id) ON DELETE CASCADE,
  CONSTRAINT fk_live_poll_votes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- «ألبومات الأعراس» (ADR-0009، توسعةً لـADR-0008): الألبوم صفّ مستقل لكل
-- مناسبة — ألبوم افتراضي واحد يُنشأ عند أول رفع، والجدول يسمح بأكثر من
-- ألبوم (الحنّة، العرس…) بلا ترحيل جديد. لا سقف لعدد الصور (قرار المالك
-- 2026-10)؛ الحماية الوحيدة تقنية: دفعة توقيع ٢٠ صورة في الطلب الواحد.
--
-- والألبوم صار له وجهان (2026-10): ألبوم مناسبة (`event_id`)، وألبوم باسم
-- العريس بلا مناسبة (`event_id` = NULL): `person_id` صاحبه من `people`،
-- و`town` بلدته. «مناسبة أو شخص» قاعدة يفرضها الكود لا القاعدة — كل ألبوم
-- بلا مناسبة يحمل `person_id`، و`town` إلزامية لأدمن بلدة.
CREATE TABLE IF NOT EXISTS event_albums (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id     INT UNSIGNED DEFAULT NULL,
  person_id    INT UNSIGNED DEFAULT NULL,
  town         VARCHAR(100) DEFAULT NULL,
  title        VARCHAR(200) NOT NULL,
  description  TEXT         DEFAULT NULL,
  is_published TINYINT(1)   NOT NULL DEFAULT 1,
  created_by   INT UNSIGNED DEFAULT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_event_albums_event (event_id),
  KEY idx_event_albums_person (person_id),
  KEY idx_event_albums_published (is_published),
  CONSTRAINT fk_event_albums_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_albums_person FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE SET NULL,
  CONSTRAINT fk_event_albums_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The file lives on Cloudinary; this row is what the product shows.
-- public_id is unique because it was generated and signed by the server for
-- exactly one upload. album_id is the grouping; caption is the photo's own
-- searchable name; caption_key is nameKey(caption) so «فاطمه» meets
-- «فاطمة». status hides a photo without deleting it (reports, takedown),
-- position orders the album, and is_cover marks the album's single cover.
-- event_id is nullable because the album itself may have no event (an
-- honoree album); the photo's own event_id mirrors its album's.
CREATE TABLE IF NOT EXISTS event_photos (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id     INT UNSIGNED DEFAULT NULL,
  album_id     INT UNSIGNED DEFAULT NULL,
  public_id    VARCHAR(255) NOT NULL,
  image_url    VARCHAR(500) NOT NULL,
  width        INT UNSIGNED DEFAULT NULL,
  height       INT UNSIGNED DEFAULT NULL,
  caption      VARCHAR(200) DEFAULT NULL,
  caption_key  VARCHAR(200) DEFAULT NULL,
  position     INT          NOT NULL DEFAULT 0,
  status       ENUM('approved','hidden') NOT NULL DEFAULT 'approved',
  is_cover     TINYINT(1)   NOT NULL DEFAULT 0,
  source       ENUM('upload','facebook_page','facebook_url') NOT NULL DEFAULT 'upload',
  source_url   VARCHAR(500) DEFAULT NULL,
  uploaded_by  INT UNSIGNED DEFAULT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_event_photos_public_id (public_id),
  KEY idx_event_photos_event (event_id),
  KEY idx_event_photos_album (album_id, status, position),
  KEY idx_event_photos_caption (caption_key),
  CONSTRAINT fk_event_photos_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_photos_album FOREIGN KEY (album_id) REFERENCES event_albums(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_photos_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- فيديوهات الألبوم (T-09): الرابط خارجي — لا رفع ولا تخزين لبايتات، ولا
-- Cloudinary هنا. `provider`/`video_key`/`thumb_url` مشتقّة من
-- `normaliseVideoLink` في storyStudio.service.js وقت الإضافة، لا من العميل.
-- `status` يُخفي الفيديو بلا حذف صفّه (كالوسم والبلاغ)، و`position` ترتيبه
-- داخل ألبومه وحده. `event_id` ينسخ `event_albums.event_id` وقت الكتابة،
-- فيسقط الفيديو بسقوط مناسبتها أو ألبومها. والرابط نفسه لا يتكرّر في الألبوم
-- الواحد — مفتاح فريد على أول ١٩١ حرفاً منه، حدّ فهرس utf8mb4.
CREATE TABLE IF NOT EXISTS event_videos (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  album_id     INT UNSIGNED NOT NULL,
  event_id     INT UNSIGNED DEFAULT NULL,
  provider     ENUM('youtube','tiktok','facebook','instagram','website') NOT NULL,
  external_url VARCHAR(500) NOT NULL,
  video_key    VARCHAR(64)  DEFAULT NULL,
  title        VARCHAR(200) DEFAULT NULL,
  thumb_url    VARCHAR(500) DEFAULT NULL,
  position     INT          NOT NULL DEFAULT 0,
  status       ENUM('approved','hidden') NOT NULL DEFAULT 'approved',
  created_by   INT UNSIGNED DEFAULT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_event_videos_album_url (album_id, external_url(191)),
  KEY idx_event_videos_album (album_id, status, position),
  KEY idx_event_videos_event (event_id),
  CONSTRAINT fk_event_videos_album FOREIGN KEY (album_id) REFERENCES event_albums(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_videos_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_videos_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- «بطاقة الدعوة» التي يصمّمها صاحب المناسبة (المواصفة #156، المرحلة ٣ —
-- تذكرة #180). الصفّ يحفظ **اختيارات التصميم** لا الصورة وحدها: القالب
-- (`template_key`) والخط (`font_key`) واللون (`color`) والمقاس (`size`) هي ما
-- يُعاد به الرسم لاحقاً، و`image_url` هو الناتج المخزَّن (Cloudinary أو
-- `/uploads/…`). القالب والخط والمقاس قوائم مغلقة في الكود
-- (`cardStudio.service.js`) — لا FK هنا، كما أن `occasion_type_fields.field_key`
-- ليس FK إلى `OCCASION_FIELDS`.
--
-- `photo_url` هي الصورة التي رُسمت **على** البطاقة (ملصق المناسبة أو صورة
-- رفعها صاحبها)، وNULL تعني «بطاقة نصّية بلا صورة» — وهي حالة مشروعة لا خطأ.
--
-- **بطاقة أساسية واحدة على الأكثر لكل مناسبة** قاعدة يفرضها الكود
-- (`eventCards.service.js` يمسح البقية في المعاملة نفسها) لا القاعدة: MySQL 8
-- لا يعرف فهرساً فريداً جزئياً، و`is_primary` عمود منطقي لا مفتاح فريد.
CREATE TABLE IF NOT EXISTS event_cards (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id     INT UNSIGNED NOT NULL,
  template_key VARCHAR(40)  NOT NULL,
  font_key     VARCHAR(40)  NOT NULL,
  color        VARCHAR(20)  NOT NULL,
  size         ENUM('story','portrait','square','a4') NOT NULL,
  photo_url    TEXT         DEFAULT NULL,
  image_url    TEXT         NOT NULL,
  is_primary   TINYINT(1)   NOT NULL DEFAULT 0,
  created_by   INT UNSIGNED DEFAULT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  -- القائمة والبطاقة الأساسية كلتاهما تقرأ بـ(event_id) ثم تفرز/تقطعه،
  -- فيقع الاختيار على الفهرس نفسه بلا مسح لبطاقات مناسبة أخرى.
  KEY idx_event_cards_event (event_id, is_primary),
  CONSTRAINT fk_event_cards_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_cards_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The user tags HIMSELF (user_id = requested_by, name comes from the
-- account, never from the request body) and an admin approves it. An admin
-- may also add a name for someone without an account (user_id NULL). The
-- UNIQUE key allows many NULL-user rows, while one account gets exactly one
-- tag per photo. Rejection keeps the row as an audit trail; withdrawal
-- deletes it, which is what makes consent revocable.
CREATE TABLE IF NOT EXISTS photo_tags (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  photo_id     INT UNSIGNED NOT NULL,
  user_id      INT UNSIGNED DEFAULT NULL,
  name         VARCHAR(150) NOT NULL,
  name_key     VARCHAR(150) NOT NULL,
  -- الشخص الذي يسمّيه الوسم (ADR-0011). `name_key` يبقى للبحث والمقارنة،
  -- و`person_id` هو الهوية التي تُجمع تحتها الصور.
  person_id    INT UNSIGNED DEFAULT NULL,
  -- ما يكتبه الطالب مع طلبه (T-06): وصفه لنفسه في الصورة، ووصفه المقترح
  -- للصورة (ينسخه الأدمن على `event_photos.caption` عند الاعتماد إن أراد)،
  -- ولحظة تأكيده أن الرقم شخصي — إقرار يُسجَّل، لا نصّ يُصدَّق.
  self_description   VARCHAR(200) DEFAULT NULL,
  caption_suggestion VARCHAR(200) DEFAULT NULL,
  phone_confirmed_at DATETIME     DEFAULT NULL,
  status       ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  requested_by INT UNSIGNED DEFAULT NULL,
  moderated_by INT UNSIGNED DEFAULT NULL,
  moderated_at DATETIME     DEFAULT NULL,
  created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_photo_tags_user (photo_id, user_id),
  KEY idx_photo_tags_photo (photo_id, status),
  KEY idx_photo_tags_name (name_key, status),
  KEY idx_photo_tags_person (person_id, status),
  CONSTRAINT fk_photo_tags_person FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE SET NULL,
  CONSTRAINT fk_photo_tags_photo FOREIGN KEY (photo_id) REFERENCES event_photos(id) ON DELETE CASCADE,
  CONSTRAINT fk_photo_tags_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_photo_tags_requester FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_photo_tags_moderator FOREIGN KEY (moderated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One report per (photo, user), same UNIQUE-key pattern as
-- congratulation_reports. Photos are not deleted by reports: the row is
-- hidden at PHOTO_REPORT_HIDE_THRESHOLD and a human re-shows or removes it.
-- 'privacy' is the path for «أنا في الصورة وأطلب إزالتها».
CREATE TABLE IF NOT EXISTS photo_reports (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  photo_id    INT UNSIGNED NOT NULL,
  user_id     INT UNSIGNED NOT NULL,
  reason      ENUM('privacy','inappropriate','wrong_event','other') NOT NULL,
  note        VARCHAR(300) DEFAULT NULL,
  status      ENUM('open','resolved','dismissed') NOT NULL DEFAULT 'open',
  resolved_by INT UNSIGNED DEFAULT NULL,
  resolved_at DATETIME     DEFAULT NULL,
  created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_photo_reports_user (photo_id, user_id),
  KEY idx_photo_reports_status (status, created_at),
  CONSTRAINT fk_photo_reports_photo FOREIGN KEY (photo_id) REFERENCES event_photos(id) ON DELETE CASCADE,
  CONSTRAINT fk_photo_reports_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_photo_reports_resolver FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
