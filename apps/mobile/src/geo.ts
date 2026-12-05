import type { DistanceUnit } from './settings';

/** WGS84 degrees, the interchange representation for every stored position. */
export interface LatLon {
  readonly lat: number;
  readonly lon: number;
}

export function isValidLatLon(p: LatLon): boolean {
  return Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
}

const WGS84_A = 6378137;
const WGS84_F = 1 / 298.257223563;
const WGS84_B = WGS84_A * (1 - WGS84_F);
const RAD = Math.PI / 180;

export interface Inverse {
  readonly distanceM: number;
  /** initial true bearing in [0, 360); null when the points coincide (bearing undefined) */
  readonly bearingDeg: number | null;
}

/**
 * Geodesic distance and initial bearing on the WGS84 ellipsoid (Vincenty inverse).
 * Screen/Web Mercator distance is never used for nautical distance.
 * ponytail: Vincenty can fail to converge for nearly antipodal points (>~19,900 km apart);
 * those fall back to a spherical great circle. Swap in Karney's algorithm if a route ever
 * spans half the planet.
 */
export function inverse(from: LatLon, to: LatLon): Inverse {
  const L = (to.lon - from.lon) * RAD; // periodic trig below makes date-line crossing work unnormalized
  const U1 = Math.atan((1 - WGS84_F) * Math.tan(from.lat * RAD));
  const U2 = Math.atan((1 - WGS84_F) * Math.tan(to.lat * RAD));
  const sinU1 = Math.sin(U1);
  const cosU1 = Math.cos(U1);
  const sinU2 = Math.sin(U2);
  const cosU2 = Math.cos(U2);

  let lambda = L;
  for (let i = 0; i < 200; i++) {
    const sinL = Math.sin(lambda);
    const cosL = Math.cos(lambda);
    const sinSqSigma = (cosU2 * sinL) ** 2 + (cosU1 * sinU2 - sinU1 * cosU2 * cosL) ** 2;
    if (sinSqSigma < 1e-24) return { distanceM: 0, bearingDeg: null };
    const sinSigma = Math.sqrt(sinSqSigma);
    const cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosL;
    const sigma = Math.atan2(sinSigma, cosSigma);
    const sinAlpha = (cosU1 * cosU2 * sinL) / sinSigma;
    const cosSqAlpha = 1 - sinAlpha ** 2;
    const cos2SigmaM = cosSqAlpha === 0 ? 0 : cosSigma - (2 * sinU1 * sinU2) / cosSqAlpha;
    const C = (WGS84_F / 16) * cosSqAlpha * (4 + WGS84_F * (4 - 3 * cosSqAlpha));
    const prev = lambda;
    lambda =
      L +
      (1 - C) *
        WGS84_F *
        sinAlpha *
        (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM ** 2)));
    if (Math.abs(lambda - prev) < 1e-12) {
      const uSq = (cosSqAlpha * (WGS84_A ** 2 - WGS84_B ** 2)) / WGS84_B ** 2;
      const A = 1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)));
      const B = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)));
      const deltaSigma =
        B *
        sinSigma *
        (cos2SigmaM +
          (B / 4) *
            (cosSigma * (-1 + 2 * cos2SigmaM ** 2) -
              (B / 6) * cos2SigmaM * (-3 + 4 * sinSigma ** 2) * (-3 + 4 * cos2SigmaM ** 2)));
      const sinLF = Math.sin(lambda);
      const cosLF = Math.cos(lambda);
      const alpha1 = Math.atan2(cosU2 * sinLF, cosU1 * sinU2 - sinU1 * cosU2 * cosLF);
      return { distanceM: WGS84_B * A * (sigma - deltaSigma), bearingDeg: normalizeDeg(alpha1 / RAD) };
    }
  }
  return greatCircle(from, to);
}

/**
 * The point `distanceM` along the geodesic from `from` at initial true bearing `bearingDeg`
 * (Vincenty direct, WGS84). Used for range rings; converges for any distance a ring uses.
 */
export function direct(from: LatLon, bearingDeg: number, distanceM: number): LatLon {
  const alpha1 = bearingDeg * RAD;
  const sinAlpha1 = Math.sin(alpha1);
  const cosAlpha1 = Math.cos(alpha1);
  const tanU1 = (1 - WGS84_F) * Math.tan(from.lat * RAD);
  const cosU1 = 1 / Math.sqrt(1 + tanU1 ** 2);
  const sinU1 = tanU1 * cosU1;
  const sigma1 = Math.atan2(tanU1, cosAlpha1);
  const sinAlpha = cosU1 * sinAlpha1;
  const cosSqAlpha = 1 - sinAlpha ** 2;
  const uSq = (cosSqAlpha * (WGS84_A ** 2 - WGS84_B ** 2)) / WGS84_B ** 2;
  const A = 1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)));
  const B = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)));

  let sigma = distanceM / (WGS84_B * A);
  let cos2SigmaM = 0;
  let sinSigma = 0;
  let cosSigma = 1;
  for (let i = 0; i < 200; i++) {
    cos2SigmaM = Math.cos(2 * sigma1 + sigma);
    sinSigma = Math.sin(sigma);
    cosSigma = Math.cos(sigma);
    const deltaSigma =
      B *
      sinSigma *
      (cos2SigmaM +
        (B / 4) *
          (cosSigma * (-1 + 2 * cos2SigmaM ** 2) - (B / 6) * cos2SigmaM * (-3 + 4 * sinSigma ** 2) * (-3 + 4 * cos2SigmaM ** 2)));
    const prev = sigma;
    sigma = distanceM / (WGS84_B * A) + deltaSigma;
    if (Math.abs(sigma - prev) < 1e-12) break;
  }
  sinSigma = Math.sin(sigma);
  cosSigma = Math.cos(sigma);
  cos2SigmaM = Math.cos(2 * sigma1 + sigma);
  const x = sinU1 * sinSigma - cosU1 * cosSigma * cosAlpha1;
  const lat = Math.atan2(sinU1 * cosSigma + cosU1 * sinSigma * cosAlpha1, (1 - WGS84_F) * Math.sqrt(sinAlpha ** 2 + x ** 2));
  const lambda = Math.atan2(sinSigma * sinAlpha1, cosU1 * cosSigma - sinU1 * sinSigma * cosAlpha1);
  const C = (WGS84_F / 16) * cosSqAlpha * (4 + WGS84_F * (4 - 3 * cosSqAlpha));
  const L = lambda - (1 - C) * WGS84_F * sinAlpha * (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM ** 2)));
  return { lat: lat / RAD, lon: normalizeDeg(from.lon + L / RAD + 180) - 180 };
}

function greatCircle(from: LatLon, to: LatLon): Inverse {
  const R = 6371008.8;
  const p1 = from.lat * RAD;
  const p2 = to.lat * RAD;
  const dl = (to.lon - from.lon) * RAD;
  const h = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return { distanceM: 2 * R * Math.asin(Math.sqrt(h)), bearingDeg: normalizeDeg(Math.atan2(y, x) / RAD) };
}

function normalizeDeg(x: number): number {
  return ((x % 360) + 360) % 360;
}

// ---- coordinate entry -------------------------------------------------------------

export type ParseResult = { readonly ok: true; readonly value: LatLon } | { readonly ok: false; readonly error: string };

const HEMI = /^[NSEW]$/;

/**
 * Parses a typed position. Accepts decimal degrees (`41.5, -70.25`), degrees + decimal
 * minutes (`41 30.5 N 70 15.25 W`, `41°30.500'N 070°15.250'W`) and degrees/minutes/seconds,
 * with hemisphere letters before or after each axis, or signed numbers without letters.
 * Anything ambiguous or out of range is an error; nothing is guessed.
 */
export function parseLatLon(input: string): ParseResult {
  const tokens = input
    .toUpperCase()
    .replace(/[°º'′"″,;]/g, ' ')
    .replace(/([NSEW])/g, ' $1 ')
    .trim()
    .split(/\s+/)
    .filter((t) => t !== '');
  if (tokens.length === 0) return { ok: false, error: 'Enter a position.' };
  for (const t of tokens) {
    if (!HEMI.test(t) && !/^[+-]?\d+(\.\d+)?$/.test(t)) return { ok: false, error: `Unrecognized "${t}".` };
  }

  const letters = tokens.filter((t) => HEMI.test(t));
  let latParts: string[];
  let lonParts: string[];
  let latHemi: string | undefined;
  let lonHemi: string | undefined;
  if (letters.length === 0) {
    if (tokens.length % 2 !== 0 || tokens.length > 6) return { ok: false, error: 'Expected latitude and longitude with the same format.' };
    latParts = tokens.slice(0, tokens.length / 2);
    lonParts = tokens.slice(tokens.length / 2);
  } else if (letters.length === 2) {
    // Letters either all lead their numbers (`N 41 30`) or all trail them (`41 30 N`).
    const leading = HEMI.test(tokens[0] ?? '');
    const groups: { hemi: string; nums: string[] }[] = [];
    let nums: string[] = [];
    for (const t of tokens) {
      if (!HEMI.test(t)) nums.push(t);
      else if (leading) groups.push({ hemi: t, nums: (nums = []) });
      else {
        groups.push({ hemi: t, nums });
        nums = [];
      }
    }
    if (!leading && nums.length > 0) return { ok: false, error: 'Numbers after the last hemisphere letter.' };
    const lat = groups.find((g) => g.hemi === 'N' || g.hemi === 'S');
    const lon = groups.find((g) => g.hemi === 'E' || g.hemi === 'W');
    if (lat === undefined || lon === undefined) return { ok: false, error: 'Need one N/S and one E/W.' };
    latParts = lat.nums;
    lonParts = lon.nums;
    latHemi = lat.hemi;
    lonHemi = lon.hemi;
  } else {
    return { ok: false, error: 'Need one N/S and one E/W letter, or none.' };
  }

  const lat = axis(latParts, latHemi, 90, 'Latitude');
  if (typeof lat === 'string') return { ok: false, error: lat };
  const lon = axis(lonParts, lonHemi, 180, 'Longitude');
  if (typeof lon === 'string') return { ok: false, error: lon };
  return { ok: true, value: { lat, lon } };
}

function axis(parts: readonly string[], hemi: string | undefined, max: number, name: string): number | string {
  if (parts.length < 1 || parts.length > 3) return `${name}: expected degrees, minutes, seconds at most.`;
  const nums = parts.map(Number);
  const negative = (parts[0] ?? '').startsWith('-');
  if (hemi !== undefined && negative) return `${name}: use a hemisphere letter or a sign, not both.`;
  if (parts.slice(1).some((p) => p.startsWith('-') || p.startsWith('+'))) return `${name}: only degrees may carry a sign.`;
  const [deg = 0, min = 0, sec = 0] = nums.map(Math.abs);
  if (parts.length > 1 && !Number.isInteger(deg)) return `${name}: degrees must be whole when minutes follow.`;
  if (parts.length > 2 && !Number.isInteger(min)) return `${name}: minutes must be whole when seconds follow.`;
  if (min >= 60 || sec >= 60) return `${name}: minutes and seconds must be under 60.`;
  const value = deg + min / 60 + sec / 3600;
  if (value > max) return `${name} must be at most ${max}°.`;
  const south = hemi === 'S' || hemi === 'W' || negative;
  return south ? -value : value;
}

/** Degrees + decimal minutes, the usual marine display: `41°30.500′N 070°15.250′W`. */
export function formatLatLon(p: LatLon): string {
  return `${formatAxis(p.lat, 2, 'N', 'S')} ${formatAxis(p.lon, 3, 'E', 'W')}`;
}

function formatAxis(value: number, degWidth: number, pos: string, neg: string): string {
  const abs = Math.abs(value);
  let deg = Math.floor(abs);
  let min = Number(((abs - deg) * 60).toFixed(3));
  if (min >= 60) {
    deg += 1;
    min = 0;
  }
  return `${String(deg).padStart(degWidth, '0')}°${min.toFixed(3).padStart(6, '0')}′${value < 0 ? neg : pos}`;
}

// ---- presentation -----------------------------------------------------------------

const METERS_PER = { nm: 1852, mi: 1609.344, km: 1000 } as const satisfies Record<DistanceUnit, number>;

export function formatDistance(meters: number, unit: DistanceUnit): string {
  const v = meters / METERS_PER[unit];
  return `${v < 10 ? v.toFixed(2) : v.toFixed(1)} ${unit}`;
}

export function formatBearing(deg: number | null): string {
  return deg === null ? '—' : `${String(Math.round(deg) % 360).padStart(3, '0')}°T`;
}
