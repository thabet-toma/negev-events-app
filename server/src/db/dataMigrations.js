'use strict';

/**
 * Explicit data/schema migrations that schema.sql cannot express — it only
 * ever runs CREATE TABLE IF NOT EXISTS, so ALTERs and one-off UPDATEs live
 * here instead. Applied in order, once, after schema.sql, by migrate.js.
 *
 * Every step's run() must be safe to execute on every `npm run db:migrate`,
 * including against a database that already has the change applied. Add new
 * steps by appending to `steps` — never edit or remove a past one.
 */

const logger = require('../utils/logger');
const { SEED_REGION, SEED_TOWNS, VILLAGES_TOWN, REACTION_TYPES, OCCASION_FIELDS, DEFAULT_POSTER } = require('../constants');

// The two pre-towns-table steps below read the town list/centres they were
// written against. Those values now live only as seed data (towns moved into
// the `towns` table, see create-regions-and-towns-2026-09), so they are
// derived from it here — same names, same order, same coordinates as the
// constants these steps originally used.
const TOWNS = SEED_TOWNS.map(town => town.name);
const TOWN_COORDINATES = Object.fromEntries(
  SEED_TOWNS
    .filter(town => town.latitude !== null)
    .map(town => [town.name, { lat: town.latitude, lng: town.longitude }])
);

async function columnExists(connection, table, column) {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows[0].cnt > 0;
}

/** Whether a column accepts NULL — the guard for a past-safe `MODIFY ... NULL`. */
async function columnIsNullable(connection, table, column) {
  const [rows] = await connection.execute(
    `SELECT IS_NULLABLE FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, column]
  );
  return rows.length > 0 && rows[0].IS_NULLABLE === 'YES';
}

async function indexExists(connection, table, indexName) {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS cnt FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, indexName]
  );
  return rows[0].cnt > 0;
}

async function constraintExists(connection, table, constraintName) {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS cnt FROM information_schema.TABLE_CONSTRAINTS
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?`,
    [table, constraintName]
  );
  return rows[0].cnt > 0;
}

async function tableExists(connection, table) {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS cnt FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [table]
  );
  return rows[0].cnt > 0;
}

/**
 * Builds the full occasion_type_fields row set for a seed type from
 * OCCASION_FIELDS (so position/order and default labels stay in one place),
 * applying only the per-type overrides that differ from the sensible
 * default (visible, not required unless core).
 */
function buildSeedFields(overrides) {
  return OCCASION_FIELDS.map((field, index) => {
    const override = overrides[field.key] || {};
    return {
      field_key: field.key,
      label: override.label || field.label,
      is_visible: 'is_visible' in override ? override.is_visible : 1,
      is_required: 'is_required' in override ? override.is_required : (field.core ? 1 : 0),
      position: index + 1
    };
  });
}

// Colours come from the design system, not from a generic palette: the type
// colour is what makes the occasion readable before a letter of it is —
// mourning slate for عزا, a celebration gold for عرس, and the sky family
// for the rest. Every one clears 4.5:1 against white text, since that is
// exactly where these are used (badges, chips, card accents).
// The five occasion types the platform ships with. Only used by this
// migration step (data, not logic) — nothing outside db/ may branch on a
// type's name like this.
const OCCASION_TYPE_SEEDS = [
  {
    name: 'عرس',
    tone: 'festive',
    legacy_client_supported: 1,
    default_poster_url: DEFAULT_POSTER,
    icon: '💍',
    color: '#8f6a20',
    position: 1,
    creates_collision: 1,
    warns_others: 1,
    premoderate_messages: 0,
    show_congratulations_count: 1,
    show_followers_count: 1,
    show_views_count: 1,
    congratulations_label: 'تبريكات',
    default_badge_title: 'مبارك الفرح',
    reactions: REACTION_TYPES,
    fields: buildSeedFields({
      honorees: { label: 'العريس/العروس' },
      secondary_location_name: { is_visible: 0 },
      event_end_date: { is_visible: 0 }
    })
  },
  {
    name: 'عزا',
    tone: 'solemn',
    legacy_client_supported: 0,
    default_poster_url: null,
    icon: '🕊️',
    color: '#475569',
    position: 2,
    creates_collision: 0,
    warns_others: 1,
    premoderate_messages: 1,
    show_congratulations_count: 1,
    show_followers_count: 0,
    show_views_count: 0,
    congratulations_label: 'تعازي',
    default_badge_title: null,
    reactions: [],
    fields: buildSeedFields({
      honorees: { label: 'المتوفَّى' },
      event_end_date: { is_visible: 1, is_required: 1 },
      secondary_location_name: { is_visible: 1, label: 'مكان إضافي (مثل بيت عزاء النساء)' },
      youth_party_date: { is_visible: 0 },
      dinner_time: { is_visible: 0 },
      audio_url: { is_visible: 0 },
      audio_title: { is_visible: 0 },
      poster_url: { is_visible: 1, is_required: 0 },
      artist_name: { is_visible: 0 },
      artist_image_url: { is_visible: 0 }
    })
  },
  {
    name: 'خطوبة',
    tone: 'festive',
    legacy_client_supported: 0,
    default_poster_url: DEFAULT_POSTER,
    icon: '💐',
    color: '#0369a1',
    position: 3,
    creates_collision: 1,
    warns_others: 1,
    premoderate_messages: 0,
    show_congratulations_count: 1,
    show_followers_count: 1,
    show_views_count: 1,
    congratulations_label: 'تبريكات',
    default_badge_title: 'مبارك الخطوبة',
    reactions: REACTION_TYPES,
    fields: buildSeedFields({
      honorees: { label: 'العريس/العروس' },
      secondary_location_name: { is_visible: 0 },
      event_end_date: { is_visible: 0 },
      youth_party_date: { is_visible: 0 }
    })
  },
  {
    name: 'نجاح',
    tone: 'festive',
    legacy_client_supported: 0,
    default_poster_url: DEFAULT_POSTER,
    icon: '🎓',
    color: '#0e7490',
    position: 4,
    creates_collision: 0,
    warns_others: 1,
    premoderate_messages: 0,
    show_congratulations_count: 1,
    show_followers_count: 1,
    show_views_count: 1,
    congratulations_label: 'تبريكات',
    default_badge_title: 'مبارك النجاح',
    reactions: REACTION_TYPES,
    fields: buildSeedFields({
      honorees: { label: 'الناجح' },
      secondary_location_name: { is_visible: 0 },
      event_end_date: { is_visible: 0 },
      youth_party_date: { is_visible: 0 },
      artist_name: { is_visible: 0 },
      artist_image_url: { is_visible: 0 }
    })
  },
  {
    name: 'حج وعمرة',
    tone: 'festive',
    legacy_client_supported: 0,
    default_poster_url: DEFAULT_POSTER,
    icon: '🕋',
    color: '#155e75',
    position: 5,
    creates_collision: 0,
    warns_others: 1,
    premoderate_messages: 0,
    show_congratulations_count: 1,
    show_followers_count: 1,
    show_views_count: 1,
    congratulations_label: 'تبريكات',
    default_badge_title: 'حج مبرور وذنب مغفور',
    reactions: REACTION_TYPES,
    fields: buildSeedFields({
      honorees: { label: 'الحاج/المعتمر' },
      event_date: { label: 'تاريخ الاستقبال' },
      secondary_location_name: { is_visible: 0 },
      event_end_date: { is_visible: 0 },
      youth_party_date: { is_visible: 0 },
      artist_name: { is_visible: 0 },
      artist_image_url: { is_visible: 0 }
    })
  }
];

// Coordinates as they were stored before the fix below. Kept here (not in
// constants.js, which now only holds the corrected values) purely as the
// "old value" side of the migration's WHERE clause.
const OLD_TOWN_COORDINATES = {
  'رهط': { lat: 31.3925, lng: 34.7554 },
  'اللقية': { lat: 31.3260, lng: 34.8720 },
  'تل السبع': { lat: 31.2483, lng: 34.8431 },
  'حورة': { lat: 31.2858, lng: 34.9312 },
  'شقيب السلام': { lat: 31.2062, lng: 34.8210 },
  'عرعرة النقب': { lat: 31.1890, lng: 35.0120 },
  'كسيفة': { lat: 31.2980, lng: 35.0310 },
  'القرى والتجمعات': { lat: 31.2600, lng: 34.8800 }
};

const steps = [
  {
    name: 'fix-town-coordinates-2026-08',
    async run(connection) {
      let totalAffected = 0;

      for (const [town, oldCoords] of Object.entries(OLD_TOWN_COORDINATES)) {
        // 'القرى والتجمعات' has no entry in the corrected map on purpose —
        // rows still carrying its old placeholder pin lose the pin instead.
        const newCoords = TOWN_COORDINATES[town] || null;

        const [result] = await connection.execute(
          `UPDATE events SET latitude = ?, longitude = ?
            WHERE town = ? AND latitude = ? AND longitude = ?`,
          [
            newCoords ? newCoords.lat : null,
            newCoords ? newCoords.lng : null,
            town,
            oldCoords.lat,
            oldCoords.lng
          ]
        );
        totalAffected += result.affectedRows;
      }

      logger.info(`[migrations] fix-town-coordinates-2026-08: ${totalAffected} row(s) updated.`);
    }
  },
  {
    name: 'add-occasion-type-columns-to-events-2026-08',
    async run(connection) {
      if (!(await columnExists(connection, 'events', 'occasion_type_id'))) {
        await connection.execute(
          'ALTER TABLE events ADD COLUMN occasion_type_id INT UNSIGNED DEFAULT NULL AFTER family_clan'
        );
      }
      if (!(await columnExists(connection, 'events', 'secondary_location_name'))) {
        await connection.execute(
          'ALTER TABLE events ADD COLUMN secondary_location_name TEXT DEFAULT NULL AFTER location_name'
        );
      }
      if (!(await columnExists(connection, 'events', 'event_end_date'))) {
        await connection.execute(
          'ALTER TABLE events ADD COLUMN event_end_date DATE DEFAULT NULL AFTER event_date'
        );
      }
      if (!(await indexExists(connection, 'events', 'idx_events_occasion_type'))) {
        await connection.execute('ALTER TABLE events ADD INDEX idx_events_occasion_type (occasion_type_id)');
      }
      if (!(await constraintExists(connection, 'events', 'fk_events_occasion_type'))) {
        await connection.execute(
          `ALTER TABLE events ADD CONSTRAINT fk_events_occasion_type
             FOREIGN KEY (occasion_type_id) REFERENCES occasion_types(id) ON DELETE RESTRICT`
        );
      }
      logger.info('[migrations] add-occasion-type-columns-to-events-2026-08: ensured columns, index and FK.');
    }
  },
  {
    name: 'seed-occasion-types-2026-08',
    async run(connection) {
      let created = 0;

      for (const seed of OCCASION_TYPE_SEEDS) {
        const [existingRows] = await connection.execute(
          'SELECT id FROM occasion_types WHERE name = ?',
          [seed.name]
        );
        // Never touch a type that already exists — an admin may have edited
        // it on purpose, and re-running the migration must not clobber that.
        if (existingRows.length) continue;

        const [result] = await connection.execute(
          `INSERT INTO occasion_types
             (name, icon, color, position, is_active, creates_collision, warns_others,
              premoderate_messages, show_congratulations_count, show_followers_count,
              show_views_count, congratulations_label, default_badge_title, default_poster_url,
              legacy_client_supported, tone)
           VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            seed.name, seed.icon, seed.color, seed.position,
            seed.creates_collision, seed.warns_others, seed.premoderate_messages,
            seed.show_congratulations_count, seed.show_followers_count, seed.show_views_count,
            seed.congratulations_label, seed.default_badge_title, seed.default_poster_url,
            seed.legacy_client_supported, seed.tone
          ]
        );
        const typeId = result.insertId;

        for (const field of seed.fields) {
          await connection.execute(
            `INSERT INTO occasion_type_fields (occasion_type_id, field_key, label, is_visible, is_required, position)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [typeId, field.field_key, field.label, field.is_visible, field.is_required, field.position]
          );
        }

        for (const reactionType of seed.reactions) {
          await connection.execute(
            'INSERT INTO occasion_type_reactions (occasion_type_id, reaction_type) VALUES (?, ?)',
            [typeId, reactionType]
          );
        }

        created += 1;
      }

      logger.info(`[migrations] seed-occasion-types-2026-08: ${created} type(s) created.`);
    }
  },
  {
    // A stock wedding photo on a death notice is the same harm as a wedding
    // word on one, so the default image belongs to the occasion type, not to
    // the platform. Adding the column and completing the seed happen together
    // here: the backfill is the column's own arrival, so it runs exactly once
    // and a later admin who deliberately clears a poster is never overruled.
    name: 'add-occasion-type-default-poster-2026-08',
    async run(connection) {
      if (await columnExists(connection, 'occasion_types', 'default_poster_url')) {
        logger.info('[migrations] add-occasion-type-default-poster-2026-08: already present.');
        return;
      }

      await connection.query('ALTER TABLE occasion_types ADD COLUMN default_poster_url TEXT DEFAULT NULL');

      let filled = 0;
      for (const seed of OCCASION_TYPE_SEEDS) {
        if (!seed.default_poster_url) continue;
        const [result] = await connection.execute(
          'UPDATE occasion_types SET default_poster_url = ? WHERE name = ? AND default_poster_url IS NULL',
          [seed.default_poster_url, seed.name]
        );
        filled += result.affectedRows;
      }
      logger.info(`[migrations] add-occasion-type-default-poster-2026-08: column added, ${filled} seeded type(s) filled.`);
    }
  },
  {
    name: 'backfill-events-occasion-type-2026-08',
    async run(connection) {
      // Every row that predates occasion types is a wedding — no exceptions,
      // no guessing. New rows always carry an explicit type going forward.
      const [weddingRows] = await connection.execute(
        "SELECT id FROM occasion_types WHERE name = 'عرس' LIMIT 1"
      );
      if (!weddingRows.length) {
        logger.warn('[migrations] backfill-events-occasion-type-2026-08: عرس type missing — skipped.');
        return;
      }

      const [result] = await connection.execute(
        'UPDATE events SET occasion_type_id = ? WHERE occasion_type_id IS NULL',
        [weddingRows[0].id]
      );
      logger.info(`[migrations] backfill-events-occasion-type-2026-08: ${result.affectedRows} row(s) backfilled.`);
    }
  },
  {
    name: 'backfill-event-honorees-2026-08',
    async run(connection) {
      const [result] = await connection.execute(
        `INSERT INTO event_honorees (event_id, name, role, position)
         SELECT e.id, e.groom_name, 'العريس/العروس', 0
           FROM events e
          WHERE NOT EXISTS (SELECT 1 FROM event_honorees eh WHERE eh.event_id = e.id)`
      );
      logger.info(`[migrations] backfill-event-honorees-2026-08: ${result.affectedRows} row(s) backfilled.`);
    }
  },
  {
    // Which occasion types a published APK can render is a fact about that
    // APK, not about display order. Deriving it from `position` — which a
    // super_admin reorders on purpose — meant that moving عزا to the top
    // would silently start feeding funerals to every phone that renders them
    // as "زفاف العريس", the exact harm this filter exists to prevent. So it
    // gets its own column, defaulting to 0: a newly created type is by
    // definition not understood by an already-published client, which is
    // precisely what the panel's standing notice tells the admin.
    name: 'add-occasion-type-legacy-support-flag-2026-08',
    async run(connection) {
      if (await columnExists(connection, 'occasion_types', 'legacy_client_supported')) {
        logger.info('[migrations] add-occasion-type-legacy-support-flag-2026-08: already present.');
        return;
      }

      await connection.query(
        'ALTER TABLE occasion_types ADD COLUMN legacy_client_supported TINYINT(1) NOT NULL DEFAULT 0'
      );

      let marked = 0;
      for (const seed of OCCASION_TYPE_SEEDS) {
        if (!seed.legacy_client_supported) continue;
        const [result] = await connection.execute(
          'UPDATE occasion_types SET legacy_client_supported = 1 WHERE name = ?',
          [seed.name]
        );
        marked += result.affectedRows;
      }
      logger.info(`[migrations] add-occasion-type-legacy-support-flag-2026-08: column added, ${marked} type(s) marked.`);
    }
  },
  {
    // النغمة عرضٌ لا منطق، لكنها كانت تُستنتج في الواجهة من تسمية التبريكات —
    // فإعادةُ تسميةٍ من اللوحة كانت تقلب بطاقة النعي إلى بطاقة فرح بصمت.
    name: 'add-occasion-type-tone-2026-08',
    async run(connection) {
      if (await columnExists(connection, 'occasion_types', 'tone')) {
        logger.info('[migrations] add-occasion-type-tone-2026-08: already present.');
        return;
      }

      await connection.query(
        "ALTER TABLE occasion_types ADD COLUMN tone VARCHAR(20) NOT NULL DEFAULT 'festive'"
      );

      let marked = 0;
      for (const seed of OCCASION_TYPE_SEEDS) {
        if (seed.tone === 'festive') continue;
        const [result] = await connection.execute(
          'UPDATE occasion_types SET tone = ? WHERE name = ?',
          [seed.tone, seed.name]
        );
        marked += result.affectedRows;
      }
      logger.info(`[migrations] add-occasion-type-tone-2026-08: column added, ${marked} type(s) marked solemn.`);
    }
  },
  {
    // schema.sql already carries this table's CREATE TABLE IF NOT EXISTS, so
    // on a fresh install this step always no-ops — kept anyway as the guarded
    // step every other schema addition in this file gets, and as the one
    // place that documents when the table arrived for an existing database.
    name: 'create-event-amendments-table-2026-08',
    async run(connection) {
      if (await tableExists(connection, 'event_amendments')) {
        logger.info('[migrations] create-event-amendments-table-2026-08: already present.');
        return;
      }

      await connection.query(`
        CREATE TABLE event_amendments (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      logger.info('[migrations] create-event-amendments-table-2026-08: table created.');
    }
  },
  {
    // Additive only, per #20 step 5: sender_name/badge_title/message are
    // untouched — an already-published APK still reads them. status defaults
    // to 'approved' so every existing row stays visible; only a fresh insert
    // on a premoderated type ever lands on 'pending'.
    name: 'add-congratulation-moderation-columns-2026-08',
    async run(connection) {
      if (!(await columnExists(connection, 'congratulations', 'status'))) {
        await connection.query(
          "ALTER TABLE congratulations ADD COLUMN status ENUM('pending','approved','hidden') NOT NULL DEFAULT 'approved' AFTER sticker_url"
        );
      }
      if (!(await columnExists(connection, 'congratulations', 'user_id'))) {
        await connection.query(
          'ALTER TABLE congratulations ADD COLUMN user_id INT UNSIGNED DEFAULT NULL AFTER status'
        );
      }
      if (!(await columnExists(connection, 'congratulations', 'reports_count'))) {
        await connection.query(
          'ALTER TABLE congratulations ADD COLUMN reports_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER user_id'
        );
      }
      if (!(await columnExists(connection, 'congratulations', 'moderated_by'))) {
        await connection.query(
          'ALTER TABLE congratulations ADD COLUMN moderated_by INT UNSIGNED DEFAULT NULL AFTER reports_count'
        );
      }
      if (!(await columnExists(connection, 'congratulations', 'moderated_at'))) {
        await connection.query(
          'ALTER TABLE congratulations ADD COLUMN moderated_at TIMESTAMP NULL DEFAULT NULL AFTER moderated_by'
        );
      }
      if (!(await indexExists(connection, 'congratulations', 'idx_congrats_status'))) {
        await connection.query('ALTER TABLE congratulations ADD INDEX idx_congrats_status (status)');
      }
      if (!(await constraintExists(connection, 'congratulations', 'fk_congrats_user'))) {
        await connection.query(
          `ALTER TABLE congratulations ADD CONSTRAINT fk_congrats_user
             FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL`
        );
      }
      if (!(await constraintExists(connection, 'congratulations', 'fk_congrats_moderator'))) {
        await connection.query(
          `ALTER TABLE congratulations ADD CONSTRAINT fk_congrats_moderator
             FOREIGN KEY (moderated_by) REFERENCES users(id) ON DELETE SET NULL`
        );
      }
      logger.info('[migrations] add-congratulation-moderation-columns-2026-08: ensured columns, index and FKs.');
    }
  },
  {
    // schema.sql already carries this table's CREATE TABLE IF NOT EXISTS, so
    // on a fresh install this step always no-ops — same guarded pattern as
    // create-event-amendments-table-2026-08 above.
    name: 'create-congratulation-reports-table-2026-08',
    async run(connection) {
      if (await tableExists(connection, 'congratulation_reports')) {
        logger.info('[migrations] create-congratulation-reports-table-2026-08: already present.');
        return;
      }

      await connection.query(`
        CREATE TABLE congratulation_reports (
          id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
          congratulation_id INT UNSIGNED NOT NULL,
          user_id           INT UNSIGNED NOT NULL,
          created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          UNIQUE KEY uq_congrats_reports (congratulation_id, user_id),
          KEY idx_congrats_reports_congrats (congratulation_id),
          CONSTRAINT fk_congrats_reports_congrats FOREIGN KEY (congratulation_id) REFERENCES congratulations(id) ON DELETE CASCADE,
          CONSTRAINT fk_congrats_reports_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      logger.info('[migrations] create-congratulation-reports-table-2026-08: table created.');
    }
  },
  {
    // schema.sql already carries this table's CREATE TABLE IF NOT EXISTS, so
    // on a fresh install this step always no-ops — same guarded pattern as
    // every table addition above.
    name: 'create-event-reminders-table-2026-08',
    async run(connection) {
      if (await tableExists(connection, 'event_reminders')) {
        logger.info('[migrations] create-event-reminders-table-2026-08: already present.');
        return;
      }

      await connection.query(`
        CREATE TABLE event_reminders (
          id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
          user_id    INT UNSIGNED NOT NULL,
          event_id   INT UNSIGNED NOT NULL,
          created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          UNIQUE KEY uq_event_reminders (user_id, event_id),
          KEY idx_event_reminders_event (event_id),
          CONSTRAINT fk_event_reminders_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          CONSTRAINT fk_event_reminders_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      logger.info('[migrations] create-event-reminders-table-2026-08: table created.');
    }
  },
  {
    name: 'create-event-announcements-table-2026-08',
    async run(connection) {
      if (await tableExists(connection, 'event_announcements')) {
        logger.info('[migrations] create-event-announcements-table-2026-08: already present.');
        return;
      }

      await connection.query(`
        CREATE TABLE event_announcements (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      logger.info('[migrations] create-event-announcements-table-2026-08: table created.');
    }
  },
  {
    name: 'create-notifications-table-2026-08',
    async run(connection) {
      if (await tableExists(connection, 'notifications')) {
        logger.info('[migrations] create-notifications-table-2026-08: already present.');
        return;
      }

      await connection.query(`
        CREATE TABLE notifications (
          id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
          user_id      INT UNSIGNED NOT NULL,
          event_id     INT UNSIGNED DEFAULT NULL,
          type         VARCHAR(40)  NOT NULL,
          title        VARCHAR(200) NOT NULL,
          body         TEXT         NOT NULL,
          is_read      TINYINT(1)   NOT NULL DEFAULT 0,
          created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
          delivered_at TIMESTAMP    NULL DEFAULT NULL,
          PRIMARY KEY (id),
          KEY idx_notifications_user (user_id),
          KEY idx_notifications_user_read (user_id, is_read),
          CONSTRAINT fk_notifications_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          CONSTRAINT fk_notifications_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      logger.info('[migrations] create-notifications-table-2026-08: table created.');
    }
  },
  {
    // Additive only (#20 step 8): title/clan/town/image/is_live/event_id are
    // untouched, so an already-published client reading GET /api/stories
    // keeps working unmodified.
    name: 'add-story-ad-columns-2026-08',
    async run(connection) {
      if (!(await columnExists(connection, 'stories', 'expires_at'))) {
        await connection.query('ALTER TABLE stories ADD COLUMN expires_at DATETIME DEFAULT NULL');
      }
      if (!(await columnExists(connection, 'stories', 'advertiser_name'))) {
        await connection.query('ALTER TABLE stories ADD COLUMN advertiser_name VARCHAR(150) DEFAULT NULL');
      }
      if (!(await columnExists(connection, 'stories', 'is_ad'))) {
        await connection.query('ALTER TABLE stories ADD COLUMN is_ad TINYINT(1) NOT NULL DEFAULT 0');
      }
      if (!(await columnExists(connection, 'stories', 'target_url'))) {
        await connection.query('ALTER TABLE stories ADD COLUMN target_url TEXT DEFAULT NULL');
      }
      if (!(await columnExists(connection, 'stories', 'slide_duration_seconds'))) {
        await connection.query('ALTER TABLE stories ADD COLUMN slide_duration_seconds INT UNSIGNED NOT NULL DEFAULT 5');
      }
      if (!(await indexExists(connection, 'stories', 'idx_stories_expires'))) {
        await connection.query('ALTER TABLE stories ADD INDEX idx_stories_expires (expires_at)');
      }
      logger.info('[migrations] add-story-ad-columns-2026-08: ensured columns and index.');
    }
  },
  {
    // schema.sql already carries this table's CREATE TABLE IF NOT EXISTS, so
    // on a fresh install this step always no-ops — same guarded pattern as
    // every table addition above. See schema.sql for why viewer_key (a
    // STORED generated column) is what the UNIQUE key is built on, not a
    // raw (user_id, device_id) pair.
    name: 'create-story-views-table-2026-08',
    async run(connection) {
      if (await tableExists(connection, 'story_views')) {
        logger.info('[migrations] create-story-views-table-2026-08: already present.');
        return;
      }

      await connection.query(`
        CREATE TABLE story_views (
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      logger.info('[migrations] create-story-views-table-2026-08: table created.');
    }
  },
  {
    name: 'create-story-clicks-table-2026-08',
    async run(connection) {
      if (await tableExists(connection, 'story_clicks')) {
        logger.info('[migrations] create-story-clicks-table-2026-08: already present.');
        return;
      }

      await connection.query(`
        CREATE TABLE story_clicks (
          id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
          story_id   INT UNSIGNED NOT NULL,
          user_id    INT UNSIGNED DEFAULT NULL,
          device_id  VARCHAR(100) DEFAULT NULL,
          created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          KEY idx_story_clicks_story (story_id),
          CONSTRAINT fk_story_clicks_story FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
          CONSTRAINT fk_story_clicks_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      logger.info('[migrations] create-story-clicks-table-2026-08: table created.');
    }
  },
  {
    name: 'create-story-reports-table-2026-08',
    async run(connection) {
      if (await tableExists(connection, 'story_reports')) {
        logger.info('[migrations] create-story-reports-table-2026-08: already present.');
        return;
      }

      await connection.query(`
        CREATE TABLE story_reports (
          id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
          story_id   INT UNSIGNED NOT NULL,
          user_id    INT UNSIGNED NOT NULL,
          created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          UNIQUE KEY uq_story_reports (story_id, user_id),
          KEY idx_story_reports_story (story_id),
          CONSTRAINT fk_story_reports_story FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
          CONSTRAINT fk_story_reports_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      logger.info('[migrations] create-story-reports-table-2026-08: table created.');
    }
  },
  {
    // admin_towns is deliberately separate from users.clan_town — that
    // column is a self-reported profile fact, so making it a permission
    // would turn editing one's own profile into a privilege escalation
    // (services-directory spec, decision #22). Seeding must fire exactly
    // once, the first time this table has no rows at all — NOT gated on
    // "did this step's own CREATE TABLE just run", because schema.sql also
    // carries `CREATE TABLE IF NOT EXISTS admin_towns` (every table added in
    // this change does, per the project's schema.sql-for-fresh-installs +
    // dataMigrations-for-upgrades convention) and migrate.js always applies
    // schema.sql before this file's steps — so by the time this step runs,
    // tableExists() is already true even on the very first migration that
    // ever introduces the table, and a gate on table creation would silently
    // skip seeding forever. Gating on row count instead seeds an existing
    // admin with exactly what they own today on the one run that matters,
    // and never re-seeds afterward once rows exist.
    name: 'create-admin-towns-2026-09',
    async run(connection) {
      if (!(await tableExists(connection, 'admin_towns'))) {
        await connection.query(`
          CREATE TABLE admin_towns (
            id      INT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id INT UNSIGNED NOT NULL,
            town    VARCHAR(100) NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uq_admin_towns (user_id, town),
            CONSTRAINT fk_admin_towns_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      const [[{ cnt }]] = await connection.execute('SELECT COUNT(*) AS cnt FROM admin_towns');
      if (cnt > 0) {
        logger.info(`[migrations] create-admin-towns-2026-09: already present with ${cnt} row(s) — no seeding.`);
        return;
      }

      const [adminRows] = await connection.execute(
        "SELECT id FROM users WHERE role IN ('admin', 'super_admin')"
      );

      let seeded = 0;
      if (adminRows.length) {
        const placeholders = [];
        const values = [];
        for (const admin of adminRows) {
          for (const town of TOWNS) {
            placeholders.push('(?, ?)');
            values.push(admin.id, town);
          }
        }
        const [result] = await connection.execute(
          `INSERT IGNORE INTO admin_towns (user_id, town) VALUES ${placeholders.join(', ')}`,
          values
        );
        seeded = result.affectedRows;
      }

      logger.info(`[migrations] create-admin-towns-2026-09: table ensured, ${seeded} row(s) seeded for ${adminRows.length} existing admin(s).`);
    }
  },
  {
    // The village is a real place, unlike the catch-all bucket it sits
    // under: no rows are seeded here — villages are product-owner data, and
    // a village without real coordinates would reproduce the pin bug the
    // catch-all town has today (services-directory spec, decision #23).
    name: 'create-villages-2026-09',
    async run(connection) {
      if (await tableExists(connection, 'villages')) {
        logger.info('[migrations] create-villages-2026-09: already present.');
        return;
      }

      await connection.query(`
        CREATE TABLE villages (
          id        INT UNSIGNED  NOT NULL AUTO_INCREMENT,
          name      VARCHAR(100)  NOT NULL,
          latitude  DECIMAL(10,7) NOT NULL,
          longitude DECIMAL(10,7) NOT NULL,
          position  INT           NOT NULL DEFAULT 0,
          is_active TINYINT(1)    NOT NULL DEFAULT 1,
          PRIMARY KEY (id),
          UNIQUE KEY uq_villages_name (name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      logger.info('[migrations] create-villages-2026-09: table created, no villages seeded.');
    }
  },
  {
    // Existing rows stay NULL — no automatic derivation of which village an
    // already-published event belongs to (services-directory spec, decision
    // #23, mirroring the no-guessing rule #13 already set for town pins).
    name: 'add-events-village-id-2026-09',
    async run(connection) {
      if (!(await columnExists(connection, 'events', 'village_id'))) {
        await connection.execute(
          'ALTER TABLE events ADD COLUMN village_id INT UNSIGNED NULL AFTER town'
        );
      }
      if (!(await indexExists(connection, 'events', 'idx_events_village'))) {
        await connection.execute('ALTER TABLE events ADD INDEX idx_events_village (village_id)');
      }
      if (!(await constraintExists(connection, 'events', 'fk_events_village'))) {
        await connection.execute(
          `ALTER TABLE events ADD CONSTRAINT fk_events_village
             FOREIGN KEY (village_id) REFERENCES villages(id) ON DELETE RESTRICT`
        );
      }
      logger.info('[migrations] add-events-village-id-2026-09: ensured column, index and FK. Existing rows stay NULL.');
    }
  },
  {
    // The artist is a field of the occasion type, not a code branch: two
    // extra OCCASION_FIELDS keys, visible on عرس/خطوبة and hidden elsewhere
    // through occasion_type_fields — the same mechanism every other field
    // already uses, no special-casing. Guarded on both the ALTER (columnExists)
    // and the insert (an explicit per-type/per-key existence check, plus
    // INSERT IGNORE against the table's own unique key) so a re-run inserts
    // nothing.
    name: 'add-events-artist-fields-2026-09',
    async run(connection) {
      if (!(await columnExists(connection, 'events', 'artist_name'))) {
        await connection.execute(
          'ALTER TABLE events ADD COLUMN artist_name VARCHAR(150) NULL AFTER audio_title'
        );
      }
      if (!(await columnExists(connection, 'events', 'artist_image_url'))) {
        await connection.execute(
          'ALTER TABLE events ADD COLUMN artist_image_url TEXT NULL AFTER artist_name'
        );
      }

      const artistFields = OCCASION_FIELDS.filter(
        field => field.key === 'artist_name' || field.key === 'artist_image_url'
      );

      const [typeRows] = await connection.execute('SELECT id, name FROM occasion_types');

      let inserted = 0;
      for (const type of typeRows) {
        const [existingRows] = await connection.execute(
          'SELECT field_key FROM occasion_type_fields WHERE occasion_type_id = ? AND field_key IN (?, ?)',
          [type.id, 'artist_name', 'artist_image_url']
        );
        const existingKeys = new Set(existingRows.map(row => row.field_key));

        const [maxPosRows] = await connection.execute(
          'SELECT COALESCE(MAX(position), 0) AS maxPos FROM occasion_type_fields WHERE occasion_type_id = ?',
          [type.id]
        );
        let nextPosition = maxPosRows[0].maxPos + 1;

        const isVisible = (type.name === 'عرس' || type.name === 'خطوبة') ? 1 : 0;

        for (const field of artistFields) {
          if (existingKeys.has(field.key)) continue;
          await connection.execute(
            `INSERT IGNORE INTO occasion_type_fields (occasion_type_id, field_key, label, is_visible, is_required, position)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [type.id, field.key, field.label, isVisible, 0, nextPosition]
          );
          nextPosition += 1;
          inserted += 1;
        }
      }

      logger.info(`[migrations] add-events-artist-fields-2026-09: ensured columns; ${inserted} occasion_type_fields row(s) inserted across ${typeRows.length} type(s).`);
    }
  },
  {
    // The three service-directory tables, in dependency order. No categories
    // seeded here — a super_admin adds them from the admin panel, same as
    // occasion types (services-directory spec).
    name: 'create-service-directory-2026-09',
    async run(connection) {
      if (!(await tableExists(connection, 'service_categories'))) {
        await connection.query(`
          CREATE TABLE service_categories (
            id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
            name      VARCHAR(60)  NOT NULL,
            icon      VARCHAR(60)  NOT NULL,
            color     VARCHAR(20)  NOT NULL,
            position  INT          NOT NULL DEFAULT 0,
            is_active TINYINT(1)   NOT NULL DEFAULT 1,
            PRIMARY KEY (id),
            UNIQUE KEY uq_service_categories_name (name)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      if (!(await tableExists(connection, 'service_providers'))) {
        await connection.query(`
          CREATE TABLE service_providers (
            id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
            category_id     INT UNSIGNED NOT NULL,
            name            VARCHAR(150) NOT NULL,
            phone           VARCHAR(30)  NOT NULL,
            description     TEXT         DEFAULT NULL,
            image_url       TEXT         DEFAULT NULL,
            is_active       TINYINT(1)   NOT NULL DEFAULT 1,
            consent_at      TIMESTAMP    NOT NULL,
            consent_by      INT UNSIGNED DEFAULT NULL,
            consent_channel VARCHAR(20)  NOT NULL,
            created_by      INT UNSIGNED DEFAULT NULL,
            created_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_service_providers_category (category_id),
            CONSTRAINT fk_service_providers_category FOREIGN KEY (category_id)
              REFERENCES service_categories(id) ON DELETE RESTRICT,
            CONSTRAINT fk_service_providers_consent_by FOREIGN KEY (consent_by)
              REFERENCES users(id) ON DELETE SET NULL,
            CONSTRAINT fk_service_providers_creator FOREIGN KEY (created_by)
              REFERENCES users(id) ON DELETE SET NULL
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      if (!(await tableExists(connection, 'service_provider_towns'))) {
        await connection.query(`
          CREATE TABLE service_provider_towns (
            id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
            provider_id INT UNSIGNED NOT NULL,
            town        VARCHAR(100) NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uq_service_provider_towns (provider_id, town),
            CONSTRAINT fk_spt_provider FOREIGN KEY (provider_id)
              REFERENCES service_providers(id) ON DELETE CASCADE
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      logger.info('[migrations] create-service-directory-2026-09: ensured service_categories, service_providers, service_provider_towns. No categories seeded.');
    }
  },
  {
    // The two behavioural-analytics tables (issue #44), in dependency order.
    // See schema.sql for why analytics_events.user_id carries a real
    // ON DELETE CASCADE FK (unlike story_views.user_id) and why
    // analytics_daily_counters.content_town is NOT NULL DEFAULT '' rather
    // than NULL.
    name: 'create-analytics-events-2026-09',
    async run(connection) {
      if (!(await tableExists(connection, 'analytics_events'))) {
        await connection.query(`
          CREATE TABLE analytics_events (
            id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
            event_name   VARCHAR(60)  NOT NULL,
            user_id      INT UNSIGNED DEFAULT NULL,
            device_id    VARCHAR(100) DEFAULT NULL,
            platform     VARCHAR(20)  NOT NULL,
            app_version  VARCHAR(20)  DEFAULT NULL,
            content_town VARCHAR(100) DEFAULT NULL,
            viewer_key   VARCHAR(140) GENERATED ALWAYS AS (COALESCE(CONCAT('u:', user_id), CONCAT('d:', device_id))) VIRTUAL,
            created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_analytics_events_created (created_at),
            KEY idx_analytics_events_name (event_name),
            KEY idx_analytics_events_viewer (viewer_key),
            CONSTRAINT fk_analytics_events_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      if (!(await tableExists(connection, 'analytics_daily_counters'))) {
        await connection.query(`
          CREATE TABLE analytics_daily_counters (
            id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
            day          DATE         NOT NULL,
            event_name   VARCHAR(60)  NOT NULL,
            platform     VARCHAR(20)  NOT NULL,
            content_town VARCHAR(100) NOT NULL DEFAULT '',
            count        INT UNSIGNED NOT NULL DEFAULT 0,
            created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_analytics_daily_counters (day, event_name, platform, content_town)
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      logger.info('[migrations] create-analytics-events-2026-09: ensured analytics_events, analytics_daily_counters.');
    }
  },
  {
    // The opt-out switch (issue #44, privacy layer part 2). Default 0 so
    // every existing user stays opted in — the same "unaffected until they
    // act" posture every other additive column in this file takes.
    name: 'add-users-analytics-opt-out-2026-09',
    async run(connection) {
      if (await columnExists(connection, 'users', 'analytics_opt_out')) {
        logger.info('[migrations] add-users-analytics-opt-out-2026-09: already present.');
        return;
      }

      await connection.query(
        'ALTER TABLE users ADD COLUMN analytics_opt_out TINYINT(1) NOT NULL DEFAULT 0'
      );
      logger.info('[migrations] add-users-analytics-opt-out-2026-09: column added.');
    }
  },
  {
    // The access/erasure request queue (issue #44, privacy layer part 3).
    // schema.sql already carries this table's CREATE TABLE IF NOT EXISTS, so
    // on a fresh install this step always no-ops — same guarded pattern as
    // every table addition above.
    name: 'create-privacy-requests-2026-09',
    async run(connection) {
      if (await tableExists(connection, 'privacy_requests')) {
        logger.info('[migrations] create-privacy-requests-2026-09: already present.');
        return;
      }

      await connection.query(`
        CREATE TABLE privacy_requests (
          id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
          user_id      INT UNSIGNED NOT NULL,
          request_type ENUM('access','erasure') NOT NULL,
          status       ENUM('pending','completed') NOT NULL DEFAULT 'pending',
          created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
          handled_at   TIMESTAMP    NULL DEFAULT NULL,
          handled_by   INT UNSIGNED DEFAULT NULL,
          PRIMARY KEY (id),
          KEY idx_privacy_requests_status (status),
          KEY idx_privacy_requests_user (user_id),
          CONSTRAINT fk_privacy_requests_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          CONSTRAINT fk_privacy_requests_handler FOREIGN KEY (handled_by) REFERENCES users(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      logger.info('[migrations] create-privacy-requests-2026-09: table created.');
    }
  },
  {
    // The whole reach-and-usability spec's schema in one step (issue #85,
    // batch 1 — the spec's own instruction: "خطوة ترحيل واحدة جديدة"). Every
    // ALTER and CREATE TABLE below is guarded independently, same pattern as
    // add-occasion-type-columns-to-events-2026-08 and create-service-directory-2026-09
    // above, so a partial prior run (or a fresh install where schema.sql
    // already carries the final shape) never re-applies anything.
    // This step also WRITES to occasion_types on every single run (see the
    // notify_countdown UPDATE below, deliberately unguarded) — every step in
    // this file runs on every `npm run db:migrate`, there is no ledger of
    // applied steps (migrate.js just loops the whole array), and server
    // migrations run automatically on container boot. app_settings is the
    // only table this batch's *application code* writes to; occasion_types
    // is written by this migration step itself, every time it runs.
    name: 'add-reach-and-usability-schema-2026-09',
    async run(connection) {
      if (!(await columnExists(connection, 'notifications', 'dedupe_key'))) {
        await connection.execute(
          'ALTER TABLE notifications ADD COLUMN dedupe_key VARCHAR(80) DEFAULT NULL'
        );
      }
      if (!(await indexExists(connection, 'notifications', 'uq_notifications_dedupe'))) {
        await connection.execute(
          'ALTER TABLE notifications ADD UNIQUE KEY uq_notifications_dedupe (user_id, dedupe_key)'
        );
      }

      if (!(await columnExists(connection, 'broadcasts', 'expires_at'))) {
        await connection.execute(
          'ALTER TABLE broadcasts ADD COLUMN expires_at TIMESTAMP NULL DEFAULT NULL'
        );
      }
      if (!(await columnExists(connection, 'broadcasts', 'tone'))) {
        await connection.execute(
          "ALTER TABLE broadcasts ADD COLUMN tone VARCHAR(20) NOT NULL DEFAULT 'info'"
        );
      }
      if (!(await columnExists(connection, 'broadcasts', 'scope_town'))) {
        await connection.execute(
          'ALTER TABLE broadcasts ADD COLUMN scope_town VARCHAR(100) DEFAULT NULL'
        );
      }

      if (!(await columnExists(connection, 'occasion_types', 'notify_countdown'))) {
        await connection.execute(
          'ALTER TABLE occasion_types ADD COLUMN notify_countdown TINYINT(1) NOT NULL DEFAULT 1'
        );
      }
      // Deliberately UNGUARDED and re-run on every single migrate — unlike
      // every columnExists-gated block above, this UPDATE is not a one-time
      // backfill. On a fresh install schema.sql already carries
      // notify_countdown (default 1) but the seed step
      // (seed-occasion-types-2026-08 above) never sets it, so a guard here
      // would skip عزا's backfill entirely and leave it with a countdown —
      // this line is the ONLY thing that ever sets it to 0, on both a fresh
      // install and an upgrade. The consequence: for a tone='solemn' type,
      // notify_countdown is DERIVED FROM THE TONE and re-asserted on every
      // migrate run, not an independently settable flag — this is the
      // spec's intent (story 4: «باقي ٣ أيام» جملة مسيئة على عزاء), not an
      // oversight. A later batch must NOT offer an admin toggle for
      // notify_countdown on a solemn type: any value an admin sets there
      // would be silently reverted on the next deploy. An admin who wants a
      // countdown on such a type must change its TONE, not this flag.
      const [notifyCountdownResult] = await connection.execute(
        "UPDATE occasion_types SET notify_countdown = 0 WHERE tone = 'solemn'"
      );

      if (!(await tableExists(connection, 'broadcast_views'))) {
        await connection.query(`
          CREATE TABLE broadcast_views (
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      if (!(await tableExists(connection, 'app_settings'))) {
        await connection.query(`
          CREATE TABLE app_settings (
            setting_key   VARCHAR(60)  NOT NULL,
            setting_value TEXT         DEFAULT NULL,
            updated_by    INT UNSIGNED DEFAULT NULL,
            updated_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (setting_key),
            CONSTRAINT fk_app_settings_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      if (!(await tableExists(connection, 'push_subscriptions'))) {
        await connection.query(`
          CREATE TABLE push_subscriptions (
            id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id    INT UNSIGNED NOT NULL,
            endpoint   VARCHAR(500) NOT NULL,
            p256dh     VARCHAR(255) NOT NULL,
            auth       VARCHAR(255) NOT NULL,
            created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_push_subscriptions (user_id, endpoint),
            CONSTRAINT fk_push_subscriptions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      logger.info(
        `[migrations] add-reach-and-usability-schema-2026-09: ensured columns/keys/tables; ` +
        `${notifyCountdownResult.affectedRows} occasion_type row(s) set to notify_countdown=0 for tone='solemn'.`
      );
    }
  },
  {
    // The column default used to be the literal 'الساعة 8:00 مساءً', so any
    // INSERT that omitted dinner_time announced a dinner hour nobody had
    // chosen. The publish path no longer sends that string, and this closes
    // the last door it could come back through. Existing rows are left
    // exactly as they are on purpose: a row already reading 8:00 is
    // indistinguishable from one whose owner genuinely picked 8:00, and
    // guessing wrong here would erase a real announced time.
    name: 'drop-forced-dinner-time-default-2026-09',
    async run(connection) {
      await connection.query("ALTER TABLE events ALTER COLUMN dinner_time SET DEFAULT ''");
      logger.info('[migrations] drop-forced-dinner-time-default-2026-09: events.dinner_time default is now empty.');
    }
  },
  {
    name: 'add-service-provider-pricing-and-status-2026-09',
    async run(connection) {
      if (await tableExists(connection, 'service_providers')) {
        if (!(await columnExists(connection, 'service_providers', 'price'))) {
          await connection.query('ALTER TABLE service_providers ADD COLUMN price VARCHAR(100) NULL AFTER image_url');
        }
        if (!(await columnExists(connection, 'service_providers', 'status'))) {
          await connection.query("ALTER TABLE service_providers ADD COLUMN status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'approved' AFTER price");
        }
        if (!(await indexExists(connection, 'service_providers', 'idx_service_providers_status'))) {
          await connection.query('ALTER TABLE service_providers ADD INDEX idx_service_providers_status (status)');
        }
        if (!(await columnExists(connection, 'service_providers', 'rejection_reason'))) {
          await connection.query('ALTER TABLE service_providers ADD COLUMN rejection_reason VARCHAR(255) NULL AFTER status');
        }
        logger.info('[migrations] add-service-provider-pricing-and-status-2026-09: ensured price, status, rejection_reason on service_providers.');
      }
    }
  },
  {
    name: 'refresh-demo-event-dates-2026-09',
    async run(connection) {
      await connection.query(
        "UPDATE events SET event_date = '2026-11-20', youth_party_date = '2026-11-19' WHERE title LIKE '%عيسى أبو معمر%' AND event_date < CURDATE()"
      );
      logger.info('[migrations] refresh-demo-event-dates-2026-09: refreshed past demo event dates.');
    }
  },
  {
    name: 'add-analytics-events-device-id-index-2026-09',
    async run(connection) {
      if (await tableExists(connection, 'analytics_events')) {
        if (!(await indexExists(connection, 'analytics_events', 'idx_analytics_events_device'))) {
          await connection.query('ALTER TABLE analytics_events ADD INDEX idx_analytics_events_device (device_id)');
          logger.info('[migrations] add-analytics-events-device-id-index-2026-09: added index idx_analytics_events_device.');
        }
      }
    }
  },
  {
    name: 'add-service-category-attributes-and-provider-specs-2026-09',
    async run(connection) {
      if (!(await tableExists(connection, 'service_category_attributes'))) {
        await connection.query(`
          CREATE TABLE service_category_attributes (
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      if (await tableExists(connection, 'service_providers')) {
        if (!(await columnExists(connection, 'service_providers', 'price_type'))) {
          await connection.query(
            "ALTER TABLE service_providers ADD COLUMN price_type ENUM('estimated', 'fixed', 'starting_at', 'contact') NOT NULL DEFAULT 'estimated' AFTER price"
          );
        }
        if (!(await columnExists(connection, 'service_providers', 'price_estimate_desc'))) {
          await connection.query(
            'ALTER TABLE service_providers ADD COLUMN price_estimate_desc VARCHAR(255) NULL AFTER price_type'
          );
        }
        if (!(await columnExists(connection, 'service_providers', 'attributes'))) {
          await connection.query(
            'ALTER TABLE service_providers ADD COLUMN attributes JSON NULL AFTER price_estimate_desc'
          );
        }
      }

      // Seed helpful default attributes for categories that match common domains if not already present
      if (await tableExists(connection, 'service_categories')) {
        const [cats] = await connection.query('SELECT id, name FROM service_categories');
        for (const cat of cats) {
          const name = cat.name.toLowerCase();
          if (name.includes('فرح') || name.includes('خيم') || name.includes('لوازم') || name.includes('تجهيز')) {
            await connection.query(`
              INSERT IGNORE INTO service_category_attributes
                (category_id, attr_key, label, attr_type, unit, sample_value, position, is_required)
              VALUES
                (?, 'chairs_count', 'عدد الكراسي', 'number', 'كرسي', '1,000', 1, 0),
                (?, 'lighting_towers', 'أبراج الإضاءة', 'number', 'برج', '2', 2, 0),
                (?, 'tents_spec', 'بيوت الشعر والخيام', 'text', 'خيمة', 'خيمة ملكية 20×10', 3, 0),
                (?, 'cooling_heating', 'المكيفات والمراوح', 'text', 'أجهزة', '4 مكيفات صحراوية', 4, 0)
            `, [cat.id, cat.id, cat.id, cat.id]);
          } else if (name.includes('تصوير') || name.includes('فيديو') || name.includes('كاميرا')) {
            await connection.query(`
              INSERT IGNORE INTO service_category_attributes
                (category_id, attr_key, label, attr_type, unit, sample_value, position, is_required)
              VALUES
                (?, 'photos_count', 'عدد الصور', 'number', 'صورة', '500', 1, 0),
                (?, 'coverage_hours', 'ساعات التغطية', 'number', 'ساعة', '6', 2, 0),
                (?, 'video_teaser', 'فيديو ومونتاج', 'text', 'فيديو', 'فيديو تشويقي 3 دقائق + تسجيل كامل', 3, 0),
                (?, 'printed_album', 'ألبوم مطبوع', 'text', 'ألبوم', 'ألبوم حراري فاخر', 4, 0)
            `, [cat.id, cat.id, cat.id, cat.id]);
          }
        }
      }

      logger.info('[migrations] add-service-category-attributes-and-provider-specs-2026-09: ensured service_category_attributes, price_type, price_estimate_desc, and attributes.');
    }
  },
  {
    // "قريتي غير موجودة" (M2): a publisher under the villages catch-all may
    // type a village name instead of picking one. Existing rows stay NULL —
    // nothing is inferred for them, same no-guessing rule as village_id.
    name: 'add-events-requested-village-name-2026-09',
    async run(connection) {
      if (!(await columnExists(connection, 'events', 'requested_village_name'))) {
        await connection.execute(
          'ALTER TABLE events ADD COLUMN requested_village_name VARCHAR(100) NULL DEFAULT NULL AFTER village_id'
        );
      }
      logger.info('[migrations] add-events-requested-village-name-2026-09: ensured column. Existing rows stay NULL.');
    }
  },
  {
    // الإشعارات والتتبّع (1.11): أول اعتماد، إطفاء «مناسبة جديدة»، وسجل النشاط.
    // كل مناسبة معتمدة حالياً تُعَدّ معلَنة من قبل (first_approved_at = created_at)
    // كي لا تُبثّ «مناسبة جديدة» لمناسبة قديمة أُعيد اعتمادها. سجل النشاط
    // (جدوله من schema.sql) يُملأ من الماضي بسطر «أضاف» لكل مناسبة معروفة الناشر.
    name: 'add-activity-log-and-notification-prefs-2026-09',
    async run(connection) {
      if (!(await columnExists(connection, 'events', 'first_approved_at'))) {
        await connection.execute(
          'ALTER TABLE events ADD COLUMN first_approved_at DATETIME NULL DEFAULT NULL AFTER views_count'
        );
      }
      await connection.execute(
        "UPDATE events SET first_approved_at = created_at WHERE status = 'approved' AND first_approved_at IS NULL"
      );
      if (!(await columnExists(connection, 'users', 'notify_new_events'))) {
        await connection.execute(
          'ALTER TABLE users ADD COLUMN notify_new_events TINYINT(1) NOT NULL DEFAULT 1 AFTER analytics_opt_out'
        );
      }
      const [result] = await connection.execute(
        `INSERT INTO activity_log (actor_user_id, action, event_id, event_title, event_town, occasion_type_name, created_at)
         SELECT e.created_by, 'event_created', e.id, e.title, e.town, ot.name, e.created_at
           FROM events e
           LEFT JOIN occasion_types ot ON ot.id = e.occasion_type_id
          WHERE e.created_by IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM activity_log a WHERE a.action = 'event_created' AND a.event_id = e.id)`
      );
      logger.info(`[migrations] add-activity-log-and-notification-prefs-2026-09: ensured columns; backfilled ${result.affectedRows} «event_created» rows.`);
    }
  },
  {
    // «البث المباشر» العام + نقاش التطبيق اليومي (plan26-9 §3.3): جدولا
    // الحلقات والأصوات (نفس تعريفهما في schema.sql، مكرَّرين هنا كي لا تعتمد
    // الخطوة على ترتيب تطبيق الملف)، وإعادة تسمية مفاتيح إعدادات تيك توك
    // الأربعة إلى أسماء عامة. النسخ بـ ON DUPLICATE KEY UPDATE (تحديث المفتاح
    // إلى نفسه، مؤهَّلاً باسم الجدول لأنّ الـSELECT من الجدول نفسه) لا يطغى على مفتاح جديد محفوظ مسبقاً، ثم يُحذف القديم — فتشغيل
    // الخطوة مرتين لا يجد ما ينسخه في المرة الثانية. لا صفوف مزروعة.
    name: 'add-live-episodes-2026-09',
    async run(connection) {
      await connection.query(`
        CREATE TABLE IF NOT EXISTS live_episodes (
          id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
          episode_date     DATE         NOT NULL,
          topic            VARCHAR(200) DEFAULT NULL,
          episode_question VARCHAR(255) DEFAULT NULL,
          poll_question    VARCHAR(255) DEFAULT NULL,
          poll_options     JSON         DEFAULT NULL,
          created_by       INT UNSIGNED DEFAULT NULL,
          created_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at       TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          UNIQUE KEY uq_live_episodes_date (episode_date),
          CONSTRAINT fk_live_episodes_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      await connection.query(`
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      const renames = [
        ['tiktok_profile_url', 'live_channel_url'],
        ['tiktok_live_url', 'live_stream_url'],
        ['tiktok_live_title', 'live_title'],
        ['tiktok_live_until', 'live_until']
      ];
      let moved = 0;
      for (const [oldKey, newKey] of renames) {
        const [result] = await connection.execute(
          `INSERT INTO app_settings (setting_key, setting_value, updated_by, updated_at)
           SELECT ?, src.setting_value, src.updated_by, src.updated_at FROM app_settings AS src WHERE src.setting_key = ?
           ON DUPLICATE KEY UPDATE app_settings.setting_key = app_settings.setting_key`,
          [newKey, oldKey]
        );
        moved += result.affectedRows;
        await connection.execute('DELETE FROM app_settings WHERE setting_key = ?', [oldKey]);
      }
      logger.info(`[migrations] add-live-episodes-2026-09: ensured live_episodes/live_poll_votes; renamed ${moved} live setting row(s).`);
    }
  },
  {
    // Towns move from constants.js into runtime tables a super_admin manages.
    // schema.sql (always applied before these steps) already created both
    // tables on every database, new or live — so, like create-admin-towns
    // above, this step gates on ROW COUNT, not on table existence: it seeds
    // the first region and today's eight towns exactly once, into empty
    // tables, and never again. A town the super_admin later deletes is
    // therefore never resurrected by a redeploy.
    name: 'create-regions-and-towns-2026-09',
    async run(connection) {
      const [[{ regionCount }]] = await connection.execute('SELECT COUNT(*) AS regionCount FROM regions');
      if (Number(regionCount) === 0) {
        await connection.execute(
          `INSERT INTO regions (name, latitude, longitude, map_zoom, position, is_active)
           VALUES (?, ?, ?, ?, 0, 1)`,
          [SEED_REGION.name, SEED_REGION.latitude, SEED_REGION.longitude, SEED_REGION.map_zoom]
        );
      }

      const [[{ townCount }]] = await connection.execute('SELECT COUNT(*) AS townCount FROM towns');
      if (Number(townCount) > 0) {
        logger.info(`[migrations] create-regions-and-towns-2026-09: towns already present (${townCount}) — no seeding.`);
        return;
      }

      const [[region]] = await connection.execute('SELECT id FROM regions ORDER BY position ASC, id ASC LIMIT 1');
      const placeholders = [];
      const values = [];
      SEED_TOWNS.forEach((town, index) => {
        placeholders.push('(?, ?, ?, ?, ?, 1)');
        values.push(region.id, town.name, town.latitude, town.longitude, index);
      });
      const [result] = await connection.execute(
        `INSERT IGNORE INTO towns (region_id, name, latitude, longitude, position, is_active)
         VALUES ${placeholders.join(', ')}`,
        values
      );
      logger.info(`[migrations] create-regions-and-towns-2026-09: seeded ${result.affectedRows} town(s) under region #${region.id}.`);
    }
  },
  {
    // The munasabatna importer used to write 'غير محدد' into events.town when
    // an invitation named no town — a value no filter, scope or map knows.
    // Such an event is now filed under its region's own name (today: النقب),
    // which is a real, publishable place with no fallback pin. Safe to repeat:
    // once moved, no row matches again.
    name: 'move-unknown-town-to-region-2026-09',
    async run(connection) {
      const [[region]] = await connection.execute(
        'SELECT name FROM regions WHERE is_active = 1 ORDER BY position ASC, id ASC LIMIT 1'
      );
      if (!region) return;
      const [result] = await connection.execute(
        "UPDATE events SET town = ? WHERE town = 'غير محدد'",
        [region.name]
      );
      logger.info(`[migrations] move-unknown-town-to-region-2026-09: ${result.affectedRows} event(s) moved to "${region.name}".`);
    }
  },
  {
    // Episodes become saved broadcasts, and ended weddings get a photo
    // archive (ADR-0008): three columns on live_episodes, the archive_gallery
    // flag on occasion_types, and the event_photos table (same definition as
    // schema.sql). archive_gallery is NULL until decided: every NULL becomes
    // 1 for the wedding type and 0 for the rest, and no write ever stores
    // NULL again — so a super_admin who later turns it off is not overridden
    // by the next deploy, on a live database or a fresh one alike.
    name: 'add-episode-media-and-archive-photos-2026-09',
    async run(connection) {
      if (!(await columnExists(connection, 'live_episodes', 'video_url'))) {
        await connection.query(
          'ALTER TABLE live_episodes ADD COLUMN video_url VARCHAR(300) DEFAULT NULL AFTER poll_options'
        );
      }
      if (!(await columnExists(connection, 'live_episodes', 'share_image_url'))) {
        await connection.query(
          'ALTER TABLE live_episodes ADD COLUMN share_image_url VARCHAR(500) DEFAULT NULL AFTER video_url'
        );
      }
      if (!(await columnExists(connection, 'live_episodes', 'share_image_public_id'))) {
        await connection.query(
          'ALTER TABLE live_episodes ADD COLUMN share_image_public_id VARCHAR(255) DEFAULT NULL AFTER share_image_url'
        );
      }

      if (!(await columnExists(connection, 'occasion_types', 'archive_gallery'))) {
        await connection.query(
          'ALTER TABLE occasion_types ADD COLUMN archive_gallery TINYINT(1) DEFAULT NULL AFTER notify_countdown'
        );
      }
      await connection.execute(
        "UPDATE occasion_types SET archive_gallery = IF(name = 'عرس', 1, 0) WHERE archive_gallery IS NULL"
      );

      await connection.query(`
        CREATE TABLE IF NOT EXISTS event_photos (
          id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
          event_id     INT UNSIGNED NOT NULL,
          public_id    VARCHAR(255) NOT NULL,
          image_url    VARCHAR(500) NOT NULL,
          width        INT UNSIGNED DEFAULT NULL,
          height       INT UNSIGNED DEFAULT NULL,
          uploaded_by  INT UNSIGNED DEFAULT NULL,
          created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          UNIQUE KEY uq_event_photos_public_id (public_id),
          KEY idx_event_photos_event (event_id),
          CONSTRAINT fk_event_photos_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
          CONSTRAINT fk_event_photos_uploaded_by FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      logger.info('[migrations] add-episode-media-and-archive-photos-2026-09: episode media columns, archive_gallery and event_photos ensured.');
    }
  },
  {
    // A provider's phone becomes optional: some shops have no number, and
    // the column was NOT NULL since create-service-directory-2026-09 (a
    // historical step, left untouched). Only relaxes the constraint — no row
    // is read or rewritten. Safe to repeat: once nullable, nothing matches.
    name: 'make-service-provider-phone-optional-2026-10',
    async run(connection) {
      if (!(await tableExists(connection, 'service_providers'))) return;
      const [rows] = await connection.execute(
        `SELECT IS_NULLABLE FROM information_schema.COLUMNS
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'service_providers' AND COLUMN_NAME = 'phone'`
      );
      if (rows.length && rows[0].IS_NULLABLE === 'NO') {
        await connection.query('ALTER TABLE service_providers MODIFY phone VARCHAR(30) NULL');
        logger.info('[migrations] make-service-provider-phone-optional-2026-10: service_providers.phone is now nullable.');
      }
    }
  },
  {
    // The extra days of a multi-day occasion (schema.sql: event_days). A brand
    // new table, so `CREATE TABLE IF NOT EXISTS` is idempotent by itself; the
    // field rows follow the artist-fields step's shape exactly — an explicit
    // per-type/per-key existence check plus INSERT IGNORE against the table's
    // own unique key, so a re-run inserts nothing. Visible on every existing
    // type: a fresh install gets the row from the seed step (buildSeedFields
    // reads OCCASION_FIELDS), and this step covers every type that predates
    // the field.
    name: 'add-event-days-2026-10',
    async run(connection) {
      await connection.query(`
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      const [typeRows] = await connection.execute('SELECT id FROM occasion_types');

      let inserted = 0;
      for (const type of typeRows) {
        const [existingRows] = await connection.execute(
          'SELECT field_key FROM occasion_type_fields WHERE occasion_type_id = ? AND field_key = ?',
          [type.id, 'extra_days']
        );
        if (existingRows.length) continue;

        const [maxPosRows] = await connection.execute(
          'SELECT COALESCE(MAX(position), 0) AS maxPos FROM occasion_type_fields WHERE occasion_type_id = ?',
          [type.id]
        );

        await connection.execute(
          `INSERT IGNORE INTO occasion_type_fields (occasion_type_id, field_key, label, is_visible, is_required, position)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [type.id, 'extra_days', 'أيام إضافية', 1, 0, maxPosRows[0].maxPos + 1]
        );
        inserted += 1;
      }

      if (inserted) {
        logger.info(`[migrations] add-event-days-2026-10: extra_days field added to ${inserted} occasion type(s).`);
      }
    }
  },
  {
    // «قائمتي»'s mute switch: a followed event the user silenced stays in the
    // list (`event_reminders` still has the row) but stops producing reminder
    // notifications. Guarded on columnExists like every other ALTER here, so
    // a fresh install — where schema.sql already carries the column — no-ops.
    name: 'add-reminder-notify-2026-10',
    async run(connection) {
      if (await columnExists(connection, 'event_reminders', 'notify')) {
        logger.info('[migrations] add-reminder-notify-2026-10: already present.');
        return;
      }

      await connection.execute(
        'ALTER TABLE event_reminders ADD COLUMN notify TINYINT(1) NOT NULL DEFAULT 1 AFTER event_id'
      );
      logger.info('[migrations] add-reminder-notify-2026-10: column added.');
    }
  },
  {
    // «ألبومات الأعراس» (ADR-0009): ألبوم صفّ مستقل، والصور تُنسب إليه،
    // والوسوم والبلاغات جدولان جديدان. schema.sql يحمل التعريف الكامل
    // للتنصيبات الجديدة؛ هذه الخطوة تضيف الأعمدة إلى قاعدة حيّة وتملأ
    // album_id لكل صورة قديمة. البوّابة `album_id IS NULL` هي ما يجعل
    // إعادة التشغيل no-op: بعد المرة الأولى لا يبقى صفّ بلا ألبوم.
    // لا سقف لعدد الصور (قرار المالك 2026-10) — لا ثابت حدود هنا.
    name: 'add-event-albums-and-photo-tags-2026-10',
    async run(connection) {
      await connection.query(`
        CREATE TABLE IF NOT EXISTS event_albums (
          id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
          event_id     INT UNSIGNED NOT NULL,
          title        VARCHAR(200) NOT NULL,
          description  TEXT         DEFAULT NULL,
          is_published TINYINT(1)   NOT NULL DEFAULT 1,
          created_by   INT UNSIGNED DEFAULT NULL,
          created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          KEY idx_event_albums_event (event_id),
          KEY idx_event_albums_published (is_published),
          CONSTRAINT fk_event_albums_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
          CONSTRAINT fk_event_albums_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await connection.query(`
        CREATE TABLE IF NOT EXISTS photo_tags (
          id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
          photo_id     INT UNSIGNED NOT NULL,
          user_id      INT UNSIGNED DEFAULT NULL,
          name         VARCHAR(150) NOT NULL,
          name_key     VARCHAR(150) NOT NULL,
          status       ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
          requested_by INT UNSIGNED DEFAULT NULL,
          moderated_by INT UNSIGNED DEFAULT NULL,
          moderated_at DATETIME     DEFAULT NULL,
          created_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          UNIQUE KEY uq_photo_tags_user (photo_id, user_id),
          KEY idx_photo_tags_photo (photo_id, status),
          KEY idx_photo_tags_name (name_key, status),
          CONSTRAINT fk_photo_tags_photo FOREIGN KEY (photo_id) REFERENCES event_photos(id) ON DELETE CASCADE,
          CONSTRAINT fk_photo_tags_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          CONSTRAINT fk_photo_tags_requester FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE SET NULL,
          CONSTRAINT fk_photo_tags_moderator FOREIGN KEY (moderated_by) REFERENCES users(id) ON DELETE SET NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      await connection.query(`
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      if (!(await columnExists(connection, 'event_photos', 'album_id'))) {
        await connection.query('ALTER TABLE event_photos ADD COLUMN album_id INT UNSIGNED DEFAULT NULL AFTER event_id');
      }
      if (!(await columnExists(connection, 'event_photos', 'caption'))) {
        await connection.query('ALTER TABLE event_photos ADD COLUMN caption VARCHAR(200) DEFAULT NULL AFTER height');
      }
      if (!(await columnExists(connection, 'event_photos', 'caption_key'))) {
        await connection.query('ALTER TABLE event_photos ADD COLUMN caption_key VARCHAR(200) DEFAULT NULL AFTER caption');
      }
      if (!(await columnExists(connection, 'event_photos', 'position'))) {
        await connection.query('ALTER TABLE event_photos ADD COLUMN position INT NOT NULL DEFAULT 0 AFTER caption_key');
      }
      if (!(await columnExists(connection, 'event_photos', 'status'))) {
        await connection.query("ALTER TABLE event_photos ADD COLUMN status ENUM('approved','hidden') NOT NULL DEFAULT 'approved' AFTER position");
      }
      if (!(await columnExists(connection, 'event_photos', 'is_cover'))) {
        await connection.query('ALTER TABLE event_photos ADD COLUMN is_cover TINYINT(1) NOT NULL DEFAULT 0 AFTER status');
      }
      if (!(await columnExists(connection, 'event_photos', 'source'))) {
        await connection.query("ALTER TABLE event_photos ADD COLUMN source ENUM('upload','facebook_page','facebook_url') NOT NULL DEFAULT 'upload' AFTER is_cover");
      }
      if (!(await columnExists(connection, 'event_photos', 'source_url'))) {
        await connection.query('ALTER TABLE event_photos ADD COLUMN source_url VARCHAR(500) DEFAULT NULL AFTER source');
      }
      if (!(await indexExists(connection, 'event_photos', 'idx_event_photos_album'))) {
        await connection.query('ALTER TABLE event_photos ADD KEY idx_event_photos_album (album_id, status, position)');
      }
      if (!(await indexExists(connection, 'event_photos', 'idx_event_photos_caption'))) {
        await connection.query('ALTER TABLE event_photos ADD KEY idx_event_photos_caption (caption_key)');
      }
      if (!(await constraintExists(connection, 'event_photos', 'fk_event_photos_album'))) {
        await connection.query(
          'ALTER TABLE event_photos ADD CONSTRAINT fk_event_photos_album FOREIGN KEY (album_id) REFERENCES event_albums(id) ON DELETE CASCADE'
        );
      }

      if (!(await columnExists(connection, 'stories', 'link_platform'))) {
        await connection.query('ALTER TABLE stories ADD COLUMN link_platform VARCHAR(20) DEFAULT NULL AFTER target_url');
      }
      if (!(await columnExists(connection, 'stories', 'cta_label'))) {
        await connection.query('ALTER TABLE stories ADD COLUMN cta_label VARCHAR(40) DEFAULT NULL AFTER link_platform');
      }
      if (!(await columnExists(connection, 'stories', 'poster_public_id'))) {
        await connection.query('ALTER TABLE stories ADD COLUMN poster_public_id VARCHAR(255) DEFAULT NULL AFTER cta_label');
      }
      if (!(await columnExists(connection, 'stories', 'poster_source'))) {
        await connection.query('ALTER TABLE stories ADD COLUMN poster_source VARCHAR(20) DEFAULT NULL AFTER poster_public_id');
      }

      const [albumInsert] = await connection.execute(`
        INSERT INTO event_albums (event_id, title)
        SELECT e.id,
               CONCAT(
                 COALESCE(ot.name, 'عرس'), ' ',
                 COALESCE(
                   (SELECT h.name FROM event_honorees h WHERE h.event_id = e.id ORDER BY h.position ASC, h.id ASC LIMIT 1),
                   e.groom_name
                 ),
                 ' — ', e.town
               )
          FROM events e
          LEFT JOIN occasion_types ot ON ot.id = e.occasion_type_id
         WHERE EXISTS (SELECT 1 FROM event_photos p WHERE p.event_id = e.id)
           AND NOT EXISTS (SELECT 1 FROM event_albums a WHERE a.event_id = e.id)
      `);

      // Old rows are numbered by their own id: upload order is the only order
      // they ever had, and `album_id IS NULL` keeps a re-run from renumbering
      // photos uploaded after this step. is_cover is left at 0 on purpose —
      // the album read treats the first photo as the cover when no row is
      // flagged, so a backfill cannot mark one album's photo as another's.
      const [positionResult] = await connection.execute(
        'UPDATE event_photos SET position = id WHERE album_id IS NULL'
      );

      const [albumLinkResult] = await connection.execute(`
        UPDATE event_photos p
          JOIN (SELECT event_id, MIN(id) AS album_id FROM event_albums GROUP BY event_id) a
            ON a.event_id = p.event_id
           SET p.album_id = a.album_id
         WHERE p.album_id IS NULL
      `);

      logger.info(
        `[migrations] add-event-albums-and-photo-tags-2026-10: `
        + `created ${albumInsert.affectedRows} default album(s), `
        + `positioned ${positionResult.affectedRows}, linked ${albumLinkResult.affectedRows} photo(s).`
      );
    }
  },
  {
    // One-time correction for databases seeded before the artist field's
    // per-type visibility was applied. `add-events-artist-fields-2026-09`
    // only inserted missing rows, so a database where the seed already
    // created all fields kept artist_name visible on عزا/نجاح/حج — the
    // opposite of what that step's own comment says. The marker row makes
    // this run once, so a super_admin who later turns an artist field on for
    // a non-wedding type is not reverted by every deploy.
    name: 'fix-artist-field-visibility-2026-10',
    async run(connection) {
      const [marker] = await connection.execute(
        "SELECT setting_value FROM app_settings WHERE setting_key = 'fix_artist_field_visibility_2026_10'"
      );
      if (marker.length) return;

      const [result] = await connection.execute(`
        UPDATE occasion_type_fields otf
          JOIN occasion_types ot ON ot.id = otf.occasion_type_id
           SET otf.is_visible = IF(ot.name IN ('عرس', 'خطوبة'), 1, 0)
         WHERE otf.field_key IN ('artist_name', 'artist_image_url')
      `);
      await connection.execute(
        `INSERT INTO app_settings (setting_key, setting_value)
         VALUES ('fix_artist_field_visibility_2026_10', 'done')
         ON DUPLICATE KEY UPDATE setting_key = setting_key`
      );
      logger.info(`[migrations] fix-artist-field-visibility-2026-10: corrected ${result.affectedRows} field row(s).`);
    }
  },
  {
    // «الشخص كائن» (ADR-0011، تذكرة #105). schema.sql يحمل التعريف الكامل
    // للتنصيبات الجديدة؛ هذه الخطوة تضيفه إلى قاعدة حيّة وتملأ `person_id` من
    // الخزائن الثلاث. **إضافات فقط**: كل عمود NULLable، والكود القديم يقرأ
    // `name_key` كما كان، فسقوط الترحيل لا يُسقط شيئاً قائماً.
    // والملء يمرّ بـ`people.resolveByName` نفسها التي تمرّ بها الكتابات الحيّة،
    // فلا يختلف الاسم في الترحيل عن الاسم في التسجيل.
    name: 'add-people-2026-10',
    async run(connection) {
      const people = require('../services/people.service');

      await connection.query(`
        CREATE TABLE IF NOT EXISTS people (
          id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
          name       VARCHAR(150) NOT NULL,
          name_key   VARCHAR(150) NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          UNIQUE KEY uq_people_name_key (name_key)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);

      if (!(await columnExists(connection, 'users', 'person_id'))) {
        await connection.execute('ALTER TABLE users ADD COLUMN person_id INT UNSIGNED DEFAULT NULL');
      }
      if (!(await indexExists(connection, 'users', 'idx_users_person'))) {
        await connection.execute('ALTER TABLE users ADD KEY idx_users_person (person_id)');
      }
      if (!(await constraintExists(connection, 'users', 'fk_users_person'))) {
        await connection.execute(
          'ALTER TABLE users ADD CONSTRAINT fk_users_person FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE SET NULL'
        );
      }

      if (!(await columnExists(connection, 'photo_tags', 'person_id'))) {
        await connection.execute('ALTER TABLE photo_tags ADD COLUMN person_id INT UNSIGNED DEFAULT NULL');
      }
      if (!(await indexExists(connection, 'photo_tags', 'idx_photo_tags_person'))) {
        await connection.execute('ALTER TABLE photo_tags ADD KEY idx_photo_tags_person (person_id, status)');
      }
      if (!(await constraintExists(connection, 'photo_tags', 'fk_photo_tags_person'))) {
        await connection.execute(
          'ALTER TABLE photo_tags ADD CONSTRAINT fk_photo_tags_person FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE SET NULL'
        );
      }

      if (!(await columnExists(connection, 'event_honorees', 'person_id'))) {
        await connection.execute('ALTER TABLE event_honorees ADD COLUMN person_id INT UNSIGNED DEFAULT NULL');
      }
      if (!(await indexExists(connection, 'event_honorees', 'idx_event_honorees_person'))) {
        await connection.execute('ALTER TABLE event_honorees ADD KEY idx_event_honorees_person (person_id)');
      }
      if (!(await constraintExists(connection, 'event_honorees', 'fk_event_honorees_person'))) {
        await connection.execute(
          'ALTER TABLE event_honorees ADD CONSTRAINT fk_event_honorees_person FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE SET NULL'
        );
      }

      const link = async (rows, updateSql) => {
        let linked = 0;
        for (const row of rows) {
          const personId = await people.resolveByName(row.name, connection);
          if (!personId) continue;
          await connection.execute(updateSql, [personId, row.id]);
          linked += 1;
        }
        return linked;
      };

      const [userRows] = await connection.execute(
        "SELECT id, full_name AS name FROM users WHERE person_id IS NULL AND full_name <> ''"
      );
      const [tagRows] = await connection.execute(
        "SELECT id, name FROM photo_tags WHERE person_id IS NULL AND name <> ''"
      );
      const [honoreeRows] = await connection.execute(
        "SELECT id, name FROM event_honorees WHERE person_id IS NULL AND name <> ''"
      );

      const linked =
        (await link(userRows, 'UPDATE users SET person_id = ? WHERE id = ?')) +
        (await link(tagRows, 'UPDATE photo_tags SET person_id = ? WHERE id = ?')) +
        (await link(honoreeRows, 'UPDATE event_honorees SET person_id = ? WHERE id = ?'));

      logger.info(`[migrations] add-people-2026-10: ${linked} row(s) linked to a person.`);
    }
  },
  {
    // سجلّ تدقيق الدمج (تذكرة #107): schema.sql يحمل التعريف للتنصيبات الجديدة،
    // وهذه الخطوة تضمنه لقاعدة حيّة. `from_id`/`into_id` بلا مفتاح أجنبي إلى
    // `people` عمداً — `from` يُحذف بالدمج و`into` قد يُحذف لاحقاً، والمفتاح
    // إمّا يمنع الدمج أو يمحو الأثر؛ والاسمان لقطة تبقى بعد الحذف.
    name: 'add-people-merges-2026-10',
    async run(connection) {
      if (await tableExists(connection, 'people_merges')) {
        logger.info('[migrations] add-people-merges-2026-10: already present.');
        return;
      }

      await connection.query(`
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      logger.info('[migrations] add-people-merges-2026-10: table created.');
    }
  },
  {
    // «ألبوم باسم العريس بلا مناسبة» (2026-10): ألبومٌ ثالث لا يملك مناسبة،
    // صاحبه صفّ في `people` وبلدته في `town`. schema.sql يحمل التعريف
    // للتنصيبات الجديدة؛ هذه الخطوة تعدّل الجدولين القائمين فقط:
    // event_albums.event_id يصير NULL (مفتاحه الأجنبي يبقى)، ويُضاف
    // person_id (FK إلى people بـ ON DELETE SET NULL) وtown، ويصير
    // event_photos.event_id NULL كذلك. كل جزء محروس بفحصه (وجود العمود، أو
    // قبوله NULL)، فإعادة تشغيلها على قاعدة طُبِّقت عليها no-op.
    // «ألبوم بلا مناسبة يحمل person_id» قاعدة يفرضها الكود لا القاعدة، تماماً
    // كقاعدة `event_albums` الأخرى — فلا قيد CHECK هنا.
    name: 'allow-albums-without-event-2026-10',
    async run(connection) {
      let changed = 0;

      if (!(await columnIsNullable(connection, 'event_albums', 'event_id'))) {
        await connection.query('ALTER TABLE event_albums MODIFY COLUMN event_id INT UNSIGNED DEFAULT NULL');
        changed += 1;
      }
      if (!(await columnExists(connection, 'event_albums', 'person_id'))) {
        await connection.query('ALTER TABLE event_albums ADD COLUMN person_id INT UNSIGNED DEFAULT NULL AFTER event_id');
        changed += 1;
      }
      if (!(await columnExists(connection, 'event_albums', 'town'))) {
        await connection.query('ALTER TABLE event_albums ADD COLUMN town VARCHAR(100) DEFAULT NULL AFTER person_id');
        changed += 1;
      }
      if (!(await indexExists(connection, 'event_albums', 'idx_event_albums_person'))) {
        await connection.query('ALTER TABLE event_albums ADD KEY idx_event_albums_person (person_id)');
        changed += 1;
      }
      if (!(await constraintExists(connection, 'event_albums', 'fk_event_albums_person'))) {
        await connection.query(
          'ALTER TABLE event_albums ADD CONSTRAINT fk_event_albums_person FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE SET NULL'
        );
        changed += 1;
      }
      if (!(await columnIsNullable(connection, 'event_photos', 'event_id'))) {
        await connection.query('ALTER TABLE event_photos MODIFY COLUMN event_id INT UNSIGNED DEFAULT NULL');
        changed += 1;
      }

      logger.info(
        changed
          ? `[migrations] allow-albums-without-event-2026-10: ${changed} change(s) applied.`
          : '[migrations] allow-albums-without-event-2026-10: already present.'
      );
    }
  },
  {
    // صورة الملف الشخصي (T-03). schema.sql يحمل العمود للتنصيبات الجديدة،
    // وهذه الخطوة تضمنه لقاعدة حيّة — ADD COLUMN محروس كما في كل خطوة قبله.
    // NULL هو الحالة الصحيحة لكل حساب قائم: لا صورة، ولا استنتاج لها.
    name: 'add-users-avatar-2026-10',
    async run(connection) {
      if (await columnExists(connection, 'users', 'avatar_url')) {
        logger.info('[migrations] add-users-avatar-2026-10: already present.');
        return;
      }

      await connection.execute(
        'ALTER TABLE users ADD COLUMN avatar_url VARCHAR(500) DEFAULT NULL AFTER person_id'
      );
      logger.info('[migrations] add-users-avatar-2026-10: column added.');
    }
  },
  {
    // الوسم المشروط (T-06): وصف الطالب لنفسه في الصورة، ووصفه المقترح للصورة،
    // ولحظة تأكيده أن الرقم شخصي. schema.sql يحمل الأعمدة للتنصيبات الجديدة،
    // وهذه الخطوة تضمنها لقاعدة حيّة — كل عمود داخل حارسه كما في كل خطوة قبله.
    name: 'add-photo-tags-self-description-2026-10',
    async run(connection) {
      let changed = 0;
      if (!(await columnExists(connection, 'photo_tags', 'self_description'))) {
        await connection.execute(
          'ALTER TABLE photo_tags ADD COLUMN self_description VARCHAR(200) DEFAULT NULL AFTER person_id'
        );
        changed += 1;
      }
      if (!(await columnExists(connection, 'photo_tags', 'caption_suggestion'))) {
        await connection.execute(
          'ALTER TABLE photo_tags ADD COLUMN caption_suggestion VARCHAR(200) DEFAULT NULL AFTER self_description'
        );
        changed += 1;
      }
      if (!(await columnExists(connection, 'photo_tags', 'phone_confirmed_at'))) {
        await connection.execute(
          'ALTER TABLE photo_tags ADD COLUMN phone_confirmed_at DATETIME DEFAULT NULL AFTER caption_suggestion'
        );
        changed += 1;
      }

      logger.info(
        changed
          ? `[migrations] add-photo-tags-self-description-2026-10: ${changed} column(s) added.`
          : '[migrations] add-photo-tags-self-description-2026-10: already present.'
      );
    }
  },
  {
    // فيديوهات الألبوم (T-09): جدول جديد بالتعريف نفسه الذي في schema.sql —
    // الروابط خارجية فلا أعمدة ملفات، والحالة تُخفي بلا حذف. الخطوة محروسة
    // بوجود الجدول، فإعادة تشغيلها على قاعدة طُبِّقت عليها no-op.
    name: 'create-event-videos-2026-10',
    async run(connection) {
      if (await tableExists(connection, 'event_videos')) {
        logger.info('[migrations] create-event-videos-2026-10: already present.');
        return;
      }

      await connection.query(`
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
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
      `);
      logger.info('[migrations] create-event-videos-2026-10: table created.');
    }
  },
  {
    // «أساس المناطق» (تذكرة #120): كل مناسبة وكل قرية تحمل محافظتها، والحساب
    // يحملها إن اختارها. الأعمدة تُضاف NULLable أوّلاً ثم تُعبَّأ صفوف اليوم ثم
    // تُشدَّد إلى NOT NULL بعد التحقق أن لا NULL بقي — لأن ALTER إلى NOT NULL
    // على قاعدة حيّة بصفوف قائمة يُرفض ما لم تسبقه التعبئة.
    // المحافظة القديمة الوحيدة هي النقب، وقاعدة الجدول كانت واحدة، فالتعبئة
    // لا تخمّن محافظة جديدة لأحد: بلدة معروفة ← محافظتها، واسم محافظة ← هي،
    // وما بقي (اسم بلدة غير معروف) ← أول محافظة نشطة. لا يبقى صفّ بلا محافظة.
    // و`users.region_id` يبقى NULLable بحكم التصميم: NULL تعني «لم يختر محافظة
    // بعد»، ولا استنتاج لها من `clan_town` (ملفّ شخصي لا اختيار محافظة).
    name: 'add-regions-to-events-villages-users-2026-11',
    async run(connection) {
      // 1) الأعمدة أوّلاً — NULLable، وفي الموضع نفسه الذي تحتلّه في schema.sql.
      if (!(await columnExists(connection, 'villages', 'region_id'))) {
        await connection.execute('ALTER TABLE villages ADD COLUMN region_id INT UNSIGNED DEFAULT NULL AFTER id');
      }
      if (!(await columnExists(connection, 'events', 'region_id'))) {
        await connection.execute('ALTER TABLE events ADD COLUMN region_id INT UNSIGNED DEFAULT NULL AFTER occasion_type_id');
      }
      if (!(await columnExists(connection, 'users', 'region_id'))) {
        await connection.execute('ALTER TABLE users ADD COLUMN region_id INT UNSIGNED DEFAULT NULL AFTER person_id');
      }

      // 2) أول محافظة نشطة — السقوط الأخير لأي اسم لا يعرفه جدول البلدات.
      const [[firstRegion]] = await connection.execute(
        'SELECT id FROM regions WHERE is_active = 1 ORDER BY position ASC, id ASC LIMIT 1'
      );
      const defaultRegionId = firstRegion ? firstRegion.id : null;

      // 3) القرى: محافظة بلدة البند الجامع — كل قرى اليوم تحته. وإن لم يوجد
      //    صفّ البند نفسه فالمحافظة الافتراضية.
      const [[catchAllTown]] = await connection.execute(
        'SELECT region_id FROM towns WHERE name = ? LIMIT 1',
        [VILLAGES_TOWN]
      );
      const villagesRegionId = catchAllTown ? catchAllTown.region_id : defaultRegionId;
      let villagesFilled = 0;
      if (villagesRegionId !== null) {
        const [result] = await connection.execute(
          'UPDATE villages SET region_id = ? WHERE region_id IS NULL',
          [villagesRegionId]
        );
        villagesFilled = result.affectedRows;
      }

      // 4) المناسبات: بلدة معروفة ← محافظتها، ثم اسم محافظة صريح ← هي، ثم
      //    الباقي ← الافتراضية. كل بوّابة `region_id IS NULL`، فإعادة التشغيل
      //    لا تجد ما تملؤه.
      const [byTownResult] = await connection.execute(
        `UPDATE events e JOIN towns t ON t.name = e.town
            SET e.region_id = t.region_id
          WHERE e.region_id IS NULL`
      );
      const [byRegionNameResult] = await connection.execute(
        `UPDATE events e JOIN regions r ON r.name = e.town
            SET e.region_id = r.id
          WHERE e.region_id IS NULL`
      );
      let eventsFilled = byTownResult.affectedRows + byRegionNameResult.affectedRows;
      if (defaultRegionId !== null) {
        const [result] = await connection.execute(
          'UPDATE events SET region_id = ? WHERE region_id IS NULL',
          [defaultRegionId]
        );
        eventsFilled += result.affectedRows;
      }

      // 5) الشدّ إلى NOT NULL — بعد التحقق وحده، ولكل عمود على حدة. قاعدة بلا
      //    محافظة نشطة (تنصيب مقطوع) تبقى NULLable بدل أن تسقط الترحيل كلها.
      const [[eventsNulls]] = await connection.execute(
        'SELECT COUNT(*) AS cnt FROM events WHERE region_id IS NULL'
      );
      const [[villagesNulls]] = await connection.execute(
        'SELECT COUNT(*) AS cnt FROM villages WHERE region_id IS NULL'
      );
      const eventsLeftNull = Number(eventsNulls.cnt);
      const villagesLeftNull = Number(villagesNulls.cnt);
      if (eventsLeftNull === 0 && await columnIsNullable(connection, 'events', 'region_id')) {
        await connection.execute('ALTER TABLE events MODIFY COLUMN region_id INT UNSIGNED NOT NULL');
      }
      if (villagesLeftNull === 0 && await columnIsNullable(connection, 'villages', 'region_id')) {
        await connection.execute('ALTER TABLE villages MODIFY COLUMN region_id INT UNSIGNED NOT NULL');
      }

      // 6) الفهارس ثم المفاتيح الأجنبية — كل واحد داخل حارسه.
      if (!(await indexExists(connection, 'villages', 'idx_villages_region'))) {
        await connection.execute('ALTER TABLE villages ADD KEY idx_villages_region (region_id)');
      }
      if (!(await constraintExists(connection, 'villages', 'fk_villages_region'))) {
        await connection.execute(
          `ALTER TABLE villages ADD CONSTRAINT fk_villages_region
             FOREIGN KEY (region_id) REFERENCES regions(id) ON DELETE RESTRICT`
        );
      }
      if (!(await indexExists(connection, 'events', 'idx_events_region_date'))) {
        await connection.execute('ALTER TABLE events ADD KEY idx_events_region_date (region_id, event_date)');
      }
      if (!(await constraintExists(connection, 'events', 'fk_events_region'))) {
        await connection.execute(
          `ALTER TABLE events ADD CONSTRAINT fk_events_region
             FOREIGN KEY (region_id) REFERENCES regions(id) ON DELETE RESTRICT`
        );
      }
      if (!(await indexExists(connection, 'users', 'idx_users_region'))) {
        await connection.execute('ALTER TABLE users ADD KEY idx_users_region (region_id)');
      }
      if (!(await constraintExists(connection, 'users', 'fk_users_region'))) {
        await connection.execute(
          `ALTER TABLE users ADD CONSTRAINT fk_users_region
             FOREIGN KEY (region_id) REFERENCES regions(id) ON DELETE SET NULL`
        );
      }

      if (eventsLeftNull || villagesLeftNull) {
        logger.warn(
          '[migrations] add-regions-to-events-villages-users-2026-11: '
          + `${eventsLeftNull} event(s) and ${villagesLeftNull} village(s) left without a region `
          + '(no active region to fall back to) — both columns stay nullable.'
        );
      }
      logger.info(
        `[migrations] add-regions-to-events-villages-users-2026-11: ensured columns/indexes/FKs; `
        + `${eventsFilled} event(s) and ${villagesFilled} village(s) given a region; `
        + `users.region_id stays NULL for every existing account.`
      );
    }
  },
  {
    // ظهور المناسبة (تذكرة #166، والقرار في #141): «عام» افتراضاً أو «بالرابط
    // فقط». لا تعبئة صفوف هنا: `DEFAULT 'public'` يجعل MySQL نفسه يكتب
    // `public` في كل صفّ قائم لحظة إضافة العمود، فإعادة التشغيل لا تجد ما
    // تملؤه أصلاً.
    //
    // **آمنة للتكرار بذاتها:** إضافة العمود داخل `columnExists` والفهرس داخل
    // `indexExists` — لا ALTER أعمى يُسقط الترحيل كلها في التشغيل الثاني، ولا
    // `IF NOT EXISTS` ناقص في نسخة MySQL قديمة. ولا تُعدَّل خطوة قائمة هنا.
    name: 'add-event-visibility-2026-11',
    async run(connection) {
      if (!(await columnExists(connection, 'events', 'visibility'))) {
        await connection.execute(
          "ALTER TABLE events ADD COLUMN visibility ENUM('public','link_only') NOT NULL DEFAULT 'public' AFTER status"
        );
        logger.info('[migrations] add-event-visibility-2026-11: events.visibility added.');
      }
      if (!(await indexExists(connection, 'events', 'idx_events_visibility'))) {
        await connection.execute('ALTER TABLE events ADD KEY idx_events_visibility (visibility)');
        logger.info('[migrations] add-event-visibility-2026-11: idx_events_visibility added.');
      }
      logger.info('[migrations] add-event-visibility-2026-11: ensured column/index; existing rows are public.');
    }
  },
  {
    // The proof-of-control marker for the scheduled erasure job (issue #164).
    // Only a request filed from an authenticated session may be executed
    // without a human; the no-app phone form proves nothing and must not.
    // Every existing row keeps the column DEFAULT 'public' — the database
    // never recorded which old rows came from a token, and back-filling
    // 'account' would invent the proof this column exists to carry. New
    // authenticated posts write 'account' explicitly. Guarded by columnExists
    // so a fresh install (where schema.sql already has the column) no-ops.
    name: 'add-privacy-request-source-2026-11',
    async run(connection) {
      if (await columnExists(connection, 'privacy_requests', 'source')) {
        logger.info('[migrations] add-privacy-request-source-2026-11: already present.');
        return;
      }

      await connection.execute(
        `ALTER TABLE privacy_requests
           ADD COLUMN source ENUM('account','public') NOT NULL DEFAULT 'public' AFTER request_type`
      );
      logger.info(
        '[migrations] add-privacy-request-source-2026-11: column added; '
        + 'all existing rows are source=public (unverified), not back-filled.'
      );
    }
  },
  {
    // تأكيد الحضور بحساب (تذكرة #168، والمواصفة #156، وADR-0015): علَمان على
    // نوع المناسبة وجدول `event_rsvps`.
    //
    // **آمنة للتكرار بذاتها:** كل عمود داخل `columnExists`، والجدول (مع
    // فهارسه ومفاتيحه) داخل `tableExists` — إعادة التشغيل على قاعدة طُبِّقت
    // عليها لا تُسقط الترحيل، ولا تُعدَّل خطوة قائمة هنا.
    //
    // **والنوعان المختلفان في التعبئة مقصودان:**
    //
    // - `rsvp_enabled` يُكتب **مرة واحدة في عمر القاعدة**: «عرس» و«خطوبة» بالاسم
    //   1، والباقي 0 كما هو افتراضي العمود. فلا يمحو تشغيلٌ لاحقٌ اختيارَ السوبر
    //   أدمن — وهو الفرق بينه وبين `notify_countdown` أدناه. ولأن `columnExists`
    //   وحده لا يميّز ترقيةً عن تنصيب جديد (schema.sql هناك ينشئ العمود قبل هذه
    //   الخطوة) تُكتب علامةُ «تمّت التعبئة» في `app_settings`، وهي التي تُقرأ في
    //   التشغيل التالي.
    //
    // - `show_rsvp_count` يُفرض 0 لكل نوع `tone = 'solemn'` في **كل تشغيل**، على
    //   نمط `notify_countdown` في add-reach-and-usability-schema-2026-09 حرفياً
    //   وللسبب نفسه: عدّاد حضور على عزاء لا معنى له، فالقيمة مشتقّة من النغمة
    //   لا علَماً مستقلاً. (والعلَم نفسه في المسار الإداري يُترك كما يرسله
    //   الأدمن — القاعدة الوحيدة هي هذا السطر.)
    //
    // **`event_rsvps`:** نفس تعريف schema.sql حرفياً — للتنصيبات الجديدة هناك
    // وللقواعد القائمة هنا، فلا يفترقان. و`invite_id` عمود NULL بلا FK عمداً:
    // جدول الدعوات الشخصية (`event_invites`) تذكرة أخرى غير مدموجة بعد، وإضافة
    // المرجع الآن إمّا تكسر هذه الخطوة أو تفرض كتابة جدول تلك التذكرة هنا.
    //
    // **ليس في هذه الخطوة** `visibility` (موجود أصلاً من #166) ولا `publish_at`
    // ولا `announced_at` ولا `feed_linger_days` ولا `featured_until` — كلها
    // لتذاكر أخرى غير مدموجة في هذه الشجرة.
    name: 'add-rsvp-2026-11',
    async run(connection) {
      // «هل هذا أول تشغيل للتعبئة؟» — سؤال لا يجيبه `columnExists` وحده: على
      // قاعدة قائمة يضيف ALTER العمود فيكون جديداً، وعلى تنصيب جديد أنشأه
      // schema.sql قبل هذه الخطوة أصلاً فيبدو «قديماً» وتبقى عرس مطفأة. والعلامة
      // صفٌّ واحد في `app_settings` (الجدول موجود دائماً — schema.sql ينشئه قبل
      // الخطوات)، ومفاتيحه يقرؤها `settings.service.js` من قائمة بيضاء فلا تظهر
      // لأحد. وتُكتب بعد التعبئة، فلا تُعاد أبداً ولو غيّر السوبر أدمن الأعلام.
      const RSVP_BACKFILL_MARKER = 'migration_rsvp_enabled_backfilled';
      const [[backfillMarker]] = await connection.execute(
        'SELECT setting_value FROM app_settings WHERE setting_key = ?',
        [RSVP_BACKFILL_MARKER]
      );
      const columnIsNew = !(await columnExists(connection, 'occasion_types', 'rsvp_enabled'));

      if (columnIsNew) {
        await connection.execute(
          'ALTER TABLE occasion_types ADD COLUMN rsvp_enabled TINYINT(1) NOT NULL DEFAULT 0 AFTER archive_gallery'
        );
      }

      if (columnIsNew || !backfillMarker) {
        // التعبئة الأولى وحدها — بالاسم لأنها بيانات تنصيب لا قاعدة عمل: لا شيء
        // خارج db/ يفرّق بين الأنواع بالاسم.
        const [filled] = await connection.execute(
          "UPDATE occasion_types SET rsvp_enabled = 1 WHERE name IN ('عرس', 'خطوبة')"
        );
        await connection.execute(
          `INSERT INTO app_settings (setting_key, setting_value) VALUES (?, '1')
             ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
          [RSVP_BACKFILL_MARKER]
        );
        logger.info(
          `[migrations] add-rsvp-2026-11: rsvp_enabled=1 on ${filled.affectedRows} type(s) (عرس/خطوبة) — one-time backfill.`
        );
      }

      if (!(await columnExists(connection, 'occasion_types', 'show_rsvp_count'))) {
        await connection.execute(
          'ALTER TABLE occasion_types ADD COLUMN show_rsvp_count TINYINT(1) NOT NULL DEFAULT 1 AFTER rsvp_enabled'
        );
      }
      // غير محروسة عمداً، وفي كل تشغيل — كـ`notify_countdown` تماماً: على تنصيب
      // جديد تحمل schema.sql العمود بـ`DEFAULT 1` ولا يضبطه زرع الأنواع، فحارسٌ
      // هنا كان سيترك العزاء بعدّاد حضور. هذا السطر هو الشيء الوحيد الذي يصفّره.
      const [rsvpCountResult] = await connection.execute(
        "UPDATE occasion_types SET show_rsvp_count = 0 WHERE tone = 'solemn'"
      );

      if (!(await tableExists(connection, 'event_rsvps'))) {
        await connection.query(`
          CREATE TABLE event_rsvps (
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
            KEY idx_event_rsvps_user (user_id),
            CONSTRAINT fk_event_rsvps_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
            CONSTRAINT fk_event_rsvps_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        logger.info('[migrations] add-rsvp-2026-11: event_rsvps table created.');
      }

      logger.info(
        '[migrations] add-rsvp-2026-11: ensured columns/table; '
        + `${rsvpCountResult.affectedRows} occasion_type row(s) set to show_rsvp_count=0 for tone='solemn'.`
      );
    }
  },
  {
    // جدولة النشر ونافذة البقاء (تذكرة #167): ثلاثة أعمدة، ثم تعبئة أولية واحدة.
    //
    // الأعمدة تُضاف داخل حرّاسها فإعادة التشغيل لا تُسقط الترحيل، ولا تعبئة
    // صفوف لها: `DEFAULT NULL`/`DEFAULT 0` يكتبهما MySQL نفسه على كل صفّ قائم
    // لحظة الإضافة. و`announced_at` يبقى NULL في كل صفّ قائم **عمداً**: المجدول
    // لا يقرأ إلا ما له `publish_at` غير فارغ، فلا إعلان بأثر رجعي لمناسبة
    // قديمة، ولا حاجة إلى تعبئة.
    //
    // نافذة «نجاح» 7 أيام تُملأ حين يصل العمود إلى قاعدة قديمة، أو لتثبيت
    // جديد لم يكن فيه جدول الأنواع قبل تطبيق المخطط. أمّا عمود موجود في قاعدة
    // قائمة فلا يُملأ: صيغة هذه الخطوة الأولى (`e1771e1`) لم تكتب علَماً، فلا
    // تمييز في البيانات وحدها بين ترقية اختار فيها السوبر أدمن صفراً وتثبيت
    // جديد. `migrate.js` يمرّر وجود جدول الأنواع قبل تطبيق المخطط؛ نفضّل حماية
    // الصفر في كل قاعدة قائمة، ولا نملأ 7 فيها إلا إذا أضفنا العمود نحن الآن.
    name: 'add-scheduled-publish-and-feed-linger-2026-11',
    async run(connection, { freshInstall = false } = {}) {
      if (!(await columnExists(connection, 'events', 'publish_at'))) {
        await connection.execute(
          'ALTER TABLE events ADD COLUMN publish_at DATETIME NULL DEFAULT NULL AFTER first_approved_at'
        );
        logger.info('[migrations] add-scheduled-publish-and-feed-linger-2026-11: events.publish_at added.');
      }
      if (!(await columnExists(connection, 'events', 'announced_at'))) {
        await connection.execute(
          'ALTER TABLE events ADD COLUMN announced_at DATETIME NULL DEFAULT NULL AFTER publish_at'
        );
        logger.info('[migrations] add-scheduled-publish-and-feed-linger-2026-11: events.announced_at added.');
      }
      let feedLingerAdded = false;
      if (!(await columnExists(connection, 'occasion_types', 'feed_linger_days'))) {
        await connection.execute(
          'ALTER TABLE occasion_types ADD COLUMN feed_linger_days INT NOT NULL DEFAULT 0 AFTER archive_gallery'
        );
        feedLingerAdded = true;
        logger.info('[migrations] add-scheduled-publish-and-feed-linger-2026-11: occasion_types.feed_linger_days added.');
      }

      if (feedLingerAdded || freshInstall) {
        const [celebrations] = await connection.execute(
          "UPDATE occasion_types SET feed_linger_days = 7 WHERE name = 'نجاح' AND feed_linger_days = 0"
        );
        logger.info(
          '[migrations] add-scheduled-publish-and-feed-linger-2026-11: ensured columns; '
          + `${celebrations.affectedRows} «نجاح» type(s) given a 7-day feed window.`
        );
      } else {
        logger.info(
          '[migrations] add-scheduled-publish-and-feed-linger-2026-11: ensured columns; '
          + 'existing feed window left untouched.'
        );
      }
    }
  },
  {
    // الرسائل الجاهزة لكل نوع مناسبة (تذكرة #170، المواصفة #156 — المرحلة ٢).
    //
    // **آمنة للتكرار بذاتها:** الجدول داخل `tableExists` (schema.sql ينشئه
    // للتنصيبات الجديدة، وهذه الخطوة للقواعد القائمة)، والبذرة لا تُكتب إلا
    // لنوع **بلا صفّ رسالة واحد** — فلا تستبدل رسالة موجودة، ولا تكرّر نسخة
    // ثانية على تشغيلٍ تالٍ، ولا تُلغي اختيار السوبر أدمن (تعديله أو إطفاؤه
    // أو حذفه يبقى كما هو لأن الشرط يصير كاذباً بعد أول بذرة).
    //
    // والبذرة **بالاسم** — بيانات تنصيب لا قاعدة عمل: لا شيء خارج db/ يفرّق
    // بين الأنواع الاسم (نفس قاعدة add-rsvp-2026-11 أعلاه).
    name: 'add-occasion-type-messages-2026-11',
    async run(connection) {
      if (!(await tableExists(connection, 'occasion_type_messages'))) {
        await connection.query(`
          CREATE TABLE occasion_type_messages (
            id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
            occasion_type_id  INT UNSIGNED NOT NULL,
            body              VARCHAR(300) NOT NULL,
            position          INT          NOT NULL DEFAULT 0,
            is_active         TINYINT(1)   NOT NULL DEFAULT 1,
            PRIMARY KEY (id),
            KEY idx_occasion_type_messages_type (occasion_type_id, position),
            CONSTRAINT fk_occasion_type_messages_type FOREIGN KEY (occasion_type_id) REFERENCES occasion_types(id) ON DELETE CASCADE
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        logger.info('[migrations] add-occasion-type-messages-2026-11: occasion_type_messages table created.');
      }

      // رسالتان إلى ثلاث لكل نوع مزروع، بنبرة نوعه: تهنئة على الفرح وتعزية
      // على العزاء. لا شيء هنا يقرأ هذه القائمة غير هذا الملف.
      const SEED_MESSAGES = {
        'عرس': [
          'ألف ألف مبارك، الله يبارك لهما ويبارك عليهما ويجمع بينهما في خير',
          'مبارك الفرح والزفاف، دامت الأفراح والمسرات في دياركم',
          'تهانينا الحارة، وعسى الله يتمّم على خير ويرزقهم الذرية الصالحة'
        ],
        'عزا': [
          'إنا لله وإنا إليه راجعون، لله ما أخذ وله ما أعطى، عظّم الله أجركم',
          'للمرحوم الرحمة ولأهله الصبر والسلوان',
          'تعازينا الحارة، سائلين الله أن يتغمّده بواسع رحمته ويسكنه فسيح جنانه'
        ],
        'خطوبة': [
          'ألف مبروك الخطوبة، جعلها الله مقدمة خير وفرح',
          'مبارك الخطوبة، وعسى الله يتمّم على خير ويبارك لهما'
        ],
        'نجاح': [
          'ألف مبروك النجاح، دوام التوفيق والتميّز',
          'تهانينا بتميّزكم، عسى الله يفتح لكم أبواب كل خير'
        ],
        'حج وعمرة': [
          'حجّ مبرور وذنب مغفور وسعي مشكور',
          'تقبّل الله طاعتكم، وجعله حجّاً مبروراً وعملاً متقبّلاً'
        ]
      };

      let seededMessages = 0;
      for (const [typeName, bodies] of Object.entries(SEED_MESSAGES)) {
        const [typeRows] = await connection.execute(
          'SELECT id FROM occasion_types WHERE name = ?',
          [typeName]
        );
        if (!typeRows.length) continue;

        const typeId = typeRows[0].id;
        const [[existing]] = await connection.execute(
          'SELECT COUNT(*) AS total FROM occasion_type_messages WHERE occasion_type_id = ?',
          [typeId]
        );
        // رسالة واحدة موجودة تعني «هذا النوع مُبذور أو مُدار» — لا نكتب شيئاً،
        // وإلا صار كل تشغيل يضيف نسخة جديدة من البذرة إلى ما اختاره الأدمن.
        if (Number(existing.total) > 0) continue;

        for (let index = 0; index < bodies.length; index += 1) {
          await connection.execute(
            `INSERT INTO occasion_type_messages (occasion_type_id, body, position, is_active)
             VALUES (?, ?, ?, 1)`,
            [typeId, bodies[index], index + 1]
          );
        }
        seededMessages += bodies.length;
      }

      logger.info(
        `[migrations] add-occasion-type-messages-2026-11: ensured table; seeded ${seededMessages} message(s) into types with none.`
      );
    }
  },
  {
    // «مناسبة كبرى» (تذكرة #171): عمود الإبراز وفهرسه. `schema.sql` يطبّق
    // `CREATE TABLE IF NOT EXISTS` وحده، فعمودٌ جديد على جدول قائم لا يصل إلى
    // قاعدة منصَّبة من قبل إلا من هنا. والخطوة آمنة التكرار: كل نصف منها محروس
    // بفحص وجوده (`columnExists`/`indexExists`)، فلا تُعاد كتابةٌ على تشغيل ثانٍ.
    name: 'add-event-featured-until-2026-11',
    async run(connection) {
      if (!(await columnExists(connection, 'events', 'featured_until'))) {
        await connection.query(
          'ALTER TABLE events ADD COLUMN featured_until DATE DEFAULT NULL AFTER announced_at'
        );
        logger.info('[migrations] add-event-featured-until-2026-11: events.featured_until added.');
      }

      if (!(await indexExists(connection, 'events', 'idx_events_featured'))) {
        await connection.query(
          'ALTER TABLE events ADD INDEX idx_events_featured (region_id, featured_until)'
        );
        logger.info('[migrations] add-event-featured-until-2026-11: idx_events_featured added.');
      }
    }
  },
  {
    // موضع ظهور الستوري (تذكرة #173): عمود واحد بالقيمة الافتراضية `bar`.
    // الصفوف القائمة تأخذ الافتراضي نفسه لحظة `ALTER` (‏NOT NULL DEFAULT)، فلا
    // `UPDATE` ثانٍ ولا مساس بستوري قائم. محروس بـ`columnExists` وحده: تشغيل
    // ثانٍ لا يعيد الـ`ALTER`، ولا خطوة قائمة في هذا الملف تُعدَّل.
    name: 'add-story-placement-2026-11',
    async run(connection) {
      if (await columnExists(connection, 'stories', 'placement')) return;

      await connection.query(
        "ALTER TABLE stories ADD COLUMN placement ENUM('bar','carousel','feed') NOT NULL DEFAULT 'bar' AFTER slide_duration_seconds"
      );
      logger.info('[migrations] add-story-placement-2026-11: stories.placement added (existing rows: bar).');
    }
  },
  {
    // الدعوات الشخصية (تذكرة #183): جدول `event_invites`، ثم المفتاح الأجنبي
    // `event_rsvps.invite_id` الذي أُجّل عمداً في #169 (كان عموداً بلا قيد).
    //
    // `schema.sql` ينشئ الجدولين ومعهم القيد للتنصيبات الجديدة، أمّا قاعدة قائمة
    // فجدولها `event_rsvps` موجود بلا القيد، و`CREATE TABLE IF NOT EXISTS` لا
    // يضيف شيئاً — فلا يصلها التغيير إلا من هنا. والخطوة آمنة التكرار: الجدول
    // محروس بـ`tableExists`، والفهرس بـ`indexExists`، والقيد بفحص
    // `information_schema.KEY_COLUMN_USAGE` (‏`TABLE_CONSTRAINTS` تعرف المفتاح
    // أيضاً، لكنّ `KEY_COLUMN_USAGE` تقول إلى أيّ جدول يُشير — وهو ما يهمّ هنا).
    //
    // **`ON DELETE SET NULL` هو المقصود:** حذف دعوة **لا** يحذف الجواب الذي
    // جمعته — يبقى الصفّ باسمه وعدده في «مين جاي» ويفقد الإشارة إلى دعوة لم تعد.
    // ولا صفّ قائم يفشل عند إضافة القيد: العمود لم يكتب فيه شيء قبل هذه التذكرة،
    // فكلّ ما فيه NULL.
    name: 'add-event-invites-2026-11',
    async run(connection) {
      if (!(await tableExists(connection, 'event_invites'))) {
        await connection.query(`
          CREATE TABLE event_invites (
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        logger.info('[migrations] add-event-invites-2026-11: event_invites table created.');
      }

      if (!(await indexExists(connection, 'event_rsvps', 'idx_event_rsvps_invite'))) {
        await connection.query('ALTER TABLE event_rsvps ADD INDEX idx_event_rsvps_invite (invite_id)');
        logger.info('[migrations] add-event-invites-2026-11: idx_event_rsvps_invite added.');
      }

      const [[inviteFk]] = await connection.execute(
        `SELECT COUNT(*) AS cnt FROM information_schema.KEY_COLUMN_USAGE
          WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'event_rsvps'
            AND CONSTRAINT_NAME = 'fk_event_rsvps_invite' AND REFERENCED_TABLE_NAME = 'event_invites'`
      );
      if (!Number(inviteFk.cnt)) {
        await connection.query(
          'ALTER TABLE event_rsvps ADD CONSTRAINT fk_event_rsvps_invite '
          + 'FOREIGN KEY (invite_id) REFERENCES event_invites(id) ON DELETE SET NULL'
        );
        logger.info('[migrations] add-event-invites-2026-11: fk_event_rsvps_invite added.');
      }
    }
  },
  {
    // صفحة المزوّد الغنية (تذكرة #184): خمسة أعمدة على `service_providers`
    // وثلاثة جداول ابن. `schema.sql` يطبّق `CREATE TABLE IF NOT EXISTS` وحده،
    // فالأعمدة الجديدة على جدول قائم لا تصل إلى قاعدة منصَّبة من قبل إلا من
    // هنا. والخطوة آمنة التكرار: كل عمود محروس بـ`columnExists`، وكل جدول
    // بـ`tableExists`، ويعيدان تعريفهما في `schema.sql` حرفياً — نسختان
    // لتعريف واحد لا تعريفان.
    name: 'add-provider-pages-2026-11',
    async run(connection) {
      const columns = [
        ['logo_url', 'VARCHAR(500) DEFAULT NULL'],
        ['cover_url', 'VARCHAR(500) DEFAULT NULL'],
        ['hours', 'JSON DEFAULT NULL'],
        ['is_verified', 'TINYINT(1) NOT NULL DEFAULT 0'],
        ['is_featured', 'TINYINT(1) NOT NULL DEFAULT 0']
      ];
      for (const [name, definition] of columns) {
        if (await columnExists(connection, 'service_providers', name)) continue;
        await connection.query(`ALTER TABLE service_providers ADD COLUMN ${name} ${definition}`);
        logger.info(`[migrations] add-provider-pages-2026-11: service_providers.${name} added.`);
      }

      if (!(await tableExists(connection, 'service_provider_photos'))) {
        await connection.query(`
          CREATE TABLE service_provider_photos (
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        logger.info('[migrations] add-provider-pages-2026-11: service_provider_photos table created.');
      }

      if (!(await tableExists(connection, 'service_provider_offers'))) {
        await connection.query(`
          CREATE TABLE service_provider_offers (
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        logger.info('[migrations] add-provider-pages-2026-11: service_provider_offers table created.');
      }

      if (!(await tableExists(connection, 'service_provider_products'))) {
        await connection.query(`
          CREATE TABLE service_provider_products (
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        logger.info('[migrations] add-provider-pages-2026-11: service_provider_products table created.');
      }
    }
  },
  {
    // مشاهدات المزوّد ومفضّلته (تذكرة #185): عمود العدّاد وجدولان.
    // `schema.sql` يطبّق `CREATE TABLE IF NOT EXISTS` وحده، فعمودٌ جديد على
    // جدول قائم لا يصل إلى قاعدة منصَّبة من قبل إلا من هنا. والخطوة آمنة
    // التكرار بذاتها: العمود داخل `columnExists` وكل جدول داخل `tableExists`،
    // وتعريفاهما في `schema.sql` حرفياً — نسختان لتعريف واحد لا تعريفان.
    //
    // **ولا عمود IP في أي منهما**، والتاريخ DATE من `CURDATE()` على الخادم:
    // المفتاح معرّف حساب (`u:<id>`) أو معرّف زائر عشوائي يولّده العميل
    // (`v:<...>`)، فلا يُخزَّن عنوان شبكة ولا يُشتقّ من واحد.
    name: 'add-provider-views-favorites-2026-11',
    async run(connection) {
      if (!(await columnExists(connection, 'service_providers', 'views_count'))) {
        await connection.query(
          'ALTER TABLE service_providers ADD COLUMN views_count INT UNSIGNED NOT NULL DEFAULT 0 AFTER is_featured'
        );
        logger.info('[migrations] add-provider-views-favorites-2026-11: service_providers.views_count added.');
      }

      if (!(await tableExists(connection, 'service_provider_views'))) {
        await connection.query(`
          CREATE TABLE service_provider_views (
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        logger.info('[migrations] add-provider-views-favorites-2026-11: service_provider_views table created.');
      }

      if (!(await tableExists(connection, 'provider_favorites'))) {
        await connection.query(`
          CREATE TABLE provider_favorites (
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        logger.info('[migrations] add-provider-views-favorites-2026-11: provider_favorites table created.');
      }
    }
  },
  {
    // تقييمات المزوّدين (تذكرة #186): جدولان جديدان بالتعريف نفسه الذي في
    // `schema.sql` حرفياً — نسختان لتعريف واحد لا تعريفان، و`schema.sql` يطبّق
    // `CREATE TABLE IF NOT EXISTS` وحده فمنصَّبة سابقاً لا تراه إلا من هنا.
    // الخطوة آمنة التكرار بذاتها: كل جدول داخل `tableExists`.
    name: 'add-provider-reviews-2026-11',
    async run(connection) {
      if (!(await tableExists(connection, 'provider_reviews'))) {
        await connection.query(`
          CREATE TABLE provider_reviews (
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        logger.info('[migrations] add-provider-reviews-2026-11: provider_reviews table created.');
      }

      if (!(await tableExists(connection, 'provider_review_reports'))) {
        await connection.query(`
          CREATE TABLE provider_review_reports (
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        logger.info('[migrations] add-provider-reviews-2026-11: provider_review_reports table created.');
      }
    }
  },
  {
    // ربط المزوّد بحساب مستخدم (تذكرة #187، ADR-0016): عمود واحد وفهرسه وقيده
    // الأجنبي — لا جدول جديد ولا دور رابع في `users.role`. `schema.sql` يطبّق
    // `CREATE TABLE IF NOT EXISTS` وحده، فعمودٌ جديد على جدول قائم لا يصل إلى
    // قاعدة منصَّبة من قبل إلا من هنا.
    //
    // **والخطوة آمنة التكرار بثلاثة حرّاس لا واحد:** العمود داخل `columnExists`،
    // والفهرس داخل `indexExists`، والقيد داخل `constraintExists` —
    // `ADD CONSTRAINT` بلا حارس يسقط في التشغيل الثاني (`ER_FK_DUP_NAME`)، وهذه
    // الخطوة تمرّ في كل إقلاع لا مرة واحدة. والثلاثة بتعريف `schema.sql` نفسه
    // حرفياً وبنفس الأسماء: نسختان لتعريف واحد لا تعريفان.
    name: 'add-provider-linked-account-2026-11',
    async run(connection) {
      if (!(await columnExists(connection, 'service_providers', 'linked_user_id'))) {
        await connection.query(
          'ALTER TABLE service_providers ADD COLUMN linked_user_id INT UNSIGNED DEFAULT NULL AFTER consent_channel'
        );
        logger.info('[migrations] add-provider-linked-account-2026-11: service_providers.linked_user_id added.');
      }

      if (!(await indexExists(connection, 'service_providers', 'idx_service_providers_linked_user'))) {
        await connection.query(
          'ALTER TABLE service_providers ADD KEY idx_service_providers_linked_user (linked_user_id)'
        );
        logger.info('[migrations] add-provider-linked-account-2026-11: idx_service_providers_linked_user created.');
      }

      if (!(await constraintExists(connection, 'service_providers', 'fk_service_providers_linked_user'))) {
        await connection.query(
          `ALTER TABLE service_providers
             ADD CONSTRAINT fk_service_providers_linked_user FOREIGN KEY (linked_user_id)
               REFERENCES users(id) ON DELETE SET NULL`
        );
        logger.info('[migrations] add-provider-linked-account-2026-11: fk_service_providers_linked_user created.');
      }
    }
  },
  {
    // طلبات عروض الأسعار (تذكرة #188، ADR-0016): جدول واحد بالتعريف نفسه الذي
    // في `schema.sql` حرفياً — نسختان لتعريف واحد لا تعريفان، و`schema.sql`
    // يطبّق `CREATE TABLE IF NOT EXISTS` وحده فمنصَّبة سابقاً لا تراه إلا من هنا.
    // والخطوة آمنة التكرار بذاتها: الجدول داخل `tableExists`، وقيوده الأجنبية
    // الثلاثة تُنشأ مع الجدول نفسه فلا `ADD CONSTRAINT` ثانٍ يسقط في التشغيل التالي.
    name: 'add-quote-requests-2026-11',
    async run(connection) {
      if (!(await tableExists(connection, 'quote_requests'))) {
        await connection.query(`
          CREATE TABLE quote_requests (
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        logger.info('[migrations] add-quote-requests-2026-11: quote_requests table created.');
      }
    }
  },
  {
    // تطهير رموز فئات الخدمات: بعض الصفوف أُدخلت كنص عربي («طباخ الافراح»،
    // «تصوير افراح»، «ب») أو سلسلة إيموجي متعدّدة («🍬🍰🧁»)، فتتكسّر
    // مقصوصةً داخل الدائرة 50×50px في الرئيسية. تُستبدَل برمز واحد واضح،
    // وما صار رمزاً مفرداً يُترَك كما هو حتى تكون الخطوة آمنة التكرار.
    name: 'normalize-service-category-icons-2026-11',
    async run(connection) {
      if (!(await tableExists(connection, 'service_categories'))) return;
      const [rows] = await connection.query('SELECT id, name, icon FROM service_categories');
      if (!rows.length) return;

      const segmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter('ar', { granularity: 'grapheme' })
        : null;
      const firstGrapheme = (str) => {
        if (!str) return '';
        if (segmenter) {
          const next = segmenter.segment(str)[Symbol.iterator]().next();
          return next && next.value ? next.value.segment : '';
        }
        const m = str.match(/^(?:[\uD800-\uDBFF][\uDC00-\uDFFF]|[^\u200D\uFE0F])(?:\uFE0F|\u200D(?:[\uD800-\uDBFF][\uDC00-\uDFFF]|.)\uFE0F?)*/);
        return m ? m[0] : '';
      };
      const countGraphemes = (str) => {
        if (!str) return 0;
        if (segmenter) return [...segmenter.segment(str)].length;
        return [...str].length;
      };
      const hasLettersOrDigits = (str) =>
        /[A-Za-z0-9\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(str);
      const isPictographic = (str) => {
        for (const ch of str) {
          const cp = ch.codePointAt(0);
          if ((cp >= 0x1F1E6 && cp <= 0x1FAFF) || (cp >= 0x2600 && cp <= 0x27BF) || (cp >= 0x231A && cp <= 0x23FF) || cp === 0x2B50 || cp === 0x2B55) {
            return true;
          }
        }
        return false;
      };

      const iconByNameKeyword = (text) => {
        if (/طباخ|طبخ|طها/.test(text)) return '👨‍🍳';
        if (/مصور|تصوير|كاميرا/.test(text)) return '📷';
        if (/لحام|لحوم|جزار/.test(text)) return '🥩';
        if (/طباع|دعوات|كرت|لوازم/.test(text)) return '🖨️';
        if (/حلوي|حلى|كيك|مكسر/.test(text)) return '🍰';
        return null;
      };

      let updated = 0;
      for (const row of rows) {
        const raw = String(row.icon || '').trim();
        const name = String(row.name || '').trim();
        let next = raw;

        if (!raw || hasLettersOrDigits(raw) || !isPictographic(raw)) {
          next = iconByNameKeyword(`${name} ${raw}`) || '🛠️';
        } else if (countGraphemes(raw) > 1) {
          const keywordMatch = iconByNameKeyword(name);
          const first = firstGrapheme(raw);
          next = keywordMatch || (isPictographic(first) ? first : '🛠️');
        }

        if (next !== raw) {
          await connection.execute('UPDATE service_categories SET icon = ? WHERE id = ?', [next, row.id]);
          updated += 1;
        }
      }
      if (updated > 0) {
        logger.info(`[migrations] normalize-service-category-icons-2026-11: normalized ${updated} category icon(s).`);
      }
    }
  },
  {
    name: 'add-diwans-2026-12',
    async run(connection) {
      const { familyKey, cleanDiwanDisplayName } = require('../utils/arabicName');

      if (!(await tableExists(connection, 'diwans'))) {
        await connection.execute(`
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        logger.info('[migrations] add-diwans-2026-12: diwans table created.');
      }

      if (!(await tableExists(connection, 'diwan_aliases'))) {
        await connection.execute(`
          CREATE TABLE IF NOT EXISTS diwan_aliases (
            id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
            diwan_id   INT UNSIGNED NOT NULL,
            family_key VARCHAR(150) NOT NULL,
            created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uq_diwan_aliases_key (family_key),
            KEY idx_diwan_aliases_diwan (diwan_id),
            CONSTRAINT fk_diwan_aliases_diwan FOREIGN KEY (diwan_id) REFERENCES diwans(id) ON DELETE CASCADE
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      if (!(await tableExists(connection, 'diwan_follows'))) {
        await connection.execute(`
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      if (!(await tableExists(connection, 'diwan_notices'))) {
        await connection.execute(`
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      if (!(await columnExists(connection, 'events', 'diwan_id'))) {
        await connection.execute('ALTER TABLE events ADD COLUMN diwan_id INT UNSIGNED DEFAULT NULL AFTER family_clan');
        await connection.execute('ALTER TABLE events ADD KEY idx_events_diwan (diwan_id)');
        await connection.execute(
          'ALTER TABLE events ADD CONSTRAINT fk_events_diwan FOREIGN KEY (diwan_id) REFERENCES diwans(id) ON DELETE SET NULL'
        );
        logger.info('[migrations] add-diwans-2026-12: added events.diwan_id.');
      }

      // Backfill existing approved public events that have a family_clan but no diwan_id yet.
      const [unlinked] = await connection.execute(
        `SELECT id, family_clan, region_id, town
           FROM events
          WHERE diwan_id IS NULL
            AND status = 'approved'
            AND visibility = 'public'
            AND family_clan IS NOT NULL
            AND TRIM(family_clan) <> ''
          ORDER BY id ASC`
      );
      let backfilled = 0;
      for (const ev of unlinked) {
        const key = familyKey(ev.family_clan);
        if (!key) continue;
        const [aliasRows] = await connection.execute(
          'SELECT diwan_id FROM diwan_aliases WHERE family_key = ? LIMIT 1',
          [key]
        );
        let diwanId = aliasRows[0]?.diwan_id || null;
        if (!diwanId) {
          const [existingRows] = await connection.execute(
            'SELECT id FROM diwans WHERE family_key = ? LIMIT 1',
            [key]
          );
          diwanId = existingRows[0]?.id || null;
        }
        if (!diwanId) {
          const displayName = cleanDiwanDisplayName(ev.family_clan);
          if (!displayName) continue;
          const [ins] = await connection.execute(
            `INSERT INTO diwans (name, family_key, region_id, town, is_active, is_auto)
             VALUES (?, ?, ?, ?, 1, 1)`,
            [displayName, key, ev.region_id || null, ev.town || null]
          );
          diwanId = ins.insertId;
        }
        await connection.execute(
          'INSERT IGNORE INTO diwan_aliases (diwan_id, family_key) VALUES (?, ?)',
          [diwanId, key]
        );
        await connection.execute('UPDATE events SET diwan_id = ? WHERE id = ?', [diwanId, ev.id]);
        backfilled += 1;
      }
      if (backfilled > 0) {
        logger.info(`[migrations] add-diwans-2026-12: backfilled ${backfilled} event(s) into diwans.`);
      }
    }
  },
  {
    name: 'add-diwan-majlis-posts-2026-12',
    async run(connection) {
      if (!(await tableExists(connection, 'diwan_posts'))) {
        await connection.execute(`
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
        logger.info('[migrations] add-diwan-majlis-posts-2026-12: diwan_posts created.');
      }

      if (!(await tableExists(connection, 'diwan_post_reactions'))) {
        await connection.execute(`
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      if (!(await tableExists(connection, 'diwan_post_comments'))) {
        await connection.execute(`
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }

      if (!(await tableExists(connection, 'diwan_post_reports'))) {
        await connection.execute(`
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
          ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `);
      }
    }
  },
  {
    name: 'add-stories-position-2026-12',
    async run(connection) {
      if (!(await columnExists(connection, 'stories', 'position'))) {
        await connection.execute(
          'ALTER TABLE stories ADD COLUMN position INT UNSIGNED NOT NULL DEFAULT 0 AFTER placement'
        );
        const [rows] = await connection.execute('SELECT id FROM stories ORDER BY id DESC');
        for (let index = 0; index < rows.length; index += 1) {
          await connection.execute('UPDATE stories SET position = ? WHERE id = ?', [index, rows[index].id]);
        }
        logger.info('[migrations] add-stories-position-2026-12: stories.position added and backfilled.');
      }
    }
  }
];

module.exports = steps;
