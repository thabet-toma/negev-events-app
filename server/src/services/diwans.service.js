'use strict';

const db = require('../db/pool');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const {
  DIWAN_POST_CATEGORIES,
  DIWAN_POST_REACTION_TYPES,
  DIWAN_POST_REPORT_THRESHOLD
} = require('../constants');
const cloudinary = require('./cloudinary.service');
const adminScope = require('./adminScope.service');
const townsService = require('./towns.service');
const {
  nameKey,
  searchVariants,
  familyKey,
  cleanDiwanDisplayName
} = require('../utils/arabicName');
const { absoluteMediaUrl } = require('../utils/mediaUrl');

function eventsService() {
  return require('./events.service');
}

function albumsService() {
  return require('./albums.service');
}

function activityService() {
  return require('./activity.service');
}

function wazeUrlFor(latitude, longitude) {
  if (latitude === null || latitude === undefined || longitude === null || longitude === undefined) {
    return null;
  }
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
}

function formatDiwanSummary(row, user = null, { engagementRank = null } = {}) {
  const userId = user ? Number(user.id) : null;
  const coverUrl = row.cover_url ? absoluteMediaUrl(row.cover_url) : null;
  const versionTag = row.updated_at ? new Date(row.updated_at).getTime() : 0;
  const cardImageUrl = absoluteMediaUrl(`/api/diwans/${row.id}/card.png${versionTag ? `?v=${versionTag}` : ''}`);
  const engagementScore = Number(row.engagement_score || 0);
  const rank = engagementScore > 0 ? engagementRank : null;
  return {
    id: row.id,
    name: row.name,
    family_key: row.family_key,
    region_id: row.region_id ?? null,
    region_name: row.region_name ?? null,
    town: row.town ?? null,
    description: row.description ?? null,
    cover_url: coverUrl,
    card_image_url: cardImageUrl,
    theme_index: Math.abs(Number(row.id) || 0) % 4,
    location_name: row.location_name ?? null,
    latitude: row.latitude !== null && row.latitude !== undefined ? Number(row.latitude) : null,
    longitude: row.longitude !== null && row.longitude !== undefined ? Number(row.longitude) : null,
    waze_url: wazeUrlFor(row.latitude, row.longitude),
    is_active: Boolean(row.is_active),
    is_featured: Boolean(row.is_featured),
    is_auto: Boolean(row.is_auto),
    position: Number(row.position || 0),
    upcoming_count: Number(row.upcoming_count || 0),
    total_events_count: Number(row.total_events_count || 0),
    albums_count: Number(row.albums_count || 0),
    followers_count: Number(row.followers_count || 0),
    active_notices_count: Number(row.active_notices_count || 0),
    posts_count: Number(row.posts_count || 0),
    engagement_score: engagementScore,
    engagement_rank: rank,
    is_most_active: rank === 1 && engagementScore > 0,
    is_followed: Boolean(row.is_followed),
    can_manage_notices: Boolean(
      userId && (
        user.role === 'super_admin'
        || (row.manager_user_id && Number(row.manager_user_id) === userId)
      )
    ),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function diwanEngagementScoreSql(visibleE) {
  return `(
    (SELECT COUNT(*) FROM reactions er JOIN events e ON e.id = er.event_id WHERE e.diwan_id = d.id AND ${visibleE})
    + (SELECT COUNT(*) FROM congratulations c JOIN events e ON e.id = c.event_id WHERE e.diwan_id = d.id AND ${visibleE} AND c.status = 'approved')
    + (SELECT COUNT(*) FROM event_rsvps rv JOIN events e ON e.id = rv.event_id WHERE e.diwan_id = d.id AND ${visibleE})
    + (SELECT COUNT(*) FROM event_reminders rm JOIN events e ON e.id = rm.event_id WHERE e.diwan_id = d.id AND ${visibleE})
    + (SELECT COUNT(*) FROM diwan_follows df WHERE df.diwan_id = d.id) * 2
    + (SELECT COUNT(*) FROM diwan_posts dp WHERE dp.diwan_id = d.id AND dp.status = 'approved') * 3
    + (SELECT COUNT(*) FROM diwan_post_reactions dpr JOIN diwan_posts dp ON dp.id = dpr.post_id WHERE dp.diwan_id = d.id AND dp.status = 'approved')
    + (SELECT COUNT(*) FROM diwan_post_comments dpc JOIN diwan_posts dp ON dp.id = dpc.post_id WHERE dp.diwan_id = d.id AND dp.status = 'approved' AND dpc.status = 'approved') * 2
  )`;
}

function diwanMetricColumnsSql(visibleE, spanEndE, publicMediaExists, userId = null) {
  return `
    (SELECT COUNT(*) FROM events e WHERE e.diwan_id = d.id AND ${visibleE} AND ${spanEndE} >= CURDATE()) AS upcoming_count,
    (SELECT COUNT(*) FROM events e WHERE e.diwan_id = d.id AND ${visibleE}) AS total_events_count,
    (SELECT COUNT(*) FROM event_albums al
       JOIN events e ON e.id = al.event_id
       LEFT JOIN occasion_types ot ON ot.id = e.occasion_type_id
      WHERE al.is_published = 1
        AND e.diwan_id = d.id
        AND ${visibleE}
        AND ot.archive_gallery = 1
        AND ${spanEndE} < CURDATE()
        AND ${publicMediaExists}) AS albums_count,
    (SELECT COUNT(*) FROM diwan_follows df WHERE df.diwan_id = d.id) AS followers_count,
    (SELECT COUNT(*) FROM diwan_notices dn WHERE dn.diwan_id = d.id AND (dn.expires_at IS NULL OR dn.expires_at >= CURDATE())) AS active_notices_count,
    (SELECT COUNT(*) FROM diwan_posts dp WHERE dp.diwan_id = d.id AND dp.status = 'approved') AS posts_count,
    ${diwanEngagementScoreSql(visibleE)} AS engagement_score,
    ${userId ? 'EXISTS (SELECT 1 FROM diwan_follows df WHERE df.diwan_id = d.id AND df.user_id = ?) AS is_followed' : '0 AS is_followed'}
  `;
}

function diwanMetricParams(clock, userId = null) {
  // upcoming (1) + total (1) + albums (1) + engagement (4) = 7 clock bindings (+ userId)
  return [clock, clock, clock, clock, clock, clock, clock, ...(userId ? [userId] : [])];
}

async function computeEngagementRanks({ visibleE, spanEndE, clock, regionId = null, allRegions = true } = {}) {
  const conditions = [
    'd.is_active = 1',
    `(d.is_auto = 0 OR EXISTS (SELECT 1 FROM events e WHERE e.diwan_id = d.id AND ${visibleE}))`
  ];
  const whereParams = [clock];
  if (!allRegions && regionId !== null && regionId !== undefined) {
    conditions.push('(d.region_id IS NULL OR d.region_id = ?)');
    whereParams.push(regionId);
  }
  const rows = await db.query(
    `SELECT d.id,
            ${diwanEngagementScoreSql(visibleE)} AS engagement_score,
            (SELECT COUNT(*) FROM events e WHERE e.diwan_id = d.id AND ${visibleE} AND ${spanEndE} >= CURDATE()) AS upcoming_count,
            (SELECT COUNT(*) FROM diwan_follows df WHERE df.diwan_id = d.id) AS followers_count
       FROM diwans d
      WHERE ${conditions.join(' AND ')}
      HAVING engagement_score > 0
      ORDER BY engagement_score DESC, upcoming_count DESC, followers_count DESC, d.is_featured DESC, d.id ASC
      LIMIT 3`,
    [clock, clock, clock, clock, clock, ...whereParams]
  );
  const rankMap = new Map();
  rows.forEach((r, idx) => {
    rankMap.set(Number(r.id), idx + 1);
  });
  return rankMap;
}

/**
 * يربط مناسبة منشورة بديوان عائلتها (عبر `diwan_aliases` ثم `diwans`)، أو
 * ينشئ لها ديواناً تلقائياً إن لم يوجد من قبل. لا ينشئ ديواناً لمناسبة بلا
 * عائلة أو لمناسبة غير معتمدة/مخفية عند الاستدعاء المباشر من مسارات النشر.
 */
async function resolveOrCreateForEvent(event, connection = null) {
  if (!event || !event.family_clan) return null;
  const key = familyKey(event.family_clan);
  if (!key) return null;

  const execQuery = async (sql, params) => {
    if (connection) {
      const [rows] = await connection.execute(sql, params);
      return rows;
    }
    return db.query(sql, params);
  };
  const execUpdate = async (sql, params) => {
    if (connection) {
      const [res] = await connection.execute(sql, params);
      return res;
    }
    return db.execute(sql, params);
  };

  let diwanId = null;
  const aliasRows = await execQuery(
    'SELECT diwan_id FROM diwan_aliases WHERE family_key = ? LIMIT 1',
    [key]
  );
  if (aliasRows.length) {
    diwanId = aliasRows[0].diwan_id;
  } else {
    const existingRows = await execQuery(
      'SELECT id FROM diwans WHERE family_key = ? LIMIT 1',
      [key]
    );
    if (existingRows.length) {
      diwanId = existingRows[0].id;
    }
  }

  if (!diwanId) {
    const displayName = cleanDiwanDisplayName(event.family_clan) || `ديوان آل ${key}`;
    try {
      const ins = await execUpdate(
        `INSERT INTO diwans (name, family_key, region_id, town, is_active, is_auto)
         VALUES (?, ?, ?, ?, 1, 1)`,
        [displayName, key, event.region_id || null, event.town || null]
      );
      diwanId = ins.insertId;
    } catch (err) {
      if (err && err.code === 'ER_DUP_ENTRY') {
        const retry = await execQuery('SELECT id FROM diwans WHERE family_key = ? LIMIT 1', [key]);
        diwanId = retry[0]?.id || null;
      } else {
        throw err;
      }
    }
  }

  if (!diwanId) return null;

  await execUpdate(
    'INSERT IGNORE INTO diwan_aliases (diwan_id, family_key) VALUES (?, ?)',
    [diwanId, key]
  );

  if (event.id) {
    await execUpdate('UPDATE events SET diwan_id = ? WHERE id = ?', [diwanId, event.id]);
  }

  const diwanRows = await execQuery('SELECT * FROM diwans WHERE id = ? LIMIT 1', [diwanId]);
  return diwanRows[0] || null;
}

/**
 * يعيد ربط مناسبة معتمدة عامة بديوانها إذا تغيّر اسم العائلة بعد النشر.
 */
async function syncEventDiwan(eventId) {
  const row = await db.queryOne(
    'SELECT id, family_clan, region_id, town, status, visibility FROM events WHERE id = ?',
    [eventId]
  );
  if (!row || row.status !== 'approved' || row.visibility !== 'public') return null;
  return resolveOrCreateForEvent(row);
}

async function listPublicDiwans({
  search = null,
  town = null,
  regionId = null,
  allRegions = false,
  followedOnly = false,
  sort = 'engagement',
  user = null,
  page = 1,
  limit = 30
} = {}) {
  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 30, 1), 100);
  const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const userId = user ? Number(user.id) : null;

  if (followedOnly && !userId) {
    return { diwans: [], pagination: { page: safePage, limit: safeLimit, total: 0, totalPages: 0 } };
  }

  const ev = eventsService();
  const clock = ev.publishNowClock();
  const visibleE = ev.PUBLIC_EVENT_VISIBLE_SQL_E;
  const spanEndE = ev.EVENT_SPAN_END_SQL_E;
  const publicMediaExists =
    "(EXISTS (SELECT 1 FROM event_photos med WHERE med.album_id = al.id AND med.status = 'approved')"
    + " OR EXISTS (SELECT 1 FROM event_videos medv WHERE medv.album_id = al.id AND medv.status = 'approved'))";

  const conditions = [
    'd.is_active = 1',
    `(d.is_auto = 0 OR EXISTS (SELECT 1 FROM events e WHERE e.diwan_id = d.id AND ${visibleE}))`
  ];
  const whereParams = [clock];

  if (!allRegions && regionId !== null && regionId !== undefined) {
    conditions.push('(d.region_id IS NULL OR d.region_id = ?)');
    whereParams.push(regionId);
  }

  if (town) {
    conditions.push('d.town = ?');
    whereParams.push(town);
  }

  if (followedOnly && userId) {
    conditions.push('EXISTS (SELECT 1 FROM diwan_follows df WHERE df.diwan_id = d.id AND df.user_id = ?)');
    whereParams.push(userId);
  }

  if (search && String(search).trim()) {
    const raw = String(search).trim();
    const variants = searchVariants(raw);
    const fKey = familyKey(raw);
    const likeParts = [];
    for (const v of variants) {
      const term = `%${ev.escapeLike(v)}%`;
      likeParts.push('d.name LIKE ? ESCAPE \'\\\\\'');
      whereParams.push(term);
      likeParts.push('d.town LIKE ? ESCAPE \'\\\\\'');
      whereParams.push(term);
    }
    if (fKey) {
      const fTerm = `%${ev.escapeLike(fKey)}%`;
      likeParts.push('d.family_key LIKE ? ESCAPE \'\\\\\'');
      whereParams.push(fTerm);
      likeParts.push('EXISTS (SELECT 1 FROM diwan_aliases da WHERE da.diwan_id = d.id AND da.family_key LIKE ? ESCAPE \'\\\\\')');
      whereParams.push(fTerm);
    } else {
      const kTerm = `%${ev.escapeLike(nameKey(raw))}%`;
      likeParts.push('d.family_key LIKE ? ESCAPE \'\\\\\'');
      whereParams.push(kTerm);
    }
    conditions.push(`(${likeParts.join(' OR ')})`);
  }

  const whereClause = conditions.join(' AND ');
  const [countRow, rankMap] = await Promise.all([
    db.queryOne(`SELECT COUNT(*) AS total FROM diwans d WHERE ${whereClause}`, whereParams),
    computeEngagementRanks({ visibleE, spanEndE, clock, regionId, allRegions })
  ]);
  const total = Number(countRow.total || 0);

  const orderBy = sort === 'upcoming'
    ? 'upcoming_count DESC, engagement_score DESC, total_events_count DESC, d.is_featured DESC, d.id ASC'
    : sort === 'followers'
      ? 'followers_count DESC, engagement_score DESC, upcoming_count DESC, d.is_featured DESC, d.id ASC'
      : 'engagement_score DESC, upcoming_count DESC, followers_count DESC, d.is_featured DESC, d.id ASC';

  const offset = (safePage - 1) * safeLimit;
  const selectParams = [
    ...diwanMetricParams(clock, userId),
    ...whereParams,
    safeLimit,
    offset
  ];

  const rows = await db.query(
    `SELECT d.*, r.name AS region_name,
            ${diwanMetricColumnsSql(visibleE, spanEndE, publicMediaExists, userId)}
       FROM diwans d
       LEFT JOIN regions r ON r.id = d.region_id
      WHERE ${whereClause}
      ORDER BY ${orderBy}
      LIMIT ? OFFSET ?`,
    selectParams
  );

  // تحقق صلاحية إدارة التنويهات أيضاً لأدمن البلدة ضمن نطاقه.
  let adminTownsSet = null;
  if (user && user.role === 'admin') {
    adminTownsSet = new Set(await adminScope.getAdminTowns(user.id));
  }

  const diwans = rows.map(row => {
    const shaped = formatDiwanSummary(row, user, {
      engagementRank: rankMap.get(Number(row.id)) || null
    });
    if (adminTownsSet && row.town && adminTownsSet.has(row.town)) {
      shaped.can_manage_notices = true;
    }
    return shaped;
  });

  return {
    diwans,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit)
    }
  };
}

async function assertCanManageNotices(diwanId, user) {
  if (!user) throw ApiError.notFound('الديوان غير موجود');
  const diwan = await db.queryOne('SELECT * FROM diwans WHERE id = ?', [diwanId]);
  if (!diwan) throw ApiError.notFound('الديوان غير موجود');

  if (user.role === 'super_admin') return diwan;
  if (diwan.manager_user_id && Number(diwan.manager_user_id) === Number(user.id)) {
    return diwan;
  }
  if (user.role === 'admin' && diwan.town) {
    const towns = await adminScope.getAdminTowns(user.id);
    if (towns.includes(diwan.town)) return diwan;
  }
  throw ApiError.notFound('الديوان غير موجود');
}

async function getPublicDiwan(diwanId, {
  user = null,
  tab = 'upcoming',
  occasionTypeId = null,
  page = 1,
  limit = 30,
  legacyOnly = false
} = {}) {
  const ev = eventsService();
  const clock = ev.publishNowClock();
  const visibleE = ev.PUBLIC_EVENT_VISIBLE_SQL_E;
  const visibleEvents = ev.PUBLIC_EVENT_VISIBLE_SQL_EVENTS;
  const spanEndE = ev.EVENT_SPAN_END_SQL_E;
  const spanEndEvents = ev.EVENT_SPAN_END_SQL_EVENTS;
  const publicMediaExists =
    "(EXISTS (SELECT 1 FROM event_photos med WHERE med.album_id = al.id AND med.status = 'approved')"
    + " OR EXISTS (SELECT 1 FROM event_videos medv WHERE medv.album_id = al.id AND medv.status = 'approved'))";
  const userId = user ? Number(user.id) : null;

  const [row, rankMap] = await Promise.all([
    db.queryOne(
      `SELECT d.*, r.name AS region_name,
              ${diwanMetricColumnsSql(visibleE, spanEndE, publicMediaExists, userId)}
         FROM diwans d
         LEFT JOIN regions r ON r.id = d.region_id
        WHERE d.id = ? AND d.is_active = 1`,
      [...diwanMetricParams(clock, userId), diwanId]
    ),
    computeEngagementRanks({ visibleE, spanEndE, clock, allRegions: true })
  ]);

  if (!row) throw ApiError.notFound('الديوان غير موجود');

  const diwan = formatDiwanSummary(row, user, {
    engagementRank: rankMap.get(Number(row.id)) || null
  });
  if (user && user.role === 'admin' && row.town) {
    const towns = await adminScope.getAdminTowns(user.id);
    if (towns.includes(row.town)) diwan.can_manage_notices = true;
  }

  const [notices, albums, occasionTypes, initialPosts] = await Promise.all([
    db.query(
      `SELECT dn.id, dn.diwan_id, dn.title, dn.body, dn.is_pinned, dn.expires_at, dn.created_by, dn.created_at,
              u.full_name AS author_name
         FROM diwan_notices dn
         LEFT JOIN users u ON u.id = dn.created_by
        WHERE dn.diwan_id = ? AND (dn.expires_at IS NULL OR dn.expires_at >= CURDATE())
        ORDER BY dn.is_pinned DESC, dn.created_at DESC
        LIMIT 20`,
      [diwanId]
    ),
    albumsService().listPublicAlbumsForDiwan(diwanId, { limit: 50 }),
    db.query(
      `SELECT DISTINCT ot.id, ot.name, ot.icon, ot.color, ot.position
         FROM events e
         JOIN occasion_types ot ON ot.id = e.occasion_type_id
        WHERE e.diwan_id = ? AND ${visibleE} AND ot.is_active = 1
        ORDER BY ot.position ASC, ot.id ASC`,
      [diwanId, clock]
    ),
    listDiwanPosts(diwanId, { user, page: 1, limit: 15, skipDiwanCheck: true })
  ]);

  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 30, 1), 100);
  const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const offset = (safePage - 1) * safeLimit;

  const eventConditions = ['events.diwan_id = ?', visibleEvents];
  const eventParams = [diwanId, clock];

  if (tab === 'upcoming') {
    eventConditions.push(`${spanEndEvents} >= CURDATE()`);
  }

  const typeFilterIds = await ev.resolveTypeFilterIds({
    legacyOnly,
    occasionTypeIds: occasionTypeId ? [occasionTypeId] : null
  });

  let eventsList = [];
  let totalEvents = 0;

  if (!typeFilterIds || typeFilterIds.length > 0) {
    if (typeFilterIds) {
      eventConditions.push(`events.occasion_type_id IN (${typeFilterIds.map(() => '?').join(',')})`);
      eventParams.push(...typeFilterIds);
    }
    const whereClause = eventConditions.join(' AND ');
    const countRow = await db.queryOne(`SELECT COUNT(*) AS total FROM events WHERE ${whereClause}`, eventParams);
    totalEvents = Number(countRow.total || 0);

    const orderClause = tab === 'upcoming'
      ? 'events.event_date ASC, events.id ASC'
      : `((${spanEndEvents}) >= CURDATE()) DESC,
         CASE WHEN (${spanEndEvents}) >= CURDATE() THEN events.event_date END ASC,
         CASE WHEN (${spanEndEvents}) < CURDATE() THEN events.event_date END DESC,
         events.id DESC`;

    const eventRows = await db.query(
      `SELECT ${ev.LIST_COLUMNS}, villages.name AS village_name,
              (${spanEndEvents} < CURDATE()) AS is_ended,
              (${ev.EVENT_FEATURED_ACTIVE_SQL_EVENTS}) AS is_featured
         FROM events
         LEFT JOIN villages ON villages.id = events.village_id
        WHERE ${whereClause}
        ORDER BY ${orderClause}
        LIMIT ? OFFSET ?`,
      [...eventParams, safeLimit, offset]
    );
    eventsList = await ev.hydratePublicEventRows(eventRows, userId);
  }

  return {
    diwan,
    notices: notices.map(n => ({
      ...n,
      is_pinned: Boolean(n.is_pinned)
    })),
    occasion_types: occasionTypes,
    events: eventsList,
    events_pagination: {
      page: safePage,
      limit: safeLimit,
      total: totalEvents,
      totalPages: Math.ceil(totalEvents / safeLimit)
    },
    albums,
    posts: initialPosts.posts,
    posts_pagination: initialPosts.pagination
  };
}

async function followDiwan(diwanId, userId) {
  const diwan = await db.queryOne('SELECT id FROM diwans WHERE id = ? AND is_active = 1', [diwanId]);
  if (!diwan) throw ApiError.notFound('الديوان غير موجود');
  await db.execute(
    'INSERT IGNORE INTO diwan_follows (diwan_id, user_id) VALUES (?, ?)',
    [diwanId, userId]
  );
  const countRow = await db.queryOne('SELECT COUNT(*) AS total FROM diwan_follows WHERE diwan_id = ?', [diwanId]);
  return { is_followed: true, followers_count: Number(countRow.total || 0) };
}

async function unfollowDiwan(diwanId, userId) {
  const diwan = await db.queryOne('SELECT id FROM diwans WHERE id = ? AND is_active = 1', [diwanId]);
  if (!diwan) throw ApiError.notFound('الديوان غير موجود');
  await db.execute('DELETE FROM diwan_follows WHERE diwan_id = ? AND user_id = ?', [diwanId, userId]);
  const countRow = await db.queryOne('SELECT COUNT(*) AS total FROM diwan_follows WHERE diwan_id = ?', [diwanId]);
  return { is_followed: false, followers_count: Number(countRow.total || 0) };
}

async function listMyManagedDiwans(userId) {
  const ev = eventsService();
  const clock = ev.publishNowClock();
  const visibleE = ev.PUBLIC_EVENT_VISIBLE_SQL_E;
  const spanEndE = ev.EVENT_SPAN_END_SQL_E;

  const rows = await db.query(
    `SELECT d.*, r.name AS region_name,
            (SELECT COUNT(*) FROM events e WHERE e.diwan_id = d.id AND ${visibleE} AND ${spanEndE} >= CURDATE()) AS upcoming_count,
            (SELECT COUNT(*) FROM events e WHERE e.diwan_id = d.id AND ${visibleE}) AS total_events_count,
            0 AS albums_count,
            (SELECT COUNT(*) FROM diwan_follows df WHERE df.diwan_id = d.id) AS followers_count,
            (SELECT COUNT(*) FROM diwan_notices dn WHERE dn.diwan_id = d.id AND (dn.expires_at IS NULL OR dn.expires_at >= CURDATE())) AS active_notices_count,
            EXISTS (SELECT 1 FROM diwan_follows df WHERE df.diwan_id = d.id AND df.user_id = ?) AS is_followed
       FROM diwans d
       LEFT JOIN regions r ON r.id = d.region_id
      WHERE d.manager_user_id = ? AND d.is_active = 1
      ORDER BY d.id ASC`,
    [clock, clock, userId, userId]
  );
  return rows.map(row => formatDiwanSummary(row, { id: userId, role: 'user' }));
}

async function createNotice(diwanId, user, { title, body, is_pinned = false, expires_at = null }) {
  const diwan = await assertCanManageNotices(diwanId, user);
  const res = await db.execute(
    `INSERT INTO diwan_notices (diwan_id, title, body, is_pinned, expires_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [diwan.id, title, body, is_pinned ? 1 : 0, expires_at || null, user.id]
  );
  const notice = await db.queryOne(
    `SELECT dn.id, dn.diwan_id, dn.title, dn.body, dn.is_pinned, dn.expires_at, dn.created_by, dn.created_at,
            u.full_name AS author_name
       FROM diwan_notices dn
       LEFT JOIN users u ON u.id = dn.created_by
      WHERE dn.id = ?`,
    [res.insertId]
  );
  return { notice: { ...notice, is_pinned: Boolean(notice.is_pinned) }, diwan };
}

async function updateNotice(diwanId, noticeId, user, patch) {
  const diwan = await assertCanManageNotices(diwanId, user);
  const existing = await db.queryOne(
    'SELECT * FROM diwan_notices WHERE id = ? AND diwan_id = ?',
    [noticeId, diwan.id]
  );
  if (!existing) throw ApiError.notFound('التنويه غير موجود');

  const assignments = [];
  const params = [];
  if (patch.title !== undefined) { assignments.push('title = ?'); params.push(patch.title); }
  if (patch.body !== undefined) { assignments.push('body = ?'); params.push(patch.body); }
  if (patch.is_pinned !== undefined) { assignments.push('is_pinned = ?'); params.push(patch.is_pinned ? 1 : 0); }
  if (patch.expires_at !== undefined) { assignments.push('expires_at = ?'); params.push(patch.expires_at || null); }

  if (assignments.length) {
    params.push(noticeId);
    await db.execute(`UPDATE diwan_notices SET ${assignments.join(', ')} WHERE id = ?`, params);
  }
  const updated = await db.queryOne(
    `SELECT dn.id, dn.diwan_id, dn.title, dn.body, dn.is_pinned, dn.expires_at, dn.created_by, dn.created_at,
            u.full_name AS author_name
       FROM diwan_notices dn
       LEFT JOIN users u ON u.id = dn.created_by
      WHERE dn.id = ?`,
    [noticeId]
  );
  return { ...updated, is_pinned: Boolean(updated.is_pinned) };
}

async function deleteNotice(diwanId, noticeId, user) {
  const diwan = await assertCanManageNotices(diwanId, user);
  const existing = await db.queryOne(
    'SELECT id FROM diwan_notices WHERE id = ? AND diwan_id = ?',
    [noticeId, diwan.id]
  );
  if (!existing) throw ApiError.notFound('التنويه غير موجود');
  await db.execute('DELETE FROM diwan_notices WHERE id = ?', [noticeId]);
}

// --- Admin management -------------------------------------------------

async function assertDiwanInAdminScope(user, diwanId) {
  const diwan = await db.queryOne('SELECT * FROM diwans WHERE id = ?', [diwanId]);
  if (!diwan) throw ApiError.notFound('الديوان غير موجود');
  if (user.role === 'super_admin') return diwan;
  if (user.role === 'admin' && diwan.town) {
    const towns = await adminScope.getAdminTowns(user.id);
    if (towns.includes(diwan.town)) return diwan;
  }
  throw ApiError.notFound('الديوان غير موجود');
}

async function listAdminDiwans(user, { search = null, town = null, page = 1, limit = 50 } = {}) {
  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 50, 1), 100);
  const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);

  const conditions = [];
  const params = [];

  if (user.role !== 'super_admin') {
    const allowedTowns = await adminScope.getAdminTowns(user.id);
    if (!allowedTowns.length) {
      return { diwans: [], pagination: { page: safePage, limit: safeLimit, total: 0, totalPages: 0 } };
    }
    conditions.push(`d.town IN (${allowedTowns.map(() => '?').join(',')})`);
    params.push(...allowedTowns);
  }

  if (town) {
    conditions.push('d.town = ?');
    params.push(town);
  }

  if (search && String(search).trim()) {
    const ev = eventsService();
    const raw = String(search).trim();
    const fKey = familyKey(raw);
    const term = `%${ev.escapeLike(raw)}%`;
    const keyTerm = `%${ev.escapeLike(fKey || nameKey(raw))}%`;
    conditions.push('(d.name LIKE ? ESCAPE \'\\\\\' OR d.town LIKE ? ESCAPE \'\\\\\' OR d.family_key LIKE ? ESCAPE \'\\\\\')');
    params.push(term, term, keyTerm);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRow = await db.queryOne(`SELECT COUNT(*) AS total FROM diwans d ${whereClause}`, params);
  const total = Number(countRow.total || 0);
  const offset = (safePage - 1) * safeLimit;

  const rows = await db.query(
    `SELECT d.*, r.name AS region_name,
            u.full_name AS manager_name, u.phone_number AS manager_phone,
            (SELECT COUNT(*) FROM events e WHERE e.diwan_id = d.id AND e.status = 'approved') AS events_count,
            (SELECT COUNT(*) FROM diwan_follows df WHERE df.diwan_id = d.id) AS followers_count,
            (SELECT COUNT(*) FROM diwan_notices dn WHERE dn.diwan_id = d.id AND (dn.expires_at IS NULL OR dn.expires_at >= CURDATE())) AS notices_count
       FROM diwans d
       LEFT JOIN regions r ON r.id = d.region_id
       LEFT JOIN users u ON u.id = d.manager_user_id
       ${whereClause}
      ORDER BY d.is_featured DESC, d.is_active DESC, events_count DESC, d.id DESC
      LIMIT ? OFFSET ?`,
    [...params, safeLimit, offset]
  );

  return {
    diwans: rows.map(row => ({
      ...formatDiwanSummary(row, user),
      events_count: Number(row.events_count || 0),
      notices_count: Number(row.notices_count || 0),
      manager: row.manager_user_id ? {
        id: row.manager_user_id,
        full_name: row.manager_name || null,
        phone_number: row.manager_phone || null
      } : null
    })),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit)
    }
  };
}

async function resolveRegionForTown(townName, explicitRegionId = null) {
  if (explicitRegionId) return explicitRegionId;
  if (!townName) return null;
  const row = await db.queryOne('SELECT region_id FROM towns WHERE name = ? LIMIT 1', [townName]);
  if (row) return row.region_id;
  const reg = await db.queryOne('SELECT id FROM regions WHERE name = ? LIMIT 1', [townName]);
  return reg ? reg.id : null;
}

async function createAdminDiwan(user, data) {
  const rawName = String(data.name || '').trim();
  if (!rawName) throw ApiError.badRequest('اسم الديوان مطلوب');

  if (user.role !== 'super_admin') {
    if (!data.town) throw ApiError.badRequest('البلدة مطلوبة');
    const allowed = await adminScope.getAdminTowns(user.id);
    if (!allowed.includes(data.town)) throw ApiError.notFound('البلدة خارج نطاقك');
  }

  const fKey = familyKey(data.family_key || rawName);
  if (!fKey) throw ApiError.badRequest('مفتاح العائلة غير صالح');

  const dupAlias = await db.queryOne('SELECT diwan_id FROM diwan_aliases WHERE family_key = ? LIMIT 1', [fKey]);
  const dupDiwan = await db.queryOne('SELECT id FROM diwans WHERE family_key = ? LIMIT 1', [fKey]);
  if (dupAlias || dupDiwan) {
    throw ApiError.conflict('يوجد ديوان مسجّل لهذه العائلة بالفعل');
  }

  const town = data.town || null;
  if (town && !(await townsService.isActiveTown(town))) {
    throw ApiError.badRequest('البلدة غير معروفة');
  }
  const regionId = await resolveRegionForTown(town, data.region_id || null);

  const res = await db.execute(
    `INSERT INTO diwans
       (name, family_key, region_id, town, description, location_name, latitude, longitude, is_active, is_featured, is_auto, position)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    [
      rawName,
      fKey,
      regionId,
      town,
      data.description ?? null,
      data.location_name ?? null,
      data.latitude ?? null,
      data.longitude ?? null,
      data.is_active === undefined ? 1 : (data.is_active ? 1 : 0),
      data.is_featured ? 1 : 0,
      Number.isFinite(Number(data.position)) ? Number(data.position) : 0
    ]
  );

  await db.execute('INSERT IGNORE INTO diwan_aliases (diwan_id, family_key) VALUES (?, ?)', [res.insertId, fKey]);

  // اربط أي مناسبة قائمة بنفس المفتاح بهذا الديوان الجديد.
  const unlinked = await db.query(
    "SELECT id, family_clan FROM events WHERE diwan_id IS NULL AND status = 'approved' AND visibility = 'public' AND family_clan IS NOT NULL"
  );
  for (const ev of unlinked) {
    if (familyKey(ev.family_clan) === fKey) {
      await db.execute('UPDATE events SET diwan_id = ? WHERE id = ?', [res.insertId, ev.id]);
    }
  }

  const created = await db.queryOne('SELECT * FROM diwans WHERE id = ?', [res.insertId]);
  return formatDiwanSummary(created, user);
}

async function updateAdminDiwan(user, diwanId, data) {
  const existing = await assertDiwanInAdminScope(user, diwanId);

  const assignments = [];
  const params = [];

  if (data.name !== undefined) {
    const name = String(data.name || '').trim();
    if (!name) throw ApiError.badRequest('اسم الديوان لا يمكن أن يكون فارغاً');
    assignments.push('name = ?');
    params.push(name);
  }
  if (data.town !== undefined) {
    const town = data.town ? String(data.town).trim() : null;
    if (town) {
      if (!(await townsService.isActiveTown(town))) throw ApiError.badRequest('البلدة غير معروفة');
      if (user.role !== 'super_admin') {
        const allowed = await adminScope.getAdminTowns(user.id);
        if (!allowed.includes(town)) throw ApiError.notFound('البلدة خارج نطاقك');
      }
    }
    assignments.push('town = ?');
    params.push(town);
    const regionId = await resolveRegionForTown(town, data.region_id ?? null);
    assignments.push('region_id = ?');
    params.push(regionId);
  } else if (data.region_id !== undefined) {
    assignments.push('region_id = ?');
    params.push(data.region_id || null);
  }
  if (data.description !== undefined) { assignments.push('description = ?'); params.push(data.description ?? null); }
  if (data.location_name !== undefined) { assignments.push('location_name = ?'); params.push(data.location_name ?? null); }
  if (data.latitude !== undefined) { assignments.push('latitude = ?'); params.push(data.latitude ?? null); }
  if (data.longitude !== undefined) { assignments.push('longitude = ?'); params.push(data.longitude ?? null); }
  if (data.is_active !== undefined) { assignments.push('is_active = ?'); params.push(data.is_active ? 1 : 0); }
  if (data.is_featured !== undefined) { assignments.push('is_featured = ?'); params.push(data.is_featured ? 1 : 0); }
  if (data.position !== undefined && Number.isFinite(Number(data.position))) {
    assignments.push('position = ?');
    params.push(Number(data.position));
  }
  if (data.cover_url === null) {
    assignments.push('cover_url = ?');
    params.push(null);
  }

  if (assignments.length) {
    params.push(existing.id);
    await db.execute(`UPDATE diwans SET ${assignments.join(', ')} WHERE id = ?`, params);
  }

  const updated = await db.queryOne('SELECT * FROM diwans WHERE id = ?', [existing.id]);
  return formatDiwanSummary(updated, user);
}

async function updateAdminDiwanCover(user, diwanId, file) {
  const existing = await assertDiwanInAdminScope(user, diwanId);
  const url = await cloudinary.storeUploadedImage(file, 'diwans', String(existing.id));
  await db.execute('UPDATE diwans SET cover_url = ? WHERE id = ?', [url, existing.id]);
  const updated = await db.queryOne('SELECT * FROM diwans WHERE id = ?', [existing.id]);
  return formatDiwanSummary(updated, user);
}

/**
 * ربط أو فكّ ربط مسؤول الديوان (سوبر أدمن فقط، مع توثيق سجل النشاط على نمط ADR-0016).
 */
async function linkDiwanManager(diwanId, userIdOrNull, actorUserId) {
  const diwan = await db.queryOne('SELECT * FROM diwans WHERE id = ?', [diwanId]);
  if (!diwan) throw ApiError.notFound('الديوان غير موجود');

  let targetUser = null;
  if (userIdOrNull !== null && userIdOrNull !== undefined) {
    targetUser = await db.queryOne('SELECT id, full_name, phone_number FROM users WHERE id = ?', [userIdOrNull]);
    if (!targetUser) throw ApiError.notFound('المستخدم غير موجود');
  }

  await db.execute('UPDATE diwans SET manager_user_id = ? WHERE id = ?', [
    targetUser ? targetUser.id : null,
    diwan.id
  ]);

  await activityService().record({
    actorId: actorUserId,
    action: targetUser ? 'diwan_manager_linked' : 'diwan_manager_unlinked',
    details: `${diwan.name} (#${diwan.id})${targetUser ? ` ← ${targetUser.full_name} (#${targetUser.id})` : ''}`
  });

  return {
    id: diwan.id,
    manager: targetUser ? {
      id: targetUser.id,
      full_name: targetUser.full_name,
      phone_number: targetUser.phone_number
    } : null
  };
}

/**
 * دمج ديوان مكرر الإملاء في ديوان هدف (سوبر أدمن فقط): ينقل المناسبات،
 * الأسماء البديلة (aliases)، المتابعين، والتنويهات في معاملة واحدة ثم يحذف المصدر.
 */
async function mergeDiwans(fromId, intoId, actorUserId) {
  if (Number(fromId) === Number(intoId)) {
    throw ApiError.badRequest('لا يمكن دمج الديوان في نفسه');
  }

  const outcome = await db.transaction(async connection => {
    const [fromRows] = await connection.execute('SELECT * FROM diwans WHERE id = ? FOR UPDATE', [fromId]);
    const [intoRows] = await connection.execute('SELECT * FROM diwans WHERE id = ? FOR UPDATE', [intoId]);
    const fromDiwan = fromRows[0];
    const intoDiwan = intoRows[0];
    if (!fromDiwan || !intoDiwan) {
      throw ApiError.notFound('أحد الديوانين غير موجود');
    }

    const [evRes] = await connection.execute('UPDATE events SET diwan_id = ? WHERE diwan_id = ?', [intoDiwan.id, fromDiwan.id]);
    await connection.execute('INSERT IGNORE INTO diwan_aliases (diwan_id, family_key) VALUES (?, ?)', [intoDiwan.id, fromDiwan.family_key]);
    await connection.execute('UPDATE IGNORE diwan_aliases SET diwan_id = ? WHERE diwan_id = ?', [intoDiwan.id, fromDiwan.id]);
    await connection.execute('DELETE FROM diwan_aliases WHERE diwan_id = ?', [fromDiwan.id]);

    await connection.execute(
      'INSERT IGNORE INTO diwan_follows (diwan_id, user_id, created_at) SELECT ?, user_id, created_at FROM diwan_follows WHERE diwan_id = ?',
      [intoDiwan.id, fromDiwan.id]
    );
    await connection.execute('DELETE FROM diwan_follows WHERE diwan_id = ?', [fromDiwan.id]);

    await connection.execute('UPDATE diwan_notices SET diwan_id = ? WHERE diwan_id = ?', [intoDiwan.id, fromDiwan.id]);
    await connection.execute('DELETE FROM diwans WHERE id = ?', [fromDiwan.id]);

    return {
      fromDiwan,
      intoDiwan,
      movedEvents: Number(evRes.affectedRows || 0)
    };
  });

  await activityService().record({
    actorId: actorUserId,
    action: 'diwans_merged',
    details: `${outcome.fromDiwan.name} (#${outcome.fromDiwan.id}) ← ${outcome.intoDiwan.name} (#${outcome.intoDiwan.id}) (${outcome.movedEvents} مناسبة)`
  });

  logger.info('diwans.merged', {
    fromId: outcome.fromDiwan.id,
    intoId: outcome.intoDiwan.id,
    movedEvents: outcome.movedEvents
  });

  return {
    merged_from_id: outcome.fromDiwan.id,
    merged_into_id: outcome.intoDiwan.id,
    moved_events: outcome.movedEvents
  };
}

async function deleteAdminDiwan(diwanId) {
  const existing = await db.queryOne('SELECT id FROM diwans WHERE id = ?', [diwanId]);
  if (!existing) throw ApiError.notFound('الديوان غير موجود');
  await db.execute('DELETE FROM diwans WHERE id = ?', [diwanId]);
}

async function listSitemapDiwans() {
  const ev = eventsService();
  const clock = ev.publishNowClock();
  const visibleE = ev.PUBLIC_EVENT_VISIBLE_SQL_E;
  return db.query(
    `SELECT d.id,
            DATE_FORMAT(d.updated_at, '%Y-%m-%d') AS lastmod
       FROM diwans d
      WHERE d.is_active = 1
        AND (d.is_auto = 0 OR EXISTS (SELECT 1 FROM events e WHERE e.diwan_id = d.id AND ${visibleE}))
      ORDER BY d.id ASC`,
    [clock]
  );
}

/**
 * مجلس الديوان: منشورات العائلة وتفاعلاتها وتعليقاتها وإبلاغاتها.
 */
function emptyPostReactions() {
  return Object.fromEntries(DIWAN_POST_REACTION_TYPES.map(t => [t, 0]));
}

async function hydrateDiwanPosts(rows, { diwan, user = null } = {}) {
  if (!rows.length) return [];
  const postIds = rows.map(r => r.id);
  const placeholders = postIds.map(() => '?').join(',');
  const userId = user ? Number(user.id) : null;

  const [reactionRows, commentCountRows, myReactionRows] = await Promise.all([
    db.query(
      `SELECT post_id, reaction_type, COUNT(*) AS cnt
         FROM diwan_post_reactions
        WHERE post_id IN (${placeholders})
        GROUP BY post_id, reaction_type`,
      postIds
    ),
    db.query(
      `SELECT post_id, COUNT(*) AS cnt
         FROM diwan_post_comments
        WHERE post_id IN (${placeholders}) AND status = 'approved'
        GROUP BY post_id`,
      postIds
    ),
    userId
      ? db.query(
          `SELECT post_id, reaction_type
             FROM diwan_post_reactions
            WHERE post_id IN (${placeholders}) AND user_id = ?`,
          [...postIds, userId]
        )
      : Promise.resolve([])
  ]);

  const reactsMap = new Map();
  for (const r of reactionRows) {
    if (!reactsMap.has(r.post_id)) reactsMap.set(r.post_id, emptyPostReactions());
    reactsMap.get(r.post_id)[r.reaction_type] = Number(r.cnt || 0);
  }
  const commentsMap = new Map(commentCountRows.map(r => [r.post_id, Number(r.cnt || 0)]));
  const myReactMap = new Map(myReactionRows.map(r => [r.post_id, r.reaction_type]));

  let canModerateDiwan = false;
  if (user) {
    if (user.role === 'super_admin' || (diwan?.manager_user_id && Number(diwan.manager_user_id) === userId)) {
      canModerateDiwan = true;
    } else if (user.role === 'admin' && diwan?.town) {
      const towns = await adminScope.getAdminTowns(user.id);
      if (towns.includes(diwan.town)) canModerateDiwan = true;
    }
  }

  return rows.map(row => {
    const reactions = reactsMap.get(row.id) || emptyPostReactions();
    const totalReactions = Object.values(reactions).reduce((a, b) => a + b, 0);
    const isAuthor = Boolean(userId && row.user_id && Number(row.user_id) === userId);
    const authorName = row.author_name || 'عضو في أعراسنا';
    const authorAvatar = row.author_avatar_url ? absoluteMediaUrl(row.author_avatar_url) : null;
    return {
      id: row.id,
      diwan_id: row.diwan_id,
      user_id: row.user_id || null,
      author_name: authorName,
      author_avatar: authorAvatar,
      category: row.category,
      body: row.body,
      image_url: row.image_url ? absoluteMediaUrl(row.image_url) : null,
      is_pinned: Boolean(row.is_pinned),
      author: {
        id: row.user_id || null,
        full_name: authorName,
        avatar_url: authorAvatar
      },
      reactions,
      total_reactions: totalReactions,
      my_reaction: myReactMap.get(row.id) || null,
      comments_count: commentsMap.get(row.id) || 0,
      can_delete: Boolean(canModerateDiwan || isAuthor),
      can_pin: canModerateDiwan,
      created_at: row.created_at
    };
  });
}

async function listDiwanPosts(diwanId, { category = null, page = 1, limit = 15, user = null, skipDiwanCheck = false } = {}) {
  let diwan = null;
  if (!skipDiwanCheck) {
    diwan = await db.queryOne('SELECT id, town, manager_user_id, is_active FROM diwans WHERE id = ? AND is_active = 1', [diwanId]);
    if (!diwan) throw ApiError.notFound('الديوان غير موجود');
  } else {
    diwan = await db.queryOne('SELECT id, town, manager_user_id FROM diwans WHERE id = ?', [diwanId]);
  }

  const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 15, 1), 50);
  const safePage = Math.max(Number.parseInt(page, 10) || 1, 1);
  const offset = (safePage - 1) * safeLimit;

  const conditions = ['dp.diwan_id = ?', "dp.status = 'approved'"];
  const params = [diwanId];
  if (category && DIWAN_POST_CATEGORIES.includes(category)) {
    conditions.push('dp.category = ?');
    params.push(category);
  }
  const whereClause = conditions.join(' AND ');

  const countRow = await db.queryOne(`SELECT COUNT(*) AS total FROM diwan_posts dp WHERE ${whereClause}`, params);
  const total = Number(countRow.total || 0);

  const rows = await db.query(
    `SELECT dp.*, u.full_name AS author_name, u.avatar_url AS author_avatar_url
       FROM diwan_posts dp
       LEFT JOIN users u ON u.id = dp.user_id
      WHERE ${whereClause}
      ORDER BY dp.is_pinned DESC, dp.created_at DESC, dp.id DESC
      LIMIT ? OFFSET ?`,
    [...params, safeLimit, offset]
  );

  const posts = await hydrateDiwanPosts(rows, { diwan, user });
  return {
    posts,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit)
    }
  };
}

async function createDiwanPost(diwanId, user, { category = 'general', body, file = null }) {
  const diwan = await db.queryOne('SELECT * FROM diwans WHERE id = ? AND is_active = 1', [diwanId]);
  if (!diwan) throw ApiError.notFound('الديوان غير موجود');

  const safeCategory = DIWAN_POST_CATEGORIES.includes(category) ? category : 'general';
  let imageUrl = null;
  if (file) {
    imageUrl = await cloudinary.storeUploadedImage(file, 'diwan-posts', String(diwan.id));
  }

  const res = await db.execute(
    `INSERT INTO diwan_posts (diwan_id, user_id, category, body, image_url)
     VALUES (?, ?, ?, ?, ?)`,
    [diwan.id, user.id, safeCategory, body, imageUrl]
  );

  const row = await db.queryOne(
    `SELECT dp.*, u.full_name AS author_name, u.avatar_url AS author_avatar_url
       FROM diwan_posts dp
       LEFT JOIN users u ON u.id = dp.user_id
      WHERE dp.id = ?`,
    [res.insertId]
  );
  const [post] = await hydrateDiwanPosts([row], { diwan, user });
  return { post, diwan };
}

async function toggleDiwanPostReaction(diwanId, postId, userId, reactionType = 'heart') {
  if (!DIWAN_POST_REACTION_TYPES.includes(reactionType)) {
    throw ApiError.badRequest('نوع التفاعل غير صالح');
  }
  const post = await db.queryOne(
    "SELECT id FROM diwan_posts WHERE id = ? AND diwan_id = ? AND status = 'approved'",
    [postId, diwanId]
  );
  if (!post) throw ApiError.notFound('المنشور غير موجود');

  const existing = await db.queryOne(
    'SELECT id, reaction_type FROM diwan_post_reactions WHERE post_id = ? AND user_id = ?',
    [post.id, userId]
  );

  let myReaction = reactionType;
  if (existing && existing.reaction_type === reactionType) {
    await db.execute('DELETE FROM diwan_post_reactions WHERE id = ?', [existing.id]);
    myReaction = null;
  } else if (existing) {
    await db.execute('UPDATE diwan_post_reactions SET reaction_type = ? WHERE id = ?', [reactionType, existing.id]);
  } else {
    await db.execute(
      'INSERT INTO diwan_post_reactions (post_id, user_id, reaction_type) VALUES (?, ?, ?)',
      [post.id, userId, reactionType]
    );
  }

  const countsRows = await db.query(
    'SELECT reaction_type, COUNT(*) AS cnt FROM diwan_post_reactions WHERE post_id = ? GROUP BY reaction_type',
    [post.id]
  );
  const reactions = emptyPostReactions();
  for (const r of countsRows) reactions[r.reaction_type] = Number(r.cnt || 0);
  const totalReactions = Object.values(reactions).reduce((a, b) => a + b, 0);
  return { my_reaction: myReaction, reactions, total_reactions: totalReactions };
}

async function listDiwanPostComments(diwanId, postId, { user = null } = {}) {
  const diwan = await db.queryOne('SELECT id, town, manager_user_id FROM diwans WHERE id = ? AND is_active = 1', [diwanId]);
  if (!diwan) throw ApiError.notFound('الديوان غير موجود');
  const post = await db.queryOne(
    "SELECT id FROM diwan_posts WHERE id = ? AND diwan_id = ? AND status = 'approved'",
    [postId, diwanId]
  );
  if (!post) throw ApiError.notFound('المنشور غير موجود');

  let canModerate = false;
  if (user) {
    if (user.role === 'super_admin' || (diwan.manager_user_id && Number(diwan.manager_user_id) === Number(user.id))) {
      canModerate = true;
    } else if (user.role === 'admin' && diwan.town) {
      const towns = await adminScope.getAdminTowns(user.id);
      if (towns.includes(diwan.town)) canModerate = true;
    }
  }

  const rows = await db.query(
    `SELECT c.id, c.post_id, c.user_id, c.body, c.created_at,
            u.full_name AS author_name, u.avatar_url AS author_avatar_url
       FROM diwan_post_comments c
       LEFT JOIN users u ON u.id = c.user_id
      WHERE c.post_id = ? AND c.status = 'approved'
      ORDER BY c.created_at ASC, c.id ASC
      LIMIT 100`,
    [post.id]
  );

  const userId = user ? Number(user.id) : null;
  return rows.map(c => {
    const authorName = c.author_name || 'عضو في أعراسنا';
    const authorAvatar = c.author_avatar_url ? absoluteMediaUrl(c.author_avatar_url) : null;
    return {
      id: c.id,
      post_id: c.post_id,
      user_id: c.user_id || null,
      author_name: authorName,
      author_avatar: authorAvatar,
      body: c.body,
      author: {
        id: c.user_id || null,
        full_name: authorName,
        avatar_url: authorAvatar
      },
      can_delete: Boolean(canModerate || (userId && c.user_id && Number(c.user_id) === userId)),
      created_at: c.created_at
    };
  });
}

async function createDiwanPostComment(diwanId, postId, user, body) {
  const diwan = await db.queryOne('SELECT id FROM diwans WHERE id = ? AND is_active = 1', [diwanId]);
  if (!diwan) throw ApiError.notFound('الديوان غير موجود');
  const post = await db.queryOne(
    "SELECT id FROM diwan_posts WHERE id = ? AND diwan_id = ? AND status = 'approved'",
    [postId, diwanId]
  );
  if (!post) throw ApiError.notFound('المنشور غير موجود');

  const res = await db.execute(
    'INSERT INTO diwan_post_comments (post_id, user_id, body) VALUES (?, ?, ?)',
    [post.id, user.id, body]
  );
  const row = await db.queryOne(
    `SELECT c.id, c.post_id, c.user_id, c.body, c.created_at,
            u.full_name AS author_name, u.avatar_url AS author_avatar_url
       FROM diwan_post_comments c
       LEFT JOIN users u ON u.id = c.user_id
      WHERE c.id = ?`,
    [res.insertId]
  );
  const authorName = row.author_name || 'عضو في أعراسنا';
  const authorAvatar = row.author_avatar_url ? absoluteMediaUrl(row.author_avatar_url) : null;
  return {
    id: row.id,
    post_id: row.post_id,
    user_id: row.user_id || null,
    author_name: authorName,
    author_avatar: authorAvatar,
    body: row.body,
    author: {
      id: row.user_id || null,
      full_name: authorName,
      avatar_url: authorAvatar
    },
    can_delete: true,
    created_at: row.created_at
  };
}

async function deleteDiwanPostComment(diwanId, postId, commentId, user) {
  const diwan = await db.queryOne('SELECT id, town, manager_user_id FROM diwans WHERE id = ?', [diwanId]);
  if (!diwan) throw ApiError.notFound('التعليق غير موجود');
  const comment = await db.queryOne(
    `SELECT c.id, c.user_id
       FROM diwan_post_comments c
       JOIN diwan_posts dp ON dp.id = c.post_id
      WHERE c.id = ? AND c.post_id = ? AND dp.diwan_id = ?`,
    [commentId, postId, diwanId]
  );
  if (!comment) throw ApiError.notFound('التعليق غير موجود');

  let allowed = user.role === 'super_admin'
    || (diwan.manager_user_id && Number(diwan.manager_user_id) === Number(user.id))
    || (comment.user_id && Number(comment.user_id) === Number(user.id));
  if (!allowed && user.role === 'admin' && diwan.town) {
    const towns = await adminScope.getAdminTowns(user.id);
    if (towns.includes(diwan.town)) allowed = true;
  }
  if (!allowed) throw ApiError.notFound('التعليق غير موجود');

  await db.execute('DELETE FROM diwan_post_comments WHERE id = ?', [comment.id]);
}

async function toggleDiwanPostPin(diwanId, postId, user, isPinned) {
  await assertCanManageNotices(diwanId, user);
  const post = await db.queryOne(
    "SELECT id FROM diwan_posts WHERE id = ? AND diwan_id = ? AND status = 'approved'",
    [postId, diwanId]
  );
  if (!post) throw ApiError.notFound('المنشور غير موجود');
  await db.execute('UPDATE diwan_posts SET is_pinned = ? WHERE id = ?', [isPinned ? 1 : 0, post.id]);
  return { id: post.id, is_pinned: Boolean(isPinned) };
}

async function deleteDiwanPost(diwanId, postId, user) {
  const diwan = await db.queryOne('SELECT id, town, manager_user_id FROM diwans WHERE id = ?', [diwanId]);
  if (!diwan) throw ApiError.notFound('المنشور غير موجود');
  const post = await db.queryOne(
    'SELECT id, user_id, image_url FROM diwan_posts WHERE id = ? AND diwan_id = ?',
    [postId, diwanId]
  );
  if (!post) throw ApiError.notFound('المنشور غير موجود');

  let allowed = user.role === 'super_admin'
    || (diwan.manager_user_id && Number(diwan.manager_user_id) === Number(user.id))
    || (post.user_id && Number(post.user_id) === Number(user.id));
  if (!allowed && user.role === 'admin' && diwan.town) {
    const towns = await adminScope.getAdminTowns(user.id);
    if (towns.includes(diwan.town)) allowed = true;
  }
  if (!allowed) throw ApiError.notFound('المنشور غير موجود');

  await db.execute('DELETE FROM diwan_posts WHERE id = ?', [post.id]);
}

async function reportDiwanPost(diwanId, postId, userId, reason = null) {
  const post = await db.queryOne(
    "SELECT id FROM diwan_posts WHERE id = ? AND diwan_id = ? AND status = 'approved'",
    [postId, diwanId]
  );
  if (!post) throw ApiError.notFound('المنشور غير موجود');

  await db.execute(
    'INSERT IGNORE INTO diwan_post_reports (post_id, user_id, reason) VALUES (?, ?, ?)',
    [post.id, userId, reason || null]
  );
  const countRow = await db.queryOne('SELECT COUNT(*) AS total FROM diwan_post_reports WHERE post_id = ?', [post.id]);
  const reportsCount = Number(countRow.total || 0);
  const hidden = reportsCount >= DIWAN_POST_REPORT_THRESHOLD;
  await db.execute(
    "UPDATE diwan_posts SET reports_count = ?, status = IF(? >= ?, 'hidden', status) WHERE id = ?",
    [reportsCount, reportsCount, DIWAN_POST_REPORT_THRESHOLD, post.id]
  );
  return { reports_count: reportsCount, hidden };
}

async function getDiwanForCard(diwanId) {
  const ev = eventsService();
  const clock = ev.publishNowClock();
  const visibleE = ev.PUBLIC_EVENT_VISIBLE_SQL_E;
  return db.queryOne(
    `SELECT d.id, d.name, d.town, d.updated_at, r.name AS region_name
       FROM diwans d
       LEFT JOIN regions r ON r.id = d.region_id
      WHERE d.id = ? AND d.is_active = 1
        AND (d.is_auto = 0 OR EXISTS (SELECT 1 FROM events e WHERE e.diwan_id = d.id AND ${visibleE}))`,
    [diwanId, clock]
  );
}

/**
 * قراءة مختصرة لصفحة المشاركة `/d/:id` (ADR-0006): بلا `<script>` ولا كشف
 * لتفاصيل خاصة لمناسبة قادمة (نعيد الاسم والبلدة والنبذة والتنويهات النشطة
 * والمناسبات العامة بروابطها `/e/:id` دون قاعة أو موعد مناسبة قادمة).
 */
async function getShareDiwan(diwanId) {
  const ev = eventsService();
  const clock = ev.publishNowClock();
  const visibleE = ev.PUBLIC_EVENT_VISIBLE_SQL_E;
  const spanEndE = ev.EVENT_SPAN_END_SQL_E;
  const publicMediaExists =
    "(EXISTS (SELECT 1 FROM event_photos med WHERE med.album_id = al.id AND med.status = 'approved')"
    + " OR EXISTS (SELECT 1 FROM event_videos medv WHERE medv.album_id = al.id AND medv.status = 'approved'))";

  const [row, rankMap] = await Promise.all([
    db.queryOne(
      `SELECT d.*, r.name AS region_name,
              ${diwanMetricColumnsSql(visibleE, spanEndE, publicMediaExists, null)}
         FROM diwans d
         LEFT JOIN regions r ON r.id = d.region_id
        WHERE d.id = ? AND d.is_active = 1`,
      [...diwanMetricParams(clock, null), diwanId]
    ),
    computeEngagementRanks({ visibleE, spanEndE, clock, allRegions: true })
  ]);
  if (!row) return null;

  const [notices, publicEvents] = await Promise.all([
    db.query(
      `SELECT id, title, body, is_pinned, created_at
         FROM diwan_notices
        WHERE diwan_id = ? AND (expires_at IS NULL OR expires_at >= CURDATE())
        ORDER BY is_pinned DESC, created_at DESC
        LIMIT 5`,
      [diwanId]
    ),
    db.query(
      `SELECT e.id, e.title, e.town, ot.name AS occasion_type_name,
              (${spanEndE} < CURDATE()) AS is_expired
         FROM events e
         LEFT JOIN occasion_types ot ON ot.id = e.occasion_type_id
        WHERE e.diwan_id = ? AND ${visibleE}
        ORDER BY (${spanEndE} >= CURDATE()) DESC, e.event_date DESC, e.id DESC
        LIMIT 12`,
      [diwanId, clock]
    )
  ]);

  return {
    diwan: formatDiwanSummary(row, null, {
      engagementRank: rankMap.get(Number(row.id)) || null
    }),
    notices: notices.map(n => ({ ...n, is_pinned: Boolean(n.is_pinned) })),
    events: publicEvents.map(e => ({
      id: e.id,
      title: e.title,
      town: e.town,
      occasion_type_name: e.occasion_type_name,
      is_expired: Boolean(e.is_expired)
    }))
  };
}

module.exports = {
  resolveOrCreateForEvent,
  syncEventDiwan,
  listPublicDiwans,
  getPublicDiwan,
  getDiwanForCard,
  followDiwan,
  unfollowDiwan,
  listMyManagedDiwans,
  createNotice,
  updateNotice,
  deleteNotice,
  listDiwanPosts,
  createDiwanPost,
  toggleDiwanPostReaction,
  listDiwanPostComments,
  createDiwanPostComment,
  deleteDiwanPostComment,
  toggleDiwanPostPin,
  deleteDiwanPost,
  reportDiwanPost,
  listAdminDiwans,
  createAdminDiwan,
  updateAdminDiwan,
  updateAdminDiwanCover,
  linkDiwanManager,
  mergeDiwans,
  deleteAdminDiwan,
  listSitemapDiwans,
  getShareDiwan
};
