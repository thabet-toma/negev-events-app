import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../api/negev_api.dart';
import '../config.dart';
import '../main.dart';
import '../models/album.dart';
import '../models/event.dart';
import '../state/analytics.dart';
import '../state/audio_coordinator.dart';
import '../state/rate_us.dart';
import '../state/share_event.dart';
import '../theme.dart';
import '../widgets/async_view.dart';
import '../widgets/auth_action_button.dart';
import '../widgets/congratulations.dart';
import '../widgets/event_card.dart';
import '../widgets/rate_us_prompt.dart';
import 'albums_screen.dart';
import 'card_studio_screen.dart';
import 'diwan_detail_screen.dart';

/// ارتفاع بوستر التفاصيل — عادي مقابل نبرة `solemn`، بنفس نسبة كرت القائمة
/// (#20 خطوة ١٥).
const double _detailsPosterHeight = 250;
const double _detailsPosterHeightSolemn = 194;

/// رابط خرائط Google للمناسبة (تذكرة #176) — **بالإحداثيات إن وُجدت، وباسم
/// المكان والبلدة إن غابت**، على قاعدة `eventNavUrls` في الويب (`web/app.js`)
/// نفسها، بلا اسم المحافظة الذي يلحقه الويب: التطبيق يحمل `region_id` لا اسمه.
/// فزرّ الملاحة يعمل لمناسبة بلا دبّوس، بخلاف زرّ Waze الذي يحتاج نقطة.
/// النصّ يُرمَّز بـ`Uri.encodeComponent` فلا تكسر مسافةٌ أو «—» عنوانَ البحث.
String eventMapsUrl(Event event) {
  final latitude = event.latitude;
  final longitude = event.longitude;
  if (latitude != null && longitude != null) {
    return 'https://www.google.com/maps/search/?api=1&query=$latitude,$longitude';
  }
  final query = [event.locationName, event.townDisplay]
      .map((part) => part.trim())
      .where((part) => part.isNotEmpty)
      .join(' ');
  return 'https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent(query)}';
}

/// تفاصيل مناسبة: البوستر، المعلومات، الشيلة، التفاعلات، التبريكات — كلها
/// مقادة بإعداد نوع المناسبة (`occasion_type`)، لا نص فرح ثابت.
class EventDetailsScreen extends StatefulWidget {
  const EventDetailsScreen({super.key, required this.eventId});

  final int eventId;

  @override
  State<EventDetailsScreen> createState() => _EventDetailsScreenState();
}

class _EventDetailsScreenState extends State<EventDetailsScreen> {
  Future<Event>? _event;

  /// طابور مراجعة الرسائل — `null` يعني إمّا لا يزال يُحمَّل أو أنّ الخادم رفضه
  /// (403 لغير المالك/الإدارة)؛ الحالتان تُعرَضان بنفس الشكل: بلا مدخل إطلاقاً.
  /// لا استنتاج ملكية في العميل — القرار وحده عائد لاستجابة الخادم.
  Future<List<Congratulation>?>? _queue;

  /// المشغّل المشترك — يُلتقط هنا لأنّ `dispose` لا يجوز له قراءة الشجرة.
  AudioCoordinator? _audio;

  /// المقطع الافتراضي للمنصّة كما وصل — `null` حتى يصل أو إن لم يُضبط.
  String? _defaultAudioUrl;

  VoidCallback? _unsubscribeReactions;
  VoidCallback? _unsubscribeCongrats;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_event != null) return;

    final services = AppServices.of(context);
    _audio = services.audio;
    _event = services.api.eventDetails(widget.eventId).then((ev) {
      recordAnalyticsEvent(services.api, 'event_viewed', contentTown: ev.town);
      // تشغيل تلقائي مرّة واحدة عند الفتح — إعادة التحميل الهادئة لا تعيده.
      _autoplay(ev, services.api);
      return ev;
    });
    if (services.auth.isSignedIn) _queue = _loadQueue();

    final realtime = services.realtime;
    _unsubscribeReactions =
        realtime.onEventReaction(widget.eventId, _reloadQuietly);
    _unsubscribeCongrats =
        realtime.onNewCongratulation(widget.eventId, (_) => _reloadQuietly());
  }

  Future<List<Congratulation>?> _loadQueue() async {
    try {
      return await AppServices.of(context)
          .api
          .moderationQueue(widget.eventId, status: 'pending');
    } catch (_) {
      return null;
    }
  }

  @override
  void dispose() {
    _unsubscribeReactions?.call();
    _unsubscribeCongrats?.call();
    _audio?.release(this);
    super.dispose();
  }

  void _reloadQuietly() {
    if (!mounted) return;
    final services = AppServices.of(context);
    setState(() {
      _event = services.api.eventDetails(widget.eventId);
      if (services.auth.isSignedIn) _queue = _loadQueue();
    });
  }

  Future<void> _autoplay(Event event, NegevApi api) async {
    final audio = _audio;
    if (audio == null || !mounted) return;
    final defaultUrl = await audio.defaultTrack(api);
    if (!mounted) return;
    setState(() => _defaultAudioUrl = defaultUrl);
    await audio.autoplay(
      effectiveEventAudioUrl(event, defaultAudioUrl: defaultUrl),
      owner: this,
      key: event.id,
    );
  }

  Future<void> _toggleAudio(String url) async {
    try {
      await _audio?.toggle(url, owner: this);
    } catch (_) {
      if (mounted) showMessage(context, 'تعذّر تشغيل الشيلة', isError: true);
    }
  }

  Future<void> _react(String type) async {
    final services = AppServices.of(context);
    try {
      await services.api.react(
        widget.eventId,
        type,
        services.auth.reactionIdentifier,
      );
      _reloadQuietly();
    } catch (error) {
      if (mounted) showMessage(context, '$error', isError: true);
    }
  }

  Future<void> _openNavigation(Event event) async {
    recordAnalyticsEvent(
      AppServices.of(context).api,
      'location_clicked',
      contentTown: event.town,
    );
    if (event.latitude == null || event.longitude == null) {
      showMessage(context, 'لا توجد إحداثيات لهذه المناسبة', isError: true);
      return;
    }

    final uri = Uri.parse(
      'https://waze.com/ul?ll=${event.latitude},${event.longitude}&navigate=yes',
    );
    if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
      if (mounted) showMessage(context, 'تعذّر فتح التطبيق', isError: true);
    }
  }

  /// زرّ الملاحة العام (تذكرة #176) — خرائط Google بجانب سطر القاعة/المكان،
  /// **بالإحداثيات إن وُجدت وباسم المكان إن غابت** ([eventMapsUrl])، فلا يغيب
  /// عن مناسبة بلا دبّوس. زرّ Waze أعلاه باقٍ كما هو: يحتاج نقطة، ويعطي
  /// الملاحة المنعطفة التي لا يعطيها بحثُ الخرائط.
  Future<void> _openMaps(Event event) async {
    recordAnalyticsEvent(
      AppServices.of(context).api,
      'location_clicked',
      contentTown: event.town,
    );
    final uri = Uri.parse(eventMapsUrl(event));
    if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
      if (mounted) showMessage(context, 'تعذّر فتح الخرائط', isError: true);
    }
  }

  /// «أضف إلى تقويم الهاتف» (تذكرة #176) — ملف iCalendar من الخادم نفسه
  /// (`NegevApi.eventCalendarUrl`)، فيُفتح في المتصفّح أو تطبيق التقويم. لا
  /// `http` مباشر ولا عنوان مكرَّر هنا.
  Future<void> _openCalendar() async {
    final uri = AppServices.of(context).api.eventCalendarUrl(widget.eventId);
    if (!await launchUrl(uri, mode: LaunchMode.externalApplication)) {
      if (mounted) showMessage(context, 'تعذّر فتح التقويم', isError: true);
    }
  }

  /// يفتح صحيفة مشاركة النظام — لا رابطاً مباشراً لواتساب وحده، كي يختار
  /// المستخدم أي تطبيق يريد. التعريف نفسه في [shareEvent]، يشاركه كرت التغذية:
  /// صيغة الرسالة والرابط وحدث التحليل تعيش في مكان واحد لا مكانين.
  Future<void> _share(Event event) => shareEvent(context, event);

  /// «نزّل الصورة» (تذكرة #182) — الصورة التي يرسمها الخادم بالشريط والـQR،
  /// تُنزَّل وتُشارَك مع رابط المناسبة. التعريف كله في [shareEventImage]؛ هنا
  /// نداء واحد لا منطق.
  Future<void> _downloadImage(Event event) => shareEventImage(context, event);

  Future<void> _callHost(String phone, {String? town}) async {
    recordAnalyticsEvent(
      AppServices.of(context).api,
      'contact_clicked',
      contentTown: town,
    );
    final uri = Uri(scheme: 'tel', path: phone);
    if (!await launchUrl(uri)) {
      if (mounted) showMessage(context, 'تعذّر إجراء الاتصال', isError: true);
    }
  }

  Future<void> _openCongratulateSheet(Event event) async {
    final label = event.occasionType?.congratulationsLabel ?? 'تبريكات';
    await openCongratulateSheet(
      context,
      eventId: event.id,
      label: label,
      onSuccess: _reloadQuietly,
    );
  }

  Future<void> _toggleRemind(Event event) async {
    final services = AppServices.of(context);
    if (!services.auth.isSignedIn) {
      await openSignInGate(context, 'سجّل الدخول لحفظ المناسبة في قائمتك');
      return;
    }

    bool willAlarm = true;
    try {
      if (event.isReminded) {
        await services.api.unremind(event.id);
        await services.reminders.onReminderRemoved(event.id);
      } else {
        recordAnalyticsEvent(
          services.api,
          'reminder_clicked',
          contentTown: event.town,
        );
        await runPositiveMoment(() => services.api.remind(event.id));
      }
      // التغيير وقع على الخادم فعلاً — «قائمتي» والتغذية تُعلَمان هنا، قبل أيّ
      // مسار رسالة: رفض الإذن يمنع المنبّه لا الحفظ، والإشارة تُكتب من كل
      // شاشة تبدّل الحفظ كي لا يفوت تغييرٌ متكرّر القيمة.
      services.myListRevision.value++;
      services.savedChange.value = (eventId: event.id, saved: !event.isReminded);
      if (!event.isReminded) {
        willAlarm = await services.reminders.onReminderAdded();
      }
      if (!mounted) return;
      if (event.isReminded) {
        showMessage(context, 'أُزيلت من قائمتي');
      } else {
        final viewMyList = SnackBarAction(
          label: 'عرض',
          textColor: context.c.sky,
          onPressed: () {
            // «عرض» من صفحة مناسبة مدفوعة فوق الهيكل: الرجوع إليه أوّلاً،
            // وإلا تبدّل التبويب خلف الصفحة ولم يرَ المستخدم شيئاً.
            Navigator.of(context).popUntil((route) => route.isFirst);
            services.openMyList();
          },
        );
        if (!willAlarm) {
          // الحفظ وقع؛ رفض الإذن يمنع المنبّه لا الحفظ — رسالة واحدة تقول
          // الاثنين، ومعها «عرض» كالرسالة العادية.
          showMessage(
            context,
            'أُضيفت إلى قائمتي، لكن هذا الجهاز لن ينبّهك لأنّك رفضت إذن '
            'الإشعارات — فعّله من إعدادات النظام كي يصلك المنبّه',
            isError: true,
            action: viewMyList,
          );
        } else {
          showMessage(context, 'أُضيفت إلى قائمتي', action: viewMyList);
        }
      }
      _reloadQuietly();
      // «ذكّرني» الناجح لحظة إيجابية — الحوار بعد إتمام الرسالة لا فوقها.
      if (!event.isReminded) await maybeShowRateUsPrompt(context);
    } catch (error) {
      if (mounted) showMessage(context, '$error', isError: true);
    }
  }

  /// «جاي / مش جاي» — الجواب يُحفظ على الخادم بنداء واحد (upsert)، و`yes`
  /// يُنشئ «ذكّرني» هناك. فالإشارات المشتركة تُكتب هنا كما يكتبها [_toggleRemind]
  /// نفسه: «قائمتي» والتغذية تعرفان الحالة بلا إعادة جلب.
  ///
  /// وإعادة الجلب بعد الحفظ تقرأ الحالة من الخادم نفسه — `eventDetails` ترفق
  /// الرمز فتصل `my_rsvp` — فيظهر الجواب وزرّ السحب؛ بلا إرفاق الرمز تعود
  /// الاستجابة مجهولةً وتبقى «لم تُجب بعد» (تذكرة #168).
  Future<void> _submitRsvp(bool going, int partySize) async {
    final services = AppServices.of(context);
    if (!services.auth.isSignedIn) {
      await openSignInGate(context, 'سجّل الدخول لتأكيد حضورك');
      return;
    }

    try {
      await services.api.setRsvp(
        widget.eventId,
        going: going,
        partySize: partySize,
      );
      if (!mounted) return;
      services.myListRevision.value++;
      if (going) {
        services.savedChange.value = (eventId: widget.eventId, saved: true);
      }
      showMessage(context, going ? 'سجّلنا حضورك' : 'سجّلنا أنك مش جاي');
      _reloadQuietly();
    } catch (error) {
      if (mounted) showMessage(context, '$error', isError: true);
    }
  }

  /// «سحب جوابي» — لا يمسّ «ذكّرني» على الخادم، فلا إشارة حفظ تُكتب هنا.
  Future<void> _withdrawRsvp() async {
    try {
      await AppServices.of(context).api.withdrawRsvp(widget.eventId);
      if (!mounted) return;
      showMessage(context, 'سُحب جوابك');
      _reloadQuietly();
    } catch (error) {
      if (mounted) showMessage(context, '$error', isError: true);
    }
  }

  Future<void> _report(int eventId, int congratulationId) async {
    try {
      await AppServices.of(context).api.reportCongratulation(eventId, congratulationId);
      if (mounted) showMessage(context, 'تم إرسال البلاغ، شكراً لك');
    } catch (error) {
      if (mounted) showMessage(context, '$error', isError: true);
    }
  }

  /// «بطاقة الدعوة» (#181) — ستوديو بطاقة المناسبة لصاحبها أو للإدارة.
  /// النبرة من صفّ المناسبة المحمَّل نفسه (`occasion_types.tone`)، والستوديو
  /// يرشّح القوالب بها. وتظهر بعدها بطاقة أساسية جديدة، فتُعاد الصفحة هادئةً
  /// كما تفعل التبريكة الجديدة.
  Future<void> _openCardStudio() async {
    Event? event;
    try {
      event = await _event;
    } catch (_) {
      // فشل تحميل المناسبة معروض في الجسم بزرّ «إعادة المحاولة» — لا ستوديو
      // لصفٍّ لم يُقرأ بعد، ولا استثناء يفلت من معالج الضغط.
      return;
    }
    if (!mounted || event == null) return;
    final loaded = event;
    await Navigator.of(context).push(
      MaterialPageRoute<EventCardItem?>(
        builder: (_) => CardStudioScreen(
          eventId: widget.eventId,
          tone: loaded.occasionType?.tone ?? 'festive',
          eventTitle: loaded.displayTitle,
        ),
      ),
    );
    if (mounted) _reloadQuietly();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('تفاصيل المناسبة'),
        actions: [
          FutureBuilder<List<Congratulation>?>(
            future: _queue,
            builder: (context, snapshot) {
              final queue = snapshot.data;
              if (queue == null) return const SizedBox.shrink();
              return IconButton(
                tooltip: 'طابور المراجعة',
                icon: Badge(
                  label: Text('${queue.length}'),
                  isLabelVisible: queue.isNotEmpty,
                  child: const Icon(Icons.rule_folder_outlined),
                ),
                onPressed: () => showModerationQueueSheet(
                  context,
                  eventId: widget.eventId,
                  onChanged: _reloadQuietly,
                ),
              );
            },
          ),
          // «بطاقة الدعوة» (#181) — للمالك أو الإدارة وحدهما، والعلَم من
          // استجابة الخادم لا من استنتاج في العميل: `_queue` طابور المراجعة
          // نفسه (مسار المالك/الإدارة، و**403** لغيرهما — `assertCanManageEvent`
          // لا 404 — فيُلتقط الخطأ ويعود `null`)، فإن لم يصل فلا باب إطلاقاً.
          // نفس قاعدة الشاشة المكتوبة أعلى `_queue`.
          FutureBuilder<List<Congratulation>?>(
            future: _queue,
            builder: (context, snapshot) {
              if (snapshot.data == null) return const SizedBox.shrink();
              return IconButton(
                key: const Key('event_card_studio_button'),
                tooltip: 'بطاقة الدعوة',
                icon: const Icon(Icons.auto_awesome_outlined),
                onPressed: _openCardStudio,
              );
            },
          ),
          const AuthActionButton(),
        ],
      ),
      body: FutureBuilder<Event>(
        future: _event,
        builder: (context, snapshot) {
          return AsyncView<Event>(
            snapshot: snapshot,
            onRetry: _reloadQuietly,
            builder: (event) {
              final audioUrl =
                  effectiveEventAudioUrl(event, defaultAudioUrl: _defaultAudioUrl);
              return AnimatedBuilder(
                animation: _audio!,
                builder: (context, _) => _EventDetailsBody(
                  event: event,
                  audioUrl: audioUrl,
                  isPlaying: audioUrl != null && _audio!.isPlayingUrl(audioUrl),
                  onRemindTap: () => _toggleRemind(event),
                  onRsvpAnswer: (going, partySize) => _submitRsvp(going, partySize),
                  onRsvpWithdraw: _withdrawRsvp,
                  onReport: (congratulationId) => _report(event.id, congratulationId),
                  onToggleAudio: () {
                    if (audioUrl != null) _toggleAudio(audioUrl);
                  },
                  onReact: _react,
                  onNavigate: () => _openNavigation(event),
                  onOpenMaps: () => _openMaps(event),
                  onOpenCalendar: _openCalendar,
                  onCallHost: () => _callHost(event.hostPhone!, town: event.town),
                  onCongratulate: () => _openCongratulateSheet(event),
                  onShare: () => _share(event),
                  onDownloadImage: () => _downloadImage(event),
                ),
              );
            },
          );
        },
      ),
    );
  }
}

class _EventDetailsBody extends StatelessWidget {
  const _EventDetailsBody({
    required this.event,
    required this.audioUrl,
    required this.isPlaying,
    required this.onToggleAudio,
    required this.onReact,
    required this.onNavigate,
    required this.onOpenMaps,
    required this.onOpenCalendar,
    required this.onCallHost,
    required this.onCongratulate,
    required this.onRemindTap,
    required this.onRsvpAnswer,
    required this.onRsvpWithdraw,
    required this.onReport,
    required this.onShare,
    required this.onDownloadImage,
  });

  final Event event;

  /// الصوت الفعلي (`effectiveEventAudioUrl`) — شيلة المناسبة أو المقطع
  /// الافتراضي، و`null` لنوع لا صوت له.
  final String? audioUrl;
  final bool isPlaying;
  final VoidCallback onToggleAudio;
  final ValueChanged<String> onReact;
  final VoidCallback onNavigate;
  /// زرّ الملاحة بجانب سطر المكان — خرائط Google (تذكرة #176).
  final VoidCallback onOpenMaps;
  /// «أضف إلى تقويم الهاتف» — ملف iCalendar من الخادم (تذكرة #176).
  final VoidCallback onOpenCalendar;
  final VoidCallback onCallHost;
  final VoidCallback onCongratulate;
  final VoidCallback onRemindTap;
  /// تأكيد الحضور (تذكرة #168): الجواب مع إجمالي الحاضرين بمن فيهم صاحب
  /// الجواب، وسحب الجواب.
  final void Function(bool going, int partySize) onRsvpAnswer;
  final VoidCallback onRsvpWithdraw;
  final ValueChanged<int> onReport;
  final VoidCallback onShare;
  /// «نزّل الصورة» (تذكرة #182) — صورة المناسبة بالشريط والـQR من الخادم.
  final VoidCallback onDownloadImage;

  @override
  Widget build(BuildContext context) {
    final type = event.occasionType;
    final showYouthParty = type?.showsField('youth_party_date') ?? true;
    final showDinnerTime = type?.showsField('dinner_time') ?? true;
    final showEndDate = type?.showsField('event_end_date') ?? false;
    final showSecondaryLocation = type?.showsField('secondary_location_name') ?? false;
    // بلا نوع لا مرجع يُخفيها — والأيام لا تُخزَّن أصلاً إلا لنوع يُظهرها.
    final showExtraDays = type?.showsField('extra_days') ?? true;
    final reactionKeys = type?.reactions ?? const <String>[];
    final congratulationsLabel = type?.congratulationsLabel ?? 'تبريكات';

    final isSolemn = type?.isSolemn ?? false;

    // زرّ المتابعة لا يُعرض على مناسبة غير معتمدة: مالكها يراها في «مناسباتي»
    // بكل حالاتها، والخادم يرفض متابعتها بـ404. `null` يعني مناسبة عامة وصلت
    // بلا حقل الحالة — تُعرض لها كما كانت.
    final canFollow = event.status == null || event.status == 'approved';

    return ListView(
      padding: const EdgeInsets.only(bottom: 28),
      children: [
        if (event.posterUrl != null && event.posterUrl!.isNotEmpty)
          GestureDetector(
            onTap: () => _openFullScreenImage(context, event.posterUrl!, event.id),
            child: Stack(
              alignment: AlignmentDirectional.bottomEnd,
              children: [
                Hero(
                  tag: 'event_poster_${event.id}',
                  child: EventPoster(
                    url: event.posterUrl,
                    height: isSolemn ? _detailsPosterHeightSolemn : _detailsPosterHeight,
                    isSolemn: isSolemn,
                    whole: true,
                  ),
                ),
                Positioned(
                  bottom: 10,
                  left: 10,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                    decoration: BoxDecoration(
                      color: Colors.black.withValues(alpha: 0.65),
                      borderRadius: BorderRadius.circular(20),
                      border: Border.all(
                        color: Colors.white.withValues(alpha: 0.25),
                      ),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(Icons.fullscreen, size: 16, color: Colors.white),
                        SizedBox(width: 4),
                        Text(
                          'عرض كامل',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 11.5,
                            fontWeight: FontWeight.bold,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (type != null) ...[
                _TypeHeaderBadge(type: type),
                const SizedBox(height: 10),
              ],
              Text(
                event.displayTitle,
                style: TextStyle(
                  fontSize: 21,
                  fontWeight: FontWeight.bold,
                  color: context.c.ink,
                ),
              ),
              const SizedBox(height: 14),
              if (event.honorees.isEmpty)
                _InfoRow(
                  icon: Icons.person_outline,
                  label: type?.labelFor('honorees') ?? 'صاحب المناسبة',
                  value: event.groomName,
                )
              else
                ...event.honorees.map(
                  (honoree) => _InfoRow(
                    icon: Icons.person_outline,
                    label: type?.labelFor('honorees') ?? 'أصحاب المناسبة',
                    value: honoree.role != null && honoree.role!.isNotEmpty
                        ? '${honoree.name} (${honoree.role})'
                        : honoree.name,
                  ),
                ),
              _InfoRow(
                icon: Icons.groups_2_outlined,
                label: type?.labelFor('family_clan') ?? 'العائلة',
                value: event.familyClan,
                action: event.diwanId == null
                    ? null
                    : TextButton.icon(
                        key: const Key('event_details_diwan_button'),
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute<void>(
                            builder: (_) => DiwanDetailScreen(
                              diwanId: event.diwanId!,
                              initialName: event.familyClan,
                            ),
                          ),
                        ),
                        icon: const Icon(Icons.chevron_left_rounded, size: 16),
                        label: const Text('الديوان'),
                        style: TextButton.styleFrom(
                          visualDensity: VisualDensity.compact,
                          padding: const EdgeInsets.symmetric(horizontal: 8),
                          foregroundColor: context.c.gold,
                        ),
                      ),
              ),
              // صورة الفنان تعيش هنا حصراً — الكرت يحمل الاسم وحده (#7).
              if (event.artistName != null && event.artistName!.trim().isNotEmpty)
                _ArtistTile(name: event.artistName!, imageUrl: event.artistImageUrl),
              _InfoRow(
                icon: Icons.location_on_outlined,
                label: type?.labelFor('location_name') ?? 'المكان',
                value: '${event.townDisplay} — ${event.locationName}',
                action: TextButton.icon(
                  onPressed: onOpenMaps,
                  icon: const Icon(Icons.map_outlined, size: 16),
                  label: const Text('الملاحة'),
                  style: TextButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                    foregroundColor: context.c.sky,
                  ),
                ),
              ),
              if (showSecondaryLocation && event.secondaryLocationName != null)
                _InfoRow(
                  icon: Icons.location_on_outlined,
                  label: type?.labelFor('secondary_location_name') ?? 'مكان آخر',
                  value: event.secondaryLocationName!,
                ),
              _InfoRow(
                icon: Icons.event_outlined,
                label: type?.labelFor('event_date') ?? 'التاريخ',
                value: event.eventDate,
              ),
              if (showEndDate && event.eventEndDate != null)
                _InfoRow(
                  icon: Icons.event_outlined,
                  label: type?.labelFor('event_end_date') ?? 'حتى',
                  value: event.eventEndDate!,
                ),
              if (showYouthParty && event.youthPartyDate != null)
                _InfoRow(
                  icon: Icons.nightlife_outlined,
                  label: type?.labelFor('youth_party_date') ?? 'سهرة الشباب',
                  value: event.youthPartyDate!,
                ),
              // «برنامج المناسبة» (تذكرة #176): المحطات مجمّعة تحت تاريخها
              // بترتيب الخادم نفسه (تاريخاً ثم وقتاً ثم `position`)، لا سطراً
              // مستقلاً لكل يوم بتاريخه مكرَّراً.
              if (showExtraDays && event.extraDays.isNotEmpty)
                _EventProgram(days: event.extraDays),
              if (showDinnerTime && event.dinnerTime.isNotEmpty)
                _InfoRow(
                  icon: Icons.access_time,
                  label: type?.labelFor('dinner_time') ?? 'موعد العشاء',
                  value: event.dinnerTime,
                ),
              const SizedBox(height: 14),
              if (audioUrl != null)
                _AudioTile(
                  title: event.audioTitle ?? type?.labelFor('audio_title') ?? 'مقطع صوتي',
                  isPlaying: isPlaying,
                  onToggle: onToggleAudio,
                ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: onNavigate,
                      icon: const Icon(Icons.navigation_outlined),
                      label: const Text('اذهب بـ Waze'),
                    ),
                  ),
                  if (event.hostPhone != null) ...[
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: onCallHost,
                        icon: const Icon(Icons.phone_outlined),
                        label: const Text('اتصال'),
                      ),
                    ),
                  ],
                ],
              ),
              const SizedBox(height: 10),
              // «أضف إلى تقويم الهاتف» (تذكرة #176) — رابط تنزيل ملف iCalendar
              // من الخادم، يُفتح في المتصفّح/تطبيق التقويم الخارجي. ولا يُعرض
              // إلا لمناسبة مؤهّلة بنفس شرط بوابة المسار
              // (`Event.canDownloadCalendar`): المسار يردّ 404 لغير المعتمدة
              // وغير العامة والمجدولة التي لم يبلغ موعدها.
              if (event.canDownloadCalendar)
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton.icon(
                    onPressed: onOpenCalendar,
                    icon: const Icon(Icons.calendar_month_outlined),
                    label: const Text('أضف إلى تقويم الهاتف'),
                  ),
                ),
              const SizedBox(height: 10),
              // زرّ المشاركة — تفاصيل المناسبة وحدها (لا كرت القائمة، ثمانية
              // عناصر عليه أصلاً). الكلمة من نبرة النوع (`tone`) حصراً، لا اسمه.
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: onShare,
                  icon: const Icon(Icons.ios_share_outlined),
                  label: Text(isSolemn ? 'أرسل النعي' : 'شارك المناسبة'),
                ),
              ),
              const SizedBox(height: 10),
              // «نزّل الصورة» (تذكرة #182): الصورة التي يرسمها الخادم — صورة
              // المناسبة كما هي وتحتها شريط «أعراسنا» بالعلامة والـQR — تُنزَّل
              // وتُشارَك مع الرابط. المسار عام وبلا رمز (`NegevApi`).
              SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  key: const Key('event_download_image_button'),
                  onPressed: onDownloadImage,
                  icon: const Icon(Icons.download_outlined),
                  label: const Text('نزّل الصورة'),
                ),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  if (canFollow)
                    OutlinedButton.icon(
                      onPressed: onRemindTap,
                      icon: Icon(
                        event.isReminded
                            ? Icons.favorite
                            : Icons.favorite_border,
                      ),
                      label:
                          Text(event.isReminded ? 'في قائمتي' : 'أضف لقائمتي'),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: event.isReminded
                            ? context.c.sky
                            : context.c.inkSoft,
                        side: BorderSide(
                          color:
                              event.isReminded ? context.c.sky : context.c.line,
                        ),
                      ),
                    ),
                ],
              ),
              // عدّادات صفحة المناسبة العلنية (تذكرة #170، والقصة ٥٦): «مهتمين»
              // و«تبريكات» — و«جايين» في صندوق تأكيد الحضور أدناه، حيث تعيش
              // أعلامه. كلٌّ يصل من الخادم أو يغيب، **والغائب يعني «النوع
              // أطفأه»** لا صفراً. ولا عدّاد على العزاء: النغمة وحدها تحكم.
              if (!isSolemn &&
                  (event.followersCount != null ||
                      event.congratulationsCount != null)) ...[
                const SizedBox(height: 12),
                _EventCountersRow(
                  interestedCount: event.followersCount,
                  congratulationsCount: event.congratulationsCount,
                  congratulationsLabel:
                      type?.congratulationsLabel ?? 'تبريكات',
                ),
              ],
              // تأكيد الحضور (تذكرة #168): لمناسبة نوعها يفتح الميزة وحدها،
              // ولا شيء منه لنوع `solemn` — النغمة تُقرأ من النوع لا من اسمه.
              if (type != null && type.rsvpEnabled && !isSolemn) ...[
                const SizedBox(height: 14),
                _RsvpSection(
                  myRsvp: event.myRsvp,
                  goingCount: event.rsvpGoingCount,
                  onAnswer: onRsvpAnswer,
                  onWithdraw: onRsvpWithdraw,
                ),
              ],
              // الخادم وحده يقرّر متى تصل الصور (عرس معتمد انتهى) — لا شرط نوع هنا.
              // ألبومات ADR-0009 أولاً: الصورة تُفتح من الألبوم حيث زرّ
              // «أنا في الصورة» موجود؛ الأرشيف القديم يبقى لخادم لا يرسل albums.
              if (event.albums.isNotEmpty) ...[
                const SizedBox(height: 20),
                _AlbumsSection(albums: event.albums),
              ] else if (event.archivePhotos.isNotEmpty) ...[
                const SizedBox(height: 20),
                _ArchiveSection(photos: event.archivePhotos),
              ],
              if (reactionKeys.isNotEmpty) ...[
                const SizedBox(height: 20),
                Text(
                  'تفاعل مع المناسبة',
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.bold,
                    color: context.c.ink,
                  ),
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: reactionKeys.map((key) {
                    final count = event.reactions[key] ?? 0;
                    return _ReactionButton(
                      emoji: AppConfig.reactions[key] ?? key,
                      label: AppConfig.reactionLabels[key] ?? '',
                      count: count,
                      onTap: () => onReact(key),
                    );
                  }).toList(),
                ),
              ],
              const SizedBox(height: 24),
              Row(
                children: [
                  Text(
                    congratulationsLabel,
                    style: TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.bold,
                      color: context.c.ink,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    '(${event.congratulations.length})',
                    style: TextStyle(color: context.c.inkFaint),
                  ),
                  const Spacer(),
                  TextButton.icon(
                    onPressed: onCongratulate,
                    icon: const Icon(Icons.add_comment_outlined, size: 18),
                    // «أضف» يميّز الزرّ عن العنوان الحامل لنفس التسمية.
                    label: Text('أضف $congratulationsLabel'),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              if (event.congratulations.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 18),
                  child: Text(
                    (type?.isSolemn ?? false)
                        ? 'كن أول من يضيف $congratulationsLabel'
                        : 'كن أول من يضيف $congratulationsLabel 🌹',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: context.c.inkFaint),
                  ),
                )
              else
                ...event.congratulations.map(
                  (comment) => CongratulationTile(
                    comment: comment,
                    onReport: () => onReport(comment.id),
                  ),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

/// عدّادات صفحة المناسبة العلنية (تذكرة #170): «مهتمين» و«تبريكات» — وكلٌّ
/// يُرسم حين يصل رقمه وحده. `null` يعني أن الخادم لم يرسل الحقل، أي أن النوع
/// أطفأه، ولا يُرسم صفراً مكانه: العدّاد المخفيّ يُرسم صفراً كذبٌ عن المناسبة.
class _EventCountersRow extends StatelessWidget {
  const _EventCountersRow({
    required this.interestedCount,
    required this.congratulationsCount,
    required this.congratulationsLabel,
  });

  final int? interestedCount;
  final int? congratulationsCount;
  final String congratulationsLabel;

  @override
  Widget build(BuildContext context) {
    final tiles = <Widget>[
      if (interestedCount != null)
        _EventCounterTile(
          key: const Key('event_counter_interested'),
          icon: Icons.favorite_border,
          label: 'مهتمين',
          value: interestedCount!,
        ),
      if (congratulationsCount != null)
        _EventCounterTile(
          key: const Key('event_counter_congratulations'),
          icon: Icons.chat_bubble_outline,
          label: congratulationsLabel,
          value: congratulationsCount!,
        ),
    ];
    if (tiles.isEmpty) return const SizedBox.shrink();

    return Row(
      key: const Key('event_counters'),
      children: [
        for (var index = 0; index < tiles.length; index += 1) ...[
          if (index > 0) const SizedBox(width: 8),
          Expanded(child: tiles[index]),
        ],
      ],
    );
  }
}

/// عدّاد واحد: الرقم بخطّ عريض لأنه المعلومة، والتسمية خافتة تحته.
class _EventCounterTile extends StatelessWidget {
  const _EventCounterTile({
    super.key,
    required this.icon,
    required this.label,
    required this.value,
  });

  final IconData icon;
  final String label;
  final int value;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
      decoration: BoxDecoration(
        color: context.c.surface,
        border: Border.all(color: context.c.line),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(icon, size: 16, color: context.c.sky),
          const SizedBox(width: 7),
          Text(
            '$value',
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.bold,
              color: context.c.ink,
            ),
          ),
          const SizedBox(width: 6),
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 12.5, color: context.c.inkSoft),
            ),
          ),
        ],
      ),
    );
  }
}

/// كتلة «جاي / مش جاي» في صفحة المناسبة (تذكرة #168).
///
/// الزرّان مع إجمالي الحاضرين بمن فيهم صاحب الجواب (1..20)، وحالة الجواب
/// الحالية، والعدّاد العلني حين يرسله الخادم. `goingCount == null` تعني أنّ
/// النوع يخفيه — لا صفراً يُعرض. و`1` تعني «أنت وحدك»، لا «مرافق واحد».
/// `Stateful` لأن العدد المختار **قبل** الإرسال حالة محلية لا يعرفها الخادم بعد.
class _RsvpSection extends StatefulWidget {
  const _RsvpSection({
    required this.myRsvp,
    required this.goingCount,
    required this.onAnswer,
    required this.onWithdraw,
  });

  final EventRsvp? myRsvp;
  final int? goingCount;
  final void Function(bool going, int partySize) onAnswer;
  final VoidCallback onWithdraw;

  @override
  State<_RsvpSection> createState() => _RsvpSectionState();
}

class _RsvpSectionState extends State<_RsvpSection> {
  /// مطابق لـ`RSVP_PARTY_SIZE_MAX` في `server/src/constants.js` — الواجهة لا
  /// ترسل عدداً يجيبه الخادم بـ400.
  static const int _maxPartySize = 20;

  int _partySize = 1;

  @override
  void initState() {
    super.initState();
    _syncPartySize();
  }

  @override
  void didUpdateWidget(covariant _RsvpSection oldWidget) {
    super.didUpdateWidget(oldWidget);
    // ما يصل من الخادم بعد الحفظ أو السحب هو الحقيقة، لا اختيار سابق.
    if (oldWidget.myRsvp != widget.myRsvp) _syncPartySize();
  }

  void _syncPartySize() {
    final size = widget.myRsvp?.partySize ?? 1;
    _partySize = size < 1
        ? 1
        : (size > _maxPartySize ? _maxPartySize : size);
  }

  @override
  Widget build(BuildContext context) {
    final myRsvp = widget.myRsvp;
    final stateText = myRsvp == null
        ? 'لم تُجب بعد'
        : myRsvp.isGoing
            ? (myRsvp.partySize == 1
                ? 'جوابك: «جاي» — أنت وحدك'
                : 'جوابك: «جاي» — ${myRsvp.partySize} أشخاص')
            : 'جوابك: «مش جاي»';

    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: context.c.surface,
        border: Border.all(color: context.c.line),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(Icons.how_to_reg_outlined, size: 18, color: context.c.sky),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'تأكيد الحضور',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.bold,
                    color: context.c.ink,
                  ),
                ),
              ),
              if (widget.goingCount != null)
                Text(
                  'جايين: ${widget.goingCount}',
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.bold,
                    color: context.c.sky,
                  ),
                ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Text(
                'إجمالي الحاضرين بمن فيك',
                style: TextStyle(fontSize: 12.5, color: context.c.inkSoft),
              ),
              const SizedBox(width: 10),
              DropdownButton<int>(
                value: _partySize,
                isDense: true,
                underline: const SizedBox.shrink(),
                items: [
                  for (var size = 1; size <= _maxPartySize; size++)
                    DropdownMenuItem<int>(value: size, child: Text('$size')),
                ],
                onChanged: (value) {
                  if (value == null) return;
                  setState(() => _partySize = value);
                },
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => widget.onAnswer(true, _partySize),
                  icon: const Icon(Icons.check, size: 18),
                  label: const Text('جاي'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor:
                        myRsvp != null && myRsvp.isGoing ? context.c.sky : context.c.inkSoft,
                    side: BorderSide(
                      color: myRsvp != null && myRsvp.isGoing ? context.c.sky : context.c.line,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => widget.onAnswer(false, 1),
                  icon: const Icon(Icons.close, size: 18),
                  label: const Text('مش جاي'),
                  style: OutlinedButton.styleFrom(
                    foregroundColor:
                        myRsvp != null && !myRsvp.isGoing ? context.c.warn : context.c.inkSoft,
                    side: BorderSide(
                      color: myRsvp != null && !myRsvp.isGoing ? context.c.warn : context.c.line,
                    ),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            stateText,
            style: TextStyle(fontSize: 12.5, color: context.c.inkFaint),
          ),
          if (myRsvp != null)
            Align(
              alignment: AlignmentDirectional.centerStart,
              child: TextButton(
                onPressed: widget.onWithdraw,
                style: TextButton.styleFrom(
                  padding: EdgeInsets.zero,
                  minimumSize: const Size(0, 32),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                child: const Text('سحب جوابي', style: TextStyle(fontSize: 12.5)),
              ),
            ),
        ],
      ),
    );
  }
}

class _TypeHeaderBadge extends StatelessWidget {
  const _TypeHeaderBadge({required this.type});

  final OccasionType type;

  @override
  Widget build(BuildContext context) {
    final color = occasionTypeColor(type.color, context.c.sky);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.18),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: color.withValues(alpha: 0.5)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (type.icon.isNotEmpty) ...[
            Text(type.icon, style: const TextStyle(fontSize: 14)),
            const SizedBox(width: 5),
          ],
          Text(
            type.name,
            style: TextStyle(fontSize: 12.5, color: color, fontWeight: FontWeight.bold),
          ),
        ],
      ),
    );
  }
}

/// الفنان الذي يحيي الحفلة — صورته هنا وحدها (الكرت يحمل الاسم فقط، #7).
/// بلا صورة: أيقونة موسيقى بديلة، لا مربع فارغ.
class _ArtistTile extends StatelessWidget {
  const _ArtistTile({required this.name, this.imageUrl});

  final String name;
  final String? imageUrl;

  @override
  Widget build(BuildContext context) {
    final hasImage = imageUrl != null && imageUrl!.isNotEmpty;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          CircleAvatar(
            radius: 22,
            backgroundColor: context.c.surfaceSunk,
            backgroundImage: hasImage ? CachedNetworkImageProvider(imageUrl!) : null,
            child: hasImage
                ? null
                : Icon(Icons.music_note_outlined, color: context.c.sky, size: 20),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              'يحيي الحفلة الفنان $name',
              style: TextStyle(fontSize: 14, color: context.c.inkSoft),
            ),
          ),
        ],
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({
    required this.icon,
    required this.label,
    required this.value,
    this.action,
  });

  final IconData icon;
  final String label;
  final String value;

  /// زرّ صغير بآخر السطر — الملاحة بجانب المكان (تذكرة #176). `null` = لا زرّ،
  /// فباقي السطور كما كانت حرفاً بحرف.
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    if (value.trim().isEmpty) return const SizedBox.shrink();

    return Padding(
      padding: const EdgeInsets.only(bottom: 9),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 17, color: context.c.sky),
          const SizedBox(width: 9),
          Text(
            '$label: ',
            style: TextStyle(
              color: context.c.inkFaint,
              fontSize: 14,
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: TextStyle(
                color: context.c.ink,
                fontSize: 14.5,
                height: 1.45,
              ),
            ),
          ),
          ?action,
        ],
      ),
    );
  }
}

/// «برنامج المناسبة» (تذكرة #176): محطات المناسبة مجمّعة تحت تاريخها — تاريخٌ
/// واحد سطراً لمجموعته، وتحته كل محطة باسمها ثم وقتها ثم مكانها عند وجودهما.
/// **بلا إعادة ترتيب هنا:** الترتيب هو ترتيب `extra_days` الواصل من الخادم
/// (تاريخاً ثم وقتاً ثم `position`، `eventDaysForEvents`)، والتجميع بخريطة
/// تُحفظ بترتيب أول ظهور فلا يفرض ترتيباً ثانياً.
class _EventProgram extends StatelessWidget {
  const _EventProgram({required this.days});

  final List<EventDay> days;

  @override
  Widget build(BuildContext context) {
    final byDate = <String, List<EventDay>>{};
    for (final day in days) {
      byDate.putIfAbsent(day.dayDate, () => <EventDay>[]).add(day);
    }

    return Padding(
      padding: const EdgeInsets.only(bottom: 9),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(Icons.event_available, size: 17, color: context.c.sky),
              const SizedBox(width: 9),
              Text(
                'برنامج المناسبة',
                style: TextStyle(color: context.c.inkFaint, fontSize: 14),
              ),
            ],
          ),
          const SizedBox(height: 6),
          ...byDate.entries.expand(
            (entry) => [
              Padding(
                padding: const EdgeInsetsDirectional.only(start: 26, bottom: 3),
                child: Text(
                  entry.key,
                  style: TextStyle(
                    color: context.c.sky,
                    fontSize: 13.5,
                    fontWeight: FontWeight.bold,
                  ),
                ),
              ),
              ...entry.value.map(
                (day) => Padding(
                  padding: const EdgeInsetsDirectional.only(start: 26, bottom: 3),
                  child: Text(
                    [
                      day.name,
                      if (day.dayTime != null && day.dayTime!.isNotEmpty)
                        day.dayTime!,
                      if (day.place != null && day.place!.isNotEmpty) day.place!,
                    ].join(' — '),
                    style: TextStyle(
                      color: context.c.ink,
                      fontSize: 14.5,
                      height: 1.45,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _AudioTile extends StatelessWidget {
  const _AudioTile({
    required this.title,
    required this.isPlaying,
    required this.onToggle,
  });

  final String title;
  final bool isPlaying;
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: context.c.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: context.c.line),
      ),
      child: ListTile(
        leading: CircleAvatar(
          backgroundColor: context.c.sky,
          child: Icon(
            isPlaying ? Icons.pause : Icons.play_arrow,
            color: context.c.onSky,
          ),
        ),
        title: Text(
          title,
          style: TextStyle(fontSize: 14.5, color: context.c.ink),
        ),
        subtitle: Text(
          isPlaying ? 'قيد التشغيل…' : 'اضغط للاستماع',
          style: TextStyle(fontSize: 12, color: context.c.inkFaint),
        ),
        onTap: onToggle,
      ),
    );
  }
}

class _ReactionButton extends StatelessWidget {
  const _ReactionButton({
    required this.emoji,
    required this.label,
    required this.count,
    required this.onTap,
  });

  final String emoji;
  final String label;
  final int count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
        decoration: BoxDecoration(
          color: context.c.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: context.c.line),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(emoji, style: const TextStyle(fontSize: 19)),
            const SizedBox(width: 7),
            Text(
              '$label $count',
              style: TextStyle(
                fontSize: 13,
                color: context.c.inkSoft,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

void _openFullScreenImage(BuildContext context, String url, int eventId) {
  Navigator.of(context).push(
    PageRouteBuilder(
      opaque: false,
      barrierDismissible: true,
      pageBuilder: (context, _, _) => _FullScreenImageViewer(
        imageUrl: url,
        heroTag: 'event_poster_$eventId',
      ),
      transitionsBuilder: (context, animation, _, child) {
        return FadeTransition(opacity: animation, child: child);
      },
    ),
  );
}

/// «ألبومات العرس» — المدخل الواضح من صفحة المناسبة إلى الصور ووسم
/// «أنا في الصورة». بطاقة أفقية لكل ألبوم، والنقر يفتح AlbumDetailScreen.
class _AlbumsSection extends StatelessWidget {
  const _AlbumsSection({required this.albums});

  final List<EventAlbum> albums;

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Column(
      key: const Key('event_albums_section'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Icon(Icons.photo_library_outlined, size: 20, color: c.sky),
            const SizedBox(width: 6),
            Text(
              'ألبومات العرس',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold, color: c.ink),
            ),
            const SizedBox(width: 8),
            Text('(${albums.length})', style: TextStyle(color: c.inkFaint)),
            const Spacer(),
            TextButton(
              onPressed: () => Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const AlbumsScreen()),
              ),
              child: const Text('كل الألبومات'),
            ),
          ],
        ),
        const SizedBox(height: 8),
        SizedBox(
          height: 176,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            itemCount: albums.length,
            separatorBuilder: (_, _) => const SizedBox(width: 10),
            itemBuilder: (context, index) {
              final album = albums[index];
              final cover = album.coverThumbUrl ?? album.coverUrl;
              return InkWell(
                key: Key('event_album_${album.id}'),
                borderRadius: BorderRadius.circular(14),
                onTap: () => Navigator.of(context).push(
                  MaterialPageRoute(builder: (_) => AlbumDetailScreen(album: album)),
                ),
                child: SizedBox(
                  width: 124,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(14),
                        child: SizedBox(
                          width: 124,
                          height: 124,
                          child: cover == null
                              ? ColoredBox(
                                  color: c.surfaceSunk,
                                  child: Icon(Icons.photo_library, color: c.sky, size: 34),
                                )
                              : CachedNetworkImage(
                                  imageUrl: cover,
                                  fit: BoxFit.cover,
                                  memCacheWidth: 280,
                                  placeholder: (_, _) => ColoredBox(color: c.surfaceSunk),
                                  errorWidget: (_, _, _) => ColoredBox(
                                    color: c.surfaceSunk,
                                    child: Icon(Icons.broken_image_outlined, color: c.inkFaint),
                                  ),
                                ),
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        album.title,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12.5),
                      ),
                      Text(
                        '${album.photoCount} صورة',
                        style: TextStyle(color: c.inkFaint, fontSize: 11),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}

/// «أرشيف العرس» — شبكة مصغّرات، والنقر يفتح عارضاً بملء الشاشة يُسحب فيه
/// بين الصور.
class _ArchiveSection extends StatelessWidget {
  const _ArchiveSection({required this.photos});

  final List<ArchivePhoto> photos;

  @override
  Widget build(BuildContext context) {
    return Column(
      key: const Key('wedding_archive_section'),
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Text(
              'أرشيف العرس',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.bold,
                color: context.c.ink,
              ),
            ),
            const SizedBox(width: 8),
            Text(
              '(${photos.length})',
              style: TextStyle(color: context.c.inkFaint),
            ),
          ],
        ),
        const SizedBox(height: 10),
        GridView.builder(
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          padding: EdgeInsets.zero,
          itemCount: photos.length,
          gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
            crossAxisCount: 3,
            mainAxisSpacing: 6,
            crossAxisSpacing: 6,
          ),
          itemBuilder: (context, index) => GestureDetector(
            key: Key('archive_photo_$index'),
            onTap: () => _openArchiveViewer(context, photos, index),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: CachedNetworkImage(
                imageUrl: photos[index].imageUrl,
                fit: BoxFit.cover,
                // مصغّر لا الصورة كاملة في ذاكرة الشبكة.
                memCacheWidth: 360,
                placeholder: (_, _) => ColoredBox(color: context.c.surfaceSunk),
                errorWidget: (_, _, _) => ColoredBox(
                  color: context.c.surfaceSunk,
                  child: Icon(Icons.broken_image_outlined, color: context.c.inkFaint),
                ),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

void _openArchiveViewer(BuildContext context, List<ArchivePhoto> photos, int index) {
  Navigator.of(context).push(
    PageRouteBuilder(
      opaque: false,
      barrierDismissible: true,
      pageBuilder: (context, _, _) => _ArchiveGalleryViewer(photos: photos, initialIndex: index),
      transitionsBuilder: (context, animation, _, child) {
        return FadeTransition(opacity: animation, child: child);
      },
    ),
  );
}

/// عارض الأرشيف: سحب أفقي بين الصور، تكبير بالقرص، عدّاد، وزر إغلاق.
class _ArchiveGalleryViewer extends StatefulWidget {
  const _ArchiveGalleryViewer({required this.photos, required this.initialIndex});

  final List<ArchivePhoto> photos;
  final int initialIndex;

  @override
  State<_ArchiveGalleryViewer> createState() => _ArchiveGalleryViewerState();
}

class _ArchiveGalleryViewerState extends State<_ArchiveGalleryViewer> {
  late final PageController _pages = PageController(initialPage: widget.initialIndex);
  late int _index = widget.initialIndex;

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final total = widget.photos.length;
    return Scaffold(
      key: const Key('archive_viewer'),
      backgroundColor: Colors.black,
      body: Stack(
        fit: StackFit.expand,
        children: [
          PageView.builder(
            controller: _pages,
            itemCount: total,
            onPageChanged: (index) => setState(() => _index = index),
            itemBuilder: (context, index) => InteractiveViewer(
              minScale: 0.8,
              maxScale: 4.0,
              child: Center(
                child: CachedNetworkImage(
                  imageUrl: widget.photos[index].imageUrl,
                  fit: BoxFit.contain,
                  placeholder: (_, _) => const Center(
                    child: SizedBox(
                      width: 32,
                      height: 32,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                    ),
                  ),
                  errorWidget: (_, _, _) => const Icon(
                    Icons.broken_image_outlined,
                    color: Colors.white70,
                    size: 48,
                  ),
                ),
              ),
            ),
          ),
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: SafeArea(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                child: Row(
                  children: [
                    Container(
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.60),
                        shape: BoxShape.circle,
                        border: Border.all(color: Colors.white.withValues(alpha: 0.25)),
                      ),
                      child: IconButton(
                        icon: const Icon(Icons.close, color: Colors.white, size: 22),
                        tooltip: 'إغلاق',
                        onPressed: () => Navigator.of(context).pop(),
                      ),
                    ),
                    const Spacer(),
                    if (total > 1)
                      Text(
                        '${_index + 1} / $total',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 14,
                          fontWeight: FontWeight.bold,
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _FullScreenImageViewer extends StatelessWidget {
  const _FullScreenImageViewer({
    required this.imageUrl,
    required this.heroTag,
  });

  final String imageUrl;
  final String heroTag;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      body: Stack(
        fit: StackFit.expand,
        children: [
          Center(
            child: InteractiveViewer(
              minScale: 0.8,
              maxScale: 4.0,
              child: Hero(
                tag: heroTag,
                child: CachedNetworkImage(
                  imageUrl: imageUrl,
                  fit: BoxFit.contain,
                  placeholder: (_, _) => const Center(
                    child: SizedBox(
                      width: 32,
                      height: 32,
                      child: CircularProgressIndicator(
                        strokeWidth: 2,
                        color: Colors.white,
                      ),
                    ),
                  ),
                  errorWidget: (_, _, _) => const Icon(
                    Icons.broken_image_outlined,
                    color: Colors.white70,
                    size: 48,
                  ),
                ),
              ),
            ),
          ),
          Positioned(
            top: 0,
            left: 0,
            right: 0,
            child: SafeArea(
              child: Padding(
                padding:
                    const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                child: Row(
                  children: [
                    Container(
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.60),
                        shape: BoxShape.circle,
                        border: Border.all(
                          color: Colors.white.withValues(alpha: 0.25),
                        ),
                      ),
                      child: IconButton(
                        icon: const Icon(Icons.close,
                            color: Colors.white, size: 22),
                        tooltip: 'إغلاق',
                        onPressed: () => Navigator.of(context).pop(),
                      ),
                    ),
                    const Spacer(),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}


