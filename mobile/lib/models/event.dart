import 'package:timezone/data/latest_all.dart' as tzdata;
import 'package:timezone/timezone.dart' as tz;

import 'album.dart';

/// منطقة الخادم — نفس `_jerusalemZone` في `widgets/event_card.dart` ونفس
/// `_serverZone` في `state/reminder_alarms.dart`: كل ما يحسبه الخادم محسوب على
/// القدس، فساعة الحائط التي تُقارَن بها مواعيده تُقرأ عليها لا على منطقة الجهاز.
const String _jerusalemZone = 'Asia/Jerusalem';

bool _jerusalemLoaded = false;

/// ظهور المناسبة (تذكرة #166، والقرار في #141): «عامة» الافتراض، أو «بالرابط
/// فقط» — تُفتح برابطها (`/e/:id`) وبمعرّفها ولا تدخل أي قائمة عامة، ولا
/// يُعلنها الخادم بإشعار «مناسبة جديدة». القيمة السلكية (`wireValue`) هي ما
/// يقبله الخادم في `events.visibility`.
enum EventVisibility {
  public('public'),
  linkOnly('link_only');

  const EventVisibility(this.wireValue);

  final String wireValue;

  /// النصّ كما يُعرض في نموذج النشر والتعديل — من هنا وحده، فلا تفترق تسمية
  /// الشاشتين. قصير عمداً: منتقي الفلاتر في هاتف ضيّق، والتفصيل يُفهم من
  /// الخيارين نفسيهما (والخادم هو من يفرض القاعدة فعلاً).
  String get label => switch (this) {
        EventVisibility.public => 'عامة — تظهر للجميع',
        EventVisibility.linkOnly => 'بالرابط فقط — لا تظهر في القوائم',
      };

  /// `link_only` وحدها تعني الإخفاء؛ أي شيء آخر — ومنه صفّ من خادم أقدم لا
  /// يحمل المفتاح — «عامة»، مطابقةً لافتراض الخادم لا هبوطاً إلى الإخفاء.
  static EventVisibility fromWire(Object? value) =>
      '$value' == EventVisibility.linkOnly.wireValue
          ? EventVisibility.linkOnly
          : EventVisibility.public;
}

/// مناسبة — الحقول مطابقة لجدول `events` في الخادم.
///
/// روابط الوسائط تصل **مطلقة** من الخادم (withAbsoluteMedia)، فلا يبني التطبيق
/// أي عنوان بنفسه.
class Event {
  final int id;
  final String title;
  final String groomName;
  final String familyClan;
  /// معرّف ديوان العائلة المربوط إن وُجد — يتيح فتح ديوان العائلة بنقر اسمها.
  final int? diwanId;
  final String town;
  final String locationName;
  final String? secondaryLocationName;
  final double? latitude;
  final double? longitude;
  final String eventDate;
  final String? eventEndDate;
  final String? youthPartyDate;
  final String dinnerTime;
  final String? posterUrl;
  final String? audioUrl;
  final String? audioTitle;
  final String? hostPhone;

  /// «القرى والتجمعات» بند جامع، والقرية مكانٌ حقيقي تحته — كلاهما قد يغيب:
  /// صفّ قديم قبل القرى، أو مناسبة في بلدة معروفة أصلاً بلا بند جامع.
  final int? villageId;
  final String? villageName;

  /// «قريتي غير موجودة» — اسم كتبه الناشر بنفسه لقرية ليست في القائمة، ينتظر
  /// أن تعتمدها الإدارة. لا يجتمع مع `villageId` أبداً (قاعدة خادمية).
  final String? requestedVillageName;

  /// محافظة المناسبة (`events.region_id`) — تصل من الصفّ الكامل وحده
  /// (`GET /api/events/:id` و`GET /api/my-events`)، وتُقرأ في شاشة التعديل
  /// لتبدأ بمحافظة المناسبة كما هي لا بغيرها. `null` = بلا محافظة مسجَّلة.
  final int? regionId;

  /// ظهور المناسبة (تذكرة #166) — يصل من الصفّ الكامل وحده كذلك؛ القائمة
  /// العامة لا تحمل إلا العامة أصلاً، وغياب المفتاح يعني «عامة» كافتراض الخادم.
  final EventVisibility visibility;

  /// «انتهت» (تذكرة #167) — يصل من التغذية وحدها (`is_ended` على الصفّ،
  /// محسوباً بامتداد أيام المناسبة كلها في القاعدة)، وغيابه في التفاصيل أو من
  /// خادم أقدم يعني `false` فلا شارة.
  final bool isEnded;

  /// «مناسبة كبرى» (تذكرة #171) — يصل من التغذية وحدها (`is_featured` على
  /// الصفّ، محسوباً في القاعدة من `featured_until >= CURDATE()`). غيابه في
  /// التفاصيل أو من خادم أقدم يعني `false` فلا شارة، ولا يقارن العميل تواريخ.
  final bool isFeatured;

  /// موعد النشر المجدول (تذكرة #167) — `null` يعني «يُنشر فور اعتماده».
  /// يصل من الصفّ الكامل وحده (`GET /api/my-events`)، وهو **ساعة الحائط** التي
  /// كتبها صاحب المناسبة: الخادم يقرأ عمود `DATETIME` بتوقيت غرينتش، فتُقرأ
  /// حقوله بتوقيت UTC لا محلّياً (`formatPublishAt` في شاشة النشر).
  final DateTime? publishAt;

  /// حقلا الفنان — من `OCCASION_FIELDS`، ظاهران فقط لنوع يُشعلهما. غيابهما
  /// يعني عدم ظهورهما على الكرت والتفاصيل، لا نصّاً بديلاً.
  final String? artistName;
  final String? artistImageUrl;
  final int viewsCount;
  final Map<String, int> reactions;
  final List<Congratulation> congratulations;
  final OccasionType? occasionType;
  final List<Honoree> honorees;

  /// الأيام الإضافية (حنّة، غداء، …) — من `extra_days`، مرتّبة بالتاريخ من
  /// الخادم. خادم أقدم لا يرسل المفتاح أصلاً ← قائمة فارغة (النوع قد يُخفيها).
  final List<EventDay> extraDays;

  /// `null` يعني أنّ المفتاح غاب من استجابة الخادم (النوع مطفئ عرضه) — لا صفر.
  final int? congratulationsCount;
  final LatestCongratulation? latestCongratulation;

  /// `null` يعني أنّ المفتاح غاب من استجابة الخادم (النوع مطفئ عرضه) — لا صفر.
  final int? followersCount;
  final bool isReminded;

  /// عدّاد «جايين» العلني (تذكرة #168): مجموع إجمالي الحاضرين في أجوبة «جاي».
  /// `null` يعني أنّ المفتاح غاب — النوع يخفيه أو نغمته وقورة — لا صفر.
  final int? rsvpGoingCount;

  /// جواب المستخدم الحالي على هذه المناسبة. `null` تعني «لم يُجب بعد» — أو
  /// أنّ الخادم لم يُرسل المفتاح أصلاً (زائر، أو نوع `rsvp_enabled` مطفأ).
  final EventRsvp? myRsvp;

  /// `pending` / `approved` / `rejected` — يصل فقط من نقاط تُعيد الصف كاملاً
  /// (`GET /api/events/:id`، `GET /api/my-events`)؛ القائمة العامة تُسقطه
  /// عمداً (events.service.js LIST_COLUMNS) فيبقى `null` هناك.
  final String? status;

  /// صور أرشيف العرس — من `GET /api/events/:id` وحده، ولا تصل غير فارغة إلا
  /// لعرس معتمد انتهى. خادم أقدم لا يرسل المفتاح أصلاً ← قائمة فارغة.
  final List<ArchivePhoto> archivePhotos;

  /// ألبومات المناسبة المنشورة — من `GET /api/events/:id` وحده (ADR-0009).
  /// خادم أقدم لا يرسل المفتاح ← قائمة فارغة، فيبقى الأرشيف القديم ظاهراً.
  final List<EventAlbum> albums;

  const Event({
    required this.id,
    required this.title,
    required this.groomName,
    required this.familyClan,
    this.diwanId,
    required this.town,
    required this.locationName,
    required this.eventDate,
    required this.dinnerTime,
    this.secondaryLocationName,
    this.latitude,
    this.longitude,
    this.eventEndDate,
    this.youthPartyDate,
    this.posterUrl,
    this.audioUrl,
    this.audioTitle,
    this.hostPhone,
    this.villageId,
    this.villageName,
    this.requestedVillageName,
    this.regionId,
    this.visibility = EventVisibility.public,
    this.isEnded = false,
    this.isFeatured = false,
    this.publishAt,
    this.artistName,
    this.artistImageUrl,
    this.viewsCount = 0,
    this.reactions = const {},
    this.congratulations = const [],
    this.occasionType,
    this.honorees = const [],
    this.extraDays = const [],
    this.congratulationsCount,
    this.latestCongratulation,
    this.followersCount,
    this.isReminded = false,
    this.rsvpGoingCount,
    this.myRsvp,
    this.status,
    this.archivePhotos = const [],
    this.albums = const [],
  });

  int get totalReactions =>
      reactions.values.fold(0, (sum, value) => sum + value);

  /// اسم القرية كما يُعرض: القرية المعتمدة، وإلا — بلا قرية مربوطة — الاسم
  /// الذي كتبه الناشر بنفسه. `null` حين لا هذا ولا ذاك.
  String? get villageDisplayName {
    if (villageName != null && villageName!.isNotEmpty) return villageName;
    if (villageId == null &&
        requestedVillageName != null &&
        requestedVillageName!.isNotEmpty) {
      return requestedVillageName;
    }
    return null;
  }

  /// البلدة كما تُعرض للمستخدم — تُلحق باسم القرية حين تكون معروفة، بلا تغيير
  /// حرفي على `town` نفسها (تبقى القيمة الخام «القرى والتجمعات» كما وصلت).
  String get townDisplay {
    final village = villageDisplayName;
    return village == null ? town : '$town ($village)';
  }

  /// نسخة بحالة تذكير محدَّثة — تحدّث محلياً بعد نجاح POST/DELETE .../remind
  /// دون إعادة جلب الصفحة كاملة فتفقد ما تراكم من "عرض المزيد".
  /// ويمكن إرفاق جواب الحضور وعدّاده كما وصلا من ردّ PUT /rsvp.
  Event copyWithReminder({
    required bool isReminded,
    int? followersCount,
    EventRsvpState? rsvpState,
  }) => Event(
        id: id,
        title: title,
        groomName: groomName,
        familyClan: familyClan,
        diwanId: diwanId,
        town: town,
        locationName: locationName,
        secondaryLocationName: secondaryLocationName,
        latitude: latitude,
        longitude: longitude,
        eventDate: eventDate,
        dinnerTime: dinnerTime,
        eventEndDate: eventEndDate,
        youthPartyDate: youthPartyDate,
        posterUrl: posterUrl,
        audioUrl: audioUrl,
        audioTitle: audioTitle,
        hostPhone: hostPhone,
        villageId: villageId,
        villageName: villageName,
        requestedVillageName: requestedVillageName,
        visibility: visibility,
        isEnded: isEnded,
        isFeatured: isFeatured,
        publishAt: publishAt,
        artistName: artistName,
        artistImageUrl: artistImageUrl,
        viewsCount: viewsCount,
        reactions: reactions,
        congratulations: congratulations,
        occasionType: occasionType,
        honorees: honorees,
        extraDays: extraDays,
        congratulationsCount: congratulationsCount,
        latestCongratulation: latestCongratulation,
        followersCount: followersCount,
        isReminded: isReminded,
        rsvpGoingCount: rsvpState == null ? rsvpGoingCount : rsvpState.goingCount,
        myRsvp: rsvpState == null ? myRsvp : rsvpState.myRsvp,
        status: status,
        archivePhotos: archivePhotos,
      );

  /// عنوان بديل حين لا عنوان مخصّص — من النوع وأصحاب المناسبة، لا نص فرح ثابت.
  String get displayTitle {
    if (title.isNotEmpty) return title;
    final honoreeName = honorees.isNotEmpty ? honorees.first.name : groomName;
    final typeName = occasionType?.name ?? '';
    if (honoreeName.isEmpty) return typeName;
    return typeName.isEmpty ? honoreeName : '$typeName — $honoreeName';
  }

  /// أسماء أصحاب المناسبة، و`groomName` للصفوف القديمة بلا `honorees`.
  List<String> get _honoreeNames {
    final names = honorees
        .map((h) => h.name.trim())
        .where((n) => n.isNotEmpty)
        .toList();
    if (names.isEmpty && groomName.trim().isNotEmpty) names.add(groomName.trim());
    return names;
  }

  /// عنوان كرت التغذية: النوع واسم صاحب المناسبة («عرس معاذ النباري») دائماً،
  /// لا حقل العنوان الحرّ — ذاك قد يحمل اسم بلدة وحدها («اللد»). الأسماء
  /// موصولة بـ« و » كما يصلها `buildDefaultTitle` على الخادم. بلا اسم إطلاقاً
  /// يعود إلى [displayTitle].
  String get cardHeadline {
    final names = _honoreeNames;
    if (names.isEmpty) return displayTitle;
    final typeName = occasionType?.name ?? '';
    final joined = names.join(' و ');
    return typeName.isEmpty ? joined : '$typeName $joined';
  }

  /// العنوان الحرّ سطراً صغيراً تحت [cardHeadline] — فقط حين يضيف شيئاً: لا
  /// حين يذكر صاحب المناسبة باسمه الأوّل (العنوان الافتراضي والمستورَد يحملانه،
  /// والمستورَد كثيراً بلا اسم الأب: «زفاف العريس سلمان أبو عصا») ولا
  /// حين يكون اسم البلدة أو القرية نفسها، وهي في سطر المكان أصلاً.
  String? get cardSubtitle {
    final custom = title.trim();
    if (custom.isEmpty ||
        custom == cardHeadline ||
        custom == town ||
        custom == villageDisplayName) {
      return null;
    }
    final names = _honoreeNames;
    if (names.isNotEmpty && custom.contains(names.first.split(' ').first)) {
      return null;
    }
    return custom;
  }

  /// هل يُعرض «أضف إلى تقويم الهاتف» لهذه المناسبة؟ نفس شرط بوابة
  /// `GET /api/events/:id/calendar.ics` على الخادم (`PUBLIC_EVENT_VISIBLE_SQL_EVENTS`):
  /// معتمدة، وعامة، ومجدولةٌ بلغ موعدُها — وإلا ردّ المسار 404 والزرّ وعدٌ لا
  /// يُنفَّذ. الشاشة تفتح «بالرابط فقط» والمعلّقة (المالك يفتحها بمعرّفها)،
  /// فوجود الزرّ فيها بلا هذا الشرط رابطٌ ميّت.
  ///
  /// `null` يعني «الخادم لم يرسل المفتاح» — صفوف التغذية لا تحمل `status` ولا
  /// `publish_at`، وهي معتمدة عامة غير مجدولة بحكم استعلامها أصلاً — فغيابه لا
  /// يمنع، وقيمةٌ مرسلة مخالفة هي التي تمنع. نفس قاعدة زرّ المتابعة في شاشة
  /// التفاصيل (`event.status == null || event.status == 'approved'`).
  bool get canDownloadCalendar {
    if (status != null && status != 'approved') return false;
    if (visibility != EventVisibility.public) return false;
    final scheduledAt = publishAt;
    if (scheduledAt == null) return true;
    return !scheduledAt.toUtc().isAfter(_jerusalemWallClockNow());
  }

  factory Event.fromJson(Map<String, dynamic> json) {
    final rawReactions = json['reactions'];
    final reactions = <String, int>{};
    if (rawReactions is Map) {
      rawReactions.forEach((key, value) {
        reactions['$key'] = _toInt(value);
      });
    }

    final rawCongrats = json['congratulations'];
    final congratulations = rawCongrats is List
        ? rawCongrats
            .whereType<Map<String, dynamic>>()
            .map(Congratulation.fromJson)
            .toList()
        : <Congratulation>[];

    final rawType = json['occasion_type'];
    final occasionType =
        rawType is Map<String, dynamic> ? OccasionType.fromJson(rawType) : null;

    final rawHonorees = json['honorees'];
    final honorees = rawHonorees is List
        ? rawHonorees.whereType<Map<String, dynamic>>().map(Honoree.fromJson).toList()
        : <Honoree>[];

    final rawExtraDays = json['extra_days'];
    final extraDays = rawExtraDays is List
        ? rawExtraDays
            .whereType<Map<String, dynamic>>()
            .map(EventDay.fromJson)
            .toList()
        : <EventDay>[];

    final rawLatest = json['latest_congratulation'];

    final rawArchive = json['archive_photos'];
    final archivePhotos = rawArchive is List
        ? rawArchive
            .whereType<Map>()
            .map((m) => ArchivePhoto.fromJson(Map<String, dynamic>.from(m)))
            .where((photo) => photo.imageUrl.isNotEmpty)
            .toList()
        : <ArchivePhoto>[];

    final rawAlbums = json['albums'];
    final albums = rawAlbums is List
        ? rawAlbums
            .whereType<Map>()
            .map((m) => EventAlbum.fromJson(Map<String, dynamic>.from(m)))
            .toList()
        : <EventAlbum>[];

    return Event(
      id: _toInt(json['id']),
      title: '${json['title'] ?? ''}',
      groomName: '${json['groom_name'] ?? ''}',
      familyClan: '${json['family_clan'] ?? ''}',
      diwanId: json['diwan_id'] == null ? null : _toInt(json['diwan_id']),
      town: '${json['town'] ?? ''}',
      locationName: '${json['location_name'] ?? ''}',
      secondaryLocationName: _nullableString(json['secondary_location_name']),
      latitude: _toDouble(json['latitude']),
      longitude: _toDouble(json['longitude']),
      eventDate: _toDate(json['event_date']),
      eventEndDate: json['event_end_date'] == null
          ? null
          : _toDate(json['event_end_date']),
      youthPartyDate: json['youth_party_date'] == null
          ? null
          : _toDate(json['youth_party_date']),
      dinnerTime: '${json['dinner_time'] ?? ''}',
      posterUrl: _nullableString(json['poster_url']),
      audioUrl: _nullableString(json['audio_url']),
      audioTitle: _nullableString(json['audio_title']),
      hostPhone: _nullableString(json['host_phone']),
      villageId: json['village_id'] == null ? null : _toInt(json['village_id']),
      villageName: _nullableString(json['village_name']),
      requestedVillageName: _nullableString(json['requested_village_name']),
      regionId: json['region_id'] == null ? null : _toInt(json['region_id']),
      visibility: EventVisibility.fromWire(json['visibility']),
      // «انتهت» (تذكرة #167): الخادم يرسلها `true` في التغذية وحدها؛ و1/0 من
      // خادم أقدم تُقرأ كما هي، والغياب `false`.
      isEnded: json['is_ended'] == true || json['is_ended'] == 1 || json['is_ended'] == '1',
      // «مناسبة كبرى» (تذكرة #171): الخادم يرسلها منطقية في التغذية؛ و1/0 من
      // خادم أقدم تُقرأ كما هي، والغياب `false` فلا شارة على كرتٍ لا يعرفها.
      isFeatured: json['is_featured'] == true || json['is_featured'] == 1 || json['is_featured'] == '1',
      publishAt: _toPublishWallClock(json['publish_at']),
      artistName: _nullableString(json['artist_name']),
      artistImageUrl: _nullableString(json['artist_image_url']),
      viewsCount: _toInt(json['views_count']),
      reactions: reactions,
      congratulations: congratulations,
      occasionType: occasionType,
      honorees: honorees,
      extraDays: extraDays,
      congratulationsCount: json.containsKey('congratulations_count')
          ? _toInt(json['congratulations_count'])
          : null,
      latestCongratulation: rawLatest is Map<String, dynamic>
          ? LatestCongratulation.fromJson(rawLatest)
          : null,
      followersCount: json.containsKey('followers_count')
          ? _toInt(json['followers_count'])
          : null,
      isReminded: json['is_reminded'] == true,
      // الحقلان يغيبان معاً حين يخفيهما النوع أو يكون العميل زائراً — والغياب
      // يبقى `null` لا صفراً (نفس قاعدة `followers_count` أعلاه).
      rsvpGoingCount: json.containsKey('rsvp_going_count')
          ? _toInt(json['rsvp_going_count'])
          : null,
      myRsvp: json['my_rsvp'] is Map<String, dynamic>
          ? EventRsvp.fromJson(json['my_rsvp'] as Map<String, dynamic>)
          : null,
      status: _nullableString(json['status']),
      archivePhotos: archivePhotos,
      albums: albums,
    );
  }
}

/// حالة الحضور والتذكير بعد PUT /rsvp؛ العدّاد المخفي يبقى null لا صفراً.
typedef EventRsvpState = ({
  EventRsvp? myRsvp,
  int? goingCount,
  bool isReminded,
  int? followersCount,
});

/// جواب الحضور — «جاي» أو «مش جاي» (تذكرة #168، ADR-0015).
///
/// `source` من الخادم (`account` اليوم، و`share_page` للضيف في تذكرة أخرى)،
/// والعميل يعرضه ولا يستنتجه. **لا هاتف في هذا النموذج عمداً**: الخادم لا
/// ينتقي `guest_phone` في أي ردّ، فلا حقل هنا يمكن أن يُملأ به يوماً.
class EventRsvp {
  final String response;
  final int partySize;
  final String source;

  const EventRsvp({
    required this.response,
    required this.partySize,
    required this.source,
  });

  /// «جاي» — الجواب الوحيد الذي يُنشئ «ذكّرني» على الخادم.
  bool get isGoing => response == 'yes';

  factory EventRsvp.fromJson(Map<String, dynamic> json) => EventRsvp(
        response: '${json['response'] ?? ''}',
        partySize: _toInt(json['party_size']),
        source: '${json['source'] ?? 'account'}',
      );
}

/// سطر واحد في «مين جاي» — اسم صاحب الجواب كما أعاده الخادم
/// (`users.full_name` للحساب، `guest_name` للضيف) مع الجواب والعدد والمصدر.
/// و`invite` (تذكرة #183): الدعوة الشخصية التي جاء منها الجواب، أو `null` لجواب
/// عادي — «مين جاي» تكتب منها «دعوة: فلان — فُتحت/لم تُفتح».
class EventRsvpEntry {
  final int id;
  final String name;
  final String response;
  final int partySize;
  final String source;
  final EventInvite? invite;

  const EventRsvpEntry({
    required this.id,
    required this.name,
    required this.response,
    required this.partySize,
    required this.source,
    this.invite,
  });

  bool get isGoing => response == 'yes';

  factory EventRsvpEntry.fromJson(Map<String, dynamic> json) => EventRsvpEntry(
        id: _toInt(json['id']),
        name: '${json['name'] ?? ''}',
        response: '${json['response'] ?? ''}',
        partySize: _toInt(json['party_size']),
        source: '${json['source'] ?? 'account'}',
        invite: json['invite'] is Map<String, dynamic>
            ? EventInvite.fromJson(json['invite'] as Map<String, dynamic>)
            : null,
      );
}

/// مجاميع «مين جاي» — `going_count` هو مجموع العدد نفسه الذي يحمله
/// `rsvp_going_count` العلني، و`*_rows` عدد الأجوبة لا عدد الأشخاص.
class EventRsvpTotals {
  final int goingCount;
  final int goingRows;
  final int notGoingRows;
  final int totalRows;

  const EventRsvpTotals({
    required this.goingCount,
    required this.goingRows,
    required this.notGoingRows,
    required this.totalRows,
  });

  factory EventRsvpTotals.fromJson(Map<String, dynamic> json) => EventRsvpTotals(
        goingCount: _toInt(json['going_count']),
        goingRows: _toInt(json['going_rows']),
        notGoingRows: _toInt(json['not_going_rows']),
        totalRows: _toInt(json['total_rows']),
      );
}

/// ردّ `GET /api/events/:id/rsvps` كاملاً — للمالك أو أدمن في نطاقه وحدهما.
class EventRsvpList {
  final List<EventRsvpEntry> rsvps;
  final EventRsvpTotals totals;

  const EventRsvpList({required this.rsvps, required this.totals});

  factory EventRsvpList.fromJson(Map<String, dynamic> json) {
    final raw = json['rsvps'];
    final rsvps = raw is List
        ? raw
            .whereType<Map<String, dynamic>>()
            .map(EventRsvpEntry.fromJson)
            .toList()
        : <EventRsvpEntry>[];
    final rawTotals = json['totals'];
    return EventRsvpList(
      rsvps: rsvps,
      totals: EventRsvpTotals.fromJson(
        rawTotals is Map<String, dynamic> ? rawTotals : const {},
      ),
    );
  }
}

/// جواب دعوةٍ شخصية كما يعيده `GET /api/events/:id/invites` — `response` و
/// `party_size` وحدهما: اسم الدعوة في صفّ الدعوة نفسه، والهاتف لا يرسله الخادم
/// في أي استجابة (ADR-0015 §2).
class EventInviteAnswer {
  final String response;
  final int partySize;

  const EventInviteAnswer({required this.response, required this.partySize});

  bool get isGoing => response == 'yes';

  factory EventInviteAnswer.fromJson(Map<String, dynamic> json) =>
      EventInviteAnswer(
        response: '${json['response'] ?? ''}',
        partySize: _toInt(json['party_size']),
      );
}

/// دعوة شخصية واحدة (تذكرة #183): اسم الضيف الذي كتبه صاحب المناسبة، وتوكِنه
/// (٣٢ حرفاً hex)، ورابطها المطلق كما بناه الخادم (`/e/:id/i/<token>`)، و
/// `openedAt` أول فتح، وجوابها إن وُجد.
///
/// الصفّ القادم من «مين جاي» (`EventRsvpEntry.invite`) يحمل `id` و`name` و
/// `openedAt` وحدها — `token` و`url` تُقرآن فارغتين هناك ولا تُعرضان، فلا يُبنى
/// رابط في العميل أبداً.
class EventInvite {
  final int id;
  final String name;
  final String token;
  final String url;
  final String? openedAt;
  final EventInviteAnswer? rsvp;

  const EventInvite({
    required this.id,
    required this.name,
    this.token = '',
    this.url = '',
    this.openedAt,
    this.rsvp,
  });

  /// «فُتحت» — أي أنّ صاحب المناسبة يعرف أن الدعوة وصلت صاحبها.
  bool get isOpened => openedAt != null;

  factory EventInvite.fromJson(Map<String, dynamic> json) {
    final rawRsvp = json['rsvp'];
    return EventInvite(
      id: _toInt(json['id']),
      name: '${json['name'] ?? ''}',
      token: _nullableString(json['token']) ?? '',
      url: _nullableString(json['url']) ?? '',
      openedAt: _nullableString(json['opened_at']),
      rsvp: rawRsvp is Map<String, dynamic>
          ? EventInviteAnswer.fromJson(rawRsvp)
          : null,
    );
  }
}

/// ردّ `GET /api/events/:id/invites` كاملاً — لصاحب المناسبة أو أدمن في نطاقه.
class EventInviteList {
  final List<EventInvite> invites;

  const EventInviteList({required this.invites});

  factory EventInviteList.fromJson(Map<String, dynamic> json) {
    final raw = json['invites'];
    return EventInviteList(
      invites: raw is List
          ? raw
              .whereType<Map<String, dynamic>>()
              .map(EventInvite.fromJson)
              .toList()
          : <EventInvite>[],
    );
  }
}

/// صورة واحدة من أرشيف العرس — رابط Cloudinary مطلق كما خزّنه الخادم (ADR-0008).
/// الأبعاد اختيارية: صورة قديمة قد تصل بلا عرض ولا ارتفاع.
class ArchivePhoto {
  final int id;
  final String imageUrl;
  final int? width;
  final int? height;
  final String? createdAt;

  const ArchivePhoto({
    required this.id,
    required this.imageUrl,
    this.width,
    this.height,
    this.createdAt,
  });

  factory ArchivePhoto.fromJson(Map<String, dynamic> json) => ArchivePhoto(
        id: _toInt(json['id']),
        imageUrl: _nullableString(json['image_url']) ?? '',
        width: json['width'] == null ? null : _toInt(json['width']),
        height: json['height'] == null ? null : _toInt(json['height']),
        createdAt: _nullableString(json['created_at']),
      );
}

/// تبريكة على مناسبة.
class Congratulation {
  final int id;
  final String senderName;
  final String? badgeTitle;
  final String message;
  final String? createdAt;
  final String? status;

  const Congratulation({
    required this.id,
    required this.senderName,
    required this.message,
    this.badgeTitle,
    this.createdAt,
    this.status,
  });

  /// معلَّقة ولم تُعتمد بعد — لا يراها إلا مُرسِلها (الخادم لا يبثّها لغيره).
  bool get isPending => status == 'pending';

  factory Congratulation.fromJson(Map<String, dynamic> json) => Congratulation(
        id: _toInt(json['id']),
        senderName: '${json['sender_name'] ?? ''}',
        // شارة فارغة تبقى فارغة — لا بديل ثابت («مبارك الفرح») يُحقَن هنا.
        badgeTitle: _nullableString(json['badge_title']),
        message: '${json['message'] ?? ''}',
        createdAt: _nullableString(json['created_at']),
        status: _nullableString(json['status']),
      );
}

/// آخر تبريكة على مناسبة — من `latest_congratulation` في GET /api/events.
class LatestCongratulation {
  final String senderName;
  final String message;
  final String? createdAt;

  const LatestCongratulation({
    required this.senderName,
    required this.message,
    this.createdAt,
  });

  factory LatestCongratulation.fromJson(Map<String, dynamic> json) =>
      LatestCongratulation(
        senderName: '${json['sender_name'] ?? ''}',
        message: '${json['message'] ?? ''}',
        createdAt: _nullableString(json['created_at']),
      );
}

/// صاحب مناسبة واحد — عرس له عريس (وربما عروس)، عزاء له متوفَّى، وهكذا.
class Honoree {
  final String name;
  final String? role;
  final int position;

  const Honoree({required this.name, this.role, this.position = 0});

  factory Honoree.fromJson(Map<String, dynamic> json) => Honoree(
        name: '${json['name'] ?? ''}',
        role: _nullableString(json['role']),
        position: _toInt(json['position']),
      );
}

/// يوم واحد من أيام مناسبة متعددة الأيام («الحنّة»، «الغداء»، …) — من
/// `extra_days` في استجابة الخادم. الاسم والتاريخ إلزاميان خادمياً؛ المكان
/// والوقت حرّان (`null` حين غابا). التاريخ يُطبَّع إلى `YYYY-MM-DD` كبقيّة
/// تواريخ المناسبة عبر [_toDate].
class EventDay {
  final String name;
  final String dayDate;
  final String? place;
  final String? dayTime;
  final int position;

  const EventDay({
    required this.name,
    required this.dayDate,
    this.place,
    this.dayTime,
    this.position = 0,
  });

  factory EventDay.fromJson(Map<String, dynamic> json) => EventDay(
        name: '${json['name'] ?? ''}',
        dayDate: _toDate(json['day_date']),
        place: _nullableString(json['place']),
        dayTime: _nullableString(json['day_time']),
        position: _toInt(json['position']),
      );
}

/// حقل واحد من إعداد نوع المناسبة — من GET /api/occasion-types.
class OccasionTypeField {
  final String fieldKey;
  final String label;
  final bool isVisible;
  final bool isRequired;
  final int position;

  const OccasionTypeField({
    required this.fieldKey,
    required this.label,
    required this.isVisible,
    required this.isRequired,
    required this.position,
  });

  factory OccasionTypeField.fromJson(Map<String, dynamic> json) =>
      OccasionTypeField(
        fieldKey: '${json['field_key'] ?? ''}',
        label: '${json['label'] ?? ''}',
        isVisible: json['is_visible'] == true,
        isRequired: json['is_required'] == true,
        position: _toInt(json['position']),
      );
}

/// نوع مناسبة — بيانات وقت تشغيل من GET /api/occasion-types، لا ثابت في العميل.
class OccasionType {
  final int id;
  final String name;
  final String icon;
  final String color;
  final int position;
  final bool isActive;
  final bool createsCollision;
  final bool warnsOthers;
  final bool premoderateMessages;
  final bool showCongratulationsCount;
  final bool showFollowersCount;
  final bool showViewsCount;
  final String congratulationsLabel;
  final String? defaultBadgeTitle;
  final String? defaultPosterUrl;
  final bool legacyClientSupported;
  final String tone;
  /// تأكيد الحضور (تذكرة #168): يفتح زرّي «جاي/مش جاي» على مناسبات هذا النوع.
  /// وغياب المفتاح يعني مطفأً — الميزة لا تُفترض مفعّلة.
  final bool rsvpEnabled;
  /// هل يُعرض عدّاد الجايين لهذا النوع؟ الخادم يُغيّبه لنوع `solemn` دائماً،
  /// والعميل يقرأ ما وصل بدل إعادة اشتقاق القاعدة.
  final bool showRsvpCount;
  final List<OccasionTypeField> fields;
  final List<String> reactions;
  /// الرسائل الجاهزة لهذا النوع (تذكرة #170) من `GET /api/occasion-types` —
  /// **النشِطة وحدها**، فالمطفأة لا تصل العميل أصلاً. تُغذّي ورقة «اختر رسالة»
  /// خلف «بارك»/«عزّي»، وتغيب عن مناسبة نوعها بلا رسائل (قائمة فارغة).
  final List<OccasionMessage> messages;

  const OccasionType({
    required this.id,
    required this.name,
    required this.icon,
    required this.color,
    required this.position,
    required this.isActive,
    required this.createsCollision,
    required this.warnsOthers,
    required this.premoderateMessages,
    required this.showCongratulationsCount,
    required this.showFollowersCount,
    required this.showViewsCount,
    required this.congratulationsLabel,
    required this.legacyClientSupported,
    required this.tone,
    this.rsvpEnabled = false,
    this.showRsvpCount = true,
    this.defaultBadgeTitle,
    this.defaultPosterUrl,
    this.fields = const [],
    this.reactions = const [],
    this.messages = const [],
  });

  /// حصراً من `tone` — لا فحص على اسم النوع في أي مكان.
  bool get isSolemn => tone == 'solemn';

  /// `fields` تصل مرشَّحة مسبقاً من الخادم على `is_visible = 1`.
  bool showsField(String key) => fields.any((field) => field.fieldKey == key);

  String? labelFor(String key) {
    for (final field in fields) {
      if (field.fieldKey == key) return field.label;
    }
    return null;
  }

  bool isRequiredField(String key) =>
      fields.any((field) => field.fieldKey == key && field.isRequired);

  factory OccasionType.fromJson(Map<String, dynamic> json) {
    final rawFields = json['fields'];
    final fields = rawFields is List
        ? rawFields
            .whereType<Map<String, dynamic>>()
            .map(OccasionTypeField.fromJson)
            .toList()
        : <OccasionTypeField>[];

    final rawReactions = json['reactions'];
    final reactions =
        rawReactions is List ? rawReactions.map((r) => '$r').toList() : <String>[];

    final rawMessages = json['messages'];
    final messages = rawMessages is List
        ? rawMessages
            .whereType<Map<String, dynamic>>()
            .map(OccasionMessage.fromJson)
            .where((message) => message.body.isNotEmpty)
            .toList()
        : <OccasionMessage>[];

    return OccasionType(
      id: _toInt(json['id']),
      name: '${json['name'] ?? ''}',
      icon: '${json['icon'] ?? ''}',
      color: '${json['color'] ?? ''}',
      position: _toInt(json['position']),
      isActive: json['is_active'] == true,
      createsCollision: json['creates_collision'] == true,
      warnsOthers: json['warns_others'] == true,
      premoderateMessages: json['premoderate_messages'] == true,
      showCongratulationsCount: json['show_congratulations_count'] == true,
      showFollowersCount: json['show_followers_count'] == true,
      showViewsCount: json['show_views_count'] == true,
      congratulationsLabel: '${json['congratulations_label'] ?? ''}',
      defaultBadgeTitle: _nullableString(json['default_badge_title']),
      defaultPosterUrl: _nullableString(json['default_poster_url']),
      legacyClientSupported: json['legacy_client_supported'] == true,
      tone: '${json['tone'] ?? 'festive'}',
      rsvpEnabled: json['rsvp_enabled'] == true,
      // الغياب يعني «لم يُقرَّر» فيُعرض العدّاد — نفس قاعدة `show_followers_count`
      // في الخادم، والفرض الفعلي لنوع `solemn` يقع هناك لا هنا.
      showRsvpCount: json['show_rsvp_count'] != false,
      fields: fields,
      reactions: reactions,
      messages: messages,
    );
  }
}

/// رسالة جاهزة واحدة لنوع مناسبة (تذكرة #170) — `{ id, body }` كما يرسلها
/// `GET /api/occasion-types`. لا `is_active` هنا: الخادم لا يرسل المطفأة أصلاً.
class OccasionMessage {
  final int id;
  final String body;

  const OccasionMessage({required this.id, required this.body});

  factory OccasionMessage.fromJson(Map<String, dynamic> json) => OccasionMessage(
        id: _toInt(json['id']),
        body: '${json['body'] ?? ''}'.trim(),
      );
}

/// نقطة على الخريطة — من GET /api/map/events. لا يحمل نوع المناسبة (الخادم لا يرسله هنا).
class MapPoint {
  final int id;
  final String title;
  final String groomName;
  final String town;
  final String eventDate;
  final String locationName;
  final String? posterUrl;
  final double latitude;
  final double longitude;
  final String? wazeUrl;

  const MapPoint({
    required this.id,
    required this.title,
    required this.groomName,
    required this.town,
    required this.eventDate,
    required this.locationName,
    required this.latitude,
    required this.longitude,
    this.posterUrl,
    this.wazeUrl,
  });

  /// عنوان بديل محايد حين لا عنوان مخصّص — لا نوع مناسبة معروف هنا فلا يُخترع.
  String get displayTitle => title.isEmpty ? groomName : title;

  factory MapPoint.fromJson(Map<String, dynamic> json) => MapPoint(
        id: _toInt(json['id']),
        title: '${json['title'] ?? ''}',
        groomName: '${json['groom_name'] ?? ''}',
        town: '${json['town'] ?? ''}',
        eventDate: _toDate(json['event_date']),
        locationName: '${json['location_name'] ?? ''}',
        latitude: _toDouble(json['latitude']) ?? 0,
        longitude: _toDouble(json['longitude']) ?? 0,
        posterUrl: _nullableString(json['poster_url']),
        wazeUrl: _nullableString(json['waze_url']),
      );
}

/// قصة مباشرة — من GET /api/stories.
class Story {
  final int id;
  final String title;
  final String? clan;
  final String? town;
  final String? image;
  final bool isLive;
  final bool isAd;
  final String? advertiserName;
  final String? targetUrl;
  final String? linkPlatform;
  final String? ctaLabel;
  final int slideDurationSeconds;

  /// موضع الظهور (تذكرة #173): `bar` شريط الستوريات كما كان، `carousel`
  /// كاروسيل البانرات أعلى التغذية، `feed` إعلان بين الكروت بعد كل فاصل
  /// `feed_ad_interval` يرسله الخادم (افتراضه ٨). القائمة
  /// مغلقة على الخادم (`STORY_PLACEMENTS` في constants.js)، وهذا العميل يعرض
  /// المواضع الثلاثة ولا يعرف رابعاً.
  final String placement;

  const Story({
    required this.id,
    required this.title,
    this.clan,
    this.town,
    this.image,
    this.isLive = false,
    this.isAd = false,
    this.advertiserName,
    this.targetUrl,
    this.linkPlatform,
    this.ctaLabel,
    this.slideDurationSeconds = _defaultSlideDurationSeconds,
    this.placement = defaultPlacement,
  });

  /// سقوط وحيد حين يغيب `slide_duration_seconds` من ردّ قديم — الخادم يرسل
  /// القيمة الفعلية دائماً لكل قصة على حدة (افتراضه هناك أيضاً ٥)، فهذا
  /// الرقم لا يُستعمل إلا حين يغيب المفتاح نفسه من الاستجابة.
  static const int _defaultSlideDurationSeconds = 5;

  /// الموضع الافتراضي: ردٌّ قديم أو محفوظ بلا المفتاح (خادم سبق #173) يُقرأ
  /// شريطاً — فلا تختفي ستوري من الشريط بسبب غياب حقل.
  static const String defaultPlacement = 'bar';

  factory Story.fromJson(Map<String, dynamic> json) => Story(
        id: _toInt(json['id']),
        title: '${json['title'] ?? ''}',
        clan: _nullableString(json['clan']),
        town: _nullableString(json['town']),
        image: _nullableString(json['image']),
        isLive: json['isLive'] == true || _toInt(json['is_live']) == 1,
        isAd: json['is_ad'] == true,
        advertiserName: _nullableString(json['advertiser_name']),
        targetUrl: _nullableString(json['target_url']),
        linkPlatform: _nullableString(json['link_platform']),
        ctaLabel: _nullableString(json['cta_label']),
        slideDurationSeconds: _slideDuration(json['slide_duration_seconds']),
        placement: _placement(json['placement']),
      );

  /// قيمة خارج القائمة المغلقة (أو غائبة) تُقرأ `bar` لا تُعرض كما هي: موضع
  /// مجهول لا يجوز أن يُخفي ستورياً من الشريط ولا أن يضعها في كاروسيل.
  static String _placement(Object? raw) {
    final value = raw is String ? raw.trim() : '';
    return const {'bar', 'carousel', 'feed'}.contains(value) ? value : defaultPlacement;
  }

  /// مدّة غير موجبة تجعل `AnimationController` يكتمل فور انطلاقه، فيقفز
  /// العارض عبر كل القصص ويُغلق نفسه — عطلٌ كامل لا تدهور. الخادم لا ينتج
  /// هذه القيمة اليوم (`parseId` يرفضها والعمود `NOT NULL DEFAULT 5`)، لكن
  /// العارض لا يجب أن يتوقّف سلامته على ذلك.
  static int _slideDuration(Object? raw) {
    if (raw == null) return _defaultSlideDurationSeconds;
    final seconds = _toInt(raw);
    return seconds > 0 ? seconds : _defaultSlideDurationSeconds;
  }
}

/// معلومات ترقيم صفحات — من `pagination` في GET /api/events.
class Pagination {
  final int page;
  final int limit;
  final int total;
  final int totalPages;

  const Pagination({
    required this.page,
    required this.limit,
    required this.total,
    required this.totalPages,
  });

  bool get hasMore => page < totalPages;

  factory Pagination.fromJson(Map<String, dynamic> json) => Pagination(
        page: _toInt(json['page']),
        limit: _toInt(json['limit']),
        total: _toInt(json['total']),
        totalPages: _toInt(json['totalPages']),
      );
}

/// إعلان تعديل تاريخ/مكان مناسبة — من `announcements` في GET /api/events.
///
/// `event` هو كرت المناسبة **كاملاً**، بنفس شكل `GET /api/events`
/// (`honorees`، `occasion_type` بحقوله، `village_name`، `extra_days`) — لا
/// حقولاً مختصرة. الحقول المختصرة كانت تُظهر اسم البلدة وحده حين يكون `title`
/// هو اسم البلدة، فتتطابق كرتان لمناسبتين مختلفتين في البلدة نفسها.
class Announcement {
  final int id;
  final int eventId;
  final String oldValue;
  final String newValue;
  final String? publishedAt;
  final Event event;

  const Announcement({
    required this.id,
    required this.eventId,
    required this.oldValue,
    required this.newValue,
    required this.event,
    this.publishedAt,
  });

  factory Announcement.fromJson(Map<String, dynamic> json) {
    final rawEvent = json['event'];
    return Announcement(
      id: _toInt(json['id']),
      eventId: _toInt(json['event_id']),
      oldValue: '${json['old_value'] ?? ''}',
      newValue: '${json['new_value'] ?? ''}',
      publishedAt: _nullableString(json['published_at']),
      // خادم أقدم بلا `event` لا يُسقط الشاشة: كرت بلا بيانات يبقى فارغاً.
      event: rawEvent is Map<String, dynamic>
          ? Event.fromJson(rawEvent)
          : Event.fromJson(const <String, dynamic>{}),
    );
  }
}

/// سطر واحد في سجلّ تعديلات مناسبة — من GET /api/events/:id/amendments.
/// التصنيف (`critical`/`cosmetic`) وحالة الصفّ (`pending`/`approved`/`rejected`)
/// من الخادم وحده، لا تُشتقّان هنا.
class Amendment {
  final int id;
  final String field;
  final String? oldValue;
  final String? newValue;
  final String classification;
  final String status;
  final String? createdAt;
  final String? changedByName;

  const Amendment({
    required this.id,
    required this.field,
    required this.classification,
    required this.status,
    this.oldValue,
    this.newValue,
    this.createdAt,
    this.changedByName,
  });

  bool get isCritical => classification == 'critical';

  factory Amendment.fromJson(Map<String, dynamic> json) => Amendment(
        id: _toInt(json['id']),
        field: '${json['field'] ?? ''}',
        oldValue: _nullableString(json['old_value']),
        newValue: _nullableString(json['new_value']),
        classification: '${json['classification'] ?? 'cosmetic'}',
        status: '${json['status'] ?? 'approved'}',
        createdAt: _nullableString(json['created_at']),
        changedByName: _nullableString(json['changed_by_name']),
      );
}

// --- مساعدات تحويل ------------------------------------------------

int _toInt(dynamic value) {
  if (value is int) return value;
  if (value is num) return value.toInt();
  return int.tryParse('${value ?? ''}') ?? 0;
}

/// مناسبة قائمة يشبهها ما يُنشر الآن — عنصر `details.duplicates` في ردّ 409
/// (`POSSIBLE_DUPLICATE`) من POST /api/events. التقييم (`confidence`) والأسباب
/// من الخادم وحده؛ العميل يعرضها ولا يعيد اشتقاقها.
class PossibleDuplicate {
  final int id;
  final String title;
  final List<String> honorees;
  final String town;
  final String eventDate;
  final String? eventEndDate;
  final String status;
  final String? occasionTypeName;
  final String? posterUrl;
  final String confidence;
  final List<String> reasons;

  const PossibleDuplicate({
    required this.id,
    required this.title,
    required this.honorees,
    required this.town,
    required this.eventDate,
    this.eventEndDate,
    required this.status,
    this.occasionTypeName,
    this.posterUrl,
    required this.confidence,
    required this.reasons,
  });

  bool get isCertain => confidence == 'certain';

  factory PossibleDuplicate.fromJson(Map<String, dynamic> json) {
    List<String> strings(dynamic value) => value is List
        ? value.map((e) => '$e'.trim()).where((e) => e.isNotEmpty).toList()
        : <String>[];
    final endDate = _nullableString(json['event_end_date']);
    return PossibleDuplicate(
      id: _toInt(json['id']),
      title: '${json['title'] ?? ''}',
      honorees: strings(json['honorees']),
      town: '${json['town'] ?? ''}',
      eventDate: _toDate(json['event_date']),
      eventEndDate: endDate == null ? null : _toDate(endDate),
      status: '${json['status'] ?? ''}',
      occasionTypeName: _nullableString(json['occasion_type_name']),
      posterUrl: _nullableString(json['poster_url']),
      confidence: '${json['confidence'] ?? ''}',
      reasons: strings(json['reasons']),
    );
  }
}

double? _toDouble(dynamic value) {
  if (value == null) return null;
  if (value is num) return value.toDouble();
  return double.tryParse('$value');
}

String? _nullableString(dynamic value) {
  if (value == null) return null;
  final text = '$value'.trim();
  return text.isEmpty ? null : text;
}

/// MySQL يرجّع DATE كسلسلة ISO كاملة أحياناً — نأخذ الجزء اليومي فقط.
String _toDate(dynamic value) {
  final text = '${value ?? ''}';
  if (text.isEmpty) return '';
  final parsed = DateTime.tryParse(text);
  if (parsed == null) return text;
  final month = parsed.month.toString().padLeft(2, '0');
  final day = parsed.day.toString().padLeft(2, '0');
  return '${parsed.year}-$month-$day';
}

/// موعد النشر المجدول (تذكرة #167) كـ**ساعة حائط**: الخادم يقرأ عمود `DATETIME`
/// بتوقيت غرينتش (`pool.js`: `timezone: 'Z'`)، فيصل `publish_at` بصيغة ISO
/// تنتهي بـ`Z` وحقوله هي ما كتبه صاحب المناسبة. تُقرأ إلى UTC كي تبقى حقولها
/// (`hour`/`minute`) هي التي تُعرض وتُرسَل، ولا يزحزحها توقيت الجهاز.
DateTime? _toPublishWallClock(dynamic value) {
  final text = '${value ?? ''}'.trim();
  if (text.isEmpty) return null;
  final parsed = DateTime.tryParse(text);
  return parsed?.toUtc();
}

/// ساعة حائط القدس الآن كـ`DateTime.utc` — **ساعة الحائط لا اللحظة**، كي تُقارَن
/// بـ`publishAt` الذي هو ساعة حائط صاحب المناسبة في غلاف UTC (انظر
/// `_toPublishWallClock` أعلاه). مقارنةُ لحظةٍ بلحظة تُزيح الموعد ساعتين أو ثلاثاً
/// — مقدار فرق منطقة القدس عن غرينتش — فيظهر الزرّ قبل موعده أو بعده.
DateTime _jerusalemWallClockNow([DateTime? now]) {
  if (!_jerusalemLoaded) {
    tzdata.initializeTimeZones();
    _jerusalemLoaded = true;
  }
  final local =
      tz.TZDateTime.from(now ?? DateTime.now(), tz.getLocation(_jerusalemZone));
  return DateTime.utc(
    local.year,
    local.month,
    local.day,
    local.hour,
    local.minute,
    local.second,
  );
}
