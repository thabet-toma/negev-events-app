'use strict';

/**
 * مولّد صورة بطاقة ديوان العائلة (1200×750 PNG) على الخادم عبر `@napi-rs/canvas`:
 * يرسم لوحة تراثية مزخرفة تحمل اسم العائلة الكامل بالخط العربي («ديوان آل ...»)
 * والبلدة والمحافظة بأربع لوحات ألوان تتنوّع بين العائلات. خالٍ من الإيموجي حتى
 * يخرج سليماً في بيئة Alpine Linux بلا مربعات ناقصة، ويدعم `og:image` في
 * صفحات المشاركة `/d/:id` وكذلك العرض المباشر على الويب والموبايل.
 */

const path = require('path');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
const { wrapLines } = require('./shareCard.service');

const WIDTH = 1200;
const HEIGHT = 750;
const MAX_CACHE_ENTRIES = 80;

const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
const AMIRI_BOLD = 'Diwan Amiri Bold';
const AMIRI_REG = 'Diwan Amiri Reg';
const CAIRO_BOLD = 'Diwan Cairo Bold';
const CAIRO_REG = 'Diwan Cairo Reg';

GlobalFonts.registerFromPath(path.join(FONT_DIR, 'Amiri-Bold.ttf'), AMIRI_BOLD);
GlobalFonts.registerFromPath(path.join(FONT_DIR, 'Amiri-Regular.ttf'), AMIRI_REG);
GlobalFonts.registerFromPath(path.join(FONT_DIR, 'Cairo-Bold.ttf'), CAIRO_BOLD);
GlobalFonts.registerFromPath(path.join(FONT_DIR, 'Cairo-Regular.ttf'), CAIRO_REG);

const DIWAN_CARD_PALETTES = [
  {
    key: 'navy',
    name: 'كحلي ملكي',
    bgTop: '#081526',
    bgBottom: '#163250',
    glow: 'rgba(56, 114, 173, 0.34)',
    gold: '#D4AF37',
    goldLight: '#F7DF8E',
    goldFaint: 'rgba(212, 175, 55, 0.14)',
    textSub: '#DCE6F2'
  },
  {
    key: 'emerald',
    name: 'زمردي تراثي',
    bgTop: '#06211A',
    bgBottom: '#114437',
    glow: 'rgba(34, 128, 102, 0.32)',
    gold: '#D4AF37',
    goldLight: '#F7DF8E',
    goldFaint: 'rgba(212, 175, 55, 0.14)',
    textSub: '#DDF0EA'
  },
  {
    key: 'burgundy',
    name: 'عنابي ملكي',
    bgTop: '#240913',
    bgBottom: '#4E1529',
    glow: 'rgba(145, 42, 78, 0.32)',
    gold: '#D9B44A',
    goldLight: '#F9E39A',
    goldFaint: 'rgba(217, 180, 74, 0.14)',
    textSub: '#F3DFE6'
  },
  {
    key: 'coffee',
    name: 'قهوة عربية',
    bgTop: '#1F130B',
    bgBottom: '#432A19',
    glow: 'rgba(130, 82, 46, 0.34)',
    gold: '#DCB44A',
    goldLight: '#FAE49B',
    goldFaint: 'rgba(220, 180, 74, 0.15)',
    textSub: '#EFE2D6'
  }
];

const cardCache = new Map();

function drawCornerRosette(ctx, cx, cy, r, gold, light) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = gold;
  ctx.strokeStyle = light;
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 2; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    ctx.strokeRect(-r * 0.68, -r * 0.68, r * 1.36, r * 1.36);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawLatticeBackground(ctx, palette) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 232, 165, 0.055)';
  ctx.lineWidth = 1.2;
  const step = 76;
  for (let x = -step; x <= WIDTH + step; x += step) {
    for (let y = -step; y <= HEIGHT + step; y += step) {
      ctx.beginPath();
      ctx.moveTo(x, y - step * 0.5);
      ctx.lineTo(x + step * 0.5, y);
      ctx.lineTo(x, y + step * 0.5);
      ctx.lineTo(x - step * 0.5, y);
      ctx.closePath();
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawPointedArch(ctx, palette) {
  ctx.save();
  const cx = WIDTH / 2;
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.36)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(145, 625);
  ctx.lineTo(145, 250);
  ctx.quadraticCurveTo(145, 130, cx, 98);
  ctx.quadraticCurveTo(WIDTH - 145, 130, WIDTH - 145, 250);
  ctx.lineTo(WIDTH - 145, 625);
  ctx.stroke();

  // قوس داخلي أنعم مع تاج معيني علوي
  ctx.strokeStyle = 'rgba(247, 223, 142, 0.20)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(165, 610);
  ctx.lineTo(165, 256);
  ctx.quadraticCurveTo(165, 148, cx, 118);
  ctx.quadraticCurveTo(WIDTH - 165, 148, WIDTH - 165, 256);
  ctx.lineTo(WIDTH - 165, 610);
  ctx.stroke();

  ctx.fillStyle = palette.goldLight;
  ctx.beginPath();
  ctx.moveTo(cx, 80);
  ctx.lineTo(cx + 12, 98);
  ctx.lineTo(cx, 116);
  ctx.lineTo(cx - 12, 98);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

async function renderDiwanCard(diwan) {
  const palette = DIWAN_CARD_PALETTES[Math.abs(Number(diwan?.id) || 0) % DIWAN_CARD_PALETTES.length];
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');

  // خلفية متدرّجة مع توهّج مركزي ونقش شبكي لطيف
  const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  bg.addColorStop(0, palette.bgTop);
  bg.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const radial = ctx.createRadialGradient(WIDTH / 2, HEIGHT * 0.45, 40, WIDTH / 2, HEIGHT * 0.45, 520);
  radial.addColorStop(0, palette.glow);
  radial.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  drawLatticeBackground(ctx, palette);

  // إطارات ذهبية مزدوجة وزخارف زوايا
  ctx.strokeStyle = palette.gold;
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 32, WIDTH - 64, HEIGHT - 64);

  ctx.strokeStyle = 'rgba(247, 223, 142, 0.48)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(46, 46, WIDTH - 92, HEIGHT - 92);

  drawCornerRosette(ctx, 56, 56, 22, palette.gold, palette.goldLight);
  drawCornerRosette(ctx, WIDTH - 56, 56, 22, palette.gold, palette.goldLight);
  drawCornerRosette(ctx, 56, HEIGHT - 56, 22, palette.gold, palette.goldLight);
  drawCornerRosette(ctx, WIDTH - 56, HEIGHT - 56, 22, palette.gold, palette.goldLight);

  drawPointedArch(ctx, palette);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = 'rtl';

  // شارة علوية: ديوان العائلة
  ctx.fillStyle = palette.goldFaint;
  drawRoundedRectPath(ctx, WIDTH / 2 - 125, 168, 250, 46, 23);
  ctx.fill();
  ctx.strokeStyle = palette.gold;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.font = `700 24px "${CAIRO_BOLD}"`;
  ctx.fillStyle = palette.goldLight;
  ctx.fillText('ديوان العائلة', WIDTH / 2, 191);

  // اسم الديوان الكامل بالخط العربي الفخم في قلب الصورة
  const titleText = String(diwan?.name || 'ديوان العائلة').trim();
  let fontSize = 86;
  let lines = [titleText];
  for (const candidate of [86, 72, 60, 50]) {
    ctx.font = `700 ${candidate}px "${AMIRI_BOLD}"`;
    const wrapped = wrapLines(ctx, titleText, 820, 2);
    const fitsWidth = wrapped.every(line => ctx.measureText(line).width <= 820);
    fontSize = candidate;
    lines = wrapped;
    if (fitsWidth && wrapped.length <= 2) break;
  }

  ctx.font = `700 ${fontSize}px "${AMIRI_BOLD}"`;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = palette.goldLight;

  const lineGap = Math.round(fontSize * 1.18);
  const startY = lines.length === 1 ? 355 : 355 - lineGap / 2;
  lines.forEach((line, idx) => {
    ctx.fillText(line, WIDTH / 2, startY + idx * lineGap);
  });
  ctx.restore();

  // فاصل ذهبي بمعين في المنتصف
  const divY = lines.length === 1 ? 452 : 478;
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(WIDTH / 2 - 180, divY);
  ctx.lineTo(WIDTH / 2 - 22, divY);
  ctx.moveTo(WIDTH / 2 + 22, divY);
  ctx.lineTo(WIDTH / 2 + 180, divY);
  ctx.stroke();

  ctx.fillStyle = palette.gold;
  ctx.beginPath();
  ctx.moveTo(WIDTH / 2, divY - 10);
  ctx.lineTo(WIDTH / 2 + 10, divY);
  ctx.lineTo(WIDTH / 2, divY + 10);
  ctx.lineTo(WIDTH / 2 - 10, divY);
  ctx.closePath();
  ctx.fill();

  // سطر البلدة والمحافظة
  const placeText = [diwan?.town, diwan?.region_name].filter(Boolean).join(' · ');
  if (placeText) {
    ctx.font = `700 30px "${CAIRO_BOLD}"`;
    ctx.fillStyle = palette.textSub;
    ctx.fillText(placeText, WIDTH / 2, divY + 56);
  }

  // توقيع المنصة في الأسفل
  ctx.font = `400 22px "${CAIRO_REG}"`;
  ctx.fillStyle = 'rgba(247, 223, 142, 0.78)';
  ctx.fillText('منصة أعراسنا — أفراح ومناسبات وتجمّع العائلة', WIDTH / 2, 650);

  return canvas.toBuffer('image/png');
}

async function getOrRenderDiwanCard(diwan) {
  if (!diwan) return null;
  const key = [
    diwan.id,
    diwan.name || '',
    diwan.town || '',
    diwan.region_name || '',
    diwan.updated_at ? String(diwan.updated_at) : ''
  ].join('|');

  if (cardCache.has(key)) {
    const hit = cardCache.get(key);
    cardCache.delete(key);
    cardCache.set(key, hit);
    return hit;
  }

  const png = await renderDiwanCard(diwan);
  if (cardCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cardCache.keys().next().value;
    if (oldestKey !== undefined) cardCache.delete(oldestKey);
  }
  cardCache.set(key, png);
  return png;
}

module.exports = {
  WIDTH,
  HEIGHT,
  DIWAN_CARD_PALETTES,
  renderDiwanCard,
  getOrRenderDiwanCard
};
