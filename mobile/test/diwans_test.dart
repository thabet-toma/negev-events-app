import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:negev_events/api/api_client.dart';
import 'package:negev_events/api/negev_api.dart';
import 'package:negev_events/main.dart';
import 'package:negev_events/models/diwan.dart';
import 'package:negev_events/models/event.dart';
import 'package:negev_events/screens/diwan_detail_screen.dart';
import 'package:negev_events/screens/diwans_screen.dart';
import 'package:negev_events/state/auth_store.dart';
import 'package:negev_events/state/realtime.dart';
import 'package:negev_events/theme.dart';
import 'package:negev_events/widgets/diwan_emblem.dart';

NegevApi _diwansMockApi({
  List<Map<String, dynamic>>? diwans,
  bool canManageNotices = false,
}) {
  final rows = diwans ??
      [
        {
          'id': 12,
          'name': 'ديوان آل رجال',
          'family_key': 'رجال',
          'town': 'رهط',
          'region_name': 'النقب',
          'description': 'بيت العائلة الجامع',
          'cover_url': null,
          'waze_url': 'https://waze.com/ul?ll=31.39,34.75&navigate=yes',
          'is_featured': true,
          'upcoming_count': 2,
          'total_events_count': 5,
          'albums_count': 1,
          'followers_count': 33,
          'active_notices_count': 1,
          'is_followed': false,
          'can_manage_notices': canManageNotices,
        },
      ];

  final client = ApiClient(
    client: MockClient((request) async {
      final path = request.url.path;
      if (path == '/api/towns') {
        return http.Response(
          jsonEncode({
            'success': true,
            'towns': ['رهط', 'حورة'],
            'regions': [],
          }),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      }
      if (path == '/api/diwans') {
        return http.Response(
          jsonEncode({
            'success': true,
            'diwans': rows,
            'pagination': {
              'page': 1,
              'limit': 30,
              'total': rows.length,
              'totalPages': 1,
            },
          }),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      }
      if (path == '/api/diwans/12') {
        return http.Response(
          jsonEncode({
            'success': true,
            'diwan': rows.first,
            'notices': [
              {
                'id': 3,
                'diwan_id': 12,
                'title': 'استقبال التهاني',
                'body': 'يومي الخميس والجمعة',
                'is_pinned': true,
              },
            ],
            'occasion_types': [
              {'id': 1, 'name': 'عرس', 'icon': '💍', 'color': '#C9A84C'},
            ],
            'events': [
              {
                'id': 91,
                'title': 'عرس خالد',
                'groom_name': 'خالد',
                'family_clan': 'آل رجال',
                'diwan_id': 12,
                'town': 'رهط',
                'location_name': 'ديوان العائلة',
                'event_date': '2099-06-15',
                'dinner_time': '19:00',
              },
            ],
            'events_pagination': {
              'page': 1,
              'limit': 30,
              'total': 1,
              'totalPages': 1,
            },
            'albums': [],
          }),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      }
      return http.Response(
        jsonEncode({'success': true}),
        200,
        headers: {'content-type': 'application/json; charset=utf-8'},
      );
    }),
  );
  return NegevApi(client);
}

void main() {
  test('نماذج الديوان وEvent.diwanId تقرأ JSON الخادم بدقة', () {
    final summary = DiwanSummary.fromJson({
      'id': 7,
      'name': 'ديوان آل رجال',
      'family_key': 'رجال',
      'town': 'رهط',
      'upcoming_count': 3,
      'total_events_count': 9,
      'albums_count': 2,
      'followers_count': 40,
      'is_followed': true,
      'can_manage_notices': true,
    });
    expect(summary.id, 7);
    expect(summary.name, 'ديوان آل رجال');
    expect(summary.isFollowed, isTrue);
    expect(summary.canManageNotices, isTrue);

    final event = Event.fromJson({
      'id': 10,
      'title': 'عرس',
      'groom_name': 'أحمد',
      'family_clan': 'آل رجال',
      'diwan_id': 7,
      'town': 'رهط',
      'location_name': 'الديوان',
      'event_date': '2099-06-01',
      'dinner_time': '19:00',
    });
    expect(event.diwanId, 7);
    expect(event.copyWithReminder(isReminded: true).diwanId, 7);
  });

  testWidgets('DiwanEmblem يعرض كلمة «آل» الذهبية في القوس الافتراضي ومع صورة الغلاف',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: const Scaffold(
          body: Column(
            children: [
              DiwanEmblem(size: 64),
              DiwanQuickBadge(),
            ],
          ),
        ),
      ),
    );
    expect(find.text('آل'), findsNWidgets(2));
  });

  testWidgets('DiwansScreen يعرض بطاقات أفقية بعرض السطر ويفتح تفاصيل الديوان',
      (tester) async {
    final api = _diwansMockApi();
    await tester.pumpWidget(
      AppServices(
        api: api,
        auth: AuthStore(api),
        realtime: RealtimeService(),
        child: MaterialApp(
          theme: AppTheme.light(),
          home: const DiwansScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('دواوين العائلات'), findsOneWidget);
    expect(find.byKey(const Key('diwan_row_12')), findsOneWidget);
    expect(find.text('ديوان آل رجال'), findsOneWidget);
    expect(find.byKey(const Key('diwan_row_follow_12')), findsOneWidget);

    await tester.tap(find.byKey(const Key('diwan_row_12')));
    await tester.pumpAndSettle();

    expect(find.byType(DiwanDetailScreen), findsOneWidget);
    expect(find.text('استقبال التهاني'), findsOneWidget);
    expect(find.byKey(const Key('diwan_tab_0')), findsOneWidget);
    expect(find.byKey(const Key('diwan_tab_1')), findsOneWidget);
    expect(find.byKey(const Key('diwan_tab_2')), findsOneWidget);
  });
}
