import 'dart:io';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:image_picker/image_picker.dart';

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
/// بطاقة العائلة المزخرفة بالمتابعة والمشاركة وWaze، التنويهات النشطة، و٤ تبويبات:
/// مجلس الديوان · القادمة · كل المناسبات (مع فلتر النوع) · ألبومات العائلة.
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

  /// `0`: مجلس الديوان · `1`: القادمة · `2`: كل المناسبات · `3`: ألبومات العائلة
  int _tab = 0;
  int? _occasionTypeId;
  bool _loadingMoreEvents = false;
  bool _followBusy = false;

  List<DiwanPost> _posts = const [];
  Pagination? _postsPagination;
  String? _postCategory;
  bool _loadingPosts = false;
  bool _loadingMorePosts = false;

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
      final tabKey = _tab == 2 ? 'all' : 'upcoming';
      final result = await api.getDiwan(
        widget.diwanId,
        tab: tabKey,
        occasionTypeId: _tab == 2 ? _occasionTypeId : null,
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
            posts: _posts,
            postsPagination: _postsPagination ?? result.postsPagination,
          );
        } else {
          _detail = result;
          if (_postCategory == null) {
            _posts = result.posts;
            _postsPagination = result.postsPagination;
          }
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

  Future<void> _loadPosts({int page = 1, bool append = false}) async {
    if (!append) {
      setState(() => _loadingPosts = true);
    } else {
      setState(() => _loadingMorePosts = true);
    }
    try {
      final res = await AppServices.of(context).api.listDiwanPosts(
            widget.diwanId,
            category: _postCategory,
            page: page,
            limit: 20,
          );
      if (!mounted) return;
      setState(() {
        _posts = append ? [..._posts, ...res.posts] : res.posts;
        _postsPagination = res.pagination;
        _loadingPosts = false;
        _loadingMorePosts = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loadingPosts = false;
        _loadingMorePosts = false;
      });
      showMessage(
        context,
        error is ApiException ? error.message : 'تعذّر تحميل مجلس الديوان',
        isError: true,
      );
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
          posts: _posts,
          postsPagination: _postsPagination ?? detail.postsPagination,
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
      if (tab != 2) _occasionTypeId = null;
    });
    if (tab == 1 || tab == 2) {
      _load();
    }
  }

  Future<void> _openPostComposer(DiwanSummary diwan) async {
    final services = AppServices.of(context);
    if (!services.auth.isSignedIn) {
      await openSignInGate(context, 'سجّل الدخول للمشاركة في مجلس العائلة');
      if (!mounted || !services.auth.isSignedIn) return;
      await _load();
      return;
    }
    final created = await showModalBottomSheet<DiwanPost>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _PostComposerSheet(
        diwanId: diwan.id,
        diwanName: diwan.name,
      ),
    );
    if (created != null && mounted) {
      setState(() => _posts = [created, ..._posts]);
    }
  }

  Future<void> _togglePostReaction(DiwanPost post, String reactionType) async {
    final services = AppServices.of(context);
    if (!services.auth.isSignedIn) {
      await openSignInGate(context, 'سجّل الدخول للتفاعل في مجلس العائلة');
      return;
    }
    try {
      final res = await services.api.toggleDiwanPostReaction(
        widget.diwanId,
        post.id,
        reactionType,
      );
      if (!mounted) return;
      setState(() {
        _posts = _posts.map((p) {
          if (p.id != post.id) return p;
          return p.copyWith(
            myReaction: res.myReaction,
            reactions: res.reactions,
            totalReactions: res.totalReactions,
          );
        }).toList();
      });
    } catch (error) {
      if (mounted) {
        showMessage(
          context,
          error is ApiException ? error.message : 'تعذّر تحديث التفاعل',
          isError: true,
        );
      }
    }
  }

  Future<void> _openCommentsSheet(DiwanPost post) async {
    final updatedCount = await showModalBottomSheet<int>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _PostCommentsSheet(
        diwanId: widget.diwanId,
        post: post,
      ),
    );
    if (updatedCount != null && mounted) {
      setState(() {
        _posts = _posts
            .map((p) => p.id == post.id ? p.copyWith(commentsCount: updatedCount) : p)
            .toList();
      });
    }
  }

  Future<void> _togglePostPin(DiwanPost post) async {
    try {
      final pinned = await AppServices.of(context).api.toggleDiwanPostPin(
            widget.diwanId,
            post.id,
            isPinned: !post.isPinned,
          );
      if (!mounted) return;
      showMessage(context, pinned ? 'تم تثبيت المشاركة' : 'تم إلغاء التثبيت');
      await _loadPosts();
    } catch (error) {
      if (mounted) {
        showMessage(
          context,
          error is ApiException ? error.message : 'تعذّر تحديث التثبيت',
          isError: true,
        );
      }
    }
  }

  Future<void> _deletePost(DiwanPost post) async {
    try {
      await AppServices.of(context).api.deleteDiwanPost(widget.diwanId, post.id);
      if (!mounted) return;
      setState(() => _posts = _posts.where((p) => p.id != post.id).toList());
      showMessage(context, 'تم حذف المشاركة');
    } catch (error) {
      if (mounted) {
        showMessage(
          context,
          error is ApiException ? error.message : 'تعذّر حذف المشاركة',
          isError: true,
        );
      }
    }
  }

  Future<void> _reportPost(DiwanPost post) async {
    try {
      final res = await AppServices.of(context).api.reportDiwanPost(
            widget.diwanId,
            post.id,
          );
      if (!mounted) return;
      if (res.hidden) {
        setState(() => _posts = _posts.where((p) => p.id != post.id).toList());
      }
      showMessage(
        context,
        res.hidden ? 'تم إخفاء المشاركة مؤقتاً بعد تعدد البلاغات' : 'تم استلام البلاغ',
      );
    } catch (error) {
      if (mounted) {
        showMessage(
          context,
          error is ApiException ? error.message : 'تعذّر إرسال البلاغ',
          isError: true,
        );
      }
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
          if (_tab == 2 && detail.occasionTypes.isNotEmpty) ...[
            _buildOccasionFilters(context, detail.occasionTypes),
            const SizedBox(height: 10),
          ],
          if (_loading)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 28),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (_tab == 0)
            _buildMajlisTab(context, diwan)
          else if (_tab == 3)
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
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(18),
        gradient: const LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [Color(0xFF0C1B2A), Color(0xFF17304B)],
        ),
        border: Border.all(
          color: const Color(0xFFD4AF37).withValues(alpha: 0.55),
          width: 1.4,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          ClipRRect(
            borderRadius: const BorderRadius.vertical(top: Radius.circular(17)),
            child: DiwanPosterCard(
              diwan: diwan,
              borderRadius: 0,
              compact: false,
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (place.isNotEmpty) ...[
                  Text(
                    place,
                    style: const TextStyle(
                      color: Color(0xFFE2E8F0),
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 6),
                ],
                if (diwan.description != null) ...[
                  Text(
                    diwan.description!,
                    style: const TextStyle(
                      color: Color(0xFFCBD5E1),
                      fontSize: 13,
                      height: 1.45,
                    ),
                  ),
                  const SizedBox(height: 10),
                ],
                Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  children: [
                    if (diwan.engagementScore > 0)
                      _heroStatChip('⭐ التفاعل: ${diwan.engagementScore}'),
                    _heroStatChip('القادمة: ${diwan.upcomingCount}'),
                    _heroStatChip('المناسبات: ${diwan.totalEventsCount}'),
                    _heroStatChip('المجلس: ${diwan.postsCount}'),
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
                        diwan.isFollowed
                            ? Icons.check_circle
                            : Icons.notifications_active_outlined,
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
      'المجلس',
      'القادمة (${detail.diwan.upcomingCount})',
      'المناسبات (${detail.diwan.totalEventsCount})',
      'الألبومات (${detail.diwan.albumsCount})',
    ];
    return Row(
      children: List.generate(labels.length, (index) {
        final active = _tab == index;
        return Expanded(
          child: Padding(
            padding: EdgeInsets.only(left: index == labels.length - 1 ? 0 : 5),
            child: InkWell(
              key: Key('diwan_tab_$index'),
              borderRadius: BorderRadius.circular(10),
              onTap: () => _selectTab(index),
              child: Container(
                padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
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
                    fontSize: 11.5,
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

  Widget _buildMajlisTab(BuildContext context, DiwanSummary diwan) {
    const categories = [
      (null, 'الكل'),
      ('congrats', '🎉 تهنئة'),
      ('gathering', '☕ جلسة ودعوة'),
      ('memory', '📸 ذكريات'),
      ('dua', '🤲 دعاء'),
      ('general', '💬 عام'),
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        InkWell(
          key: const Key('diwan_majlis_compose_btn'),
          borderRadius: BorderRadius.circular(14),
          onTap: () => _openPostComposer(diwan),
          child: Container(
            padding: const EdgeInsets.all(14),
            decoration: BoxDecoration(
              color: context.c.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(
                color: const Color(0xFFD4AF37).withValues(alpha: 0.65),
              ),
            ),
            child: Row(
              children: [
                const CircleAvatar(
                  radius: 18,
                  backgroundColor: Color(0xFF0C1B2A),
                  child: Icon(Icons.edit_note_rounded, color: Color(0xFFF4D57B), size: 20),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    'أضف مشاركة في مجلس ${diwan.name} (تهنئة، دعوة، ذكرى…)',
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w700,
                      color: context.c.inkSoft,
                    ),
                  ),
                ),
                const Icon(Icons.add_circle_outline_rounded, color: Color(0xFFD4AF37)),
              ],
            ),
          ),
        ),
        const SizedBox(height: 10),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: categories.map((item) {
              final selected = _postCategory == item.$1;
              return Padding(
                padding: const EdgeInsets.only(left: 6),
                child: ChoiceChip(
                  label: Text(item.$2),
                  selected: selected,
                  onSelected: (_) {
                    setState(() => _postCategory = item.$1);
                    _loadPosts();
                  },
                ),
              );
            }).toList(),
          ),
        ),
        const SizedBox(height: 10),
        if (_loadingPosts && _posts.isEmpty)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 28),
            child: Center(child: CircularProgressIndicator()),
          )
        else if (_posts.isEmpty)
          Container(
            padding: const EdgeInsets.symmetric(vertical: 28, horizontal: 16),
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: context.c.surface,
              borderRadius: BorderRadius.circular(14),
              border: Border.all(color: context.c.line),
            ),
            child: Text(
              'المجلس بانتظار أول مشاركة — ابدأ بتهنئة أو كلمة طيبة للعائلة!',
              style: TextStyle(color: context.c.inkSoft),
              textAlign: TextAlign.center,
            ),
          )
        else ...[
          ..._posts.map((post) => _MajlisPostCard(
                post: post,
                signedIn: AppServices.of(context).auth.isSignedIn,
                onReact: (type) => _togglePostReaction(post, type),
                onComment: () => _openCommentsSheet(post),
                onPin: () => _togglePostPin(post),
                onDelete: () => _deletePost(post),
                onReport: () => _reportPost(post),
              )),
          if (_postsPagination?.hasMore ?? false) ...[
            const SizedBox(height: 6),
            OutlinedButton(
              onPressed: _loadingMorePosts
                  ? null
                  : () => _loadPosts(
                        page: (_postsPagination?.page ?? 1) + 1,
                        append: true,
                      ),
              child: Text(_loadingMorePosts ? 'جاري التحميل…' : 'عرض مشاركات أقدم'),
            ),
          ],
        ],
      ],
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
          _tab == 1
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

const Map<String, String> _majlisCatLabels = {
  'congrats': '🎉 تهنئة',
  'gathering': '☕ جلسة ودعوة',
  'memory': '📸 ذكريات',
  'dua': '🤲 دعاء',
  'general': '💬 عام',
};

class _MajlisPostCard extends StatelessWidget {
  const _MajlisPostCard({
    required this.post,
    required this.signedIn,
    required this.onReact,
    required this.onComment,
    required this.onPin,
    required this.onDelete,
    required this.onReport,
  });

  final DiwanPost post;
  final bool signedIn;
  final ValueChanged<String> onReact;
  final VoidCallback onComment;
  final VoidCallback onPin;
  final VoidCallback onDelete;
  final VoidCallback onReport;

  @override
  Widget build(BuildContext context) {
    final initial = post.authorName.trim().isEmpty
        ? 'م'
        : post.authorName.trim().characters.first;
    final dateStr = post.createdAt != null && post.createdAt!.length >= 10
        ? post.createdAt!.substring(0, 10)
        : '';
    final reactItems = [
      ('heart', '❤️ أعجبني'),
      ('dua', '🤲 مبارك'),
      ('clap', '👏 فخر'),
      ('coffee', '☕ كرم'),
    ];

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: post.isPinned ? context.c.goldWash : context.c.surface,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: post.isPinned ? const Color(0xFFD4AF37) : context.c.line,
          width: post.isPinned ? 1.4 : 1,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              CircleAvatar(
                radius: 17,
                backgroundColor: const Color(0xFF0C1B2A),
                child: Text(
                  initial,
                  style: const TextStyle(
                    color: Color(0xFFF4D57B),
                    fontWeight: FontWeight.w900,
                    fontSize: 13,
                  ),
                ),
              ),
              const SizedBox(width: 9),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Flexible(
                          child: Text(
                            post.authorName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 13.5,
                              fontWeight: FontWeight.w900,
                              color: context.c.ink,
                            ),
                          ),
                        ),
                        if (post.isPinned) ...[
                          const SizedBox(width: 4),
                          const Icon(Icons.push_pin_rounded,
                              size: 14, color: Color(0xFFD4AF37)),
                        ],
                      ],
                    ),
                    if (dateStr.isNotEmpty)
                      Text(
                        dateStr,
                        style: TextStyle(fontSize: 11, color: context.c.inkSoft),
                      ),
                  ],
                ),
              ),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                decoration: BoxDecoration(
                  color: context.c.surfaceSunk,
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: context.c.line),
                ),
                child: Text(
                  _majlisCatLabels[post.category] ?? '💬 عام',
                  style: TextStyle(
                    fontSize: 11,
                    fontWeight: FontWeight.w800,
                    color: context.c.ink,
                  ),
                ),
              ),
              if (post.canPin || post.canDelete || signedIn)
                PopupMenuButton<String>(
                  icon: Icon(Icons.more_vert, size: 18, color: context.c.inkSoft),
                  onSelected: (value) {
                    if (value == 'pin') onPin();
                    if (value == 'delete') onDelete();
                    if (value == 'report') onReport();
                  },
                  itemBuilder: (_) => [
                    if (post.canPin)
                      PopupMenuItem(
                        value: 'pin',
                        child: Text(post.isPinned ? 'إلغاء التثبيت' : 'تثبيت في الأعلى'),
                      ),
                    if (post.canDelete)
                      const PopupMenuItem(
                        value: 'delete',
                        child: Text('حذف المشاركة'),
                      ),
                    if (!post.canDelete && signedIn)
                      const PopupMenuItem(
                        value: 'report',
                        child: Text('إبلاغ عن مخالفة'),
                      ),
                  ],
                ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            post.body,
            style: TextStyle(
              fontSize: 14,
              height: 1.55,
              color: context.c.ink,
            ),
          ),
          if (post.imageUrl != null && post.imageUrl!.trim().isNotEmpty) ...[
            const SizedBox(height: 10),
            ClipRRect(
              borderRadius: BorderRadius.circular(12),
              child: CachedNetworkImage(
                imageUrl: post.imageUrl!,
                fit: BoxFit.cover,
                errorWidget: (_, _, _) => const SizedBox.shrink(),
              ),
            ),
          ],
          const SizedBox(height: 10),
          Divider(height: 1, color: context.c.line),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              ...reactItems.map((r) {
                final cnt = post.reactions[r.$1] ?? 0;
                final active = post.myReaction == r.$1;
                return InkWell(
                  borderRadius: BorderRadius.circular(999),
                  onTap: () => onReact(r.$1),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                    decoration: BoxDecoration(
                      color: active ? const Color(0xFF0C1B2A) : context.c.surfaceSunk,
                      borderRadius: BorderRadius.circular(999),
                      border: Border.all(
                        color: active ? const Color(0xFFD4AF37) : context.c.line,
                      ),
                    ),
                    child: Text(
                      cnt > 0 ? '${r.$2} ($cnt)' : r.$2,
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w800,
                        color: active ? const Color(0xFFF4D57B) : context.c.ink,
                      ),
                    ),
                  ),
                );
              }),
              InkWell(
                borderRadius: BorderRadius.circular(999),
                onTap: onComment,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: context.c.surfaceSunk,
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: context.c.line),
                  ),
                  child: Text(
                    '💬 ${post.commentsCount}',
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w800,
                      color: context.c.ink,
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

class _PostComposerSheet extends StatefulWidget {
  const _PostComposerSheet({
    required this.diwanId,
    required this.diwanName,
  });

  final int diwanId;
  final String diwanName;

  @override
  State<_PostComposerSheet> createState() => _PostComposerSheetState();
}

class _PostComposerSheetState extends State<_PostComposerSheet> {
  final TextEditingController _body = TextEditingController();
  String _category = 'congrats';
  XFile? _imageFile;
  bool _saving = false;

  @override
  void dispose() {
    _body.dispose();
    super.dispose();
  }

  Future<void> _pickImage() async {
    final picked = await ImagePicker().pickImage(
      source: ImageSource.gallery,
      imageQuality: 84,
      maxWidth: 1600,
    );
    if (picked != null && mounted) {
      setState(() => _imageFile = picked);
    }
  }

  Future<void> _submit() async {
    final body = _body.text.trim();
    if (body.isEmpty) {
      showMessage(context, 'اكتب نص المشاركة أولاً', isError: true);
      return;
    }
    final api = AppServices.of(context).api;
    setState(() => _saving = true);
    try {
      http.MultipartFile? imagePart;
      if (_imageFile != null) {
        imagePart = await http.MultipartFile.fromPath('image', _imageFile!.path);
      }
      final post = await api.createDiwanPost(
            widget.diwanId,
            category: _category,
            body: body,
            image: imagePart,
          );
      if (!mounted) return;
      showMessage(context, 'تم نشر المشاركة في مجلس الديوان');
      Navigator.of(context).pop(post);
    } catch (error) {
      if (mounted) {
        showMessage(
          context,
          error is ApiException ? error.message : 'تعذّر نشر المشاركة',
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
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'مشاركة جديدة في مجلس ${widget.diwanName}',
                style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w900),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: _majlisCatLabels.entries.map((entry) {
                  return ChoiceChip(
                    label: Text(entry.value),
                    selected: _category == entry.key,
                    onSelected: (_) => setState(() => _category = entry.key),
                  );
                }).toList(),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _body,
                maxLines: 4,
                maxLength: 1500,
                decoration: const InputDecoration(
                  hintText: 'شارك تهنئة، دعوة جلسة، أو ذكرى جميلة…',
                  border: OutlineInputBorder(),
                ),
              ),
              if (_imageFile != null) ...[
                const SizedBox(height: 6),
                Stack(
                  alignment: Alignment.topLeft,
                  children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(10),
                      child: Image.file(
                        File(_imageFile!.path),
                        height: 140,
                        width: double.infinity,
                        fit: BoxFit.cover,
                      ),
                    ),
                    IconButton.filled(
                      onPressed: () => setState(() => _imageFile = null),
                      icon: const Icon(Icons.close, size: 18),
                    ),
                  ],
                ),
              ],
              const SizedBox(height: 10),
              Row(
                children: [
                  OutlinedButton.icon(
                    onPressed: _saving ? null : _pickImage,
                    icon: const Icon(Icons.image_outlined, size: 18),
                    label: const Text('إرفاق صورة'),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton(
                      onPressed: _saving ? null : _submit,
                      child: Text(_saving ? 'جاري النشر…' : 'نشر في المجلس'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PostCommentsSheet extends StatefulWidget {
  const _PostCommentsSheet({
    required this.diwanId,
    required this.post,
  });

  final int diwanId;
  final DiwanPost post;

  @override
  State<_PostCommentsSheet> createState() => _PostCommentsSheetState();
}

class _PostCommentsSheetState extends State<_PostCommentsSheet> {
  final TextEditingController _input = TextEditingController();
  List<DiwanPostComment> _comments = const [];
  bool _loading = true;
  bool _sending = false;
  late int _count;

  @override
  void initState() {
    super.initState();
    _count = widget.post.commentsCount;
    WidgetsBinding.instance.addPostFrameCallback((_) => _load());
  }

  @override
  void dispose() {
    _input.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final list = await AppServices.of(context)
          .api
          .listDiwanPostComments(widget.diwanId, widget.post.id);
      if (!mounted) return;
      setState(() {
        _comments = list;
        _count = list.length;
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _send() async {
    final services = AppServices.of(context);
    if (!services.auth.isSignedIn) {
      await openSignInGate(context, 'سجّل الدخول لإضافة تعليق');
      return;
    }
    final text = _input.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      final comment = await services.api.createDiwanPostComment(
        widget.diwanId,
        widget.post.id,
        text,
      );
      if (!mounted) return;
      _input.clear();
      setState(() {
        _comments = [..._comments, comment];
        _count = _comments.length;
      });
    } catch (error) {
      if (mounted) {
        showMessage(
          context,
          error is ApiException ? error.message : 'تعذّر إرسال التعليق',
          isError: true,
        );
      }
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  Future<void> _delete(DiwanPostComment cm) async {
    try {
      await AppServices.of(context)
          .api
          .deleteDiwanPostComment(widget.diwanId, widget.post.id, cm.id);
      if (!mounted) return;
      setState(() {
        _comments = _comments.where((x) => x.id != cm.id).toList();
        _count = _comments.length;
      });
    } catch (error) {
      if (mounted) {
        showMessage(
          context,
          error is ApiException ? error.message : 'تعذّر حذف التعليق',
          isError: true,
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.of(context).pop(_count);
      },
      child: Directionality(
        textDirection: TextDirection.rtl,
        child: Padding(
          padding: EdgeInsets.fromLTRB(16, 14, 16, bottomInset + 16),
          child: SizedBox(
            height: 420,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Text(
                      'التعليقات ($_count)',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                    const Spacer(),
                    IconButton(
                      onPressed: () => Navigator.of(context).pop(_count),
                      icon: const Icon(Icons.close),
                    ),
                  ],
                ),
                const Divider(height: 1),
                Expanded(
                  child: _loading
                      ? const Center(child: CircularProgressIndicator())
                      : _comments.isEmpty
                          ? const Center(child: Text('لا توجد تعليقات بعد.'))
                          : ListView.builder(
                              itemCount: _comments.length,
                              itemBuilder: (_, i) {
                                final cm = _comments[i];
                                return ListTile(
                                  dense: true,
                                  contentPadding: EdgeInsets.zero,
                                  title: Text(
                                    cm.authorName,
                                    style: const TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w800,
                                    ),
                                  ),
                                  subtitle: Text(cm.body),
                                  trailing: cm.canDelete
                                      ? IconButton(
                                          onPressed: () => _delete(cm),
                                          icon: const Icon(
                                            Icons.delete_outline,
                                            size: 18,
                                          ),
                                        )
                                      : null,
                                );
                              },
                            ),
                ),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _input,
                        maxLength: 500,
                        decoration: const InputDecoration(
                          counterText: '',
                          hintText: 'اكتب تعليقاً…',
                          isDense: true,
                          border: OutlineInputBorder(),
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    FilledButton(
                      onPressed: _sending ? null : _send,
                      child: const Text('إرسال'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
