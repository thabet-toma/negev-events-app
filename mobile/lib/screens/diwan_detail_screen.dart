import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../api/api_client.dart' show ApiException;
import '../config.dart';
import '../main.dart';
import '../models/album.dart';
import '../models/diwan.dart';
import '../models/event.dart';
import '../state/share_event.dart' show shareViaSystem;
import '../theme.dart';
import '../widgets/async_view.dart' show openExternalLink, showMessage;
import '../widgets/congratulations.dart' show openSignInGate;
import '../widgets/diwan_emblem.dart';
import '../widgets/event_card.dart' show arabicEventDate, occasionTypeColor;
import 'albums_screen.dart';
import 'event_details_screen.dart';

/// الصفحة الداخلية لديوان العائلة:
/// رأس كحلي/ذهبي بالمتابعة والمشاركة وWaze، التنويهات النشطة، و٣ تبويبات:
/// القادمة · كل المناسبات (مع فلتر النوع) · ألبومات العائلة.
class DiwanDetailScreen extends StatefulWidget {
  const DiwanDetailScreen({
    super.key,
    required this.diwanId,
    this.initialName,
  });

  final int diwanId;
  final String? initialName;

  @override
  State<DiwanDetailScreen> createState() => _DiwanDetailScreenState();
}

class _DiwanDetailScreenState extends State<DiwanDetailScreen> {
  DiwanDetail? _detail;
  bool _loading = true;
  String? _error;
  bool _started = false;

  /// `0`: القادمة · `1`: كل المناسبات · `2`: ألبومات العائلة
  int _tab = 0;
  int? _occasionTypeId;
  bool _loadingMoreEvents = false;
  bool _followBusy = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    _load();
  }

  Future<void> _load({int page = 1, bool append = false}) async {
    if (!append) {
      setState(() {
        _loading = true;
        _error = null;
      });
    } else {
      setState(() => _loadingMoreEvents = true);
    }

    try {
      final api = AppServices.of(context).api;
      final tabKey = _tab == 1 ? 'all' : 'upcoming';
      final result = await api.getDiwan(
        widget.diwanId,
        tab: tabKey,
        occasionTypeId: _tab == 1 ? _occasionTypeId : null,
        page: page,
        limit: 30,
      );
      if (!mounted) return;
      setState(() {
        if (append && _detail != null) {
          _detail = DiwanDetail(
            diwan: result.diwan,
            notices: result.notices,
            occasionTypes: result.occasionTypes,
            events: [..._detail!.events, ...result.events],
            eventsPagination: result.eventsPagination,
            albums: result.albums,
          );
        } else {
          _detail = result;
        }
        _loading = false;
        _loadingMoreEvents = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadingMoreEvents = false;
        if (!append) _error = '$error';
      });
    }
  }

  Future<void> _toggleFollow() async {
    final detail = _detail;
    if (detail == null || _followBusy) return;
    final services = AppServices.of(context);
    if (!services.auth.isSignedIn) {
      await openSignInGate(context, 'سجّل الدخول لمتابعة الديوان وتلقي إشعاراته');
      if (!mounted || !services.auth.isSignedIn) return;
      await _load();
      return;
    }

    setState(() => _followBusy = true);
    try {
      final res = detail.diwan.isFollowed
          ? await services.api.unfollowDiwan(detail.diwan.id)
          : await services.api.followDiwan(detail.diwan.id);
      if (!mounted) return;
      setState(() {
        _detail = DiwanDetail(
          diwan: detail.diwan.copyWithFollow(
            isFollowed: res.isFollowed,
            followersCount: res.followersCount,
          ),
          notices: detail.notices,
          occasionTypes: detail.occasionTypes,
          events: detail.events,
          eventsPagination: detail.eventsPagination,
          albums: detail.albums,
        );
      });
    } catch (error) {
      if (mounted) {
        showMessage(
          context,
          error is ApiException ? error.message : 'تعذّر تحديث المتابعة',
          isError: true,
        );
      }
    } finally {
      if (mounted) setState(() => _followBusy = false);
    }
  }

  Future<void> _openAddNoticeSheet() async {
    final detail = _detail;
    if (detail == null || !detail.diwan.canManageNotices) return;
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _NoticeComposerSheet(diwanId: detail.diwan.id),
    );
    if (created == true && mounted) {
      await _load();
    }
  }

  Future<void> _deleteNotice(DiwanNotice notice) async {
    final detail = _detail;
    if (detail == null) return;
    try {
      await AppServices.of(context).api.deleteDiwanNotice(detail.diwan.id, notice.id);
      if (!mounted) return;
      showMessage(context, 'تم حذف التنويه');
      await _load();
    } catch (error) {
      if (mounted) {
        showMessage(
          context,
          error is ApiException ? error.message : 'تعذّر حذف التنويه',
          isError: true,
        );
      }
    }
  }

  void _selectTab(int tab) {
    if (_tab == tab) return;
    setState(() {
      _tab = tab;
      if (tab != 1) _occasionTypeId = null;
    });
    if (tab != 2) {
      _load();
    }
  }

  @override
  Widget build(BuildContext context) {
    final title = _detail?.diwan.name ?? widget.initialName ?? 'ديوان العائلة';
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(title: Text(title)),
        body: _buildBody(context),
      ),
    );
  }

  Widget _buildBody(BuildContext context) {
    if (_loading && _detail == null) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_error != null && _detail == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(_error!, textAlign: TextAlign.center),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: () => _load(),
                child: const Text('إعادة المحاولة'),
              ),
            ],
          ),
        ),
      );
    }

    final detail = _detail;
    if (detail == null) return const SizedBox.shrink();
    final diwan = detail.diwan;

    return RefreshIndicator(
      onRefresh: () => _load(),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 32),
        children: [
          _buildHero(context, diwan),
          const SizedBox(height: 12),
          _buildNoticesSection(context, diwan, detail.notices),
          const SizedBox(height: 12),
          _buildTabsBar(context, detail),
          const SizedBox(height: 10),
          if (_tab == 1 && detail.occasionTypes.isNotEmpty) ...[
            _buildOccasionFilters(context, detail.occasionTypes),
            const SizedBox(height: 10),
          ],
          if (_loading)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 28),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (_tab == 2)
            _buildAlbumsList(context, detail.albums)
          else
            _buildEventsList(context, detail),
        ],
      ),
    );
  }

  Widget _buildHero(BuildContext context, DiwanSummary diwan) {
    final place = [diwan.town, diwan.locationName]
        .where((s) => s != null && s.trim().isNotEmpty)
        .join(' — ');

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        gradient: const LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [Color(0xFF0C1B2A), Color(0xFF17304B)],
        ),
        border: Border.all(
          color: const Color(0xFFD4AF37).withValues(alpha: 0.45),
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              DiwanEmblem(coverUrl: diwan.coverUrl, size: 72, borderRadius: 16),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      diwan.name,
                      style: const TextStyle(
                        color: Color(0xFFF4D57B),
                        fontSize: 19,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    if (place.isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        place,
                        style: const TextStyle(
                          color: Color(0xFFE2E8F0),
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                    if (diwan.description != null) ...[
                      const SizedBox(height: 6),
                      Text(
                        diwan.description!,
                        style: const TextStyle(
                          color: Color(0xFFCBD5E1),
                          fontSize: 13,
                          height: 1.45,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 6,
            children: [
              _heroStatChip('القادمة: ${diwan.upcomingCount}'),
              _heroStatChip('المناسبات: ${diwan.totalEventsCount}'),
              _heroStatChip('الألبومات: ${diwan.albumsCount}'),
              _heroStatChip('المتابعون: ${diwan.followersCount}'),
            ],
          ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              FilledButton.icon(
                key: const Key('diwan_follow_button'),
                onPressed: _followBusy ? null : _toggleFollow,
                style: FilledButton.styleFrom(
                  backgroundColor: diwan.isFollowed
                      ? const Color(0xFF1F3E5D)
                      : const Color(0xFFD4AF37),
                  foregroundColor: diwan.isFollowed
                      ? const Color(0xFFF4D57B)
                      : const Color(0xFF0C1B2A),
                ),
                icon: Icon(
                  diwan.isFollowed ? Icons.check_circle : Icons.notifications_active_outlined,
                  size: 18,
                ),
                label: Text(diwan.isFollowed ? 'متابَع' : 'متابعة الديوان'),
              ),
              OutlinedButton.icon(
                onPressed: () {
                  final url = '${AppConfig.apiBase}/d/${diwan.id}';
                  shareViaSystem(context, '${diwan.name}\n$url');
                },
                style: OutlinedButton.styleFrom(
                  foregroundColor: Colors.white,
                  side: BorderSide(
                    color: Colors.white.withValues(alpha: 0.35),
                  ),
                ),
                icon: const Icon(Icons.share_outlined, size: 18),
                label: const Text('مشاركة'),
              ),
              if (diwan.wazeUrl != null)
                OutlinedButton.icon(
                  onPressed: () {
                    final uri = Uri.tryParse(diwan.wazeUrl!);
                    if (uri != null) openExternalLink(context, uri);
                  },
                  style: OutlinedButton.styleFrom(
                    foregroundColor: Colors.white,
                    side: BorderSide(
                      color: Colors.white.withValues(alpha: 0.35),
                    ),
                  ),
                  icon: const Icon(Icons.navigation_outlined, size: 18),
                  label: const Text('الاتجاه إلى الديوان'),
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _heroStatChip(String text) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: Colors.white.withValues(alpha: 0.18)),
      ),
      child: Text(
        text,
        style: const TextStyle(
          color: Color(0xFFF8FAFC),
          fontSize: 12,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }

  Widget _buildNoticesSection(
    BuildContext context,
    DiwanSummary diwan,
    List<DiwanNotice> notices,
  ) {
    if (notices.isEmpty && !diwan.canManageNotices) {
      return const SizedBox.shrink();
    }
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: context.c.surface,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: context.c.line),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(Icons.campaign_outlined, size: 20, color: context.c.gold),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  'تنويهات الديوان',
                  style: TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w900,
                    color: context.c.ink,
                  ),
                ),
              ),
              if (diwan.canManageNotices)
                TextButton.icon(
                  key: const Key('diwan_add_notice_button'),
                  onPressed: _openAddNoticeSheet,
                  icon: const Icon(Icons.add, size: 18),
                  label: const Text('أضف تنويهاً'),
                ),
            ],
          ),
          if (notices.isEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                'لا توجد تنويهات نشطة حالياً.',
                style: TextStyle(fontSize: 13, color: context.c.inkSoft),
              ),
            )
          else
            ...notices.map((n) {
              return Container(
                margin: const EdgeInsets.only(top: 8),
                padding: const EdgeInsets.all(10),
                decoration: BoxDecoration(
                  color: n.isPinned ? context.c.goldWash : context.c.surfaceSunk,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(
                    color: n.isPinned ? context.c.gold : context.c.line,
                  ),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        if (n.isPinned)
                          Padding(
                            padding: const EdgeInsets.only(left: 6),
                            child: Icon(
                              Icons.push_pin_rounded,
                              size: 15,
                              color: context.c.gold,
                            ),
                          ),
                        Expanded(
                          child: Text(
                            n.title,
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w800,
                              color: context.c.ink,
                            ),
                          ),
                        ),
                        if (diwan.canManageNotices)
                          IconButton(
                            onPressed: () => _deleteNotice(n),
                            icon: Icon(
                              Icons.delete_outline,
                              size: 18,
                              color: context.c.danger,
                            ),
                            tooltip: 'حذف التنويه',
                            visualDensity: VisualDensity.compact,
                          ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      n.body,
                      style: TextStyle(
                        fontSize: 13,
                        height: 1.45,
                        color: context.c.inkSoft,
                      ),
                    ),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _buildTabsBar(BuildContext context, DiwanDetail detail) {
    final labels = [
      'القادمة (${detail.diwan.upcomingCount})',
      'كل المناسبات (${detail.diwan.totalEventsCount})',
      'الألبومات (${detail.diwan.albumsCount})',
    ];
    return Row(
      children: List.generate(labels.length, (index) {
        final active = _tab == index;
        return Expanded(
          child: Padding(
            padding: EdgeInsets.only(left: index == labels.length - 1 ? 0 : 6),
            child: InkWell(
              key: Key('diwan_tab_$index'),
              borderRadius: BorderRadius.circular(10),
              onTap: () => _selectTab(index),
              child: Container(
                padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 6),
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: active ? const Color(0xFF0C1B2A) : context.c.surface,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(
                    color: active ? const Color(0xFFD4AF37) : context.c.line,
                  ),
                ),
                child: Text(
                  labels[index],
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: FontWeight.w800,
                    color: active ? const Color(0xFFF4D57B) : context.c.ink,
                  ),
                ),
              ),
            ),
          ),
        );
      }),
    );
  }

  Widget _buildOccasionFilters(
    BuildContext context,
    List<DiwanOccasionFilter> types,
  ) {
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          Padding(
            padding: const EdgeInsets.only(left: 6),
            child: ChoiceChip(
              label: const Text('الكل'),
              selected: _occasionTypeId == null,
              onSelected: (_) {
                setState(() => _occasionTypeId = null);
                _load();
              },
            ),
          ),
          ...types.map((t) {
            return Padding(
              padding: const EdgeInsets.only(left: 6),
              child: ChoiceChip(
                label: Text('${t.icon.isNotEmpty ? '${t.icon} ' : ''}${t.name}'),
                selected: _occasionTypeId == t.id,
                onSelected: (_) {
                  setState(() => _occasionTypeId = t.id);
                  _load();
                },
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildEventsList(BuildContext context, DiwanDetail detail) {
    if (detail.events.isEmpty) {
      return Container(
        padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 16),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: context.c.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: context.c.line),
        ),
        child: Text(
          _tab == 0
              ? 'لا توجد مناسبات قادمة لهذا الديوان حالياً.'
              : 'لا توجد مناسبات منشورة لهذا الديوان بعد.',
          style: TextStyle(color: context.c.inkSoft),
          textAlign: TextAlign.center,
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        ...detail.events.map((event) => _DiwanEventCard(
              event: event,
              onTap: () => Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => EventDetailsScreen(eventId: event.id),
                ),
              ),
            )),
        if (detail.eventsPagination.hasMore) ...[
          const SizedBox(height: 8),
          OutlinedButton(
            onPressed: _loadingMoreEvents
                ? null
                : () => _load(
                      page: detail.eventsPagination.page + 1,
                      append: true,
                    ),
            child: Text(_loadingMoreEvents ? 'جاري التحميل…' : 'عرض المزيد'),
          ),
        ],
      ],
    );
  }

  Widget _buildAlbumsList(BuildContext context, List<EventAlbum> albums) {
    if (albums.isEmpty) {
      return Container(
        padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 16),
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: context.c.surface,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: context.c.line),
        ),
        child: Text(
          'لا توجد ألبومات منشورة لهذا الديوان بعد.',
          style: TextStyle(color: context.c.inkSoft),
          textAlign: TextAlign.center,
        ),
      );
    }

    return Column(
      children: albums.map((album) {
        final thumb = album.coverThumbUrl ?? album.coverUrl;
        final statsText = [
          if (album.photoCount > 0) '${album.photoCount} صورة',
          if (album.videoCount > 0) '${album.videoCount} فيديو',
        ].join(' · ');
        return Card(
          margin: const EdgeInsets.only(bottom: 10),
          child: ListTile(
            contentPadding: const EdgeInsets.all(10),
            leading: ClipRRect(
              borderRadius: BorderRadius.circular(10),
              child: SizedBox(
                width: 64,
                height: 64,
                child: thumb != null && thumb.isNotEmpty
                    ? CachedNetworkImage(
                        imageUrl: thumb,
                        fit: BoxFit.cover,
                        errorWidget: (_, _, _) =>
                            const DiwanEmblem(size: 64, borderRadius: 10),
                      )
                    : const DiwanEmblem(size: 64, borderRadius: 10),
              ),
            ),
            title: Text(
              album.title,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontWeight: FontWeight.w800),
            ),
            subtitle: Text(
              [album.town, statsText]
                  .where((s) => s != null && s.isNotEmpty)
                  .join(' — '),
            ),
            trailing: const Icon(Icons.chevron_left_rounded),
            onTap: () => Navigator.of(context).push(
              MaterialPageRoute<void>(
                builder: (_) => AlbumDetailScreen(album: album),
              ),
            ),
          ),
        );
      }).toList(),
    );
  }
}

class _DiwanEventCard extends StatelessWidget {
  const _DiwanEventCard({required this.event, required this.onTap});

  final Event event;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final type = event.occasionType;
    final toneColor = occasionTypeColor(type?.color, context.c.gold);

    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: context.c.line),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(10),
                child: SizedBox(
                  width: 68,
                  height: 82,
                  child: event.posterUrl != null && event.posterUrl!.isNotEmpty
                      ? CachedNetworkImage(
                          imageUrl: event.posterUrl!,
                          fit: BoxFit.cover,
                          errorWidget: (_, _, _) =>
                              Container(color: context.c.surfaceSunk),
                        )
                      : Container(
                          color: toneColor.withValues(alpha: 0.14),
                          alignment: Alignment.center,
                          child: Icon(
                            Icons.event_rounded,
                            color: toneColor,
                            size: 28,
                          ),
                        ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 6,
                      runSpacing: 4,
                      children: [
                        if (type != null)
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: toneColor.withValues(alpha: 0.14),
                              borderRadius: BorderRadius.circular(999),
                              border: Border.all(color: toneColor),
                            ),
                            child: Text(
                              type.name,
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w800,
                                color: toneColor,
                              ),
                            ),
                          ),
                        if (event.isEnded)
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: context.c.surfaceSunk,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Text(
                              'انتهت',
                              style: TextStyle(
                                fontSize: 11,
                                color: context.c.inkSoft,
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 5),
                    Text(
                      event.cardHeadline,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w900,
                        color: context.c.ink,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${arabicEventDate(event.eventDate)} · ${event.townDisplay}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 12.5, color: context.c.inkSoft),
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_left_rounded, color: context.c.inkFaint),
            ],
          ),
        ),
      ),
    );
  }
}

class _NoticeComposerSheet extends StatefulWidget {
  const _NoticeComposerSheet({required this.diwanId});

  final int diwanId;

  @override
  State<_NoticeComposerSheet> createState() => _NoticeComposerSheetState();
}

class _NoticeComposerSheetState extends State<_NoticeComposerSheet> {
  final TextEditingController _title = TextEditingController();
  final TextEditingController _body = TextEditingController();
  bool _pinned = false;
  bool _saving = false;

  @override
  void dispose() {
    _title.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final title = _title.text.trim();
    final body = _body.text.trim();
    if (title.isEmpty || body.isEmpty) {
      showMessage(context, 'أدخل عنوان التنويه ونصّه', isError: true);
      return;
    }
    setState(() => _saving = true);
    try {
      await AppServices.of(context).api.createDiwanNotice(
            widget.diwanId,
            title: title,
            body: body,
            isPinned: _pinned,
          );
      if (!mounted) return;
      showMessage(context, 'تم نشر التنويه بنجاح');
      Navigator.of(context).pop(true);
    } catch (error) {
      if (mounted) {
        showMessage(
          context,
          error is ApiException ? error.message : 'تعذّر نشر التنويه',
          isError: true,
        );
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, bottomInset + 20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'إضافة تنويه في الديوان',
              style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _title,
              maxLength: 150,
              decoration: const InputDecoration(
                labelText: 'عنوان التنويه',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _body,
              maxLines: 3,
              maxLength: 2000,
              decoration: const InputDecoration(
                labelText: 'نص التنويه',
                border: OutlineInputBorder(),
              ),
            ),
            SwitchListTile(
              value: _pinned,
              onChanged: (v) => setState(() => _pinned = v),
              title: const Text('تثبيت التنويه في الأعلى'),
              contentPadding: EdgeInsets.zero,
            ),
            const SizedBox(height: 8),
            FilledButton(
              onPressed: _saving ? null : _submit,
              child: Text(_saving ? 'جاري النشر…' : 'نشر التنويه'),
            ),
          ],
        ),
      ),
    );
  }
}
