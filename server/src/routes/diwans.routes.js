'use strict';

const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const diwans = require('../services/diwans.service');
const diwanCard = require('../services/diwanCard.service');
const notifications = require('../services/notifications.service');
const { DIWAN_POST_CATEGORIES, DIWAN_POST_REACTION_TYPES } = require('../constants');
const { announceNotification } = require('../realtime/announce');
const {
  authenticate,
  optionalAuthenticate,
  requireAdmin,
  requireSuperAdmin
} = require('../middleware/auth');
const { regionIdForRequest } = require('../middleware/region');
const { upload, verifyMedia } = require('../middleware/upload');
const {
  cleanString,
  requireFields,
  parseId,
  optionalId,
  parseCoordinate,
  parseFlag,
  parsePage,
  parseLimit,
  isRealDate
} = require('../middleware/validate');

const router = express.Router();

function parseOptionalBool(value) {
  if (value === undefined) return undefined;
  return parseFlag(value);
}

function parseOptionalExpiresAt(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const cleaned = cleanString(value, 10);
  if (!cleaned || !isRealDate(cleaned)) {
    throw ApiError.badRequest('تاريخ الانتهاء غير صالح — الصيغة المطلوبة YYYY-MM-DD');
  }
  return cleaned;
}

// --- المسارات العامة ومسارات المستخدم --------------------------------

router.get('/diwans', optionalAuthenticate, asyncHandler(async (req, res) => {
  const allRegions = parseFlag(req.query.all_regions);
  const regionId = allRegions ? null : await regionIdForRequest(req);
  const followedOnly = parseFlag(req.query.followed_only);
  const town = cleanString(req.query.town, 100);
  const search = cleanString(req.query.search, 120);
  const rawSort = cleanString(req.query.sort, 20);
  const sort = ['engagement', 'upcoming', 'followers'].includes(rawSort) ? rawSort : 'engagement';
  const page = parsePage(req.query.page, 1);
  const limit = parseLimit(req.query.limit, 30, 100);

  const result = await diwans.listPublicDiwans({
    search,
    town,
    regionId,
    allRegions,
    followedOnly,
    sort,
    user: req.user || null,
    page,
    limit
  });

  res.json({ success: true, ...result });
}));

router.get('/diwans/managed', authenticate, asyncHandler(async (req, res) => {
  const list = await diwans.listMyManagedDiwans(req.user.id);
  res.json({ success: true, diwans: list });
}));

router.get('/diwans/:id/card.png', asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const diwan = await diwans.getDiwanForCard(diwanId);
  if (!diwan) throw ApiError.notFound('الديوان غير موجود');
  const png = await diwanCard.getOrRenderDiwanCard(diwan);
  res.set('Content-Type', 'image/png');
  res.set('Cache-Control', 'public, max-age=1800');
  res.send(png);
}));

router.get('/diwans/:id', optionalAuthenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const tab = cleanString(req.query.tab, 20) === 'all' ? 'all' : 'upcoming';
  const occasionTypeId = optionalId(req.query.occasion_type_id, 'نوع المناسبة');
  const page = parsePage(req.query.page, 1);
  const limit = parseLimit(req.query.limit, 30, 100);
  const legacyOnly = !req.get('X-App-Version');

  const result = await diwans.getPublicDiwan(diwanId, {
    user: req.user || null,
    tab,
    occasionTypeId,
    page,
    limit,
    legacyOnly
  });

  res.json({ success: true, ...result });
}));

router.post('/diwans/:id/follow', authenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const result = await diwans.followDiwan(diwanId, req.user.id);
  res.json({ success: true, message: 'تمت متابعة الديوان بنجاح', ...result });
}));

router.delete('/diwans/:id/follow', authenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const result = await diwans.unfollowDiwan(diwanId, req.user.id);
  res.json({ success: true, message: 'تم إلغاء متابعة الديوان', ...result });
}));

router.post('/diwans/:id/notices', authenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  requireFields(req.body || {}, ['title', 'body']);
  const title = cleanString(req.body.title, 150);
  const body = cleanString(req.body.body, 2000);
  const is_pinned = parseFlag(req.body.is_pinned);
  const expires_at = parseOptionalExpiresAt(req.body.expires_at);

  const { notice, diwan } = await diwans.createNotice(diwanId, req.user, {
    title,
    body,
    is_pinned,
    expires_at: expires_at ?? null
  });

  const followerNotifs = await notifications.notifyDiwanNotice({
    diwan,
    notice,
    actorUserId: req.user.id
  });
  followerNotifs.forEach(announceNotification);

  res.status(201).json({ success: true, message: 'تم نشر التنويه بنجاح', notice });
}));

router.patch('/diwans/:id/notices/:noticeId', authenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const noticeId = parseId(req.params.noticeId, 'معرّف التنويه');
  const patch = {};
  if (req.body.title !== undefined) {
    const title = cleanString(req.body.title, 150);
    if (!title) throw ApiError.badRequest('عنوان التنويه مطلوب');
    patch.title = title;
  }
  if (req.body.body !== undefined) {
    const body = cleanString(req.body.body, 2000);
    if (!body) throw ApiError.badRequest('نص التنويه مطلوب');
    patch.body = body;
  }
  if (req.body.is_pinned !== undefined) patch.is_pinned = parseFlag(req.body.is_pinned);
  if (req.body.expires_at !== undefined) patch.expires_at = parseOptionalExpiresAt(req.body.expires_at);

  const notice = await diwans.updateNotice(diwanId, noticeId, req.user, patch);
  res.json({ success: true, message: 'تم تحديث التنويه', notice });
}));

router.delete('/diwans/:id/notices/:noticeId', authenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const noticeId = parseId(req.params.noticeId, 'معرّف التنويه');
  await diwans.deleteNotice(diwanId, noticeId, req.user);
  res.json({ success: true, message: 'تم حذف التنويه' });
}));

// --- مجلس الديوان (المشاركات والتفاعلات والتعليقات) ----------------

router.get('/diwans/:id/posts', optionalAuthenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const rawCategory = cleanString(req.query.category, 20);
  let category = null;
  if (rawCategory) {
    if (!DIWAN_POST_CATEGORIES.includes(rawCategory)) {
      throw ApiError.badRequest('تصنيف المشاركة غير صالح');
    }
    category = rawCategory;
  }
  const page = parsePage(req.query.page, 1);
  const limit = parseLimit(req.query.limit, 20, 50);

  const result = await diwans.listDiwanPosts(diwanId, {
    category,
    page,
    limit,
    user: req.user || null
  });
  res.json({ success: true, ...result });
}));

router.post('/diwans/:id/posts', authenticate, upload.single('image'), verifyMedia, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const body = cleanString(req.body?.body, 1500);
  if (!body) throw ApiError.badRequest('نص المشاركة مطلوب');
  const rawCategory = cleanString(req.body?.category, 20) || 'general';
  if (!DIWAN_POST_CATEGORIES.includes(rawCategory)) {
    throw ApiError.badRequest('تصنيف المشاركة غير صالح');
  }

  const result = await diwans.createDiwanPost(diwanId, req.user, {
    category: rawCategory,
    body,
    file: req.file || null
  });
  res.status(201).json({
    success: true,
    message: 'تم نشر المشاركة في مجلس الديوان',
    post: result.post
  });
}));

router.put('/diwans/:id/posts/:postId/react', authenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const postId = parseId(req.params.postId, 'معرّف المشاركة');
  requireFields(req.body || {}, ['reaction_type']);
  const reactionType = cleanString(req.body.reaction_type, 20);
  if (!DIWAN_POST_REACTION_TYPES.includes(reactionType)) {
    throw ApiError.badRequest('نوع التفاعل غير صالح');
  }
  const result = await diwans.toggleDiwanPostReaction(diwanId, postId, req.user.id, reactionType);
  res.json({ success: true, ...result });
}));

router.get('/diwans/:id/posts/:postId/comments', optionalAuthenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const postId = parseId(req.params.postId, 'معرّف المشاركة');
  const comments = await diwans.listDiwanPostComments(diwanId, postId, { user: req.user || null });
  res.json({ success: true, comments });
}));

router.post('/diwans/:id/posts/:postId/comments', authenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const postId = parseId(req.params.postId, 'معرّف المشاركة');
  requireFields(req.body || {}, ['body']);
  const body = cleanString(req.body.body, 500);
  if (!body) throw ApiError.badRequest('نص التعليق مطلوب');
  const comment = await diwans.createDiwanPostComment(diwanId, postId, req.user, body);
  res.status(201).json({ success: true, message: 'تمت إضافة التعليق', comment });
}));

router.delete('/diwans/:id/posts/:postId/comments/:commentId', authenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const postId = parseId(req.params.postId, 'معرّف المشاركة');
  const commentId = parseId(req.params.commentId, 'معرّف التعليق');
  await diwans.deleteDiwanPostComment(diwanId, postId, commentId, req.user);
  res.json({ success: true, message: 'تم حذف التعليق' });
}));

router.patch('/diwans/:id/posts/:postId/pin', authenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const postId = parseId(req.params.postId, 'معرّف المشاركة');
  const isPinned = req.body?.is_pinned === undefined ? true : parseFlag(req.body.is_pinned);
  const post = await diwans.toggleDiwanPostPin(diwanId, postId, req.user, isPinned);
  res.json({
    success: true,
    message: post.is_pinned ? 'تم تثبيت المشاركة في المجلس' : 'تم إلغاء تثبيت المشاركة',
    post
  });
}));

router.delete('/diwans/:id/posts/:postId', authenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const postId = parseId(req.params.postId, 'معرّف المشاركة');
  await diwans.deleteDiwanPost(diwanId, postId, req.user);
  res.json({ success: true, message: 'تم حذف المشاركة' });
}));

router.post('/diwans/:id/posts/:postId/report', authenticate, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const postId = parseId(req.params.postId, 'معرّف المشاركة');
  const reason = cleanString(req.body?.reason, 200) || null;
  const result = await diwans.reportDiwanPost(diwanId, postId, req.user.id, reason);
  res.json({
    success: true,
    message: result.hidden
      ? 'تم إخفاء المشاركة مؤقتاً بعد تعدد البلاغات'
      : 'تم استلام البلاغ وسيتم مراجعته',
    ...result
  });
}));

// --- مسارات الإدارة ---------------------------------------------------

router.use('/admin/diwans', requireAdmin);

router.get('/admin/diwans', asyncHandler(async (req, res) => {
  const search = cleanString(req.query.search, 120);
  const town = cleanString(req.query.town, 100);
  const page = parsePage(req.query.page, 1);
  const limit = parseLimit(req.query.limit, 50, 100);
  const result = await diwans.listAdminDiwans(req.user, { search, town, page, limit });
  res.json({ success: true, ...result });
}));

router.post('/admin/diwans', asyncHandler(async (req, res) => {
  requireFields(req.body || {}, ['name']);
  const name = cleanString(req.body.name, 150);
  const family_key = cleanString(req.body.family_key, 150);
  const town = cleanString(req.body.town, 100);
  const region_id = optionalId(req.body.region_id, 'المحافظة');
  const description = cleanString(req.body.description, 500);
  const location_name = cleanString(req.body.location_name, 255);
  const latitude = parseCoordinate(req.body.latitude, 'latitude', -90, 90);
  const longitude = parseCoordinate(req.body.longitude, 'longitude', -180, 180);
  const is_active = parseOptionalBool(req.body.is_active);
  const is_featured = parseOptionalBool(req.body.is_featured);

  const diwan = await diwans.createAdminDiwan(req.user, {
    name,
    family_key,
    town,
    region_id,
    description,
    location_name,
    latitude,
    longitude,
    is_active,
    is_featured,
    position: req.body.position
  });
  res.status(201).json({ success: true, message: 'تم إنشاء الديوان بنجاح', diwan });
}));

router.patch('/admin/diwans/:id', asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const data = {};
  if (req.body.name !== undefined) data.name = cleanString(req.body.name, 150) || '';
  if (req.body.town !== undefined) data.town = cleanString(req.body.town, 100);
  if (req.body.region_id !== undefined) data.region_id = optionalId(req.body.region_id, 'المحافظة');
  if (req.body.description !== undefined) data.description = cleanString(req.body.description, 500);
  if (req.body.location_name !== undefined) data.location_name = cleanString(req.body.location_name, 255);
  if (req.body.latitude !== undefined) data.latitude = parseCoordinate(req.body.latitude, 'latitude', -90, 90);
  if (req.body.longitude !== undefined) data.longitude = parseCoordinate(req.body.longitude, 'longitude', -180, 180);
  if (req.body.is_active !== undefined) data.is_active = parseFlag(req.body.is_active);
  if (req.body.is_featured !== undefined) data.is_featured = parseFlag(req.body.is_featured);
  if (req.body.position !== undefined) data.position = req.body.position;
  if (req.body.cover_url === null || req.body.cover_url === '') data.cover_url = null;

  const diwan = await diwans.updateAdminDiwan(req.user, diwanId, data);
  res.json({ success: true, message: 'تم تحديث الديوان بنجاح', diwan });
}));

router.post('/admin/diwans/:id/cover', upload.single('cover'), verifyMedia, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  if (!req.file) throw ApiError.badRequest('يرجى اختيار صورة للديوان');
  const diwan = await diwans.updateAdminDiwanCover(req.user, diwanId, req.file);
  res.json({ success: true, message: 'تم تحديث صورة الديوان بنجاح', diwan });
}));

router.patch('/admin/diwans/:id/manager', requireSuperAdmin, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  const userId = req.body.user_id === null || req.body.user_id === '' || req.body.user_id === undefined
    ? null
    : parseId(req.body.user_id, 'معرّف المستخدم');
  const result = await diwans.linkDiwanManager(diwanId, userId, req.user.id);
  res.json({
    success: true,
    message: result.manager ? 'تم ربط مسؤول الديوان بنجاح' : 'تم فك ربط مسؤول الديوان',
    ...result
  });
}));

router.post('/admin/diwans/:id/merge', requireSuperAdmin, asyncHandler(async (req, res) => {
  const fromId = parseId(req.params.id, 'معرّف الديوان المدموج');
  const intoId = parseId((req.body || {}).into_id, 'معرّف الديوان الهدف');
  const result = await diwans.mergeDiwans(fromId, intoId, req.user.id);
  res.json({ success: true, message: 'تم دمج الديوانين بنجاح', ...result });
}));

router.delete('/admin/diwans/:id', requireSuperAdmin, asyncHandler(async (req, res) => {
  const diwanId = parseId(req.params.id, 'معرّف الديوان');
  await diwans.deleteAdminDiwan(diwanId);
  res.json({ success: true, message: 'تم حذف الديوان' });
}));

module.exports = router;
