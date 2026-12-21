let adminToken = localStorage.getItem('negev_admin_token') || null;
let allAdminEvents = [];
let currentFilterStatus = 'all';
let searchKeyword = '';
let allOccasionTypes = [];
let editingOccasionTypeId = null;
// الرسائل الجاهزة (تذكرة #170): نوعها المفتوح الآن، ورسائله كما جلبها
// GET /api/admin/occasion-types/:id/messages، ورسالة قيد التعديل إن وُجدت.
let occasionTypeMessagesTypeId = null;
let occasionTypeMessagesCache = [];
let editingOccasionTypeMessageId = null;
let adminStoriesCache = [];
let adminStoriesOrderMode = 'random';
let storyStudioPreviewReady = false;
let adminAlbumsEventId = null;
let adminAlbumListCache = [];
let adminAlbumsEventChoices = []; // خيارات منتقي «ألبومات الأعراس» بعد فلتر النوع — يبنيها initAdminAlbumsTab
let adminAlbumCurrent = null;
let adminAlbumPhotoCache = [];
let adminPhotoTagsStatus = 'pending';
let adminPhotoTagCounts = { pending: 0, approved: 0, rejected: 0 };
let adminPhotoReportsStatus = 'open';
let allServiceProviders = [];
let allPublicCategories = [];
let editingProviderId = null;
// صفحة المزوّد الغنية (#184): المزوّد المعروض في نموذج التعديل الآن، ومجموعاته
// الثلاث كما وصلت من الخادم — تُعاد من كل استجابة تحرير، فلا نسخة محلية تُدار.
let currentProviderPageId = null;
let currentProviderCollections = { gallery: [], offers: [], products: [] };
let allVillages = [];
let editingVillageId = null;
// محافظة القرى المعروضة الآن (تذكرة #128) — القائمة تعرض قرى محافظة واحدة فقط.
let selectedVillageRegionId = null;
let adminTownRegions = []; // من GET /api/admin/towns — المحافظات وبلداتها كاملة، معطَّلها أيضاً (سوبر أدمن)
let editingTownId = null;
let adminEventsTownFilter = ''; // مطابقة حرفية للبلدة — «عرض المناسبات بلا بلدة» لا البحث النصّي (includes)
let allServiceCategories = [];
let editingServiceCategoryId = null;
let allAdminsWithTowns = [];
let allAdminUsers = [];
let adminUserSearchKeyword = '';
let myAdminTowns = [];
let allPrivacyRequests = [];
let allAnalyticsCounts = [];
let analyticsEventCatalog = []; // من GET /api/privacy/notice — {key, label, count_only}، لا نسخة محلية (privacyNotice.js يملك هذه القائمة عمداً)
let analyticsRetentionDays = null; // نفس المصدر — لا رقم ثابت بالكود
let analyticsSelectedUserId = null;
let analyticsSelectedUserLabel = '';
let analyticsUserLogPage = 1;
let analyticsCurrentPeriod = 'all';
let analyticsOverviewData = null;
let allAnalyticsDevices = [];
let analyticsDevicesPage = 1;
let analyticsDevicesType = 'all';
let analyticsDevicesSearch = '';
let analyticsDeviceSearchTimeout = null;
let analyticsSelectedDeviceId = null;
let analyticsSelectedIsDevice = false;

// حالة نموذج تعديل المناسبة (#43) — النموذج نفسه يُبنى ديناميكياً في JS (لا لمس
// لـadmin.html هنا)، فحالته تعيش هنا مع بقية حالة اللوحة.
let editingEventId = null;
let editingEventOriginal = null; // القيم الأصلية للمقارنة عند الحفظ — إرسال الفرق فقط (قيد ٤)
let allTownVillages = []; // من GET /api/towns، لا GET /api/admin/villages (قيد ٣ — الأخير 403 لأدمن محلي)
let townsFetchPromise = null;

// حالة نموذج «نشر مناسبة معتمدة فوراً» (إصلاح عطل الإنتاج: كان نموذج عرس ثابتاً
// بلا occasion_type_id ولا honorees[]) — يُبنى من نوع المناسبة المختار، بنفس
// طريقة web/app.js لكن بمعرّفات ولوحة حقول خاصة به (لا خريطة ولا محرِّر قص هنا).
let directAddOccasionTypes = [];
let selectedDirectAddType = null;

// قائمة البلدات الاحتياطية — تُستخدم فقط في حال تعذر الاتصال بالخادم،
// لضمان عدم ظهور قوائم منسدلة فارغة للأدمن إن فشل GET /api/towns (story 46).
// تُستبدل تلقائياً بالقائمة الحية المجلوبة من الخادم فور نجاح الطلب، وهي
// مجرد احتياط أوفلاين يصبح قديماً بصمت إذا تغيّرت TOWNS في constants.js.
const FALLBACK_TOWNS = [
  'رهط', 'حورة', 'تل السبع', 'كسيفة', 'شقيب السلام', 'اللقية', 'عرعرة النقب', 'القرى والتجمعات'
];
let TOWNS = [...FALLBACK_TOWNS];
// المحافظات من GET /api/towns (`regions`) — اسم المحافظة نفسه بلدة صالحة للمناسبة
// تعني «بلا بلدة محدّدة». لا احتياط أوفلاين: بلا الخادم لا تُعرض كخيار إضافي فقط.
let REGIONS = [];
// هل اختار الأدمن محافظة النشر المباشر بنفسه؟ الافتراضية (محافظة بلداته) تُحسب
// من `GET /api/admin/me`، وقد تصل بعد بناء النموذج — فإعادة الحساب لا تدهس
// اختياراً وقع فعلاً، والاختيار اليدوي يعلو على الافتراضي دائماً.
let dirRegionTouchedByUser = false;

/** أسماء المحافظات التي ليست بلدة في TOWNS — تُعرض بعد البلدات في كل منتقٍ. */
function regionTownNames() {
  return REGIONS.map(r => r && r.name).filter(name => name && !TOWNS.includes(name));
}

/**
 * خيارات منتقي البلدة في اللوحة: البلدات، ثم المحافظات «بلا بلدة محدّدة»، ثم
 * البلدة الحالية إن لم تكن في أيٍّ منهما (بلدة عُطِّلت أو قيمة قديمة) — كي لا
 * يُرسَل الحفظ بلدةً غير التي عليها المناسبة بصمت.
 */
function townSelectOptionsHtml(currentVal) {
  const regions = regionTownNames();
  let html = TOWNS.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
  html += regions.map(name => `<option value="${escapeHtml(name)}">${escapeHtml(name)} — بلا بلدة محدّدة</option>`).join('');
  if (currentVal && !TOWNS.includes(currentVal) && !regions.includes(currentVal)) {
    html += `<option value="${escapeHtml(currentVal)}">${escapeHtml(currentVal)}</option>`;
  }
  return html;
}

/** محافظة بالمعرّف من REGIONS (النشطة وحدها — GET /api/towns لا يحمل غيرها)، أو null. */
function regionById(regionId) {
  const id = Number(regionId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return REGIONS.find(region => Number(region.id) === id) || null;
}

/**
 * خيارات منتقي البلدة لمحافظة واحدة: بلداتها بترتيب الخادم، ثم اسمها هي
 * «بلا بلدة محدّدة». بلا محافظة معروفة (GET /api/towns فشل أو محافظة لم تبق
 * قائمة) يعود إلى القائمة الكاملة: منتقٍ فارغ أسوأ من قائمة غير معزولة.
 * وبلدة حالية خارج القائمة تُضاف مختارةً — بلدة عُطِّلت أو مناسبة قديمة أو
 * مسودّة — كي لا يُرسَل الحفظ بلدةً غير التي عليها المناسبة بصمت.
 *
 * و«القرى والتجمعات» ليست مكاناً: صفّها مسجَّل تحت محافظة واحدة للعرض، وكل
 * قرى المنصة تحته، فتُلحَق بكل محافظة لا تسجّلها — وإلا لم يستطع أدمن تلك
 * المحافظة نشر مناسبة قروية أصلاً. ولا تُكرَّر حين تسجّلها محافظتها.
 */
function regionTownOptionsHtml(regionId, currentVal) {
  const region = regionById(regionId);
  const towns = region && Array.isArray(region.towns) && region.towns.length ? region.towns : null;
  if (!towns) return townSelectOptionsHtml(currentVal);
  const catchAll = TOWNS.includes(VILLAGES_TOWN) && !towns.includes(VILLAGES_TOWN) ? [VILLAGES_TOWN] : [];
  const names = [...towns, ...catchAll];
  let html = names.map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join('');
  html += `<option value="${escapeHtml(region.name)}">${escapeHtml(region.name)} — بلا بلدة محدّدة</option>`;
  if (currentVal && currentVal !== region.name && !names.includes(currentVal)) {
    html += `<option value="${escapeHtml(currentVal)}">${escapeHtml(currentVal)}</option>`;
  }
  return html;
}

/**
 * قرى محافظة واحدة من GET /api/towns: صفوف المحافظة وحدها حين تحمل كل الصفوف
 * حقل `region_id`، وإلا القرى كلها (خادم أقدم أو قائمة احتياطية) — منتقٍ فارغ
 * أسوأ من قائمة غير معزولة. القاعدة واحدة في منتقيَي النشر المباشر وتعديل
 * المناسبة، فلا تختلط قرى محافظتين في منتقٍ واحد ولا تتباعد القاعدتان.
 */
function villagesForRegion(regionId) {
  if (regionId === null || !allTownVillages.length) return allTownVillages;
  const villagesHaveRegion = allTownVillages.every(v => v.region_id !== undefined && v.region_id !== null);
  return villagesHaveRegion ? allTownVillages.filter(v => Number(v.region_id) === regionId) : allTownVillages;
}

/** قرى منتقي القرية في النشر المباشر — تقرأ محافظة #dirRegion وتترك القاعدة لـvillagesForRegion. */
function dirVillageList() {
  const regionSelect = document.getElementById('dirRegion');
  const regionId = regionSelect && regionSelect.value ? Number(regionSelect.value) : null;
  return villagesForRegion(regionId);
}

/** قرى منتقي القرية في نموذج تعديل المناسبة — تقرأ محافظة #evtRegion بنفس القاعدة. */
function evtVillageList() {
  const regionSelect = document.getElementById('evtRegion');
  const regionId = regionSelect && regionSelect.value ? Number(regionSelect.value) : null;
  return villagesForRegion(regionId);
}


// أيقونات جاهزة لحقلَي «الأيقونة» — نوع المناسبة وفئة الخدمة. الحقل في الحالتين
// إيموجي يُرسَم كنصّ حرفي بجانب الاسم في العميلين (web/app.js و
// mobile/lib/screens/services_screen.dart)، لا صنف Font Awesome، ولذلك لا يمكن
// استبداله بقائمة أصناف. لكن حقلاً نصّياً حرّاً يطلب إيموجي يفترض أن الأدمن يعرف
// اختصار نظامه لفتح لوحة الإيموجي — وهو ما لا يعرفه، بحقّ. هذه لوحة اختصار فقط:
// الحقل يبقى حرّاً والخادم يقبل أي إيموجي كما كان (services.routes.js).
const OCCASION_TYPE_ICONS = ['💍', '🕊️', '💐', '🎓', '🕋', '👶', '🏠', '🤝', '📿', '🎉', '🌙', '🎊'];
const SERVICE_CATEGORY_ICONS = [
  '📷', '🎥', '🏛️', '🎪', '👨‍🍳', '🍽️', '🥩', '🍰', '🍬', '☕', '🎤', '🔊',
  '💡', '🎀', '💐', '🪑', '🚌', '👗', '🤵', '💄', '💈', '💍', '🎁', '🖨️',
  '🎆', '⚡', '🧹'
];

/**
 * يبني لوحة الأيقونات تحت حقل نصّي، ويُبرز ما يطابق قيمته الحالية.
 * تُستدعى عند فتح النموذج بعد ضبط قيمة الحقل، لا قبلها.
 */
function renderIconPicker(containerId, inputId, icons) {
  const container = document.getElementById(containerId);
  const input = document.getElementById(inputId);
  if (!container || !input) return;
  const current = input.value.trim();
  container.innerHTML = icons.map(icon => `
    <button type="button" class="icon-choice${icon === current ? ' active' : ''}"
      onclick="pickIcon('${containerId}', '${inputId}', '${icon}')">${icon}</button>
  `).join('');
}

/** يضع الأيقونة المضغوطة في الحقل وينقل الإبراز إليها. */
function pickIcon(containerId, inputId, icon) {
  const input = document.getElementById(inputId);
  const container = document.getElementById(containerId);
  if (!input || !container) return;
  input.value = icon;
  container.querySelectorAll('.icon-choice').forEach(button => {
    button.classList.toggle('active', button.textContent.trim() === icon);
  });
}

// مرآة لـ VILLAGES_TOWN في server/src/constants.js — البلدة الوحيدة التي تقبل village_id.
const VILLAGES_TOWN = 'القرى والتجمعات';

// مرآة لـ CRITICAL_AMENDMENT_FIELDS في server/src/services/events.service.js —
// تعديل أيّ منها على مناسبة معتمدة يعيدها إلى pending (قيد ١). تُستخدم هنا
// فقط لتحذير المستخدم قبل الحفظ وتمييز الحقول بصرياً؛ التصنيف الحقيقي يبقى
// من الخادم دائماً (result.amendment في الاستجابة).
const CRITICAL_AMENDMENT_FIELDS = ['event_date', 'event_end_date', 'town', 'village_id', 'requested_village_name', 'location_name', 'latitude', 'longitude'];

/** الدور المخزَّن محلياً — ادّعاء العميل، يُتحقّق منه فعلياً في كل 403 يرجعه الخادم (نفس منطق fetchOccasionTypes القائم). */
function currentAdminRole() {
  return localStorage.getItem('negev_admin_role') || '';
}
function isSuperAdminRole() {
  return currentAdminRole() === 'super_admin';
}

// مرآة لـ server/src/constants.js — لا وحدة مشتركة بين web/ والخادم، فالمفردات
// تُنسخ هنا حرفياً (#20 خطوة 16).
const OCCASION_FIELDS = [
  { key: 'honorees', label: 'أصحاب المناسبة', core: true },
  { key: 'title', label: 'العنوان', core: false },
  { key: 'family_clan', label: 'العائلة/العشيرة', core: false },
  { key: 'town', label: 'البلدة', core: true },
  { key: 'location_name', label: 'المكان', core: false },
  { key: 'secondary_location_name', label: 'مكان إضافي', core: false },
  { key: 'event_date', label: 'تاريخ المناسبة', core: true },
  { key: 'event_end_date', label: 'تاريخ الانتهاء', core: false },
  { key: 'youth_party_date', label: 'سهرة الشباب', core: false },
  { key: 'extra_days', label: 'أيام إضافية', core: false },
  { key: 'dinner_time', label: 'وقت العشاء', core: false },
  { key: 'poster_url', label: 'صورة الملصق', core: false },
  { key: 'audio_url', label: 'الملف الصوتي', core: false },
  { key: 'audio_title', label: 'عنوان المقطع الصوتي', core: false },
  { key: 'host_phone', label: 'رقم التواصل', core: false },
  // غيابهما هنا كان يمحوهما من النوع عند كل حفظ: محرّر الحقول يرسل هذه
  // القائمة وحدها، والخادم يستبدل حقول النوع كلها بما يصله.
  { key: 'artist_name', label: 'الفنان', core: false },
  { key: 'artist_image_url', label: 'صورة الفنان', core: false }
];

// مرآة لـ PRIVACY_REQUEST_TYPES و PRIVACY_REQUEST_DEADLINE_DAYS في
// server/src/constants.js — لا وحدة مشتركة بين web/ والخادم، نفس نمط نسخ
// TOWNS وOCCASION_FIELDS أعلاه.
const PRIVACY_REQUEST_TYPE_LABELS = { access: 'اطّلاع', erasure: 'محو' };
const PRIVACY_REQUEST_DEADLINE_DAYS = 30;

const REACTION_TYPES_LABELS = {
  coffee: '☕ قهوة',
  horse: '🐎 خيل',
  fireworks: '🎆 ألعاب نارية',
  rose: '🌹 وردة',
  hand: '🤝 مصافحة'
};

document.addEventListener('DOMContentLoaded', () => {
  if (adminToken) {
    showDashboard();
    checkAdminSessionExpiry();
  } else {
    showLogin();
  }
});

function safeAtob(str) {
  if (typeof atob === 'function') return atob(str);
  if (typeof Buffer !== 'undefined') return Buffer.from(str, 'base64').toString('binary');
  return '';
}

function parseJwtPayload(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4 !== 0) {
      b64 += '=';
    }
    let jsonStr = '';
    try {
      jsonStr = decodeURIComponent(
        safeAtob(b64)
          .split('')
          .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
          .join('')
      );
    } catch (_) {
      jsonStr = safeAtob(b64);
    }
    return JSON.parse(jsonStr);
  } catch (e) {
    return null;
  }
}

function getAdminSessionRemainingSeconds(token) {
  try {
    let t = token !== undefined ? token : adminToken;
    if (!t && typeof localStorage !== 'undefined') {
      t = localStorage.getItem('negev_admin_token');
    }
    const payload = parseJwtPayload(t);
    if (!payload || typeof payload.exp !== 'number') return null;
    return payload.exp - Math.floor(Date.now() / 1000);
  } catch (e) {
    return null;
  }
}

let adminSessionWarned = false;
let adminSessionCheckInterval = null;

function showAdminSessionWarning() {
  if (adminSessionWarned) return;
  adminSessionWarned = true;
  const banner = document.getElementById('adminSessionWarning');
  if (banner) banner.style.display = 'flex';
}

function hideAdminSessionWarning() {
  const banner = document.getElementById('adminSessionWarning');
  if (banner) banner.style.display = 'none';
}

/*
 * تُستدعى من مسارين: مؤقّت الجلسة كل ٣٠ ثانية، و401 من `adminFetch` (وقد يرجع
 * عدة 401 معاً من `Promise.all` في `loadAdminDashboard`). و`openAdminReauthModal`
 * تُفرغ حقل الرمز عند كل فتح — فبلا هذا الحارس يُمسح ما يكتبه الأدمن تحته كل
 * ٣٠ ثانية، وهو بالضبط ما تمنعه القصة 57.
 */
function handleAdminSessionExpired() {
  const modal = document.getElementById('adminReauthModal');
  if (modal && modal.style.display === 'flex') return;
  hideAdminSessionWarning();
  openAdminReauthModal();
}

function checkAdminSessionExpiry() {
  if (!adminToken && typeof localStorage !== 'undefined') {
    adminToken = localStorage.getItem('negev_admin_token');
  }
  const remaining = getAdminSessionRemainingSeconds();
  if (remaining == null) return;
  if (remaining <= 0) {
    handleAdminSessionExpired();
  } else if (remaining <= 15 * 60) {
    showAdminSessionWarning();
  } else {
    hideAdminSessionWarning();
    adminSessionWarned = false;
  }
}

function startAdminSessionWatch() {
  checkAdminSessionExpiry();
  if (!adminSessionCheckInterval && typeof setInterval === 'function') {
    adminSessionCheckInterval = setInterval(checkAdminSessionExpiry, 30000);
  }
}

function stopAdminSessionWatch() {
  if (adminSessionCheckInterval && typeof clearInterval === 'function') {
    clearInterval(adminSessionCheckInterval);
    adminSessionCheckInterval = null;
  }
}

function openAdminReauthModal() {
  const modal = document.getElementById('adminReauthModal');
  const pinInput = document.getElementById('adminReauthPin');
  const errEl = document.getElementById('adminReauthError');
  if (errEl) { errEl.textContent = ''; errEl.style.display = 'none'; }
  if (pinInput) pinInput.value = '';
  if (modal) modal.style.display = 'flex';
  if (pinInput && typeof pinInput.focus === 'function') {
    setTimeout(() => { try { pinInput.focus(); } catch (_) {} }, 50);
  }
}

function closeAdminReauthModal() {
  const modal = document.getElementById('adminReauthModal');
  const pinInput = document.getElementById('adminReauthPin');
  if (pinInput) pinInput.value = '';
  if (modal) modal.style.display = 'none';
}

async function handleAdminReauth(e) {
  if (e && typeof e.preventDefault === 'function') e.preventDefault();
  const pinInput = document.getElementById('adminReauthPin');
  const pin = pinInput ? pinInput.value.trim() : '';
  if (!pin) return;

  const btn = document.getElementById('adminReauthBtn');
  const errEl = document.getElementById('adminReauthError');
  if (errEl) { errEl.textContent = ''; errEl.style.display = 'none'; }

  let phone = '';
  try {
    const payload = parseJwtPayload(adminToken);
    if (payload && payload.phone_number) {
      phone = payload.phone_number;
    }
  } catch (_) {}
  if (!phone) {
    const phoneEl = document.getElementById('adminPhone');
    if (phoneEl && phoneEl.value.trim()) {
      phone = phoneEl.value.trim();
    }
  }

  if (btn) {
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري التجديد...';
    btn.disabled = true;
  }

  try {
    const bodyPayload = { pin_code: pin };
    if (phone) bodyPayload.phone_number = phone;

    const res = await apiFetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload)
    });
    const data = await res.json();

    if (data.success) {
      adminToken = data.token;
      try {
        localStorage.setItem('negev_admin_token', adminToken);
        if (data.user && data.user.role) {
          localStorage.setItem('negev_admin_role', data.user.role);
        }
      } catch (err) {}
      adminSessionWarned = false;
      hideAdminSessionWarning();
      closeAdminReauthModal();
    } else {
      if (errEl) {
        errEl.textContent = data.message || 'رمز الدخول غير صحيح';
        errEl.style.display = 'block';
      }
    }
  } catch (err) {
    if (errEl) {
      errEl.textContent = 'تعذر الاتصال بالخادم';
      errEl.style.display = 'block';
    }
  } finally {
    // PIN IS NEVER STORED ANYWHERE
    if (pinInput) pinInput.value = '';
    if (btn) {
      btn.innerHTML = '<i class="fa-solid fa-key"></i> تجديد الجلسة';
      btn.disabled = false;
    }
  }
}

function clearAllAdminDrafts() {
  try {
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('negev_draft_')) {
        toRemove.push(key);
      }
    }
    toRemove.forEach(k => {
      try { localStorage.removeItem(k); } catch (_) {}
    });
  } catch (e) {}
}

let dirDraftDebounceTimer = null;

function collectDirectAddFormDraft() {
  const form = document.getElementById('adminDirectAddForm');
  if (!form) return null;
  const occasionTypeSelect = document.getElementById('dirOccasionType');
  const occasionTypeId = occasionTypeSelect ? occasionTypeSelect.value : (selectedDirectAddType?.id || null);

  const values = {};
  const inputs = form.querySelectorAll('input, select, textarea');
  let hasAnyText = false;
  let hadFiles = false;

  inputs.forEach(el => {
    if (!el.id || el.type === 'submit' || el.type === 'button' || el.type === 'password') return;
    if (el.closest && el.closest('#dirHonoreesList')) return;
    if (el.closest && el.closest('#dirExtraDaysList')) return;
    if (el.type === 'file') {
      if (el.files && el.files.length > 0) hadFiles = true;
      return;
    }
    const val = el.value;
    if (val !== undefined && val !== null && val !== '') {
      values[el.id] = val;
      // التاريخ والبلدة والمحافظة وحدها تُملأ تلقائياً عند فتح النموذج، فوجود
      // قيمة فيها لا يعني مسودّة. وقت العشاء لم يعد كذلك — صار كتابة المستخدم وحده.
      if (el.id !== 'dirEventDate' && el.id !== 'dirTown' && el.id !== 'dirRegion') {
        hasAnyText = true;
      }
    }
  });

  const honorees = collectHonorees('dirHonoreesList');
  if (honorees.length > 0 && (honorees[0].name || honorees[0].role)) {
    hasAnyText = true;
  }

  const extraDays = collectEventDays('dirExtraDaysList');
  if (extraDays.length > 0) {
    hasAnyText = true;
  }

  if (!hasAnyText && !hadFiles) return null;

  return {
    occasion_type_id: occasionTypeId,
    values,
    honorees,
    extra_days: extraDays,
    hadFiles,
    updated_at: Date.now()
  };
}

function saveDirectAddDraft() {
  clearTimeout(dirDraftDebounceTimer);
  dirDraftDebounceTimer = setTimeout(() => {
    try {
      const draft = collectDirectAddFormDraft();
      if (draft) {
        localStorage.setItem('negev_draft_direct_add', JSON.stringify(draft));
      }
    } catch (e) {}
  }, 500);
}

function checkDirectAddDraft() {
  try {
    const raw = localStorage.getItem('negev_draft_direct_add');
    if (!raw) return;
    const draft = JSON.parse(raw);
    if (!draft || !draft.updated_at) return;
    if (Date.now() - draft.updated_at > 24 * 60 * 60 * 1000) {
      localStorage.removeItem('negev_draft_direct_add');
      return;
    }
    const notice = document.getElementById('dirDraftNotice');
    if (notice) notice.style.display = 'flex';
  } catch (e) {}
}

function discardDirectAddDraft() {
  try {
    localStorage.removeItem('negev_draft_direct_add');
  } catch (e) {}
  const notice = document.getElementById('dirDraftNotice');
  if (notice) notice.style.display = 'none';
  const fileNotice = document.getElementById('dirDraftFileNotice');
  if (fileNotice) fileNotice.style.display = 'none';
}

/**
 * يسترجع محافظة مسودّة النشر المباشر: محافظة لم تبق نشطة (لم تعد في REGIONS)
 * تعود إلى الافتراضية، فلا تُختار قيمة لا يملكها المنتقي ويبقى #dirTown فارغاً.
 */
function applyDraftDirRegion(draftRegionId) {
  const select = document.getElementById('dirRegion');
  if (!select) return;
  if (!select.options.length) populateDirRegionSelect();
  const region = regionById(draftRegionId);
  const regionId = region ? Number(region.id) : defaultDirRegionId();
  // قيمة المسودّة اختيار وقع فعلاً — لا يُدهَس بالافتراضي بعد اليوم.
  dirRegionTouchedByUser = true;
  select.value = regionId !== null ? String(regionId) : '';
}

function applyDirectAddDraft() {
  try {
    const raw = localStorage.getItem('negev_draft_direct_add');
    if (!raw) return;
    const draft = JSON.parse(raw);
    if (!draft) return;

    if (draft.occasion_type_id && directAddOccasionTypes && directAddOccasionTypes.length > 0) {
      const type = directAddOccasionTypes.find(t => String(t.id) === String(draft.occasion_type_id));
      if (type) {
        const select = document.getElementById('dirOccasionType');
        if (select && select.value !== String(type.id)) {
          select.value = String(type.id);
          renderDirectAddFields(type);
        }
      }
    }

    if (draft.values) {
      // المحافظة والبلدة أولاً وقبل بقية الحقول: قائمة #dirTown تُبنى من بلدات
      // المحافظة، ومسودّة محافظة عُطِّلت تعود إلى الافتراضية بدل منتقٍ فارغ.
      applyDraftDirRegion(draft.values.dirRegion);
      populateDirTownSelect(draft.values.dirTown || '');
      Object.keys(draft.values).forEach(id => {
        if (id === 'dirRegion' || id === 'dirTown') return;
        const el = document.getElementById(id);
        if (el) {
          el.value = draft.values[id];
        }
      });
      handleDirTownChange();
      if (draft.values.dirVillage) {
        const vilEl = document.getElementById('dirVillage');
        if (vilEl) vilEl.value = draft.values.dirVillage;
      }
      syncRequestedVillageInput('dir');
    }

    if (Array.isArray(draft.honorees) && draft.honorees.length > 0) {
      const container = document.getElementById('dirHonoreesList');
      if (container) {
        container.innerHTML = '';
        draft.honorees.forEach(h => addHonoreeRow('dirHonoreesList', h.name, h.role));
      }
    }

    if (Array.isArray(draft.extra_days) && draft.extra_days.length > 0) {
      const container = document.getElementById('dirExtraDaysList');
      if (container) {
        container.innerHTML = '';
        draft.extra_days.forEach(day => addEventDayRow('dirExtraDaysList', day));
      }
    }

    if (draft.hadFiles) {
      const fileNotice = document.getElementById('dirDraftFileNotice');
      if (fileNotice) fileNotice.style.display = 'flex';
    }

    const notice = document.getElementById('dirDraftNotice');
    if (notice) notice.style.display = 'none';
  } catch (e) {}
}

// 1. Admin Authentication
async function handleAdminLogin(e) {
  e.preventDefault();
  const phone = document.getElementById('adminPhone').value.trim();
  const pin = document.getElementById('adminPin').value.trim();
  const btn = document.getElementById('adminLoginBtn');

  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري التحقق...';
  btn.disabled = true;

  try {
    const res = await apiFetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone_number: phone, pin_code: pin })
    });
    const data = await res.json();

    if (data.success) {
      adminToken = data.token;
      localStorage.setItem('negev_admin_token', adminToken);
      localStorage.setItem('negev_admin_role', (data.user && data.user.role) || '');
      showDashboard();
    } else {
      alert(data.message || 'رمز الدخول غير صحيح');
    }
  } catch (err) {
    alert('تعذر الاتصال بالخادم');
  } finally {
    btn.innerHTML = '<i class="fa-solid fa-shield-halved"></i> دخول مركز القيادة';
    btn.disabled = false;
  }
}

function handleAdminLogout() {
  clearAllAdminDrafts();
  stopAdminSessionWatch();
  hideAdminSessionWarning();
  closeAdminReauthModal();
  try {
    localStorage.removeItem('negev_admin_token');
    localStorage.removeItem('negev_admin_role');
  } catch (e) {}
  adminToken = null;
  showLogin();
}

function showLogin() {
  document.getElementById('adminLoginScreen').style.display = 'flex';
  document.getElementById('adminDashboardScreen').style.display = 'none';
}

function showDashboard() {
  if (!adminToken && typeof localStorage !== 'undefined') {
    adminToken = localStorage.getItem('negev_admin_token');
  }
  document.getElementById('adminLoginScreen').style.display = 'none';
  document.getElementById('adminDashboardScreen').style.display = 'block';

  applyRoleVisibility();
  loadAdminDashboard();
  startAdminSessionWatch();
}

/*
 * كل مسار خلف requireSuperAdmin (المستخدمون، الأشخاص، البث، الستوريات/أنواع
 * المناسبات، القرى، فئات الخدمات، الأدمن والبلدات) يُخفى تبويبه كلياً عن أدمن عادي — لا
 * يُعطَّل بل يغيب، لأن الزرّ المعطَّل تسريبٌ لـ403 إلى الواجهة (قاعدة اللوحة في
 * المواصفة). الدور المخزَّن ادّعاء محلي قد يكون قديماً؛ التحقق الحقيقي يبقى من
 * الخادم نفسه (403) في كل جلب — هذه الدالة تتحكم بالعرض الأولي فقط.
 */
function applyRoleVisibility() {
  const isSuperAdmin = isSuperAdminRole();
  const superAdminOnlyBtnIds = [
    'tabUsersBtn', 'tabOccasionTypesBtn', 'tabPeopleBtn',
    'tabVillagesBtn', 'tabTownsBtn', 'tabServiceCategoriesBtn', 'tabAdminsBtn',
    'tabPrivacyRequestsBtn', 'tabAnalyticsBtn', 'tabStoriesBtn', 'tabSettingsBtn'
  ];
  superAdminOnlyBtnIds.forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.style.display = isSuperAdmin ? 'flex' : 'none';
  });

  const broadcastBtn = document.getElementById('tabBroadcastBtn');
  if (broadcastBtn) broadcastBtn.style.display = 'flex';

  const usersCard = document.getElementById('usersStatCard');
  if (usersCard) usersCard.style.display = isSuperAdmin ? 'flex' : 'none';

  // إن كان التبويب النشِط الآن محجوباً عن هذا الدور (جلسة سوبر أدمن سابقة
  // ثم دخول أدمن محلي بنفس المتصفح)، ارجع لتبويب متاح للجميع.
  const activePane = document.querySelector('.admin-tab-pane.active-pane');
  const hiddenPaneIds = superAdminOnlyBtnIds.map(id => id.replace(/Btn$/, ''));
  if (!isSuperAdmin && activePane && hiddenPaneIds.includes(activePane.id)) {
    switchAdminTab('tabEvents');
  }
}

// 2. Load Dashboard Stats & Events
async function loadAdminDashboard() {
  const isSuperAdmin = isSuperAdminRole();

  const tasks = [
    fetchAdminIdentity(),
    fetchKPIStats(),
    fetchAdminEvents(),
    fetchAdminComments(),
    fetchPublicServiceCategories(),
    fetchAdminServiceProviders(),
    fetchTowns(),
    initDirectAddForm()
  ];
  if (isSuperAdmin) {
    tasks.push(
      fetchAdminUsers(), fetchOccasionTypes(), fetchAdminVillages(), fetchAdminTowns(),
      fetchAdminServiceCategories(), fetchAdminAdmins(), fetchAdminPrivacyRequests(),
      fetchAdminAnalyticsCounts(), fetchAdminAnalyticsOverview(), fetchAdminAnalyticsDevices(), fetchAdminSettings(), fetchLiveEpisodes(),
      fetchActivityLog()
    );
  }
  await Promise.all(tasks);
  renderScopeBanner();
  renderBroadcastComposer();
  await openEventFromUrl();
}

/*
 * بلدات الأدمن كما يقولها الخادم نفسه (`GET /api/admin/me`)، لا كما تُستنتج من
 * مناسباته. الاستنتاج كان يفوّت بلدة أُسنِدت للتوّ ولا مناسبة لها بعد — وهي حالة
 * الأدمن الجديد بالضبط، أي الشخص الذي تربكه لوحة فارغة أكثر من غيره (قصة 36).
 */
function deriveScopedTowns() {
  return myAdminTowns;
}

async function fetchAdminIdentity() {
  // مرّتان كان هذا النداء يسقط بصمت: مساره كان '/admin/me' بلا بادئة
  // '/api' التي يحملها كل نداء آخر في هذا الملف، و`adminFetch` تُرجع
  // `Response` لا جسمها — فكان `data.towns` دائماً `undefined` و`myAdminTowns`
  // دائماً فارغة، أي أنّ شريط النطاق يقول 'لا بلدات' لكل أدمن محلي منذ شحن
  // الميزة. الفشل صامت لأن الاستدعاء داخل `Promise.all` بلا فحص `res.ok`.
  try {
    const res = await adminFetch('/api/admin/me');
    const data = await res.json();
    myAdminTowns = Array.isArray(data.towns) ? data.towns : [];
  } catch (e) {
    console.error('admin identity error:', e);
    myAdminTowns = [];
  }
}

/** شريط «تدير: رهط · اللقية» — قصة 21. */
function renderScopeBanner() {
  const el = document.getElementById('adminScopeBanner');
  if (!el) return;

  if (isSuperAdminRole()) {
    el.style.display = 'flex';
    el.classList.remove('scope-banner-empty');
    el.innerHTML = '<i class="fa-solid fa-earth-africa"></i> صلاحية سوبر أدمن — تدير كل بلدات المنصة بلا استثناء';
    return;
  }

  const towns = deriveScopedTowns();
  el.style.display = 'flex';
  if (towns.length) {
    el.classList.remove('scope-banner-empty');
    el.innerHTML = `<i class="fa-solid fa-map-location-dot"></i> تدير: ${towns.map(escapeHtml).join(' · ')}`;
  } else {
    el.classList.add('scope-banner-empty');
    el.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> لا تدير أي بلدة بعد — لن ترى أي مناسبة أو مزوّد خدمات حتى يُسنِد السوبر أدمن بلدة لحسابك';
  }
}

async function fetchKPIStats() {
  try {
    const res = await adminFetch('/api/admin/stats');
    const data = await res.json();

    if (data.success) {
      document.getElementById('kpiPending').textContent = data.stats.pendingEvents;
      document.getElementById('kpiApproved').textContent = data.stats.approvedEvents;
      document.getElementById('kpiUsers').textContent = data.stats.totalUsers;
      document.getElementById('kpiComments').textContent = data.stats.totalCongrats;
      
      const badge = document.getElementById('pendingBadgeCount');
      if (badge) badge.textContent = data.stats.pendingEvents;
    }
  } catch (e) {
    console.error('KPI error:', e);
  }
}

async function fetchAdminEvents() {
  try {
    const res = await adminFetch('/api/admin/events');
    const data = await res.json();

    if (data.success) {
      allAdminEvents = data.events;
      renderAdminEvents();
    }
  } catch (e) {
    console.error('Fetch admin events error:', e);
  }
}

function renderAdminEvents() {
  const container = document.getElementById('adminEventsList');
  let filtered = [...allAdminEvents];

  if (currentFilterStatus !== 'all') {
    filtered = filtered.filter(e => e.status === currentFilterStatus);
  }

  if (adminEventsTownFilter) {
    filtered = filtered.filter(e => e.town === adminEventsTownFilter);
  }

  if (searchKeyword) {
    filtered = filtered.filter(e => 
      (e.groom_name && e.groom_name.includes(searchKeyword)) ||
      e.town.includes(searchKeyword) ||
      (e.family_clan && e.family_clan.includes(searchKeyword))
    );
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1/-1; padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-folder-open" style="font-size: 2.5rem; color: var(--gold-main); margin-bottom: 10px;"></i>
        <p>لا توجد مناسبات في هذا القسم حالياً</p>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.map(evt => {
    let statusLabel = 'قيد المراجعة 🟡';
    let statusClass = 'pending';
    if (evt.status === 'approved') {
      statusLabel = 'معتمدة ومنشورة 🟢';
      statusClass = 'approved';
    } else if (evt.status === 'rejected') {
      statusLabel = 'مرفوضة 🔴';
      statusClass = 'rejected';
    }

    return `
      <div class="admin-event-card status-${evt.status || 'pending'}">
        <div class="admin-card-top">
          <span class="admin-card-tags">
            <span class="status-tag ${statusClass}">${statusLabel}</span>
            ${renderFeaturedAdminBadgeHtml(evt)}
            ${renderDuplicateBadgeHtml(evt)}
          </span>
          <span style="font-size: 0.78rem; color: var(--gold-main);">${escapeHtml(evt.town)}</span>
        </div>

        ${evt.poster_url ? `
          <div class="admin-card-shot">
            <img src="${escapeHtml(evt.poster_url)}" class="admin-card-poster-fill" alt="" aria-hidden="true">
            <img src="${escapeHtml(evt.poster_url)}" class="admin-card-poster" alt="poster">
          </div>` : ''}

        <div class="admin-card-content">
          <h3>${escapeHtml(evt.title)}</h3>
          
          <div class="admin-card-meta">
            <span><strong>العريس:</strong> ${escapeHtml(evt.groom_name)}</span>
            <span><strong>التاريخ:</strong> ${evt.event_date}</span>
            <span><strong>الموقع:</strong> ${escapeHtml(evt.location_name)}</span>
            ${evt.host_phone ? `<span><strong>هاتف المعلن:</strong> <a href="tel:${escapeHtml(evt.host_phone)}" style="color:var(--gold-main);">${escapeHtml(evt.host_phone)}</a></span>` : ''}
            <span><strong>أضافها:</strong> ${evt.creator_name
              ? `${escapeHtml(evt.creator_name)}${evt.creator_phone ? ` · <a href="tel:${escapeHtml(evt.creator_phone)}" style="color:var(--gold-main);">${escapeHtml(evt.creator_phone)}</a>` : ''}`
              : 'غير مرتبطة بحساب (مستوردة)'}</span>
          </div>

          ${renderRequestedVillageNoticeHtml(evt)}

          ${renderArchivePhotosButtonHtml(evt)}

          <!-- Actions -->
          <div class="admin-card-actions">
            ${evt.status !== 'approved' ? `
              <button class="btn-approve" onclick="updateEventStatus(${evt.id}, 'approved')">
                <i class="fa-solid fa-check"></i> اعتماد ونشر
              </button>
            ` : `
              <button class="btn-reject" onclick="openRejectEventModal(${evt.id})">
                <i class="fa-solid fa-ban"></i> إيقاف النشر
              </button>
            `}
            
            ${evt.status === 'pending' ? `
              <button class="btn-reject" onclick="openRejectEventModal(${evt.id})">
                <i class="fa-solid fa-xmark"></i> رفض
              </button>
            ` : ''}

            <button class="admin-btn-ghost feature-event-btn" onclick="openFeatureEventModal(${evt.id})">
              <i class="fa-solid fa-star"></i> ${isEventFeaturedNow(evt) ? 'تعديل الإبراز' : 'إبراز'}
            </button>

            <button class="btn-approve" onclick="openEventEditForm(${evt.id})">
              <i class="fa-solid fa-pen"></i> تعديل
            </button>

            <button class="btn-delete" onclick="deleteAdminEvent(${evt.id})" title="حذف نهائي">
              <i class="fa-solid fa-trash"></i>
            </button>
          </div>

        </div>
      </div>
    `;
  }).join('');
}

/*
 * «مناسبة كبرى» (تذكرة #171) — زرّ الإبراز وتاريخ انتهائه في اللوحة.
 *
 * الحالة النشِطة تُحسب من `featured_until` الذي يصل مع صفّ الطابور
 * (`SELECT e.*` في admin.service.js)، بنفس شرط الخادم: غير فارغ ولم يمضِ.
 * والمقارنة بيوم القدس لا بيوم الجهاز، كبقية تواريخ اللوحة (`getJerusalemToday`).
 * ولا يحسب العميل السقف: الرابعة تُردّ 409 برسالة عربية من الخدمة تُعرض كما هي.
 */
function isEventFeaturedNow(evt) {
  if (!evt || !evt.featured_until) return false;
  return String(evt.featured_until).slice(0, 10) >= getJerusalemToday();
}

/** شارة ذهبية على بطاقة المبرزة في الطابور، بتاريخ انتهاء الإبراز. */
function renderFeaturedAdminBadgeHtml(evt) {
  if (!isEventFeaturedNow(evt)) return '';
  return `<span class="status-tag featured">⭐ مناسبة كبرى حتى ${escapeHtml(String(evt.featured_until).slice(0, 10))}</span>`;
}

/**
 * قرية كتبها الناشر لأنها غير مدرجة («قريتي غير موجودة»). الاعتماد العادي يُبقي
 * المناسبة تحت «القرى والتجمعات» بالاسم المكتوب؛ «اعتمدها قرية» (سوبر أدمن
 * وحده — المسار خلف requireSuperAdmin) ينشئ القرية ويربط بها كل مناسبة طلبت
 * الاسم نفسه.
 */
function renderRequestedVillageNoticeHtml(evt) {
  if (!evt.requested_village_name || evt.village_id != null) return '';
  const promoteBtn = isSuperAdminRole() ? `
      <button type="button" class="btn-approve requested-village-promote-btn" onclick="promoteRequestedVillage(${evt.id})">
        <i class="fa-solid fa-map-pin"></i> اعتمدها قرية
      </button>` : '';
  return `
    <div class="requested-village-notice">
      <span><i class="fa-solid fa-circle-question"></i> قرية مقترحة: <strong>${escapeHtml(evt.requested_village_name)}</strong> (غير مدرجة في القائمة)</span>
      ${promoteBtn}
      <span class="hint-text">الموافقة وحدها تُبقيها ضمن القرى والتجمعات</span>
    </div>`;
}

/*
 * «أرشيف الأعراس» (ADR-0008) — super_admin وحده (المسارات خلف
 * requireSuperAdmin). الزرّ يظهر لمناسبة انتهت (آخر أيامها قبل اليوم بتوقيت
 * القدس) ونوعها يسمح بالأرشيف؛ الخادم يعيد الفحص نفسه عند كل رفع ويرفض
 * برسالة عربية. عدد الصور لا يأتي مع قائمة المناسبات، فيظهر بين قوسين بعد
 * أول فتح للنافذة.
 */
const archivePhotoCounts = {};
let archiveModalEventId = null;
let archiveModalPhotos = [];
// لا سقف لعدد صور الألبوم (قرار المالك 2026-10). null هنا يعني «بلا حدّ»؛
// الخادم يعيد max_photos: null، والواجهة القديمة كانت تقارن بعدد 60.
let archiveModalMax = null;

function isArchivableAdminEvent(evt) {
  if (!evt) return false;
  const type = allOccasionTypes.find(t => Number(t.id) === Number(evt.occasion_type_id));
  if (!type || !type.archive_gallery) return false;
  const lastDay = toDateInputValue(evt.event_end_date || evt.event_date);
  return Boolean(lastDay) && lastDay < getJerusalemToday();
}

function renderArchivePhotosButtonHtml(evt) {
  if (!isSuperAdminRole() || !isArchivableAdminEvent(evt)) return '';
  const count = archivePhotoCounts[evt.id];
  return `
    <button type="button" class="admin-btn-ghost archive-photos-btn" onclick="openArchivePhotosModal(${Number(evt.id)})">
      <i class="fa-solid fa-images"></i> صور الأرشيف${count !== undefined ? ` (${Number(count)})` : ''}
    </button>`;
}

/** رسالة الخطأ إن كانت عربية (من خادمنا أو من uploadToCloudinary)، وإلا البديل — لا نصّ متصفح إنجليزي أمام الأدمن. */
function arabicErrorMessage(err, fallback) {
  const message = err && err.message;
  return message && /[\u0600-\u06FF]/.test(message) ? message : fallback;
}

function setArchivePhotosError(message) {
  const el = document.getElementById('archivePhotosError');
  if (!el) return;
  el.textContent = message || '';
  el.style.display = message ? 'block' : 'none';
}

function recordArchivePhotoCount(eventId, count) {
  if (archivePhotoCounts[eventId] === count) return;
  archivePhotoCounts[eventId] = count;
  renderAdminEvents();
}

async function openArchivePhotosModal(eventId) {
  archiveModalEventId = Number(eventId);
  archiveModalPhotos = [];
  const evt = allAdminEvents.find(e => e.id === archiveModalEventId);
  const title = document.getElementById('archivePhotosTitle');
  if (title) {
    const name = evt ? (evt.title || evt.groom_name || '') : '';
    title.innerHTML = `<i class="fa-solid fa-images"></i> صور الأرشيف${name ? ` — ${escapeHtml(String(name))}` : ''}`;
  }
  const queue = document.getElementById('archiveUploadQueue');
  if (queue) queue.innerHTML = '';
  const count = document.getElementById('archivePhotosCount');
  if (count) count.textContent = '';
  const grid = document.getElementById('archivePhotosGrid');
  if (grid) grid.innerHTML = '<p class="hint-text">جارٍ التحميل…</p>';
  setArchivePhotosError(null);
  const modal = document.getElementById('archivePhotosModal');
  if (modal) modal.style.display = 'flex';
  await fetchArchivePhotos(archiveModalEventId);
}

function closeArchivePhotosModal() {
  archiveModalEventId = null;
  const modal = document.getElementById('archivePhotosModal');
  if (modal) modal.style.display = 'none';
}

async function fetchArchivePhotos(eventId) {
  const grid = document.getElementById('archivePhotosGrid');
  try {
    const res = await adminFetch(`/api/admin/events/${Number(eventId)}/photos`);
    const data = await res.json();
    if (eventId !== archiveModalEventId) return;
    if (!data.success) {
      if (grid) grid.innerHTML = '';
      setArchivePhotosError(data.message || 'تعذّر تحميل صور الأرشيف');
      return;
    }
    archiveModalPhotos = Array.isArray(data.photos) ? data.photos : [];
    if (Number(data.max_photos) > 0) archiveModalMax = Number(data.max_photos);
    renderArchivePhotosModal();
    recordArchivePhotoCount(eventId, archiveModalPhotos.length);
  } catch (e) {
    if (eventId !== archiveModalEventId) return;
    if (grid) grid.innerHTML = '';
    setArchivePhotosError('تعذر الاتصال بالخادم');
  }
}

function renderArchivePhotosModal() {
  const count = archiveModalPhotos.length;
  const full = archiveModalMax !== null && count >= archiveModalMax;
  const countEl = document.getElementById('archivePhotosCount');
  if (countEl) countEl.textContent = archiveModalMax === null ? `${count} صورة` : `${count} / ${archiveModalMax} صورة`;
  const input = document.getElementById('archivePhotosInput');
  if (input) input.disabled = full;
  const label = document.getElementById('archivePhotosUploadLabel');
  if (label) label.classList.toggle('is-disabled', full);

  const grid = document.getElementById('archivePhotosGrid');
  if (!grid) return;
  grid.innerHTML = count
    ? archiveModalPhotos.map(photo => `
        <figure class="archive-photo" data-photo-id="${Number(photo.id)}">
          <img src="${escapeHtml(String(photo.image_url || ''))}" alt="" loading="lazy">
          <button type="button" class="archive-photo-delete" onclick="deleteArchivePhoto(${Number(photo.id)})" title="حذف الصورة" aria-label="حذف الصورة">
            <i class="fa-solid fa-trash"></i>
          </button>
        </figure>
      `).join('')
    : '<p class="hint-text archive-photos-empty">لا صور في أرشيف هذه المناسبة بعد</p>';
}

async function deleteArchivePhoto(photoId) {
  const eventId = archiveModalEventId;
  if (!eventId) return;
  if (!confirm('حذف هذه الصورة من الأرشيف نهائياً؟')) return;
  setArchivePhotosError(null);
  try {
    const res = await adminFetch(`/api/admin/events/${eventId}/photos/${Number(photoId)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!data.success) {
      setArchivePhotosError(data.message || 'تعذّر حذف الصورة');
      return;
    }
    if (eventId !== archiveModalEventId) return;
    archiveModalPhotos = archiveModalPhotos.filter(photo => Number(photo.id) !== Number(photoId));
    renderArchivePhotosModal();
    recordArchivePhotoCount(eventId, archiveModalPhotos.length);
  } catch (e) {
    setArchivePhotosError('تعذر الاتصال بالخادم');
  }
}

/**
 * رفع عدّة صور، واحدة بعد أخرى، بحالة لكل ملف: توقيع من الخادم ← رفع مباشر
 * إلى Cloudinary ← تسجيل الصورة عندنا. ما يتجاوز الحدّ الأقصى يُعلَّم ولا
 * يُرسَل، وفشل ملف لا يوقف البقية.
 */
async function handleArchivePhotosPick(input) {
  const eventId = archiveModalEventId;
  const files = input && input.files ? Array.from(input.files) : [];
  if (input) input.value = '';
  if (!eventId || !files.length) return;
  setArchivePhotosError(null);

  const queue = document.getElementById('archiveUploadQueue');
  const room = archiveModalMax === null ? files.length : Math.max(0, archiveModalMax - archiveModalPhotos.length);
  const rows = files.map((file, index) => {
    const li = document.createElement('li');
    li.className = 'archive-upload-row';
    const name = document.createElement('span');
    name.className = 'archive-upload-name';
    name.textContent = file.name || `صورة ${index + 1}`;
    const status = document.createElement('span');
    status.className = 'archive-upload-status';
    li.append(name, status);
    if (queue) queue.appendChild(li);
    return { file, li, status };
  });
  const setRow = (row, text, state) => {
    row.status.textContent = text;
    row.li.dataset.state = state;
  };
  rows.forEach((row, index) => {
    if (index < room) setRow(row, 'في الانتظار', 'waiting');
    else setRow(row, `لم تُرفع — الحدّ الأقصى ${archiveModalMax} صورة`, 'error');
  });

  for (const row of rows.slice(0, room)) {
    if (eventId !== archiveModalEventId) {
      setRow(row, 'أُلغي — أُغلقت النافذة', 'error');
      continue;
    }
    try {
      setRow(row, 'جارٍ التجهيز…', 'busy');
      const sigRes = await adminFetch(`/api/admin/events/${eventId}/photos/signature`, { method: 'POST' });
      const sig = await sigRes.json();
      if (!sig.success) throw new Error(sig.message || 'تعذّر تجهيز رفع الصورة');

      setRow(row, 'جارٍ الرفع…', 'busy');
      const uploaded = await uploadToCloudinary(sig.upload, row.file);

      setRow(row, 'جارٍ الحفظ…', 'busy');
      const res = await adminFetch(`/api/admin/events/${eventId}/photos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          public_id: uploaded.public_id,
          version: uploaded.version,
          signature: uploaded.signature,
          width: uploaded.width,
          height: uploaded.height
        })
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'تعذّر حفظ الصورة');

      setRow(row, 'تمت الإضافة', 'done');
      if (eventId === archiveModalEventId && data.photo) {
        archiveModalPhotos.push(data.photo);
        renderArchivePhotosModal();
        recordArchivePhotoCount(eventId, archiveModalPhotos.length);
      }
    } catch (err) {
      setRow(row, arabicErrorMessage(err, 'تعذّر رفع الصورة — تحقّق من الاتصال'), 'error');
    }
  }
}

async function promoteRequestedVillage(eventId) {
  const evt = allAdminEvents.find(e => e.id === eventId);
  const name = evt ? evt.requested_village_name : '';
  if (!confirm(`إضافة «${name}» إلى قائمة القرى وربط كل مناسبة طلبت هذا الاسم بها؟`)) return;
  try {
    const res = await adminFetch(`/api/admin/events/${eventId}/promote-village`, { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      showAdminNotice(data.message || 'تمت إضافة القرية', 'تم');
      fetchAdminEvents();
      // القرية الجديدة تُولد على محافظة المناسبة نفسها (تذكرة #120): الجدول يعرض
      // محافظتها فوراً، وإلا ظنّ الأدمن أن الاعتماد لم يكتب شيئاً.
      if (evt && evt.region_id != null) selectedVillageRegionId = Number(evt.region_id);
      // القرية الجديدة تدخل منتقيات القرى في اللوحة وتبويب القرى بلا إعادة تحميل.
      townsFetchPromise = null;
      fetchTowns();
      fetchAdminVillages();
    } else {
      showAdminNotice(data.message || 'تعذّر اعتماد القرية', 'خطأ');
    }
  } catch (e) {
    showAdminNotice('تعذر الاتصال بالخادم', 'خطأ');
  }
}

// 3. Status Actions (Approve / Reject / Delete)
let pendingRejectEventId = null;

/*
 * «مناسبة كبرى» (تذكرة #171): نافذة الإبراز — تاريخ انتهاء واحد أو إلغاء.
 * `featured_until` وحده في الجسم، وقيمته `YYYY-MM-DD` أو `null` (عقد المسار).
 */
let pendingFeatureEventId = null;

function openFeatureEventModal(id) {
  const evt = allAdminEvents.find(e => Number(e.id) === Number(id));
  pendingFeatureEventId = id;
  const input = document.getElementById('featureEventUntilInput');
  if (input) {
    // `YYYY-MM-DD` كما يخزّنه العمود (`dateStrings: ['DATE']` في pool.js) — وهو
    // الشكل الذي يقبله `<input type="date">` حرفاً بحرف.
    input.value = evt && evt.featured_until ? String(evt.featured_until).slice(0, 10) : '';
  }
  // «إلغاء الإبراز» لا معنى له على مناسبة لا تحمل تاريخاً أصلاً.
  const clearBtn = document.getElementById('clearFeatureEventBtn');
  if (clearBtn) clearBtn.style.display = evt && evt.featured_until ? '' : 'none';
  const modal = document.getElementById('featureEventModal');
  if (modal) modal.style.display = 'flex';
}

function closeFeatureEventModal() {
  pendingFeatureEventId = null;
  const modal = document.getElementById('featureEventModal');
  if (modal) modal.style.display = 'none';
}

async function submitEventFeatured(featuredUntil) {
  if (!pendingFeatureEventId) return;
  const id = pendingFeatureEventId;
  closeFeatureEventModal();
  try {
    const res = await adminFetch(`/api/admin/events/${id}/featured`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ featured_until: featuredUntil })
    });
    const data = await res.json();
    if (data.success) {
      showAdminNotice(data.message || 'تم حفظ الإبراز', 'مناسبة كبرى');
      fetchAdminEvents();
    } else {
      // 409 السقف يصل برسالة عربية من الخدمة — تُعرض كما هي لا تُستبدل.
      showAdminNotice(data.message || 'تعذّر حفظ الإبراز', 'خطأ');
    }
  } catch (e) {
    showAdminNotice('تعذر الاتصال بالخادم', 'خطأ');
  }
}

/** يرسل التاريخ المكتوب في الحقل — ولا يرسل فراغاً كأنه إلغاء. */
function confirmFeatureEvent() {
  const input = document.getElementById('featureEventUntilInput');
  const value = input ? input.value.trim() : '';
  if (!value) {
    showAdminNotice('اختر تاريخ انتهاء الإبراز أولاً', 'تنبيه');
    return;
  }
  submitEventFeatured(value);
}

/** `null` صريح: إلغاء الإبراز، كما ينصّ عقد المسار. */
function clearEventFeatured() {
  submitEventFeatured(null);
}

function showAdminNotice(message, title = 'تنبيه') {
  const modal = document.getElementById('adminNoticeModal');
  const titleEl = document.getElementById('adminNoticeTitle');
  const msgEl = document.getElementById('adminNoticeMessage');
  if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-bell"></i> ${escapeHtml(title)}`;
  if (msgEl) msgEl.textContent = message;
  if (modal) modal.style.display = 'flex';
}

function closeAdminNoticeModal() {
  const modal = document.getElementById('adminNoticeModal');
  if (modal) modal.style.display = 'none';
}

function openRejectEventModal(id) {
  pendingRejectEventId = id;
  const input = document.getElementById('rejectReasonInput');
  if (input) input.value = '';
  const modal = document.getElementById('rejectEventModal');
  if (modal) modal.style.display = 'flex';
}

function closeRejectEventModal() {
  pendingRejectEventId = null;
  const modal = document.getElementById('rejectEventModal');
  if (modal) modal.style.display = 'none';
}

async function confirmRejectEvent() {
  if (!pendingRejectEventId) return;
  const id = pendingRejectEventId;
  const input = document.getElementById('rejectReasonInput');
  const reason = input ? input.value.trim() : '';
  closeRejectEventModal();
  await updateEventStatus(id, 'rejected', reason);
}

/*
 * حارس التكرار المحتمل (DUP-M3). الخادم يرفض الاعتماد/النشر الفوري بـ409 ورمز
 * POSSIBLE_DUPLICATE حين تشبه المناسبة واحدة منشورة أو في الطابور، ولا يمضي إلا
 * بإعادة الإرسال مع confirm_duplicate (ويسجّل التجاوز). كل زرّ هنا ينتهي في حالة
 * يمكن الرجوع منها: «إلغاء» لا يلمس النموذج ولا المسودّة، و«فتح المناسبة» يفتح
 * نموذج تعديل المناسبة الموجودة.
 *
 * duplicateModalState: { context: 'approve' | 'direct-add' | 'edit', eventId,
 *                        duplicates, current, formData, type, editPayload }
 *
 * سياق `edit` (تذكرة #159): تعديل مناسبة معتمدة قد يخرج للعلن فوراً، فحارس
 * التكرار يقف على تعديل الأدمن أيضاً — بنفس النافذة، لا نسخة ثانية، ويرسل
 * الإعادة مع `confirm_duplicate`.
 */
let duplicateModalState = null;

/** شارة «مكررة» على بطاقة قيد المراجعة — زرّ يفتح المقارنة بسياق الاعتماد. */
function renderDuplicateBadgeHtml(evt) {
  const dups = Array.isArray(evt.possible_duplicates) ? evt.possible_duplicates : [];
  if (!dups.length) return '';
  const certain = dups.some(d => d.confidence === 'certain');
  return `
    <button type="button" class="duplicate-badge ${certain ? 'certain' : 'likely'}" onclick="openDuplicateModalForCard(${Number(evt.id)})">
      ${certain ? '⚠️ مكررة على الأغلب' : '⚠️ مكررة محتملة'} (${dups.length})
    </button>`;
}

/** ملخّص المناسبة الحالية في النافذة، من صفّ قائمة الإدارة (لا يحمل إلا اسم العريس لا كل الأصحاب). */
function duplicateSummaryOf(evt) {
  if (!evt) return {};
  return {
    title: evt.title,
    names: evt.groom_name ? [evt.groom_name] : [],
    town: evt.town,
    date: evt.event_date
  };
}

function openDuplicateModalForCard(eventId) {
  const evt = allAdminEvents.find(e => e.id === eventId);
  if (!evt) return;
  openDuplicateModal({
    context: 'approve',
    eventId,
    duplicates: evt.possible_duplicates || [],
    message: 'هذه المناسبة تشبه مناسبات موجودة. راجع المقارنة أدناه قبل اعتمادها.',
    current: duplicateSummaryOf(evt)
  });
}

function renderDuplicateItemHtml(dup) {
  const names = Array.isArray(dup.honorees) && dup.honorees.length
    ? dup.honorees.join(' و ')
    : (dup.title || `مناسبة رقم ${Number(dup.id)}`);
  const start = toDateInputValue(dup.event_date);
  const end = toDateInputValue(dup.event_end_date);
  const when = end && end !== start ? `${start} — حتى ${end}` : start;
  const isLive = dup.status === 'approved';
  const certain = dup.confidence === 'certain';
  const reasons = (Array.isArray(dup.reasons) ? dup.reasons : [])
    .map(r => `<span class="duplicate-chip reason">${escapeHtml(String(r))}</span>`).join('');
  return `
    <article class="duplicate-item">
      ${dup.poster_url ? `<img class="duplicate-thumb" src="${escapeHtml(String(dup.poster_url))}" alt="" loading="lazy">` : ''}
      <div class="duplicate-body">
        <div class="duplicate-item-head">
          ${dup.occasion_type_name ? `<strong>${escapeHtml(String(dup.occasion_type_name))}</strong>` : ''}
          <span class="duplicate-chip ${isLive ? 'live' : 'queued'}">${isLive ? 'منشورة' : 'قيد المراجعة'}</span>
          <span class="duplicate-chip ${certain ? 'certain' : 'likely'}">${certain ? 'شبه مؤكدة' : 'محتملة'}</span>
        </div>
        <div class="duplicate-names">${escapeHtml(String(names))}</div>
        <div class="duplicate-meta">${escapeHtml(String(dup.town || ''))}${when ? ` · ${escapeHtml(when)}` : ''}</div>
        ${reasons ? `<div class="duplicate-reasons">${reasons}</div>` : ''}
      </div>
      <button type="button" class="admin-btn-ghost duplicate-open-btn" onclick="openDuplicateEvent(${Number(dup.id)})">
        <i class="fa-solid fa-arrow-up-right-from-square"></i> فتح المناسبة
      </button>
    </article>`;
}

function openDuplicateModal(state) {
  duplicateModalState = state;
  const direct = state.context === 'direct-add';
  const editing = state.context === 'edit';
  const current = state.current || {};
  const currentNames = (current.names || []).filter(Boolean).join(' و ');
  const currentLine = [currentNames, current.town, toDateInputValue(current.date)].filter(Boolean).join(' · ');

  const messageEl = document.getElementById('duplicateModalMessage');
  if (messageEl) messageEl.textContent = state.message || 'توجد مناسبة مشابهة. راجع المقارنة قبل المتابعة.';

  const currentEl = document.getElementById('duplicateModalCurrent');
  if (currentEl) {
    const label = direct
      ? 'المناسبة التي تنشرها الآن'
      : editing ? 'المناسبة التي تعدّلها الآن' : 'المناسبة قيد المراجعة';
    currentEl.innerHTML = `
      <span class="duplicate-current-label">${label}</span>
      ${current.title ? `<strong>${escapeHtml(String(current.title))}</strong>` : ''}
      <span>${escapeHtml(currentLine)}</span>`;
  }

  const listEl = document.getElementById('duplicateModalList');
  if (listEl) listEl.innerHTML = (state.duplicates || []).map(renderDuplicateItemHtml).join('');

  const overrideBtn = document.getElementById('duplicateOverrideBtn');
  if (overrideBtn) {
    overrideBtn.innerHTML = direct
      ? '<i class="fa-solid fa-check-double"></i> نشر رغم ذلك'
      : editing
        ? '<i class="fa-solid fa-check"></i> حفظ رغم ذلك'
        : '<i class="fa-solid fa-check"></i> اعتماد رغم ذلك';
  }
  // «رفض كمكررة» يخصّ اعتماد طلب معلّق؛ لا نشر فوري ولا تعديل يمرّان به.
  const rejectBtn = document.getElementById('duplicateRejectBtn');
  if (rejectBtn) rejectBtn.style.display = direct || editing ? 'none' : '';

  const modal = document.getElementById('duplicateModal');
  if (modal) modal.style.display = 'flex';
}

function closeDuplicateModal() {
  duplicateModalState = null;
  const modal = document.getElementById('duplicateModal');
  if (modal) modal.style.display = 'none';
}

/** «اعتماد/نشر/حفظ رغم ذلك» — يعيد الإرسال نفسه مع confirm_duplicate. */
async function confirmDuplicateOverride() {
  const state = duplicateModalState;
  if (!state) return;
  closeDuplicateModal();
  if (state.context === 'direct-add') {
    await postDirectAdd(state.formData, state.type, { confirmDuplicate: true, summary: state.current });
  } else if (state.context === 'edit') {
    await sendEventEdit({
      ...state.editPayload,
      eventId: state.eventId,
      summary: state.current,
      confirmDuplicate: true
    });
  } else {
    await updateEventStatus(state.eventId, 'approved', undefined, { confirmDuplicate: true });
  }
}

/** «رفض كمكررة» — يفتح نافذة الرفض القائمة وسببها معبّأ. */
function rejectAsDuplicate() {
  const state = duplicateModalState;
  if (!state || state.context !== 'approve' || !state.eventId) return;
  closeDuplicateModal();
  openRejectEventModal(state.eventId);
  const input = document.getElementById('rejectReasonInput');
  if (input) input.value = 'المناسبة منشورة مسبقاً';
}

/** «فتح المناسبة» — نموذج التعديل إن كانت ضمن ما تراه اللوحة، وإلا إشعار يسمّيها. */
async function openDuplicateEvent(dupId) {
  const state = duplicateModalState;
  const dup = state && (state.duplicates || []).find(d => Number(d.id) === dupId);
  closeDuplicateModal();
  try {
    if (!allAdminEvents.some(e => e.id === dupId)) await fetchAdminEvents();
    if (allAdminEvents.some(e => e.id === dupId)) {
      await openAdminEvent(dupId);
      return;
    }
  } catch (e) {
    console.error('Open duplicate event error:', e);
  }
  const label = dup && (dup.title || (dup.honorees || []).join(' و '));
  showAdminNotice(
    `المناسبة رقم ${dupId}${label ? ` («${label}»)` : ''} غير ظاهرة في لوحتك — قد تكون خارج البلدات التي تديرها.`,
    'تعذّر الفتح'
  );
}

async function updateEventStatus(id, newStatus, reason, options = {}) {
  if (newStatus === 'rejected' && reason === undefined) {
    openRejectEventModal(id);
    return;
  }
  try {
    const payload = { status: newStatus };
    if (newStatus === 'rejected' && reason) {
      payload.reason = reason;
    }
    if (newStatus === 'approved' && options.confirmDuplicate) {
      payload.confirm_duplicate = true;
    }
    const res = await adminFetch(`/api/admin/events/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    if (data.success) {
      fetchKPIStats();
      fetchAdminEvents();
    } else if (data.details?.code === 'POSSIBLE_DUPLICATE') {
      openDuplicateModal({
        context: 'approve',
        eventId: id,
        duplicates: data.details.duplicates || [],
        message: data.message,
        current: duplicateSummaryOf(allAdminEvents.find(e => e.id === id))
      });
    } else {
      showAdminNotice(data.message || 'حدث خطأ أثناء التحديث', 'خطأ');
    }
  } catch (e) {
    showAdminNotice('تعذر الاتصال بالخادم', 'خطأ');
  }
}

async function deleteAdminEvent(id) {
  if (!confirm('هل أنت متأكد من حذف هذه المناسبة نهائياً؟ لا يمكن التراجع عن ذلك.')) return;
  try {
    const res = await adminFetch(`/api/admin/events/${id}`, { method: 'DELETE' });
    if (res.ok) {
      fetchKPIStats();
      fetchAdminEvents();
    }
  } catch (e) {
    alert('تعذر الحذف');
  }
}

// 4. Direct Publish by Admin — النموذج يُبنى من نوع المناسبة المختار (إصلاح
// عطل إنتاج: كان يرسل نموذج عرس ثابتاً بلا occasion_type_id ولا honorees[]،
// فيرفضه events.routes.js دوماً برسالة «نوع المناسبة غير صالح»).

/** يجلب الأنواع النشِطة ويملأ منتقيها، ثم يبني حقول أول نوع تلقائياً. */
async function initDirectAddForm() {
  await fetchTowns();
  directAddOccasionTypes = await fetchActiveOccasionTypes();
  const select = document.getElementById('dirOccasionType');
  if (!select) return;

  if (!directAddOccasionTypes.length) {
    select.innerHTML = '';
    document.getElementById('dirDynamicFields').innerHTML =
      '<p class="hint-text">لا توجد أنواع مناسبات متاحة حالياً</p>';
    return;
  }

  select.innerHTML = directAddOccasionTypes.map(t =>
    `<option value="${t.id}">${t.icon ? escapeHtml(t.icon) + ' ' : ''}${escapeHtml(t.name)}</option>`
  ).join('');
  select.value = directAddOccasionTypes[0].id;
  renderDirectAddFields(directAddOccasionTypes[0]);

  const dirForm = document.getElementById('adminDirectAddForm');
  if (dirForm && !dirForm.__draftListenersAttached) {
    dirForm.__draftListenersAttached = true;
    dirForm.addEventListener('input', saveDirectAddDraft);
    dirForm.addEventListener('change', saveDirectAddDraft);
  }
  checkDirectAddDraft();
}

function handleDirOccasionTypeChange() {
  const select = document.getElementById('dirOccasionType');
  const type = directAddOccasionTypes.find(t => String(t.id) === select.value);
  if (type) renderDirectAddFields(type);
}

/**
 * أغلب الحقول السبعة عشر المشتركة تُبنى في buildOccasionFieldsHtml
 * (occasionForm.js)، لا هنا — هذه فقط أسماء معالجات onchange الخاصة باللوحة
 * (لا فحص تعارض حيّ، فـonDateChange تبقى null)، زرّ «إضافة اسم» بأسلوب اللوحة
 * (صنف btn-approve، لا add-nokoot-btn الذي يستعمله الموقع العام)، واستبدال
 * وحيد لحقل 'town': لوحة الإدارة تعرض البلدة والقرية عمودين جنباً إلى جنب
 * (form-row/half، admin.css:372-373) لا مكدَّسين كما يخرجهما الشكل الافتراضي
 * — تخطيط اللوحة نفسه قبل هذا الملف، والموقع العام كان مكدَّساً دائماً فيبقى
 * على الافتراضي بلا استبدال. كل حقل آخر يحصل على المعالجة البسيطة الافتراضية
 * (نص/تاريخ/ملف عادي) — لا خريطة ولا محرِّر قص، تماماً كما كان من قبل.
 */
const DIRECT_ADD_FIELD_CTX = {
  idPrefix: 'dir',
  groupUploads: false,
  onDateChange: null,
  renderHonoreeAddButton: containerId => `
    <button type="button" class="btn-approve" style="flex:none; width:auto; margin-top:8px;" onclick="addHonoreeRow('${containerId}')">
      <i class="fa-solid fa-plus"></i> إضافة اسم
    </button>`,
  renderExtraDayAddButton: containerId => `
    <button type="button" class="btn-approve" style="flex:none; width:auto; margin-top:8px;" onclick="addEventDayRow('${containerId}')">
      <i class="fa-solid fa-plus"></i> أضف يوماً
    </button>`,
  overrides: {
    town: (field, { label, req }) => `
      <div class="form-group">
        <label>المحافظة</label>
        <select id="dirRegion" onchange="handleDirRegionChange()"></select>
      </div>
      <div class="form-row">
        <div class="form-group half">
          <label>${label}${req}</label>
          <select id="dirTown" onchange="handleDirTownChange()"></select>
        </div>
        <div class="form-group half" id="dirVillageGroup" style="display:none;">
          <label>القرية *</label>
          <select id="dirVillage" onchange="syncRequestedVillageInput('dir')"></select>
          ${requestedVillageInputHtml('dir')}
        </div>
      </div>`
  }
};

/** يبني بقية النموذج من حقول هذا النوع تحديداً — الظاهر فقط، بتسميته هو. */
function renderDirectAddFields(type) {
  selectedDirectAddType = type;
  document.getElementById('dirDynamicFields').innerHTML = buildOccasionFieldsHtml(type, DIRECT_ADD_FIELD_CTX);

  const fieldsByKey = {};
  for (const f of type.fields) fieldsByKey[f.field_key] = f;

  if (fieldsByKey.event_date) {
    const dateInput = document.getElementById('dirEventDate');
    if (dateInput) dateInput.value = isoLocalDay(new Date());
  }
  if (fieldsByKey.town) {
    syncDirRegionControls();
  }
  if (fieldsByKey.honorees) addHonoreeRow('dirHonoreesList');
}

/**
 * المحافظة الافتراضية في النشر المباشر: التي تحتوي إحدى بلدات الأدمن نفسه
 * (`deriveScopedTowns`)، وإلا الأولى. أدمن طولكرم لا يبدأ على النقب فيغيّرها
 * كل مرة. السوبر أدمن بلا بلدات مسنَدة فيقع على الأولى كالسابق.
 */
function defaultDirRegionId() {
  const myTowns = deriveScopedTowns();
  const mine = REGIONS.find(region => Array.isArray(region.towns) && region.towns.some(town => myTowns.includes(town)));
  if (mine) return Number(mine.id);
  return REGIONS.length ? Number(REGIONS[0].id) : null;
}

/** يملأ منتقي محافظة النشر المباشر من REGIONS — الاختيار اليدوي يبقى، وإلا الافتراضي. */
function populateDirRegionSelect() {
  const select = document.getElementById('dirRegion');
  if (!select) return;
  const previous = regionById(select.value) ? Number(select.value) : null;
  select.innerHTML = REGIONS.map(region =>
    `<option value="${escapeHtml(String(region.id))}">${escapeHtml(region.name)}</option>`).join('');
  const regionId = dirRegionTouchedByUser && previous !== null ? previous : defaultDirRegionId();
  select.value = regionId !== null ? String(regionId) : '';
}

/**
 * يضبط منتقيَي النشر المباشر معاً: المحافظة ثم بلداتها وحدها. يُستدعى عند بناء
 * النموذج وبعد وصول البلدات أو بلدات الأدمن متأخرة، فبيانات `GET /api/admin/me`
 * قد تصل بعد أول بناء — ومع تغيّر المحافظة تُختار أول بلدة من جديد بدل بلدة
 * المحافظة السابقة.
 */
function syncDirRegionControls() {
  const regionSelect = document.getElementById('dirRegion');
  if (!regionSelect) return;

  const before = regionSelect.value;
  populateDirRegionSelect();
  // مع تغيّر المحافظة تُختار أول بلدة من جديد بدل بلدة المحافظة السابقة.
  const currentVal = regionSelect.value !== before ? '' : undefined;
  populateDirTownSelect(currentVal);
  // منتقي القرية يتبع البلدة الناتجة دائماً — سواء تغيّرت المحافظة أو بُنيت
  // القائمة للتو.
  handleDirTownChange();
}

/**
 * يملأ منتقي البلدة من محافظة النشر المباشر المختارة (أو كل البلدات إن غابت
 * المحافظات) — نفس مصدر كل بلدة أخرى في اللوحة. بلا بلدة مطلوبة تُختار الأولى،
 * وبلدة مطلوبة غريبة عن المحافظة تبقى خياراً مختاراً (مسودّة أو بلدة قديمة).
 */
function populateDirTownSelect(selectedTown) {
  const select = document.getElementById('dirTown');
  if (!select) return;
  const currentVal = selectedTown !== undefined ? selectedTown : select.value;
  const regionSelect = document.getElementById('dirRegion');
  select.innerHTML = regionTownOptionsHtml(regionSelect ? regionSelect.value : '', currentVal);
  if (currentVal) {
    select.value = currentVal;
  } else if (select.options.length) {
    select.selectedIndex = 0;
  }
}

/**
 * تغيير محافظة النشر المباشر: تُبنى بلداتها وحدها، وتبقى البلدة المختارة إن
 * كانت في القائمة الجديدة (البند الجامع حاضر في كل محافظة) وإلا فالأولى — ثم
 * يُستدعى معالج البلدة نفسه كي يتبع منتقي القرية المحافظة الجديدة.
 */
function handleDirRegionChange() {
  dirRegionTouchedByUser = true;
  const townSelect = document.getElementById('dirTown');
  const previous = townSelect ? townSelect.value : '';
  populateDirTownSelect('');
  if (previous && townSelect && Array.from(townSelect.options).some(o => o.value === previous)) {
    townSelect.value = previous;
  }
  handleDirTownChange();
}

/** يُظهر منتقي القرية فقط تحت بند "القرى والتجمعات" — نفس قاعدة app.js وتعديل مناسبة. */
async function handleDirTownChange() {
  const townSelect = document.getElementById('dirTown');
  const group = document.getElementById('dirVillageGroup');
  if (!townSelect || !group) return;

  if (townSelect.value === VILLAGES_TOWN) {
    group.style.display = '';
    // قد يُختار هذا البند قبل اكتمال fetchTowns() من مهام لوحة التحكم
    // الموازية (loadAdminDashboard) — نفس نمط الانتظار في openEventEditForm.
    await fetchTowns();
    const select = document.getElementById('dirVillage');
    if (select) {
      const curVillage = select.value;
      // قرى المحافظة المختارة في #dirRegion وحدها، وقرية من محافظة أخرى تُمسح
      // بدل أن تبقى مختارةً تحت قائمة محافظتها الجديدة.
      const villages = dirVillageList();
      select.innerHTML = villageSelectOptionsHtml(villages);
      const kept = curVillage && villages.some(v => String(v.id) === curVillage);
      select.value = kept ? curVillage : '';
    }
  } else {
    group.style.display = 'none';
    const villageSelect = document.getElementById('dirVillage');
    if (villageSelect) villageSelect.value = '';
  }
  syncRequestedVillageInput('dir');
}

async function handleDirectAdd(e) {
  e.preventDefault();
  const type = selectedDirectAddType;
  if (!type) {
    alert('يرجى اختيار نوع المناسبة أولاً');
    return;
  }

  const fieldsByKey = {};
  for (const f of type.fields) fieldsByKey[f.field_key] = f;
  const labelOf = key => (fieldsByKey[key] && fieldsByKey[key].label) || key;

  const honorees = collectHonorees('dirHonoreesList');
  if (!honorees.length) {
    alert(`${labelOf('honorees')} مطلوب`);
    return;
  }

  const extraDays = fieldsByKey.extra_days ? collectEventDays('dirExtraDaysList') : [];

  const town = document.getElementById('dirTown').value;

  // «قريتي غير موجودة» يُرسِل requested_village_name بدل village_id — لا الاثنين معاً.
  let villageId = '';
  let requestedVillageName = '';
  if (town === VILLAGES_TOWN) {
    const choice = readVillageChoice('dir');
    villageId = choice.villageId;
    requestedVillageName = choice.requestedName;
    if (!villageId && !requestedVillageName) {
      alert('اختر القرية من القائمة أو اكتب اسم قريتك');
      return;
    }
  }

  const eventDate = document.getElementById('dirEventDate').value;
  if (!eventDate) {
    alert(`${labelOf('event_date')} مطلوب`);
    return;
  }

  // نفس تحقّق الإجبارية الذي يطبّقه الخادم من إعداد النوع نفسه — قبل الإرسال
  // لا بعده، برسالة تحمل تسمية الحقل في هذا النوع تحديداً.
  const textFieldGetters = {
    title: () => document.getElementById('dirTitle')?.value.trim(),
    family_clan: () => document.getElementById('dirFamily')?.value.trim(),
    location_name: () => document.getElementById('dirLocationName')?.value.trim(),
    secondary_location_name: () => document.getElementById('dirSecondaryLocationName')?.value.trim(),
    event_end_date: () => document.getElementById('dirEventEndDate')?.value,
    youth_party_date: () => document.getElementById('dirYouthDate')?.value,
    extra_days: () => (extraDays.length ? '1' : ''),
    dinner_time: () => document.getElementById('dirDinnerTime')?.value.trim(),
    host_phone: () => document.getElementById('dirHostPhone')?.value.trim(),
    audio_title: () => document.getElementById('dirAudioTitle')?.value.trim(),
    poster_url: () => document.getElementById('dirPosterFile')?.files[0],
    audio_url: () => document.getElementById('dirAudioFile')?.files[0],
    artist_name: () => document.getElementById('dirArtistName')?.value.trim(),
    artist_image_url: () => document.getElementById('dirArtistImageFile')?.files[0]
  };

  const missingFieldLabel = firstMissingRequiredField(type, textFieldGetters);
  if (missingFieldLabel) {
    alert(`${missingFieldLabel} مطلوب`);
    return;
  }

  const formData = new FormData();
  formData.append('occasion_type_id', type.id);
  appendHonoreesToFormData(formData, honorees);
  formData.append('town', town);
  if (villageId) formData.append('village_id', villageId);
  else if (requestedVillageName) formData.append('requested_village_name', requestedVillageName);
  formData.append('event_date', eventDate);

  if (fieldsByKey.title) formData.append('title', document.getElementById('dirTitle').value);
  if (fieldsByKey.family_clan) formData.append('family_clan', document.getElementById('dirFamily').value);
  if (fieldsByKey.location_name) formData.append('location_name', document.getElementById('dirLocationName').value);
  if (fieldsByKey.secondary_location_name) formData.append('secondary_location_name', document.getElementById('dirSecondaryLocationName').value);
  if (fieldsByKey.event_end_date) formData.append('event_end_date', document.getElementById('dirEventEndDate').value);
  if (fieldsByKey.youth_party_date) formData.append('youth_party_date', document.getElementById('dirYouthDate').value);
  if (fieldsByKey.extra_days) appendEventDaysToFormData(formData, extraDays);
  if (fieldsByKey.dinner_time) formData.append('dinner_time', document.getElementById('dirDinnerTime').value);
  if (fieldsByKey.host_phone) formData.append('host_phone', document.getElementById('dirHostPhone').value);
  if (fieldsByKey.audio_title) formData.append('audio_title', document.getElementById('dirAudioTitle').value);
  if (fieldsByKey.artist_name) formData.append('artist_name', document.getElementById('dirArtistName').value);

  if (fieldsByKey.poster_url) {
    const posterFile = document.getElementById('dirPosterFile').files[0];
    if (posterFile) formData.append('poster', posterFile);
  }
  if (fieldsByKey.audio_url) {
    const audioFile = document.getElementById('dirAudioFile').files[0];
    if (audioFile) formData.append('audio', audioFile);
  }
  if (fieldsByKey.artist_image_url) {
    const artistImageFile = document.getElementById('dirArtistImageFile').files[0];
    if (artistImageFile) formData.append('artist_image', artistImageFile);
  }

  await postDirectAdd(formData, type, {
    summary: {
      title: fieldsByKey.title ? document.getElementById('dirTitle').value.trim() : '',
      names: honorees.map(h => h.name),
      town,
      date: eventDate
    }
  });
}

/**
 * يرسل نموذج النشر المباشر. الخادم قد يرفضه بـ409 POSSIBLE_DUPLICATE (لا يُنشأ
 * صفّ)؛ عندها تُفتح نافذة المقارنة ويحتفظ النموذج والمسودّة بكل ما كُتب، و«نشر
 * رغم ذلك» يعيد إرسال FormData نفسها مع confirm_duplicate=1.
 */
async function postDirectAdd(formData, type, { confirmDuplicate = false, summary = {} } = {}) {
  const btn = document.getElementById('dirSubmitBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري النشر...';
  if (confirmDuplicate) formData.set('confirm_duplicate', '1');

  try {
    // رمز الإدارة (adminFetch) هو ما يفتح باب النشر الفوري؛ الاعتماد الفعلي
    // يبقى على بلدة الأدمن (isAdminForTown) لا على الدور وحده — events.routes.js.
    const res = await adminFetch('/api/events', {
      method: 'POST',
      body: formData
    });
    const data = await res.json();

    if (data.success) {
      // خارج بلدات الأدمن تدخل المناسبة الطابور ولا تُنشر — الرسالة من الخادم لا نصّ احتفالي ثابت.
      alert(data.status === 'pending'
        ? (data.message || 'تم استلام المناسبة وهي بانتظار المراجعة')
        : '🎉 تم نشر المناسبة بنجاح كمعتمدة مباشرة!');
      discardDirectAddDraft();
      renderDirectAddFields(type);
      switchAdminTab('tabEvents');
      fetchKPIStats();
      fetchAdminEvents();
    } else if (data.details?.code === 'POSSIBLE_DUPLICATE') {
      openDuplicateModal({
        context: 'direct-add',
        duplicates: data.details.duplicates || [],
        message: data.message,
        current: summary,
        formData,
        type
      });
    } else {
      alert(data.message || 'حدث خطأ');
    }
  } catch (e) {
    alert('تعذر النشر');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-check-double"></i> اعتماد ونشر المناسبة فوراً';
  }
}

// 5. Send Broadcast Notification (stories 22-27)
const BROADCAST_TONE_HINTS = {
  info: 'نغمة عادية للتنبيهات والأخبار العامة',
  urgent: 'نغمة عاجلة — تبرز بلون تحذيري وتنبيه فوري',
  solemn: 'نغمة وقورة — للأخبار الحزينة ومناسبات العزاء'
};

const BROADCAST_DURATION_HINTS = {
  hour: 'يظهر في الشريط أعلى الشاشة لمدة ساعة واحدة، ويبقى في مركز الإشعارات',
  day: 'يظهر في الشريط أعلى الشاشة لمدة يوم كامل، ويبقى في مركز الإشعارات',
  '3_days': 'يظهر في الشريط أعلى الشاشة لمدة ٣ أيام، ويبقى في مركز الإشعارات',
  week: 'يظهر في الشريط أعلى الشاشة لمدة أسبوع، ويبقى في مركز الإشعارات',
  none: 'تعميم هادئ: لا يظهر في الشريط الإخباري (بلا شريط)، ويبقى في مركز الإشعارات فقط'
};

function selectBroadcastTone(tone) {
  const input = document.getElementById('broadcastToneInput');
  if (input) input.value = tone;
  document.querySelectorAll('#broadcastToneGroup .tone-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tone === tone);
  });
  const hint = document.getElementById('broadcastToneHint');
  if (hint && BROADCAST_TONE_HINTS[tone]) {
    hint.textContent = BROADCAST_TONE_HINTS[tone];
  }
}

function selectBroadcastDuration(duration) {
  const input = document.getElementById('broadcastDurationInput');
  if (input) input.value = duration;
  document.querySelectorAll('#broadcastDurationGroup .duration-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.duration === duration);
  });
  const hint = document.getElementById('broadcastDurationHint');
  if (hint && BROADCAST_DURATION_HINTS[duration]) {
    hint.textContent = BROADCAST_DURATION_HINTS[duration];
  }
}

/**
 * محافظات بلدات الأدمن (تذكرة #128): اسم المحافظة بندٌ واحد يوسّعه الخادم
 * (`resolveBroadcastTowns`) إلى بلداتها النشطة ثم يقاطعه بنطاق الأدمن — فلا
 * يصل البثّ إلا إلى بلدات هذا الأدمن في تلك المحافظة. المصدر `GET /api/towns`
 * (`REGIONS`) لا أسماء مكتوبة هنا؛ وبلا هذا المصدر يبقى المنتقي بلدات فقط.
 */
function broadcastRegionsFor(myTowns) {
  return REGIONS
    .filter(region => Array.isArray(region.towns) && region.towns.some(town => myTowns.includes(town)))
    .map(region => region.name);
}

/** كل المحافظات النشطة — قائمة السوبر أدمن، من `GET /api/towns` أيضاً. */
function allBroadcastRegionNames() {
  return REGIONS.map(region => region && region.name).filter(Boolean);
}

/**
 * «كل المناطق» و«كل بلدات <المحافظة>» خياران متعارضان (تذكرة #128): اختيار
 * أحدهما يُلغي الآخر، فيبقى ما سيُرسَل صريحاً بلا حالة ملتبسة. و«كل المناطق»
 * تعني حرفياً ما كان البثّ يفعله قبل التذكرة: بلا `towns` في الطلب = صفّ عام.
 */
function handleBroadcastGlobalToggle(checkbox) {
  if (!checkbox.checked) return;
  document.querySelectorAll('.broadcast-region-check').forEach(item => { item.checked = false; });
}

function handleBroadcastRegionToggle(checkbox) {
  if (!checkbox.checked) return;
  const globalCheck = document.querySelector('.broadcast-global-check');
  if (globalCheck) globalCheck.checked = false;
}

function renderBroadcastComposer() {
  const scopeNotice = document.getElementById('broadcastScopeNotice');
  const townsGroup = document.getElementById('broadcastTownsGroup');
  const townsPicker = document.getElementById('broadcastTownsPicker');
  const targetsHint = document.getElementById('broadcastTargetsHint');
  const titleInput = document.getElementById('broadcastTitleInput');
  const messageInput = document.getElementById('broadcastMessageInput');
  const submitBtn = document.getElementById('sendBroadcastBtn');

  if (!scopeNotice) return;

  const isSuper = isSuperAdminRole();
  if (isSuper) {
    scopeNotice.style.display = 'flex';
    scopeNotice.className = 'admin-scope-banner';
    scopeNotice.innerHTML = '<i class="fa-solid fa-earth-africa"></i> بث عام وشامل — بلا اختيار يصل تعميمك إلى كل المنصة، واختيار محافظة يحصره في بلداتها النشطة';
    if (targetsHint) {
      targetsHint.textContent = 'اترك «كل المناطق» مختاراً للبثّ العام، أو اختر محافظة فيصل تعميمك إلى بلداتها النشطة وحدها — صفّ لكل بلدة.';
    }
    // بلا محافظات محمّلة (`GET /api/towns` لم يصل) يبقى البثّ عاماً كما كان.
    const allRegions = allBroadcastRegionNames();
    if (townsGroup && townsPicker && allRegions.length) {
      townsGroup.style.display = 'block';
      townsPicker.innerHTML = `
        <label class="ot-check">
          <input type="checkbox" class="broadcast-global-check" checked onchange="handleBroadcastGlobalToggle(this)"> كل المناطق (بث عام)
        </label>
      ` + allRegions.map(region => `
        <label class="ot-check">
          <input type="checkbox" class="broadcast-region-check" value="${escapeHtml(region)}" onchange="handleBroadcastRegionToggle(this)"> كل بلدات ${escapeHtml(region)}
        </label>
      `).join('');
    } else if (townsGroup) {
      townsGroup.style.display = 'none';
    }
    if (titleInput) titleInput.disabled = false;
    if (messageInput) messageInput.disabled = false;
    if (submitBtn) submitBtn.disabled = false;
    document.querySelectorAll('#broadcastToneGroup .tone-btn, #broadcastDurationGroup .duration-btn').forEach(b => { b.disabled = false; });
    return;
  }

  const myTowns = deriveScopedTowns();
  if (!myTowns.length) {
    scopeNotice.style.display = 'flex';
    scopeNotice.className = 'admin-scope-banner scope-banner-empty';
    scopeNotice.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> لا يمكنك إرسال تعميم لأن حسابك لا يملك أي بلدة مُسنَدة حالياً. تواصل مع السوبر أدمن لإسناد بلدة لحسابك.';
    if (townsGroup) townsGroup.style.display = 'none';
    if (titleInput) titleInput.disabled = true;
    if (messageInput) messageInput.disabled = true;
    if (submitBtn) submitBtn.disabled = true;
    document.querySelectorAll('#broadcastToneGroup .tone-btn, #broadcastDurationGroup .duration-btn').forEach(b => { b.disabled = true; });
    return;
  }

  scopeNotice.style.display = 'flex';
  scopeNotice.className = 'admin-scope-banner';
  scopeNotice.innerHTML = `<i class="fa-solid fa-map-location-dot"></i> نطاق البث الخاص بك: ${myTowns.map(escapeHtml).join(' · ')}`;
  if (targetsHint) {
    targetsHint.textContent = 'اختر بلدة أو محافظة (بند «كل بلدات المحافظة» — يبلغ بلداتك أنت في تلك المحافظة وحدها)، أو اترك الكل دون تحديد للبث لكافة بلداتك المُسنَدة.';
  }

  if (townsGroup && townsPicker) {
    townsGroup.style.display = 'block';
    // البلدات أولاً، ثم بند «كل بلدات <المحافظة>» لكل محافظة يملك فيها الأدمن
    // بلدة (تذكرة #128) — قيمة البند اسم المحافظة نفسه، والخادم يوسّعه.
    const regions = broadcastRegionsFor(myTowns);
    townsPicker.innerHTML = myTowns.map(town => `
      <label class="ot-check">
        <input type="checkbox" class="broadcast-town-check" value="${escapeHtml(town)}"> ${escapeHtml(town)}
      </label>
    `).join('') + regions.map(region => `
      <label class="ot-check">
        <input type="checkbox" class="broadcast-region-check" value="${escapeHtml(region)}"> كل بلدات ${escapeHtml(region)}
      </label>
    `).join('');
  }

  if (titleInput) titleInput.disabled = false;
  if (messageInput) messageInput.disabled = false;
  if (submitBtn) submitBtn.disabled = false;
  document.querySelectorAll('#broadcastToneGroup .tone-btn, #broadcastDurationGroup .duration-btn').forEach(b => { b.disabled = false; });
}

async function handleSendBroadcast(e) {
  e.preventDefault();

  if (!isSuperAdminRole() && deriveScopedTowns().length === 0) {
    showAdminNotice('لا يمكنك إرسال تعميم لأن حسابك لا يملك أي بلدة مُسنَدة حالياً.', 'تنبيه');
    return;
  }

  const title = (document.getElementById('broadcastTitleInput')?.value || '').trim();
  const message = (document.getElementById('broadcastMessageInput')?.value || '').trim();
  const tone = (document.getElementById('broadcastToneInput')?.value || '').trim() || 'info';
  const duration = (document.getElementById('broadcastDurationInput')?.value || '').trim() || 'day';
  const btn = document.getElementById('sendBroadcastBtn');

  const payload = {
    message,
    tone,
    duration
  };
  if (title) payload.title = title;

  // البلدات والمحافظات في القائمتين معاً: اسم المحافظة يُرسَل كما هو ويوسّعه
  // الخادم. بلا أي اختيار يبقى `towns` غائباً = بثّ عام واحد — سلوك السوبر أدمن
  // قبل التذكرة حرفياً، وسلوك «كل المناطق» المختارة عمداً.
  const checkedTowns = Array.from(
    document.querySelectorAll('.broadcast-town-check:checked, .broadcast-region-check:checked')
  ).map(cb => cb.value);
  if (checkedTowns.length > 0) {
    payload.towns = checkedTowns;
  }

  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري البث...';

  try {
    const res = await adminFetch('/api/admin/broadcast', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    if (data.success) {
      showAdminNotice('📢 تم بث الإشعار بنجاح لجميع المستخدمين المستهدفين!', 'تم البث');
      const msgInp = document.getElementById('broadcastMessageInput');
      if (msgInp) msgInp.value = '';
      const titleInp = document.getElementById('broadcastTitleInput');
      if (titleInp) titleInp.value = '';
      selectBroadcastTone('info');
      selectBroadcastDuration('day');
      // إعادة بناء المنتقي لا تفريغه فقط: السوبر أدمن يعود إلى «كل المناطق».
      renderBroadcastComposer();
    } else {
      showAdminNotice(data.message || 'فشل إرسال البث', 'خطأ في البث');
    }
  } catch (err) {
    showAdminNotice('تعذر الاتصال بالخادم', 'خطأ');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> إرسال البث الآن';
  }
}

// 6. Comments Moderation — حجب لا حذف (#20 قصص 26-27-37-39)
async function fetchAdminComments() {
  try {
    const res = await adminFetch('/api/admin/comments');
    const data = await res.json();

    if (data.success) {
      renderAdminComments(data.comments);
    }
  } catch (e) {
    console.error('Comments error:', e);
  }
}

function renderAdminComments(comments) {
  const container = document.getElementById('adminCommentsList');
  if (!container) return;

  if (!comments.length) {
    container.innerHTML = '<p style="color:var(--text-dim); text-align:center; padding:20px;">لا توجد تعليقات</p>';
    return;
  }

  const STATUS_LABEL = { pending: 'بانتظار المراجعة 🟡', approved: 'ظاهرة 🟢', hidden: 'محجوبة 🔴' };
  const STATUS_CLASS = { pending: 'pending', approved: 'approved', hidden: 'rejected' };

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>المرسل</th>
          <th>الرتبة</th>
          <th>نص التهنئة / الرسالة</th>
          <th>المناسبة</th>
          <th>الحالة</th>
          <th>التاريخ</th>
          <th>الإجراء</th>
        </tr>
      </thead>
      <tbody>
        ${comments.map(c => `
          <tr>
            <td><strong>${escapeHtml(c.sender_name)}</strong></td>
            <td><span style="color:var(--gold-main);">${escapeHtml(c.badge_title || '')}</span></td>
            <td>${escapeHtml(c.message)}</td>
            <td style="font-size:0.8rem; color:var(--text-dim);">${escapeHtml(c.event_title || '')}</td>
            <td>
              <span class="status-tag ${STATUS_CLASS[c.status] || 'pending'}">${STATUS_LABEL[c.status] || c.status}</span>
              ${c.status === 'hidden' && c.moderated_at ? `<div style="font-size:0.72rem; color:var(--text-dim); margin-top:4px;">حجبها المشرف رقم ${c.moderated_by ?? '—'} بتاريخ ${new Date(c.moderated_at).toLocaleString('ar-EG')}</div>` : ''}
            </td>
            <td style="font-size:0.75rem; color:var(--text-dim);">${new Date(c.created_at).toLocaleDateString('ar-EG')}</td>
            <td>
              ${c.status === 'hidden'
                ? `<button class="btn-approve" style="flex:none; padding:8px 12px;" onclick="moderateComment(${c.event_id}, ${c.id}, 'approve')"><i class="fa-solid fa-eye"></i> إظهار</button>`
                : `<button class="btn-delete" onclick="moderateComment(${c.event_id}, ${c.id}, 'reject')" title="حجب الرسالة"><i class="fa-solid fa-eye-slash"></i></button>`}
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

/**
 * حجب أو رفع حجب عبر PATCH /api/events/:id/congratulations/:cid — نفس مسار
 * `assertCanManageEvent` القائم أصلاً، لا مسار DELETE مُزال. action='reject'
 * يضبط status='hidden' مع moderated_by/moderated_at (حجب لا حذف)، و'approve'
 * يرفعه. الكاتب يبقى يرى رسالته في صفحته ولا يُخطَر (قصة 39).
 */
async function moderateComment(eventId, cid, action) {
  if (action === 'reject' && !confirm('حجب هذه الرسالة؟ ستبقى ظاهرة لكاتبها في صفحته ولا تُحذف نهائياً.')) return;
  try {
    const res = await adminFetch(`/api/events/${eventId}/congratulations/${cid}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action })
    });
    const data = await res.json();
    if (data.success) {
      fetchAdminComments();
      fetchKPIStats();
    } else {
      alert(data.message || 'تعذّر تنفيذ الإجراء');
    }
  } catch (e) {
    alert('تعذر الاتصال بالخادم');
  }
}

// 7. Users List
async function fetchAdminUsers() {
  try {
    const res = await adminFetch('/api/admin/users');
    const data = await res.json();

    if (data.success) {
      allAdminUsers = data.users;
      renderAdminUsersList();
    }
  } catch (e) {
    console.error('Users error:', e);
  }
}

/** فلترة برقم الهاتف أو الاسم فوق القائمة المجلوبة أصلاً — لا نداء خادم جديد (قصة #83). */
function handleAdminUserSearch() {
  adminUserSearchKeyword = document.getElementById('adminUserSearch').value.trim();
  renderAdminUsersList();
}

function renderAdminUsersList() {
  const container = document.getElementById('adminUsersList');
  if (!container) return;

  const keyword = adminUserSearchKeyword.trim();
  const users = keyword
    ? allAdminUsers.filter(u => u.phone_number.includes(keyword) || u.full_name.includes(keyword))
    : allAdminUsers;

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>#</th>
          <th>الاسم الكامل</th>
          <th>رقم الهاتف</th>
          <th>البلدة / العشيرة</th>
          <th>الرتبة</th>
          <th>الإجراء</th>
        </tr>
      </thead>
      <tbody>
        ${users.map(u => `
          <tr>
            <td>${u.id}</td>
            <td><strong>${escapeHtml(u.full_name)}</strong></td>
            <td><a href="tel:${u.phone_number}" style="color:var(--gold-main);">${u.phone_number}</a></td>
            <td>${escapeHtml(u.clan_town || '')}</td>
            <td><span style="color:${u.role === 'super_admin' ? 'var(--warn-yellow)' : u.role === 'admin' ? 'var(--gold-main)' : 'var(--success-green)'}; font-weight:700;">${u.role === 'super_admin' ? '👑 سوبر أدمن' : u.role === 'admin' ? 'أدمن' : 'مستخدم'}</span></td>
            <td>
              ${u.role === 'user'
                ? `<button type="button" class="admin-btn-primary" style="padding:6px 12px; font-size:0.8rem;" onclick="handleChangeUserRole(${u.id}, 'admin', 'ترقية هذا المستخدم إلى أدمن؟')"><i class="fa-solid fa-user-shield"></i> ترقية إلى أدمن</button>`
                : ''}
              <button type="button" class="admin-btn-ghost" style="padding:6px 12px; font-size:0.8rem;" onclick="viewUserAnalytics(${u.id})"><i class="fa-solid fa-chart-line"></i> سجل التتبّع</button>
              ${isSuperAdminRole() && u.role !== 'super_admin'
                ? `<button type="button" class="btn-reject" style="padding:6px 12px; font-size:0.8rem;" onclick="handleDeleteAdminUser(${u.id})"><i class="fa-solid fa-trash-can"></i> حذف الحساب</button>`
                : ''}
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

/**
 * ترقية مستخدم إلى أدمن أو إلغاء صلاحيات أدمن — نداء واحد لـ
 * PATCH /admin/users/:id/role يشترك فيه الاتجاهان، يفترقان فقط بالرتبة
 * الهدف ونص التأكيد (قصة 31، 36). ترقية جديدة لن تُرى ولا تُعتمَد حتى تُسنَد
 * لها بلدة عبر تبويب "الأدمن والبلدات".
 */
async function handleChangeUserRole(userId, role, confirmText) {
  if (!confirm(confirmText)) return;
  try {
    const res = await adminFetch(`/api/admin/users/${userId}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role })
    });
    const data = await res.json();
    if (data.success) {
      alert(data.message || (role === 'admin' ? 'تمت الترقية بنجاح' : 'تم إلغاء صلاحيات الإدارة بنجاح'));
      await fetchAdminUsers();
      await fetchAdminAdmins();
    } else {
      alert(data.message || (role === 'admin' ? 'تعذّرت الترقية' : 'تعذّر إلغاء الصلاحيات'));
    }
  } catch (e) {
    alert('تعذر الاتصال بالخادم');
  }
}

/**
 * حذف حساب نهائياً من تبويب المستخدمين — تنفيذ طلب حذف وصل من التطبيق أو من
 * صفحة الويب العامة. سوبر أدمن وحده، وصفّ السوبر أدمن نفسه لا يعرض الزرّ
 * أصلاً (احتياط إضافي فوق رفض الخادم حذف النفس). تأكيدان صريحان لأن الحذف
 * لا رجعة فيه: الثاني وحده يذكر أن المناسبات تبقى بلا اسم ناشر.
 */
async function handleDeleteAdminUser(userId) {
  const user = allAdminUsers.find(u => u.id === userId);
  const label = user ? `${user.full_name} (${user.phone_number})` : `#${userId}`;

  if (!confirm(`حذف حساب «${label}» نهائياً؟`)) return;
  if (!confirm('هذا الإجراء لا يمكن التراجع عنه. سيُحذف الحساب وبياناته الشخصية، وستبقى مناسباته المنشورة على المنصة بلا اسم ناشر.\n\nتأكيد الحذف النهائي؟')) return;

  try {
    const res = await adminFetch(`/api/admin/users/${userId}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      alert(data.message || 'تم حذف الحساب');
      await fetchAdminUsers();
    } else {
      alert(data.message || 'تعذّر حذف الحساب');
    }
  } catch (e) {
    alert('تعذر الاتصال بالخادم');
  }
}

// 8. Occasion Types Management (super_admin only)
async function fetchOccasionTypes() {
  try {
    const res = await adminFetch('/api/admin/occasion-types');
    const data = await res.json();

    // الرمز المخزَّن قد يدّعي super_admin وهو ادّعاء قديم — 403 هنا حقيقة
    // راهنة من الخادم، فتُعرض برسالته العربية بدل شاشة مكسورة أو صمت.
    if (res.status === 403) {
      renderOccasionTypesForbidden(data.message);
      return;
    }

    if (data.success) {
      allOccasionTypes = data.types;
      renderOccasionTypesNotice(data.notice);
      renderOccasionTypesList();
      // زرّ «صور الأرشيف» على بطاقات المناسبات يقرأ archive_gallery من هذه
      // القائمة — والمناسبات قد تكون رُسمت قبل وصولها (النداءان متوازيان).
      if (allAdminEvents.length) renderAdminEvents();
    } else {
      alert(data.message || 'تعذر تحميل أنواع المناسبات');
    }
  } catch (e) {
    console.error('Occasion types error:', e);
  }
}

function renderOccasionTypesNotice(notice) {
  const el = document.getElementById('occasionTypesNotice');
  if (!el) return;
  if (notice) {
    el.style.display = 'block';
    el.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(notice)}`;
  } else {
    el.style.display = 'none';
    el.innerHTML = '';
  }
}

/*
 * ٤٠٣ هنا سببان لا سبب واحد: `authenticate` ترميه على جلسة منتهية، و
 * `requireSuperAdmin` ترميه على صلاحية ناقصة — بنفس الرمز. لذلك لا يُخفى
 * التبويب هنا: إخفاؤه يجعل انتهاء جلسة عادي (وهو يقع كل مرة ينتهي فيها عمر
 * الرمز) يبدو كأن الميزة اختفت، ويحبس رسالتها في لوحة لم يعد يمكن الوصول
 * إليها أصلاً. الإخفاء الوحيد يبقى عند الدخول حسب الدور. والتمييز بين
 * السببين يقرأه المستخدم من نصّ الخادم نفسه، فلا يطابق العميل عليه.
 */
function renderOccasionTypesForbidden(message) {
  closeOccasionTypeForm();
  const container = document.getElementById('occasionTypesList');
  if (container) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-lock" style="font-size: 2.2rem; color: var(--danger-red); margin-bottom: 10px;"></i>
        <p>${escapeHtml(message || 'صلاحيات المدير العام مطلوبة')}</p>
        <button class="btn-approve" style="flex:none; width:auto; margin-top:14px;" onclick="fetchOccasionTypes()">
          <i class="fa-solid fa-rotate"></i> إعادة المحاولة
        </button>
      </div>
    `;
  }
}

function renderOccasionTypesList() {
  const container = document.getElementById('occasionTypesList');
  if (!container) return;

  if (!allOccasionTypes.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-folder-open" style="font-size: 2.2rem; color: var(--gold-main); margin-bottom: 10px;"></i>
        <p>لا توجد أنواع مناسبات بعد</p>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>النوع</th>
          <th>النغمة</th>
          <th>الترتيب</th>
          <th>الحالة</th>
          <th>يظهر على النسخ المنشورة؟</th>
          <th>الحقول</th>
          <th>التفاعلات</th>
          <th>الرسائل الجاهزة</th>
          <th>المناسبات</th>
          <th>الإجراء</th>
        </tr>
      </thead>
      <tbody>
        ${allOccasionTypes.map(t => `
          <tr>
            <td>
              <span style="display:inline-flex; align-items:center; gap:8px;">
                <span style="width:20px; height:20px; border-radius:6px; display:inline-block; background:${escapeHtml(t.color)}; border:1px solid var(--admin-card-border);"></span>
                <span style="font-size:1.1rem;">${escapeHtml(t.icon)}</span>
                <strong>${escapeHtml(t.name)}</strong>
              </span>
            </td>
            <td>${t.tone === 'solemn' ? 'وقورة' : 'احتفالية'}</td>
            <td>${t.position}</td>
            <td><span class="status-tag ${t.is_active ? 'approved' : 'rejected'}">${t.is_active ? 'نشِط' : 'معطَّل'}</span></td>
            <td><span class="status-tag ${t.legacy_client_supported ? 'approved' : 'pending'}">${t.legacy_client_supported ? 'يظهر' : 'لا يظهر'}</span></td>
            <td>${t.fields.length}</td>
            <td>${t.reactions.length}</td>
            <td>${(t.messages || []).length}</td>
            <td>${t.events_count}</td>
            <td style="white-space:nowrap;">
              <button class="btn-approve" style="flex:none; padding:8px 12px;" onclick="openOccasionTypeMessages(${t.id})" title="الرسائل الجاهزة"><i class="fa-solid fa-comments"></i> الرسائل</button>
              <button class="btn-approve" style="flex:none; padding:8px 12px;" onclick="openOccasionTypeForm(${t.id})"><i class="fa-solid fa-pen"></i> تعديل</button>
              <button class="btn-delete" onclick="deleteOccasionType(${t.id})" title="حذف">
                <i class="fa-solid fa-trash"></i>
              </button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function openOccasionTypeForm(id) {
  editingOccasionTypeId = id || null;
  const wrapper = document.getElementById('occasionTypeFormWrapper');
  const title = document.getElementById('occasionTypeFormTitle');
  const form = document.getElementById('occasionTypeForm');
  form.reset();

  const type = id ? allOccasionTypes.find(t => t.id === id) : null;

  title.innerHTML = type
    ? `<i class="fa-solid fa-pen"></i> تعديل نوع: ${escapeHtml(type.name)}`
    : `<i class="fa-solid fa-plus"></i> نوع مناسبة جديد`;

  document.getElementById('otId').value = type ? type.id : '';
  document.getElementById('otName').value = type ? type.name : '';
  document.getElementById('otIcon').value = type ? type.icon : '';
  document.getElementById('otColor').value = type ? type.color : '#0369a1';
  document.getElementById('otPosition').value = type ? type.position : 0;
  document.getElementById('otTone').value = type ? type.tone : 'festive';
  document.getElementById('otCongratsLabel').value = type ? type.congratulations_label : '';
  document.getElementById('otBadgeTitle').value = type ? (type.default_badge_title || '') : '';
  document.getElementById('otIsActive').checked = type ? Boolean(type.is_active) : true;
  renderIconPicker('otIconPicker', 'otIcon', OCCASION_TYPE_ICONS);
  document.getElementById('otCreatesCollision').checked = type ? Boolean(type.creates_collision) : false;
  document.getElementById('otWarnsOthers').checked = type ? Boolean(type.warns_others) : false;
  document.getElementById('otPremoderate').checked = type ? Boolean(type.premoderate_messages) : false;
  document.getElementById('otShowCongrats').checked = type ? Boolean(type.show_congratulations_count) : true;
  document.getElementById('otShowFollowers').checked = type ? Boolean(type.show_followers_count) : true;
  document.getElementById('otShowViews').checked = type ? Boolean(type.show_views_count) : true;
  document.getElementById('otArchiveGallery').checked = type ? Boolean(type.archive_gallery) : false;
  // تأكيد الحضور (تذكرة #168) — مطفأ عند الإنشاء كالأرشيف، والعدّاد مفتوح افتراضاً.
  document.getElementById('otRsvpEnabled').checked = type ? Boolean(type.rsvp_enabled) : false;
  document.getElementById('otShowRsvpCount').checked = type ? Boolean(type.show_rsvp_count) : true;
  // نافذة البقاء في التغذية (#167) — رقم 0..30، افتراضه 0 عند الإنشاء.
  document.getElementById('otFeedLingerDays').value = type ? (Number(type.feed_linger_days) || 0) : 0;
  // يبدأ مطفأً عمداً عند الإنشاء — لا يظهر على أي تطبيق منشور اليوم إلا بعد
  // إصدار نسخة تدعمه، ولا يُقلَب هنا تلقائياً حتى عند التعديل.
  document.getElementById('otLegacySupported').checked = type ? Boolean(type.legacy_client_supported) : false;

  renderOccasionTypeFieldsEditor(type ? type.fields : []);
  renderOccasionTypeReactionsEditor(type ? type.reactions : []);

  wrapper.style.display = 'block';
  wrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeOccasionTypeForm() {
  editingOccasionTypeId = null;
  const wrapper = document.getElementById('occasionTypeFormWrapper');
  if (wrapper) wrapper.style.display = 'none';
  const form = document.getElementById('occasionTypeForm');
  if (form) form.reset();
}

/** يعرض الحقول السبعة عشر كلها دوماً، مملوءة من إعداد النوع القائم إن وُجد. */
function renderOccasionTypeFieldsEditor(existingFields) {
  const byKey = {};
  (existingFields || []).forEach(f => { byKey[f.field_key] = f; });

  const container = document.getElementById('occasionTypeFieldsEditor');
  container.innerHTML = OCCASION_FIELDS.map((def, index) => {
    const existing = byKey[def.key];
    const isVisible = existing ? existing.is_visible : def.core;
    const isRequired = existing ? existing.is_required : false;
    const label = existing ? existing.label : def.label;
    const position = existing ? existing.position : index + 1;

    return `
      <div class="ot-field-row" data-field-key="${def.key}">
        <span class="ot-field-key">${escapeHtml(def.label)}${def.core ? ' <span class="ot-core-badge">أساسي</span>' : ''}</span>
        <input type="text" class="ot-field-label" value="${escapeHtml(label)}" placeholder="التسمية">
        <label class="ot-check"><input type="checkbox" class="ot-field-visible" ${isVisible ? 'checked' : ''} ${def.core ? 'disabled' : ''} onchange="handleOccasionFieldVisibilityChange(this)"> ظاهر</label>
        <label class="ot-check"><input type="checkbox" class="ot-field-required" ${isRequired ? 'checked' : ''} onchange="handleOccasionFieldRequiredChange(this)"> إجباري</label>
        <input type="number" class="ot-field-position" value="${position}" step="1">
      </div>
    `;
  }).join('');
}

/** حقل مخفي وإجباري معاً مرفوض — إلغاء «ظاهر» يلغي «إجباري» تلقائياً. */
function handleOccasionFieldVisibilityChange(checkbox) {
  if (!checkbox.checked) {
    const requiredCheckbox = checkbox.closest('.ot-field-row').querySelector('.ot-field-required');
    if (requiredCheckbox) requiredCheckbox.checked = false;
  }
}

/** وسم حقل كإجباري يفرض ظهوره — لا يُسمح بالتركيبة المعاكسة. */
function handleOccasionFieldRequiredChange(checkbox) {
  if (checkbox.checked) {
    const visibleCheckbox = checkbox.closest('.ot-field-row').querySelector('.ot-field-visible');
    if (visibleCheckbox) visibleCheckbox.checked = true;
  }
}

function collectOccasionTypeFields() {
  const rows = document.querySelectorAll('#occasionTypeFieldsEditor .ot-field-row');
  return Array.from(rows).map(row => ({
    field_key: row.dataset.fieldKey,
    label: row.querySelector('.ot-field-label').value.trim(),
    is_visible: row.querySelector('.ot-field-visible').checked,
    is_required: row.querySelector('.ot-field-required').checked,
    position: parseInt(row.querySelector('.ot-field-position').value, 10) || 0
  }));
}

/** قائمة فارغة صالحة تماماً ومقصودة — لا اختيار إلزامي هنا (عزا بلا تفاعلات). */
function renderOccasionTypeReactionsEditor(existingReactions) {
  const selected = new Set(existingReactions || []);
  const container = document.getElementById('occasionTypeReactionsEditor');
  container.innerHTML = Object.keys(REACTION_TYPES_LABELS).map(type => `
    <label class="ot-check ot-reaction-check">
      <input type="checkbox" class="ot-reaction" value="${type}" ${selected.has(type) ? 'checked' : ''}>
      ${REACTION_TYPES_LABELS[type]}
    </label>
  `).join('');
}

function collectOccasionTypeReactions() {
  return Array.from(document.querySelectorAll('#occasionTypeReactionsEditor .ot-reaction:checked')).map(cb => cb.value);
}

async function handleOccasionTypeSubmit(e) {
  e.preventDefault();
  const btn = document.getElementById('otSubmitBtn');

  const fields = collectOccasionTypeFields();

  const missingCore = OCCASION_FIELDS.filter(f => f.core).some(coreField => {
    const field = fields.find(f2 => f2.field_key === coreField.key);
    return !field || !field.is_visible;
  });
  if (missingCore) {
    alert('لا يمكن حفظ نوع مناسبة بلا أصحاب المناسبة والبلدة وتاريخ المناسبة ظاهرة');
    return;
  }
  if (fields.some(f => f.is_required && !f.is_visible)) {
    alert('لا يمكن أن يكون حقل إجبارياً وهو مخفي في الوقت نفسه');
    return;
  }

  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري الحفظ...';

  const payload = {
    name: document.getElementById('otName').value.trim(),
    icon: document.getElementById('otIcon').value.trim(),
    color: document.getElementById('otColor').value,
    position: parseInt(document.getElementById('otPosition').value, 10) || 0,
    is_active: document.getElementById('otIsActive').checked,
    tone: document.getElementById('otTone').value,
    congratulations_label: document.getElementById('otCongratsLabel').value.trim(),
    default_badge_title: document.getElementById('otBadgeTitle').value.trim(),
    creates_collision: document.getElementById('otCreatesCollision').checked,
    warns_others: document.getElementById('otWarnsOthers').checked,
    premoderate_messages: document.getElementById('otPremoderate').checked,
    show_congratulations_count: document.getElementById('otShowCongrats').checked,
    show_followers_count: document.getElementById('otShowFollowers').checked,
    show_views_count: document.getElementById('otShowViews').checked,
    archive_gallery: document.getElementById('otArchiveGallery').checked,
    rsvp_enabled: document.getElementById('otRsvpEnabled').checked,
    show_rsvp_count: document.getElementById('otShowRsvpCount').checked,
    legacy_client_supported: document.getElementById('otLegacySupported').checked,
    // نافذة البقاء في التغذية (#167) — الخادم يرفض ما ليس عدداً صحيحاً 0..30.
    feed_linger_days: parseInt(document.getElementById('otFeedLingerDays').value, 10) || 0,
    fields,
    reactions: collectOccasionTypeReactions()
  };

  const id = document.getElementById('otId').value;

  try {
    const res = await adminFetch(id ? `/api/admin/occasion-types/${id}` : '/api/admin/occasion-types', {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    if (data.success) {
      alert(data.message || 'تم الحفظ بنجاح');
      closeOccasionTypeForm();
      await fetchOccasionTypes();
    } else {
      alert(data.message || 'حدث خطأ أثناء الحفظ');
    }
  } catch (err) {
    alert('تعذر الاتصال بالخادم');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-check"></i> حفظ نوع المناسبة';
  }
}

async function deleteOccasionType(id) {
  if (!confirm('هل أنت متأكد من حذف نوع المناسبة هذا؟ إن وُجدت مناسبات مرتبطة به سيُعطَّل بدلاً من حذفه.')) return;
  try {
    const res = await adminFetch(`/api/admin/occasion-types/${id}`, { method: 'DELETE' });
    const data = await res.json();
    alert(data.message || (data.success ? 'تم الحذف' : 'حدث خطأ'));
  } catch (e) {
    alert('تعذر الاتصال بالخادم');
  } finally {
    // ٤٠٩ عملية نجحت جزئياً على الخادم (تعطيل النوع) رغم فشل الطلب ظاهرياً —
    // القائمة تُعاد تحميلها دائماً كي تعكس الحالة الحقيقية لا رسالة الخطأ وحدها.
    await fetchOccasionTypes();
  }
}

// 9. الرسائل الجاهزة لكل نوع (تذكرة #170)
//
// المسارات `/api/admin/occasion-types/:id/messages` خلف `requireSuperAdmin`
// على الخادم، فاللوحة لا تقرّر الصلاحية: نداءٌ من أدمن بلدة يُردّ رسالةً
// عربية كما في بقية تبويب الأنواع.

/** يفتح محرّر رسائل نوع: يُظهر الصندوق ويجلب رسائله كلها (المطفأة أيضاً). */
async function openOccasionTypeMessages(typeId) {
  const wrapper = document.getElementById('occasionTypeMessagesWrapper');
  const title = document.getElementById('occasionTypeMessagesTitle');
  if (!wrapper || !title) return;

  occasionTypeMessagesTypeId = typeId;
  const type = allOccasionTypes.find(t => t.id === typeId);
  title.innerHTML = `<i class="fa-solid fa-comments"></i> الرسائل الجاهزة — ${escapeHtml(type ? type.name : '')}`;
  wrapper.style.display = 'block';
  wrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
  cancelOccasionTypeMessageEdit();
  await fetchOccasionTypeMessages(typeId);
}

async function fetchOccasionTypeMessages(typeId) {
  const container = document.getElementById('occasionTypeMessagesList');
  if (!container) return;
  container.innerHTML = '<div class="empty-state" style="padding:18px; text-align:center; color:var(--text-dim);">جاري التحميل...</div>';

  try {
    const res = await adminFetch(`/api/admin/occasion-types/${typeId}/messages`);
    const data = await res.json();
    if (!data.success) {
      container.innerHTML = `<div class="empty-state" style="padding:18px; text-align:center; color:var(--text-dim);">${escapeHtml(data.message || 'تعذّر تحميل الرسائل الجاهزة')}</div>`;
      return;
    }
    occasionTypeMessagesCache = data.messages || [];
    renderOccasionTypeMessages();
  } catch (e) {
    container.innerHTML = '<div class="empty-state" style="padding:18px; text-align:center; color:var(--text-dim);">تعذّر الاتصال بالخادم</div>';
  }
}

function renderOccasionTypeMessages() {
  const container = document.getElementById('occasionTypeMessagesList');
  if (!container) return;

  if (!occasionTypeMessagesCache.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding:26px; text-align:center; color:var(--text-dim);">
        <i class="fa-regular fa-comment-dots" style="font-size:2rem; color:var(--gold-main); margin-bottom:10px;"></i>
        <p>لا توجد رسائل جاهزة لهذا النوع بعد — أضف أولى الرسائل من النموذج تحته</p>
      </div>`;
    return;
  }

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>الترتيب</th>
          <th>الرسالة</th>
          <th>الحالة</th>
          <th>الإجراء</th>
        </tr>
      </thead>
      <tbody>
        ${occasionTypeMessagesCache.map(message => `
          <tr>
            <td>${message.position}</td>
            <td style="max-width:520px;">${escapeHtml(message.body)}</td>
            <td><span class="status-tag ${message.is_active ? 'approved' : 'rejected'}">${message.is_active ? 'نشِطة' : 'مطفأة'}</span></td>
            <td style="white-space:nowrap;">
              <button class="btn-approve" style="flex:none; padding:8px 12px;" onclick="editOccasionTypeMessage(${message.id})"><i class="fa-solid fa-pen"></i> تعديل</button>
              <button class="${message.is_active ? 'btn-delete' : 'btn-approve'}" style="flex:none; padding:8px 12px;" onclick="toggleOccasionTypeMessage(${message.id}, ${message.is_active ? 'false' : 'true'})">
                <i class="fa-solid ${message.is_active ? 'fa-toggle-off' : 'fa-toggle-on'}"></i> ${message.is_active ? 'إطفاء' : 'إظهار'}
              </button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

/** تعديل رسالة: النموذج نفسه يُعبَّأ، والزرّ يصير «حفظ التعديل». */
function editOccasionTypeMessage(messageId) {
  const message = occasionTypeMessagesCache.find(m => m.id === messageId);
  if (!message) return;
  editingOccasionTypeMessageId = message.id;
  document.getElementById('otmId').value = message.id;
  document.getElementById('otmBody').value = message.body;
  document.getElementById('otmPosition').value = message.position;
  document.getElementById('otmActive').checked = Boolean(message.is_active);
  document.getElementById('otmSubmitBtn').innerHTML = '<i class="fa-solid fa-check"></i> حفظ التعديل';
  document.getElementById('otmCancelBtn').style.display = 'inline-flex';
  document.getElementById('otmBody').focus();
}

function cancelOccasionTypeMessageEdit() {
  editingOccasionTypeMessageId = null;
  const form = document.getElementById('occasionTypeMessageForm');
  if (form) form.reset();
  const idField = document.getElementById('otmId');
  if (idField) idField.value = '';
  const active = document.getElementById('otmActive');
  if (active) active.checked = true;
  const submitBtn = document.getElementById('otmSubmitBtn');
  if (submitBtn) submitBtn.innerHTML = '<i class="fa-solid fa-plus"></i> إضافة رسالة';
  const cancelBtn = document.getElementById('otmCancelBtn');
  if (cancelBtn) cancelBtn.style.display = 'none';
}

function closeOccasionTypeMessages() {
  const wrapper = document.getElementById('occasionTypeMessagesWrapper');
  if (wrapper) wrapper.style.display = 'none';
  occasionTypeMessagesTypeId = null;
  occasionTypeMessagesCache = [];
  cancelOccasionTypeMessageEdit();
}

/** إضافة أو حفظ تعديل — المسار واحد لكل نوع، والفرق POST/PATCH. */
async function handleOccasionTypeMessageSubmit(event) {
  event.preventDefault();
  const typeId = occasionTypeMessagesTypeId;
  if (!typeId) return;

  const body = document.getElementById('otmBody').value.trim();
  if (!body) {
    alert('نصّ الرسالة مطلوب');
    return;
  }

  const positionValue = document.getElementById('otmPosition').value.trim();
  const payload = {
    body,
    is_active: document.getElementById('otmActive').checked
  };
  if (positionValue !== '') payload.position = parseInt(positionValue, 10);

  const editingId = editingOccasionTypeMessageId;
  try {
    const res = await adminFetch(
      editingId
        ? `/api/admin/occasion-types/${typeId}/messages/${editingId}`
        : `/api/admin/occasion-types/${typeId}/messages`,
      {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }
    );
    const data = await res.json();
    if (!data.success) {
      alert(data.message || 'تعذّر حفظ الرسالة');
      return;
    }
    cancelOccasionTypeMessageEdit();
    await fetchOccasionTypeMessages(typeId);
    // عدّاد العمود في جدول الأنواع يقرأ من القائمة المحمّلة — تُحدَّث كي لا يكذب.
    await fetchOccasionTypes();
  } catch (e) {
    alert('تعذّر الاتصال بالخادم');
  }
}

/** إطفاء/إظهار رسالة — PATCH على الحقل وحده، بلا لمس النصّ. */
async function toggleOccasionTypeMessage(messageId, isActive) {
  const typeId = occasionTypeMessagesTypeId;
  if (!typeId) return;
  try {
    const res = await adminFetch(`/api/admin/occasion-types/${typeId}/messages/${messageId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: isActive })
    });
    const data = await res.json();
    if (!data.success) {
      alert(data.message || 'تعذّر تحديث حالة الرسالة');
      return;
    }
    await fetchOccasionTypeMessages(typeId);
    await fetchOccasionTypes();
  } catch (e) {
    alert('تعذّر الاتصال بالخادم');
  }
}

// UI Navigation Helpers
function switchAdminTab(tabId) {
  document.querySelectorAll('.admin-tab-pane').forEach(p => p.classList.remove('active-pane'));
  document.querySelectorAll('.admin-nav-tabs .admin-tab-btn').forEach(b => b.classList.remove('active'));

  const target = document.getElementById(tabId);
  if (target) target.classList.add('active-pane');

  // مطابقة بـdata-tab لا بالفهرس — أزرار جديدة أُضيفت وبعضها مخفيّ حسب الدور،
  // فالفهرس الثابت القديم كان سيكسر بمجرد إضافة تبويب.
  const btn = document.querySelector(`.admin-nav-tabs .admin-tab-btn[data-tab="${tabId}"]`);
  if (btn) btn.classList.add('active');

  if (tabId === 'tabBroadcast') {
    renderBroadcastComposer();
  } else if (tabId === 'tabPeople') {
    loadAdminPeople();
  } else if (tabId === 'tabDiwans') {
    initAdminDiwansTab();
  } else if (tabId === 'tabAdminAlbums') {
    initAdminAlbumsTab();
  } else if (tabId === 'tabStories') {
    loadStoriesOrderMode();
    loadAdminStories();
    loadEntryPromoStorySetting();
  } else if (tabId === 'tabSettings') {
    fetchAdminSettings();
    fetchLiveEpisodes();
  } else if (tabId === 'tabAnalytics') {
    fetchActivityLog(1);
    fetchAdminAnalyticsCounts();
    fetchAdminAnalyticsOverview();
    fetchAdminAnalyticsDevices(1);
  }
}

// ======================================================================
// ألبومات الأعراس وطوابير الوسوم/البلاغات (ADR-0009)
// ======================================================================

const PHOTO_REPORT_REASON_LABELS = {
  privacy: 'خصوصية — أنا في الصورة',
  inappropriate: 'محتوى غير لائق',
  wrong_event: 'مناسبة خاطئة',
  other: 'سبب آخر'
};

function adminAlbumsNotice(message, ok = true) {
  const el = document.getElementById('adminAlbumsNotice');
  if (!el) return;
  el.textContent = message || '';
  el.style.display = message ? 'block' : 'none';
  el.style.color = ok ? 'var(--success)' : 'var(--danger)';
}

/**
 * ألبوم بلا مناسبة (2026-10): لا عنوان مناسبة له ولا «مناسبة #…» — صاحبه
 * `honoree_name` (اسم العريس من `people` لا من `title` الحرّ) وبلدته `town`.
 * يُرجع `{ name, town }` لهما كي يعرضهما رأس التفاصيل وبطاقة الألبوم مكان
 * عنوان المناسبة، و`null` لألبوم المناسبة فيبقى عرضه كما كان حرفياً.
 */
function adminAlbumHonoree(album) {
  if (!album || album.event_id !== null) return null;
  const name = String(album.honoree_name || (album.person && album.person.name) || '').trim();
  const town = String(album.town || '').trim();
  return name || town ? { name, town } : null;
}

/** سطر «أحمد · رهط» لصاحب الألبوم بلا مناسبة — وفارغ لألبوم المناسبة. */
function adminAlbumHonoreeLine(album) {
  const honoree = adminAlbumHonoree(album);
  return honoree ? [honoree.name, honoree.town].filter(Boolean).join(' · ') : '';
}

/**
 * One line for the albums picker: النوع — أصحاب المناسبة — البلدة — التاريخ (الحالة).
 *
 * `title` is a free-text field that usually carries nothing but the town name
 * («رهط»), while the honorees are the actual names of the event. So the honorees
 * win, `groom_name` is the legacy one-name fallback, and `title` is printed only
 * when neither names anybody — and not even then if it merely repeats the town
 * printed right after it. That duplicate («رهط — رهط») is the bug this fixes.
 */
function adminAlbumsEventLabel(evt) {
  const type = allOccasionTypes.find(item => Number(item.id) === Number(evt.occasion_type_id));
  const town = String(evt.town || '').trim();
  const honoreeNames = (Array.isArray(evt.honorees) ? evt.honorees : [])
    .map(person => (person && person.name ? String(person.name).trim() : ''))
    .filter(Boolean);

  let people = honoreeNames.join(' و ') || String(evt.groom_name || '').trim();
  if (!people) {
    const freeTitle = String(evt.title || '').trim();
    people = freeTitle && freeTitle !== town ? freeTitle : '';
  }
  if (!people) people = `مناسبة ${Number(evt.id)}`;

  const status = evt.status === 'approved' ? 'معتمدة' : evt.status === 'pending' ? 'معلّقة' : 'مرفوضة';
  const date = evt.event_date ? new Date(evt.event_date).toLocaleDateString('ar-EG') : '';

  const parts = [];
  if (type && type.name) parts.push(type.name);
  parts.push(people);
  if (town) parts.push(town);
  if (date) parts.push(date);
  return `${parts.join(' — ')} (${status})`;
}

/**
 * A small Arabic search key for this picker, local because the panel has no
 * shared one: the admin types «حوره» for «حورة» when the ta-marbuta is hard to
 * reach, and «احمد» should still find «أحمد». Arabic spelling is forgiving and
 * the picker should be too. Folds hamza carriers to a bare alef, ta-marbuta to
 * ha, alef-maqsura to ya, strips harakat and tatweel, drops the bidi marks
 * (U+200E/U+200F/…) that `toLocaleDateString('ar-EG')` puts inside a date so a
 * typed date never has to reproduce them, folds Arabic-Indic (٠-٩) and Extended
 * Arabic-Indic (۰-۹) digits to ASCII so «2026» finds the rendered «٢٠٢٦» from a
 * keyboard that types what it means, collapses whitespace and lowercases.
 * Applied to both the labels and the typed query.
 */
function adminAlbumsSearchKey(text) {
  return String(text == null ? '' : text)
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u0623\u0625\u0622]/g, '\u0627')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0649/g, '\u064A')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/[\u0660-\u0669]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, digit => String(digit.charCodeAt(0) - 0x06F0))
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Rebuilds the picker's options from `choices` (already filtered) — every label is escaped here. */
function renderAdminAlbumsEventOptions(choices) {
  const select = document.getElementById('adminAlbumsEventSelect');
  if (!select) return;
  select.innerHTML = choices.length
    ? choices.map(choice => `<option value="${Number(choice.id)}">${escapeHtml(choice.label)}</option>`).join('')
    : '<option value="">لا مناسبات من نوع يحمل ألبوماً في نطاقك</option>';
}

/**
 * The picker's real search: every typed word must appear in the label (AND),
 * compared through adminAlbumsSearchKey so «حوره» finds «حورة». The event the
 * admin already had selected is pinned first and re-selected after filtering,
 * so typing never quietly swaps their choice for a different event.
 */
function filterAdminAlbumsEvents() {
  const select = document.getElementById('adminAlbumsEventSelect');
  if (!select) return;
  const search = document.getElementById('adminAlbumsEventSearch');
  const typed = search ? search.value.trim() : '';
  const selectedValue = select.value;

  if (!adminAlbumsEventChoices.length) {
    renderAdminAlbumsEventOptions([]);
    adminAlbumsNotice('لا تظهر مناسبة الآن — تأكد أن نوعها يحمل «أرشيف صور» وأنها داخل بلداتك.', false);
    return;
  }

  const words = adminAlbumsSearchKey(typed).split(' ').filter(Boolean);
  const matches = words.length
    ? adminAlbumsEventChoices.filter(choice => words.every(word => choice.haystack.includes(word)))
    : adminAlbumsEventChoices;

  const kept = selectedValue
    ? adminAlbumsEventChoices.find(choice => String(choice.id) === String(selectedValue))
    : null;

  // Nothing matches: a single empty-valued option, so «فتح» falls through to its
  // own «اختر مناسبة أولاً» instead of opening whatever was selected before.
  if (!matches.length) {
    select.innerHTML = `<option value="">لا مناسبة تطابق «${escapeHtml(typed)}»</option>`;
    select.value = '';
    adminAlbumsNotice('لا مناسبة تطابق بحثك — امسح البحث لعرض كل المناسبات.', false);
    return;
  }

  const options = kept ? [kept, ...matches.filter(choice => choice !== kept)] : matches;
  renderAdminAlbumsEventOptions(options);
  if (kept) select.value = String(kept.id);
  adminAlbumsNotice('', true);
}

async function initAdminAlbumsTab() {
  if (!allAdminEvents.length) {
    try { await fetchAdminEvents(); } catch (e) { /* the notice below explains */ }
  }
  if (!allOccasionTypes.length) {
    try { await fetchOccasionTypes(); } catch (e) { /* best effort */ }
  }

  const select = document.getElementById('adminAlbumsEventSelect');
  if (!select) return;

  // ما يُعرض الآن هو القائمة كاملة، فلا يبقى في الحقل بحث قديم لا يطابقها.
  const search = document.getElementById('adminAlbumsEventSearch');
  if (search) search.value = '';

  adminAlbumsEventChoices = allAdminEvents
    .filter(evt => {
      const type = allOccasionTypes.find(item => Number(item.id) === Number(evt.occasion_type_id));
      return type && type.archive_gallery;
    })
    .map(evt => {
      const label = adminAlbumsEventLabel(evt);
      return { id: Number(evt.id), label, haystack: adminAlbumsSearchKey(label) };
    });

  renderAdminAlbumsEventOptions(adminAlbumsEventChoices);
  if (adminAlbumsEventId && [...select.options].some(option => Number(option.value) === Number(adminAlbumsEventId))) {
    select.value = String(adminAlbumsEventId);
  }

  adminAlbumsNotice(
    adminAlbumsEventChoices.length ? '' : 'لا تظهر مناسبة الآن — تأكد أن نوعها يحمل «أرشيف صور» وأنها داخل بلداتك.',
    adminAlbumsEventChoices.length > 0
  );
  loadAdminPhotoTags(adminPhotoTagsStatus);
  loadAdminPhotoReports(document.getElementById('adminPhotoReportsStatus')?.value || adminPhotoReportsStatus);
}

async function openAdminEventAlbums() {
  const select = document.getElementById('adminAlbumsEventSelect');
  const eventId = Number(select?.value);
  if (!eventId) {
    adminAlbumsNotice('اختر مناسبة أولاً', false);
    return;
  }
  adminAlbumsEventId = eventId;
  adminAlbumsNotice('جاري تحميل الألبومات...', true);
  try {
    const res = await adminFetch(`/api/admin/events/${eventId}/albums`);
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر تحميل الألبومات');
    adminAlbumListCache = Array.isArray(data.albums) ? data.albums : [];
    renderAdminAlbums();
    adminAlbumsNotice('', true);
  } catch (err) {
    adminAlbumsNotice(arabicErrorMessage(err, 'تعذّر تحميل الألبومات'), false);
  }
}

/**
 * ألبومات العريس (بلا مناسبة) — المدخل الثاني للشبكة (2026-10): شبكة التبويب
 * تُبنى من ألبومات مناسبة واحدة، و`event_id = NULL` لا مناسبة له، فلا يبقى
 * لألبوم العريس مدخل بعد مغادرة صفحته. البطاقات نفسها (`renderAdminAlbums`)
 * كي يبقى زرّ «فتح» على `openAdminAlbum(id)` نفسه.
 */
async function openAdminHonoreeAlbums() {
  const emptyMessage = 'لا ألبومات بلا مناسبة بعد — أنشئ ألبوماً باسم العريس من الزرّ المجاور.';
  adminAlbumsNotice('جاري تحميل ألبومات العريس...', true);
  try {
    const res = await adminFetch('/api/admin/albums?without_event=1');
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر تحميل ألبومات العريس');
    adminAlbumListCache = Array.isArray(data.albums) ? data.albums : [];
    renderAdminAlbums(emptyMessage);
    adminAlbumsNotice(adminAlbumListCache.length ? '' : emptyMessage, adminAlbumListCache.length > 0);
  } catch (err) {
    adminAlbumsNotice(arabicErrorMessage(err, 'تعذّر تحميل ألبومات العريس'), false);
  }
}

function renderAdminAlbums(emptyMessage = 'لا ألبومات بعد — سيُنشأ الألبوم الافتراضي عند أول فتح، أو أضف ألبوماً جديداً.') {
  const box = document.getElementById('adminAlbumsList');
  if (!box) return;
  if (!adminAlbumListCache.length) {
    box.innerHTML = `<div class="empty-state" style="padding:26px; text-align:center; color:var(--text-dim);"><i class="fa-solid fa-folder-open" style="font-size:2rem; color:var(--gold-main);"></i><p>${escapeHtml(emptyMessage)}</p></div>`;
    return;
  }
  box.innerHTML = adminAlbumListCache.map(album => {
    // ألبوم بلا مناسبة (2026-10): اسم العريس وبلدته مكان عنوان المناسبة.
    const honoree = adminAlbumHonoreeLine(album);
    return `
    <article class="admin-album-card">
      <span class="admin-album-cover">${album.cover_thumb_url || album.cover_url ? `<img src="${escapeHtml(album.cover_thumb_url || album.cover_url)}" alt="" loading="lazy">` : '<i class="fa-solid fa-images"></i>'}</span>
      <div class="admin-album-body">
        <h3>${escapeHtml(album.title || 'ألبوم عرس')}</h3>
        <p>${honoree ? `${escapeHtml(honoree)} · ` : ''}${Number(album.photo_count) || 0} صورة${album.is_published === false ? ' · غير منشور' : ''}</p>
        <div class="admin-album-actions">
          <button type="button" class="admin-btn-ghost" onclick="openAdminAlbum(${Number(album.id)})"><i class="fa-solid fa-folder-open"></i> فتح</button>
          ${isSuperAdminRole() ? `<button type="button" class="btn-reject" onclick="deleteAdminAlbum(${Number(album.id)})"><i class="fa-solid fa-trash-can"></i> حذف</button>` : ''}
        </div>
      </div>
    </article>
  `;
  }).join('');
}

/**
 * قارئ التفاصيل يعيد الألبوم بشكله العام نفسه — اسم صاحبه وبلدته معه بعد إعادة
 * فتحه أو إعادة تحميل الصفحة، لا من ردّ الإنشاء وحده (2026-10).
 */
async function openAdminAlbum(albumId) {
  const detail = document.getElementById('adminAlbumDetail');
  if (!detail) return;
  detail.style.display = 'block';
  document.getElementById('adminAlbumDetailTitle').innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري تحميل الألبوم...';
  document.getElementById('adminAlbumDetailMeta').textContent = '';
  document.getElementById('adminAlbumPhotos').innerHTML = '';
  // فيديوهات الألبوم المفتوح سابقاً تُفرَّغ هنا أيضاً، فلا تبقى تحت ألبوم آخر (T-11).
  const videosBox = document.getElementById('adminAlbumVideos');
  if (videosBox) videosBox.innerHTML = '';
  adminAlbumsNotice('', true);
  try {
    const res = await adminFetch(`/api/admin/albums/${Number(albumId)}/photos?limit=100`);
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر تحميل الصور');
    adminAlbumCurrent = data.album;
    adminAlbumPhotoCache = Array.isArray(data.photos) ? data.photos : [];
    renderAdminAlbumDetail();
    await loadAdminAlbumVideos(albumId);
  } catch (err) {
    document.getElementById('adminAlbumDetailTitle').innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> تعذّر تحميل الألبوم';
    document.getElementById('adminAlbumDetailMeta').textContent = arabicErrorMessage(err, 'تعذّر تحميل الألبوم');
  }
}

function renderAdminAlbumDetail() {
  if (!adminAlbumCurrent) return;
  const title = document.getElementById('adminAlbumDetailTitle');
  const meta = document.getElementById('adminAlbumDetailMeta');
  if (title) title.innerHTML = `<i class="fa-solid fa-images"></i> ${escapeHtml(adminAlbumCurrent.title || 'ألبوم عرس')}`;
  // ألبوم بلا مناسبة (2026-10): الرأس يقول اسم العريس وبلدته بدل عنوان مناسبة غير موجود.
  const honoree = adminAlbumHonoreeLine(adminAlbumCurrent);
  const published = Number(adminAlbumCurrent.is_published) === 0 ? 'غير منشور' : 'منشور';
  if (meta) meta.textContent = [honoree ? `بلا مناسبة · العريس: ${honoree}` : '', `${adminAlbumPhotoCache.length} صورة`, published].filter(Boolean).join(' · ');
  // معرّف الألبوم على زرّ الحذف نفسه (2026-10): الزرّ في رأس اللوحة لا يعرف
  // ألبوماً غير المفتوح، ونداؤه بلا معرّف كان يبني `DELETE …/NaN` فيردّ 400.
  const deleteBtn = document.getElementById('adminAlbumDeleteBtn');
  if (deleteBtn) {
    deleteBtn.dataset.albumId = adminAlbumCurrent.id;
    deleteBtn.style.display = isSuperAdminRole() ? 'inline-flex' : 'none';
  }
  // «ألبوم جديد» ينشئ على المناسبة المفتوحة في المنتقي، وألبوم بلا مناسبة لا مناسبة
  // له — فيُخفى بدل أن ينشئ على مناسبة قديمة بلا أن يدري الأدمن.
  const newAlbumBtn = document.getElementById('adminAlbumNewBtn');
  if (newAlbumBtn) newAlbumBtn.style.display = adminAlbumCurrent.event_id === null ? 'none' : 'inline-flex';
  renderAdminAlbumPhotos();
}

function renderAdminAlbumPhotos() {
  const box = document.getElementById('adminAlbumPhotos');
  if (!box) return;
  if (!adminAlbumPhotoCache.length) {
    box.innerHTML = '<div class="empty-state" style="padding:28px; text-align:center; color:var(--text-dim);"><i class="fa-solid fa-cloud-arrow-up" style="font-size:2rem; color:var(--gold-main);"></i><p>لا صور في هذا الألبوم — ارفع أول صورة.</p></div>';
    return;
  }
  // ألبومات النقل في هذا الصفّ هي ألبومات المناسبة المفتوحة؛ ألبوم بلا مناسبة
  // (2026-10) لا قائمة مناسبة له، فيُخفى المنتقي بدل قائمة فارغة أو من مناسبة أخرى.
  const hideMove = Boolean(adminAlbumCurrent && adminAlbumCurrent.event_id === null);
  box.innerHTML = adminAlbumPhotoCache.map(photo => {
    const cover = photo.is_cover ? '<span class="admin-photo-cover-badge">الغلاف</span>' : '';
    const status = photo.status === 'hidden' ? 'مخفية' : 'ظاهرة';
    const tags = Array.isArray(photo.tags) ? photo.tags : [];
    const albumOptions = hideMove ? '' : adminAlbumListCache.map(album => `<option value="${Number(album.id)}" ${Number(album.id) === Number(photo.album_id) ? 'selected' : ''}>${escapeHtml(album.title || 'ألبوم')}</option>`).join('');
    return `
      <article class="admin-album-photo-card" data-photo-id="${Number(photo.id)}">
        <div class="admin-album-photo-media">
          <img src="${escapeHtml(photo.thumb_url || photo.image_url || '')}" alt="" loading="lazy">
          ${cover}
          <span class="admin-photo-status ${photo.status === 'hidden' ? 'hidden' : ''}">${status}</span>
        </div>
        <input type="text" class="admin-photo-caption" value="${escapeHtml(photo.caption || '')}" maxlength="200" placeholder="عنوان الصورة (بحث)" onchange="saveAdminPhotoCaption(${Number(photo.id)}, this.value)">
        ${tags.length ? `<div class="admin-photo-tags">${tags.map(tag => `<span class="admin-photo-tag ${tag.status === 'pending' ? 'pending' : ''}">${escapeHtml(tag.name)}${tag.status === 'pending' ? ' · معلّق' : ''}</span>`).join('')}</div>` : ''}
        <div class="admin-photo-row">
          ${hideMove ? '' : `<select class="admin-photo-move" onchange="moveAdminPhoto(${Number(photo.id)}, this.value)" aria-label="نقل إلى ألبوم">${albumOptions}</select>`}
          <button type="button" class="admin-btn-ghost" onclick="setAdminPhotoCover(${Number(photo.id)})" ${photo.is_cover ? 'disabled' : ''}><i class="fa-solid fa-star"></i> غلاف</button>
        </div>
        <div class="admin-photo-actions">
          <button type="button" class="admin-btn-ghost" onclick="addAdminPhotoName(${Number(photo.id)})"><i class="fa-solid fa-user-plus"></i> إضافة اسم</button>
          <button type="button" class="admin-btn-ghost" onclick="toggleAdminPhotoStatus(${Number(photo.id)}, '${photo.status === 'hidden' ? 'approved' : 'hidden'}')">${photo.status === 'hidden' ? 'إظهار' : 'إخفاء'}</button>
          <button type="button" class="btn-reject" onclick="deleteAdminPhoto(${Number(photo.id)})"><i class="fa-solid fa-trash-can"></i> حذف</button>
        </div>
      </article>
    `;
  }).join('');
}

// --- فيديوهات الألبوم (T-11) ------------------------------------------
// الفيديو يبقى على منصّته (يوتيوب/تيك توك/فيسبوك/إنستغرام/موقع)، وتُخزَّن
// صورتُه المصغّرة ورابطه المعتمد من الخادم — هنا عرضٌ وإدارة فقط.

/** أسماء المنصّات بالعربية — خريطة محلية مطابقة لأسماء الخادم (`provider`). */
const ADMIN_VIDEO_PROVIDER_LABELS = {
  youtube: 'يوتيوب',
  tiktok: 'تيك توك',
  facebook: 'فيسبوك',
  instagram: 'إنستغرام',
  website: 'الموقع'
};

function adminVideoProviderLabel(provider) {
  return ADMIN_VIDEO_PROVIDER_LABELS[String(provider || '').toLowerCase()] || 'فيديو';
}

/** فيديوهات الألبوم المفتوح وحدها — بعد تغيير حالة أو حذف أو إضافة (T-11). */
async function loadAdminAlbumVideos(albumId) {
  const box = document.getElementById('adminAlbumVideos');
  if (!box) return;
  try {
    const res = await adminFetch(`/api/admin/albums/${Number(albumId)}/videos`);
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر تحميل الفيديوهات');
    renderAdminAlbumVideos(data.videos || []);
  } catch (err) {
    box.innerHTML = `<div class="admin-empty">${escapeHtml(arabicErrorMessage(err, 'تعذّر تحميل الفيديوهات'))}</div>`;
  }
}

function renderAdminAlbumVideos(videos) {
  const box = document.getElementById('adminAlbumVideos');
  if (!box) return;
  const list = Array.isArray(videos) ? videos : [];
  if (!list.length) {
    box.innerHTML = '<div class="admin-empty">لا فيديوهات في هذا الألبوم بعد.</div>';
    return;
  }
  box.innerHTML = list.map(video => {
    const hidden = video.status === 'hidden';
    const status = hidden ? 'مخفي' : 'ظاهر';
    const thumb = video.thumb_url
      ? `<img src="${escapeHtml(video.thumb_url)}" alt="" loading="lazy">`
      : '<i class="fa-solid fa-film" aria-hidden="true"></i>';
    return `
      <article class="admin-album-video-card" data-video-id="${Number(video.id)}">
        <span class="admin-album-video-thumb">${thumb}</span>
        <div class="admin-album-video-body">
          <strong>${escapeHtml(video.title || 'فيديو من الألبوم')}</strong>
          <span class="admin-album-video-meta">
            ${escapeHtml(adminVideoProviderLabel(video.provider))} ·
            <span class="admin-video-status ${hidden ? 'hidden' : ''}">${status}</span>
          </span>
          <div class="admin-album-video-actions">
            <button type="button" class="admin-btn-ghost" onclick="toggleAdminAlbumVideo(${Number(video.id)}, '${hidden ? 'approved' : 'hidden'}')">${hidden ? 'إظهار' : 'إخفاء'}</button>
            <button type="button" class="btn-reject" onclick="deleteAdminAlbumVideo(${Number(video.id)})"><i class="fa-solid fa-trash-can"></i> حذف</button>
          </div>
        </div>
      </article>
    `;
  }).join('');
}

async function toggleAdminAlbumVideo(videoId, status) {
  if (!adminAlbumCurrent || !adminAlbumCurrent.id) return;
  try {
    const res = await adminFetch(`/api/admin/videos/${Number(videoId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر تغيير حالة الفيديو');
    await loadAdminAlbumVideos(adminAlbumCurrent.id);
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر تغيير حالة الفيديو'), 'خطأ');
  }
}

async function deleteAdminAlbumVideo(videoId) {
  if (!adminAlbumCurrent || !adminAlbumCurrent.id) return;
  if (!confirm('حذف هذا الفيديو من الألبوم؟ يبقى على منصّته.')) return;
  try {
    const res = await adminFetch(`/api/admin/videos/${Number(videoId)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر حذف الفيديو');
    await loadAdminAlbumVideos(adminAlbumCurrent.id);
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر حذف الفيديو'), 'خطأ');
  }
}

/**
 * إضافة فيديو برابطه — الخادم وحده يحلّل الرابط ويستخرج المنصّة والمعرّف
 * والصورة المصغّرة، فلا يُرسَل منها شيء من هنا. ورابط فارغ لا يُرسَل أصلاً.
 */
async function addAdminAlbumVideo() {
  const urlInput = document.getElementById('adminAlbumVideoUrl');
  const titleInput = document.getElementById('adminAlbumVideoTitle');
  const url = urlInput ? urlInput.value.trim() : '';
  const title = titleInput ? titleInput.value.trim() : '';
  if (!url) {
    showAdminNotice('الصق رابط الفيديو أولاً.', 'تنبيه');
    return;
  }
  if (!adminAlbumCurrent || !adminAlbumCurrent.id) return;
  try {
    const res = await adminFetch(`/api/admin/albums/${Number(adminAlbumCurrent.id)}/videos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, title })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر إضافة الفيديو');
    if (urlInput) urlInput.value = '';
    if (titleInput) titleInput.value = '';
    await loadAdminAlbumVideos(adminAlbumCurrent.id);
    showAdminNotice(data.message || 'تمت إضافة الفيديو');
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر إضافة الفيديو'), 'خطأ');
  }
}

/**
 * Adds a name directly to a photo — the admin path for someone without an
 * account, and the quickest path for the owner testing his own wedding.
 * The name is approved immediately (the admin is the moderator), while the
 * user-facing self-tag stays pending until approved in the queue.
 */
async function addAdminPhotoName(photoId) {
  const name = prompt('اسم الشخص الظاهر في الصورة:');
  if (!name || !name.trim()) return;
  try {
    const res = await adminFetch(`/api/admin/photos/${Number(photoId)}/tags`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name.trim() })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر إضافة الاسم');
    await openAdminAlbum(adminAlbumCurrent.id);
    showAdminNotice('تمت إضافة الاسم إلى الصورة.', 'تم');
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر إضافة الاسم'), 'خطأ');
  }
}

async function saveAdminPhotoCaption(photoId, caption) {
  try {
    const res = await adminFetch(`/api/admin/photos/${Number(photoId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ caption })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر حفظ العنوان');
    const photo = adminAlbumPhotoCache.find(item => Number(item.id) === Number(photoId));
    if (photo) photo.caption = caption.trim();
    showAdminNotice('تم حفظ عنوان الصورة.', 'تم');
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر حفظ العنوان'), 'خطأ');
  }
}

async function setAdminPhotoCover(photoId) {
  try {
    const res = await adminFetch(`/api/admin/photos/${Number(photoId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_cover: true })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر تعيين الغلاف');
    await openAdminAlbum(adminAlbumCurrent.id);
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر تعيين الغلاف'), 'خطأ');
  }
}

async function toggleAdminPhotoStatus(photoId, status) {
  try {
    const res = await adminFetch(`/api/admin/photos/${Number(photoId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر تغيير حالة الصورة');
    await openAdminAlbum(adminAlbumCurrent.id);
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر تغيير حالة الصورة'), 'خطأ');
  }
}

async function deleteAdminPhoto(photoId) {
  if (!confirm('حذف هذه الصورة من الألبوم ومن Cloudinary؟')) return;
  try {
    const res = await adminFetch(`/api/admin/photos/${Number(photoId)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر حذف الصورة');
    await openAdminAlbum(adminAlbumCurrent.id);
    await openAdminEventAlbums();
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر حذف الصورة'), 'خطأ');
  }
}

async function moveAdminPhoto(photoId, albumId) {
  try {
    const res = await adminFetch(`/api/admin/photos/${Number(photoId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ album_id: Number(albumId) })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر نقل الصورة');
    await openAdminAlbum(adminAlbumCurrent.id);
    await openAdminEventAlbums();
    showAdminNotice('تم نقل الصورة إلى الألبوم المختار.', 'تم');
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر نقل الصورة'), 'خطأ');
  }
}

async function createAdminAlbum() {
  if (!adminAlbumsEventId) {
    adminAlbumsNotice('افتح مناسبة أولاً', false);
    return;
  }
  const title = prompt('اسم الألبوم الجديد (مثال: حنّة، عرس، غداء):');
  if (!title || !title.trim()) return;
  try {
    const res = await adminFetch(`/api/admin/events/${adminAlbumsEventId}/albums`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: title.trim() })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر إنشاء الألبوم');
    await openAdminEventAlbums();
    showAdminNotice('تم إنشاء الألبوم.', 'تم');
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر إنشاء الألبوم'), 'خطأ');
  }
}

// --- ألبوم باسم العريس بلا مناسبة (2026-10) ---------------------------

// نصّ زرّ الإنشاء كما في النافذة — يُستعاد بعد كل محاولة، نفس نمط أزرار اللوحة.
const HONOREE_ALBUM_SUBMIT_TEXT = '<i class="fa-solid fa-check"></i> إنشاء الألبوم وفتحه';

/**
 * منتقي بلدة ألبوم العريس: بلدات هذا الأدمن وحده (`GET /api/admin/me`)،
 * وللسوبر أدمن كل البلدات مع بند «بلا بلدة». النطاق نفسه يفرضه الخادم، ولا
 * يُعاد بناؤه هنا — الأدمن المحلي بلا بلدات يقرأ ذلك في السطر تحت الحقل.
 */
function renderHonoreeAlbumTownOptions() {
  const select = document.getElementById('honoreeAlbumTown');
  const hint = document.getElementById('honoreeAlbumTownHint');
  if (!select) return;

  if (isSuperAdminRole()) {
    select.innerHTML = '<option value="">بلا بلدة</option>'
      + TOWNS.map(town => `<option value="${escapeHtml(town)}">${escapeHtml(town)}</option>`).join('');
    select.value = '';
    if (hint) hint.textContent = 'اختياري للسوبر أدمن — «بلا بلدة» ألبوم لا يتبع أي بلدة.';
    return;
  }

  const towns = deriveScopedTowns();
  select.innerHTML = towns.length
    ? towns.map(town => `<option value="${escapeHtml(town)}">${escapeHtml(town)}</option>`).join('')
    : '<option value="">لا بلدات مسنَدة لحسابك</option>';
  if (towns.length) select.value = towns[0];
  if (hint) {
    hint.textContent = towns.length
      ? 'بلداتك فقط — أي بلدة خارجها يرفضها الخادم.'
      : 'لا بلدات مسنَدة لحسابك بعد — يلزم أن يُسنِد السوبر أدمن بلدة قبل إنشاء الألبوم.';
  }
}

function setHonoreeAlbumError(message) {
  const el = document.getElementById('honoreeAlbumError');
  if (!el) return;
  el.textContent = message || '';
  el.style.display = message ? 'block' : 'none';
}

/** يفتح نافذة «ألبوم باسم العريس» بحقول فارغة وقائمة بلدات طازجة (لا `prompt()`). */
function openHonoreeAlbumModal() {
  const modal = document.getElementById('honoreeAlbumModal');
  if (!modal) return;
  const nameInput = document.getElementById('honoreeAlbumName');
  const titleInput = document.getElementById('honoreeAlbumTitleInput');
  if (nameInput) nameInput.value = '';
  if (titleInput) titleInput.value = '';
  renderHonoreeAlbumTownOptions();
  setHonoreeAlbumError('');
  const btn = document.getElementById('honoreeAlbumSubmitBtn');
  if (btn) {
    btn.disabled = false;
    btn.innerHTML = HONOREE_ALBUM_SUBMIT_TEXT;
  }
  modal.style.display = 'flex';
  if (nameInput) nameInput.focus();
}

function closeHonoreeAlbumModal() {
  const modal = document.getElementById('honoreeAlbumModal');
  if (modal) modal.style.display = 'none';
  setHonoreeAlbumError('');
}

/**
 * POST /api/admin/albums — الخادم وحده يقرّر البلدة المسموحة والعنوان الافتراضي
 * («عرس الاسم»)، وهنا يُرسَل ما كتبه الأدمن فقط. النجاح يغلق النافذة ويفتح
 * الألبوم الجديد في شاشة التفاصيل القائمة ليرفع فيه الصور بمسار الرفع نفسه.
 */
async function handleCreateHonoreeAlbum(event) {
  if (event) event.preventDefault();
  const nameInput = document.getElementById('honoreeAlbumName');
  const name = (nameInput && nameInput.value || '').trim();
  if (!name) {
    setHonoreeAlbumError('اسم العريس مطلوب.');
    if (nameInput) nameInput.focus();
    return;
  }

  const townSelect = document.getElementById('honoreeAlbumTown');
  const titleInput = document.getElementById('honoreeAlbumTitleInput');
  const payload = {
    honoree_name: name,
    town: (townSelect && townSelect.value || '').trim()
  };
  const title = (titleInput && titleInput.value || '').trim();
  if (title) payload.title = title;

  const btn = document.getElementById('honoreeAlbumSubmitBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري الإنشاء...';
  }
  setHonoreeAlbumError('');
  try {
    const res = await adminFetch('/api/admin/albums', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر إنشاء الألبوم');
    const albumId = data.album && data.album.id ? Number(data.album.id) : null;
    closeHonoreeAlbumModal();
    showAdminNotice('تم إنشاء الألبوم.', 'تم');
    if (albumId) {
      await openAdminAlbum(albumId);
      const detail = document.getElementById('adminAlbumDetail');
      if (detail && typeof detail.scrollIntoView === 'function') detail.scrollIntoView({ block: 'start' });
    }
  } catch (err) {
    setHonoreeAlbumError(arabicErrorMessage(err, 'تعذّر إنشاء الألبوم'));
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = HONOREE_ALBUM_SUBMIT_TEXT;
    }
  }
}

async function deleteAdminAlbum(albumId) {
  if (!isSuperAdminRole()) return;
  if (!confirm('حذف الألبوم وكل صوره من Cloudinary؟ لا يمكن التراجع.')) return;
  try {
    const res = await adminFetch(`/api/admin/albums/${Number(albumId)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر حذف الألبوم');
    closeAdminAlbumDetail();
    await openAdminEventAlbums();
    showAdminNotice('تم حذف الألبوم وصوره.', 'تم');
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر حذف الألبوم'), 'خطأ');
  }
}

function closeAdminAlbumDetail() {
  const detail = document.getElementById('adminAlbumDetail');
  if (detail) detail.style.display = 'none';
  adminAlbumCurrent = null;
  adminAlbumPhotoCache = [];
}

async function importAdminAlbumPhotoUrl() {
  if (!adminAlbumCurrent) return;
  const input = document.getElementById('adminAlbumImportUrl');
  const url = (input?.value || '').trim();
  if (!url) {
    showAdminNotice('الصق رابط صورة مباشراً أولاً.', 'تنبيه');
    return;
  }
  try {
    const res = await adminFetch(`/api/admin/albums/${adminAlbumCurrent.id}/photos/import-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر استيراد الصورة');
    if (input) input.value = '';
    await openAdminAlbum(adminAlbumCurrent.id);
    await openAdminEventAlbums();
    showAdminNotice(data.message || 'تم استيراد الصورة.', 'تم');
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر استيراد الصورة'), 'خطأ');
  }
}

/**
 * رسالة فشل رفع صورة في الألبوم. 429 من محدِّد الطلبات يعني «انتظر» لا أن
 * الصورة رُفضت، فلا يُعرض نصّه الخام أمام الأدمن: `retry-after` ثوانٍ من
 * الخادم وتُقرَّب إلى دقيقة على الأقل، وغيابها يعطي رسالة الانتظار القصيرة.
 */
async function albumUploadErrorMessage(res, fallback) {
  if (res && res.status === 429) {
    const header = res.headers && typeof res.headers.get === 'function' ? res.headers.get('retry-after') : null;
    const seconds = Number(header);
    if (header === null || header === '' || !Number.isFinite(seconds)) {
      return 'تجاوزنا حدّ الطلبات — انتظر قليلاً ثم أعد المحاولة';
    }
    return `تجاوزنا حدّ الطلبات — أعد المحاولة بعد ${Math.max(1, Math.ceil(seconds / 60))} دقيقة`;
  }
  let message = '';
  try {
    const data = await res.json();
    message = data && data.message ? String(data.message) : '';
  } catch (err) {
    message = '';
  }
  return message && /[\u0600-\u06FF]/.test(message) ? message : fallback;
}

async function handleAdminAlbumUpload(input) {
  const files = input && input.files ? Array.from(input.files) : [];
  if (input) input.value = '';
  if (!adminAlbumCurrent || !files.length) return;

  const albumId = adminAlbumCurrent.id;
  const queue = document.getElementById('adminAlbumUploadQueue');
  const rows = files.map((file, index) => {
    const li = document.createElement('li');
    li.className = 'archive-upload-row';
    const name = document.createElement('span');
    name.className = 'archive-upload-name';
    name.textContent = file.name || `صورة ${index + 1}`;
    const status = document.createElement('span');
    status.className = 'archive-upload-status';
    status.textContent = 'في الانتظار';
    li.append(name, status);
    if (queue) queue.appendChild(li);
    return { file, li, status };
  });
  const setRow = (row, text, state) => {
    row.status.textContent = text;
    row.li.dataset.state = state;
  };

  // التوقيع على دفعات: الخادم يملك السقف ويعلنه في max_batch، والخزانة هنا
  // تُملأ مرة كلّما فرغت بدل طلب توقيع لكل صورة — رفع ٤٥ صورة كان يكلّف ٤٥
  // طلباً زائداً يُصطدم بها حدّ المعدّل. Infinity قبل أوّل ردّ = «اطلب كل ما
  // تبقّى» والخادم يقصّه إلى سقفه ويخبرنا به، وغياب max_batch (خادم أقدم)
  // يعيدنا إلى توقيع واحد في الطلب كما كان.
  let batchMax = Infinity;
  let buffer = [];
  let refillError = '';
  let fileIndex = 0;
  for (const row of rows) {
    const index = fileIndex++;
    if (!adminAlbumCurrent || Number(adminAlbumCurrent.id) !== Number(albumId)) {
      setRow(row, 'أُلغي — تغيّر الألبوم', 'error');
      continue;
    }
    if (refillError) {
      // فشل طلب توقيع واحد لا يُكرَّر لكل صورة متبقية: الصفوف الباقية تحمل
      // الرسالة نفسها وتتوقف الطلبات، فلا سبام على خادم يرفض أصلاً.
      setRow(row, refillError, 'error');
      continue;
    }
    if (!buffer.length) {
      setRow(row, 'جارٍ التجهيز…', 'busy');
      try {
        const sigRes = await adminFetch(`/api/admin/albums/${albumId}/photos/signatures`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ count: Math.min(batchMax, files.length - index) })
        });
        if (!sigRes.ok) throw new Error(await albumUploadErrorMessage(sigRes, 'تعذّر تجهيز الرفع'));
        const sig = await sigRes.json();
        if (!sig.success) throw new Error(sig.message || 'تعذّر تجهيز الرفع');
        const uploads = Array.isArray(sig.uploads) ? sig.uploads : [];
        if (!uploads.length) throw new Error('تعذّر تجهيز الرفع');
        const cap = Number(sig.max_batch);
        batchMax = Number.isFinite(cap) && cap >= 1 ? Math.floor(cap) : 1;
        buffer = uploads;
      } catch (err) {
        refillError = arabicErrorMessage(err, 'تعذّر تجهيز الرفع');
        setRow(row, refillError, 'error');
        continue;
      }
    }

    try {
      const upload = buffer.shift();
      setRow(row, 'جارٍ الرفع…', 'busy');
      const uploaded = await uploadToCloudinary(upload, row.file);

      setRow(row, 'جارٍ الحفظ…', 'busy');
      const res = await adminFetch(`/api/admin/albums/${albumId}/photos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          public_id: uploaded.public_id,
          version: uploaded.version,
          signature: uploaded.signature,
          width: uploaded.width,
          height: uploaded.height
        })
      });
      if (!res.ok) throw new Error(await albumUploadErrorMessage(res, 'تعذّر حفظ الصورة'));
      const data = await res.json();
      if (!data.success) throw new Error(data.message || 'تعذّر حفظ الصورة');
      setRow(row, 'تمت الإضافة', 'done');
    } catch (err) {
      setRow(row, arabicErrorMessage(err, 'تعذّر رفع الصورة'), 'error');
    }
  }

  if (adminAlbumCurrent && Number(adminAlbumCurrent.id) === Number(albumId)) {
    await openAdminAlbum(albumId);
    await openAdminEventAlbums();
  }
}

// --- طابور الوسوم ------------------------------------------------------

async function loadAdminPhotoTags(status = 'pending') {
  adminPhotoTagsStatus = status || 'pending';
  const box = document.getElementById('adminPhotoTagsQueue');
  if (!box) return;
  box.innerHTML = '<div class="empty-state" style="padding:24px; text-align:center; color:var(--text-dim);"><i class="fa-solid fa-spinner fa-spin"></i><p>جاري تحميل الوسوم...</p></div>';
  try {
    const res = await adminFetch(`/api/admin/photo-tags?status=${encodeURIComponent(adminPhotoTagsStatus)}`);
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر تحميل الوسوم');
    // العدّادات تأتي من نفس الخادم الذي يأتي منه الصفّ — لا حساب في العميل.
    adminPhotoTagCounts = {
      pending: 0,
      approved: 0,
      rejected: 0,
      ...(data.counts && typeof data.counts === 'object' ? data.counts : {})
    };
    renderAdminPhotoTagTabs();
    renderAdminPhotoTags(Array.isArray(data.tags) ? data.tags : []);
  } catch (err) {
    box.innerHTML = `<div class="empty-state" style="padding:24px; text-align:center; color:var(--danger);"><p>${escapeHtml(arabicErrorMessage(err, 'تعذّر تحميل الوسوم'))}</p></div>`;
  }
}

/** تبويبات الطابور الثلاثة بعدّاداتها — الزرّ الحالي معلَّم بـ`aria-pressed`. */
function renderAdminPhotoTagTabs() {
  const box = document.getElementById('adminPhotoTagTabs');
  if (!box) return;
  const tabs = [
    ['pending', 'بانتظار القرار'],
    ['approved', 'مقبولة'],
    ['rejected', 'مرفوضة']
  ];
  box.innerHTML = tabs.map(([value, label]) => {
    const active = adminPhotoTagsStatus === value;
    return `
      <button type="button" class="admin-tag-tab${active ? ' is-active' : ''}"
              data-tag-status="${value}" aria-pressed="${active ? 'true' : 'false'}"
              onclick="loadAdminPhotoTags('${value}')">${label} (${Number(adminPhotoTagCounts[value] || 0)})</button>`;
  }).join('');
}

/** الحالة بالعربية في البطاقة — `pending` وحدها لا تُعرض كما هي. */
function tagStatusLabel(status) {
  if (status === 'approved') return 'مقبولة';
  if (status === 'rejected') return 'مرفوضة';
  return 'بانتظار القرار';
}

function renderAdminPhotoTags(tags) {
  const box = document.getElementById('adminPhotoTagsQueue');
  if (!box) return;
  if (!tags.length) {
    box.innerHTML = '<div class="empty-state" style="padding:24px; text-align:center; color:var(--text-dim);"><i class="fa-solid fa-user-check" style="font-size:1.8rem; color:var(--gold-main);"></i><p>لا وسوم في هذه الحالة.</p></div>';
    return;
  }
  box.innerHTML = tags.map(tag => {
    const id = Number(tag.id);
    const requester = String(tag.requester_name || '').trim();
    const sentence = requester
      ? `${requester} يطلب أن يُوسم باسمه في هذه الصورة`
      : 'أضاف أحد الإداريين هذا الاسم';
    const created = tag.created_at ? new Date(tag.created_at).toLocaleDateString('ar-EG') : '';
    const context = [tag.photo?.album_title, tag.photo?.event_title, tag.photo?.town, created]
      .filter(Boolean).map(escapeHtml).join(' · ');
    return `
    <article class="admin-moderation-card">
      <img src="${escapeHtml(tag.photo?.thumb_url || tag.photo?.image_url || '')}" alt="" loading="lazy">
      <div class="admin-moderation-body">
        <strong>${escapeHtml(sentence)}</strong>
        <span>${context}</span>
        <small class="admin-tag-status">${escapeHtml(tagStatusLabel(tag.status))}</small>
        ${tag.self_description ? `<span>قال عن نفسه: ${escapeHtml(tag.self_description)}</span>` : ''}
        ${tag.caption_suggestion ? `<span>اقترح وصفاً للصورة: ${escapeHtml(tag.caption_suggestion)}</span>` : ''}
        ${tag.status === 'pending' && tag.caption_suggestion ? `
          <label class="admin-tag-apply">
            <input type="checkbox" id="adminTagApply-${id}">
            <span>اجعله وصف الصورة</span>
          </label>` : ''}
        <div class="admin-moderation-actions">
          ${tag.status === 'pending' ? `
            <button type="button" class="admin-btn-primary" onclick="moderateAdminTag(${id}, 'approved')">قبول</button>
            <button type="button" class="btn-reject" onclick="moderateAdminTag(${id}, 'rejected')">رفض</button>` : ''}
          <button type="button" class="admin-btn-ghost" onclick="deleteAdminTag(${id})">حذف</button>
        </div>
      </div>
    </article>
  `;
  }).join('');
}

async function moderateAdminTag(tagId, status) {
  try {
    const payload = { status };
    // تبني «اجعله وصف الصورة» اختيارَ الأدمن الصريح — لا تُرسَل إلا مع القبول.
    if (status === 'approved') {
      const applyBox = document.getElementById(`adminTagApply-${Number(tagId)}`);
      payload.apply_caption = applyBox ? applyBox.checked === true : false;
    }
    const res = await adminFetch(`/api/admin/photo-tags/${Number(tagId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر تحديث الوسم');
    const notice = data.caption_applied
      ? `${data.message || 'تم تحديث الوسم'} — واعتُمد وصف الصورة`
      : (data.message || 'تم تحديث الوسم');
    showAdminNotice(notice, 'طابور الوسوم');
    await loadAdminPhotoTags(adminPhotoTagsStatus);
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر تحديث الوسم'), 'خطأ');
  }
}

async function deleteAdminTag(tagId) {
  if (!confirm('حذف هذا الوسم نهائياً؟')) return;
  try {
    const res = await adminFetch(`/api/admin/photo-tags/${Number(tagId)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر حذف الوسم');
    await loadAdminPhotoTags(adminPhotoTagsStatus);
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر حذف الوسم'), 'خطأ');
  }
}

// --- طابور البلاغات ----------------------------------------------------

async function loadAdminPhotoReports(status = 'open') {
  adminPhotoReportsStatus = status || 'open';
  const box = document.getElementById('adminPhotoReportsQueue');
  if (!box) return;
  box.innerHTML = '<div class="empty-state" style="padding:24px; text-align:center; color:var(--text-dim);"><i class="fa-solid fa-spinner fa-spin"></i><p>جاري تحميل البلاغات...</p></div>';
  try {
    const res = await adminFetch(`/api/admin/photo-reports?status=${encodeURIComponent(adminPhotoReportsStatus)}`);
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر تحميل البلاغات');
    renderAdminPhotoReports(Array.isArray(data.reports) ? data.reports : []);
  } catch (err) {
    box.innerHTML = `<div class="empty-state" style="padding:24px; text-align:center; color:var(--danger);"><p>${escapeHtml(arabicErrorMessage(err, 'تعذّر تحميل البلاغات'))}</p></div>`;
  }
}

function renderAdminPhotoReports(reports) {
  const box = document.getElementById('adminPhotoReportsQueue');
  if (!box) return;
  if (!reports.length) {
    box.innerHTML = '<div class="empty-state" style="padding:24px; text-align:center; color:var(--text-dim);"><i class="fa-solid fa-flag" style="font-size:1.8rem; color:var(--gold-main);"></i><p>لا بلاغات في هذه الحالة.</p></div>';
    return;
  }
  box.innerHTML = reports.map(report => `
    <article class="admin-moderation-card">
      <img src="${escapeHtml(report.photo?.thumb_url || report.photo?.image_url || '')}" alt="" loading="lazy">
      <div class="admin-moderation-body">
        <strong>${escapeHtml(PHOTO_REPORT_REASON_LABELS[report.reason] || report.reason || 'بلاغ')}</strong>
        <span>${escapeHtml(report.photo?.album_title || '')} · ${escapeHtml(report.photo?.event_title || '')} · ${escapeHtml(report.photo?.town || '')}</span>
        ${report.note ? `<small>ملاحظة: ${escapeHtml(report.note)}</small>` : ''}
        <small>${report.reporter_name ? `المُبلِّغ: ${escapeHtml(report.reporter_name)}` : ''} · الصورة: ${report.photo?.status === 'hidden' ? 'مخفية' : 'ظاهرة'}</small>
        <div class="admin-moderation-actions">
          ${report.status === 'open' ? `
            <button type="button" class="admin-btn-primary" onclick="resolveAdminReport(${Number(report.id)}, 'resolved')">حل</button>
            <button type="button" class="admin-btn-ghost" onclick="resolveAdminReport(${Number(report.id)}, 'dismissed')">تجاهل</button>
            <button type="button" class="btn-reject" onclick="hideAdminReportedPhoto(${Number(report.photo_id)})">إخفاء الصورة</button>` : ''}
        </div>
      </div>
    </article>
  `).join('');
}

async function resolveAdminReport(reportId, status) {
  try {
    const res = await adminFetch(`/api/admin/photo-reports/${Number(reportId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر تحديث البلاغ');
    await loadAdminPhotoReports(adminPhotoReportsStatus);
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر تحديث البلاغ'), 'خطأ');
  }
}

async function hideAdminReportedPhoto(photoId) {
  try {
    const res = await adminFetch(`/api/admin/photos/${Number(photoId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'hidden' })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر إخفاء الصورة');
    await loadAdminPhotoReports(adminPhotoReportsStatus);
    showAdminNotice('تم إخفاء الصورة من العرض العام — الصفّ لم يُحذف.', 'تم');
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر إخفاء الصورة'), 'خطأ');
  }
}

// ======================================================================
// ستوريو التسويق (ADR-0010) — رابط فيديو ← بطاقة ١٠٨٠×١٩٢٠ ← قصة
// ======================================================================

const STORY_PLATFORM_LABELS = {
  youtube: 'يوتيوب',
  tiktok: 'تيك توك',
  facebook: 'فيسبوك',
  instagram: 'إنستغرام',
  website: 'فيديو'
};

/**
 * أسماء مواضع الظهور كما يراها الأدمن (تذكرة #173) — القيم نفسها هي قائمة
 * `STORY_PLACEMENTS` المغلقة في الخادم، وهذه تسمياتها وحدها.
 */
const STORY_PLACEMENT_LABELS = {
  bar: 'شريط الستوريات',
  carousel: 'كاروسيل البانرات',
  feed: 'إعلان بين الكروت'
};

function toggleStoryAdvertiserField() {
  const enabled = Boolean(document.getElementById('storyStudioIsAd')?.checked);
  const wrap = document.getElementById('storyStudioAdvertiserWrap');
  const input = document.getElementById('storyStudioAdvertiser');
  if (wrap) wrap.style.display = enabled ? 'block' : 'none';
  if (input) input.required = enabled;
}

function setStoryStudioNotice(message, ok = true) {
  const el = document.getElementById('storyStudioNotice');
  if (!el) return;
  el.textContent = message || '';
  el.style.display = message ? 'block' : 'none';
  el.style.color = ok ? 'var(--success)' : 'var(--danger)';
}

function storyStudioPayload() {
  return {
    url: (document.getElementById('storyStudioUrl')?.value || '').trim(),
    title: (document.getElementById('storyStudioTitle')?.value || '').trim(),
    subtitle: (document.getElementById('storyStudioSubtitle')?.value || '').trim(),
    cta_label: (document.getElementById('storyStudioCta')?.value || '').trim(),
    placement: document.getElementById('storyStudioPlacement')?.value || 'bar',
    expiry_preset: document.getElementById('storyStudioExpiry')?.value || 'week',
    is_ad: Boolean(document.getElementById('storyStudioIsAd')?.checked),
    advertiser_name: (document.getElementById('storyStudioAdvertiser')?.value || '').trim()
  };
}

async function previewStoryStudio(event) {
  if (event) event.preventDefault();
  const payload = storyStudioPayload();
  if (!payload.url) {
    setStoryStudioNotice('رابط الفيديو مطلوب', false);
    return;
  }
  if (payload.is_ad && !payload.advertiser_name) {
    setStoryStudioNotice('اسم المعلن مطلوب لأي قصة إعلانية', false);
    return;
  }

  const button = document.getElementById('storyStudioPreviewBtn');
  if (button) button.disabled = true;
  setStoryStudioNotice('جاري الرسم وجلب صورة الفيديو...', true);

  try {
    const res = await adminFetch('/api/admin/stories/studio/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّرت معاينة البطاقة');

    const image = document.getElementById('storyStudioPreviewImage');
    if (image) image.src = data.preview;
    const meta = document.getElementById('storyStudioPreviewMeta');
    if (meta) {
      const info = data.info || {};
      meta.innerHTML = `
        <span class="story-platform-badge">${escapeHtml(STORY_PLATFORM_LABELS[info.platform] || 'فيديو')}</span>
        <strong>${escapeHtml(info.title || payload.title || 'بطاقة ترويجية')}</strong>
        <span>${escapeHtml(info.author_name || payload.subtitle || '')}</span>
        <a href="${escapeHtml(info.canonical_url || payload.url)}" target="_blank" rel="noopener">فتح الفيديو للتحقق</a>
      `;
    }
    const wrap = document.getElementById('storyStudioPreviewWrap');
    if (wrap) wrap.hidden = false;
    const publish = document.getElementById('storyStudioPublishBtn');
    if (publish) publish.style.display = 'flex';
    storyStudioPreviewReady = true;
    setStoryStudioNotice('المعاينة جاهزة — راجع الصورة ثم انشر القصة.', true);
  } catch (err) {
    storyStudioPreviewReady = false;
    setStoryStudioNotice(arabicErrorMessage(err, 'تعذّر الاتصال بالخادم'), false);
  } finally {
    if (button) button.disabled = false;
  }
}

async function publishStoryStudio() {
  const payload = storyStudioPayload();
  if (!storyStudioPreviewReady) {
    setStoryStudioNotice('اعمل «معاينة البطاقة» أولاً ثم انشر.', false);
    return;
  }
  if (!payload.url) {
    setStoryStudioNotice('رابط الفيديو مطلوب', false);
    return;
  }
  if (payload.is_ad && !payload.advertiser_name) {
    setStoryStudioNotice('اسم المعلن مطلوب لأي قصة إعلانية', false);
    return;
  }

  const button = document.getElementById('storyStudioPublishBtn');
  if (button) button.disabled = true;
  setStoryStudioNotice('جاري نشر القصة ورفع الصورة...', true);

  try {
    const res = await adminFetch('/api/admin/stories/studio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر نشر القصة');

    storyStudioPreviewReady = false;
    const wrap = document.getElementById('storyStudioPreviewWrap');
    if (wrap) wrap.hidden = true;
    if (button) button.style.display = 'none';
    document.getElementById('storyStudioUrl').value = '';
    document.getElementById('storyStudioTitle').value = '';
    document.getElementById('storyStudioSubtitle').value = '';
    document.getElementById('storyStudioCta').value = '';
    document.getElementById('storyStudioIsAd').checked = false;
    document.getElementById('storyStudioAdvertiser').value = '';
    const placementSelect = document.getElementById('storyStudioPlacement');
    if (placementSelect) placementSelect.value = 'bar';
    toggleStoryAdvertiserField();
    setStoryStudioNotice(`نُشرت القصة — ${STORY_PLACEMENT_LABELS[data.story && data.story.placement] || STORY_PLACEMENT_LABELS.bar}.`, true);
    await loadAdminStories();
    await loadEntryPromoStorySetting();
  } catch (err) {
    setStoryStudioNotice(arabicErrorMessage(err, 'تعذّر الاتصال بالخادم'), false);
  } finally {
    if (button) button.disabled = false;
  }
}

// «بطاقة الدخول» (2026-10): أول ما يفتح المستخدم التطبيق تظهر له بطاقة سريعة
// تشير إلى أول ستوري ثم تختفي. الخادم يحسم القصة (`GET /api/stories/entry-card`)،
// واللوحة تثبّت واحدة بالإعداد `entry_promo_story_id`: `''` = تلقائي.
const ENTRY_PROMO_AUTO_LABEL = 'تلقائي — أول ستوري نشِط';

function setEntryPromoStoryError(message) {
  const el = document.getElementById('entryPromoStoryNotice');
  if (!el) return;
  el.textContent = message || '';
  el.style.display = message ? 'block' : 'none';
}

async function loadEntryPromoStorySetting() {
  const select = document.getElementById('entryPromoStorySelect');
  if (!select) return;
  setEntryPromoStoryError(null);

  try {
    const [settingsRes, storiesRes] = await Promise.all([
      adminFetch('/api/admin/settings'),
      adminFetch('/api/stories')
    ]);
    const settingsData = await settingsRes.json();
    const storiesData = await storiesRes.json();
    if (!settingsData.success) throw new Error(settingsData.message || 'تعذّر تحميل بطاقة الدخول');
    if (!storiesData.success) throw new Error(storiesData.message || 'تعذّر تحميل القصص');

    const stories = Array.isArray(storiesData.stories) ? storiesData.stories : [];
    select.innerHTML = [
      `<option value="">${ENTRY_PROMO_AUTO_LABEL}</option>`,
      ...stories.map(story => `<option value="${Number(story.id)}">#${Number(story.id)} — ${escapeHtml(String(story.title || 'قصة'))}</option>`)
    ].join('');

    // المثبَّتة قد تكون انتهت أو حُذفت فتغيب عن `/api/stories` — حينها «تلقائي»
    // هي القراءة الصادقة، لا قيمة لا خيار لها في المنتقي.
    const pinned = settingsData.settings && settingsData.settings.entry_promo_story_id
      ? String(settingsData.settings.entry_promo_story_id)
      : '';
    const exists = Array.prototype.some.call(select.options, option => option.value === pinned);
    select.value = exists ? pinned : '';
  } catch (err) {
    // فشل التحميل لا يُفشل بقية التبويب: يبقى «تلقائي» محدَّداً والسبب في سطر صغير.
    select.innerHTML = `<option value="">${ENTRY_PROMO_AUTO_LABEL}</option>`;
    select.value = '';
    setEntryPromoStoryError(arabicErrorMessage(err, 'تعذّر تحميل بطاقة الدخول — بقيت تلقائية'));
  }
}

async function saveEntryPromoStory() {
  const select = document.getElementById('entryPromoStorySelect');
  if (!select) return;
  const button = document.getElementById('entryPromoStorySaveBtn');
  if (button) button.disabled = true;
  setEntryPromoStoryError(null);

  try {
    const res = await adminFetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      // `''` تمسح التثبيت (لا تحذف المفتاح) فيعود الخادم لأول قصة نشِطة تلقائياً.
      body: JSON.stringify({ entry_promo_story_id: select.value })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'فشل حفظ بطاقة الدخول');
    showAdminNotice('تم حفظ بطاقة الدخول');
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر الاتصال بالخادم'), 'خطأ');
  } finally {
    if (button) button.disabled = false;
  }
}

async function loadAdminStories() {
  const list = document.getElementById('adminStoriesList');
  if (!list) return;
  list.innerHTML = '<div class="empty-state" style="padding:30px; text-align:center; color:var(--text-dim);"><i class="fa-solid fa-spinner fa-spin"></i><p>جاري تحميل الستوريات...</p></div>';
  try {
    const res = await adminFetch('/api/admin/stories');
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر تحميل الستوريات');
    adminStoriesCache = Array.isArray(data.stories) ? data.stories : [];
    renderAdminStories();
  } catch (err) {
    list.innerHTML = `<div class="empty-state" style="padding:30px; text-align:center; color:var(--danger);"><i class="fa-solid fa-triangle-exclamation"></i><p>${escapeHtml(arabicErrorMessage(err, 'تعذّر تحميل الستوريات'))}</p></div>`;
  }
}

function updateStoriesOrderNotice(errorMessage = null) {
  const el = document.getElementById('storiesOrderNotice');
  if (!el) return;
  if (errorMessage) {
    el.textContent = errorMessage;
    el.style.color = 'var(--danger)';
    return;
  }
  el.style.color = '';
  el.textContent = adminStoriesOrderMode === 'manual'
    ? 'الوضع الحالي مخصّص — استخدم أزرار ▲ و▼ لتحديد الترتيب المطلوب.'
    : 'الوضع الحالي عشوائي — اختر «ترتيب مخصّص» لتفعيل أزرار الترتيب ▲ ▼ أدناه.';
}

async function loadStoriesOrderMode() {
  const select = document.getElementById('storiesOrderModeSelect');
  if (!select) return;
  updateStoriesOrderNotice();
  try {
    const res = await adminFetch('/api/admin/settings');
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر تحميل وضع الترتيب');
    const mode = data.settings && data.settings.stories_order_mode === 'manual' ? 'manual' : 'random';
    adminStoriesOrderMode = mode;
    select.value = mode;
    updateStoriesOrderNotice();
    renderAdminStories();
  } catch (err) {
    updateStoriesOrderNotice(arabicErrorMessage(err, 'تعذّر تحميل وضع الترتيب — بقي عشوائياً'));
  }
}

async function saveStoriesOrderMode() {
  const select = document.getElementById('storiesOrderModeSelect');
  if (!select) return;
  const button = document.getElementById('storiesOrderModeSaveBtn');
  if (button) button.disabled = true;
  try {
    const res = await adminFetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stories_order_mode: select.value })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'فشل حفظ وضع الترتيب');
    adminStoriesOrderMode = data.settings && data.settings.stories_order_mode === 'manual'
      ? 'manual'
      : (select.value === 'manual' ? 'manual' : 'random');
    select.value = adminStoriesOrderMode;
    updateStoriesOrderNotice();
    renderAdminStories();
    showAdminNotice('تم حفظ وضع ترتيب الإعلانات');
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر الاتصال بالخادم'), 'خطأ');
  } finally {
    if (button) button.disabled = false;
  }
}

async function moveAdminStory(storyId, delta) {
  if (adminStoriesOrderMode !== 'manual') return;
  const ids = adminStoriesCache.map(item => Number(item.id));
  const from = ids.indexOf(Number(storyId));
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return;
  [ids[from], ids[to]] = [ids[to], ids[from]];
  try {
    const res = await adminFetch('/api/admin/stories/order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ story_ids: ids })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر حفظ الترتيب');
    if (Array.isArray(data.stories)) {
      adminStoriesCache = data.stories;
    } else {
      const byId = new Map(adminStoriesCache.map(item => [Number(item.id), item]));
      adminStoriesCache = ids.map(id => byId.get(id)).filter(Boolean);
    }
    renderAdminStories();
    await loadEntryPromoStorySetting();
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر الاتصال بالخادم'), 'خطأ');
  }
}

function renderAdminStories() {
  const list = document.getElementById('adminStoriesList');
  if (!list) return;
  if (!adminStoriesCache.length) {
    list.innerHTML = `
      <div class="empty-state" style="padding:36px; text-align:center; color:var(--text-dim);">
        <i class="fa-solid fa-clapperboard" style="font-size:2.2rem; color:var(--gold-main); margin-bottom:10px;"></i>
        <p>لا توجد ستوريات بعد — الصق رابط فيديو في الأعلى واعمل معاينة.</p>
      </div>`;
    return;
  }

  const manualMode = adminStoriesOrderMode === 'manual';
  list.innerHTML = adminStoriesCache.map((story, index) => {
    const expires = story.expires_at ? new Date(story.expires_at).getTime() : null;
    const active = expires === null || expires > Date.now();
    const platform = STORY_PLATFORM_LABELS[story.link_platform] || 'فيديو';
    const image = story.image || '';
    const download = story.download_url || image;
    return `
      <article class="admin-story-card ${active ? 'is-active' : 'is-expired'}">
        <img src="${escapeHtml(image)}" alt="" loading="lazy">
        <div class="admin-story-body">
          <div class="admin-story-head">
            <h3>${manualMode ? `<span class="story-rank-badge">#${index + 1}</span> ` : ''}${escapeHtml(story.title || 'قصة')}</h3>
            <span class="story-status-badge ${active ? 'active' : 'expired'}">${active ? 'نشِطة' : 'منتهية'}</span>
          </div>
          <p class="admin-story-meta">
            <span>${escapeHtml(platform)}</span>
            <span>${escapeHtml(STORY_PLACEMENT_LABELS[story.placement] || STORY_PLACEMENT_LABELS.bar)}</span>
            ${story.cta_label ? `<span>${escapeHtml(story.cta_label)}</span>` : ''}
            ${story.is_ad ? `<span class="story-ad-chip">إعلان${story.advertiser_name ? `: ${escapeHtml(story.advertiser_name)}` : ''}</span>` : ''}
            <span>${expires === null ? 'بلا انتهاء' : `تنتهي ${new Date(story.expires_at).toLocaleDateString('ar-EG')}`}</span>
          </p>
          ${story.target_url ? `<a class="admin-story-link" href="${escapeHtml(story.target_url)}" target="_blank" rel="noopener">${escapeHtml(story.target_url)}</a>` : ''}
          <div class="admin-story-actions">
            <button type="button" class="admin-btn-ghost story-move-up" title="تحريك لأعلى" ${index === 0 || !manualMode ? 'disabled' : ''} onclick="moveAdminStory(${Number(story.id)}, -1)">▲</button>
            <button type="button" class="admin-btn-ghost story-move-down" title="تحريك لأسفل" ${index === adminStoriesCache.length - 1 || !manualMode ? 'disabled' : ''} onclick="moveAdminStory(${Number(story.id)}, 1)">▼</button>
            <button type="button" class="admin-btn-ghost" onclick="showStoryMetrics(${Number(story.id)})"><i class="fa-solid fa-chart-simple"></i> قياس</button>
            <a class="admin-btn-ghost" href="${escapeHtml(download)}" target="_blank" rel="noopener" download><i class="fa-solid fa-download"></i> تنزيل الصورة</a>
            <button type="button" class="admin-btn-ghost" onclick="copyStoryText(${Number(story.id)})"><i class="fa-solid fa-copy"></i> نسخ النص</button>
            <button type="button" class="btn-reject" onclick="deleteAdminStory(${Number(story.id)})"><i class="fa-solid fa-trash-can"></i> حذف</button>
          </div>
          <div id="storyMetrics-${Number(story.id)}" class="story-metrics" hidden></div>
        </div>
      </article>
    `;
  }).join('');
}

async function showStoryMetrics(id) {
  const box = document.getElementById(`storyMetrics-${Number(id)}`);
  if (!box) return;
  if (!box.hidden) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  box.innerHTML = '<span class="story-metrics-loading"><i class="fa-solid fa-spinner fa-spin"></i> جاري جلب الأرقام...</span>';
  try {
    const res = await adminFetch(`/api/admin/stories/${Number(id)}/metrics`);
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر جلب القياس');
    const metrics = data.metrics || {};
    const towns = Array.isArray(metrics.town_breakdown) && metrics.town_breakdown.length
      ? metrics.town_breakdown.map(row => `<span>${escapeHtml(row.town)}: ${Number(row.views)}</span>`).join('')
      : '<span>لا مدن مسجَّلة بعد</span>';
    box.innerHTML = `
      <div class="story-metric-grid">
        <div><strong>${Number(metrics.views) || 0}</strong><span>مشاهدة</span></div>
        <div><strong>${Number(metrics.distinct_viewers) || 0}</strong><span>مشاهد فريد</span></div>
        <div><strong>${Number(metrics.clicks) || 0}</strong><span>نقرة</span></div>
      </div>
      <div class="story-metric-towns">${towns}</div>
    `;
  } catch (err) {
    box.innerHTML = `<span style="color:var(--danger);">${escapeHtml(arabicErrorMessage(err, 'تعذّر جلب القياس'))}</span>`;
  }
}

async function copyStoryText(id) {
  const story = adminStoriesCache.find(item => Number(item.id) === Number(id));
  if (!story) return;
  const text = [story.title, story.cta_label || '', story.target_url || ''].filter(Boolean).join('\n');
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      showAdminNotice('تم نسخ نص القصة والرابط — جاهز للنشر على السوشيال.', 'تم النسخ');
      return;
    } catch (e) {
      // fall through to the manual box
    }
  }
  showAdminNotice(`انسخ النص يدوياً:\n${text}`, 'انسخ يدوياً');
}

async function deleteAdminStory(id) {
  const story = adminStoriesCache.find(item => Number(item.id) === Number(id));
  if (!story) return;
  if (!confirm(`حذف قصة «${story.title || ''}» وصورتها من Cloudinary؟`)) return;
  try {
    const res = await adminFetch(`/api/admin/stories/${Number(id)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر حذف القصة');
    showAdminNotice('تم حذف القصة وصورتها.', 'تم');
    await loadAdminStories();
    await loadEntryPromoStorySetting();
  } catch (err) {
    showAdminNotice(arabicErrorMessage(err, 'تعذّر الاتصال بالخادم'), 'خطأ');
  }
}

// ======================================================================
// سجل النشاط (التتبّع والتحليلات) — «فلان أضاف مناسبة كذا» مع رابط إليها
// ======================================================================
let activityLogAction = '';

const ACTIVITY_VERBS = {
  event_created: { icon: 'fa-circle-plus', verb: 'أضاف' },
  event_edited: { icon: 'fa-pen', verb: 'عدّل' },
  event_approved: { icon: 'fa-circle-check', verb: 'اعتمد ونشر' },
  event_rejected: { icon: 'fa-ban', verb: 'رفض أو أوقف' },
  event_deleted: { icon: 'fa-trash', verb: 'حذف' },
  event_owner_changed: { icon: 'fa-right-left', verb: 'نقل ملكية' },
  village_promoted: { icon: 'fa-map-pin', verb: 'اعتمد قرية من' },
  event_duplicate_override: { icon: 'fa-clone', verb: 'اعتمد رغم تنبيه التكرار' }
};

async function fetchActivityLog(page = 1) {
  const container = document.getElementById('activityLogList');
  const query = `page=${page}${activityLogAction ? `&action=${encodeURIComponent(activityLogAction)}` : ''}`;
  try {
    const res = await adminFetch(`/api/admin/analytics/activity?${query}`);
    const data = await res.json();
    if (data.success) {
      renderActivityLog(data.activity || [], data.pagination);
    } else if (container) {
      container.innerHTML = `<div class="empty-state" style="padding:30px; text-align:center; color:var(--text-dim);"><p>${escapeHtml(data.message || 'تعذّر تحميل سجل النشاط')}</p></div>`;
    }
  } catch (e) {
    console.error('Activity log error:', e);
    if (container) {
      container.innerHTML = '<div class="empty-state" style="padding:30px; text-align:center; color:var(--text-dim);"><p>تعذّر الاتصال بالخادم</p></div>';
    }
  }
}

function filterActivityLog(action) {
  activityLogAction = action;
  fetchActivityLog(1);
}

/** سطر واحد يُقرأ جملةً: «فلان أضاف مناسبة عرس «…»» ثم البلدة والوقت والتفصيل. */
function renderActivityRowHtml(row) {
  const meta = ACTIVITY_VERBS[row.action] || { icon: 'fa-circle-info', verb: row.action };
  const actor = row.actor_name
    ? `<button type="button" class="activity-actor-btn" onclick="viewUserAnalytics(${Number(row.actor_id)})" title="سجل تتبّع هذا المستخدم">${escapeHtml(row.actor_name)}</button>${row.actor_phone ? ` <span class="activity-sub">(${escapeHtml(row.actor_phone)})</span>` : ''}`
    : '<strong>مستخدم غير معروف</strong>';
  const typeName = row.occasion_type_name ? ` ${escapeHtml(row.occasion_type_name)}` : '';
  const title = row.event_title ? `«${escapeHtml(row.event_title)}»` : `رقم ${Number(row.event_id)}`;
  const detail = row.action === 'event_edited'
    ? (row.summary || '')
    : row.action === 'event_rejected' && row.details
      ? `السبب: ${row.details}`
      : row.action === 'event_owner_changed' && row.details
        ? `إلى: ${row.details}`
        : row.action === 'village_promoted' && row.details
          ? `القرية: ${row.details}`
          : row.action === 'event_duplicate_override' && row.details
            ? `مشابهة لـ: ${row.details}`
            : '';
  const sub = [row.event_town, new Date(row.created_at).toLocaleString('ar-EG'), detail].filter(Boolean).map(escapeHtml).join(' · ');
  const openBtn = row.event_exists
    ? `<button type="button" class="admin-btn-ghost" style="padding:6px 12px; font-size:0.8rem;" onclick="openAdminEvent(${Number(row.event_id)})"><i class="fa-solid fa-arrow-up-right-from-square"></i> افتح</button>`
    : '<span class="activity-sub">محذوفة</span>';
  const siteLink = row.event_exists && row.event_status === 'approved'
    ? `<a class="admin-btn-ghost" style="padding:6px 12px; font-size:0.8rem;" href="index.html?event_id=${Number(row.event_id)}" target="_blank" rel="noopener">بالموقع</a>`
    : '';
  return `
    <div class="activity-row">
      <span class="activity-icon"><i class="fa-solid ${meta.icon}"></i></span>
      <div class="activity-main">
        <div>${actor} ${meta.verb} مناسبة${typeName} ${title}</div>
        <div class="activity-sub">${sub}</div>
      </div>
      <div class="activity-actions">${openBtn}${siteLink}</div>
    </div>`;
}

function renderActivityLog(rows, pagination) {
  const container = document.getElementById('activityLogList');
  if (!container) return;
  container.innerHTML = rows.length
    ? rows.map(renderActivityRowHtml).join('')
    : '<div class="empty-state" style="padding:30px; text-align:center; color:var(--text-dim);"><p>لا نشاط مسجَّل بعد لهذا النوع</p></div>';

  const pager = document.getElementById('activityLogPagination');
  if (!pager) return;
  if (!pagination || pagination.totalPages <= 1) {
    pager.style.display = 'none';
    pager.innerHTML = '';
    return;
  }
  pager.style.display = 'flex';
  pager.innerHTML = `
    <button type="button" class="admin-btn-ghost" ${pagination.page <= 1 ? 'disabled' : ''} onclick="fetchActivityLog(${pagination.page - 1})">
      <i class="fa-solid fa-arrow-right"></i> الأحدث
    </button>
    <span style="color:var(--text-dim); font-size:0.85rem;">صفحة ${pagination.page} من ${pagination.totalPages} (إجمالي ${pagination.total})</span>
    <button type="button" class="admin-btn-ghost" ${pagination.page >= pagination.totalPages ? 'disabled' : ''} onclick="fetchActivityLog(${pagination.page + 1})">
      الأقدم <i class="fa-solid fa-arrow-left"></i>
    </button>
  `;
}

/**
 * يفتح مناسبة بعينها في تبويب المناسبات جاهزة للتعديل — من سجل النشاط أو من
 * رابط `admin.html?event=<id>`. مناسبة لم تعد في القائمة المحمَّلة تُجلب مرّة
 * أخرى؛ وإن بقيت غائبة (محذوفة أو خارج بلداتك) يُقال ذلك صراحة.
 */
async function openAdminEvent(eventId) {
  if (!allAdminEvents.some(e => e.id === eventId)) await fetchAdminEvents();
  if (!allAdminEvents.some(e => e.id === eventId)) {
    alert('هذه المناسبة لم تعد موجودة، أو أنها خارج البلدات التي تديرها');
    return;
  }
  // القائمة تُفتح على «جميع المناسبات» بلا بحث، كي تظهر المناسبة أياً كانت حالتها.
  searchKeyword = '';
  const searchInput = document.getElementById('adminEventSearch');
  if (searchInput) searchInput.value = '';
  setAdminEventsTownFilter('');
  filterEventsByStatus('all', document.querySelector('#tabEvents .filter-chip'));
  await openEventEditForm(eventId);
}

/** `admin.html?event=<id>` — يُقرأ مرّة بعد تحميل اللوحة ثم يُمحى من الشريط كي لا يعيد الفتح عند التحديث. */
async function openEventFromUrl() {
  if (typeof URLSearchParams === 'undefined' || !window.location) return;
  const params = new URLSearchParams(window.location.search);
  const eventId = Number.parseInt(params.get('event'), 10);
  if (!Number.isInteger(eventId) || eventId <= 0) return;
  params.delete('event');
  const rest = params.toString();
  try {
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  } catch (e) { /* history غير متاح — يبقى الرابط كما هو */ }
  await openAdminEvent(eventId);
}

function filterEventsByStatus(status, btnElement) {
  currentFilterStatus = status;
  if (btnElement) {
    document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
    btnElement.classList.add('active');
  }
  switchAdminTab('tabEvents');
  renderAdminEvents();
}

function handleAdminEventSearch() {
  searchKeyword = document.getElementById('adminEventSearch').value.trim();
  renderAdminEvents();
}

/** فلتر بلدة مطابِق حرفياً ('' يلغيه) — مع زرّ ظاهر في شريط المناسبات لإلغائه. */
function setAdminEventsTownFilter(town) {
  adminEventsTownFilter = town || '';
  const chip = document.getElementById('adminEventsTownFilterChip');
  if (chip) {
    chip.style.display = adminEventsTownFilter ? '' : 'none';
    chip.innerHTML = adminEventsTownFilter
      ? `<i class="fa-solid fa-xmark"></i> البلدة: ${escapeHtml(adminEventsTownFilter)} — إلغاء الفلتر`
      : '';
  }
  renderAdminEvents();
}

// ======================================================================
// 8ب. Event Edit — زرّ «تعديل» على بطاقة المناسبة (#43)
//
// النموذج نفسه غير موجود في admin.html — يُبنى ويُدرج ديناميكياً هنا عند أول
// استخدام (ensureEventEditFormMounted) بدل لمس admin.html، ويُلحَق داخل
// #tabEvents تحت قائمة البطاقات، بنفس نمط pane-box في بقية اللوحة.
//
// PATCH /api/events/:id (لا /api/admin/events/:id) — نفس مسار المالك/الأدمن
// المحلي؛ الملصق والمقطع الصوتي يُرفعان ملفاً (artist_image_url وحده رابط
// نصّي)، ويرسل الفرق فقط: كل حقل غير مُغيَّر يبقى `undefined` ولا يدخل
// الحمولة، لأن الخادم يرفض 400 «لم يتم إرسال أي تعديل» ويترك كل undefined
// كما هو (قيد ٤).
// ======================================================================

let evtDraftDebounceTimer = null;

function collectEventEditFormDraft() {
  if (!editingEventId) return null;
  const form = document.getElementById('eventEditForm');
  if (!form) return null;

  const values = {};
  const inputs = form.querySelectorAll('input, select, textarea');
  let hadFiles = false;

  inputs.forEach(el => {
    if (!el.id || el.type === 'submit' || el.type === 'button' || el.type === 'password') return;
    if (el.closest && el.closest('#evtHonoreesEditor')) return;
    if (el.closest && el.closest('#evtExtraDaysEditor')) return;
    if (el.type === 'file') {
      if (el.files && el.files.length > 0) hadFiles = true;
      return;
    }
    const val = el.value;
    if (val !== undefined && val !== null) {
      values[el.id] = val;
    }
  });

  const honorees = collectEventHonorees();
  const extraDays = collectEventDays('evtExtraDaysEditor');

  return {
    event_id: editingEventId,
    values,
    honorees,
    extra_days: extraDays,
    hadFiles,
    updated_at: Date.now()
  };
}

function saveEventEditDraft() {
  if (!editingEventId) return;
  clearTimeout(evtDraftDebounceTimer);
  evtDraftDebounceTimer = setTimeout(() => {
    try {
      const draft = collectEventEditFormDraft();
      if (draft && editingEventId) {
        localStorage.setItem(`negev_draft_event_${editingEventId}`, JSON.stringify(draft));
      }
    } catch (e) {}
  }, 500);
}

function checkEventEditDraft(eventId) {
  try {
    const raw = localStorage.getItem(`negev_draft_event_${eventId}`);
    if (!raw) return;
    const draft = JSON.parse(raw);
    if (!draft || !draft.updated_at) return;
    if (Date.now() - draft.updated_at > 24 * 60 * 60 * 1000) {
      localStorage.removeItem(`negev_draft_event_${eventId}`);
      return;
    }
    const notice = document.getElementById('evtDraftNotice');
    if (notice) notice.style.display = 'flex';
  } catch (e) {}
}

function discardEventEditDraft() {
  if (editingEventId) {
    try {
      localStorage.removeItem(`negev_draft_event_${editingEventId}`);
    } catch (e) {}
  }
  const notice = document.getElementById('evtDraftNotice');
  if (notice) notice.style.display = 'none';
  const fileNotice = document.getElementById('evtDraftFileNotice');
  if (fileNotice) fileNotice.style.display = 'none';
}

function applyEventEditDraft() {
  if (!editingEventId) return;
  try {
    const raw = localStorage.getItem(`negev_draft_event_${editingEventId}`);
    if (!raw) return;
    const draft = JSON.parse(raw);
    if (!draft) return;

    if (draft.values) {
      // المحافظة قبل البلدة: قائمة #evtTown تُبنى من بلدات المحافظة، ومحافظة
      // مسودّة لم تبق نشطة تعود إلى محافظة المناسبة نفسها.
      populateEvtRegionSelect(draft.values.evtRegion);
      populateEvtTownSelect(draft.values.evtTown || '');
      Object.keys(draft.values).forEach(id => {
        if (id === 'evtRegion' || id === 'evtTown') return;
        const el = document.getElementById(id);
        if (el) {
          el.value = draft.values[id];
        }
      });
      handleEventEditTownChange();
      if (draft.values.evtVillage) {
        const vilEl = document.getElementById('evtVillage');
        if (vilEl) vilEl.value = draft.values.evtVillage;
      }
      syncRequestedVillageInput('evt');
      showEventAudioPreview(document.getElementById('evtAudioUrl').value);
    }

    if (Array.isArray(draft.honorees) && draft.honorees.length > 0) {
      renderEventHonoreesEditor(draft.honorees);
    }

    if (Array.isArray(draft.extra_days) && draft.extra_days.length > 0) {
      const group = document.getElementById('evtExtraDaysGroup');
      // نوع لا يُظهر الأيام لا يُسترجَع له صفّ محفوظ حتى لو حملته مسودّة قديمة.
      if (!group || group.style.display !== 'none') {
        renderEventExtraDaysEditor(draft.extra_days);
      }
    }

    if (draft.hadFiles) {
      const fileNotice = document.getElementById('evtDraftFileNotice');
      if (fileNotice) fileNotice.style.display = 'flex';
    }

    const notice = document.getElementById('evtDraftNotice');
    if (notice) notice.style.display = 'none';
  } catch (e) {}
}

function ensureEventEditFormMounted() {
  if (document.getElementById('eventEditFormWrapper')) return;
  const tabEvents = document.getElementById('tabEvents');
  if (!tabEvents) return;

  const wrapper = document.createElement('div');
  wrapper.className = 'pane-box';
  wrapper.id = 'eventEditFormWrapper';
  wrapper.style.display = 'none';
  wrapper.style.marginTop = '20px';

  const criticalHint = '<span style="color:var(--warn-yellow); font-size:0.78rem; margin-inline-start:6px;"><i class="fa-solid fa-triangle-exclamation"></i> حرج — يعيد مناسبة معتمدة إلى المراجعة</span>';
  // نفس وسم criticalHint أعلاه حرفياً، بصياغة تخصّ الأيام الإضافية: تصنيف
  // الخادم لهذا الحقل أخصّ من «حرج» العام (تغيير التاريخ أو المكان فقط حرِج).
  const extraDaysCriticalHint = '<span style="color:var(--warn-yellow); font-size:0.78rem; margin-inline-start:6px;"><i class="fa-solid fa-triangle-exclamation"></i> تغيير تاريخ يوم أو مكانه حرج — يعيد مناسبة معتمدة إلى المراجعة</span>';

  wrapper.innerHTML = `
    <div class="pane-header">
      <h2 id="eventEditFormTitle"><i class="fa-solid fa-pen"></i> تعديل مناسبة</h2>
      <p>يُرسَل الحقل المتغيّر فقط. الحقول المعلَّمة أدناه حرِجة: تغييرها في مناسبة معتمدة يعيدها إلى قائمة المراجعة حتى تُعتمد ثانيةً.</p>
    </div>

    <div id="eventEditForbiddenNotice" style="display:none; padding:16px; margin-bottom:16px; border-radius:8px; background:var(--surface-sunk); color:var(--danger-red); text-align:center;"></div>

    <!-- Draft notices (spec stories 58, 59, 60) -->
    <div id="evtDraftNotice" class="admin-draft-banner" style="display:none;">
      <div class="admin-draft-banner-content">
        <i class="fa-solid fa-file-lines"></i>
        <span>توجد مسودّة محفوظة لتعديل هذه المناسبة. هل تريد استرجاع التعديلات؟</span>
      </div>
      <div class="admin-draft-banner-actions">
        <button type="button" class="admin-btn-primary session-renew-btn" onclick="applyEventEditDraft()">
          <i class="fa-solid fa-rotate-left"></i> استرجاع المسودّة
        </button>
        <button type="button" class="admin-btn-ghost" style="padding:6px 12px; font-size:0.85rem;" onclick="discardEventEditDraft()">
          <i class="fa-solid fa-trash-can"></i> تجاهل وحذف
        </button>
      </div>
    </div>
    <div id="evtDraftFileNotice" class="admin-draft-file-alert" style="display:none;">
      <i class="fa-solid fa-triangle-exclamation"></i>
      <span>الصورة والملف المرفق لم يُحفظا لأسباب أمنية — يرجى إعادة اختيارهما إن رغبت في تعديلهما.</span>
    </div>

    <form id="eventEditForm" class="admin-form" onsubmit="handleEventEditSubmit(event)">
      <div class="form-row">
        <div class="form-group half">
          <label>العنوان</label>
          <input type="text" id="evtTitle" maxlength="255">
        </div>
        <div class="form-group half">
          <label>العائلة/العشيرة</label>
          <input type="text" id="evtFamilyClan" maxlength="150">
        </div>
      </div>

      <div class="form-group">
        <label>أصحاب المناسبة *</label>
        <div id="evtHonoreesEditor"></div>
        <button type="button" class="btn-approve" style="flex:none; width:auto; margin-top:8px;" onclick="addEventHonoreeRow()">
          <i class="fa-solid fa-plus"></i> إضافة اسم
        </button>
      </div>

      <div class="form-group">
        <label>المحافظة</label>
        <select id="evtRegion" onchange="handleEvtRegionChange()"></select>
      </div>

      <div class="form-row">
        <div class="form-group half">
          <label>البلدة ${criticalHint}</label>
          <select id="evtTown" onchange="handleEventEditTownChange()">
            ${townSelectOptionsHtml()}
          </select>
        </div>
        <div class="form-group half" id="evtVillageGroup" style="display:none;">
          <label>القرية ${criticalHint}</label>
          <select id="evtVillage" onchange="syncRequestedVillageInput('evt')"></select>
          ${requestedVillageInputHtml('evt')}
        </div>
      </div>

      <div class="form-row">
        <div class="form-group half">
          <label>وصف المكان (لـ Waze وGoogle Maps) ${criticalHint}</label>
          <input type="text" id="evtLocationName" maxlength="1000">
        </div>
        <div class="form-group half">
          <label>مكان إضافي</label>
          <input type="text" id="evtSecondaryLocation" maxlength="1000">
        </div>
      </div>

      <div class="form-group">
        <label>موقع المناسبة على الخريطة ${criticalHint}</label>
        <div id="evtLocationMap" class="admin-map-picker"></div>
        <div class="map-picker-actions">
          <button type="button" class="admin-btn-ghost" onclick="useMyLocationForEvent()">
            <i class="fa-solid fa-location-crosshairs"></i> موقعي الآن
          </button>
          <button type="button" class="admin-btn-ghost" onclick="clearEventLocation()">
            <i class="fa-solid fa-eraser"></i> مسح التحديد
          </button>
          <span class="hint-text" id="evtCoordsLabel"></span>
        </div>
        <!-- الحقلان يحملان القيمة المُرسَلة فعلاً؛ الخريطة تكتب فيهما. للقراءة
             فقط لأن كتابة إحداثيات بخط اليد كانت الشكوى الأصلية. -->
        <input type="hidden" id="evtLat">
        <input type="hidden" id="evtLng">
      </div>
      <p style="font-size:0.78rem; color:var(--text-dim); margin-top:-8px;">اختيار قرية يستبدل الإحداثيات بإحداثياتها تلقائياً ما لم تُحرَّك الدبّوس هنا في نفس الحفظة.</p>

      <div class="form-row">
        <div class="form-group half">
          <label>تاريخ المناسبة ${criticalHint}</label>
          <input type="date" id="evtEventDate">
        </div>
        <div class="form-group half">
          <label>تاريخ الانتهاء ${criticalHint}</label>
          <input type="date" id="evtEventEndDate">
        </div>
      </div>

      <div class="form-row">
        <div class="form-group half">
          <label>سهرة الشباب والدحة</label>
          <input type="date" id="evtYouthPartyDate">
        </div>
        <div class="form-group half">
          <label>وقت العشاء</label>
          <input type="text" id="evtDinnerTime" maxlength="100" placeholder="مثال: 7:30 مساءً — اتركه فارغاً إن لم يُحدَّد">
        </div>
      </div>

      <div class="form-group" id="evtExtraDaysGroup">
        <label>أيام إضافية ${extraDaysCriticalHint}</label>
        <div id="evtExtraDaysEditor"></div>
        <button type="button" class="btn-approve" style="flex:none; width:auto; margin-top:8px;" onclick="addEventDayRow('evtExtraDaysEditor')">
          <i class="fa-solid fa-plus"></i> أضف يوماً
        </button>
      </div>

      <div class="form-row">
        <div class="form-group half">
          <label>رقم التواصل</label>
          <input type="text" id="evtHostPhone" maxlength="30">
        </div>
        <div class="form-group half">
          <label>اسم الفنان</label>
          <input type="text" id="evtArtistName" maxlength="150">
        </div>
      </div>

      <div class="form-row">
        <div class="form-group half">
          <label>صورة الملصق</label>
          <img id="evtPosterPreview" class="admin-media-preview" alt="" style="display:none;">
          <input type="file" id="evtPosterFile" accept="image/*" onchange="previewEventPoster(event)">
          <span class="hint-text">اختر صورة من جهازك لتحلّ محلّ الملصق الحالي، أو اترك الحقل واكتب رابطاً أدناه.</span>
          <input type="text" id="evtPosterUrl" maxlength="2000" placeholder="https://..." style="margin-top:8px;">
        </div>
        <div class="form-group half">
          <label>رابط صورة الفنان (URL)</label>
          <input type="text" id="evtArtistImageUrl" maxlength="2000" placeholder="https://...">
        </div>
      </div>

      <div class="form-row">
        <div class="form-group half">
          <label>المقطع الصوتي</label>
          <audio id="evtAudioPreview" class="default-audio-player" controls preload="none" style="display:none;"></audio>
          <input type="file" id="evtAudioFile" accept="audio/*">
          <span class="hint-text">اختر ملفاً صوتياً من جهازك ليحلّ محلّ المقطع الحالي.</span>
          <input type="hidden" id="evtAudioUrl">
          <button type="button" class="btn-reject" id="evtAudioRemoveBtn" onclick="removeEventEditAudio()" style="display:none; margin-top:8px;"><i class="fa-solid fa-trash"></i> إزالة المقطع</button>
        </div>
        <div class="form-group half">
          <label>عنوان المقطع الصوتي</label>
          <input type="text" id="evtAudioTitle" maxlength="200">
        </div>
      </div>

      <div id="evtAmendmentsLogWrapper" style="display:none; margin-top:10px;">
        <h3 style="font-size:0.95rem; color:var(--gold-main); margin-bottom:8px;"><i class="fa-solid fa-clock-rotate-left"></i> سجلّ التعديلات</h3>
        <div id="evtAmendmentsLog"></div>
      </div>

      <div style="display:flex; gap:10px; margin-top:16px;">
        <button type="submit" class="admin-btn-primary" id="evtEditSubmitBtn">
          <i class="fa-solid fa-check"></i> حفظ التعديل
        </button>
        <button type="button" class="admin-btn-primary" style="background:var(--surface-sunk); color:var(--text-main);" onclick="closeEventEditForm()">
          إلغاء
        </button>
      </div>
    </form>
  `;

  tabEvents.appendChild(wrapper);

  const editForm = document.getElementById('eventEditForm');
  if (editForm && !editForm.__draftListenersAttached) {
    editForm.__draftListenersAttached = true;
    editForm.addEventListener('input', saveEventEditDraft);
    editForm.addEventListener('change', saveEventEditDraft);
  }
}

/**
 * يملأ منتقي محافظة المناسبة في اللوحة من REGIONS ويختار: محافظة المناسبة نفسها
 * إن كانت نشطة، وإلا المحافظة التي تحتوي بلدتها، وإلا الأولى — منتقٍ بلا اختيار
 * يقفل منتقي البلدة على قائمة كل المنصة.
 */
function populateEvtRegionSelect(regionId) {
  const select = document.getElementById('evtRegion');
  if (!select) return;
  const town = editingEventOriginal ? editingEventOriginal.town : '';
  const containing = REGIONS.find(region => Array.isArray(region.towns) && region.towns.includes(town)) || null;
  const chosen = regionById(regionId) || containing || REGIONS[0] || null;
  select.innerHTML = REGIONS.map(region =>
    `<option value="${escapeHtml(String(region.id))}">${escapeHtml(region.name)}</option>`).join('');
  select.value = chosen ? String(chosen.id) : '';
}

/**
 * تغيير محافظة المناسبة: بلداتها وحدها وتُختار الأولى، ثم معالج البلدة نفسه كي
 * يتبع منتقي القرية («القرى والتجمعات») البلدة الناتجة.
 */
function handleEvtRegionChange() {
  const regionSelect = document.getElementById('evtRegion');
  const townSelect = document.getElementById('evtTown');
  if (!regionSelect || !townSelect) return;
  townSelect.innerHTML = regionTownOptionsHtml(regionSelect.value, '');
  if (townSelect.options.length) townSelect.selectedIndex = 0;
  handleEventEditTownChange();
}

function populateEvtTownSelect(selectedVal) {
  const select = document.getElementById('evtTown');
  if (!select) return;
  const val = selectedVal !== undefined ? selectedVal : select.value;
  const regionSelect = document.getElementById('evtRegion');
  // بلدة المناسبة الحالية تبقى خياراً مختاراً حتى لو غابت عن قائمة محافظتها
  // (معطَّلة أو قديمة) — وإلا اختار المتصفّح أول بلدة وأرسلها الحفظ فرقاً لم
  // يطلبه أحد. وقائمة المحافظة وحدها هي المعروضة تحتها.
  select.innerHTML = regionTownOptionsHtml(regionSelect ? regionSelect.value : '', val);
  if (val) {
    select.value = val;
  }
}

function onTownsUpdated() {
  // كل منتقٍ يعاد بناؤه من مصدره الجديد: محافظة النشر المباشر قد تسبق وصول
  // محافظات GET /api/towns، ومنتقي المناسبة يتبع محافظتها هي.
  syncDirRegionControls();
  populateEvtTownSelect();
  // قرى المناسبة تتبع المصدر نفسه: قد تصل GET /api/towns بعد فتح النموذج
  // (اعتماد قرية أو جلب متأخر)، فتُعاد خيارات منتقيها إن كان ظاهراً.
  handleEventEditTownChange();
  if (typeof allAdminsWithTowns !== 'undefined' && allAdminsWithTowns.length > 0) {
    renderAdminsList();
  }
  const provWrapper = document.getElementById('providerFormWrapper');
  if (provWrapper && provWrapper.style.display !== 'none') {
    const checked = collectProviderTowns();
    const scopedTowns = isSuperAdminRole() ? TOWNS : deriveScopedTowns();
    renderProviderTownsPicker(scopedTowns, checked);
  }
  // `REGIONS` هنا احتياط مصدر محافظات القرى حين يعجز GET /api/admin/towns.
  syncVillageRegionControls();
}

/** يجلب البلدات والقرى من GET /api/towns العام، ويستبعد 'الكل'. */
async function fetchTowns() {
  if (townsFetchPromise) return townsFetchPromise;
  townsFetchPromise = (async () => {
    try {
      const res = await apiFetch('/api/towns');
      const data = await res.json();
      if (data.success) {
        if (Array.isArray(data.towns)) {
          const fetched = data.towns.filter(t => t !== 'الكل');
          if (fetched.length > 0) {
            TOWNS = fetched;
          }
        }
        if (Array.isArray(data.villages)) {
          allTownVillages = data.villages;
        }
        if (Array.isArray(data.regions)) {
          REGIONS = data.regions;
        }
        onTownsUpdated();
        return true;
      }
      townsFetchPromise = null;
      return false;
    } catch (e) {
      console.error('Towns/villages fetch error (keeping fallbacks):', e);
      townsFetchPromise = null;
      return false;
    }
  })();
  return townsFetchPromise;
}

/**
 * يبني خيارات قرية المناسبة من محافظة النموذج (#evtRegion) وحدها. والقرية
 * الحالية تبقى خياراً مختاراً حتى لو غابت عن القائمة المصغّرة (قرية عُطِّلت أو
 * نُقلت أو قيمة قديمة) — بنفس قاعدة بلدة المناسبة — كي لا يُرسَل الحفظ فرقاً لم
 * يطلبه أحد. بلا معرّف مطلوب يُحفظ ما هو مختار الآن: المصدر تغيّر لا المستخدم.
 */
function renderEventVillageOptions(selectedId) {
  const select = document.getElementById('evtVillage');
  if (!select) return;
  const current = selectedId === undefined ? select.value : (selectedId != null ? String(selectedId) : '');
  const villages = evtVillageList();
  let html = villageSelectOptionsHtml(villages, '— بلا قرية محددة —');
  if (current && current !== VILLAGE_OTHER_VALUE && !villages.some(v => String(v.id) === current)) {
    const known = allTownVillages.find(v => String(v.id) === current);
    html += `<option value="${escapeHtml(current)}">${escapeHtml(known ? known.name : 'القرية الحالية')}</option>`;
  }
  select.innerHTML = html;
  select.value = current;
}

/**
 * إظهار/إخفاء منتقي القرية حسب البلدة — village_id غير مقبول أصلاً إلا ضمن
 * VILLAGES_TOWN (قيد ٣، 400 من الخادم غير ذلك). وحين يظهر المنتقي تُعاد خياراته
 * من المحافظة الحالية إن تغيّرت، مع الإبقاء على القرية المختارة.
 */
function handleEventEditTownChange() {
  const townSelect = document.getElementById('evtTown');
  const group = document.getElementById('evtVillageGroup');
  const select = document.getElementById('evtVillage');
  // قد يُستدعى عند وصول GET /api/towns قبل بناء النموذج أصلاً.
  if (!townSelect || !group || !select) return;
  if (townSelect.value === VILLAGES_TOWN) {
    group.style.display = '';
    renderEventVillageOptions();
  } else {
    group.style.display = 'none';
    select.value = '';
  }
  syncRequestedVillageInput('evt');
}

function renderEventHonoreesEditor(honorees) {
  const container = document.getElementById('evtHonoreesEditor');
  const rows = (honorees && honorees.length) ? honorees : [{ name: '', role: '' }];
  container.innerHTML = rows.map(h => `
    <div class="ot-field-row" data-honoree-row>
      <input type="text" class="evt-honoree-name" placeholder="الاسم" maxlength="150" value="${escapeHtml(h.name || '')}" style="flex:2;">
      <input type="text" class="evt-honoree-role" placeholder="الصفة (اختياري، مثال: العريس)" maxlength="60" value="${escapeHtml(h.role || '')}" style="flex:2;">
      <button type="button" class="btn-delete" onclick="this.closest('[data-honoree-row]').remove()" title="حذف">
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>
  `).join('');
}

function addEventHonoreeRow() {
  const container = document.getElementById('evtHonoreesEditor');
  if (!container) return;
  const row = document.createElement('div');
  row.className = 'ot-field-row';
  row.setAttribute('data-honoree-row', '');
  row.innerHTML = `
    <input type="text" class="evt-honoree-name" placeholder="الاسم" maxlength="150" style="flex:2;">
    <input type="text" class="evt-honoree-role" placeholder="الصفة (اختياري، مثال: العريس)" maxlength="60" style="flex:2;">
    <button type="button" class="btn-delete" onclick="this.closest('[data-honoree-row]').remove()" title="حذف">
      <i class="fa-solid fa-xmark"></i>
    </button>
  `;
  container.appendChild(row);
}

function collectEventHonorees() {
  return Array.from(document.querySelectorAll('#evtHonoreesEditor [data-honoree-row]')).map(row => ({
    name: row.querySelector('.evt-honoree-name').value.trim(),
    role: row.querySelector('.evt-honoree-role').value.trim()
  })).filter(h => h.name);
}

function honoreesEqual(a, b) {
  const listA = a || [];
  const listB = b || [];
  if (listA.length !== listB.length) return false;
  return listA.every((h, i) => h.name === listB[i].name && (h.role || '') === (listB[i].role || ''));
}

/**
 * صفوف الأيام الإضافية في نموذج تعديل المناسبة — تعتمد addEventDayRow
 * المشتركة نفسها (occasionForm.js) التي يبني بها الموقع العام النشر ونموذج
 * النشر المباشر، فتتشارك الشاشات الثلاث صنف `.event-day-row` وتخطيطه بدل
 * نسخة موازية. الحاوية `#evtExtraDaysEditor` هي ما يخصّ هذا النموذج وحده.
 */
function renderEventExtraDaysEditor(days) {
  const container = document.getElementById('evtExtraDaysEditor');
  if (!container) return;
  container.innerHTML = '';
  const rows = (days && days.length) ? days : [{ name: '', date: '', place: '', time: '' }];
  rows.forEach(day => addEventDayRow('evtExtraDaysEditor', day));
}

function extraDaysEqual(a, b) {
  const listA = a || [];
  const listB = b || [];
  if (listA.length !== listB.length) return false;
  return listA.every((day, i) =>
    (day.name || '') === (listB[i].name || '') &&
    (day.date || '') === (listB[i].date || '') &&
    (day.place || '') === (listB[i].place || '') &&
    (day.time || '') === (listB[i].time || ''));
}

/**
 * هل يحرّك تعديل الأيام الجدولَ أم يكتفي بوصفه — نفس قاعدة الخادم
 * (classifyEventDaysAmendment) حرفياً: حرِج حين تختلف مجموعة أزواج
 * (التاريخ، المكان) — يوم أُضيف أو حُذف أو غيّر تاريخه أو مكانه — أو حين تبقى
 * أسماء الأيام هي هي لكن تُسنَد إلى تواريخ/أماكن أخرى (تبديل)؛ تجميلي فيما
 * عدا ذلك (إعادة تسمية و/أو تغيير وقت على يوم بقي في تاريخه ومكانه). وإعادة
 * تسمية تصادف تبديلاً تغيّر اسم أحد الطرفين فلا تتطابق المجموعتان، فتبقى
 * تجميلية عمداً — التباس معترَف به، مطابق لقرار الخادم.
 */
function extraDaysPlacementChanged(a, b) {
  const pairs = list => (list || []).map(day => `${day.date || ''}\u0000${day.place || ''}`).sort();
  const listA = pairs(a);
  const listB = pairs(b);
  if (listA.length !== listB.length) return true;
  if (listA.some((pair, i) => pair !== listB[i])) return true;
  // نفس أزواج (التاريخ، المكان): إسناد أسماء الأيام نفسها إلى تواريخ/أماكن
  // أخرى تبديلٌ حرِج أيضاً، لا مجرّد إعادة تسمية.
  const names = list => (list || []).map(day => day.name || '').sort();
  const namesA = names(a);
  const namesB = names(b);
  if (namesA.length !== namesB.length || namesA.some((name, i) => name !== namesB[i])) return false;
  const triples = list => (list || []).map(day => `${day.name || ''}\u0000${day.date || ''}\u0000${day.place || ''}`).sort();
  const triplesA = triples(a);
  const triplesB = triples(b);
  return triplesA.length !== triplesB.length || triplesA.some((triple, i) => triple !== triplesB[i]);
}

/** سجلّ اختياري (المرجّح المذكور في المهمة) — GET /api/events/:id/amendments، نفس حارس الملكية القائم أصلاً. */
function renderEventAmendmentsLog(amendments) {
  const wrapperEl = document.getElementById('evtAmendmentsLogWrapper');
  const listEl = document.getElementById('evtAmendmentsLog');
  if (!wrapperEl || !listEl) return;

  if (!amendments || !amendments.length) {
    wrapperEl.style.display = 'none';
    listEl.innerHTML = '';
    return;
  }

  wrapperEl.style.display = 'block';
  listEl.innerHTML = amendments.map(a => `
    <div style="padding:8px 10px; border-bottom:1px solid var(--admin-card-border); font-size:0.8rem; color:var(--text-dim);">
      <span class="status-tag ${a.classification === 'critical' ? 'rejected' : 'approved'}" style="font-size:0.7rem;">${a.classification === 'critical' ? 'حرِج' : 'تجميلي'}</span>
      <strong style="color:var(--text-main);">${escapeHtml(a.field)}</strong>:
      ${escapeHtml(a.old_value || '—')} ← ${escapeHtml(a.new_value || '—')}
      <span style="margin-inline-start:6px;">(${escapeHtml(a.changed_by_name || 'غير معروف')} — ${new Date(a.created_at).toLocaleString('ar-EG')})</span>
    </div>
  `).join('');
}

function toDateInputValue(value) {
  if (!value) return '';
  return String(value).slice(0, 10);
}

async function openEventEditForm(id) {
  const evt = allAdminEvents.find(e => e.id === id);
  if (!evt) return;

  ensureEventEditFormMounted();
  await fetchTowns();

  const wrapper = document.getElementById('eventEditFormWrapper');
  const forbiddenNotice = document.getElementById('eventEditForbiddenNotice');
  const form = document.getElementById('eventEditForm');
  forbiddenNotice.style.display = 'none';
  form.style.display = '';
  form.reset();

  // يجلب أصحاب المناسبة (لا يحملها GET /api/admin/events — SELECT e.* بلا
  // event_honorees) وسجلّ التعديلات معاً. نفس مسار المالك/الأدمن المحلي
  // (assertCanManageEvent) — 403 هنا حقيقة راهنة من الخادم لا تُخفى (نفس نمط
  // fetchOccasionTypes)، ويشمل حالتي "خارج بلداتك" و"الجلسة منتهية" معاً بنص
  // الخادم نفسه فيتميّزان تلقائياً بلا تفريق من العميل.
  let honorees = [{ name: evt.groom_name || '', role: '' }];
  let extraDays = [];
  let amendments = [];
  let eventTypeFields = null;
  try {
    const [detailRes, amendRes] = await Promise.all([
      adminFetch(`/api/events/${id}`),
      adminFetch(`/api/events/${id}/amendments`)
    ]);
    const detailData = await detailRes.json();

    if (detailRes.status === 403 || detailRes.status === 404) {
      forbiddenNotice.style.display = 'block';
      forbiddenNotice.innerHTML = `<i class="fa-solid fa-lock"></i> ${escapeHtml(detailData.message || 'تعذّر الوصول إلى هذه المناسبة')}`;
      form.style.display = 'none';
      editingEventId = null;
      editingEventOriginal = null;
      wrapper.style.display = 'block';
      wrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    if (detailData.success && Array.isArray(detailData.event.honorees) && detailData.event.honorees.length) {
      honorees = detailData.event.honorees;
    }
    if (detailData.success && detailData.event.occasion_type && Array.isArray(detailData.event.occasion_type.fields)) {
      eventTypeFields = detailData.event.occasion_type.fields;
    }
    // من يوم المناسبة كما يخزّنه الخادم (day_date/day_time) إلى شكل حقول
    // النموذج (date/time) — نفس تحويل نموذج الموقع العام.
    if (detailData.success && Array.isArray(detailData.event.extra_days)) {
      extraDays = detailData.event.extra_days.map(day => ({
        name: day.name || '',
        date: toDateInputValue(day.day_date),
        place: day.place || '',
        time: day.day_time || ''
      }));
    }
    if (amendRes.ok) {
      const amendData = await amendRes.json();
      if (amendData.success) amendments = amendData.amendments || [];
    }
  } catch (e) {
    console.error('Event detail fetch error:', e);
  }

  editingEventId = id;
  editingEventOriginal = {
    title: evt.title || '',
    family_clan: evt.family_clan || '',
    town: evt.town || '',
    // محافظة المناسبة نفسها — تقود منتقي البلدة وحده، ولا تدخل حمولة الحفظ
    // (region_id لا يُرسَل من اللوحة أصلاً؛ الخادم يشتقّه من البلدة/القرية).
    region_id: evt.region_id ?? null,
    village_id: evt.village_id ?? null,
    requested_village_name: evt.requested_village_name || '',
    location_name: evt.location_name || '',
    secondary_location_name: evt.secondary_location_name || '',
    latitude: evt.latitude != null ? String(evt.latitude) : '',
    longitude: evt.longitude != null ? String(evt.longitude) : '',
    event_date: toDateInputValue(evt.event_date),
    event_end_date: toDateInputValue(evt.event_end_date),
    youth_party_date: toDateInputValue(evt.youth_party_date),
    dinner_time: evt.dinner_time || '',
    poster_url: evt.poster_url || '',
    audio_url: evt.audio_url || '',
    audio_title: evt.audio_title || '',
    host_phone: evt.host_phone || '',
    artist_name: evt.artist_name || '',
    artist_image_url: evt.artist_image_url || '',
    honorees,
    extra_days: extraDays,
    status: evt.status
  };

  document.getElementById('eventEditFormTitle').innerHTML =
    `<i class="fa-solid fa-pen"></i> تعديل مناسبة: ${escapeHtml(evt.title || evt.groom_name || '')}`;

  document.getElementById('evtTitle').value = editingEventOriginal.title;
  document.getElementById('evtFamilyClan').value = editingEventOriginal.family_clan;
  // المحافظة أولاً ثم بلداتها: منتقي البلدة يُبنى من محافظة المناسبة نفسها.
  populateEvtRegionSelect(editingEventOriginal.region_id);
  populateEvtTownSelect(editingEventOriginal.town);
  document.getElementById('evtTown').value = editingEventOriginal.town;
  document.getElementById('evtLocationName').value = editingEventOriginal.location_name;
  document.getElementById('evtSecondaryLocation').value = editingEventOriginal.secondary_location_name;
  document.getElementById('evtLat').value = editingEventOriginal.latitude;
  document.getElementById('evtLng').value = editingEventOriginal.longitude;
  document.getElementById('evtEventDate').value = editingEventOriginal.event_date;
  document.getElementById('evtEventEndDate').value = editingEventOriginal.event_end_date;
  document.getElementById('evtYouthPartyDate').value = editingEventOriginal.youth_party_date;
  document.getElementById('evtDinnerTime').value = editingEventOriginal.dinner_time;
  document.getElementById('evtPosterUrl').value = editingEventOriginal.poster_url;
  document.getElementById('evtAudioUrl').value = editingEventOriginal.audio_url;
  document.getElementById('evtAudioTitle').value = editingEventOriginal.audio_title;
  document.getElementById('evtHostPhone').value = editingEventOriginal.host_phone;
  document.getElementById('evtArtistName').value = editingEventOriginal.artist_name;
  document.getElementById('evtArtistImageUrl').value = editingEventOriginal.artist_image_url;

  renderEventVillageOptions(editingEventOriginal.village_id);
  document.getElementById('evtVillage').value = editingEventOriginal.village_id != null ? String(editingEventOriginal.village_id) : '';
  // قرية مقترحة غير مدرجة — تُعرَض كما كتبها الناشر تحت «قريتي غير موجودة».
  document.getElementById('evtRequestedVillage').value = editingEventOriginal.requested_village_name;
  if (editingEventOriginal.village_id == null && editingEventOriginal.requested_village_name) {
    document.getElementById('evtVillage').value = VILLAGE_OTHER_VALUE;
  }
  handleEventEditTownChange();

  renderEventHonoreesEditor(editingEventOriginal.honorees);
  // النوع يقرّر ظهور قسم الأيام (كما يقرّر ظهور بقية الحقول على الموقع العام)؛
  // نوع غير معروف للواجهة يُبقي القسم ظاهراً بدل إخفاء أيام قائمة فعلاً.
  const extraDaysGroup = document.getElementById('evtExtraDaysGroup');
  const showsExtraDays = !eventTypeFields || eventTypeFields.some(f => f.field_key === 'extra_days');
  if (extraDaysGroup) extraDaysGroup.style.display = showsExtraDays ? '' : 'none';
  if (showsExtraDays) {
    renderEventExtraDaysEditor(editingEventOriginal.extra_days);
  } else {
    document.getElementById('evtExtraDaysEditor').innerHTML = '';
  }
  renderEventAmendmentsLog(amendments);

  const posterFileInput = document.getElementById('evtPosterFile');
  if (posterFileInput) posterFileInput.value = '';
  showEventPosterPreview(editingEventOriginal.poster_url);
  const audioFileInput = document.getElementById('evtAudioFile');
  if (audioFileInput) audioFileInput.value = '';
  showEventAudioPreview(editingEventOriginal.audio_url);

  wrapper.style.display = 'block';
  // بعد إظهار الحاوية لا قبلها — Leaflet يقيس حاوية بعرض صفر وهي مخفية.
  initEventLocationMap(editingEventOriginal.latitude, editingEventOriginal.longitude);
  checkEventEditDraft(editingEventId);
  wrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeEventEditForm() {
  const notice = document.getElementById('evtDraftNotice');
  if (notice) notice.style.display = 'none';
  const fileNotice = document.getElementById('evtDraftFileNotice');
  if (fileNotice) fileNotice.style.display = 'none';
  editingEventId = null;
  editingEventOriginal = null;
  const wrapper = document.getElementById('eventEditFormWrapper');
  if (wrapper) wrapper.style.display = 'none';
}

/**
 * يقارن كل حقل بقيمته الأصلية ويرسل الفرق فقط (قيد ٤) — حمولة فارغة تماماً
 * تعني ألا نداء يُرسَل إطلاقاً، لا نداء بجسم فارغ. حقول التاريخ (لا وقت) تُقارن
 * كنص "YYYY-MM-DD" مباشرة، وvillage_id يُطبَّع null/'' معاً لتفادي فرق زائف.
 */
/**
 * منتقي موقع على خريطة Leaflet — نموذج تعديل المناسبة (evtLat/evtLng) ونموذج
 * القرية (vilLat/vilLng) يشتركان في هذا المنطق حرفياً، فرق فقط في الحاوية
 * والحقول؛ لذلك عاش هنا مرّة واحدة بدل نسخة لكل نموذج. الحالة (خريطة + دبّوس)
 * مفتاحة باسم حاوية كل نموذج في `locationPickers`، لا في متغيّر واحد، لأن
 * النموذجين قد يبقيان في الصفحة معاً (تبويبان مختلفان، DOM واحد).
 *
 * نسخة مستقلة عن مُنتقي web/app.js عن قصد: الصفحتان لا تتشاركان وحدة (نفس سبب
 * مرآة TOWNS أعلاه)، وسحب مُنتقي النشر إلى ملف ثالث يعني تعديل شاشة نشر تعمل
 * اليوم — تغيير أوسع من هذا الإصلاح.
 */
const NEGEV_MAP_CENTER = [31.2858, 34.8431];
// containerId -> { map, marker, latInputId, lngInputId, labelId } — أسماء
// الحقول تُخزَّن هنا مرّة عند initLocationPicker بدل أن تُمرَّر عبر كل دالة
// (كانت أربعة معرّفات تسافر معاً، وواحد منها `null` دائماً لنموذج القرية).
const locationPickers = {};

/** يكتب الإحداثيات في حقلي الحاوية ويحدّث السطر الظاهر تحت الخريطة إن وُجد. */
function setPickedCoords(containerId, lat, lng) {
  const picker = locationPickers[containerId];
  if (!picker) return;
  const latInput = document.getElementById(picker.latInputId);
  const lngInput = document.getElementById(picker.lngInputId);
  const label = picker.labelId ? document.getElementById(picker.labelId) : null;
  if (!latInput || !lngInput) return;

  if (lat == null || lng == null || lat === '' || lng === '') {
    latInput.value = '';
    lngInput.value = '';
    if (label) label.textContent = 'لا موقع محدَّد';
    return;
  }

  // toFixed(7) — العمودان villages.latitude/longitude وevents.latitude/longitude
  // كلاهما DECIMAL(10,7)؛ توفيق(6) كان يقصّ الرقم السابع بصمت، فحفظ قرية أو
  // مناسبة قائمة بلا أي تعديل فعلي كان يزيح إحداثياتها فعلياً.
  latInput.value = Number(lat).toFixed(7);
  lngInput.value = Number(lng).toFixed(7);
  if (label) label.textContent = `${latInput.value}، ${lngInput.value}`;
}

/** ينشئ الدبّوس عند أول استخدام أو ينقله لاحقاً — لا يكتب في الحقلين. */
function ensureLocationMarker(containerId, lat, lng) {
  const picker = locationPickers[containerId];
  if (!picker || !picker.map) return;
  if (picker.marker) {
    picker.marker.setLatLng([lat, lng]);
  } else {
    picker.marker = L.marker([lat, lng], { draggable: true }).addTo(picker.map);
    picker.marker.on('dragend', () => {
      const pos = picker.marker.getLatLng();
      setPickedCoords(containerId, pos.lat, pos.lng);
    });
  }
}

/** يضع الدبّوس (أو ينقله) عبر نقرة/سحب على الخريطة، ويُبقي حقلي الحاوية متزامنَين معه. */
function placeLocationMarker(containerId, lat, lng) {
  const picker = locationPickers[containerId];
  if (!picker || !picker.map) return;
  ensureLocationMarker(containerId, lat, lng);
  setPickedCoords(containerId, lat, lng);
}

/**
 * يُستدعى من استماع الكتابة اليدوية في حقلي القرية (vilLat/vilLng) — الحقل
 * كان يقبل الكتابة اليدوية بلا أثر على الدبّوس، فيختلف ما يُحفَظ عمّا تُظهره
 * الخريطة بصمت. لا يكتب في الحقلين نفسيهما (خلافاً لـplaceLocationMarker) كي
 * لا يقطع الكتابة منتصف الطريق بإعادة تنسيق كل ضغطة مفتاح؛ زوج ناقص أو غير
 * رقمي يُتجاهَل بصمت بدل رمي خطأ أو قفزة الدبّوس لمكان عشوائي. نموذج المناسبة
 * لا يحتاج هذا: حقلاه مخفيّان ولا كتابة يدوية فيهما أصلاً.
 */
function followManualCoordsInput(containerId) {
  const picker = locationPickers[containerId];
  if (!picker || !picker.map) return;
  const latInput = document.getElementById(picker.latInputId);
  const lngInput = document.getElementById(picker.lngInputId);
  if (!latInput || !lngInput) return;

  const latText = latInput.value.trim();
  const lngText = lngInput.value.trim();
  if (latText === '' || lngText === '') return;

  const lat = Number(latText);
  const lng = Number(lngText);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

  ensureLocationMarker(containerId, lat, lng);
  picker.map.setView([lat, lng], picker.map.getZoom());
}

/** يمسح التحديد — لنموذج المناسبة فقط، حيث الموقع اختياري. */
function clearLocationPicker(containerId) {
  const picker = locationPickers[containerId];
  if (picker && picker.marker && picker.map) picker.map.removeLayer(picker.marker);
  if (picker) picker.marker = null;
  setPickedCoords(containerId, null, null);
}

/** يقفز بالخريطة إلى موقع المتصفّح ويضع الدبّوس هناك. */
function useMyLocationFor(containerId) {
  if (!navigator.geolocation) {
    alert('المتصفّح لا يدعم تحديد الموقع');
    return;
  }
  navigator.geolocation.getCurrentPosition(
    position => {
      const { latitude, longitude } = position.coords;
      const picker = locationPickers[containerId];
      if (picker && picker.map) picker.map.setView([latitude, longitude], 15);
      placeLocationMarker(containerId, latitude, longitude);
    },
    () => alert('تعذّر تحديد موقعك — تأكّد من السماح للمتصفّح بالوصول إلى الموقع')
  );
}

/**
 * يبني خريطة الحاوية عند أول فتح لها ثم يعيد ضبطها على النقطة الحالية.
 * `invalidateSize` ضرورية لأن الحاوية كانت `display:none` لحظة الإنشاء، وLeaflet
 * يقيس أبعادها مرّة واحدة عند البناء.
 */
function initLocationPicker(containerId, latInputId, lngInputId, labelId, latitude, longitude) {
  const container = document.getElementById(containerId);
  if (!container || typeof L === 'undefined') return;

  let picker = locationPickers[containerId];
  if (!picker) {
    picker = { map: null, marker: null };
    locationPickers[containerId] = picker;
  }
  picker.latInputId = latInputId;
  picker.lngInputId = lngInputId;
  picker.labelId = labelId;

  if (!picker.map) {
    picker.map = L.map(containerId).setView(NEGEV_MAP_CENTER, 9);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap'
    }).addTo(picker.map);
    picker.map.on('click', ev => placeLocationMarker(containerId, ev.latlng.lat, ev.latlng.lng));
  }

  if (picker.marker) {
    picker.map.removeLayer(picker.marker);
    picker.marker = null;
  }

  const hasPoint = latitude !== '' && longitude !== '' && latitude != null && longitude != null;
  if (hasPoint) {
    picker.map.setView([Number(latitude), Number(longitude)], 14);
    placeLocationMarker(containerId, Number(latitude), Number(longitude));
  } else {
    picker.map.setView(NEGEV_MAP_CENTER, 9);
    setPickedCoords(containerId, null, null);
  }

  setTimeout(() => picker.map.invalidateSize(), 0);
}

// نموذج تعديل المناسبة — نفس أسماء الدوال التي يستدعيها admin.js/admin.html اليوم
function initEventLocationMap(latitude, longitude) {
  initLocationPicker('evtLocationMap', 'evtLat', 'evtLng', 'evtCoordsLabel', latitude, longitude);
}
function useMyLocationForEvent() {
  useMyLocationFor('evtLocationMap');
}
function clearEventLocation() {
  clearLocationPicker('evtLocationMap');
}

// نموذج القرية — لا زرّ مسح: الإحداثيات إلزامية هنا، خلافاً لموقع المناسبة
function initVillageLocationMap(latitude, longitude) {
  initLocationPicker('vilLocationMap', 'vilLat', 'vilLng', null, latitude, longitude);
}
function useMyLocationForVillage() {
  useMyLocationFor('vilLocationMap');
}

// نموذج البلدة — مثل القرية: الإحداثيات إلزامية فلا زرّ مسح
function initTownLocationMap(latitude, longitude) {
  initLocationPicker('townLocationMap', 'twnLat', 'twnLng', null, latitude, longitude);
}
function useMyLocationForTown() {
  useMyLocationFor('townLocationMap');
}

/** معاينة فورية للملصق المختار من الجهاز، قبل الحفظ. */
function previewEventPoster(e) {
  const preview = document.getElementById('evtPosterPreview');
  const file = e.target.files && e.target.files[0];
  if (!preview) return;
  if (!file) {
    showEventPosterPreview(document.getElementById('evtPosterUrl').value.trim());
    return;
  }
  preview.src = URL.createObjectURL(file);
  preview.style.display = 'block';
}

/** يعرض الملصق الحالي (أو يخفي المعاينة إن لم يكن هناك واحد). */
function showEventPosterPreview(url) {
  const preview = document.getElementById('evtPosterPreview');
  if (!preview) return;
  if (url) {
    preview.src = url;
    preview.style.display = 'block';
  } else {
    preview.removeAttribute('src');
    preview.style.display = 'none';
  }
}

/**
 * يعرض المقطع الصوتي الحالي للمناسبة مع زرّ إزالته (أو يخفيهما إن لم يكن
 * هناك مقطع). الرابط في `evtAudioUrl` المخفي هو ما تقارنه حمولة الفرق.
 */
function showEventAudioPreview(url) {
  const preview = document.getElementById('evtAudioPreview');
  const removeBtn = document.getElementById('evtAudioRemoveBtn');
  if (!preview) return;
  if (url) {
    preview.src = url;
    preview.style.display = 'block';
  } else {
    preview.removeAttribute('src');
    preview.style.display = 'none';
  }
  if (removeBtn) removeBtn.style.display = url ? 'inline-flex' : 'none';
}

/** يُفرغ رابط المقطع الحالي — يُرسَل `audio_url` فارغاً فيمسحه الخادم. */
function removeEventEditAudio() {
  document.getElementById('evtAudioUrl').value = '';
  document.getElementById('evtAudioFile').value = '';
  showEventAudioPreview('');
  saveEventEditDraft();
}

/**
 * يحوّل حمولة الفرق إلى `FormData` حين يرافقها ملف. `honorees` و`extra_days`
 * مصفوفتان فتُرسَلان نصاً JSON — نفس ما يفعله نموذج النشر، و`parseHonorees`
 * و`parseEventDays` على الخادم يقبلان الاثنين. و`null` (القرية المُفرَّغة) يصير
 * `''`، وهو ما يقرأه الخادم null.
 */
function buildEventEditFormData(payload, posterFile, audioFile) {
  const form = new FormData();
  Object.keys(payload).forEach(key => {
    const value = payload[key];
    if (key === 'honorees' || key === 'extra_days') {
      form.append(key, JSON.stringify(value));
    } else {
      form.append(key, value == null ? '' : String(value));
    }
  });
  if (posterFile) form.append('poster', posterFile);
  if (audioFile) form.append('audio', audioFile);
  return form;
}

/**
 * يُرسل تعديل المناسبة ويعالج ردّه: نجاح (يُغلق النموذج ويحدّث اللوحة)، أو
 * 409 POSSIBLE_DUPLICATE يفتح نافذة التأكيد القائمة بسياق `edit`، أو خطأ.
 * يُستدعى أول مرة من `handleEventEditSubmit`، ومرة ثانية من
 * `confirmDuplicateOverride` مع `confirmDuplicate: true` — ولا نسخة ثانية من
 * النافذة ولا من الإرسال (تذكرة #159).
 *
 * `editPayload` يُحفظ في النافذة لأن `FormData` يُستهلك بالإرسال: الإعادة
 * تُبنى من الحمولة والملفّين أنفسهما، لا من جسم لم يعد صالحاً.
 */
async function sendEventEdit({ eventId, payload, posterFile, audioFile, summary, confirmDuplicate = false }) {
  const btn = document.getElementById('evtEditSubmitBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري الحفظ...';

  try {
    // مع ملف: multipart، والفرق نفسه يُرسَل حقلاً حقلاً. بلا ملف: JSON كما كان
    // تماماً. لا Content-Type يدوي في حالة FormData — المتصفّح يضبط الحدّ الفاصل،
    // وضبطُه بخط اليد يكسر التحليل على الخادم.
    const formData = (posterFile || audioFile)
      ? buildEventEditFormData(payload, posterFile, audioFile)
      : null;
    if (formData && confirmDuplicate) formData.append('confirm_duplicate', '1');
    const request = formData
      ? { method: 'PATCH', body: formData }
      : {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(confirmDuplicate ? { ...payload, confirm_duplicate: true } : payload)
      };

    const res = await adminFetch(`/api/events/${eventId}`, request);
    const data = await res.json();

    if (data.success) {
      // رسالة الخادم كما هي حرفياً — هي من تشرح الحرِج/التجميلي وتحمل تنبيه
      // التعارض مدمَجاً فيها؛ location_warning حقل منفصل فلا يُبتلع (قيد الاستجابة).
      let fullMessage = data.message || 'تم الحفظ بنجاح';
      if (data.location_warning) fullMessage += `\n\n⚠️ ${data.location_warning}`;
      alert(fullMessage);
      discardEventEditDraft();
      closeEventEditForm();
      await fetchAdminEvents();
      await fetchKPIStats();
    } else if (data.details?.code === 'POSSIBLE_DUPLICATE') {
      openDuplicateModal({
        context: 'edit',
        eventId,
        duplicates: data.details.duplicates || [],
        message: data.message,
        current: summary || {},
        editPayload: { payload, posterFile, audioFile }
      });
    } else {
      alert(data.message || 'حدث خطأ أثناء الحفظ');
    }
  } catch (err) {
    alert('تعذر الاتصال بالخادم');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-check"></i> حفظ التعديل';
  }
}

async function handleEventEditSubmit(e) {
  e.preventDefault();
  if (!editingEventId || !editingEventOriginal) return;

  const town = document.getElementById('evtTown').value;
  // «قريتي غير موجودة» ⇒ الاسم المكتوب ولا قرية مدرجة؛ غير ذلك ⇒ القرية ولا اسم —
  // والفرق وحده يُرسَل كالعادة، فتبديل أحدهما بالآخر يرسل الاثنين (أحدهما فارغاً).
  const villageChoice = town === VILLAGES_TOWN ? readVillageChoice('evt') : { villageId: '', requestedName: '' };
  const villageRaw = villageChoice.villageId;

  const current = {
    title: document.getElementById('evtTitle').value.trim(),
    family_clan: document.getElementById('evtFamilyClan').value.trim(),
    town,
    village_id: villageRaw === '' ? null : villageRaw,
    requested_village_name: villageChoice.requestedName,
    location_name: document.getElementById('evtLocationName').value.trim(),
    secondary_location_name: document.getElementById('evtSecondaryLocation').value.trim(),
    latitude: document.getElementById('evtLat').value.trim(),
    longitude: document.getElementById('evtLng').value.trim(),
    event_date: document.getElementById('evtEventDate').value,
    event_end_date: document.getElementById('evtEventEndDate').value,
    youth_party_date: document.getElementById('evtYouthPartyDate').value,
    dinner_time: document.getElementById('evtDinnerTime').value.trim(),
    poster_url: document.getElementById('evtPosterUrl').value.trim(),
    audio_url: document.getElementById('evtAudioUrl').value.trim(),
    audio_title: document.getElementById('evtAudioTitle').value.trim(),
    host_phone: document.getElementById('evtHostPhone').value.trim(),
    artist_name: document.getElementById('evtArtistName').value.trim(),
    artist_image_url: document.getElementById('evtArtistImageUrl').value.trim()
  };

  const payload = {};
  let touchesCritical = false;

  Object.keys(current).forEach(key => {
    const orig = editingEventOriginal[key];
    const val = current[key];
    // كل الحقول تُقارَن كنصوص: القيم تخرج من عناصر الإدخال نصوصاً أصلاً،
    // و`null` القرية و`''` الحقل الفارغ يجب أن يتساويا وإلا أُرسل تعديل وهمي.
    if (String(orig ?? '') === String(val ?? '')) return;

    payload[key] = key === 'village_id' ? (val === '' || val == null ? null : val) : val;
    if (CRITICAL_AMENDMENT_FIELDS.includes(key)) touchesCritical = true;
  });

  const currentHonorees = collectEventHonorees();
  if (!honoreesEqual(editingEventOriginal.honorees, currentHonorees)) {
    if (!currentHonorees.length) {
      alert('يجب إدخال اسم واحد على الأقل لأصحاب المناسبة');
      return;
    }
    payload.honorees = currentHonorees;
  }

  // الأيام: غياب المفتاح يعني «اتركها كما هي»، و[] يعني «امسحها» — فلا
  // يُرسَل إلا حين تكون المجموعة ظاهرة لهذا النوع (وإلا مسح تعديلُ نوعٍ آخر
  // أيامه)، وحين يختلف ما في الصفوف فعلاً عن الأصل.
  const currentExtraDays = collectEventDays('evtExtraDaysEditor');
  const extraDaysGroup = document.getElementById('evtExtraDaysGroup');
  const extraDaysVisible = extraDaysGroup && extraDaysGroup.style.display !== 'none';
  if (extraDaysVisible && !extraDaysEqual(editingEventOriginal.extra_days, currentExtraDays)) {
    payload.extra_days = currentExtraDays;
    // تغيير التاريخ أو المكان — لا الاسم ولا الوقت — هو ما يعيد المناسبة
    // المعتمدة إلى المراجعة على الخادم.
    if (extraDaysPlacementChanged(editingEventOriginal.extra_days, currentExtraDays)) {
      touchesCritical = true;
    }
  }

  // ملف مرفوع تعديلٌ بذاته وإن لم يتغيّر أي حقل نصّي: الخادم يشتق منه
  // `poster_url`/`audio_url` (events.routes.js، PATCH)، فلا يُحسب النموذج فارغاً.
  const posterFile = (document.getElementById('evtPosterFile').files || [])[0] || null;
  const audioFile = (document.getElementById('evtAudioFile').files || [])[0] || null;

  if (!Object.keys(payload).length && !posterFile && !audioFile) {
    // لا تعديل فعلي — لا نداء يُرسَل إطلاقاً (قيد ٤).
    alert('لم تُجرِ أي تعديل — لا شيء لحفظه');
    return;
  }

  // تحذير صريح قبل الحفظ حين يمسّ التعديل حقلاً حرجاً على مناسبة معتمدة
  // ومنشورة حالياً — لا رسالة بعد وقوع الأمر (قيد ١، أخطر ما في المهمة).
  if (touchesCritical && editingEventOriginal.status === 'approved') {
    const confirmed = confirm(
      '⚠️ هذا التعديل يمسّ حقلاً حرجاً (التاريخ أو المكان) في مناسبة معتمدة ومنشورة حالياً.\n' +
      'حفظه سيعيدها فوراً إلى قائمة المراجعة، وستختفي عن الجمهور حتى تُعتمد مجدداً.\n\n' +
      'هل تريد المتابعة؟'
    );
    if (!confirmed) return;
  }

  // ملخّص المناسبة كما ستصل إليه بالحفظ — اسم الصفّ في نافذة التأكيد حين يردّ
  // الحارس بـ409، وهو غير ما تحمله بطاقة اللوحة (قيم ما قبل التعديل).
  const summary = {
    title: payload.title !== undefined ? payload.title : editingEventOriginal.title,
    names: (payload.honorees || editingEventOriginal.honorees || []).map(honoree => honoree.name),
    town: payload.town !== undefined ? payload.town : editingEventOriginal.town,
    date: payload.event_date !== undefined ? payload.event_date : editingEventOriginal.event_date
  };

  await sendEventEdit({ eventId: editingEventId, payload, posterFile, audioFile, summary });
}

// ======================================================================
// 9. Service Providers Directory — admin، مقيَّد ببلداته (قصص 28-30)
// ======================================================================

/** الفئات العامة (بلا حاجة صلاحية) — تملأ قائمة الفئة في نموذج المزوّد لكل الأدوار. */
async function fetchPublicServiceCategories() {
  try {
    const res = await apiFetch('/api/services/categories');
    const data = await res.json();
    if (data.success) allPublicCategories = data.categories;
  } catch (e) {
    console.error('Public categories error:', e);
  }
}

async function fetchAdminServiceProviders() {
  try {
    const res = await adminFetch('/api/admin/service-providers?limit=100');
    const data = await res.json();
    const notice = document.getElementById('providerScopeNotice');

    if (res.status === 403) {
      allServiceProviders = [];
      if (notice) {
        notice.style.display = 'block';
        notice.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(data.message || 'صلاحية غير كافية')}`;
      }
      renderProvidersList();
      return;
    }
    if (notice) { notice.style.display = 'none'; notice.innerHTML = ''; }

    if (data.success) {
      allServiceProviders = data.providers;
      renderProvidersList();
    }
  } catch (e) {
    console.error('Providers error:', e);
  }
}

function renderProvidersList() {
  const container = document.getElementById('providersList');
  if (!container) return;

  if (!allServiceProviders.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-folder-open" style="font-size: 2.2rem; color: var(--gold-main); margin-bottom: 10px;"></i>
        <p>لا يوجد مزوّدو خدمات بعد في بلداتك</p>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>الاسم</th>
          <th>الفئة</th>
          <th>السعر</th>
          <th>الهاتف</th>
          <th>البلدات</th>
          <th>الحالة</th>
          <th>الإجراء</th>
        </tr>
      </thead>
      <tbody>
        ${allServiceProviders.map(p => `
          <tr>
            <td><strong>${escapeHtml(p.name)}</strong></td>
            <td>${escapeHtml(p.category_name || '')}</td>
            <td>${p.price != null ? escapeHtml(p.price) + ' ₪' : '—'}</td>
            <td>${p.phone ? `<a href="tel:${escapeHtml(p.phone)}" style="color:var(--gold-main);">${escapeHtml(p.phone)}</a>` : '—'}</td>
            <td>${(p.towns || []).map(t => `<span class="town-chip">${escapeHtml(t)}</span>`).join('')}</td>
            <td>
              ${p.status === 'pending'
                ? '<span class="status-tag pending">قيد المراجعة</span>'
                : p.status === 'rejected'
                  ? '<span class="status-tag rejected">مرفوض</span>'
                  : `<span class="status-tag ${p.is_active ? 'approved' : 'rejected'}">${p.is_active ? 'معتمد' : 'معطَّل'}</span>`}
            </td>
            <td style="white-space:nowrap;">
              ${p.status === 'pending' ? `
                <button class="btn-approve" style="flex:none; padding:6px 10px; margin-left:4px;" onclick="handleApproveProvider(${p.id})" title="موافقة"><i class="fa-solid fa-check"></i> موافقة</button>
                <button class="btn-delete" style="flex:none; padding:6px 10px; margin-left:4px;" onclick="handleRejectProvider(${p.id})" title="رفض"><i class="fa-solid fa-xmark"></i> رفض</button>
              ` : ''}
              <button class="btn-approve" style="flex:none; padding:6px 10px;" onclick="openProviderForm(${p.id})"><i class="fa-solid fa-pen"></i> تعديل</button>
              <button class="btn-delete" onclick="handleDeleteProvider(${p.id})" title="حذف">
                <i class="fa-solid fa-trash"></i>
              </button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

/**
 * منتقي البلدات مقصور على ما يملكه المستخدم فعلاً: كل بلدات المنصة لسوبر
 * أدمن، أو الاتحاد المشتق في deriveScopedTowns() لأدمن محلي — لا اختيار خارج
 * هذه القائمة أصلاً، فالخادم يرفض الطلب كاملاً لو حاول عميل معدَّل تمرير بلدة
 * خارجها (services.service.js assertTownsWithinScope).
 */
function openProviderForm(id) {
  const scopedTowns = isSuperAdminRole() ? TOWNS : deriveScopedTowns();
  if (!scopedTowns.length) {
    alert('لا تملك أي بلدة مُسنَدة بعد — تواصل مع السوبر أدمن ليُسنِد لك بلدة قبل إضافة مزوّدين');
    return;
  }

  editingProviderId = id || null;
  const wrapper = document.getElementById('providerFormWrapper');
  const title = document.getElementById('providerFormTitle');
  const form = document.getElementById('providerForm');
  form.reset();

  const provider = id ? allServiceProviders.find(p => p.id === id) : null;

  title.innerHTML = provider
    ? `<i class="fa-solid fa-pen"></i> تعديل: ${escapeHtml(provider.name)}`
    : `<i class="fa-solid fa-plus"></i> مزوّد خدمة جديد`;

  document.getElementById('provId').value = provider ? provider.id : '';
  const categoryId = provider ? provider.category_id : (allPublicCategories[0] ? allPublicCategories[0].id : null);
  renderProviderCategoryOptions(categoryId);
  const catSelect = document.getElementById('provCategory');
  if (catSelect) {
    catSelect.onchange = () => {
      const selectedCatId = parseInt(catSelect.value, 10);
      renderProviderDynamicAttributes(selectedCatId, null);
    };
  }
  document.getElementById('provPriceType').value = provider ? (provider.price_type || 'estimated') : 'estimated';
  document.getElementById('provPriceEstimateDesc').value = provider ? (provider.price_estimate_desc || '') : '';
  renderProviderDynamicAttributes(categoryId, provider ? provider.attributes : null);

  document.getElementById('provName').value = provider ? provider.name : '';
  document.getElementById('provPhone').value = provider ? (provider.phone || '') : '';
  document.getElementById('provPrice').value = provider && provider.price != null ? provider.price : '';
  document.getElementById('provImage').value = provider ? (provider.image_url || '') : '';
  clearAdminProviderImage();
  if (provider && provider.image_url) {
    const preview = document.getElementById('provImagePreview');
    const previewWrapper = document.getElementById('provImagePreviewWrapper');
    if (preview && previewWrapper) {
      preview.src = provider.image_url;
      previewWrapper.style.display = 'block';
    }
  }
  document.getElementById('provDescription').value = provider ? (provider.description || '') : '';
  document.getElementById('provIsActive').checked = provider ? Boolean(provider.is_active) : true;

  renderProviderTownsPicker(scopedTowns, provider ? provider.towns : []);

  // صفحة المزوّد الغنية (#184): الحقول التي تحتاج صفّاً قائماً تُفتح للتعديل
  // وحده، والشارتان لسوبر أدمن وحده — واللوحة تعرف الدور من `currentAdminRole`.
  currentProviderPageId = provider ? provider.id : null;
  const pageFieldsReady = Boolean(provider);
  const hint = document.getElementById('provPageFieldsHint');
  if (hint) hint.style.display = pageFieldsReady ? 'none' : 'block';
  ['provLogoFile', 'provCoverFile'].forEach(id => {
    const input = document.getElementById(id);
    if (input) input.disabled = !pageFieldsReady;
  });
  const flagsWrapper = document.getElementById('provFlagsWrapper');
  if (flagsWrapper) flagsWrapper.style.display = pageFieldsReady && isSuperAdminRole() ? 'flex' : 'none';
  // الربط بحساب مستخدم (تذكرة #187): حقل السوبر أدمن وحده، ولصفٍّ قائم وحده.
  prepareProviderLinkField(provider);
  const collectionsPanel = document.getElementById('providerCollectionsPanel');
  if (collectionsPanel) collectionsPanel.style.display = pageFieldsReady ? 'block' : 'none';

  renderProviderHoursEditor(provider ? provider.hours : null);
  renderProviderPagePreviews(provider);
  resetProviderOfferForm();
  resetProviderProductForm();
  renderProviderCollections(provider || null);
  if (pageFieldsReady) refreshProviderCollections();

  wrapper.style.display = 'block';
  wrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function previewAdminProviderImage(input) {
  const file = input && input.files ? input.files[0] : null;
  const preview = document.getElementById('provImagePreview');
  const wrapper = document.getElementById('provImagePreviewWrapper');
  if (!file || !preview || !wrapper) return;
  const reader = new FileReader();
  reader.onload = e => {
    preview.src = e.target.result;
    wrapper.style.display = 'block';
  };
  reader.readAsDataURL(file);
}

function clearAdminProviderImage() {
  const fileInput = document.getElementById('provImageFile');
  if (fileInput) fileInput.value = '';
  const wrapper = document.getElementById('provImagePreviewWrapper');
  if (wrapper) wrapper.style.display = 'none';
  const preview = document.getElementById('provImagePreview');
  if (preview) preview.src = '';
}

// ======================================================================
// صفحة المزوّد الغنية في اللوحة (تذكرة #184)
//
// الشعار والغلاف والساعات والمعرض والعروض والمنتجات. كل النداءات عبر
// `adminFetch`، وكلها على المزوّد المعروض الآن (`currentProviderPageId`) —
// وكل استجابة تحرير تحمل المزوّد كاملاً فتأتي المجموعات منها، لا من نسخة
// محلية تُدار بالتوازي. والشارتان «موثّق»/«مميّز» لا تظهران إلا لسوبر أدمن.
// ======================================================================

const PROVIDER_HOURS_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** محرّر الساعات: سبعة صفوف ثابتة، لكل يوم «مغلق» ووقتان — بلا إضافة أو حذف يوم. */
function renderProviderHoursEditor(hours) {
  const container = document.getElementById('provHoursRows');
  if (!container) return;

  const byDay = {};
  (Array.isArray(hours) ? hours : []).forEach(row => {
    const day = Number(row && row.day);
    if (Number.isInteger(day) && day >= 0 && day <= 6) byDay[day] = row;
  });

  container.innerHTML = PROVIDER_HOURS_DAYS.map((name, day) => {
    const row = byDay[day] || {};
    const closed = row.closed === true || !row.from || !row.to;
    return `
      <div class="prov-hours-row" data-day="${day}">
        <span class="prov-hours-day">${escapeHtml(name)}</span>
        <label class="ot-check"><input type="checkbox" class="prov-hours-closed" ${closed ? 'checked' : ''} onchange="syncProviderHoursRow(this)"> مغلق</label>
        <input type="time" class="prov-hours-from" value="${escapeHtml(row.from || '')}" title="من" ${closed ? 'disabled' : ''}>
        <input type="time" class="prov-hours-to" value="${escapeHtml(row.to || '')}" title="إلى" ${closed ? 'disabled' : ''}>
      </div>
    `;
  }).join('');
}

/** «مغلق» يعطّل وقتي اليوم ولا يمسحهما — إعادة الفتح تُعيد ما كُتب. */
function syncProviderHoursRow(checkbox) {
  const row = checkbox.closest('.prov-hours-row');
  if (!row) return;
  row.querySelectorAll('input[type="time"]').forEach(input => { input.disabled = checkbox.checked; });
}

/**
 * أسبوع العمل كما سيُرسل: `[{ day, closed, from, to }]`، أو `null` حين تكون
 * الأيام السبعة مغلقة (لا ساعات مسجّلة أصلاً). ويوم مفتوح بلا وقتيه يُرفض
 * هنا برسالة عربية قبل النداء — والخادم يرفضه 400 أيضاً.
 */
function collectProviderHours() {
  const rows = Array.from(document.querySelectorAll('#provHoursRows .prov-hours-row'));
  if (!rows.length) return null;

  const days = rows.map(row => {
    const day = Number(row.dataset.day);
    const closed = row.querySelector('.prov-hours-closed').checked;
    if (closed) return { day, closed: true };
    const from = row.querySelector('.prov-hours-from').value;
    const to = row.querySelector('.prov-hours-to').value;
    if (!from || !to) {
      throw new Error('ساعات العمل: اختر وقت البداية والنهاية لكل يوم مفتوح، أو علّمه مغلقاً');
    }
    return { day, closed: false, from, to };
  });

  return days.every(day => day.closed) ? null : days;
}

/** معاينة ملف شعار/غلاف — قراءة محلية قبل الرفع، ولا شيء يُرسل هنا. */
function previewProviderPageImage(input, previewId, wrapperId) {
  const file = input && input.files ? input.files[0] : null;
  const preview = document.getElementById(previewId);
  const wrapper = document.getElementById(wrapperId);
  if (!file || !preview || !wrapper) return;
  const reader = new FileReader();
  reader.onload = event => {
    preview.src = event.target.result;
    wrapper.style.display = 'block';
  };
  reader.readAsDataURL(file);
}

function previewProviderLogo(input) {
  previewProviderPageImage(input, 'provLogoPreview', 'provLogoPreviewWrapper');
}

function previewProviderCover(input) {
  previewProviderPageImage(input, 'provCoverPreview', 'provCoverPreviewWrapper');
}

/** معاينتا الشعار والغلاف من روابط المزوّد المخزَّنة (أو مخفيتان بلا صورة). */
function renderProviderPagePreviews(provider) {
  const logoPreview = document.getElementById('provLogoPreview');
  const logoWrapper = document.getElementById('provLogoPreviewWrapper');
  if (logoPreview && logoWrapper) {
    logoPreview.src = (provider && provider.logo_url) || '';
    logoWrapper.style.display = provider && provider.logo_url ? 'block' : 'none';
  }
  const coverPreview = document.getElementById('provCoverPreview');
  const coverWrapper = document.getElementById('provCoverPreviewWrapper');
  if (coverPreview && coverWrapper) {
    coverPreview.src = (provider && provider.cover_url) || '';
    coverWrapper.style.display = provider && provider.cover_url ? 'block' : 'none';
  }
  const logoFile = document.getElementById('provLogoFile');
  const coverFile = document.getElementById('provCoverFile');
  if (logoFile) logoFile.value = '';
  if (coverFile) coverFile.value = '';
}

/** يعيد الرسم من استجابة الخادم كاملة (‏`provider` في كل استجابة تحرير). */
function applyProviderPageState(provider) {
  if (!provider) return;
  renderProviderHoursEditor(provider.hours);
  const verified = document.getElementById('provIsVerified');
  const featured = document.getElementById('provIsFeatured');
  if (verified) verified.checked = Boolean(provider.is_verified);
  if (featured) featured.checked = Boolean(provider.is_featured);
  renderProviderPagePreviews(provider);
  renderProviderCollections(provider);
}

/** يحفظ المجموعات الثلاث من ردّ الخادم ويعيد رسمها. */
function renderProviderCollections(provider) {
  currentProviderCollections = {
    gallery: Array.isArray(provider && provider.gallery) ? provider.gallery : [],
    offers: Array.isArray(provider && provider.offers) ? provider.offers : [],
    products: Array.isArray(provider && provider.products) ? provider.products : []
  };
  renderProviderGalleryGrid();
  renderProviderOffersList();
  renderProviderProductsList();
}

function renderProviderGalleryGrid() {
  const grid = document.getElementById('provGalleryGrid');
  if (!grid) return;
  if (!currentProviderCollections.gallery.length) {
    grid.innerHTML = '<span class="hint-text">لا صور في المعرض بعد.</span>';
    return;
  }
  grid.innerHTML = currentProviderCollections.gallery.map(photo => `
    <figure class="prov-gallery-item">
      <img src="${escapeHtml(photo.image_url)}" alt="${escapeHtml(photo.caption || 'صورة من المعرض')}">
      <figcaption>${escapeHtml(photo.caption || '')}</figcaption>
      <button type="button" class="btn-delete" onclick="deleteProviderGalleryPhoto(${photo.id})"><i class="fa-solid fa-trash"></i> حذف</button>
    </figure>
  `).join('');
}

function renderProviderOffersList() {
  const list = document.getElementById('provOffersList');
  if (!list) return;
  if (!currentProviderCollections.offers.length) {
    list.innerHTML = '<span class="hint-text">لا عروض بعد.</span>';
    return;
  }
  list.innerHTML = currentProviderCollections.offers.map(offer => `
    <div class="prov-collection-row">
      <div class="prov-collection-main">
        <strong>${escapeHtml(offer.title)}</strong>
        <span class="prov-collection-meta">
          ${offer.price != null ? `${Number(offer.price).toLocaleString('ar-EG')} ₪` : 'بلا سعر'}
          ${offer.ends_at ? ` · ينتهي ${escapeHtml(offer.ends_at)}` : ' · بلا تاريخ انتهاء'}
          ${offer.is_active ? ' · نشِط' : ' · مطفأ'}
        </span>
      </div>
      <div class="prov-collection-actions">
        <button type="button" class="btn-approve" onclick="editProviderOffer(${offer.id})" title="تعديل"><i class="fa-solid fa-pen"></i></button>
        <button type="button" class="btn-delete" onclick="deleteProviderOffer(${offer.id})" title="حذف"><i class="fa-solid fa-trash"></i></button>
      </div>
    </div>
  `).join('');
}

function renderProviderProductsList() {
  const list = document.getElementById('provProductsList');
  if (!list) return;
  if (!currentProviderCollections.products.length) {
    list.innerHTML = '<span class="hint-text">لا منتجات بعد.</span>';
    return;
  }
  list.innerHTML = currentProviderCollections.products.map(product => `
    <div class="prov-collection-row">
      <div class="prov-collection-main">
        <strong>${escapeHtml(product.name)}</strong>
        <span class="prov-collection-meta">
          ${product.price != null ? `تبدأ من ${Number(product.price).toLocaleString('ar-EG')} ₪` : 'بلا سعر'}
        </span>
      </div>
      <div class="prov-collection-actions">
        <button type="button" class="btn-approve" onclick="editProviderProduct(${product.id})" title="تعديل"><i class="fa-solid fa-pen"></i></button>
        <button type="button" class="btn-delete" onclick="deleteProviderProduct(${product.id})" title="حذف"><i class="fa-solid fa-trash"></i></button>
      </div>
    </div>
  `).join('');
}

/** جلب المزوّد كاملاً (بالمجموعات) — بعد حذف لا يعيد الخادم صفّ المزوّد. */
async function refreshProviderCollections() {
  if (!currentProviderPageId) return;
  try {
    const res = await adminFetch(`/api/admin/service-providers/${currentProviderPageId}`);
    const data = await res.json();
    if (data.success) applyProviderPageState(data.provider);
  } catch (e) {
    console.error('Provider collections error:', e);
  }
}

function providerPagePath(suffix = '') {
  return `/api/admin/service-providers/${currentProviderPageId}${suffix}`;
}

/** نداء تحرير واحد: يعيد الرسم من `provider` في الردّ، أو من جلب جديد عند الحذف. */
async function submitProviderPageChange(path, options) {
  const res = await adminFetch(path, options);
  const data = await res.json();
  if (!data.success) {
    alert(data.message || 'تعذّر تنفيذ الطلب');
    return null;
  }
  if (data.provider) applyProviderPageState(data.provider);
  else await refreshProviderCollections();
  return data;
}

async function addProviderGalleryPhoto() {
  if (!currentProviderPageId) return;
  const fileInput = document.getElementById('provGalleryFile');
  const file = fileInput && fileInput.files ? fileInput.files[0] : null;
  if (!file) {
    alert('اختر صورة لإضافتها إلى المعرض');
    return;
  }
  const caption = (document.getElementById('provGalleryCaption').value || '').trim();

  const fd = new FormData();
  fd.append('photo', file);
  if (caption) fd.append('caption', caption);

  const data = await submitProviderPageChange(providerPagePath('/photos'), { method: 'POST', body: fd });
  if (data) {
    if (fileInput) fileInput.value = '';
    const captionInput = document.getElementById('provGalleryCaption');
    if (captionInput) captionInput.value = '';
  }
}

async function deleteProviderGalleryPhoto(photoId) {
  if (!currentProviderPageId || !confirm('حذف هذه الصورة من المعرض؟')) return;
  await submitProviderPageChange(providerPagePath(`/photos/${photoId}`), { method: 'DELETE' });
}

function resetProviderOfferForm() {
  const fields = ['provOfferId', 'provOfferTitle', 'provOfferPrice', 'provOfferEndsAt', 'provOfferDesc'];
  fields.forEach(id => {
    const element = document.getElementById(id);
    if (element) element.value = '';
  });
  const active = document.getElementById('provOfferActive');
  if (active) active.checked = true;
}

async function saveProviderOffer() {
  if (!currentProviderPageId) return;
  const offerId = document.getElementById('provOfferId').value;
  const title = (document.getElementById('provOfferTitle').value || '').trim();
  if (!title) {
    alert('عنوان العرض مطلوب');
    return;
  }

  const body = {
    title,
    description: (document.getElementById('provOfferDesc').value || '').trim(),
    price: (document.getElementById('provOfferPrice').value || '').trim() || null,
    ends_at: (document.getElementById('provOfferEndsAt').value || '').trim() || null,
    is_active: document.getElementById('provOfferActive').checked
  };

  const data = await submitProviderPageChange(
    providerPagePath(offerId ? `/offers/${offerId}` : '/offers'),
    {
      method: offerId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }
  );
  if (data) resetProviderOfferForm();
}

function editProviderOffer(offerId) {
  const offer = currentProviderCollections.offers.find(row => row.id === offerId);
  if (!offer) return;
  document.getElementById('provOfferId').value = offer.id;
  document.getElementById('provOfferTitle').value = offer.title || '';
  document.getElementById('provOfferPrice').value = offer.price != null ? offer.price : '';
  // `ends_at` يصل `YYYY-MM-DD HH:MM` — وحقل `datetime-local` يريد `T` بينهما.
  document.getElementById('provOfferEndsAt').value = offer.ends_at ? offer.ends_at.replace(' ', 'T') : '';
  document.getElementById('provOfferDesc').value = offer.description || '';
  document.getElementById('provOfferActive').checked = Boolean(offer.is_active);
}

async function deleteProviderOffer(offerId) {
  if (!currentProviderPageId || !confirm('حذف هذا العرض نهائياً؟')) return;
  await submitProviderPageChange(providerPagePath(`/offers/${offerId}`), { method: 'DELETE' });
}

function resetProviderProductForm() {
  const fields = ['provProductId', 'provProductName', 'provProductPrice', 'provProductImage', 'provProductDesc'];
  fields.forEach(id => {
    const element = document.getElementById(id);
    if (element) element.value = '';
  });
}

async function saveProviderProduct() {
  if (!currentProviderPageId) return;
  const productId = document.getElementById('provProductId').value;
  const name = (document.getElementById('provProductName').value || '').trim();
  if (!name) {
    alert('اسم المنتج مطلوب');
    return;
  }

  const body = {
    name,
    description: (document.getElementById('provProductDesc').value || '').trim(),
    price: (document.getElementById('provProductPrice').value || '').trim() || null,
    image_url: (document.getElementById('provProductImage').value || '').trim()
  };

  const data = await submitProviderPageChange(
    providerPagePath(productId ? `/products/${productId}` : '/products'),
    {
      method: productId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }
  );
  if (data) resetProviderProductForm();
}

function editProviderProduct(productId) {
  const product = currentProviderCollections.products.find(row => row.id === productId);
  if (!product) return;
  document.getElementById('provProductId').value = product.id;
  document.getElementById('provProductName').value = product.name || '';
  document.getElementById('provProductPrice').value = product.price != null ? product.price : '';
  document.getElementById('provProductImage').value = product.image_url || '';
  document.getElementById('provProductDesc').value = product.description || '';
}

async function deleteProviderProduct(productId) {
  if (!currentProviderPageId || !confirm('حذف هذا المنتج نهائياً؟')) return;
  await submitProviderPageChange(providerPagePath(`/products/${productId}`), { method: 'DELETE' });
}

function renderProviderDynamicAttributes(categoryId, existingAttributes) {
  const wrapper = document.getElementById('provDynamicAttributesWrapper');
  const container = document.getElementById('provDynamicAttributesContainer');
  if (!wrapper || !container) return;

  const cat = (allServiceCategories || []).find(c => c.id === categoryId) || (allPublicCategories || []).find(c => c.id === categoryId);
  const catAttrs = (cat && Array.isArray(cat.attributes)) ? cat.attributes : [];

  if (!catAttrs.length) {
    wrapper.style.display = 'none';
    container.innerHTML = '';
    return;
  }

  let existingMap = {};
  if (Array.isArray(existingAttributes)) {
    existingAttributes.forEach(a => {
      if (a && a.attr_key) existingMap[a.attr_key] = a.value;
    });
  } else if (existingAttributes && typeof existingAttributes === 'object') {
    existingMap = existingAttributes;
  }

  container.innerHTML = catAttrs.map(attr => {
    const val = existingMap[attr.attr_key] !== undefined ? existingMap[attr.attr_key] : '';
    const placeholder = attr.sample_value ? `مثال: ${attr.sample_value}` : '';
    const unitText = attr.unit ? ` (${attr.unit})` : '';
    return `
      <div class="prov-attr-item">
        <label>${escapeHtml(attr.label)}${escapeHtml(unitText)}</label>
        <input type="text" class="prov-attr-input" data-key="${escapeHtml(attr.attr_key)}" data-label="${escapeHtml(attr.label)}" data-unit="${escapeHtml(attr.unit || '')}" placeholder="${escapeHtml(placeholder)}" value="${escapeHtml(String(val))}">
      </div>
    `;
  }).join('');

  wrapper.style.display = 'block';
}

function closeProviderForm() {
  editingProviderId = null;
  currentProviderPageId = null;
  currentProviderCollections = { gallery: [], offers: [], products: [] };
  clearAdminProviderImage();
  const wrapper = document.getElementById('providerFormWrapper');
  if (wrapper) wrapper.style.display = 'none';
  const collectionsPanel = document.getElementById('providerCollectionsPanel');
  if (collectionsPanel) collectionsPanel.style.display = 'none';
  const form = document.getElementById('providerForm');
  if (form) form.reset();
}

function renderProviderCategoryOptions(selectedId) {
  const select = document.getElementById('provCategory');
  if (!select) return;
  select.innerHTML = allPublicCategories.map(c =>
    `<option value="${c.id}" ${selectedId === c.id ? 'selected' : ''}>${c.icon ? c.icon + ' ' : ''}${escapeHtml(c.name)}</option>`
  ).join('');
}

function renderProviderTownsPicker(scopedTowns, selectedTowns) {
  const container = document.getElementById('provTownsPicker');
  if (!container) return;
  const selected = new Set(selectedTowns || []);
  container.innerHTML = scopedTowns.map(town => `
    <label class="ot-check"><input type="checkbox" class="prov-town-check" value="${escapeHtml(town)}" ${selected.has(town) ? 'checked' : ''}> ${escapeHtml(town)}</label>
  `).join('');
}

function collectProviderTowns() {
  return Array.from(document.querySelectorAll('#provTownsPicker .prov-town-check:checked')).map(cb => cb.value);
}

async function handleProviderSubmit(e) {
  e.preventDefault();

  const towns = collectProviderTowns();
  if (!towns.length) {
    alert('اختر بلدة واحدة على الأقل يخدمها المزوّد');
    return;
  }

  const id = document.getElementById('provId').value;
  const priceVal = document.getElementById('provPrice').value.trim();

  const attrInputs = document.querySelectorAll('#provDynamicAttributesContainer .prov-attr-input');
  const attributes = Array.from(attrInputs).map(inp => {
    const val = inp.value.trim();
    return {
      attr_key: inp.dataset.key,
      label: inp.dataset.label,
      unit: inp.dataset.unit || null,
      value: val
    };
  }).filter(a => a.value !== '');

  const payload = {
    category_id: parseInt(document.getElementById('provCategory').value, 10),
    name: document.getElementById('provName').value.trim(),
    phone: document.getElementById('provPhone').value.trim(),
    price: priceVal !== '' ? parseFloat(priceVal) : null,
    price_type: document.getElementById('provPriceType').value,
    price_estimate_desc: document.getElementById('provPriceEstimateDesc').value.trim() || null,
    attributes,
    description: document.getElementById('provDescription').value.trim(),
    image_url: document.getElementById('provImage').value.trim(),
    is_active: document.getElementById('provIsActive').checked,
    towns
  };

  const imageFileInput = document.getElementById('provImageFile');
  const imageFile = imageFileInput && imageFileInput.files ? imageFileInput.files[0] : null;

  // حقول الصفحة الغنية (#184) تُرسل في التعديل وحده: للصفّ القائم معرّف
  // والمعرض والعروض تحته. وحقل واحد متعدد الأجزاء لكل الحالات — يقرأه
  // `serviceMedia` على الخادم كما يقرأ JSON سواء.
  const logoFileInput = document.getElementById('provLogoFile');
  const logoFile = id && logoFileInput && logoFileInput.files ? logoFileInput.files[0] : null;
  const coverFileInput = document.getElementById('provCoverFile');
  const coverFile = id && coverFileInput && coverFileInput.files ? coverFileInput.files[0] : null;

  let hours = null;
  if (id) {
    try {
      hours = collectProviderHours();
    } catch (err) {
      alert(err.message);
      return;
    }
  }

  const btn = document.getElementById('provSubmitBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري الحفظ...';

  try {
    const fd = new FormData();
    fd.append('category_id', String(payload.category_id));
    fd.append('name', payload.name);
    fd.append('phone', payload.phone);
    // `''` تمسح القيمة على الخادم كما كان يمسحها `null` في جسم JSON — لا
    // يتحوّل حقل فارغ إلى «لم أرسل شيئاً» بلا قصد.
    fd.append('price', payload.price !== null ? String(payload.price) : '');
    fd.append('price_type', payload.price_type);
    fd.append('price_estimate_desc', payload.price_estimate_desc || '');
    fd.append('attributes', JSON.stringify(payload.attributes));
    fd.append('description', payload.description);
    fd.append('image_url', payload.image_url);
    fd.append('is_active', String(payload.is_active));
    fd.append('towns', JSON.stringify(payload.towns));
    if (imageFile) fd.append('image', imageFile);

    if (id) {
      // '' تعني «امسح الساعات» على الخادم — فالفراغ قرار صريح لا غياب حقل.
      fd.append('hours', hours ? JSON.stringify(hours) : '');
      // الشارتان لا تُرسلان إطلاقاً من أدمن غير سوبر — والخادم يردّ 403 لو
      // وصلهما من غيره، فغيابهما هنا يعني «لم أطلب تغييرهما».
      if (isSuperAdminRole()) {
        const verified = document.getElementById('provIsVerified');
        const featured = document.getElementById('provIsFeatured');
        if (verified) fd.append('is_verified', String(verified.checked));
        if (featured) fd.append('is_featured', String(featured.checked));
      }
      if (logoFile) fd.append('logo', logoFile);
      if (coverFile) fd.append('cover', coverFile);
    }

    const fetchOptions = { method: id ? 'PATCH' : 'POST', body: fd };

    const res = await adminFetch(id ? `/api/admin/service-providers/${id}` : '/api/admin/service-providers', fetchOptions);
    const data = await res.json();

    if (data.success) {
      alert(data.message || 'تم الحفظ بنجاح');
      closeProviderForm();
      await fetchAdminServiceProviders();
      renderScopeBanner();
    } else {
      alert(data.message || 'حدث خطأ أثناء الحفظ');
    }
  } catch (err) {
    alert('تعذر الاتصال بالخادم');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-check"></i> حفظ المزوّد';
  }
}

// ======================================================================
// الحساب المربوط (تذكرة #187، ADR-0016)
// ======================================================================
// `PATCH /api/admin/service-providers/:id/link` مسارٌ مستقل عن نموذج المزوّد:
// الربط قرار ثقة لا حقل تحرير، ولا يُكتب مع باقي الحقول كي لا يمسّ «حفظ
// المزوّد» ربطاً لم يُطلب تغييره. والمنتقي من `GET /admin/users` (سوبر أدمن
// وحده، وهو وحده يفتح هذا النموذج)، وحسابات الإدارة لا تُعرض لأن الخادم
// يرفضها 400 — ADR يمنع دوراً رابعاً ويعرّف المربوط بحساب `user`.

let providerLinkUsers = [];

/**
 * يملأ حقل «الحساب المربوط» ويعرض الربط الحالي بنصّ صريح. القائمة تُجلب
 * أثناء الفتح، والربط الحالي يبقى خياراً مختاراً ولو قبل وصول القائمة — فلا
 * يُكتب «بلا حساب» عن ربطٍ قائم إن فشل الجلب.
 */
async function prepareProviderLinkField(provider) {
  const wrapper = document.getElementById('provLinkedAccountWrapper');
  if (!wrapper) return;

  // صفٌّ قائم وسوبر أدمن: الربط كتابةٌ على معرّف مزوّد، فلا معنى له قبل الحفظ.
  if (!isSuperAdminRole() || !provider) {
    wrapper.style.display = 'none';
    return;
  }
  wrapper.style.display = 'block';

  const current = provider.linked_account || null;
  const currentLabel = document.getElementById('provLinkedAccountCurrent');
  if (currentLabel) {
    currentLabel.textContent = current
      ? `المربوط الآن: ${current.full_name || 'حساب مستخدم'} (#${Number(current.id)})`
      : 'لا حساب مربوط — الربط يمنح صاحب الحساب الردّ على تقييمات هذا المزوّد وحده.';
  }

  const select = document.getElementById('provLinkedAccount');
  if (select) {
    select.innerHTML = providerLinkOptions(current ? Number(current.id) : null, current);
    select.value = current ? String(current.id) : '';
  }

  try {
    const res = await adminFetch('/api/admin/users');
    const data = await res.json();
    if (!data.success || !Array.isArray(data.users)) return;
    providerLinkUsers = data.users;
    const field = document.getElementById('provLinkedAccount');
    if (!field) return;
    const selected = field.value ? Number(field.value) : (current ? Number(current.id) : null);
    field.innerHTML = providerLinkOptions(selected, current);
    field.value = selected ? String(selected) : '';
  } catch (e) {
    // فشل قائمة الحسابات لا يمسح الربط الحالي: خياره يبقى في المنتقي وحده.
  }
}

/** «بلا حساب» أولاً، ثم حسابات `user` وحدها، والربط الحالي إن غاب عن القائمة. */
function providerLinkOptions(selectedId, current) {
  const rows = (providerLinkUsers || []).filter(user => user.role === 'user');
  const seen = new Set(rows.map(user => Number(user.id)));
  const options = ['<option value="">بلا حساب</option>'];

  for (const user of rows) {
    const phone = user.phone_number ? ` — ${user.phone_number}` : '';
    options.push(
      `<option value="${Number(user.id)}">${escapeHtml(`${user.full_name || 'مستخدم'}${phone}`)}</option>`
    );
  }

  if (selectedId && !seen.has(Number(selectedId))) {
    const label = current && current.full_name ? current.full_name : `حساب #${Number(selectedId)}`;
    options.push(`<option value="${Number(selectedId)}">${escapeHtml(label)}</option>`);
  }
  return options.join('');
}

/** حفظ الربط أو فكّه — `user_id: null` يفكّ، وما عدا ذلك رقم حساب. */
async function handleProviderLinkSubmit() {
  const id = Number(document.getElementById('provId').value) || 0;
  if (!id) {
    alert('احفظ المزوّد أولاً ثم اربطه بحساب');
    return;
  }

  const select = document.getElementById('provLinkedAccount');
  const raw = select ? select.value : '';
  const userId = raw === '' ? null : Number(raw);

  const btn = document.getElementById('provLinkedAccountSaveBtn');
  if (btn) btn.disabled = true;
  try {
    const res = await adminFetch(`/api/admin/service-providers/${id}/link`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId })
    });
    const data = await res.json();
    if (!data.success) {
      alert(data.message || 'تعذّر حفظ الربط');
      return;
    }

    // الصفّ المخزَّن في اللوحة يحمل الربط الجديد كي يظهر عند إعادة الفتح
    // بلا إعادة جلب القائمة كلها.
    const cached = allServiceProviders.find(provider => Number(provider.id) === id);
    const updated = data.provider || null;
    if (cached && updated) cached.linked_account = updated.linked_account || null;
    alert(data.message || 'تم حفظ الربط');
    prepareProviderLinkField(updated || cached || null);
  } catch (err) {
    alert('تعذر الاتصال بالخادم');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleApproveProvider(id) {
  if (!confirm('هل أنت متأكد من الموافقة على هذا المزوّد واعتماده في الدليل العام؟')) return;
  try {
    const res = await adminFetch(`/api/admin/service-providers/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'approved' })
    });
    const data = await res.json();
    if (data.success) {
      await fetchAdminServiceProviders();
    } else {
      alert(data.message || 'حدث خطأ');
    }
  } catch (err) {
    alert('تعذر الاتصال بالخادم');
  }
}

async function handleRejectProvider(id) {
  const reason = prompt('يرجى كتابة سبب رفض المزوّد (اختياري):', '');
  if (reason === null) return;
  try {
    const res = await adminFetch(`/api/admin/service-providers/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'rejected', rejection_reason: reason.trim() })
    });
    const data = await res.json();
    if (data.success) {
      await fetchAdminServiceProviders();
    } else {
      alert(data.message || 'حدث خطأ');
    }
  } catch (err) {
    alert('تعذر الاتصال بالخادم');
  }
}

async function handleDeleteProvider(id) {
  if (!confirm('حذف مزوّد الخدمة هذا نهائياً؟')) return;
  try {
    const res = await adminFetch(`/api/admin/service-providers/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      await fetchAdminServiceProviders();
      renderScopeBanner();
    } else {
      alert(data.message || 'تعذر الحذف');
    }
  } catch (e) {
    alert('تعذر الاتصال بالخادم');
  }
}

// ======================================================================
// 10. Villages — سوبر أدمن حصراً (قصص 32-33)
//
// المحافظة إلزامية هنا (تذكرة #128): كل قرية تُنسب إلى محافظة، والقائمة تعرض
// قرى محافظة واحدة في المرة (منتقٍ فوق الجدول) بدل جدول واحد تختلط فيه قرى
// محافظتين. المصدر `GET /api/admin/towns` (يشمل المحافظات الموقوفة، فقرية في
// محافظة عُطِّلت تبقى قابلة للتعديل)، و`REGIONS` من `GET /api/towns` احتياطاً.
// وكل `region_id` يُرسَل من نموذج القرية دائماً — لا طلب بدون محافظة.
// ======================================================================

/** محافظات لوحة القرى: `GET /api/admin/towns` أولاً، ثم المحافظات النشطة العامة. */
function villageRegions() {
  if (adminTownRegions.length) {
    return adminTownRegions.map(region => ({
      id: Number(region.id),
      name: region.name,
      is_active: Boolean(region.is_active)
    }));
  }
  return REGIONS.map(region => ({ id: Number(region.id), name: region.name, is_active: true }));
}

function villageRegionName(regionId) {
  const region = villageRegions().find(row => row.id === Number(regionId));
  return region ? region.name : '';
}

/** المحافظة المعروضة الآن — أول محافظة إن لم يكن المختار قائماً أو لم يُختَر بعد. */
function currentVillageRegionId() {
  const regions = villageRegions();
  if (!regions.length) {
    selectedVillageRegionId = null;
    return null;
  }
  if (!regions.some(region => region.id === selectedVillageRegionId)) {
    selectedVillageRegionId = regions[0].id;
  }
  return selectedVillageRegionId;
}

function villageRegionOptionsHtml() {
  return villageRegions()
    .map(region => `<option value="${region.id}">${escapeHtml(region.name)}</option>`)
    .join('');
}

/**
 * يملأ منتقي المحافظة فوق الجدول ومنتقي النموذج من المصدر نفسه، ثم يعيد رسم
 * الجدول — يُستدعى بعد كل جلب للمحافظات والقرى، فلا يبقى منتقٍ بقائمة قديمة.
 */
function syncVillageRegionControls() {
  const regions = villageRegions();
  const currentId = currentVillageRegionId();

  const filter = document.getElementById('vilRegionFilter');
  if (filter) {
    filter.innerHTML = villageRegionOptionsHtml();
    if (currentId != null) filter.value = String(currentId);
  }

  const select = document.getElementById('vilRegionId');
  if (select) {
    const previous = Number(select.value);
    select.innerHTML = villageRegionOptionsHtml();
    const keep = regions.some(region => region.id === previous) ? previous : currentId;
    select.value = keep != null ? String(keep) : '';
  }

  renderVillagesList();
}

/** تغيير المحافظة المعروضة: الجدول وحده يتغيّر، والنموذج يتبع إن لم يكن يعدّل قرية بعينها. */
function handleVillageRegionFilterChange(value) {
  const regionId = Number(value);
  selectedVillageRegionId = Number.isInteger(regionId) && regionId > 0 ? regionId : null;
  if (!editingVillageId) {
    const select = document.getElementById('vilRegionId');
    if (select && selectedVillageRegionId != null) select.value = String(selectedVillageRegionId);
  }
  renderVillagesList();
}

async function fetchAdminVillages() {
  try {
    const res = await adminFetch('/api/admin/villages');
    const data = await res.json();
    if (res.status === 403) { renderVillagesForbidden(data.message); return; }
    if (data.success) {
      allVillages = data.villages;
      // المنتقيان يُعاد بناؤهما هنا أيضاً: المحافظات قد تصل بعد القرى في الإقلاع.
      syncVillageRegionControls();
    }
  } catch (e) {
    console.error('Villages error:', e);
  }
}

function renderVillagesForbidden(message) {
  closeVillageForm();
  const container = document.getElementById('villagesList');
  if (container) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-lock" style="font-size: 2.2rem; color: var(--danger-red); margin-bottom: 10px;"></i>
        <p>${escapeHtml(message || 'صلاحيات المدير العام مطلوبة')}</p>
      </div>
    `;
  }
}

function renderVillagesList() {
  const container = document.getElementById('villagesList');
  if (!container) return;

  const regions = villageRegions();
  const regionId = currentVillageRegionId();

  if (!regions.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-map-location-dot" style="font-size: 2.2rem; color: var(--gold-main); margin-bottom: 10px;"></i>
        <p>لا توجد محافظات محمّلة — أضِف محافظة من تبويب «البلدات والمحافظات» أولاً، فكل قرية تُنسب إلى محافظة</p>
      </div>
    `;
    return;
  }

  // فلترة عميلية على `region_id` الوارد في كل صفّ من GET /api/admin/villages.
  const rows = allVillages.filter(village => Number(village.region_id) === regionId);

  if (!rows.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-folder-open" style="font-size: 2.2rem; color: var(--gold-main); margin-bottom: 10px;"></i>
        <p>لا قرى في محافظة ${escapeHtml(villageRegionName(regionId))} بعد</p>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>الاسم</th>
          <th>المحافظة</th>
          <th>خط العرض</th>
          <th>خط الطول</th>
          <th>الترتيب</th>
          <th>الحالة</th>
          <th>مناسبات</th>
          <th>الإجراء</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(v => `
          <tr data-village-id="${Number(v.id)}">
            <td><strong>${escapeHtml(v.name)}</strong></td>
            <td><i class="fa-solid fa-map"></i> ${escapeHtml(villageRegionName(v.region_id) || '—')}</td>
            <td>${v.latitude}</td>
            <td>${v.longitude}</td>
            <td>${v.position}</td>
            <td><span class="status-tag ${v.is_active ? 'approved' : 'rejected'}">${v.is_active ? 'نشِطة' : 'معطَّلة'}</span></td>
            <td>${v.events_count}</td>
            <td style="white-space:nowrap;">
              <button class="btn-approve" style="flex:none; padding:8px 12px;" onclick="openVillageForm(${v.id})"><i class="fa-solid fa-pen"></i> تعديل</button>
              <button class="btn-delete" onclick="handleDeleteVillage(${v.id})" title="تعطيل/حذف">
                <i class="fa-solid fa-trash"></i>
              </button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function openVillageForm(id) {
  editingVillageId = id || null;
  const wrapper = document.getElementById('villageFormWrapper');
  const title = document.getElementById('villageFormTitle');
  const form = document.getElementById('villageForm');
  form.reset();

  const village = id ? allVillages.find(v => v.id === id) : null;

  title.innerHTML = village
    ? `<i class="fa-solid fa-pen"></i> تعديل قرية: ${escapeHtml(village.name)}`
    : `<i class="fa-solid fa-plus"></i> قرية جديدة`;

  // محافظة القرية إلزامية: القرية المحفوظة تحمل محافظتها، والجديدة تفتح على
  // المحافظة المعروضة في الجدول — لكن الاختيار يبقى بيد الأدمن قبل الحفظ.
  syncVillageRegionControls();
  const regionSelect = document.getElementById('vilRegionId');
  if (regionSelect) {
    const regionId = village ? Number(village.region_id) : currentVillageRegionId();
    if (regionId != null && villageRegions().some(region => region.id === regionId)) {
      regionSelect.value = String(regionId);
    }
  }

  document.getElementById('vilId').value = village ? village.id : '';
  document.getElementById('vilName').value = village ? village.name : '';
  document.getElementById('vilPosition').value = village ? village.position : 0;
  // تبدو زائدة لأن `initVillageLocationMap` أدناه يكتب الحقلين على كل حال —
  // لكنها ليست كذلك: `initLocationPicker` يخرج فوراً إن لم تُحمَّل Leaflet
  // (‏`typeof L === 'undefined'`)، وهي تأتي من CDN. عندها هذان السطران وحدهما
  // ما يُبقي تعديل إحداثيات قرية ممكناً يدوياً بلا خريطة. لا تحذفهما.
  document.getElementById('vilLat').value = village ? village.latitude : '';
  document.getElementById('vilLng').value = village ? village.longitude : '';
  document.getElementById('vilIsActive').checked = village ? Boolean(village.is_active) : true;

  wrapper.style.display = 'block';
  // بعد إظهار الحاوية لا قبلها — Leaflet يقيس حاوية بعرض صفر وهي مخفية.
  initVillageLocationMap(village ? village.latitude : '', village ? village.longitude : '');
  wrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeVillageForm() {
  editingVillageId = null;
  const wrapper = document.getElementById('villageFormWrapper');
  if (wrapper) wrapper.style.display = 'none';
  const form = document.getElementById('villageForm');
  if (form) form.reset();
}

/** التحقق من الإحداثيات هنا وقائي فقط — الخادم هو من يفرضها فعلياً (villages.routes.js requireCoordinate). */
async function handleVillageSubmit(e) {
  e.preventDefault();

  const regionSelect = document.getElementById('vilRegionId');
  const regionId = regionSelect ? Number(regionSelect.value) : 0;
  if (!Number.isInteger(regionId) || regionId <= 0) {
    alert('اختر محافظة القرية أولاً — كل قرية تُنسب إلى محافظة، ومناسباتها ترثها');
    return;
  }

  const lat = document.getElementById('vilLat').value;
  const lng = document.getElementById('vilLng').value;
  if (lat === '' || lng === '') {
    alert('خط العرض وخط الطول إلزاميان — قرية بلا إحداثيات لن يظهر لها دبّوس صحيح أبداً');
    return;
  }

  const payload = {
    // تُرسَل دائماً: الخادم يقبل غيابها (تذكرة #120) لكن اللوحة لم تعد تعمل بدونه.
    region_id: regionId,
    name: document.getElementById('vilName').value.trim(),
    latitude: parseFloat(lat),
    longitude: parseFloat(lng),
    position: parseInt(document.getElementById('vilPosition').value, 10) || 0,
    is_active: document.getElementById('vilIsActive').checked
  };

  const id = document.getElementById('vilId').value;
  const btn = document.getElementById('vilSubmitBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري الحفظ...';

  try {
    const res = await adminFetch(id ? `/api/admin/villages/${id}` : '/api/admin/villages', {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      alert(data.message || 'تم الحفظ بنجاح');
      // الجدول يتبع ما حُفظ: القرية الجديدة تظهر في محافظتها مباشرةً.
      selectedVillageRegionId = regionId;
      closeVillageForm();
      await fetchAdminVillages();
    } else {
      alert(data.message || 'حدث خطأ أثناء الحفظ');
    }
  } catch (err) {
    alert('تعذر الاتصال بالخادم');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-check"></i> حفظ القرية';
  }
}

/**
 * الحذف هنا لا يفشل أبداً على الخادم (villages.service.js deleteVillage لا
 * يرمي أي خطأ) — قرية بلا مناسبات تُحذف فعلاً، وأخرى لها مناسبات تُعطَّل بدلاً
 * من ذلك، والرسالتان تصلان بنص الخادم نفسه ضمن استجابة success:true واحدة —
 * فلا داعي هنا لتمييز "فشل" عن "نجاح جزئي" كما في فئات الخدمات أدناه.
 */
async function handleDeleteVillage(id) {
  if (!confirm('حذف هذه القرية؟ إن كانت لها مناسبات مرتبطة سيُعطَّل ظهورها بدلاً من حذفها.')) return;
  try {
    const res = await adminFetch(`/api/admin/villages/${id}`, { method: 'DELETE' });
    const data = await res.json();
    alert(data.message || (data.success ? 'تم الحفظ' : 'حدث خطأ'));
  } catch (e) {
    alert('تعذر الاتصال بالخادم');
  } finally {
    await fetchAdminVillages();
  }
}

// ======================================================================
// 10ب. Towns & Regions — سوبر أدمن حصراً (TWN-4)
//
// نفس بنية تبويب القرى أعلاه. كل كتابة ناجحة تعيد جلب هذا التبويب **و**
// GET /api/towns المشترك (refreshSharedTowns) كي يلتقط كل منتقٍ آخر في اللوحة
// (نشر فوري، تعديل مناسبة، بلدات الأدمن، مزوّدو الخدمات) التغيير بلا إعادة تحميل.
// القفل («القرى والتجمعات»، `locked`) يفرضه الخادم؛ الواجهة تُخفي ما سيُرفض فقط.
// ======================================================================

function refreshSharedTowns() {
  townsFetchPromise = null;
  return fetchTowns();
}

async function fetchAdminTowns() {
  try {
    const res = await adminFetch('/api/admin/towns');
    const data = await res.json();
    if (res.status === 403) { renderTownsForbidden(data.message); return; }
    if (data.success) {
      adminTownRegions = Array.isArray(data.regions) ? data.regions : [];
      renderTownsRegionsList();
      // منتقيا محافظة القرى يتبعان هذه القائمة (تذكرة #128) — وقد تصل بعدها في الإقلاع.
      syncVillageRegionControls();
    }
  } catch (e) {
    console.error('Towns error:', e);
  }
}

function renderTownsForbidden(message) {
  closeTownForm();
  const container = document.getElementById('townsRegionsList');
  if (container) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-lock" style="font-size: 2.2rem; color: var(--danger-red); margin-bottom: 10px;"></i>
        <p>${escapeHtml(message || 'صلاحيات المدير العام مطلوبة')}</p>
      </div>
    `;
  }
}

/** بعد كل كتابة ناجحة: هذا التبويب، ثم كل منتقيات البلدات المشتركة. */
async function afterTownsWrite() {
  await fetchAdminTowns();
  await refreshSharedTowns();
}

function findAdminTown(id) {
  for (const region of adminTownRegions) {
    const town = (region.towns || []).find(t => t.id === id);
    if (town) return town;
  }
  return null;
}

function renderTownRowHtml(region, town, index, count) {
  const regionId = Number(region.id);
  const townId = Number(town.id);
  const moveBtns = `
    <button type="button" class="admin-btn-ghost town-move-up" style="padding:6px 10px;" title="تحريك لأعلى" ${index === 0 ? 'disabled' : ''} onclick="moveTown(${regionId}, ${townId}, -1)">▲</button>
    <button type="button" class="admin-btn-ghost town-move-down" style="padding:6px 10px;" title="تحريك لأسفل" ${index === count - 1 ? 'disabled' : ''} onclick="moveTown(${regionId}, ${townId}, 1)">▼</button>`;
  const actions = town.locked
    ? `<span class="hint-text town-locked-hint"><i class="fa-solid fa-lock"></i> ثابت في كل نسخ التطبيق</span>`
    : `
      <button class="btn-approve town-edit-btn" style="flex:none; padding:8px 12px;" onclick="openTownForm(${townId})"><i class="fa-solid fa-pen"></i> تعديل</button>
      <button class="btn-reject town-toggle-btn" style="flex:none; padding:8px 12px;" onclick="handleToggleTownActive(${townId})">
        <i class="fa-solid ${town.is_active ? 'fa-eye-slash' : 'fa-eye'}"></i> ${town.is_active ? 'تعطيل' : 'تفعيل'}
      </button>
      <button class="btn-delete town-delete-btn" onclick="handleDeleteTown(${townId})" title="حذف (أو تعطيل إن كانت مستعملة)">
        <i class="fa-solid fa-trash"></i>
      </button>`;
  return `
    <tr data-town-id="${townId}">
      <td><strong>${escapeHtml(town.name)}</strong></td>
      <td><span class="status-tag ${town.is_active ? 'approved' : 'rejected'}">${town.is_active ? 'نشِطة' : 'معطَّلة'}</span></td>
      <td>${Number(town.events_count) || 0}</td>
      <td style="white-space:nowrap;">${moveBtns}${actions}</td>
    </tr>`;
}

function renderRegionCardHtml(region) {
  const regionId = Number(region.id);
  const towns = region.towns || [];
  const unplaced = Number(region.unplaced_events) || 0;
  return `
    <div class="pane-box region-card" data-region-id="${regionId}">
      <div class="region-card-head">
        <h3><i class="fa-solid fa-map"></i> محافظة ${escapeHtml(region.name)}</h3>
        <span class="status-tag ${unplaced ? 'pending' : 'approved'} region-unplaced-count">${unplaced} مناسبات بلا بلدة محدّدة</span>
        <button type="button" class="admin-btn-ghost region-unplaced-btn" onclick="showUnplacedEvents(${regionId})">
          <i class="fa-solid fa-filter"></i> عرض المناسبات بلا بلدة
        </button>
      </div>
      <form class="admin-form region-center-form" onsubmit="handleRegionSubmit(event, ${regionId})">
        <div class="form-row">
          <div class="form-group">
            <label>مركز الخريطة — خط العرض</label>
            <input type="number" id="regLat-${regionId}" step="any" required value="${region.latitude != null ? escapeHtml(String(region.latitude)) : ''}">
          </div>
          <div class="form-group">
            <label>خط الطول</label>
            <input type="number" id="regLng-${regionId}" step="any" required value="${region.longitude != null ? escapeHtml(String(region.longitude)) : ''}">
          </div>
          <div class="form-group">
            <label>التقريب (5-16)</label>
            <input type="number" id="regZoom-${regionId}" step="1" min="5" max="16" required value="${region.map_zoom != null ? escapeHtml(String(region.map_zoom)) : ''}">
          </div>
          <button type="submit" class="admin-btn-primary region-center-save"><i class="fa-solid fa-check"></i> حفظ مركز الخريطة</button>
        </div>
      </form>
      ${towns.length ? `
        <div class="admin-table-wrapper">
          <table class="admin-table">
            <thead>
              <tr>
                <th>البلدة</th>
                <th>الحالة</th>
                <th>مناسبات</th>
                <th>الإجراء</th>
              </tr>
            </thead>
            <tbody>
              ${towns.map((t, i) => renderTownRowHtml(region, t, i, towns.length)).join('')}
            </tbody>
          </table>
        </div>` : `
        <div class="empty-state" style="padding: 24px; text-align: center; color: var(--text-dim);">
          <p>لا بلدات في هذه المحافظة بعد</p>
        </div>`}
    </div>`;
}

function renderTownsRegionsList() {
  const container = document.getElementById('townsRegionsList');
  if (!container) return;

  if (!adminTownRegions.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-folder-open" style="font-size: 2.2rem; color: var(--gold-main); margin-bottom: 10px;"></i>
        <p>لا توجد محافظات بعد</p>
      </div>
    `;
    return;
  }

  container.innerHTML = adminTownRegions.map(renderRegionCardHtml).join('');
}

/** يبدّل البلدة مع جارتها ويرسل ترتيب المحافظة كاملاً — الخادم يطلب كل المعرّفات. */
async function moveTown(regionId, townId, delta) {
  const region = adminTownRegions.find(r => r.id === regionId);
  if (!region) return;
  const ids = (region.towns || []).map(t => t.id);
  const from = ids.indexOf(townId);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ids.length) return;
  [ids[from], ids[to]] = [ids[to], ids[from]];

  try {
    const res = await adminFetch('/api/admin/towns/order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ region_id: regionId, town_ids: ids })
    });
    const data = await res.json();
    if (data.success) {
      await afterTownsWrite();
    } else {
      alert(data.message || 'تعذّر حفظ الترتيب');
    }
  } catch (e) {
    alert('تعذر الاتصال بالخادم');
  }
}

function openTownForm(id) {
  const town = id ? findAdminTown(id) : null;
  if (town && town.locked) return; // الخادم يرفض أي تعديل عليها سوى الترتيب
  editingTownId = town ? town.id : null;

  const wrapper = document.getElementById('townFormWrapper');
  const title = document.getElementById('townFormTitle');
  const form = document.getElementById('townForm');
  form.reset();

  title.innerHTML = town
    ? `<i class="fa-solid fa-pen"></i> تعديل بلدة: ${escapeHtml(town.name)}`
    : `<i class="fa-solid fa-plus"></i> بلدة جديدة`;

  const regionSelect = document.getElementById('twnRegionId');
  regionSelect.innerHTML = adminTownRegions
    .map(r => `<option value="${Number(r.id)}">${escapeHtml(r.name)}</option>`).join('');
  if (town) regionSelect.value = String(town.region_id);

  document.getElementById('twnId').value = town ? town.id : '';
  document.getElementById('twnName').value = town ? town.name : '';
  // نفس سبب سطرَي القرية: بلا Leaflet (CDN) يبقى الحقلان وحدهما طريق التعديل.
  document.getElementById('twnLat').value = town && town.latitude != null ? town.latitude : '';
  document.getElementById('twnLng').value = town && town.longitude != null ? town.longitude : '';
  document.getElementById('twnIsActive').checked = town ? Boolean(town.is_active) : true;
  document.getElementById('twnRenameHint').style.display = town && Number(town.events_count) > 0 ? '' : 'none';

  wrapper.style.display = 'block';
  // بعد إظهار الحاوية لا قبلها — Leaflet يقيس حاوية بعرض صفر وهي مخفية.
  initTownLocationMap(town ? town.latitude : '', town ? town.longitude : '');
  wrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeTownForm() {
  editingTownId = null;
  const wrapper = document.getElementById('townFormWrapper');
  if (wrapper) wrapper.style.display = 'none';
  const form = document.getElementById('townForm');
  if (form) form.reset();
}

// ----------------------------------------------------------------------
// إضافة محافظة (تذكرة #128) — POST /api/admin/regions على نمط «إضافة بلدة»
// تماماً: نفس الحارس (requireSuperAdmin)، ونفس التحقق من الإحداثيات والتقريب
// في الراوتر. بلا منتقي خريطة: خريطة المحافظة مركزها فقط، وقد تُضبط رقمياً.
// ----------------------------------------------------------------------

function openRegionForm() {
  const wrapper = document.getElementById('regionFormWrapper');
  if (!wrapper) return;
  const form = document.getElementById('regionForm');
  if (form) form.reset();
  const zoom = document.getElementById('regNewZoom');
  if (zoom) zoom.value = '9';
  const active = document.getElementById('regIsActive');
  if (active) active.checked = true;

  closeTownForm(); // نموذجان معاً فوق بعضهما يربكان أكثر ممّا يفيدان
  wrapper.style.display = 'block';
  wrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeRegionForm() {
  const wrapper = document.getElementById('regionFormWrapper');
  if (wrapper) wrapper.style.display = 'none';
  const form = document.getElementById('regionForm');
  if (form) form.reset();
}

async function handleNewRegionSubmit(e) {
  e.preventDefault();

  const name = document.getElementById('regName').value.trim();
  if (!name) {
    alert('اسم المحافظة مطلوب');
    return;
  }
  const lat = document.getElementById('regNewLat').value;
  const lng = document.getElementById('regNewLng').value;
  if (lat === '' || lng === '') {
    alert('مركز الخريطة إلزامي — محافظة بلا مركز لا تفتح خريطتها على شيء');
    return;
  }

  const payload = {
    name,
    latitude: parseFloat(lat),
    longitude: parseFloat(lng),
    is_active: document.getElementById('regIsActive').checked
  };
  // التقريب يُرسَل فقط إن كُتب: الخادم يرفض (400) ما هو خارج 5-16، والترك فارغاً
  // يعني «افتراضي العمود» (9) — نفس ما يعرضه الحقل ابتداءً.
  const zoomRaw = document.getElementById('regNewZoom').value;
  const zoom = Number.parseInt(zoomRaw, 10);
  if (zoomRaw.trim() !== '' && Number.isInteger(zoom)) payload.map_zoom = zoom;
  const positionRaw = document.getElementById('regPosition').value;
  const position = Number.parseInt(positionRaw, 10);
  if (positionRaw.trim() !== '' && Number.isInteger(position)) payload.position = position;

  const btn = document.getElementById('regSubmitBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري الحفظ...';

  try {
    const res = await adminFetch('/api/admin/regions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      alert(data.message || 'تمت إضافة المحافظة بنجاح');
      closeRegionForm();
      await afterTownsWrite();
    } else {
      alert(data.message || 'حدث خطأ أثناء الحفظ');
    }
  } catch (err) {
    alert('تعذر الاتصال بالخادم');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-check"></i> حفظ المحافظة';
  }
}

/**
 * الاسم يُرسَل في التعديل فقط إن تغيّر — الخادم يرفض (409) إعادة تسمية بلدة
 * مستعملة، ورسالته تصل كما هي. التحقق من الإحداثيات هنا وقائي فقط.
 */
async function handleTownSubmit(e) {
  e.preventDefault();

  const lat = document.getElementById('twnLat').value;
  const lng = document.getElementById('twnLng').value;
  if (lat === '' || lng === '') {
    alert('خط العرض وخط الطول إلزاميان — بلدة بلا إحداثيات لن يظهر لمناسباتها دبّوس صحيح');
    return;
  }

  const id = document.getElementById('twnId').value;
  const existing = id ? findAdminTown(Number(id)) : null;
  const name = document.getElementById('twnName').value.trim();
  const payload = {
    region_id: parseInt(document.getElementById('twnRegionId').value, 10),
    latitude: parseFloat(lat),
    longitude: parseFloat(lng),
    is_active: document.getElementById('twnIsActive').checked
  };
  if (!existing || existing.name !== name) payload.name = name;

  const btn = document.getElementById('twnSubmitBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري الحفظ...';

  try {
    const res = await adminFetch(id ? `/api/admin/towns/${id}` : '/api/admin/towns', {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      alert(data.message || 'تم الحفظ بنجاح');
      closeTownForm();
      await afterTownsWrite();
    } else {
      alert(data.message || 'حدث خطأ أثناء الحفظ');
    }
  } catch (err) {
    alert('تعذر الاتصال بالخادم');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-check"></i> حفظ البلدة';
  }
}

async function handleToggleTownActive(id) {
  const town = findAdminTown(id);
  if (!town) return;
  try {
    const res = await adminFetch(`/api/admin/towns/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: !town.is_active })
    });
    const data = await res.json();
    if (data.success) {
      await afterTownsWrite();
    } else {
      alert(data.message || 'تعذّر تغيير حالة البلدة');
    }
  } catch (e) {
    alert('تعذر الاتصال بالخادم');
  }
}

/** بلدة مستعملة لا تُحذف بل تُعطَّل — ورسالة الخادم نفسها تقول أيّهما حدث. */
async function handleDeleteTown(id) {
  if (!confirm('حذف هذه البلدة؟ إن كانت مستعملة في مناسبات أو صلاحيات سيُعطَّل ظهورها بدلاً من حذفها.')) return;
  try {
    const res = await adminFetch(`/api/admin/towns/${id}`, { method: 'DELETE' });
    const data = await res.json();
    alert(data.message || (data.success ? 'تم الحفظ' : 'حدث خطأ'));
    if (data.success) await refreshSharedTowns();
  } catch (e) {
    alert('تعذر الاتصال بالخادم');
  } finally {
    await fetchAdminTowns();
  }
}

async function handleRegionSubmit(e, regionId) {
  e.preventDefault();
  const payload = {
    latitude: parseFloat(document.getElementById(`regLat-${regionId}`).value),
    longitude: parseFloat(document.getElementById(`regLng-${regionId}`).value),
    map_zoom: parseInt(document.getElementById(`regZoom-${regionId}`).value, 10)
  };
  try {
    const res = await adminFetch(`/api/admin/regions/${regionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      alert(data.message || 'تم الحفظ بنجاح');
      await afterTownsWrite();
    } else {
      alert(data.message || 'حدث خطأ أثناء الحفظ');
    }
  } catch (err) {
    alert('تعذر الاتصال بالخادم');
  }
}

/** طابور «بلا بلدة محدّدة»: قائمة المناسبات القائمة مفلترة على اسم المحافظة حرفياً. */
function showUnplacedEvents(regionId) {
  const region = adminTownRegions.find(r => r.id === regionId);
  if (!region) return;
  searchKeyword = '';
  const searchInput = document.getElementById('adminEventSearch');
  if (searchInput) searchInput.value = '';
  filterEventsByStatus('all', document.querySelector('#tabEvents .filter-chip'));
  setAdminEventsTownFilter(region.name);
}

// ======================================================================
// 11. Service Categories — سوبر أدمن حصراً (قصة 34)
// ======================================================================

async function fetchAdminServiceCategories() {
  try {
    const res = await adminFetch('/api/admin/service-categories');
    const data = await res.json();
    if (res.status === 403) { renderServiceCategoriesForbidden(data.message); return; }
    if (data.success) {
      allServiceCategories = data.categories;
      renderServiceCategoriesList();
    }
  } catch (e) {
    console.error('Service categories error:', e);
  }
}

function renderServiceCategoriesForbidden(message) {
  closeServiceCategoryForm();
  const container = document.getElementById('serviceCategoriesList');
  if (container) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-lock" style="font-size: 2.2rem; color: var(--danger-red); margin-bottom: 10px;"></i>
        <p>${escapeHtml(message || 'صلاحيات المدير العام مطلوبة')}</p>
      </div>
    `;
  }
}

function renderServiceCategoriesList() {
  const container = document.getElementById('serviceCategoriesList');
  if (!container) return;

  if (!allServiceCategories.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-folder-open" style="font-size: 2.2rem; color: var(--gold-main); margin-bottom: 10px;"></i>
        <p>لا توجد فئات خدمات بعد</p>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>الفئة</th>
          <th>الترتيب</th>
          <th>الحالة</th>
          <th>مزوّدون</th>
          <th>الإجراء</th>
        </tr>
      </thead>
      <tbody>
        ${allServiceCategories.map(c => `
          <tr>
            <td>
              <span style="display:inline-flex; align-items:center; gap:8px;">
                <span style="width:20px; height:20px; border-radius:6px; display:inline-block; background:${escapeHtml(c.color)}; border:1px solid var(--admin-card-border);"></span>
                <span style="font-size:1.1rem;">${escapeHtml(c.icon)}</span>
                <strong>${escapeHtml(c.name)}</strong>
              </span>
            </td>
            <td>${c.position}</td>
            <td><span class="status-tag ${c.is_active ? 'approved' : 'rejected'}">${c.is_active ? 'نشِطة' : 'معطَّلة'}</span></td>
            <td>${c.providers_count}</td>
            <td style="white-space:nowrap;">
              <button class="btn-approve" style="flex:none; padding:8px 12px;" onclick="openServiceCategoryForm(${c.id})"><i class="fa-solid fa-pen"></i> تعديل</button>
              <button class="btn-delete" onclick="handleDeleteServiceCategory(${c.id})" title="حذف">
                <i class="fa-solid fa-trash"></i>
              </button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function openServiceCategoryForm(id) {
  editingServiceCategoryId = id || null;
  const wrapper = document.getElementById('serviceCategoryFormWrapper');
  const title = document.getElementById('serviceCategoryFormTitle');
  const form = document.getElementById('serviceCategoryForm');
  form.reset();

  const category = id ? allServiceCategories.find(c => c.id === id) : null;

  title.innerHTML = category
    ? `<i class="fa-solid fa-pen"></i> تعديل فئة: ${escapeHtml(category.name)}`
    : `<i class="fa-solid fa-plus"></i> فئة خدمة جديدة`;

  document.getElementById('scId').value = category ? category.id : '';
  document.getElementById('scName').value = category ? category.name : '';
  document.getElementById('scIcon').value = category ? category.icon : '';
  document.getElementById('scColor').value = category ? category.color : '#0369a1';
  document.getElementById('scPosition').value = category ? category.position : 0;
  document.getElementById('scIsActive').checked = category ? Boolean(category.is_active) : true;
  renderIconPicker('scIconPicker', 'scIcon', SERVICE_CATEGORY_ICONS);

  const attrContainer = document.getElementById('scAttributesContainer');
  if (attrContainer) {
    attrContainer.innerHTML = '';
    const attrs = (category && Array.isArray(category.attributes)) ? category.attributes : [];
    attrs.forEach(a => addCategoryAttributeRow(a));
  }

  wrapper.style.display = 'block';
  wrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function addCategoryAttributeRow(attr = {}) {
  const container = document.getElementById('scAttributesContainer');
  if (!container) return;
  const row = document.createElement('div');
  row.className = 'sc-attr-row';
  row.innerHTML = `
    <input type="text" class="sc-attr-label" placeholder="اسم الخاصية (مثال: عدد الكراسي)" value="${escapeHtml(attr.label || '')}" required>
    <input type="text" class="sc-attr-unit" placeholder="الوحدة (مثال: كرسي)" value="${escapeHtml(attr.unit || '')}">
    <input type="text" class="sc-attr-sample" placeholder="قيمة نموذجية (مثال: 1000)" value="${escapeHtml(attr.sample_value || '')}">
    <input type="hidden" class="sc-attr-key" value="${escapeHtml(attr.attr_key || '')}">
    <button type="button" class="sc-attr-remove-btn" onclick="this.closest('.sc-attr-row').remove()" title="حذف الخاصية">
      <i class="fa-solid fa-trash"></i>
    </button>
  `;
  container.appendChild(row);
}

function closeServiceCategoryForm() {
  editingServiceCategoryId = null;
  const wrapper = document.getElementById('serviceCategoryFormWrapper');
  if (wrapper) wrapper.style.display = 'none';
  const form = document.getElementById('serviceCategoryForm');
  if (form) form.reset();
}

async function handleServiceCategorySubmit(e) {
  e.preventDefault();

  const attrRows = document.querySelectorAll('#scAttributesContainer .sc-attr-row');
  const attributes = Array.from(attrRows).map((row, idx) => {
    const label = row.querySelector('.sc-attr-label').value.trim();
    const unit = row.querySelector('.sc-attr-unit').value.trim();
    const sample_value = row.querySelector('.sc-attr-sample').value.trim();
    let key = row.querySelector('.sc-attr-key').value.trim();
    if (!key) {
      key = 'attr_' + Date.now() + '_' + idx;
    }
    return {
      attr_key: key,
      label,
      unit: unit || null,
      sample_value: sample_value || null,
      position: idx
    };
  }).filter(a => a.label);

  const payload = {
    name: document.getElementById('scName').value.trim(),
    icon: document.getElementById('scIcon').value.trim(),
    color: document.getElementById('scColor').value,
    position: parseInt(document.getElementById('scPosition').value, 10) || 0,
    is_active: document.getElementById('scIsActive').checked,
    attributes
  };

  const id = document.getElementById('scId').value;
  const btn = document.getElementById('scSubmitBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري الحفظ...';

  try {
    const res = await adminFetch(id ? `/api/admin/service-categories/${id}` : '/api/admin/service-categories', {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (data.success) {
      alert(data.message || 'تم الحفظ بنجاح');
      closeServiceCategoryForm();
      await fetchAdminServiceCategories();
      await fetchPublicServiceCategories();
    } else {
      alert(data.message || 'حدث خطأ أثناء الحفظ');
    }
  } catch (err) {
    alert('تعذر الاتصال بالخادم');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-check"></i> حفظ الفئة';
  }
}

/**
 * ٤٠٩ محتمل هنا رغم نجاح جزئي على الخادم: فئة لها مزوّدون تُعطَّل فعلاً ثم
 * يُرمى ApiError.conflict بعد التعطيل (services.service.js deleteCategory) —
 * بخلاف deleteVillage التي لا ترمي شيئاً أبداً. لذلك القائمة تُعاد تحميلها
 * دوماً في finally بصرف النظر عن نجاح الطلب ظاهرياً، بنفس نمط deleteOccasionType.
 */
async function handleDeleteServiceCategory(id) {
  if (!confirm('حذف فئة الخدمة هذه؟ إن وُجد مزوّدون مرتبطون بها سيُعطَّل ظهورها بدلاً من حذفها.')) return;
  try {
    const res = await adminFetch(`/api/admin/service-categories/${id}`, { method: 'DELETE' });
    const data = await res.json();
    alert(data.message || (data.success ? 'تم الحذف' : 'حدث خطأ'));
  } catch (e) {
    alert('تعذر الاتصال بالخادم');
  } finally {
    await fetchAdminServiceCategories();
    await fetchPublicServiceCategories();
  }
}

// ======================================================================
// 12. Admin ↔ Town Assignment — سوبر أدمن حصراً (قصص 31، 36)
// ======================================================================

async function fetchAdminAdmins() {
  try {
    await fetchTowns();
    const res = await adminFetch('/api/admin/admins');
    const data = await res.json();
    if (res.status === 403) { renderAdminsForbidden(data.message); return; }
    if (data.success) {
      allAdminsWithTowns = data.admins;
      renderAdminsList();
    }
  } catch (e) {
    console.error('Admins error:', e);
  }
}

function renderAdminsForbidden(message) {
  const container = document.getElementById('adminsList');
  if (container) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-lock" style="font-size: 2.2rem; color: var(--danger-red); margin-bottom: 10px;"></i>
        <p>${escapeHtml(message || 'صلاحيات المدير العام مطلوبة')}</p>
      </div>
    `;
  }
}

/** أدمن بلا أي بلدة مؤشَّر عليه بوضوح — هذا بالضبط الحال الذي لا يرى فيه شيئاً (قصة 36، fail closed). */
function renderAdminsList() {
  const container = document.getElementById('adminsList');
  if (!container) return;

  if (!allAdminsWithTowns.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-folder-open" style="font-size: 2.2rem; color: var(--gold-main); margin-bottom: 10px;"></i>
        <p>لا يوجد حساب بدور "أدمن" بعد</p>
      </div>
    `;
    return;
  }

  container.innerHTML = allAdminsWithTowns.map(a => `
    <div class="pane-box admin-town-assign-row">
      <div class="admin-town-assign-head">
        <div>
          <strong>${escapeHtml(a.full_name)}</strong>
          <span style="color:var(--text-dim); font-size:0.82rem; margin-inline-start:10px;">${escapeHtml(a.phone_number)}</span>
        </div>
        ${a.towns.length === 0
          ? '<span class="status-tag pending"><i class="fa-solid fa-triangle-exclamation"></i> لا يرى شيئاً بعد — بلا بلدة مُسنَدة</span>'
          : `<span class="status-tag approved">${a.towns.length} بلدة/بلدات</span>`}
      </div>
      <div class="provider-towns-picker">
        ${TOWNS.map(town => `
          <label class="ot-check"><input type="checkbox" class="admin-town-check" data-admin-id="${a.id}" value="${escapeHtml(town)}" ${a.towns.includes(town) ? 'checked' : ''}> ${escapeHtml(town)}</label>
        `).join('')}
        ${regionTownNames().map(name => `
          <label class="ot-check"><input type="checkbox" class="admin-town-check" data-admin-id="${a.id}" value="${escapeHtml(name)}" ${a.towns.includes(name) ? 'checked' : ''}> ${escapeHtml(name)} (بلا بلدة محدّدة)</label>
        `).join('')}
        ${a.towns.filter(t => !TOWNS.includes(t) && !regionTownNames().includes(t)).map(t => `
          <label class="ot-check"><input type="checkbox" class="admin-town-check" data-admin-id="${a.id}" value="${escapeHtml(t)}" checked> ${escapeHtml(t)} (غير مدرجة حالياً)</label>
        `).join('')}
      </div>
      <div style="display:flex; gap:10px; margin-top:14px;">
        <button type="button" class="admin-btn-primary occasion-type-new-btn" style="flex:1;" onclick="handleSaveAdminTowns(${a.id})">
          <i class="fa-solid fa-check"></i> حفظ بلدات هذا الأدمن
        </button>
        <button type="button" class="btn-reject" onclick="handleChangeUserRole(${a.id}, 'user', 'إلغاء صلاحيات الإدارة عن هذا المستخدم؟ ستُحذف بلداته المُسنَدة أيضاً.')">
          <i class="fa-solid fa-user-slash"></i> إلغاء صلاحيات الإدارة
        </button>
      </div>
    </div>
  `).join('');
}

async function handleSaveAdminTowns(adminId) {
  const towns = Array.from(document.querySelectorAll(`.admin-town-check[data-admin-id="${adminId}"]:checked`)).map(cb => cb.value);
  try {
    const res = await adminFetch(`/api/admin/admins/${adminId}/towns`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ towns })
    });
    const data = await res.json();
    if (data.success) {
      alert(data.message || 'تم تحديث بلدات الأدمن بنجاح');
      await fetchAdminAdmins();
    } else {
      alert(data.message || 'تعذّر الحفظ');
    }
  } catch (e) {
    alert('تعذر الاتصال بالخادم');
  }
}

// ======================================================================
// 12. Privacy Requests Queue — سوبر أدمن حصراً (قصة 62، issue #44)
//
// GET/PATCH /api/admin/privacy-requests — «طابور لطلبات الاطّلاع والمحو كي لا
// تضيع في رسائل». يُجلب status=pending فقط (الطابور المفتوح، لا كل سجل
// تاريخي)، وكل صف يحمل من طلب ونوعه ومنذ متى مقابل PRIVACY_REQUEST_DEADLINE_DAYS
// المعلَنة للمستخدم عند تقديم طلبه — فتجاوز الموعد يظهر بصرياً بنفس ألوان
// status-tag القائمة (رفض=أحمر) لا بخانة نص إضافية. الإغلاق (PATCH) يُعلم
// الطلب كمكتمل على الخادم فيغيب تلقائياً من هذه القائمة بعد إعادة التحميل —
// لا حذف من العميل ولا إخفاء محلي وحده.
// ======================================================================

async function fetchAdminPrivacyRequests() {
  try {
    const res = await adminFetch('/api/admin/privacy-requests?status=pending');
    const data = await res.json();

    // نفس منطق fetchOccasionTypes/fetchAdminVillages — 403 هنا حقيقة راهنة من
    // الخادم (جلسة منتهية أو صلاحية ناقصة)، فتُعرض بنص الخادم نفسه لا تُخفى.
    if (res.status === 403) {
      renderPrivacyRequestsForbidden(data.message);
      return;
    }

    if (data.success) {
      allPrivacyRequests = data.requests;
      renderPrivacyRequestsList();
    } else {
      alert(data.message || 'تعذر تحميل طلبات الاطّلاع والمحو');
    }
  } catch (e) {
    console.error('Privacy requests error:', e);
  }
}

function renderPrivacyRequestsForbidden(message) {
  const container = document.getElementById('privacyRequestsList');
  if (container) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-lock" style="font-size: 2.2rem; color: var(--danger-red); margin-bottom: 10px;"></i>
        <p>${escapeHtml(message || 'صلاحيات المدير العام مطلوبة')}</p>
        <button class="btn-approve" style="flex:none; width:auto; margin-top:14px;" onclick="fetchAdminPrivacyRequests()">
          <i class="fa-solid fa-rotate"></i> إعادة المحاولة
        </button>
      </div>
    `;
  }
}

/** الأيام المتبقية أمام مهلة الرد المعلَنة — سالبة يعني تجاوز الموعد فعلياً. */
function privacyRequestDaysRemaining(createdAt) {
  const created = new Date(createdAt);
  const msPerDay = 24 * 60 * 60 * 1000;
  const daysWaiting = Math.floor((Date.now() - created.getTime()) / msPerDay);
  return PRIVACY_REQUEST_DEADLINE_DAYS - daysWaiting;
}

function renderPrivacyRequestsList() {
  const container = document.getElementById('privacyRequestsList');
  if (!container) return;

  if (!allPrivacyRequests.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-shield-heart" style="font-size: 2.2rem; color: var(--gold-main); margin-bottom: 10px;"></i>
        <p>لا توجد طلبات اطّلاع أو محو بانتظار المعالجة حالياً</p>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>مقدّم الطلب</th>
          <th>نوع الطلب</th>
          <th>تاريخ الطلب</th>
          <th>الموعد النهائي</th>
          <th>الإجراء</th>
        </tr>
      </thead>
      <tbody>
        ${allPrivacyRequests.map(r => {
          const daysRemaining = privacyRequestDaysRemaining(r.created_at);
          let deadlineClass = 'approved';
          let deadlineText = `متبقٍ ${daysRemaining} يوماً`;
          if (daysRemaining < 0) {
            deadlineClass = 'rejected';
            deadlineText = `متجاوَز الموعد بـ ${Math.abs(daysRemaining)} يوماً ⚠️`;
          } else if (daysRemaining <= 5) {
            deadlineClass = 'pending';
          }

          return `
            <tr>
              <td>
                <strong>${escapeHtml(r.user_full_name || '')}</strong>
                ${r.user_phone ? `<div style="font-size:0.78rem;"><a href="tel:${escapeHtml(r.user_phone)}" style="color:var(--gold-main);">${escapeHtml(r.user_phone)}</a></div>` : ''}
              </td>
              <td>${escapeHtml(PRIVACY_REQUEST_TYPE_LABELS[r.request_type] || r.request_type)}</td>
              <td style="font-size:0.82rem; color:var(--text-dim);">${new Date(r.created_at).toLocaleString('ar-EG')}</td>
              <td><span class="status-tag ${deadlineClass}">${deadlineText}</span></td>
              <td style="white-space:nowrap;">
                <button class="btn-approve" style="flex:none; padding:8px 12px;" onclick="closePrivacyRequest(${r.id})">
                  <i class="fa-solid fa-check"></i> إغلاق الطلب
                </button>
              </td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;
}

/** إغلاق يُعلم الطلب كمكتمل على الخادم — يُفترض أن الاطّلاع أو المحو المطلوب نُفِّذ يدوياً قبل الضغط هنا. */
async function closePrivacyRequest(id) {
  if (!confirm('إغلاق هذا الطلب؟ هذا يُعلمه كمكتمل — تأكد أنك نفّذت الاطّلاع أو المحو المطلوب يدوياً قبل المتابعة.')) return;
  try {
    const res = await adminFetch(`/api/admin/privacy-requests/${id}`, { method: 'PATCH' });
    const data = await res.json();
    if (data.success) {
      await fetchAdminPrivacyRequests();
    } else {
      alert(data.message || 'تعذّر إغلاق الطلب');
    }
  } catch (e) {
    alert('تعذر الاتصال بالخادم');
  }
}

// ======================================================================
// 13. Analytics / Tracking — سوبر أدمن حصراً. الجلب موجود منذ issue #44
// (GET /api/admin/analytics/counts وGET /api/admin/analytics/users/:userId)؛
// هذا هو ما كان مفقوداً: واجهة تقرأهما.
// ======================================================================

/**
 * الأحداث الثمانية (المفتاح والتسمية العربية) والاحتفاظ الحقيقي — من
 * GET /api/privacy/notice، لا نسخة محلية: هذا المسار عام أصلاً ويعرض بالضبط
 * ما تحتاجه هذه اللوحة، وprivacyNotice.js يملك القائمة عمداً كي لا تُعاد
 * كتابتها في أي عميل (خلافاً لـTOWNS الثابتة بالكود، وهي الاستثناء لا القاعدة).
 * ترجع true عند النجاح كي تعرف الجهة المستدعية أن الكتالوج صالح للعرض.
 */
async function fetchAnalyticsEventCatalog() {
  try {
    const res = await apiFetch('/api/privacy/notice');
    const data = await res.json();
    if (data.success && data.notice) {
      analyticsEventCatalog = data.notice.events || [];
      analyticsRetentionDays = data.notice.retention_days || null;
      return true;
    }
  } catch (e) {
    console.error('Analytics event catalog error:', e);
  }
  return false;
}

async function fetchAdminAnalyticsCounts() {
  const catalogOk = await fetchAnalyticsEventCatalog();
  renderAnalyticsRetentionNotice(catalogOk);
  try {
    const res = await adminFetch('/api/admin/analytics/counts');
    const data = await res.json();

    if (res.status === 403) {
      renderAnalyticsCountsForbidden(data.message);
      return;
    }

    if (data.success) {
      allAnalyticsCounts = data.counts;
      renderAnalyticsCounts(catalogOk);
    } else {
      alert(data.message || 'تعذر تحميل إحصاءات التتبّع');
    }
  } catch (e) {
    console.error('Analytics counts error:', e);
  }
}

function renderAnalyticsCountsForbidden(message) {
  const container = document.getElementById('analyticsCountsList');
  if (container) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-lock" style="font-size: 2.2rem; color: var(--danger-red); margin-bottom: 10px;"></i>
        <p>${escapeHtml(message || 'صلاحيات المدير العام مطلوبة')}</p>
      </div>
    `;
  }
}

/**
 * حدث معروف (في كتالوج /api/privacy/notice) هو نوع "عطل" فقط من اسم مفتاحه —
 * لا قائمة ثابتة هنا تحتاج تحديثاً كلما أُضيف حدث تاسع على الخادم، بل قاعدة
 * تسمية (`..._failed`) تبقى صحيحة تلقائياً.
 */
function isFailureEventKey(key) {
  return typeof key === 'string' && key.endsWith('_failed');
}

/**
 * كل حدث ظهر في الكتالوج يظهر دوماً بلقبه العربي، حتى ما لم يُسجَّل منه شيء
 * بعد (صفر لا اختفاء) — وأي event_name وصل من الخادم لكنه غائب عن الكتالوج
 * (حدث تقاعد أو حذفه أحد من القائمة المغلقة) يظهر أيضاً بمفتاحه الخام
 * ووسم صريح أنه غير معروف، لا يختفي بصمت: بيانات حقيقية تحت لقب صادق أفضل من
 * عنوان اللوحة يدّعي "كل حدث" بينما يُسقط بعضها.
 */
function renderAnalyticsCounts(catalogOk = analyticsEventCatalog.length > 0) {
  const container = document.getElementById('analyticsCountsList');
  if (!container) return;

  if (!catalogOk || !analyticsEventCatalog.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-triangle-exclamation" style="font-size: 2.2rem; color: var(--danger-red); margin-bottom: 10px;"></i>
        <p>تعذّر تحميل قائمة الأحداث وتسمياتها من الخادم — أعد تحميل الصفحة أو حاول لاحقاً</p>
      </div>
    `;
    return;
  }

  const totalsByKey = {};
  allAnalyticsCounts.forEach(row => { totalsByKey[row.event_name] = row.total; });

  const allKeys = new Set([
    ...analyticsEventCatalog.map(e => e.key),
    ...allAnalyticsCounts.map(row => row.event_name)
  ]);

  const rows = Array.from(allKeys).map(key => {
    const catalogEntry = analyticsEventCatalog.find(e => e.key === key);
    return {
      key,
      label: catalogEntry ? catalogEntry.label : key,
      retired: !catalogEntry,
      isFailure: isFailureEventKey(key),
      total: totalsByKey[key] || 0
    };
  }).sort((a, b) => b.total - a.total);

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>الحدث</th>
          <th>الإجمالي</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(r => `
          <tr>
            <td>
              ${escapeHtml(r.label)}
              ${r.retired ? '<span class="status-tag pending" style="margin-inline-start:8px;"><i class="fa-solid fa-clock-rotate-left"></i> حدث غير معروف/متقاعد</span>' : ''}
              ${r.isFailure ? '<span class="status-tag rejected" style="margin-inline-start:8px;"><i class="fa-solid fa-triangle-exclamation"></i> عطل</span>' : ''}
            </td>
            <td>${r.total}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

/** طوي الاحتفاظ (analytics-retention.js) يحذف الصفوف الأصلية بعد نقلها لعدّاد — سجل مستخدم قصير هنا متوقَّع، لا عطل. */
function renderAnalyticsRetentionNotice(catalogOk = analyticsRetentionDays !== null) {
  const el = document.getElementById('analyticsRetentionNotice');
  if (!el) return;

  if (!catalogOk || !analyticsRetentionDays) {
    el.innerHTML = `
      <i class="fa-solid fa-triangle-exclamation"></i>
      <span>تعذّر تحميل مدة الاحتفاظ الحقيقية من الخادم — أعد تحميل الصفحة قبل الاعتماد على أي رقم هنا</span>
    `;
    return;
  }

  el.innerHTML = `
    <i class="fa-solid fa-circle-info"></i>
    <span>جدول العدّادات أعلاه يشمل كل التاريخ المسجَّل، حتى ما طُوي منه بعد ${analyticsRetentionDays} يوماً في عدّاد يومي مجهول الهوية. أما سجل مستخدم بعينه أسفل هذا فيعرض فقط آخر ${analyticsRetentionDays} يوماً — الصفوف الأقدم حُذفت فعلاً بعد طيّها في العدّاد، فسجل قصير أو فارغ هنا ليس عطلاً بالضرورة.</span>
  `;
}

/**
 * لوحة النشاط الشاملة (المشاهدات، المشاركات، النقرات، الأجهزة)
 */
async function fetchAdminAnalyticsOverview(period = analyticsCurrentPeriod) {
  analyticsCurrentPeriod = period;
  try {
    const res = await adminFetch(`/api/admin/analytics/overview?period=${period}`);
    const data = await res.json();
    if (data.success && data.overview) {
      analyticsOverviewData = data.overview;
      renderAnalyticsOverview();
    }
  } catch (e) {
    console.error('Analytics overview error:', e);
  }
}

function renderAnalyticsOverview() {
  if (!analyticsOverviewData) return;
  const o = analyticsOverviewData;

  const kpiTotalViews = document.getElementById('kpiTotalViews');
  const kpiUniqueViewers = document.getElementById('kpiUniqueViewers');
  const kpiViewsPlatformRatio = document.getElementById('kpiViewsPlatformRatio');
  if (kpiTotalViews) kpiTotalViews.textContent = (o.views.total || 0).toLocaleString('ar-EG');
  if (kpiUniqueViewers) kpiUniqueViewers.textContent = (o.views.unique || 0).toLocaleString('ar-EG');
  if (kpiViewsPlatformRatio) {
    const web = o.platforms?.web?.unique_viewers || 0;
    const mob = o.platforms?.mobile?.unique_viewers || 0;
    kpiViewsPlatformRatio.textContent = `ويب ${web.toLocaleString('ar-EG')} · تطبيق ${mob.toLocaleString('ar-EG')}`;
  }

  const kpiTotalShares = document.getElementById('kpiTotalShares');
  const kpiUniqueSharers = document.getElementById('kpiUniqueSharers');
  if (kpiTotalShares) kpiTotalShares.textContent = (o.shares.total || 0).toLocaleString('ar-EG');
  if (kpiUniqueSharers) kpiUniqueSharers.textContent = (o.shares.unique || 0).toLocaleString('ar-EG');

  const kpiTotalClicks = document.getElementById('kpiTotalClicks');
  const kpiUniqueClickers = document.getElementById('kpiUniqueClickers');
  if (kpiTotalClicks) kpiTotalClicks.textContent = (o.clicks.total || 0).toLocaleString('ar-EG');
  if (kpiUniqueClickers) kpiUniqueClickers.textContent = (o.clicks.unique || 0).toLocaleString('ar-EG');

  const kpiTotalDevices = document.getElementById('kpiTotalDevices');
  const kpiUnregisteredCount = document.getElementById('kpiUnregisteredCount');
  if (kpiTotalDevices) kpiTotalDevices.textContent = (o.audience.total_active_devices || 0).toLocaleString('ar-EG');
  if (kpiUnregisteredCount) kpiUnregisteredCount.textContent = (o.audience.unregistered_devices || 0).toLocaleString('ar-EG');

  renderAnalyticsRegionTable(o.by_region);
}

/**
 * جدول «النشاط بحسب المحافظة» (تذكرة #128): نفس مؤشرات الكروت أعلاه مجموعاً
 * لكل محافظة — مفتاح `by_region` الإضافي وحده، بلا تغيير في أي حقل قائم ولا
 * مقياس جديد. الصفّ الأخير `region_id: null` باسم «غير محدَّد» هو ما تعذّر
 * إسناده إلى محافظة (بند القرى الجامع، بلدة محذوفة، بلا محتوى) — يُعرض كي
 * تساوي المجاميع الملخّص أعلاه بدل أن تتفارق بصمت.
 */
function renderAnalyticsRegionTable(rows) {
  const container = document.getElementById('analyticsRegionTable');
  if (!container) return;

  if (!Array.isArray(rows) || !rows.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 30px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-map-location-dot" style="font-size: 2rem; color: var(--gold-main); margin-bottom: 10px;"></i>
        <p>لا توجد محافظات بعد — أضِف محافظة من تبويب «البلدات والمحافظات»</p>
      </div>
    `;
    return;
  }

  const num = value => Number(value || 0).toLocaleString('ar-EG');
  const cell = (group, key) => num(group ? group[key] : 0);

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>المحافظة</th>
          <th>المشاهدات</th>
          <th>المشاهدون (فريد)</th>
          <th>المشاركات</th>
          <th>النقرات</th>
          <th>الأجهزة النشطة</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(row => `
          <tr data-region-id="${row.region_id == null ? '' : Number(row.region_id)}">
            <td><strong><i class="fa-solid fa-map"></i> ${escapeHtml(row.name || '')}</strong></td>
            <td>${cell(row.views, 'total')}</td>
            <td>${cell(row.views, 'unique')}</td>
            <td>${cell(row.shares, 'total')}</td>
            <td>${cell(row.clicks, 'total')}</td>
            <td>${cell(row.audience, 'total_active_devices')}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

function switchAnalyticsPeriod(period, btnElement) {
  analyticsCurrentPeriod = period;
  if (btnElement) {
    document.querySelectorAll('#analyticsPeriodSelector .filter-chip').forEach(b => b.classList.remove('active'));
    btnElement.classList.add('active');
  }
  fetchAdminAnalyticsOverview(period);
}

/**
 * قائمة الأجهزة والزوار النشطين (التوكنات)
 */
async function fetchAdminAnalyticsDevices(page = 1) {
  analyticsDevicesPage = page;
  const container = document.getElementById('analyticsDevicesList');
  try {
    const res = await adminFetch(`/api/admin/analytics/devices?page=${page}&type=${analyticsDevicesType}&search=${encodeURIComponent(analyticsDevicesSearch)}`);
    const data = await res.json();
    if (data.success) {
      allAnalyticsDevices = data.devices || [];
      renderAnalyticsDevices(data.devices || [], data.pagination);
    } else if (container) {
      container.innerHTML = `
        <div class="empty-state" style="padding: 30px; text-align: center; color: var(--text-dim);">
          <p>${escapeHtml(data.message || 'تعذر تحميل الأجهزة النشطة')}</p>
        </div>
      `;
    }
  } catch (e) {
    console.error('Analytics devices error:', e);
  }
}

function renderAnalyticsDevices(devices, pagination) {
  const container = document.getElementById('analyticsDevicesList');
  if (!container) return;

  if (!devices.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-mobile-screen-button" style="font-size: 2.2rem; color: var(--gold-main); margin-bottom: 10px;"></i>
        <p>لا توجد أجهزة مطابقة للبحث أو الفلتر المختار</p>
      </div>
    `;
    renderAnalyticsDevicesPagination(pagination);
    return;
  }

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>رمز الجهاز (التوكن)</th>
          <th>الهوية</th>
          <th>المنصة</th>
          <th>المشاهدات</th>
          <th>النقرات</th>
          <th>المشاركات</th>
          <th>آخر ظهور</th>
          <th>إجراء</th>
        </tr>
      </thead>
      <tbody>
        ${devices.map(d => {
          const isAnonymous = d.is_anonymous;
          const identityHtml = isAnonymous
            ? '<span class="status-tag pending"><i class="fa-solid fa-user-secret"></i> زائر غير مسجل</span>'
            : `<span class="status-tag approved"><i class="fa-solid fa-user-check"></i> ${escapeHtml(d.user.full_name)}</span>`;
          const platformIcon = (d.platform === 'android' || d.platform === 'mobile')
            ? '<i class="fa-brands fa-android" style="color:var(--success-green); font-size:1.1rem;"></i> أندرويد'
            : '<i class="fa-solid fa-globe" style="color:var(--sky-deep); font-size:1.1rem;"></i> ويب';
          const tokenShort = d.device_id.length > 16 ? `${d.device_id.slice(0, 8)}…${d.device_id.slice(-6)}` : d.device_id;
          const dateStr = d.last_seen ? new Date(d.last_seen).toLocaleString('ar-EG') : '—';

          return `
            <tr>
              <td>
                <code style="background:var(--surface-sunk); padding:2px 6px; border-radius:4px; font-size:0.8rem;" title="${escapeHtml(d.device_id)}">${escapeHtml(tokenShort)}</code>
              </td>
              <td>${identityHtml}</td>
              <td>${platformIcon}</td>
              <td><strong>${d.views_count}</strong></td>
              <td><strong>${d.clicks_count}</strong></td>
              <td><strong>${d.shares_count}</strong></td>
              <td style="font-size:0.82rem; color:var(--text-dim);">${dateStr}</td>
              <td>
                <button type="button" class="admin-btn-ghost" style="padding:4px 10px; font-size:0.8rem;" data-device-id="${escapeHtml(d.device_id)}" onclick="viewDeviceAnalytics(this.dataset.deviceId)">
                  <i class="fa-solid fa-clock-rotate-left"></i> عرض السجل
                </button>
              </td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;

  renderAnalyticsDevicesPagination(pagination);
}

function renderAnalyticsDevicesPagination(pagination) {
  const el = document.getElementById('analyticsDevicesPagination');
  if (!el) return;
  if (!pagination || pagination.totalPages <= 1) {
    el.style.display = 'none';
    el.innerHTML = '';
    return;
  }

  el.style.display = 'flex';
  el.innerHTML = `
    <button type="button" class="admin-btn-ghost" ${pagination.page <= 1 ? 'disabled' : ''} onclick="fetchAdminAnalyticsDevices(${pagination.page - 1})">
      <i class="fa-solid fa-arrow-right"></i> السابق
    </button>
    <span style="color:var(--text-dim); font-size:0.85rem;">صفحة ${pagination.page} من ${pagination.totalPages} (إجمالي ${pagination.total})</span>
    <button type="button" class="admin-btn-ghost" ${pagination.page >= pagination.totalPages ? 'disabled' : ''} onclick="fetchAdminAnalyticsDevices(${pagination.page + 1})">
      التالي <i class="fa-solid fa-arrow-left"></i>
    </button>
  `;
}

function filterAnalyticsDevices(type, btnElement) {
  analyticsDevicesType = type;
  if (btnElement) {
    document.querySelectorAll('#devicesFilterGroup .filter-chip').forEach(b => b.classList.remove('active'));
    btnElement.classList.add('active');
  }
  fetchAdminAnalyticsDevices(1);
}

function debounceDeviceSearch(val) {
  if (analyticsDeviceSearchTimeout) clearTimeout(analyticsDeviceSearchTimeout);
  analyticsDeviceSearchTimeout = setTimeout(() => {
    analyticsDevicesSearch = val.trim();
    fetchAdminAnalyticsDevices(1);
  }, 350);
}

function viewDeviceAnalytics(deviceId) {
  analyticsSelectedDeviceId = deviceId;
  analyticsSelectedUserId = null;
  analyticsSelectedIsDevice = true;
  analyticsSelectedUserLabel = `جهاز: ${deviceId}`;
  analyticsUserLogPage = 1;

  const headerEl = document.getElementById('analyticsUserLogHeader');
  if (headerEl) {
    headerEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  fetchAnalyticsDeviceLog();
}

async function fetchAnalyticsDeviceLog(page = analyticsUserLogPage) {
  if (!analyticsSelectedDeviceId) return;
  analyticsUserLogPage = page;
  if (!analyticsEventCatalog.length) await fetchAnalyticsEventCatalog();

  try {
    const res = await adminFetch(`/api/admin/analytics/devices/${encodeURIComponent(analyticsSelectedDeviceId)}/log?page=${page}`);
    const data = await res.json();

    if (res.status === 403) {
      renderAnalyticsUserLogForbidden(data.message);
      return;
    }

    if (data.success) {
      const el = document.getElementById('analyticsUserLogHeader');
      if (el) {
        const title = data.is_anonymous
          ? `<i class="fa-solid fa-fingerprint"></i> زائر غير مسجل — توكن: <code>${escapeHtml(data.device_id)}</code>`
          : `<i class="fa-solid fa-user-check"></i> ${escapeHtml(data.user ? data.user.full_name : '')} (${escapeHtml(data.user ? data.user.phone_number : '')}) — توكن: <code>${escapeHtml(data.device_id)}</code>`;
        el.innerHTML = `<p style="color:var(--text-main); font-weight:700; margin-bottom:14px;">${title}</p>`;
      }
      renderAnalyticsUserLog(data.events, data.pagination);
    } else {
      alert(data.message || 'تعذر تحميل سجل هذا الجهاز');
    }
  } catch (e) {
    console.error('Analytics device log error:', e);
  }
}

/** زرّ «سجل التتبّع» بجانب كل مستخدم في تبويب «إدارة المستخدمين» — لا بحث مستخدم ثانٍ هنا، بل انتقال للسجل ممن اختير أصلاً من القائمة والبحث الموجودين. */
function viewUserAnalytics(userId) {
  const user = allAdminUsers.find(u => u.id === userId);
  analyticsSelectedUserId = userId;
  analyticsSelectedDeviceId = null;
  analyticsSelectedIsDevice = false;
  analyticsSelectedUserLabel = user ? `${user.full_name} — ${user.phone_number}` : `مستخدم #${userId}`;
  analyticsUserLogPage = 1;
  switchAdminTab('tabAnalytics');
  fetchAnalyticsUserLog();
}

async function fetchAnalyticsUserLog(page = analyticsUserLogPage) {
  if (!analyticsSelectedUserId) return;
  analyticsUserLogPage = page;
  // الكتالوج (تسميات الأحداث) قد يكون تحمَّل فعلاً من تبويب العدّادات — لا يُعاد
  // جلبه إن كان جاهزاً، لكن من يفتح سجل مستخدم أولاً بلا زيارة تبويب العدّادات
  // يحتاجه هنا أيضاً.
  if (!analyticsEventCatalog.length) await fetchAnalyticsEventCatalog();
  try {
    const res = await adminFetch(`/api/admin/analytics/users/${analyticsSelectedUserId}?page=${page}`);
    const data = await res.json();

    if (res.status === 403) {
      renderAnalyticsUserLogForbidden(data.message);
      return;
    }

    if (data.success) {
      renderAnalyticsUserLogHeader();
      renderAnalyticsUserLog(data.events, data.pagination);
    } else {
      alert(data.message || 'تعذر تحميل سجل هذا المستخدم');
    }
  } catch (e) {
    console.error('Analytics user log error:', e);
  }
}

function renderAnalyticsUserLogForbidden(message) {
  const container = document.getElementById('analyticsUserLog');
  if (container) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-lock" style="font-size: 2.2rem; color: var(--danger-red); margin-bottom: 10px;"></i>
        <p>${escapeHtml(message || 'صلاحيات المدير العام مطلوبة')}</p>
      </div>
    `;
  }
  const pagination = document.getElementById('analyticsUserLogPagination');
  if (pagination) pagination.style.display = 'none';
}

function renderAnalyticsUserLogHeader() {
  const el = document.getElementById('analyticsUserLogHeader');
  if (!el) return;
  el.innerHTML = `<p style="color:var(--text-main); font-weight:700; margin-bottom:14px;"><i class="fa-solid fa-user"></i> ${escapeHtml(analyticsSelectedUserLabel)}</p>`;
}

/** الأحداث المدفوعة من الخادم بمفتاحها الإنجليزي؛ الترجمة للقب العربي من نفس كتالوج جدول العدّادات (analyticsEventCatalog) — حدث غائب عن الكتالوج يظهر بمفتاحه مع وسم صريح، لا صامتاً. */
function analyticsEventLabel(key) {
  const found = analyticsEventCatalog.find(e => e.key === key);
  return found ? found.label : `${key} (حدث غير معروف/متقاعد)`;
}

function renderAnalyticsUserLog(events, pagination) {
  const container = document.getElementById('analyticsUserLog');
  if (!container) return;

  if (!events.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-folder-open" style="font-size: 2.2rem; color: var(--gold-main); margin-bottom: 10px;"></i>
        <p>لا سجل لهذا الزائر أو المستخدم ضمن نافذة الاحتفاظ الحالية${analyticsRetentionDays ? ` (آخر ${analyticsRetentionDays} يوماً)` : ''} — قد يكون سجلّه أقدم من ذلك وطُوي في العدّادات، لا عطلاً بالضرورة</p>
      </div>
    `;
  } else {
    container.innerHTML = `
      <table class="admin-table">
        <thead>
          <tr>
            <th>الوقت</th>
            <th>الحدث</th>
            <th>المنصّة</th>
            <th>نسخة التطبيق</th>
          </tr>
        </thead>
        <tbody>
          ${events.map(ev => `
            <tr>
              <td style="font-size:0.82rem; color:var(--text-dim);">${new Date(ev.created_at).toLocaleString('ar-EG')}</td>
              <td>${escapeHtml(analyticsEventLabel(ev.event_name))}</td>
              <td>${escapeHtml(ev.platform || '')}</td>
              <td>${escapeHtml(ev.app_version || '—')}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  renderAnalyticsUserLogPagination(pagination);
}

function renderAnalyticsUserLogPagination(pagination) {
  const el = document.getElementById('analyticsUserLogPagination');
  if (!el) return;

  if (!pagination || pagination.totalPages <= 1) {
    el.style.display = 'none';
    el.innerHTML = '';
    return;
  }

  const prevCall = analyticsSelectedIsDevice
    ? `fetchAnalyticsDeviceLog(${pagination.page - 1})`
    : `fetchAnalyticsUserLog(${pagination.page - 1})`;
  const nextCall = analyticsSelectedIsDevice
    ? `fetchAnalyticsDeviceLog(${pagination.page + 1})`
    : `fetchAnalyticsUserLog(${pagination.page + 1})`;

  el.style.display = 'flex';
  el.innerHTML = `
    <button type="button" class="admin-btn-ghost" ${pagination.page <= 1 ? 'disabled' : ''} onclick="${prevCall}">
      <i class="fa-solid fa-arrow-right"></i> السابق
    </button>
    <span style="color:var(--text-dim); font-size:0.85rem;">صفحة ${pagination.page} من ${pagination.totalPages}</span>
    <button type="button" class="admin-btn-ghost" ${pagination.page >= pagination.totalPages ? 'disabled' : ''} onclick="${nextCall}">
      التالي <i class="fa-solid fa-arrow-left"></i>
    </button>
  `;
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>"']/g, function(m) {
    return {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#039;'
    }[m];
  });
}

// 12. Platform Settings (stories 36, 37)
async function fetchAdminSettings() {
  const notice = document.getElementById('settingsNotice');
  const input = document.getElementById('settingSupportWhatsapp');
  if (!input) return;

  try {
    const res = await adminFetch('/api/admin/settings');
    const data = await res.json();
    if (data.success && data.settings) {
      input.value = data.settings.support_whatsapp_number || '';
      applyProvidersDisplayToForm(data.settings.providers_display);
      applyHomeWelcomeToForm(data.settings);
      renderDefaultAudioSetting(data.settings.default_event_audio_url);
      applyLiveSettingsToForm(data.settings);
      renderLiveCardPreview();
      if (notice) notice.style.display = 'none';
    } else if (!data.success) {
      if (notice) {
        notice.style.display = 'block';
        notice.textContent = data.message || 'تعذر تحميل الإعدادات';
      }
    }
  } catch (e) {
    console.error('Fetch admin settings error:', e);
  }

  await refreshLiveStatusStrip();
}

/**
 * شكل عرض مزوّدي «خدمات الأعراس» (تذكرة #158). الخادم هو من يحسم الغياب
 * والقيمة غير المعروفة (`compact`)، فهذا العرض لا يكرّر الافتراض: يعرض ما
 * وصل حرفياً. قيمة غائبة (استجابة بلا المفتاح) تترك المنتقي على حاله.
 */
function applyProvidersDisplayToForm(value) {
  const select = document.getElementById('settingProvidersDisplay');
  if (!select || !value) return;
  select.value = value;
}

/**
 * رسالة الترحيب في الرئيسية: الخادم يعيد القيم **الفعّالة** كما يراها الزائر —
 * الافتراضية ما دام لا صفّ محفوظ، وفارغةً حين أخفاها الأدمن. فما يُعرض هنا هو
 * ما سيراه القارئ، وحفظُ نموذج آخر لا يُخفي البطاقة بلا قصد. وقيمة غائبة
 * (استجابة بلا المفتاح) تترك الحقل على حاله، كما يفعل منتقي الشكل فوقها.
 */
function applyHomeWelcomeToForm(settingsObj) {
  if (!settingsObj) return;
  const titleInput = document.getElementById('settingHomeWelcomeTitle');
  const messageInput = document.getElementById('settingHomeWelcomeMessage');
  if (titleInput && typeof settingsObj.home_welcome_title === 'string') {
    titleInput.value = settingsObj.home_welcome_title;
  }
  if (messageInput && typeof settingsObj.home_welcome_message === 'string') {
    messageInput.value = settingsObj.home_welcome_message;
  }
}

async function handleSaveSettings(e) {
  e.preventDefault();
  const notice = document.getElementById('settingsNotice');
  const input = document.getElementById('settingSupportWhatsapp');
  const btn = document.getElementById('saveSettingsBtn');
  if (!input) return;

  const value = input.value.trim();
  const displaySelect = document.getElementById('settingProvidersDisplay');
  const body = { support_whatsapp_number: value };
  // يُرسل مع الرقم في طلب واحد: المفتاح غائب عن الجسم يعني «لا تلمسه»،
  // وهذا نموذج حفظ واحد يجب أن يحفظ ما يُعرض فيه.
  if (displaySelect) body.providers_display = displaySelect.value;

  // ورسالة الترحيب كذلك — والفراغ هنا معناه «أخفِ البطاقة» لا «لا تلمسها»،
  // وهو ما يعرضه عنوان الحقل نفسه ويترجمه الخادم إلى `home_welcome: null`.
  const welcomeTitle = document.getElementById('settingHomeWelcomeTitle');
  const welcomeMessage = document.getElementById('settingHomeWelcomeMessage');
  if (welcomeTitle) body.home_welcome_title = welcomeTitle.value.trim();
  if (welcomeMessage) body.home_welcome_message = welcomeMessage.value.trim();

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري الحفظ...';
  }

  try {
    const res = await adminFetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await res.json();

    if (data.success) {
      if (data.settings) {
        input.value = data.settings.support_whatsapp_number || '';
        applyProvidersDisplayToForm(data.settings.providers_display);
        applyHomeWelcomeToForm(data.settings);
      }
      if (notice) {
        notice.style.display = 'none';
      }
      showAdminNotice(data.message || 'تم حفظ الإعدادات بنجاح', 'نجاح');
    } else {
      if (notice) {
        notice.style.display = 'block';
        notice.textContent = data.message || 'فشل حفظ الإعدادات';
      }
      showAdminNotice(data.message || 'فشل حفظ الإعدادات', 'خطأ في الحفظ');
    }
  } catch (err) {
    showAdminNotice('تعذر الاتصال بالخادم', 'خطأ');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-check"></i> حفظ الإعدادات';
    }
  }
}

async function handleClearSupportNumber() {
  const input = document.getElementById('settingSupportWhatsapp');
  if (input) input.value = '';

  const btn = document.getElementById('clearSupportWhatsappBtn');
  if (btn) btn.disabled = true;

  try {
    const res = await adminFetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ support_whatsapp_number: '' })
    });
    const data = await res.json();
    if (data.success) {
      if (data.settings && input) {
        input.value = data.settings.support_whatsapp_number || '';
      }
      const notice = document.getElementById('settingsNotice');
      if (notice) notice.style.display = 'none';
      showAdminNotice('تم حذف رقم الدعم الفني وتعطيله بنجاح', 'تم الحذف');
    } else {
      showAdminNotice(data.message || 'فشل حذف رقم الدعم', 'خطأ');
    }
  } catch (e) {
    showAdminNotice('تعذر الاتصال بالخادم', 'خطأ');
  } finally {
    if (btn) btn.disabled = false;
  }
}

/**
 * المقطع الافتراضي للمناسبات — رابط مطلق من الخادم أو null. لا يُحفَظ عبر
 * PUT /api/admin/settings إطلاقاً (الخادم يرفض المفتاح هناك): رفعٌ بملف
 * (POST .../default-audio، حقل `audio`) وحذفٌ (DELETE) فقط.
 */
function renderDefaultAudioSetting(url) {
  const container = document.getElementById('defaultAudioCurrent');
  if (!container) return;
  container.innerHTML = url
    ? `<audio class="default-audio-player" controls preload="none" src="${escapeHtml(url)}"></audio>`
    : '<span class="default-audio-empty">لا يوجد مقطع افتراضي</span>';
  const deleteBtn = document.getElementById('deleteDefaultAudioBtn');
  if (deleteBtn) deleteBtn.disabled = !url;
}

async function handleUploadDefaultAudio() {
  const fileInput = document.getElementById('defaultAudioFile');
  const file = fileInput && fileInput.files && fileInput.files[0];
  if (!file) {
    showAdminNotice('اختر ملفاً صوتياً أولاً', 'تنبيه');
    return;
  }

  const btn = document.getElementById('uploadDefaultAudioBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري الرفع...';
  }

  // FormData بلا Content-Type يدوي — المتصفّح يضع الحدّ (boundary) بنفسه.
  const formData = new FormData();
  formData.append('audio', file);

  try {
    const res = await adminFetch('/api/admin/settings/default-audio', { method: 'POST', body: formData });
    const data = await res.json();
    if (data.success) {
      renderDefaultAudioSetting(data.settings && data.settings.default_event_audio_url);
      fileInput.value = '';
      showAdminNotice(data.message || 'تم رفع المقطع الافتراضي', 'نجاح');
    } else {
      showAdminNotice(data.message || 'تعذّر رفع المقطع', 'خطأ');
    }
  } catch (e) {
    showAdminNotice('تعذر الاتصال بالخادم', 'خطأ');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-upload"></i> رفع المقطع';
    }
  }
}

async function handleDeleteDefaultAudio() {
  if (!confirm('حذف المقطع الافتراضي؟ المناسبات التي لا مقطع خاص لها ستبقى بلا صوت.')) return;

  const btn = document.getElementById('deleteDefaultAudioBtn');
  if (btn) btn.disabled = true;

  try {
    const res = await adminFetch('/api/admin/settings/default-audio', { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      renderDefaultAudioSetting(data.settings && data.settings.default_event_audio_url);
      showAdminNotice(data.message || 'تم حذف المقطع الافتراضي', 'تم الحذف');
    } else {
      if (btn) btn.disabled = false;
      showAdminNotice(data.message || 'تعذّر حذف المقطع', 'خطأ');
    }
  } catch (e) {
    if (btn) btn.disabled = false;
    showAdminNotice('تعذر الاتصال بالخادم', 'خطأ');
  }
}

/**
 * البث المباشر (LIVE-03) — أول شاشة تُشغِّل الميزة فعلياً، بعد أن كانت المفاتيح
 * الأربعة (خطوة سابقة) قابلة للكتابة بـcurl فقط. الخادم (settings.service.js)
 * هو من يحسم التناسق (عنوان بلا موعد، أو العكس، أو الاثنان بلا أي رابط) —
 * هذه الطبقة تجمع الحقول الأربعة في نداء PUT واحد وتعرض رسالة الخادم كما هي.
 */

/** يملأ الحقول الأربعة من الشكل الذي يرجعه GET/PUT /api/admin/settings. */
function applyLiveSettingsToForm(settingsObj) {
  const profileInput = document.getElementById('settingLiveChannelUrl');
  const titleInput = document.getElementById('settingLiveTitle');
  const untilInput = document.getElementById('settingLiveUntil');
  const urlInput = document.getElementById('settingLiveStreamUrl');
  if (!profileInput || !titleInput || !untilInput || !urlInput) return;

  const until = (settingsObj && settingsObj.live_until) || '';
  // بثّ مضى موعده انتهى فعلاً: الخادم يُبقي صفّيه (موعد ماضٍ هو نفسه طريقة
  // إنهاء بثّ مبكراً) لكن اللوحة لا تعيدهما كأنهما بثّ الليلة. إعادة موعد
  // ميت إلى الحقل المخفي هي بالضبط كيف يُحفَظ موضوعٌ كُتب في اليوم التالي
  // بموعد الأمس: يقبله الخادم، ويقول «تم الحفظ»، ولا بثّ في أي مكان.
  const expired = Boolean(until) && !(new Date(until).getTime() > Date.now());

  profileInput.value = (settingsObj && settingsObj.live_channel_url) || '';
  titleInput.value = (expired ? '' : (settingsObj && settingsObj.live_title)) || '';
  untilInput.value = expired ? '' : until;
  urlInput.value = (settingsObj && settingsObj.live_stream_url) || '';
  renderLiveUntilPreview(untilInput.value);
}

/**
 * أزمنة جاهزة بدل حقل تاريخ حرّ — المالك يختار «كم سأبثّ» لا يكتب طابعاً
 * زمنياً بصيغة ISO، على نفس فكرة EXPIRY_PRESETS في stories.service.js
 * (مدد جاهزة كبيانات، لا حقل حر مكرَّر في كل مكان يحتاج هذه المشكلة نفسها).
 * «حتى منتصف الليل» يُحسَب بساعة ٢٤ اليوم — تفيض تلقائياً إلى ٠٠:٠٠ اليوم
 * التالي بتوقيت المتصفح المحلي.
 */
const LIVE_DURATION_PRESET_HOURS = { '1h': 1, '2h': 2, '4h': 4 };

function computeLiveDurationUntil(presetKey) {
  if (presetKey === 'midnight') {
    const d = new Date();
    d.setHours(24, 0, 0, 0);
    return d;
  }
  const hours = LIVE_DURATION_PRESET_HOURS[presetKey];
  if (!hours) return null;
  return new Date(Date.now() + hours * 60 * 60 * 1000);
}

function applyLiveDurationPreset(presetKey) {
  const until = computeLiveDurationUntil(presetKey);
  const input = document.getElementById('settingLiveUntil');
  if (!until || !input) return;
  input.value = until.toISOString();
  renderLiveUntilPreview(input.value);
}

function renderLiveUntilPreview(untilIso) {
  const hint = document.getElementById('liveUntilPreview');
  if (!hint) return;
  const d = untilIso ? new Date(untilIso) : null;
  hint.textContent = (d && !Number.isNaN(d.getTime()))
    ? `ينتهي البث عند ${d.toLocaleString('ar-EG')}`
    : 'لم يُحدَّد موعد انتهاء بعد';
}

/** ‏HH:MM المتبقّي حتى `untilIso` بساعة المتصفح — null إن كان الموعد قد مضى. */
function formatLiveRemaining(untilIso) {
  const remainingMs = new Date(untilIso).getTime() - Date.now();
  if (!(remainingMs > 0)) return null;
  const totalMinutes = Math.floor(remainingMs / 60000);
  const pad = n => String(n).padStart(2, '0');
  // أرقام هندية كبقية أرقام اللوحة — تحويل صريح لا عبر اللغة، فلا تتغيّر
  // النتيجة بتغيّر بيانات ICU في المتصفح.
  return `${pad(Math.floor(totalMinutes / 60))}:${pad(totalMinutes % 60)}`
    .replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

/**
 * ثلاث حالات فقط: بثّ نشِط (شارة + الموضوع + المتبقّي)، أو قناة محفوظة بلا
 * بثّ نشِط الآن (بثّ لم يُحفَظ أصلاً أو حُفظ وانتهى وقته — نفس الرسالة في
 * الحالتين)، أو لا شيء محفوظ إطلاقاً. النشاط يُحسَب هنا من `until` بساعة
 * المتصفح لا من `active` الذي أرجعه الخادم لحظة الطلب — فبثّ فُتحت لوحته قبل
 * دقائق من انتهائه لا يبقى يدّعي أنه لا يزال حيّاً. الموضوع يُدرَج نصّاً
 * (‏textContent) لا HTML — قادم من مدخل بشري بلا أي تعقيم على هذه الطبقة.
 */
function renderLiveStatusStrip(data) {
  const strip = document.getElementById('liveStatusStrip');
  const endBtn = document.getElementById('endLiveBtn');
  if (!strip) return;

  const live = data && data.live;
  const remaining = live ? formatLiveRemaining(live.until) : null;
  // مربوط بالمتبقّي لا بوجود الكائن: بثّ انتهى وقته تقرأ الشريحة عنه «لا
  // يوجد بث الآن»، فزرّ «إنهاء البث» المفعَّل بجانبها يعرض إنهاء ما لا وجود
  // له. صفّاه الميتان يُمسحان بحفظ الحقول الفارغة.
  if (endBtn) endBtn.disabled = !remaining;

  strip.innerHTML = '';
  if (live && remaining) {
    const badge = document.createElement('span');
    badge.className = 'live-badge-active';
    badge.innerHTML = '<i class="fa-solid fa-circle"></i> مباشر الآن';
    strip.appendChild(badge);

    const title = document.createElement('span');
    title.className = 'live-status-title';
    title.textContent = live.title;
    strip.appendChild(title);

    const rem = document.createElement('span');
    rem.className = 'live-status-remaining';
    rem.textContent = `يتبقّى ${remaining}`;
    strip.appendChild(rem);
  } else if (data && data.profile_url) {
    strip.textContent = 'لا يوجد بث الآن — القناة فقط';
  } else {
    strip.textContent = 'لم تُضبَط قناة البث بعد';
  }
}

/** ‏GET /api/live عام بلا مصادقة — apiFetch لا adminFetch (api.js). */
async function refreshLiveStatusStrip() {
  try {
    const res = await apiFetch('/api/live');
    const data = await res.json();
    if (data.success) {
      renderLiveStatusStrip(data);
      renderLiveEmbedHint(data);
    } else {
      showLiveStatusUnavailable();
    }
  } catch (e) {
    console.error('Fetch live status error:', e);
    showLiveStatusUnavailable();
  }
}

/**
 * نداء الحالة فشل — لا نُبقي «لم تُضبَط قناة البث بعد» معروضة: هي ادّعاء
 * جازم بأن لا قناة، وقد تكون مضبوطة ولم يصل الردّ فحسب.
 */
function showLiveStatusUnavailable() {
  const strip = document.getElementById('liveStatusStrip');
  if (strip) strip.textContent = 'تعذّر جلب حالة البث — حدّث الصفحة';
  renderLiveEmbedHint(null);
}

/**
 * التلميح تحت رابط البث — الخادم وحده يعرف أيّ رابط يُضمَّن (embed_url في
 * GET /api/live)، فلا تخمين هنا من شكل الرابط. embed_url لا يُحسَب إلا والبث
 * مضبوط (موضوع + موعد)؛ قبل ذلك نقول ذلك صراحة بدل ادّعاء أيّ من الجوابين.
 * `data` = null (فشل النداء) يُخفي التلميح.
 */
function renderLiveEmbedHint(data) {
  const hint = document.getElementById('liveEmbedHint');
  if (!hint) return;

  const streamInput = document.getElementById('settingLiveStreamUrl');
  const hasUrl = Boolean(data && (data.live_channel_url || data.profile_url))
    || Boolean(streamInput && streamInput.value.trim());

  let text = '';
  if (data && data.embed_url) {
    text = 'سيُعرض داخل التطبيق';
  } else if (data && data.live) {
    text = 'سيفتح خارج التطبيق';
  } else if (data && hasUrl) {
    text = 'يظهر هنا بعد ضبط موضوع البث ومدّته: هل سيُعرض داخل التطبيق أم سيفتح خارجه';
  }

  hint.textContent = text;
  hint.style.display = text ? 'block' : 'none';
}

async function handleSaveLiveSettings(e) {
  e.preventDefault();
  const notice = document.getElementById('settingsNotice');
  const btn = document.getElementById('saveLiveSettingsBtn');
  const profileInput = document.getElementById('settingLiveChannelUrl');
  const titleInput = document.getElementById('settingLiveTitle');
  const untilInput = document.getElementById('settingLiveUntil');
  const urlInput = document.getElementById('settingLiveStreamUrl');
  if (!profileInput || !titleInput || !untilInput || !urlInput) return;

  const body = {
    live_channel_url: profileInput.value.trim(),
    live_title: titleInput.value.trim(),
    live_until: untilInput.value,
    live_stream_url: urlInput.value.trim()
  };

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري الحفظ...';
  }

  try {
    const res = await adminFetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await res.json();

    if (data.success) {
      if (notice) notice.style.display = 'none';
      applyLiveSettingsToForm(data.settings);
      renderLiveCardPreview();
      renderLiveEpisodeSaveResult(data);
      await refreshLiveStatusStrip();
      if (data.live_episode) await fetchLiveEpisodes();
      showAdminNotice(data.message || 'تم حفظ إعدادات البث', 'نجاح');
    } else {
      if (notice) {
        notice.style.display = 'block';
        notice.textContent = data.message || 'فشل حفظ إعدادات البث';
      }
      showAdminNotice(data.message || 'فشل حفظ إعدادات البث', 'خطأ في الحفظ');
    }
  } catch (err) {
    showAdminNotice('تعذر الاتصال بالخادم', 'خطأ');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-check"></i> حفظ';
    }
  }
}

/*
 * كل بثّ يُحفظ أيضاً حلقةَ اليوم (ADR-0008) — حين يسمّي رابطه فيديو يوتيوب
 * واحداً. الخادم يقول أيّ الحالتين وقعت: `live_episode` (الحلقة المحفوظة،
 * ومعها صورة مشاركة اختيارية) أو `live_episode_notice` (رابط قناة لن يُحفظ
 * كحلقة — تنبيه بنصّ الخادم كما هو). لا هذا ولا ذاك → لا شيء يُعرض.
 */
let liveSavedEpisode = null;

function renderLiveEpisodeSaveResult(data) {
  const box = document.getElementById('liveEpisodeSaveResult');
  if (!box) return;
  liveSavedEpisode = (data && data.live_episode) || null;
  const notice = data && data.live_episode_notice;
  if (liveSavedEpisode) {
    box.innerHTML = `
      <p class="live-episode-save-note is-success"><i class="fa-solid fa-circle-check"></i> حُفظ البث كحلقة اليوم</p>
      <div id="liveSavedEpisodeShareImage"></div>
    `;
    box.style.display = 'block';
    renderEpisodeShareImageControl('liveSavedEpisodeShareImage', liveSavedEpisode);
  } else if (notice) {
    box.innerHTML = `<p class="live-episode-save-note is-warning"><i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(String(notice))}</p>`;
    box.style.display = 'block';
  } else {
    box.innerHTML = '';
    box.style.display = 'none';
  }
}

/*
 * صورة مشاركة الحلقة — اختيارية (قرار المالك): بلا صورة تُرسَم البطاقة من
 * العنوان وحده. تُرفع من المتصفح إلى Cloudinary مباشرةً بتوقيع من الخادم، ثم
 * تُسجَّل عندنا بعد تحقّقه منها. العنصر نفسه يُرسم في مكانين (نتيجة حفظ البث،
 * ونموذج الحلقة) ويُحدَّث في كليهما معاً.
 */
function renderEpisodeShareImageControl(containerId, episode) {
  const box = document.getElementById(containerId);
  if (!box) return;
  if (!episode || !episode.id) {
    box.innerHTML = '';
    box.style.display = 'none';
    return;
  }
  const id = Number(episode.id);
  const image = episode.share_image_url ? String(episode.share_image_url) : '';
  box.innerHTML = `
    <div class="share-image-control" data-episode-id="${id}">
      <label>صورة المشاركة (اختيارية)</label>
      ${image
        ? `<img class="share-image-preview" src="${escapeHtml(image)}" alt="صورة مشاركة الحلقة">`
        : '<span class="hint-text">بلا صورة تُرسَم بطاقة المشاركة من عنوان الحلقة تلقائياً.</span>'}
      <div class="share-image-actions">
        <label class="admin-btn-ghost share-image-pick">
          <i class="fa-solid fa-image"></i> ${image ? 'استبدال الصورة' : 'اختيار صورة'}
          <input type="file" accept="image/jpeg,image/png,image/webp,image/heic" hidden onchange="handleEpisodeShareImagePick(${id}, this)">
        </label>
        ${image ? `<button type="button" class="btn-reject" onclick="handleRemoveEpisodeShareImage(${id})"><i class="fa-solid fa-trash"></i> إزالة الصورة</button>` : ''}
      </div>
      <span class="hint-text share-image-status" role="status"></span>
    </div>
  `;
  box.style.display = 'block';
}

function setEpisodeShareImageStatus(id, text, busy) {
  document.querySelectorAll(`.share-image-control[data-episode-id="${Number(id)}"]`).forEach(control => {
    const status = control.querySelector('.share-image-status');
    if (status) status.textContent = text || '';
    control.querySelectorAll('input, button').forEach(el => { el.disabled = Boolean(busy); });
  });
}

/** حلقة أعادها الخادم بعد تغيير صورتها — تُحدَّث في القائمة وفي كل مكان تُعرض فيه. */
function applyLiveEpisodeUpdate(episode) {
  if (!episode || !episode.id) return;
  const index = allLiveEpisodes.findIndex(ep => ep.id === episode.id);
  if (index >= 0) allLiveEpisodes[index] = { ...allLiveEpisodes[index], ...episode };
  renderLiveEpisodesList();
  if (editingLiveEpisode && editingLiveEpisode.id === episode.id) {
    editingLiveEpisode = { ...editingLiveEpisode, ...episode };
    renderEpisodeShareImageControl('liveEpisodeShareImage', editingLiveEpisode);
  }
  if (liveSavedEpisode && liveSavedEpisode.id === episode.id) {
    liveSavedEpisode = { ...liveSavedEpisode, ...episode };
    renderEpisodeShareImageControl('liveSavedEpisodeShareImage', liveSavedEpisode);
  }
}

async function handleEpisodeShareImagePick(id, input) {
  const file = input && input.files && input.files[0];
  if (!file) return;
  setEpisodeShareImageStatus(id, 'جارٍ رفع الصورة…', true);
  try {
    const sigRes = await adminFetch(`/api/admin/live/episodes/${Number(id)}/share-image/signature`, { method: 'POST' });
    const sig = await sigRes.json();
    if (!sig.success) throw new Error(sig.message || 'تعذّر تجهيز رفع الصورة');

    const uploaded = await uploadToCloudinary(sig.upload, file);

    const res = await adminFetch(`/api/admin/live/episodes/${Number(id)}/share-image`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ public_id: uploaded.public_id, version: uploaded.version, signature: uploaded.signature })
    });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّر حفظ صورة المشاركة');

    applyLiveEpisodeUpdate(data.episode);
    showAdminNotice(data.message || 'تم حفظ صورة المشاركة', 'نجاح');
  } catch (err) {
    const message = arabicErrorMessage(err, 'تعذّر رفع الصورة — تحقّق من الاتصال');
    setEpisodeShareImageStatus(id, message, false);
    showAdminNotice(message, 'خطأ في الرفع');
  }
}

async function handleRemoveEpisodeShareImage(id) {
  if (!confirm('إزالة صورة المشاركة؟ ستعود بطاقة المشاركة المولَّدة من العنوان.')) return;
  setEpisodeShareImageStatus(id, 'جارٍ الإزالة…', true);
  try {
    const res = await adminFetch(`/api/admin/live/episodes/${Number(id)}/share-image`, { method: 'DELETE' });
    const data = await res.json();
    if (!data.success) throw new Error(data.message || 'تعذّرت إزالة الصورة');
    applyLiveEpisodeUpdate(data.episode);
    showAdminNotice(data.message || 'تمت إزالة صورة المشاركة', 'تم');
  } catch (err) {
    const message = arabicErrorMessage(err, 'تعذر الاتصال بالخادم');
    setEpisodeShareImageStatus(id, message, false);
    showAdminNotice(message, 'خطأ');
  }
}

async function copyLiveEpisodeShareUrl(id) {
  const episode = allLiveEpisodes.find(ep => ep.id === id);
  const url = episode && episode.share_url;
  if (!url) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      showAdminNotice(`تم نسخ رابط الحلقة: ${url}`, 'تم النسخ');
      return;
    } catch (e) {
      // يتابع إلى عرض الرابط للنسخ اليدوي
    }
  }
  showAdminNotice(`تعذّر النسخ التلقائي — انسخ الرابط يدوياً: ${url}`, 'انسخ يدوياً');
}

/**
 * يمسح `live_title` و`live_until` معاً بنداء PUT واحد — مسح
 * أحدهما فقط يرفضه الخادم (assertLiveConsistency)، وهذا بالضبط السبب: لا
 * حالة وسيطة يمكن أن تصل هنا.
 */
async function handleEndLive() {
  if (!confirm('إنهاء البث الآن؟ سيختفي الموضوع من صفحة المشاركة والغلاف فوراً.')) return;

  const btn = document.getElementById('endLiveBtn');
  if (btn) btn.disabled = true;

  try {
    const res = await adminFetch('/api/admin/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ live_title: '', live_until: '' })
    });
    const data = await res.json();
    if (data.success) {
      applyLiveSettingsToForm(data.settings);
      renderLiveCardPreview();
      await refreshLiveStatusStrip();
      showAdminNotice('تم إنهاء البث', 'تم الإنهاء');
    } else {
      showAdminNotice(data.message || 'تعذّر إنهاء البث', 'خطأ');
      if (btn) btn.disabled = false;
    }
  } catch (e) {
    showAdminNotice('تعذر الاتصال بالخادم', 'خطأ');
    if (btn) btn.disabled = false;
  }
}

/**
 * أصل رابط المشاركة — نفس الأصل افتراضياً (config.js: كل نشر حقيقي يجلس
 * الخادم والواجهة خلف دومين واحد)، أو أصل `apiBase` إن كان مضبوطاً رابطاً
 * مطلقاً. دالة واحدة يستهلكها زر النسخ ومعاينة الغلاف معاً فلا يمكن أن
 * يشيرا إلى مكانين مختلفين.
 */
function getLiveShareUrl() {
  const apiBase = (window.NEGEV_CONFIG && window.NEGEV_CONFIG.apiBase) || '';
  const origin = /^https?:\/\//i.test(apiBase) ? apiBase.replace(/\/+$/, '') : window.location.origin;
  return `${origin}/live`;
}

/** يُعاد تحميلها بعد كل حفظ ناجح — الغلاف يتغيّر مع الموضوع (؟t= لكسر ذاكرة المتصفح). */
function renderLiveCardPreview() {
  const img = document.getElementById('liveCardPreview');
  if (!img) return;
  img.onerror = () => { img.style.display = 'none'; };
  img.onload = () => { img.style.display = ''; };
  img.src = `${getLiveShareUrl()}/card.jpg?t=${Date.now()}`;
}

/**
 * الزر الأهم في هذه البطاقة — يُستعمَل كل مرّة. navigator.clipboard يحتاج
 * سياقاً آمناً قد لا يتوفّر عند فتح اللوحة من الجوال، فالبديل تحديد نص حقل
 * جاهز للنسخ اليدوي — لا زر ميت بلا تفسير في أي من الحالتين.
 */
async function handleCopyLiveLink() {
  const url = getLiveShareUrl();
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      showAdminNotice(`تم نسخ رابط البث: ${url}`, 'تم النسخ');
      return;
    } catch (e) {
      // يتابع إلى بديل التحديد اليدوي أدناه
    }
  }
  const fallback = document.getElementById('liveShareLinkFallback');
  if (fallback) {
    fallback.value = url;
    fallback.style.display = 'block';
    fallback.focus();
    fallback.select();
  }
  showAdminNotice(`تعذّر النسخ التلقائي — الرابط محدَّد في الحقل تحت الزر، انسخه يدوياً: ${url}`, 'انسخ يدوياً');
}

/*
 * حلقات البث — حلقة واحدة لكل يوم بتوقيت القدس. الخادم يحسم كل قيد
 * (زوج السؤال/الخيارات، ٢–٤ خيارات، القفل بعد أول صوت) ويُعرض ردّه كما هو؛
 * اللوحة تمنع فقط ما تعرف مسبقاً أنه سيُرفض: خيار خامس، أو أقلّ من خيارين
 * ظاهرين، أو تغيير خيارات حلقة صُوِّت عليها.
 */
const LIVE_EPISODE_MIN_OPTIONS = 2;
const LIVE_EPISODE_MAX_OPTIONS = 4;
let allLiveEpisodes = [];
let editingLiveEpisode = null; // الحلقة المحمَّلة في النموذج، أو null لحلقة جديدة

/** ‏YYYY-MM-DD اليوم بتوقيت القدس — نفس «اليوم» الذي يحسبه الخادم، لا يوم المتصفح. */
function getJerusalemToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
}

async function fetchLiveEpisodes() {
  const container = document.getElementById('liveEpisodesList');
  if (!container) return;
  try {
    const res = await adminFetch('/api/admin/live/episodes');
    const data = await res.json();
    if (data.success) {
      allLiveEpisodes = Array.isArray(data.episodes) ? data.episodes : [];
      renderLiveEpisodesList();
      // أول تحميل: نموذج فارغ بتاريخ اليوم — ولو لليوم حلقة محفوظة تُفتح هي.
      const dateInput = document.getElementById('liveEpisodeDate');
      if (dateInput && !dateInput.value) resetLiveEpisodeForm();
    } else {
      container.innerHTML = `<div class="empty-state" style="padding: 24px; text-align: center; color: var(--text-dim);"><p>${escapeHtml(data.message || 'تعذّر تحميل الحلقات')}</p></div>`;
    }
  } catch (e) {
    console.error('Fetch live episodes error:', e);
  }
}

function renderLiveEpisodesList() {
  const container = document.getElementById('liveEpisodesList');
  if (!container) return;

  if (!allLiveEpisodes.length) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 40px; text-align: center; color: var(--text-dim);">
        <i class="fa-solid fa-folder-open" style="font-size: 2.2rem; color: var(--gold-main); margin-bottom: 10px;"></i>
        <p>لا توجد حلقات بعد</p>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>التاريخ</th>
          <th>الموضوع</th>
          <th>سؤال الاستفتاء</th>
          <th>الأصوات</th>
          <th>الفيديو والمشاركة</th>
          <th>الإجراء</th>
        </tr>
      </thead>
      <tbody>
        ${allLiveEpisodes.map(ep => `
          <tr>
            <td><strong>${escapeHtml(ep.date)}</strong></td>
            <td>${escapeHtml(ep.topic || '—')}</td>
            <td>${escapeHtml(ep.poll_question || 'بلا استفتاء')}</td>
            <td>${Number(ep.vote_count) || 0}</td>
            <td>
              <div class="live-episode-share-cell">
                <span class="status-tag ${ep.video_url ? 'approved' : 'pending'}">${ep.video_url ? 'فيها فيديو' : 'بلا فيديو'}</span>
                ${ep.share_image_url ? `<img class="live-episode-thumb" src="${escapeHtml(String(ep.share_image_url))}" alt="صورة المشاركة" loading="lazy">` : ''}
                ${ep.share_url ? `
                  <a class="btn-delete live-episode-link" href="${escapeHtml(String(ep.share_url))}" target="_blank" rel="noopener" title="فتح صفحة الحلقة"><i class="fa-solid fa-arrow-up-right-from-square"></i></a>
                  <button type="button" class="btn-delete" onclick="copyLiveEpisodeShareUrl(${Number(ep.id)})" title="نسخ رابط الحلقة"><i class="fa-solid fa-copy"></i></button>
                ` : ''}
              </div>
            </td>
            <td style="white-space:nowrap;">
              <button class="btn-approve" style="flex:none; padding:8px 12px;" onclick="editLiveEpisode(${Number(ep.id)})"><i class="fa-solid fa-pen"></i> تعديل</button>
              <button class="btn-delete" onclick="handleDeleteLiveEpisode(${Number(ep.id)})" title="حذف">
                <i class="fa-solid fa-trash"></i>
              </button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

/** قيم حقول الخيارات الظاهرة الآن، بترتيبها. */
function readLiveEpisodeOptionValues() {
  return [...document.querySelectorAll('#liveEpisodeOptions .live-episode-option-row input')].map(input => input.value);
}

/**
 * يرسم حقول الخيارات من `values` (يُكمَّل إلى الحدّ الأدنى بحقول فارغة) —
 * مقفولة كلها، بلا إضافة ولا حذف، حين `locked`.
 */
function renderLiveEpisodeOptions(values, locked) {
  const container = document.getElementById('liveEpisodeOptions');
  if (!container) return;

  const list = values.slice(0, LIVE_EPISODE_MAX_OPTIONS);
  while (list.length < LIVE_EPISODE_MIN_OPTIONS) list.push('');

  container.innerHTML = '';
  list.forEach((value, index) => {
    const row = document.createElement('div');
    row.className = 'live-episode-option-row';

    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 100;
    input.placeholder = `الخيار ${index + 1}`;
    input.value = value;
    input.disabled = locked;
    row.appendChild(input);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn-delete';
    removeBtn.title = 'حذف الخيار';
    removeBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    removeBtn.disabled = locked || list.length <= LIVE_EPISODE_MIN_OPTIONS;
    removeBtn.onclick = () => removeLiveEpisodeOption(index);
    row.appendChild(removeBtn);

    container.appendChild(row);
  });

  const addBtn = document.getElementById('addLiveEpisodeOptionBtn');
  if (addBtn) addBtn.disabled = locked || list.length >= LIVE_EPISODE_MAX_OPTIONS;

  const note = document.getElementById('liveEpisodeOptionsLockedNote');
  if (note) note.style.display = locked ? 'block' : 'none';
}

function isLiveEpisodeOptionsLocked() {
  return Boolean(editingLiveEpisode && Number(editingLiveEpisode.vote_count) > 0);
}

function addLiveEpisodeOption() {
  if (isLiveEpisodeOptionsLocked()) return;
  const values = readLiveEpisodeOptionValues();
  if (values.length >= LIVE_EPISODE_MAX_OPTIONS) return;
  values.push('');
  renderLiveEpisodeOptions(values, false);
}

function removeLiveEpisodeOption(index) {
  if (isLiveEpisodeOptionsLocked()) return;
  const values = readLiveEpisodeOptionValues();
  if (values.length <= LIVE_EPISODE_MIN_OPTIONS) return;
  values.splice(index, 1);
  renderLiveEpisodeOptions(values, false);
}

/** يملأ النموذج من حلقة محفوظة (تعديل) أو يفرّغه لحلقة جديدة في `date`. */
function fillLiveEpisodeForm(episode, date) {
  editingLiveEpisode = episode || null;
  const setValue = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.value = value || '';
  };
  setValue('liveEpisodeDate', episode ? episode.date : date);
  setValue('liveEpisodeTopic', episode && episode.topic);
  setValue('liveEpisodeVideoUrl', episode && episode.video_url);
  setValue('liveEpisodeQuestion', episode && episode.episode_question);
  setValue('liveEpisodePollQuestion', episode && episode.poll_question);
  renderLiveEpisodeOptions((episode && episode.poll_options) || [], isLiveEpisodeOptionsLocked());
  renderEpisodeShareImageControl('liveEpisodeShareImage', editingLiveEpisode);

  const title = document.getElementById('liveEpisodeFormTitle');
  if (title) title.textContent = episode ? `تعديل حلقة ${episode.date}` : 'حلقة جديدة';
}

function resetLiveEpisodeForm() {
  const today = getJerusalemToday();
  fillLiveEpisodeForm(allLiveEpisodes.find(ep => ep.date === today) || null, today);
}

function editLiveEpisode(id) {
  const episode = allLiveEpisodes.find(ep => ep.id === id);
  if (!episode) return;
  fillLiveEpisodeForm(episode);
  const form = document.getElementById('liveEpisodeForm');
  if (form) form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/**
 * الحفظ استبدال كامل لحلقة اليوم المختار — فاختيار يوم له حلقة يفتحها بدل
 * أن يُكتَب فوقها نموذجٌ فارغ بصمت. يوم بلا حلقة يُبقي ما كُتب وينزع قفل
 * الخيارات (لا أصوات على حلقة لم تُحفَظ بعد).
 */
function handleLiveEpisodeDateChange() {
  const dateInput = document.getElementById('liveEpisodeDate');
  if (!dateInput) return;
  const existing = allLiveEpisodes.find(ep => ep.date === dateInput.value);
  if (existing) {
    fillLiveEpisodeForm(existing);
    return;
  }
  const wasLocked = isLiveEpisodeOptionsLocked();
  editingLiveEpisode = null;
  renderEpisodeShareImageControl('liveEpisodeShareImage', null);
  const title = document.getElementById('liveEpisodeFormTitle');
  if (title) title.textContent = 'حلقة جديدة';
  if (wasLocked) renderLiveEpisodeOptions(readLiveEpisodeOptionValues(), false);
}

async function handleSaveLiveEpisode(e) {
  e.preventDefault();
  const date = (document.getElementById('liveEpisodeDate') || {}).value || '';
  if (!date) {
    showAdminNotice('اختر تاريخ الحلقة', 'تنبيه');
    return;
  }

  const pollQuestion = document.getElementById('liveEpisodePollQuestion').value.trim();
  const options = readLiveEpisodeOptionValues().map(v => v.trim()).filter(Boolean);
  // سؤال فارغ وكل الخيارات فارغة = حلقة بلا استفتاء. غير ذلك يُرسَل كما هو
  // ويحسمه الخادم (سؤال بلا خيارات أو العكس يُرفض برسالته).
  const body = {
    topic: document.getElementById('liveEpisodeTopic').value.trim(),
    episode_question: document.getElementById('liveEpisodeQuestion').value.trim(),
    poll_question: pollQuestion,
    poll_options: options
  };
  // رابط الفيديو يُرسَل فقط إن غيّره المشرف (حقل مُفرَغ تغييرٌ يمسحه): بثٌّ
  // سجّل الحلقة بعد فتح النموذج لا يُمحى بحفظ الموضوع — الخادم يُبقي الرابط
  // المحفوظ حين يغيب الحقل (ADR-0008).
  const videoUrl = document.getElementById('liveEpisodeVideoUrl').value.trim();
  if (videoUrl !== ((editingLiveEpisode && editingLiveEpisode.video_url) || '')) body.video_url = videoUrl;

  const btn = document.getElementById('saveLiveEpisodeBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> جاري الحفظ...';
  }

  try {
    const res = await adminFetch(`/api/admin/live/episodes/${encodeURIComponent(date)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (data.success) {
      await fetchLiveEpisodes();
      const saved = data.episode || allLiveEpisodes.find(ep => ep.date === date) || null;
      fillLiveEpisodeForm(saved, date);
      showAdminNotice(data.message || 'تم حفظ الحلقة', 'نجاح');
    } else {
      showAdminNotice(data.message || 'تعذّر حفظ الحلقة', 'خطأ في الحفظ');
    }
  } catch (err) {
    showAdminNotice('تعذر الاتصال بالخادم', 'خطأ');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<i class="fa-solid fa-check"></i> حفظ الحلقة';
    }
  }
}

async function handleDeleteLiveEpisode(id) {
  const episode = allLiveEpisodes.find(ep => ep.id === id);
  const label = episode ? episode.date : '';
  if (!confirm(`حذف حلقة ${label}؟ ستُحذف معها أصوات استفتائها.`)) return;

  try {
    const res = await adminFetch(`/api/admin/live/episodes/${Number(id)}`, { method: 'DELETE' });
    const data = await res.json();
    if (data.success) {
      const wasEditing = Boolean(editingLiveEpisode && editingLiveEpisode.id === id);
      await fetchLiveEpisodes();
      if (wasEditing) resetLiveEpisodeForm();
      showAdminNotice(data.message || 'تم حذف الحلقة', 'تم الحذف');
    } else {
      showAdminNotice(data.message || 'تعذّر حذف الحلقة', 'خطأ');
    }
  } catch (e) {
    showAdminNotice('تعذر الاتصال بالخادم', 'خطأ');
  }
}

// ======================================================================
// «الأشخاص» — دمج الاسم الواحد في صفّين (ADR-0011، تذكرة #107)
// ======================================================================

/** الصفّ المختار للتخلّص منه؛ يُملأ بنقرة، ويُصفَّر بعد كل دمج. */
let adminPeopleFrom = null;
let adminPeopleSearchTimer = null;

function handleAdminPeopleSearch() {
  clearTimeout(adminPeopleSearchTimer);
  adminPeopleSearchTimer = setTimeout(loadAdminPeople, 320);
}

async function loadAdminPeople() {
  const box = document.getElementById('adminPeopleList');
  if (!box) return;
  box.innerHTML = '<p class="admin-empty">جاري التحميل...</p>';
  try {
    const query = (document.getElementById('adminPeopleSearch') || {}).value || '';
    const res = await adminFetch(`/api/admin/people?q=${encodeURIComponent(query.trim())}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || 'تعذّر تحميل الأشخاص');
    const people = Array.isArray(data.people) ? data.people : [];
    if (!people.length) {
      box.innerHTML = '<p class="admin-empty">لا أشخاص بهذا الاسم</p>';
      return;
    }
    box.innerHTML = people.map(person => {
      const isSource = adminPeopleFrom === person.id;
      // اقتراحات قراءة فقط من الخادم (تذكرة #107): زرّ لكل اسم مشابه يختاره
      // مصدراً للدمج. لا شيء هنا يدمج تلقائياً — الاختيار يبقى بيد السوبر أدمن.
      const similar = Array.isArray(person.similar) ? person.similar : [];
      const similarLine = similar.length
        ? `<div class="admin-person-similar">تشبه: ${similar.map(candidate =>
            `<button type="button" class="admin-person-similar-btn" onclick="selectPeopleMergeSource(${Number(candidate.id)})">${escapeHtml(candidate.name)} (${Number(candidate.photos_count) || 0} صورة)</button>`
          ).join('، ')}</div>`
        : '';
      return `
        <div class="admin-person-row${isSource ? ' is-source' : ''}">
          <span class="admin-person-name">${escapeHtml(person.name)}</span>
          <span class="admin-person-counts">${Number(person.photos_count) || 0} صورة · ${Number(person.honorees_count) || 0} مناسبة · ${Number(person.users_count) || 0} حساب</span>
          <span class="admin-person-actions">
            ${isSource
              ? '<em>مختار للدمج</em>'
              : `<button type="button" class="admin-person-btn" onclick="selectPeopleMergeSource(${Number(person.id)})">اختر للدمج</button>`}
            ${adminPeopleFrom !== null && !isSource
              ? `<button type="button" class="admin-person-btn primary" onclick="mergePeopleInto(${Number(person.id)})">دمج هنا</button>`
              : ''}
          </span>
          ${similarLine}
        </div>
      `;
    }).join('');
  } catch (error) {
    box.innerHTML = `<p class="admin-empty">${escapeHtml(error.message || 'تعذّر تحميل الأشخاص')}</p>`;
  }
}

function selectPeopleMergeSource(id) {
  adminPeopleFrom = Number(id) || null;
  loadAdminPeople();
}

/** يدمج الصفّ المختار في `targetId` — الباقي هو الصفّ الذي يُضغط عليه. */
async function mergePeopleInto(targetId) {
  if (adminPeopleFrom === null || adminPeopleFrom === Number(targetId)) return;
  const ok = confirm('دمج الشخص المختار في هذا؟ تنتقل وسومه ومناسباته وحساباته إليه، ويُحذف الصفّ الآخر نهائياً.');
  if (!ok) return;
  try {
    const res = await adminFetch(`/api/admin/people/${Number(targetId)}/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from_id: adminPeopleFrom })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || 'تعذّر الدمج');
    adminPeopleFrom = null;
    showAdminNotice(data.message || 'تم الدمج', 'نجاح');
    loadAdminPeople();
  } catch (error) {
    showAdminNotice(error.message || 'تعذّر الدمج', 'خطأ');
  }
}

// ======================================================================
// دواوين العائلات في لوحة الإدارة
// ======================================================================

let adminDiwansCache = [];
let adminDiwansSearchTimer = null;
let editingDiwanId = null;

function initAdminDiwansTab() {
  const filter = document.getElementById('adminDiwansTownFilter');
  if (filter && filter.options.length <= 1) {
    const current = filter.value;
    filter.innerHTML = [
      '<option value="">كل البلدات</option>',
      ...(TOWNS || []).map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`)
    ].join('');
    if (current) filter.value = current;
  }
  loadAdminDiwans();
}

function debounceAdminDiwansSearch() {
  clearTimeout(adminDiwansSearchTimer);
  adminDiwansSearchTimer = setTimeout(loadAdminDiwans, 260);
}

async function loadAdminDiwans() {
  const box = document.getElementById('adminDiwansList');
  if (!box) return;
  box.innerHTML = '<p class="admin-empty">جاري تحميل الدواوين...</p>';
  try {
    const search = (document.getElementById('adminDiwansSearch')?.value || '').trim();
    const town = document.getElementById('adminDiwansTownFilter')?.value || '';
    const qs = new URLSearchParams({ limit: '100' });
    if (search) qs.set('search', search);
    if (town) qs.set('town', town);

    const res = await adminFetch(`/api/admin/diwans?${qs.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || 'تعذّر تحميل الدواوين');
    adminDiwansCache = Array.isArray(data.diwans) ? data.diwans : [];
    if (!adminDiwansCache.length) {
      box.innerHTML = '<p class="admin-empty">لا توجد دواوين مطابقة.</p>';
      return;
    }

    box.innerHTML = adminDiwansCache.map(d => `
      <div class="admin-diwan-row${d.is_active ? '' : ' is-inactive'}">
        <div class="admin-diwan-info">
          <div class="admin-diwan-name">${escapeHtml(d.name)}</div>
          <div class="admin-diwan-meta">
            ${d.town ? `📍 ${escapeHtml(d.town)} · ` : ''}المفتاح: <code>${escapeHtml(d.family_key)}</code>
            ${d.manager ? ` · المسؤول: ${escapeHtml(d.manager.full_name || '')} (${escapeHtml(d.manager.phone_number || '')})` : ''}
          </div>
          <div class="admin-diwan-badges">
            ${d.is_featured ? '<span class="admin-diwan-badge is-gold">★ مميّز</span>' : ''}
            ${!d.is_active ? '<span class="admin-diwan-badge">مخفي</span>' : ''}
            <span class="admin-diwan-badge">${d.is_auto ? 'تلقائي' : 'يدوي'}</span>
            <span class="admin-diwan-badge">📅 ${Number(d.events_count || 0)} مناسبة</span>
            <span class="admin-diwan-badge">👥 ${Number(d.followers_count || 0)} متابع</span>
            <span class="admin-diwan-badge">📢 ${Number(d.notices_count || 0)} تنويه</span>
          </div>
        </div>
        <button type="button" class="admin-btn-primary" onclick="openDiwanAdminModal(${d.id})">إدارة</button>
      </div>
    `).join('');
  } catch (err) {
    box.innerHTML = `<p class="admin-empty">${escapeHtml(err.message || 'تعذّر تحميل الدواوين')}</p>`;
  }
}

async function openDiwanAdminModal(diwanId) {
  editingDiwanId = diwanId || null;
  const modal = document.getElementById('diwanAdminModal');
  if (!modal) return;

  const townSelect = document.getElementById('diwanFormTown');
  if (townSelect) {
    townSelect.innerHTML = [
      '<option value="">— غير محددة —</option>',
      ...(TOWNS || []).map(t => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`)
    ].join('');
  }

  const diwan = diwanId ? adminDiwansCache.find(d => d.id === diwanId) : null;
  document.getElementById('diwanModalTitle').textContent = diwan ? `إدارة: ${diwan.name}` : 'إنشاء ديوان جديد';
  document.getElementById('diwanFormKeyGroup').style.display = diwan ? 'none' : 'block';
  document.getElementById('diwanFormName').value = diwan ? diwan.name : '';
  document.getElementById('diwanFormKey').value = diwan ? diwan.family_key : '';
  if (townSelect) townSelect.value = (diwan && diwan.town) ? diwan.town : '';
  document.getElementById('diwanFormLocation').value = (diwan && diwan.location_name) || '';
  document.getElementById('diwanFormLat').value = (diwan && diwan.latitude != null) ? String(diwan.latitude) : '';
  document.getElementById('diwanFormLng').value = (diwan && diwan.longitude != null) ? String(diwan.longitude) : '';
  document.getElementById('diwanFormDesc').value = (diwan && diwan.description) || '';
  document.getElementById('diwanFormActive').checked = diwan ? Boolean(diwan.is_active) : true;
  document.getElementById('diwanFormFeatured').checked = diwan ? Boolean(diwan.is_featured) : false;

  const extras = document.getElementById('diwanModalExtras');
  const superExtras = document.getElementById('diwanSuperExtras');
  const deleteWrap = document.getElementById('diwanDeleteWrap');
  const coverPrev = document.getElementById('diwanCoverPreview');
  const clearCoverBtn = document.getElementById('diwanClearCoverBtn');

  if (diwan) {
    extras.style.display = 'block';
    const isSuper = isSuperAdminRole();
    superExtras.style.display = isSuper ? 'block' : 'none';
    deleteWrap.style.display = isSuper ? 'block' : 'none';

    if (diwan.cover_url) {
      coverPrev.src = diwan.cover_url;
      coverPrev.style.display = 'block';
      clearCoverBtn.style.display = 'inline-flex';
    } else {
      coverPrev.style.display = 'none';
      clearCoverBtn.style.display = 'none';
    }

    if (isSuper) {
      await populateDiwanManagerSelect(diwan.manager ? diwan.manager.id : null);
      const mergeSel = document.getElementById('diwanMergeTargetSelect');
      if (mergeSel) {
        const targets = adminDiwansCache.filter(x => x.id !== diwan.id);
        mergeSel.innerHTML = [
          '<option value="">اختر الديوان الهدف...</option>',
          ...targets.map(t => `<option value="${t.id}">${escapeHtml(t.name)}${t.town ? ` (${escapeHtml(t.town)})` : ''}</option>`)
        ].join('');
      }
    }
    await loadAdminDiwanNotices(diwan.id);
  } else {
    extras.style.display = 'none';
  }

  modal.style.display = 'flex';
}

function closeDiwanAdminModal() {
  const modal = document.getElementById('diwanAdminModal');
  if (modal) modal.style.display = 'none';
  editingDiwanId = null;
}

async function populateDiwanManagerSelect(selectedUserId) {
  const select = document.getElementById('diwanManagerSelect');
  if (!select) return;
  select.innerHTML = '<option value="">بلا مسؤول</option>';
  try {
    const res = await adminFetch('/api/admin/users');
    const data = await res.json();
    const users = Array.isArray(data.users) ? data.users : [];
    select.innerHTML = [
      '<option value="">بلا مسؤول</option>',
      ...users.map(u => `<option value="${u.id}">${escapeHtml(`${u.full_name || 'مستخدم'}${u.phone_number ? ` — ${u.phone_number}` : ''}`)}</option>`)
    ].join('');
    if (selectedUserId) select.value = String(selectedUserId);
  } catch (e) {}
}

async function saveDiwanAdminForm(event) {
  event.preventDefault();
  const payload = {
    name: document.getElementById('diwanFormName').value.trim(),
    town: document.getElementById('diwanFormTown').value || null,
    location_name: document.getElementById('diwanFormLocation').value.trim() || null,
    latitude: document.getElementById('diwanFormLat').value.trim() || null,
    longitude: document.getElementById('diwanFormLng').value.trim() || null,
    description: document.getElementById('diwanFormDesc').value.trim() || null,
    is_active: document.getElementById('diwanFormActive').checked,
    is_featured: document.getElementById('diwanFormFeatured').checked
  };
  if (!editingDiwanId) {
    const keyVal = document.getElementById('diwanFormKey').value.trim();
    if (keyVal) payload.family_key = keyVal;
  }

  try {
    const url = editingDiwanId ? `/api/admin/diwans/${editingDiwanId}` : '/api/admin/diwans';
    const method = editingDiwanId ? 'PATCH' : 'POST';
    const res = await adminFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || 'تعذّر حفظ الديوان');
    showAdminNotice(data.message || 'تم الحفظ بنجاح', 'نجاح');
    closeDiwanAdminModal();
    loadAdminDiwans();
  } catch (err) {
    showAdminNotice(err.message || 'تعذّر حفظ الديوان', 'خطأ');
  }
}

async function uploadDiwanAdminCover(input) {
  if (!editingDiwanId || !input.files || !input.files[0]) return;
  const fd = new FormData();
  fd.append('cover', input.files[0]);
  try {
    const res = await adminFetch(`/api/admin/diwans/${editingDiwanId}/cover`, {
      method: 'POST',
      body: fd
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || 'تعذّر رفع الصورة');
    const prev = document.getElementById('diwanCoverPreview');
    const clr = document.getElementById('diwanClearCoverBtn');
    if (prev && data.diwan?.cover_url) {
      prev.src = data.diwan.cover_url;
      prev.style.display = 'block';
    }
    if (clr) clr.style.display = 'inline-flex';
    loadAdminDiwans();
  } catch (err) {
    showAdminNotice(err.message || 'تعذّر رفع الصورة', 'خطأ');
  } finally {
    input.value = '';
  }
}

async function clearDiwanAdminCover() {
  if (!editingDiwanId) return;
  try {
    const res = await adminFetch(`/api/admin/diwans/${editingDiwanId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cover_url: null })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || 'تعذّر إزالة الصورة');
    document.getElementById('diwanCoverPreview').style.display = 'none';
    document.getElementById('diwanClearCoverBtn').style.display = 'none';
    loadAdminDiwans();
  } catch (err) {
    showAdminNotice(err.message || 'تعذّر إزالة الصورة', 'خطأ');
  }
}

async function saveDiwanManagerLink() {
  if (!editingDiwanId) return;
  const userId = document.getElementById('diwanManagerSelect')?.value || null;
  try {
    const res = await adminFetch(`/api/admin/diwans/${editingDiwanId}/manager`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId ? Number(userId) : null })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || 'تعذّر حفظ الربط');
    showAdminNotice(data.message || 'تم التحديث', 'نجاح');
    loadAdminDiwans();
  } catch (err) {
    showAdminNotice(err.message || 'تعذّر حفظ الربط', 'خطأ');
  }
}

async function mergeCurrentDiwan() {
  if (!editingDiwanId) return;
  const intoId = Number(document.getElementById('diwanMergeTargetSelect')?.value);
  if (!intoId) {
    showAdminNotice('اختر الديوان الهدف أولاً', 'تنبيه');
    return;
  }
  if (!confirm('سيتم نقل كل المناسبات والمتابعين والتنويهات إلى الديوان الهدف وحذف هذا الديوان. متابعة؟')) return;
  try {
    const res = await adminFetch(`/api/admin/diwans/${editingDiwanId}/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ into_id: intoId })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || 'تعذّر الدمج');
    showAdminNotice(data.message || 'تم الدمج', 'نجاح');
    closeDiwanAdminModal();
    loadAdminDiwans();
  } catch (err) {
    showAdminNotice(err.message || 'تعذّر الدمج', 'خطأ');
  }
}

async function deleteCurrentDiwan() {
  if (!editingDiwanId) return;
  if (!confirm('حذف الديوان نهائياً؟ (المناسبات لا تُحذف بل يُفك ربطها بالديوان)')) return;
  try {
    const res = await adminFetch(`/api/admin/diwans/${editingDiwanId}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || 'تعذّر الحذف');
    showAdminNotice(data.message || 'تم الحذف', 'نجاح');
    closeDiwanAdminModal();
    loadAdminDiwans();
  } catch (err) {
    showAdminNotice(err.message || 'تعذّر الحذف', 'خطأ');
  }
}

async function loadAdminDiwanNotices(diwanId) {
  const box = document.getElementById('adminDiwanNoticesList');
  if (!box) return;
  try {
    const res = await adminFetch(`/api/diwans/${diwanId}`);
    const data = await res.json().catch(() => ({}));
    const notices = Array.isArray(data.notices) ? data.notices : [];
    if (!notices.length) {
      box.innerHTML = '<p class="admin-empty">لا توجد تنويهات حالية.</p>';
      return;
    }
    box.innerHTML = notices.map(n => `
      <div class="admin-diwan-notice-row">
        <div>
          <strong>${n.is_pinned ? '📌 ' : ''}${escapeHtml(n.title)}</strong>
          <div style="font-size:0.82rem; color:var(--ink-soft); margin-top:2px;">${escapeHtml(n.body)}</div>
        </div>
        <button type="button" class="btn-reject" onclick="deleteAdminDiwanNotice(${diwanId}, ${n.id})">حذف</button>
      </div>
    `).join('');
  } catch (e) {
    box.innerHTML = '';
  }
}

async function addAdminDiwanNotice() {
  if (!editingDiwanId) return;
  const title = (document.getElementById('adminDiwanNoticeTitle')?.value || '').trim();
  const body = (document.getElementById('adminDiwanNoticeBody')?.value || '').trim();
  const is_pinned = Boolean(document.getElementById('adminDiwanNoticePinned')?.checked);
  if (!title || !body) {
    showAdminNotice('أدخل عنوان ونص التنويه', 'تنبيه');
    return;
  }
  try {
    const res = await adminFetch(`/api/diwans/${editingDiwanId}/notices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, body, is_pinned })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || 'تعذّر نشر التنويه');
    document.getElementById('adminDiwanNoticeTitle').value = '';
    document.getElementById('adminDiwanNoticeBody').value = '';
    document.getElementById('adminDiwanNoticePinned').checked = false;
    await loadAdminDiwanNotices(editingDiwanId);
    loadAdminDiwans();
  } catch (err) {
    showAdminNotice(err.message || 'تعذّر نشر التنويه', 'خطأ');
  }
}

async function deleteAdminDiwanNotice(diwanId, noticeId) {
  try {
    const res = await adminFetch(`/api/diwans/${diwanId}/notices/${noticeId}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || 'تعذّر حذف التنويه');
    await loadAdminDiwanNotices(diwanId);
    loadAdminDiwans();
  } catch (err) {
    showAdminNotice(err.message || 'تعذّر حذف التنويه', 'خطأ');
  }
}
