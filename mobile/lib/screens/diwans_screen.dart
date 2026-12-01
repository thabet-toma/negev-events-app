import 'dart:async';

import 'package:flutter/material.dart';

import '../api/api_client.dart' show ApiException;
import '../main.dart';
import '../models/diwan.dart';
import '../models/event.dart' show Pagination;
import '../theme.dart';
import '../widgets/async_view.dart' show showMessage;
import '../widgets/congratulations.dart' show openSignInGate;
import '../widgets/diwan_emblem.dart';
import 'diwan_detail_screen.dart';

/// صفحة «دواوين العائلات» — بطاقات أفقية بعرض الشاشة لكل عائلة، واحدة في كل سطر،
/// مع البحث وفلتر البلدة وفلتر المتابَعات.
class DiwansScreen extends StatefulWidget {
  const DiwansScreen({super.key});

  @override
  State<DiwansScreen> createState() => _DiwansScreenState();
}

class _DiwansScreenState extends State<DiwansScreen> {
  final TextEditingController _search = TextEditingController();
  Timer? _debounce;

  List<DiwanSummary> _diwans = const [];
  List<String> _towns = const [];
  Pagination? _pagination;
  String? _town;
  bool _followedOnly = false;
  String _sort = 'engagement';
  bool _loading = true;
  bool _loadingMore = false;
  String? _error;
  bool _started = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    _loadTowns();
    _load();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  Future<void> _loadTowns() async {
    try {
      final catalog = await AppServices.of(context).api.placesCatalog();
      if (!mounted) return;
      setState(() => _towns = catalog.towns);
    } catch (_) {}
  }

  Future<void> _load({int page = 1, bool append = false}) async {
    if (!append) {
      setState(() {
        _loading = true;
        _error = null;
      });
    } else {
      setState(() => _loadingMore = true);
    }

    try {
      final api = AppServices.of(context).api;
      final res = await api.listDiwans(
        search: _search.text.trim(),
        town: _town,
        followedOnly: _followedOnly,
        sort: _sort,
        page: page,
        limit: 30,
      );
      if (!mounted) return;
      setState(() {
        _diwans = append ? [..._diwans, ...res.diwans] : res.diwans;
        _pagination = res.pagination;
        _loading = false;
        _loadingMore = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadingMore = false;
        if (!append) _error = '$error';
      });
    }
  }

  void _onSearchChanged(String _) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      if (mounted) _load();
    });
  }

  Future<void> _toggleFollow(DiwanSummary diwan) async {
    final services = AppServices.of(context);
    if (!services.auth.isSignedIn) {
      await openSignInGate(context, 'سجّل الدخول لمتابعة الديوان وتلقي إشعاراته');
      if (!mounted || !services.auth.isSignedIn) return;
      await _load();
      return;
    }

    try {
      final res = diwan.isFollowed
          ? await services.api.unfollowDiwan(diwan.id)
          : await services.api.followDiwan(diwan.id);
      if (!mounted) return;
      setState(() {
        _diwans = _diwans
            .map((item) => item.id == diwan.id
                ? item.copyWithFollow(
                    isFollowed: res.isFollowed,
                    followersCount: res.followersCount,
                  )
                : item)
            .toList();
      });
    } catch (error) {
      if (mounted) {
        showMessage(
          context,
          error is ApiException ? error.message : 'تعذّر تحديث المتابعة',
          isError: true,
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final signedIn = AppServices.of(context).auth.isSignedIn;
    return Directionality(
      textDirection: TextDirection.rtl,
      child: Scaffold(
        appBar: AppBar(title: const Text('دواوين العائلات')),
        body: Column(
          children: [
            _buildToolbar(context, signedIn),
            Expanded(child: _buildListBody(context)),
          ],
        ),
      ),
    );
  }

  Widget _buildToolbar(BuildContext context, bool signedIn) {
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
      decoration: BoxDecoration(
        color: context.c.surface,
        border: Border(bottom: BorderSide(color: context.c.line)),
      ),
      child: Column(
        children: [
          TextField(
            key: const Key('diwans_search_field'),
            controller: _search,
            onChanged: _onSearchChanged,
            decoration: InputDecoration(
              hintText: 'ابحث باسم العائلة أو الديوان أو البلدة…',
              prefixIcon: const Icon(Icons.search),
              isDense: true,
              border: OutlineInputBorder(
                borderRadius: BorderRadius.circular(12),
              ),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: DropdownButtonFormField<String?>(
                  key: const Key('diwans_town_dropdown'),
                  initialValue: _town,
                  isExpanded: true,
                  decoration: InputDecoration(
                    isDense: true,
                    contentPadding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 8,
                    ),
                    border: OutlineInputBorder(
                      borderRadius: BorderRadius.circular(10),
                    ),
                  ),
                  items: [
                    const DropdownMenuItem<String?>(
                      value: null,
                      child: Text('كل البلدات'),
                    ),
                    ..._towns.map((t) => DropdownMenuItem<String?>(
                          value: t,
                          child: Text(t, overflow: TextOverflow.ellipsis),
                        )),
                  ],
                  onChanged: (value) {
                    setState(() => _town = value);
                    _load();
                  },
                ),
              ),
              if (signedIn) ...[
                const SizedBox(width: 8),
                FilterChip(
                  key: const Key('diwans_followed_chip'),
                  label: const Text('متابَعاتي'),
                  selected: _followedOnly,
                  onSelected: (selected) {
                    setState(() => _followedOnly = selected);
                    _load();
                  },
                ),
              ],
            ],
          ),
          const SizedBox(height: 8),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _sortChip('engagement', '🏆 الأكثر تفاعلاً'),
                const SizedBox(width: 6),
                _sortChip('upcoming', '📅 مناسبات قادمة'),
                const SizedBox(width: 6),
                _sortChip('followers', '👥 الأكثر متابعة'),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _sortChip(String value, String label) {
    final selected = _sort == value;
    return ChoiceChip(
      key: Key('diwans_sort_$value'),
      label: Text(label),
      selected: selected,
      selectedColor: const Color(0xFF0C1B2A),
      labelStyle: TextStyle(
        fontSize: 12,
        fontWeight: FontWeight.w800,
        color: selected ? const Color(0xFFF4D57B) : null,
      ),
      side: BorderSide(
        color: selected ? const Color(0xFFD4AF37) : context.c.line,
      ),
      onSelected: (_) {
        if (_sort == value) return;
        setState(() => _sort = value);
        _load();
      },
    );
  }

  Widget _buildListBody(BuildContext context) {
    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_error != null) {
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
    if (_diwans.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Text(
            _followedOnly
                ? 'لم تتابع أي ديوان بعد.'
                : 'لا توجد دواوين مطابقة لبحثك حالياً.',
            style: TextStyle(fontSize: 15, color: context.c.inkSoft),
            textAlign: TextAlign.center,
          ),
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: () => _load(),
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 24),
        itemCount: _diwans.length + ((_pagination?.hasMore ?? false) ? 1 : 0),
        itemBuilder: (context, index) {
          if (index >= _diwans.length) {
            return Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: OutlinedButton(
                onPressed: _loadingMore
                    ? null
                    : () => _load(
                          page: (_pagination?.page ?? 1) + 1,
                          append: true,
                        ),
                child: Text(_loadingMore ? 'جاري التحميل…' : 'عرض المزيد'),
              ),
            );
          }

          final diwan = _diwans[index];
          return _DiwanRowCard(
            diwan: diwan,
            onTap: () => Navigator.of(context)
                .push(
                  MaterialPageRoute<void>(
                    builder: (_) => DiwanDetailScreen(
                      diwanId: diwan.id,
                      initialName: diwan.name,
                    ),
                  ),
                )
                .then((_) {
                  if (mounted) _load();
                }),
            onFollowTap: () => _toggleFollow(diwan),
          );
        },
      ),
    );
  }
}

/// بطاقة ديوان أفقية بعرض الشاشة (واحدة في كل سطر):
/// الشعار/الصورة يميناً + الاسم والبلدة والعدّادات + زرّ المتابعة.
class _DiwanRowCard extends StatelessWidget {
  const _DiwanRowCard({
    required this.diwan,
    required this.onTap,
    required this.onFollowTap,
  });

  final DiwanSummary diwan;
  final VoidCallback onTap;
  final VoidCallback onFollowTap;

  @override
  Widget build(BuildContext context) {
    final highlighted = diwan.isMostActive || diwan.isFeatured;
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      decoration: BoxDecoration(
        color: context.c.surface,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(
          color: highlighted ? const Color(0xFFD4AF37) : context.c.line,
          width: highlighted ? 1.6 : 1,
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.06),
            blurRadius: 12,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: InkWell(
        key: Key('diwan_row_${diwan.id}'),
        borderRadius: BorderRadius.circular(18),
        onTap: onTap,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ClipRRect(
              borderRadius: const BorderRadius.vertical(top: Radius.circular(17)),
              child: DiwanPosterCard(
                diwan: diwan,
                borderRadius: 0,
                compact: true,
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (diwan.description != null &&
                      diwan.description!.trim().isNotEmpty) ...[
                    Text(
                      diwan.description!,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 12.5,
                        color: context.c.inkSoft,
                        height: 1.45,
                      ),
                    ),
                    const SizedBox(height: 8),
                  ],
                  Wrap(
                    spacing: 6,
                    runSpacing: 5,
                    children: [
                      if (diwan.upcomingCount > 0)
                        _statPill(
                          context,
                          '🎉 قادمة: ${diwan.upcomingCount}',
                          highlighted: true,
                        ),
                      _statPill(context, '📅 المناسبات: ${diwan.totalEventsCount}'),
                      _statPill(context, '💬 المجلس: ${diwan.postsCount}'),
                      if (diwan.albumsCount > 0)
                        _statPill(context, '📸 الألبومات: ${diwan.albumsCount}'),
                      if (diwan.followersCount > 0)
                        _statPill(context, '👥 ${diwan.followersCount} متابع'),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Text(
                        'دخول الديوان والمجلس ‹',
                        style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w800,
                          color: context.c.ink,
                        ),
                      ),
                      const Spacer(),
                      OutlinedButton(
                        key: Key('diwan_row_follow_${diwan.id}'),
                        onPressed: onFollowTap,
                        style: OutlinedButton.styleFrom(
                          visualDensity: VisualDensity.compact,
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 8,
                          ),
                          backgroundColor: diwan.isFollowed
                              ? const Color(0xFF0C1B2A)
                              : Colors.transparent,
                          foregroundColor: diwan.isFollowed
                              ? const Color(0xFFF4D57B)
                              : context.c.ink,
                          side: BorderSide(
                            color: diwan.isFollowed
                                ? const Color(0xFFD4AF37)
                                : context.c.line,
                          ),
                        ),
                        child: Text(
                          diwan.isFollowed ? '🔔 متابَع' : '+ متابعة',
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _statPill(BuildContext context, String label, {bool highlighted = false}) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: highlighted ? context.c.goldWash : context.c.surfaceSunk,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(
          color: highlighted ? context.c.gold.withValues(alpha: 0.6) : context.c.line,
        ),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w700,
          color: context.c.ink,
        ),
      ),
    );
  }
}
