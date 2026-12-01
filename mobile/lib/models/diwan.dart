import 'album.dart';
import 'event.dart' show Event, Pagination;

/// نوع مناسبة مختصر لفلترة تبويب «كل المناسبات» داخل صفحة الديوان.
class DiwanOccasionFilter {
  final int id;
  final String name;
  final String icon;
  final String color;

  const DiwanOccasionFilter({
    required this.id,
    required this.name,
    this.icon = '',
    this.color = '',
  });

  factory DiwanOccasionFilter.fromJson(Map<String, dynamic> json) {
    final rawId = json['id'];
    return DiwanOccasionFilter(
      id: rawId is num ? rawId.toInt() : int.tryParse('${rawId ?? ''}') ?? 0,
      name: '${json['name'] ?? ''}',
      icon: '${json['icon'] ?? ''}',
      color: '${json['color'] ?? ''}',
    );
  }
}

/// تنويه أو بيان عائلي داخل صفحة الديوان — يديره الأدمن ضمن نطاقه أو مسؤول الديوان المربوط.
class DiwanNotice {
  final int id;
  final int diwanId;
  final String title;
  final String body;
  final bool isPinned;
  final String? expiresAt;
  final String? authorName;
  final String? createdAt;

  const DiwanNotice({
    required this.id,
    required this.diwanId,
    required this.title,
    required this.body,
    this.isPinned = false,
    this.expiresAt,
    this.authorName,
    this.createdAt,
  });

  factory DiwanNotice.fromJson(Map<String, dynamic> json) {
    return DiwanNotice(
      id: _toInt(json['id']),
      diwanId: _toInt(json['diwan_id']),
      title: '${json['title'] ?? ''}',
      body: '${json['body'] ?? ''}',
      isPinned: json['is_pinned'] == true || json['is_pinned'] == 1,
      expiresAt: _nullableText(json['expires_at']),
      authorName: _nullableText(json['author_name']),
      createdAt: _nullableText(json['created_at']),
    );
  }
}

/// بطاقة ديوان عائلة من `GET /api/diwans`.
class DiwanSummary {
  final int id;
  final String name;
  final String familyKey;
  final int? regionId;
  final String? regionName;
  final String? town;
  final String? description;
  final String? coverUrl;
  final String? locationName;
  final double? latitude;
  final double? longitude;
  final String? wazeUrl;
  final bool isFeatured;
  final int upcomingCount;
  final int totalEventsCount;
  final int albumsCount;
  final int followersCount;
  final int activeNoticesCount;
  final bool isFollowed;
  final bool canManageNotices;
  final String? cardImageUrl;
  final int themeIndex;
  final int engagementScore;
  final int? engagementRank;
  final bool isMostActive;
  final int postsCount;

  const DiwanSummary({
    required this.id,
    required this.name,
    this.familyKey = '',
    this.regionId,
    this.regionName,
    this.town,
    this.description,
    this.coverUrl,
    this.locationName,
    this.latitude,
    this.longitude,
    this.wazeUrl,
    this.isFeatured = false,
    this.upcomingCount = 0,
    this.totalEventsCount = 0,
    this.albumsCount = 0,
    this.followersCount = 0,
    this.activeNoticesCount = 0,
    this.isFollowed = false,
    this.canManageNotices = false,
    this.cardImageUrl,
    this.themeIndex = 0,
    this.engagementScore = 0,
    this.engagementRank,
    this.isMostActive = false,
    this.postsCount = 0,
  });

  DiwanSummary copyWithFollow({
    required bool isFollowed,
    required int followersCount,
  }) =>
      DiwanSummary(
        id: id,
        name: name,
        familyKey: familyKey,
        regionId: regionId,
        regionName: regionName,
        town: town,
        description: description,
        coverUrl: coverUrl,
        locationName: locationName,
        latitude: latitude,
        longitude: longitude,
        wazeUrl: wazeUrl,
        isFeatured: isFeatured,
        upcomingCount: upcomingCount,
        totalEventsCount: totalEventsCount,
        albumsCount: albumsCount,
        followersCount: followersCount,
        activeNoticesCount: activeNoticesCount,
        isFollowed: isFollowed,
        canManageNotices: canManageNotices,
        cardImageUrl: cardImageUrl,
        themeIndex: themeIndex,
        engagementScore: engagementScore,
        engagementRank: engagementRank,
        isMostActive: isMostActive,
        postsCount: postsCount,
      );

  factory DiwanSummary.fromJson(Map<String, dynamic> json) {
    final idVal = _toInt(json['id']);
    return DiwanSummary(
      id: idVal,
      name: '${json['name'] ?? ''}',
      familyKey: '${json['family_key'] ?? ''}',
      regionId: json['region_id'] == null ? null : _toInt(json['region_id']),
      regionName: _nullableText(json['region_name']),
      town: _nullableText(json['town']),
      description: _nullableText(json['description']),
      coverUrl: _nullableText(json['cover_url']),
      locationName: _nullableText(json['location_name']),
      latitude: _nullableDouble(json['latitude']),
      longitude: _nullableDouble(json['longitude']),
      wazeUrl: _nullableText(json['waze_url']),
      isFeatured: json['is_featured'] == true || json['is_featured'] == 1,
      upcomingCount: _toInt(json['upcoming_count']),
      totalEventsCount: _toInt(json['total_events_count']),
      albumsCount: _toInt(json['albums_count']),
      followersCount: _toInt(json['followers_count']),
      activeNoticesCount: _toInt(json['active_notices_count']),
      isFollowed: json['is_followed'] == true || json['is_followed'] == 1,
      canManageNotices:
          json['can_manage_notices'] == true || json['can_manage_notices'] == 1,
      cardImageUrl: _nullableText(json['card_image_url']),
      themeIndex: json['theme_index'] == null ? (idVal % 4) : _toInt(json['theme_index']),
      engagementScore: _toInt(json['engagement_score']),
      engagementRank:
          json['engagement_rank'] == null ? null : _toInt(json['engagement_rank']),
      isMostActive: json['is_most_active'] == true || json['is_most_active'] == 1,
      postsCount: _toInt(json['posts_count']),
    );
  }
}

/// منشور في مجلس الديوان التفاعلي.
class DiwanPost {
  final int id;
  final int diwanId;
  final int userId;
  final String authorName;
  final String? authorAvatar;
  final String category;
  final String body;
  final String? imageUrl;
  final bool isPinned;
  final int commentsCount;
  final Map<String, int> reactions;
  final int totalReactions;
  final String? myReaction;
  final bool canPin;
  final bool canDelete;
  final String? createdAt;

  const DiwanPost({
    required this.id,
    required this.diwanId,
    required this.userId,
    required this.authorName,
    this.authorAvatar,
    this.category = 'general',
    required this.body,
    this.imageUrl,
    this.isPinned = false,
    this.commentsCount = 0,
    this.reactions = const {},
    this.totalReactions = 0,
    this.myReaction,
    this.canPin = false,
    this.canDelete = false,
    this.createdAt,
  });

  DiwanPost copyWith({
    bool? isPinned,
    int? commentsCount,
    Map<String, int>? reactions,
    int? totalReactions,
    Object? myReaction = _sentinel,
  }) =>
      DiwanPost(
        id: id,
        diwanId: diwanId,
        userId: userId,
        authorName: authorName,
        authorAvatar: authorAvatar,
        category: category,
        body: body,
        imageUrl: imageUrl,
        isPinned: isPinned ?? this.isPinned,
        commentsCount: commentsCount ?? this.commentsCount,
        reactions: reactions ?? this.reactions,
        totalReactions: totalReactions ?? this.totalReactions,
        myReaction:
            myReaction == _sentinel ? this.myReaction : myReaction as String?,
        canPin: canPin,
        canDelete: canDelete,
        createdAt: createdAt,
      );

  factory DiwanPost.fromJson(Map<String, dynamic> json) {
    final rawReacts = json['reactions'];
    final reactions = <String, int>{};
    if (rawReacts is Map) {
      for (final entry in rawReacts.entries) {
        reactions['${entry.key}'] = _toInt(entry.value);
      }
    }
    return DiwanPost(
      id: _toInt(json['id']),
      diwanId: _toInt(json['diwan_id']),
      userId: _toInt(json['user_id']),
      authorName: '${json['author_name'] ?? 'عضو'}',
      authorAvatar: _nullableText(json['author_avatar']),
      category: '${json['category'] ?? 'general'}',
      body: '${json['body'] ?? ''}',
      imageUrl: _nullableText(json['image_url']),
      isPinned: json['is_pinned'] == true || json['is_pinned'] == 1,
      commentsCount: _toInt(json['comments_count']),
      reactions: reactions,
      totalReactions: _toInt(json['total_reactions']),
      myReaction: _nullableText(json['my_reaction']),
      canPin: json['can_pin'] == true || json['can_pin'] == 1,
      canDelete: json['can_delete'] == true || json['can_delete'] == 1,
      createdAt: _nullableText(json['created_at']),
    );
  }
}

/// تعليق على منشور داخل مجلس الديوان.
class DiwanPostComment {
  final int id;
  final int postId;
  final int userId;
  final String authorName;
  final String? authorAvatar;
  final String body;
  final bool canDelete;
  final String? createdAt;

  const DiwanPostComment({
    required this.id,
    required this.postId,
    required this.userId,
    required this.authorName,
    this.authorAvatar,
    required this.body,
    this.canDelete = false,
    this.createdAt,
  });

  factory DiwanPostComment.fromJson(Map<String, dynamic> json) {
    return DiwanPostComment(
      id: _toInt(json['id']),
      postId: _toInt(json['post_id']),
      userId: _toInt(json['user_id']),
      authorName: '${json['author_name'] ?? 'عضو'}',
      authorAvatar: _nullableText(json['author_avatar']),
      body: '${json['body'] ?? ''}',
      canDelete: json['can_delete'] == true || json['can_delete'] == 1,
      createdAt: _nullableText(json['created_at']),
    );
  }
}

class DiwanPostsPage {
  final List<DiwanPost> posts;
  final Pagination pagination;

  const DiwanPostsPage({
    required this.posts,
    required this.pagination,
  });
}

const Object _sentinel = Object();

/// الصفحة الداخلية لديوان العائلة — من `GET /api/diwans/:id`.
class DiwanDetail {
  final DiwanSummary diwan;
  final List<DiwanNotice> notices;
  final List<DiwanOccasionFilter> occasionTypes;
  final List<Event> events;
  final Pagination eventsPagination;
  final List<EventAlbum> albums;
  final List<DiwanPost> posts;
  final Pagination postsPagination;

  const DiwanDetail({
    required this.diwan,
    this.notices = const [],
    this.occasionTypes = const [],
    this.events = const [],
    this.eventsPagination =
        const Pagination(page: 1, limit: 30, total: 0, totalPages: 0),
    this.albums = const [],
    this.posts = const [],
    this.postsPagination =
        const Pagination(page: 1, limit: 20, total: 0, totalPages: 0),
  });

  factory DiwanDetail.fromJson(Map<String, dynamic> json) {
    final rawDiwan = json['diwan'];
    final diwanMap = rawDiwan is Map
        ? Map<String, dynamic>.from(rawDiwan)
        : <String, dynamic>{};

    final rawNotices = json['notices'];
    final notices = rawNotices is List
        ? rawNotices
            .whereType<Map>()
            .map((m) => DiwanNotice.fromJson(Map<String, dynamic>.from(m)))
            .toList()
        : <DiwanNotice>[];

    final rawTypes = json['occasion_types'];
    final occasionTypes = rawTypes is List
        ? rawTypes
            .whereType<Map>()
            .map((m) => DiwanOccasionFilter.fromJson(Map<String, dynamic>.from(m)))
            .toList()
        : <DiwanOccasionFilter>[];

    final rawEvents = json['events'];
    final events = rawEvents is List
        ? rawEvents
            .whereType<Map>()
            .map((m) => Event.fromJson(Map<String, dynamic>.from(m)))
            .toList()
        : <Event>[];

    final rawPag = json['events_pagination'];
    final pagination = rawPag is Map
        ? Pagination.fromJson(Map<String, dynamic>.from(rawPag))
        : const Pagination(page: 1, limit: 30, total: 0, totalPages: 0);

    final rawAlbums = json['albums'];
    final albums = rawAlbums is List
        ? rawAlbums
            .whereType<Map>()
            .map((m) => EventAlbum.fromJson(Map<String, dynamic>.from(m)))
            .toList()
        : <EventAlbum>[];

    final rawPosts = json['posts'];
    final posts = rawPosts is List
        ? rawPosts
            .whereType<Map>()
            .map((m) => DiwanPost.fromJson(Map<String, dynamic>.from(m)))
            .toList()
        : <DiwanPost>[];

    final rawPostsPag = json['posts_pagination'];
    final postsPagination = rawPostsPag is Map
        ? Pagination.fromJson(Map<String, dynamic>.from(rawPostsPag))
        : const Pagination(page: 1, limit: 20, total: 0, totalPages: 0);

    return DiwanDetail(
      diwan: DiwanSummary.fromJson(diwanMap),
      notices: notices,
      occasionTypes: occasionTypes,
      events: events,
      eventsPagination: pagination,
      albums: albums,
      posts: posts,
      postsPagination: postsPagination,
    );
  }
}

/// صفحة قائمة الدواوين مع الترقيم.
class DiwansPage {
  final List<DiwanSummary> diwans;
  final Pagination pagination;

  const DiwansPage({
    required this.diwans,
    required this.pagination,
  });
}

int _toInt(Object? value) {
  if (value is num) return value.toInt();
  return int.tryParse('${value ?? ''}') ?? 0;
}

double? _nullableDouble(Object? value) {
  if (value == null) return null;
  if (value is num) return value.toDouble();
  return double.tryParse('$value');
}

String? _nullableText(Object? value) {
  if (value == null) return null;
  final text = '$value'.trim();
  return text.isEmpty ? null : text;
}
