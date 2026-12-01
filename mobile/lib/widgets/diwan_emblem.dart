import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';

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
