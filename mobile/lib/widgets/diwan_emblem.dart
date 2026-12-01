import 'dart:math' as math;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

import '../models/diwan.dart';

/// ألوان قوس الديوان الكحلي الذهبي الموحّدة مع الويب ومخرجات الخادم.
const Color _diwanNavyDark = Color(0xFF0C1B2A);
const Color _diwanNavyMid = Color(0xFF1B3552);
const Color _diwanGoldBorder = Color(0xFFD4AF37);
const Color _diwanGoldText = Color(0xFFF4D57B);

/// شعار بطاقة العائلة: «قوس الديوان الكحلي الذهبي» بكلمة **آل** ذهبية عريضة،
/// أو صورة الغلاف المرفوعة وعليها شارة «آل» الذهبية الصغيرة في الزاوية.
class DiwanEmblem extends StatelessWidget {
  const DiwanEmblem({
    super.key,
    this.coverUrl,
    this.size = 64,
    this.borderRadius = 16,
  });

  final String? coverUrl;
  final double size;
  final double borderRadius;

  @override
  Widget build(BuildContext context) {
    final url = coverUrl?.trim();
    if (url != null && url.isNotEmpty) {
      return SizedBox(
        width: size,
        height: size,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            ClipRRect(
              borderRadius: BorderRadius.circular(borderRadius),
              child: Container(
                width: size,
                height: size,
                decoration: BoxDecoration(
                  color: _diwanNavyDark,
                  border: Border.all(
                    color: _diwanGoldBorder.withValues(alpha: 0.45),
                    width: 1.5,
                  ),
                ),
                child: CachedNetworkImage(
                  imageUrl: url,
                  fit: BoxFit.cover,
                  width: size,
                  height: size,
                  errorWidget: (_, _, _) => _ArchEmblem(
                    size: size,
                    borderRadius: borderRadius,
                  ),
                ),
              ),
            ),
            Positioned(
              left: 4,
              bottom: 4,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                decoration: BoxDecoration(
                  color: _diwanNavyDark,
                  borderRadius: BorderRadius.circular(6),
                  border: Border.all(color: _diwanGoldBorder, width: 1.1),
                ),
                child: const Text(
                  'آل',
                  textDirection: TextDirection.rtl,
                  style: TextStyle(
                    color: _diwanGoldText,
                    fontSize: 10.5,
                    fontWeight: FontWeight.w900,
                    height: 1.15,
                  ),
                ),
              ),
            ),
          ],
        ),
      );
    }

    return _ArchEmblem(size: size, borderRadius: borderRadius);
  }
}

/// أيقونة الاختصار الدائرية «العائلات» في شريط الاختصارات السريعة بالرئيسية.
class DiwanQuickBadge extends StatelessWidget {
  const DiwanQuickBadge({super.key, this.size = 42});

  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [_diwanNavyDark, _diwanNavyMid],
        ),
        border: Border.all(color: _diwanGoldBorder, width: 1.3),
        boxShadow: [
          BoxShadow(
            color: _diwanNavyDark.withValues(alpha: 0.25),
            blurRadius: 6,
            offset: const Offset(0, 2),
          ),
        ],
      ),
      child: Stack(
        alignment: Alignment.center,
        children: [
          Positioned.fill(
            child: CustomPaint(painter: _ArchPainter(isCircle: true)),
          ),
          Text(
            'آل',
            textDirection: TextDirection.rtl,
            style: TextStyle(
              color: _diwanGoldText,
              fontSize: size * 0.42,
              fontWeight: FontWeight.w900,
              height: 1.1,
            ),
          ),
        ],
      ),
    );
  }
}

class _ArchEmblem extends StatelessWidget {
  const _ArchEmblem({required this.size, required this.borderRadius});

  final double size;
  final double borderRadius;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(borderRadius),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [_diwanNavyDark, _diwanNavyMid],
        ),
        border: Border.all(color: _diwanGoldBorder, width: 1.4),
        boxShadow: [
          BoxShadow(
            color: _diwanNavyDark.withValues(alpha: 0.28),
            blurRadius: 10,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: Stack(
        alignment: Alignment.center,
        children: [
          Positioned.fill(
            child: CustomPaint(painter: _ArchPainter(isCircle: false)),
          ),
          Padding(
            padding: EdgeInsets.only(top: size * 0.08),
            child: Text(
              'آل',
              textDirection: TextDirection.rtl,
              style: TextStyle(
                color: _diwanGoldText,
                fontSize: size * 0.42,
                fontWeight: FontWeight.w900,
                height: 1.1,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ArchPainter extends CustomPainter {
  const _ArchPainter({required this.isCircle});

  final bool isCircle;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final archPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = isCircle ? 1.2 : 1.5
      ..color = _diwanGoldBorder.withValues(alpha: 0.55);

    if (isCircle) {
      final path = Path()
        ..moveTo(w * 0.22, h * 0.72)
        ..lineTo(w * 0.22, h * 0.45)
        ..quadraticBezierTo(w * 0.22, h * 0.19, w * 0.50, h * 0.14)
        ..quadraticBezierTo(w * 0.78, h * 0.19, w * 0.78, h * 0.45)
        ..lineTo(w * 0.78, h * 0.72);
      canvas.drawPath(path, archPaint);
      return;
    }

    final archPath = Path()
      ..moveTo(w * 0.19, h * 0.84)
      ..lineTo(w * 0.19, h * 0.44)
      ..quadraticBezierTo(w * 0.19, h * 0.19, w * 0.50, h * 0.125)
      ..quadraticBezierTo(w * 0.81, h * 0.19, w * 0.81, h * 0.44)
      ..lineTo(w * 0.81, h * 0.84);
    canvas.drawPath(archPath, archPaint);

    final diamondPaint = Paint()
      ..style = PaintingStyle.fill
      ..color = _diwanGoldBorder;
    final diamond = Path()
      ..moveTo(w * 0.50, h * 0.08)
      ..lineTo(w * 0.545, h * 0.125)
      ..lineTo(w * 0.50, h * 0.17)
      ..lineTo(w * 0.455, h * 0.125)
      ..close();
    canvas.drawPath(diamond, diamondPaint);
  }

  @override
  bool shouldRepaint(covariant _ArchPainter oldDelegate) =>
      oldDelegate.isCircle != isCircle;
}

class _DiwanPosterPalette {
  final Color bgTop;
  final Color bgBottom;
  final Color gold;
  final Color titleColor;

  const _DiwanPosterPalette({
    required this.bgTop,
    required this.bgBottom,
    required this.gold,
    required this.titleColor,
  });
}

const List<_DiwanPosterPalette> _posterPalettes = [
  _DiwanPosterPalette(
    bgTop: Color(0xFF0C1B2A),
    bgBottom: Color(0xFF1B3552),
    gold: Color(0xFFD4AF37),
    titleColor: Color(0xFFF6DC88),
  ),
  _DiwanPosterPalette(
    bgTop: Color(0xFF0B2820),
    bgBottom: Color(0xFF154738),
    gold: Color(0xFFD4AF37),
    titleColor: Color(0xFFF6DC88),
  ),
  _DiwanPosterPalette(
    bgTop: Color(0xFF2E0E17),
    bgBottom: Color(0xFF52192A),
    gold: Color(0xFFE5B85C),
    titleColor: Color(0xFFFBE5A4),
  ),
  _DiwanPosterPalette(
    bgTop: Color(0xFF261910),
    bgBottom: Color(0xFF472E1D),
    gold: Color(0xFFD4AF37),
    titleColor: Color(0xFFF6DC88),
  ),
];

/// بطاقة العائلة المزخرفة بأسلوب بطاقة الدعوة التراثية:
/// إطار عربي بقوس وزخارف هندسية، تتوسطها عبارة الديوان واسم العائلة والبلدة،
/// مع شارة التفاعل الذهبية لأكثر العائلات تفاعلاً.
class DiwanPosterCard extends StatelessWidget {
  const DiwanPosterCard({
    super.key,
    required this.diwan,
    this.borderRadius = 18,
    this.compact = false,
  });

  final DiwanSummary diwan;
  final double borderRadius;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final palette = _posterPalettes[diwan.themeIndex.abs() % _posterPalettes.length];
    final cover = diwan.coverUrl?.trim();
    final hasCover = cover != null && cover.isNotEmpty;

    return LayoutBuilder(
      builder: (context, constraints) {
        final maxH = compact ? 210.0 : 230.0;
        final w = constraints.hasBoundedWidth && constraints.maxWidth > 0
            ? constraints.maxWidth
            : 360.0;
        final h = math.min(w / (16 / 10), maxH);
        return SizedBox(
          width: double.infinity,
          height: h,
          child: ClipRRect(
        borderRadius: BorderRadius.circular(borderRadius),
        child: Stack(
          fit: StackFit.expand,
          children: [
            Container(
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topRight,
                  end: Alignment.bottomLeft,
                  colors: [palette.bgTop, palette.bgBottom],
                ),
              ),
            ),
            if (hasCover)
              CachedNetworkImage(
                imageUrl: cover,
                fit: BoxFit.cover,
                errorWidget: (_, _, _) => const SizedBox.shrink(),
              ),
            if (hasCover)
              DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [
                      const Color(0xFF0C1B2A).withValues(alpha: 0.42),
                      const Color(0xFF0C1B2A).withValues(alpha: 0.80),
                    ],
                  ),
                ),
              ),
            Positioned.fill(
              child: CustomPaint(
                painter: _OrnatePosterPainter(gold: palette.gold),
              ),
            ),
            Padding(
              padding: EdgeInsets.symmetric(
                horizontal: compact ? 22 : 26,
                vertical: compact ? 16 : 20,
              ),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Text(
                    'ديوان العائلة',
                    style: TextStyle(
                      color: palette.gold.withValues(alpha: 0.92),
                      fontSize: compact ? 11.5 : 12.5,
                      fontWeight: FontWeight.w800,
                      letterSpacing: 0.4,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    diwan.name,
                    textAlign: TextAlign.center,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      color: palette.titleColor,
                      fontSize: compact ? 21 : 24,
                      fontWeight: FontWeight.w900,
                      height: 1.25,
                      shadows: const [
                        Shadow(
                          color: Colors.black54,
                          blurRadius: 8,
                          offset: Offset(0, 2),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 8),
                  Container(
                    width: 64,
                    height: 1.6,
                    color: palette.gold.withValues(alpha: 0.72),
                  ),
                  if (diwan.town != null && diwan.town!.trim().isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Text(
                      '📍 ${diwan.town!.trim()}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ],
              ),
            ),
            if (diwan.isMostActive ||
                (diwan.engagementRank != null &&
                    diwan.engagementRank! <= 3 &&
                    diwan.engagementScore > 0))
              Positioned(
                top: 10,
                right: 10,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(
                    gradient: diwan.isMostActive
                        ? const LinearGradient(
                            colors: [Color(0xFFF6DC88), Color(0xFFD4AF37)],
                          )
                        : null,
                    color: diwan.isMostActive
                        ? null
                        : const Color(0xFF0C1B2A).withValues(alpha: 0.9),
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(color: const Color(0xFFD4AF37)),
                    boxShadow: const [
                      BoxShadow(
                        color: Colors.black38,
                        blurRadius: 8,
                        offset: Offset(0, 2),
                      ),
                    ],
                  ),
                  child: Text(
                    diwan.isMostActive
                        ? '🏆 العائلة الأكثر تفاعلاً'
                        : '🔥 #${diwan.engagementRank} الأكثر تفاعلاً',
                    style: TextStyle(
                      color: diwan.isMostActive
                          ? const Color(0xFF0C1B2A)
                          : const Color(0xFFF6DC88),
                      fontSize: 11,
                      fontWeight: FontWeight.w900,
                    ),
                  ),
                ),
              ),
            if (diwan.isFeatured || diwan.activeNoticesCount > 0)
              Positioned(
                top: 10,
                left: 10,
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    if (diwan.isFeatured)
                      _posterTag(
                        '★ مميّز',
                        const Color(0xFF0C1B2A).withValues(alpha: 0.88),
                        const Color(0xFFF4D57B),
                        const Color(0xFFD4AF37),
                      ),
                    if (diwan.isFeatured && diwan.activeNoticesCount > 0)
                      const SizedBox(width: 5),
                    if (diwan.activeNoticesCount > 0)
                      _posterTag(
                        '📢 تنويه',
                        const Color(0xFF0284C7).withValues(alpha: 0.92),
                        Colors.white,
                        Colors.white.withValues(alpha: 0.4),
                      ),
                  ],
                ),
              ),
          ],
        ),
      ),
        );
      },
    );
  }

  Widget _posterTag(String label, Color bg, Color fg, Color border) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: border),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: fg,
          fontSize: 10.5,
          fontWeight: FontWeight.w800,
        ),
      ),
    );
  }
}

class _OrnatePosterPainter extends CustomPainter {
  const _OrnatePosterPainter({required this.gold});

  final Color gold;

  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;

    final framePaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.4
      ..color = gold.withValues(alpha: 0.52);

    final innerRect = RRect.fromRectAndRadius(
      Rect.fromLTWH(10, 10, w - 20, h - 20),
      const Radius.circular(12),
    );
    canvas.drawRRect(innerRect, framePaint);

    final archPaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.3
      ..color = gold.withValues(alpha: 0.34);

    final arch = Path()
      ..moveTo(w * 0.14, h * 0.86)
      ..lineTo(w * 0.14, h * 0.36)
      ..quadraticBezierTo(w * 0.14, h * 0.14, w * 0.50, h * 0.10)
      ..quadraticBezierTo(w * 0.86, h * 0.14, w * 0.86, h * 0.36)
      ..lineTo(w * 0.86, h * 0.86);
    canvas.drawPath(arch, archPaint);

    // زخارف نجوم ثمانية خفيفة في الزوايا
    final rosettePaint = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.1
      ..color = gold.withValues(alpha: 0.28);
    _drawRosette(canvas, Offset(28, 28), 11, rosettePaint);
    _drawRosette(canvas, Offset(w - 28, 28), 11, rosettePaint);
    _drawRosette(canvas, Offset(28, h - 28), 11, rosettePaint);
    _drawRosette(canvas, Offset(w - 28, h - 28), 11, rosettePaint);

    // تاج ماسي صغير أعلى القوس
    final diamond = Path()
      ..moveTo(w * 0.50, h * 0.055)
      ..lineTo(w * 0.522, h * 0.095)
      ..lineTo(w * 0.50, h * 0.135)
      ..lineTo(w * 0.478, h * 0.095)
      ..close();
    canvas.drawPath(
      diamond,
      Paint()
        ..style = PaintingStyle.fill
        ..color = gold.withValues(alpha: 0.85),
    );
  }

  void _drawRosette(Canvas canvas, Offset center, double r, Paint paint) {
    for (var i = 0; i < 2; i++) {
      final angle = i * (math.pi / 4);
      final rect = Rect.fromCenter(center: center, width: r * 1.4, height: r * 1.4);
      canvas.save();
      canvas.translate(center.dx, center.dy);
      canvas.rotate(angle);
      canvas.translate(-center.dx, -center.dy);
      canvas.drawRect(rect, paint);
      canvas.restore();
    }
  }

  @override
  bool shouldRepaint(covariant _OrnatePosterPainter oldDelegate) =>
      oldDelegate.gold != gold;
}
