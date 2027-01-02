import { Platform } from 'react-native';

/**
 * R2K mobile design identity — the app's OWN language.
 * Warm-paper editorial premium: near-black ink, coral brand fire, serif display
 * numerals (Instrument Serif), DM Sans UI, deep soft radii, layered warm shadows.
 * Distinct from the CI3 web theme while sharing the same brand soul.
 */
export const app = {
  /* canvas & surfaces */
  canvas: '#FAF8F5',
  surface: '#FFFFFF',
  surfaceSunken: '#F4F0E9',

  /* ink ramp */
  ink: '#141419',
  ink2: '#3D3D46',
  ink3: '#75757F',
  ink4: '#A8A5A0',

  /* brand */
  coral: '#E8503A',
  coralDeep: '#C9402D',
  coralTint: '#FDEDE9',
  coralGlow: 'rgba(232,80,58,0.28)',

  /* data accents (one hue per KPI family — never color-only meaning) */
  violet: '#6D5BD0',
  violetTint: '#EEEBFA',
  teal: '#0F9B8E',
  tealTint: '#E4F5F2',
  amber: '#E9A13B',
  amberTint: '#FDF3E3',
  green: '#1E9E5A',
  greenTint: '#E7F6EE',
  red: '#D5384F',
  redTint: '#FCEBED',

  /* lines */
  hair: '#EEE8DF',
  line: '#E5DFD5',

  /* type */
  reg: 'DMSans_400Regular',
  serif: 'InstrumentSerif_400Regular',
  sans: 'DMSans_400Regular',
  med: 'DMSans_500Medium',
  semi: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
  xbold: 'DMSans_700Bold',

  /* geometry */
  rXl: 24,
  rLg: 20,
  rMd: 14,
  rSm: 10,
  pill: 999,

  /* rhythm (4/8 scale) */
  sp1: 4, sp2: 8, sp3: 12, sp4: 16, sp5: 20, sp6: 24, sp8: 32, sp10: 40,

  /* elevation — warm, diffuse, never harsh */
  card: Platform.select({
    default: { shadowColor: '#2A1F1A', shadowOpacity: 0.06, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
    android: { elevation: 4, zIndex: 0 },
  }) as object,
  float: Platform.select({
    default: { shadowColor: '#2A1F1A', shadowOpacity: 0.14, shadowRadius: 28, shadowOffset: { width: 0, height: 12 }, elevation: 10 },
    android: { elevation: 12, zIndex: 0 },
  }) as object,
};

/**
 * ONE typography system for the whole app.
 * CRITICAL (Android): a custom font face already carries its weight, so these
 * presets set fontFamily ONLY — never fontWeight alongside it (that combination
 * makes Android fall back to the system font, which is the "font didn't change" bug).
 */
export const font = {
  reg: 'DMSans_400Regular',
  med: 'DMSans_500Medium',
  semi: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
  serif: 'InstrumentSerif_400Regular',
} as const;

export const txt = {
  display:   { fontFamily: font.serif, fontSize: 34, letterSpacing: -0.6, color: app.ink, lineHeight: 38 },
  displaySm: { fontFamily: font.serif, fontSize: 26, letterSpacing: -0.4, color: app.ink, lineHeight: 30 },
  number:    { fontFamily: font.serif, fontSize: 42, letterSpacing: -1, color: app.ink, lineHeight: 46 },
  numberSm:  { fontFamily: font.serif, fontSize: 26, letterSpacing: -0.3, color: app.ink, lineHeight: 30 },
  h1:        { fontFamily: font.bold, fontSize: 22, letterSpacing: -0.2, color: app.ink },
  h2:        { fontFamily: font.bold, fontSize: 16, color: app.ink },
  body:      { fontFamily: font.med, fontSize: 14.5, color: app.ink2, lineHeight: 21 },
  bodySemi:  { fontFamily: font.bold, fontSize: 14, color: app.ink },
  label:     { fontFamily: font.semi, fontSize: 12.5, color: app.ink2, letterSpacing: 0.2 },
  overline:  { fontFamily: font.bold, fontSize: 11.5, letterSpacing: 1.1, textTransform: 'uppercase' as const, color: app.ink3 },
  caption:   { fontFamily: font.med, fontSize: 12, color: app.ink4 },
  button:    { fontFamily: font.bold, fontSize: 15.5, color: '#fff', letterSpacing: 0.3 },
};

/* Money / count formatting in Indian locale, compact for tiny screens. */
export function fmtMoney(n: number): string {
  const v = Number(n || 0);
  if (Math.abs(v) >= 1e7) return `${(v / 1e7).toFixed(2)} Cr`;
  if (Math.abs(v) >= 1e5) return `${(v / 1e5).toFixed(2)} L`;
  return v.toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

export function fmtNum(n: number): string {
  return Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

export function greeting(d = new Date()): string {
  const h = d.getHours();
  if (h < 5) return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Quiet-luxury R2K One palette — SINGLE SOURCE OF TRUTH for the mobile app.
 * Change a token here and every screen using `lux` updates together.
 */
export const lux = {
  canvas: '#F6F4EE',
  white: '#FFFFFF',
  surfaceSoft: '#F0EDE5',
  sageBand: '#EEF4F0',
  sageTint: '#E2F0E8',
  sageLine: '#D7E3DB',
  emerald: '#1B6B46',
  emeraldDeep: '#134E34',
  emeraldBright: '#34D399',
  emeraldTint: '#E6F0EB',
  heroTop: '#132C22',
  heroMid: '#0E2019',
  heroBot: '#091510',
  heroBorder: 'rgba(200, 169, 107, 0.30)',
  gold: '#C8A96B',
  goldSoft: '#FCF7EA',
  goldLine: '#EAD9B1',
  goldDeep: '#8A6727',
  goldText: '#9A7837',
  ink: '#183024',
  inkDark: '#111D17',
  inkSoft: '#45574D',
  inkMuted: '#6E7E75',
  inkFaint: '#96A39C',
  line: '#E5EAE6',
  lineWarm: '#E7E3D8',
  amber: '#B45309',
  amberTint: '#FCF3E6',
  red: '#BE123C',
  redTint: '#FDF0F3',
  slate: '#3B4C7A',
  slateTint: '#EEF1F7',
  teal: '#0F766E',
  tealTint: '#E6F4F2',
  green: '#0F7647',
  greenTint: '#E6F3EC',
  violet: '#6D28D9',
  violetTint: '#F2EDFD',
} as const;

export const luxShadow = Platform.select({
  default: {
    shadowColor: '#111D17',
    shadowOpacity: 0.04,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  android: { elevation: 2 },
}) as object;

/** Format a number with Indian comma grouping (e.g. 12,34,567.50). */
export function fmtIndian(n: number): string {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const whole = Math.abs(v - Math.round(v)) < 0.005;
  const fixed = Math.abs(v).toFixed(whole ? 0 : 2);
  const [intRaw, dec] = fixed.split('.');
  const last3 = intRaw.slice(-3);
  let rest = intRaw.slice(0, -3);
  if (rest) rest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${v < 0 ? '−' : ''}${rest ? `${rest},` : ''}${last3}${dec ? `.${dec}` : ''}`;
}

// Trims DB padding zeros (250.00000000 → 250.00) without rounding real digits
export function toDecimalText(value: unknown, decimals = 2): string {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  const fixed = n.toFixed(decimals);
  return Number(fixed) === n ? fixed : String(n);
}
