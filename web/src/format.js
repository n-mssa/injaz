// Arabic text with Western digits, which read best on factory tablets and match Excel exports.
const LOCALE = 'ar-EG-u-nu-latn';
const num = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
export const fmt = (n) => num.format(Number(n) || 0);

export const fmtDate = (iso, opts = { weekday: 'long', day: 'numeric', month: 'long' }) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Intl.DateTimeFormat(LOCALE, opts).format(new Date(y, m - 1, d));
};

export const fmtTime = (sqlUtc) =>
  new Intl.DateTimeFormat(LOCALE, { hour: 'numeric', minute: '2-digit' }).format(new Date(sqlUtc.replace(' ', 'T') + 'Z'));

// 1 point = 1 minute of work
export function fmtMinutes(points) {
  const v = Number(points) || 0;
  if (v > 0 && v < 1) return `${Math.round(v * 60)} ثانية`;
  if (v < 60) return `${fmt(v)} ${minutesWord(v)}`;
  const total = Math.round(v);
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!m) return `${h} ${hoursWord(h)}`;
  return `${h} س ${m} د`;
}

// Arabic counted nouns: 3–10 take the plural, everything else (1, 2, 11+, decimals) the singular.
const isFew = (n) => Number.isInteger(Number(n)) && n >= 3 && n <= 10;
export const pointsWord = (n) => (isFew(n) ? 'نقاط' : 'نقطة');
const minutesWord = (n) => (isFew(n) ? 'دقائق' : 'دقيقة');
const hoursWord = (n) => (isFew(n) ? 'ساعات' : 'ساعة');

export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function shiftDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const x = new Date(y, m - 1, d + n);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export const statusFor = (percent) =>
  percent >= 100 ? 'met' : percent >= 75 ? 'close' : 'behind';

// Arabic keyboards type ٠١٢٣٤٥٦٧٨٩ (and Persian ۰-۹). Normalise to 0-9 before validating.
export const toLatinDigits = (s) =>
  String(s).replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x06f0);
export const digitsOnly = (s) => toLatinDigits(s).replace(/\D/g, '');
export const decimalOnly = (s) => toLatinDigits(s).replace(/[٫,]/g, '.').replace(/[^\d.]/g, '');
