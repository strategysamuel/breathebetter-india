import type {
  AqiClassification,
  AqiIndexType,
  CpcbAveragingPeriod,
  CpcbMethodologySummary,
  CpcbPollutantDetail,
  CpcbPollutantId,
  HourlyAirPoint,
  NormalizedAirQuality,
  PollutantDataStatus,
  PollutantReadings,
} from '../types/airQuality.ts';

export const CPCB_MIN_HOURS_IN_24H = 16;
export const CPCB_ROLLING_WINDOW_HOURS = 8;
export const CPCB_MIN_POLLUTANTS_FOR_AQI = 3;
export const HOUR_MS = 60 * 60 * 1000;
const IST_OFFSET_MS = 5.5 * HOUR_MS;
export const INDICATIVE_CPCB_MODELLED_LABEL =
  'Indicative CPCB-Method AQI Estimate — Modelled Data';
export const SIMULATED_CPCB_DEMO_LABEL =
  'Simulated CPCB-Method AQI Snapshot — Demo Data (Not Live)';

export interface CpcbBreakpoint {
  cLow: number;
  cHigh: number;
  iLow: number;
  iHigh: number;
}

interface CpcbPollutantSpec {
  id: CpcbPollutantId;
  name: string;
  formula: string;
  averagingPeriod: CpcbAveragingPeriod;
  averagingPeriodLabel: string;
  unit: 'µg/m³' | 'mg/m³';
  cpcbLimitReference: string;
  breakpoints: CpcbBreakpoint[];
  /** Slope numerator/denominator for Severe (> cHigh of Very Poor) per CPCB IND-AQI continuation */
  severeSlopeDenom: number;
}

/**
 * Official India CPCB National Air Quality Index (NAQI) breakpoint tables
 * Reference: CPCB / IIT Kanpur, "National Air Quality Index" (CUPS/82/2014-15, October 2014), Table 2.5.
 * Continuous concentration bounds are used so fractional values (e.g., CO in mg/m³, Pb in µg/m³)
 * are linearly interpolated without artificial integer-rounding gaps.
 */
export const CPCB_POLLUTANT_SPECS: Record<CpcbPollutantId, CpcbPollutantSpec> = {
  pm2_5: {
    id: 'pm2_5',
    name: 'PM2.5',
    formula: 'PM2.5',
    averagingPeriod: '24h_mean',
    averagingPeriodLabel: '24-hour average',
    unit: 'µg/m³',
    cpcbLimitReference: 'CPCB 24h NAAQS: 60 µg/m³',
    breakpoints: [
      { cLow: 0, cHigh: 30, iLow: 0, iHigh: 50 },
      { cLow: 30, cHigh: 60, iLow: 50, iHigh: 100 },
      { cLow: 60, cHigh: 90, iLow: 100, iHigh: 200 },
      { cLow: 90, cHigh: 120, iLow: 200, iHigh: 300 },
      { cLow: 120, cHigh: 250, iLow: 300, iHigh: 400 },
    ],
    severeSlopeDenom: 130, // >250 µg/m³ → 400–500 (reaches 500 at 380 µg/m³, capped at 500)
  },
  pm10: {
    id: 'pm10',
    name: 'PM10',
    formula: 'PM10',
    averagingPeriod: '24h_mean',
    averagingPeriodLabel: '24-hour average',
    unit: 'µg/m³',
    cpcbLimitReference: 'CPCB 24h NAAQS: 100 µg/m³',
    breakpoints: [
      { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50 },
      { cLow: 50, cHigh: 100, iLow: 50, iHigh: 100 },
      { cLow: 100, cHigh: 250, iLow: 100, iHigh: 200 },
      { cLow: 250, cHigh: 350, iLow: 200, iHigh: 300 },
      { cLow: 350, cHigh: 430, iLow: 300, iHigh: 400 },
    ],
    severeSlopeDenom: 80, // >430 µg/m³ → 400–500 (reaches 500 at 510 µg/m³, capped at 500)
  },
  no2: {
    id: 'no2',
    name: 'NO2',
    formula: 'NO₂',
    averagingPeriod: '24h_mean',
    averagingPeriodLabel: '24-hour average',
    unit: 'µg/m³',
    cpcbLimitReference: 'CPCB 24h NAAQS: 80 µg/m³',
    breakpoints: [
      { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50 },
      { cLow: 40, cHigh: 80, iLow: 50, iHigh: 100 },
      { cLow: 80, cHigh: 180, iLow: 100, iHigh: 200 },
      { cLow: 180, cHigh: 280, iLow: 200, iHigh: 300 },
      { cLow: 280, cHigh: 400, iLow: 300, iHigh: 400 },
    ],
    severeSlopeDenom: 120, // >400 µg/m³ → 400–500 (capped at 500)
  },
  so2: {
    id: 'so2',
    name: 'SO2',
    formula: 'SO₂',
    averagingPeriod: '24h_mean',
    averagingPeriodLabel: '24-hour average',
    unit: 'µg/m³',
    cpcbLimitReference: 'CPCB 24h NAAQS: 80 µg/m³',
    breakpoints: [
      { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50 },
      { cLow: 40, cHigh: 80, iLow: 50, iHigh: 100 },
      { cLow: 80, cHigh: 380, iLow: 100, iHigh: 200 },
      { cLow: 380, cHigh: 800, iLow: 200, iHigh: 300 },
      { cLow: 800, cHigh: 1600, iLow: 300, iHigh: 400 },
    ],
    severeSlopeDenom: 800, // >1600 µg/m³ → 400–500 (capped at 500)
  },
  co: {
    id: 'co',
    name: 'CO',
    formula: 'CO',
    averagingPeriod: '8h_max_rolling',
    averagingPeriodLabel: '8-hour max rolling average',
    unit: 'mg/m³',
    cpcbLimitReference: 'CPCB 8h NAAQS: 2.0 mg/m³',
    breakpoints: [
      { cLow: 0, cHigh: 1.0, iLow: 0, iHigh: 50 },
      { cLow: 1.0, cHigh: 2.0, iLow: 50, iHigh: 100 },
      { cLow: 2.0, cHigh: 10.0, iLow: 100, iHigh: 200 },
      { cLow: 10.0, cHigh: 17.0, iLow: 200, iHigh: 300 },
      { cLow: 17.0, cHigh: 34.0, iLow: 300, iHigh: 400 },
    ],
    severeSlopeDenom: 17.0, // >34.0 mg/m³ → 400–500 (capped at 500)
  },
  o3: {
    id: 'o3',
    name: 'Ozone (O3)',
    formula: 'O₃',
    averagingPeriod: '8h_max_rolling',
    averagingPeriodLabel: '8-hour max rolling average',
    unit: 'µg/m³',
    cpcbLimitReference: 'CPCB 8h NAAQS: 100 µg/m³',
    breakpoints: [
      { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50 },
      { cLow: 50, cHigh: 100, iLow: 50, iHigh: 100 },
      { cLow: 100, cHigh: 168, iLow: 100, iHigh: 200 },
      { cLow: 168, cHigh: 208, iLow: 200, iHigh: 300 },
      { cLow: 208, cHigh: 748, iLow: 300, iHigh: 400 },
    ],
    severeSlopeDenom: 540, // >748 µg/m³ → 400–500 (capped at 500)
  },
  nh3: {
    id: 'nh3',
    name: 'NH3',
    formula: 'NH₃',
    averagingPeriod: '24h_mean',
    averagingPeriodLabel: '24-hour average',
    unit: 'µg/m³',
    cpcbLimitReference: 'CPCB 24h NAAQS: 400 µg/m³',
    breakpoints: [
      { cLow: 0, cHigh: 200, iLow: 0, iHigh: 50 },
      { cLow: 200, cHigh: 400, iLow: 50, iHigh: 100 },
      { cLow: 400, cHigh: 800, iLow: 100, iHigh: 200 },
      { cLow: 800, cHigh: 1200, iLow: 200, iHigh: 300 },
      { cLow: 1200, cHigh: 1800, iLow: 300, iHigh: 400 },
    ],
    severeSlopeDenom: 600, // >1800 µg/m³ → 400–500 (capped at 500)
  },
  pb: {
    id: 'pb',
    name: 'Lead (Pb)',
    formula: 'Pb',
    averagingPeriod: '24h_mean',
    averagingPeriodLabel: '24-hour average',
    unit: 'µg/m³',
    cpcbLimitReference: 'CPCB 24h NAAQS: 1.0 µg/m³',
    breakpoints: [
      { cLow: 0, cHigh: 0.5, iLow: 0, iHigh: 50 },
      { cLow: 0.5, cHigh: 1.0, iLow: 50, iHigh: 100 },
      { cLow: 1.0, cHigh: 2.0, iLow: 100, iHigh: 200 },
      { cLow: 2.0, cHigh: 3.0, iLow: 200, iHigh: 300 },
      { cLow: 3.0, cHigh: 3.5, iLow: 300, iHigh: 400 },
    ],
    severeSlopeDenom: 0.5, // >3.5 µg/m³ → 400–500 (capped at 500)
  },
};

export const CPCB_POLLUTANT_ORDER: CpcbPollutantId[] = [
  'pm2_5',
  'pm10',
  'no2',
  'so2',
  'co',
  'o3',
  'nh3',
  'pb',
];

/**
 * Normalizes unit strings from external APIs (e.g., Greek mu U+03BC vs micro sign U+00B5).
 */
export function normalizeConcentrationUnit(unit: unknown): 'µg/m³' | 'mg/m³' | null {
  if (typeof unit !== 'string') return null;
  const cleaned = unit.trim().replace(/\u03bc/g, 'µ').toLowerCase();
  if (cleaned === 'µg/m³' || cleaned === 'ug/m3' || cleaned === 'µg/m3') {
    return 'µg/m³';
  }
  if (cleaned === 'mg/m³' || cleaned === 'mg/m3') {
    return 'mg/m³';
  }
  return null;
}

/**
 * Converts Carbon Monoxide concentration from µg/m³ (Open-Meteo unit) to mg/m³ (CPCB NAQI unit).
 * 1 mg/m³ = 1000 µg/m³. Never invents values for null/invalid inputs.
 */
export function convertCoUgM3ToMgM3(ugM3: number | null | undefined): number | null {
  if (typeof ugM3 !== 'number' || !Number.isFinite(ugM3) || ugM3 < 0) {
    return null;
  }
  return Math.round((ugM3 / 1000) * 1000) / 1000;
}

/**
 * Computes an individual CPCB sub-index using piecewise linear interpolation:
 *   I_p = ((I_hi - I_lo) / (B_hi - B_lo)) * (C_p - B_lo) + I_lo
 * Expects C_p to already be properly averaged over the pollutant's CPCB averaging period
 * and expressed in the pollutant's CPCB unit (µg/m³, or mg/m³ for CO).
 */
export function computeCpcbSubIndex(
  pollutant: CpcbPollutantId,
  averagedConcentration: number | null | undefined
): number | null {
  if (
    typeof averagedConcentration !== 'number' ||
    !Number.isFinite(averagedConcentration) ||
    averagedConcentration < 0
  ) {
    return null;
  }

  const spec = CPCB_POLLUTANT_SPECS[pollutant];
  for (const bp of spec.breakpoints) {
    if (averagedConcentration >= bp.cLow && averagedConcentration <= bp.cHigh) {
      const slope = (bp.iHigh - bp.iLow) / (bp.cHigh - bp.cLow);
      return Math.round(bp.iLow + (averagedConcentration - bp.cLow) * slope);
    }
  }

  // Severe category (> Very Poor upper breakpoint): linear continuation capped at 500
  const veryPoorUpper = spec.breakpoints[spec.breakpoints.length - 1];
  if (averagedConcentration > veryPoorUpper.cHigh) {
    const rawSevere =
      400 + ((averagedConcentration - veryPoorUpper.cHigh) * 100) / spec.severeSlopeDenom;
    return Math.min(500, Math.max(401, Math.round(rawSevere)));
  }

  return 0;
}

export interface TimestampedHourlyReading {
  timestampIso: string;
  epochMs?: number | null;
  value: number | null | undefined;
}

export interface TimestampedObservation {
  timestampIso: string;
  epochMs: number;
  value: number | null;
}

export interface HistoricalWindowEntry {
  index: number;
  timestampIso: string;
  epochMs: number;
}

export interface Preceding24HourWindow {
  indices: number[];
  entries: HistoricalWindowEntry[];
  windowStartIso: string | null;
  windowEndIso: string | null;
  duplicateTimestampCount: number;
  duplicateEpochMs: number[];
}

type HourlySeriesInput =
  | ReadonlyArray<number | null | undefined>
  | ReadonlyArray<TimestampedHourlyReading>;

function isTimestampedSeries(
  series: HourlySeriesInput
): series is ReadonlyArray<TimestampedHourlyReading> {
  return series.some(
    (item) => typeof item === 'object' && item !== null && 'timestampIso' in item
  );
}

function normalizeNumericReading(val: number | null | undefined): number | null {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : null;
}

function parseTimestampedSeries(
  series: ReadonlyArray<TimestampedHourlyReading>
): TimestampedObservation[] {
  const parsed: Array<TimestampedObservation & { originalOrder: number }> = [];
  for (let i = 0; i < series.length; i++) {
    const item = series[i];
    if (!item || typeof item !== 'object') continue;
    const epochMs =
      typeof item.epochMs === 'number' && Number.isFinite(item.epochMs)
        ? item.epochMs
        : parseIstTimestampToEpochMs(item.timestampIso);
    if (epochMs === null) continue;
    parsed.push({
      timestampIso: item.timestampIso,
      epochMs,
      value: normalizeNumericReading(item.value),
      originalOrder: i,
    });
  }
  parsed.sort((a, b) => a.epochMs - b.epochMs || a.originalOrder - b.originalOrder);
  return parsed.map(({ timestampIso, epochMs, value }) => ({ timestampIso, epochMs, value }));
}

/**
 * Deduplicates exact duplicate timestamps and collapses observations into distinct clock-hour
 * buckets so neither duplicate timestamps nor sub-hourly bursts can inflate the 16-valid-hour
 * CPCB completeness requirement.
 *
 * - Exact duplicate timestamps with identical valid numeric values are counted once.
 * - Exact duplicate timestamps with conflicting values (including valid vs null) are excluded
 *   as ambiguous and never zero-filled.
 * - Distinct sub-hourly timestamps within the same clock-hour bucket count as at most 1 hour.
 */
function aggregateUniqueValidHours(observations: ReadonlyArray<TimestampedObservation>): {
  hourlyValues: number[];
  validHours: number;
  duplicateTimestamps: number;
  conflictingDuplicates: number;
} {
  const byEpoch = new Map<number, Array<number | null>>();
  for (const obs of observations) {
    const bucket = byEpoch.get(obs.epochMs);
    if (bucket) {
      bucket.push(obs.value);
    } else {
      byEpoch.set(obs.epochMs, [obs.value]);
    }
  }

  let duplicateTimestamps = 0;
  let conflictingDuplicates = 0;
  const byClockHour = new Map<number, number[]>();

  for (const [epochMs, values] of byEpoch.entries()) {
    if (values.length > 1) {
      duplicateTimestamps += values.length - 1;
      const first = values[0];
      const allIdentical = values.every((v) => v === first);
      if (!allIdentical) {
        conflictingDuplicates += 1;
        continue;
      }
      if (first === null) {
        continue;
      }
      const hourBucket = Math.floor((epochMs + IST_OFFSET_MS) / HOUR_MS);
      const list = byClockHour.get(hourBucket);
      if (list) {
        list.push(first);
      } else {
        byClockHour.set(hourBucket, [first]);
      }
      continue;
    }

    const single = values[0];
    if (single === null) {
      continue;
    }
    const hourBucket = Math.floor((epochMs + IST_OFFSET_MS) / HOUR_MS);
    const list = byClockHour.get(hourBucket);
    if (list) {
      list.push(single);
    } else {
      byClockHour.set(hourBucket, [single]);
    }
  }

  const hourlyValues: number[] = [];
  for (const vals of byClockHour.values()) {
    const mean = vals.reduce((acc, v) => acc + v, 0) / vals.length;
    hourlyValues.push(mean);
  }

  return {
    hourlyValues,
    validHours: hourlyValues.length,
    duplicateTimestamps,
    conflictingDuplicates,
  };
}

/**
 * Computes a 24-hour arithmetic mean following official CPCB completeness rules:
 * requires at least `minHours` (default 16) distinct valid non-negative hourly observations
 * across the preceding 24-hour window.
 *
 * When passed timestamped observations:
 * - Duplicate timestamps cannot inflate the 16-valid-hour count or overweight the mean.
 * - Conflicting values at the exact same timestamp are excluded as ambiguous.
 * - Sub-hourly samples within the same clock hour count as at most 1 valid hour.
 * - Missing/null hours are ignored in the denominator and NEVER substituted with zero.
 */
export function compute24HourAverage(
  hourlyValues: HourlySeriesInput,
  minHours: number = CPCB_MIN_HOURS_IN_24H
): { average: number | null; validHours: number; duplicateTimestamps: number } {
  if (isTimestampedSeries(hourlyValues)) {
    const parsed = parseTimestampedSeries(hourlyValues);
    const agg = aggregateUniqueValidHours(parsed);
    if (agg.validHours < minHours) {
      return {
        average: null,
        validHours: agg.validHours,
        duplicateTimestamps: agg.duplicateTimestamps,
      };
    }
    const sum = agg.hourlyValues.reduce((acc, v) => acc + v, 0);
    return {
      average: Math.round((sum / agg.validHours) * 1000) / 1000,
      validHours: agg.validHours,
      duplicateTimestamps: agg.duplicateTimestamps,
    };
  }

  const valid = hourlyValues.filter(
    (v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0
  );
  if (valid.length < minHours) {
    return { average: null, validHours: valid.length, duplicateTimestamps: 0 };
  }
  const sum = valid.reduce((acc, v) => acc + v, 0);
  return {
    average: Math.round((sum / valid.length) * 1000) / 1000,
    validHours: valid.length,
    duplicateTimestamps: 0,
  };
}

/**
 * Computes the maximum complete 8-hour rolling average over a preceding 24-hour hourly series
 * for CPCB 8-hour pollutants (CO and O3).
 *
 * Official CPCB requirement applied (CUPS/82/2014-15):
 * - Minimum 16 distinct valid hourly observations across the preceding 24-hour window
 *   (duplicates and sub-hourly entries cannot inflate this count).
 *
 * Additional application-level conservative data-quality safeguards (not directly specified by CPCB):
 * - Each evaluated rolling 8-hour block must contain 8/8 valid contiguous hourly observations.
 * - When timestamped observations are provided, every adjacent pair in a candidate 8-hour block
 *   must be separated by EXACTLY 60 minutes (3,600,000 ms), and no timestamp in the block may be
 *   duplicated anywhere in the window. Any block containing a missing hour, duplicate timestamp,
 *   or irregular interval is strictly rejected.
 * - Missing/null values are NEVER substituted with zero.
 */
export function computeMax8HourRollingAverage(
  hourlyValues: HourlySeriesInput,
  min24hHours: number = CPCB_MIN_HOURS_IN_24H
): {
  maxRolling8h: number | null;
  validHours: number;
  completeBlocks: number;
  rejectedBlocks: number;
  duplicateTimestamps: number;
} {
  if (isTimestampedSeries(hourlyValues)) {
    const parsed = parseTimestampedSeries(hourlyValues);
    const agg = aggregateUniqueValidHours(parsed);

    if (agg.validHours < min24hHours || parsed.length < CPCB_ROLLING_WINDOW_HOURS) {
      return {
        maxRolling8h: null,
        validHours: agg.validHours,
        completeBlocks: 0,
        rejectedBlocks: 0,
        duplicateTimestamps: agg.duplicateTimestamps,
      };
    }

    const epochCounts = new Map<number, number>();
    for (const obs of parsed) {
      epochCounts.set(obs.epochMs, (epochCounts.get(obs.epochMs) ?? 0) + 1);
    }

    let maxAvg: number | null = null;
    let completeBlocks = 0;
    let rejectedBlocks = 0;

    for (let i = 0; i <= parsed.length - CPCB_ROLLING_WINDOW_HOURS; i++) {
      const windowSlice = parsed.slice(i, i + CPCB_ROLLING_WINDOW_HOURS);
      let blockValid = true;
      let sum = 0;

      for (let k = 0; k < CPCB_ROLLING_WINDOW_HOURS; k++) {
        const current = windowSlice[k];
        if (current.value === null) {
          blockValid = false;
          break;
        }
        if ((epochCounts.get(current.epochMs) ?? 0) > 1) {
          blockValid = false;
          break;
        }
        if (k > 0) {
          const deltaMs = current.epochMs - windowSlice[k - 1].epochMs;
          if (deltaMs !== HOUR_MS) {
            blockValid = false;
            break;
          }
        }
        sum += current.value;
      }

      if (!blockValid) {
        rejectedBlocks += 1;
        continue;
      }

      completeBlocks += 1;
      const avg = sum / CPCB_ROLLING_WINDOW_HOURS;
      if (maxAvg === null || avg > maxAvg) {
        maxAvg = avg;
      }
    }

    return {
      maxRolling8h: maxAvg !== null ? Math.round(maxAvg * 1000) / 1000 : null,
      validHours: agg.validHours,
      completeBlocks,
      rejectedBlocks,
      duplicateTimestamps: agg.duplicateTimestamps,
    };
  }

  const normalized = hourlyValues.map((v) => normalizeNumericReading(v));
  const validHours = normalized.filter((v): v is number => v !== null).length;

  if (validHours < min24hHours || normalized.length < CPCB_ROLLING_WINDOW_HOURS) {
    return {
      maxRolling8h: null,
      validHours,
      completeBlocks: 0,
      rejectedBlocks: 0,
      duplicateTimestamps: 0,
    };
  }

  let maxAvg: number | null = null;
  let completeBlocks = 0;
  let rejectedBlocks = 0;

  for (let i = 0; i <= normalized.length - CPCB_ROLLING_WINDOW_HOURS; i++) {
    const windowSlice = normalized.slice(i, i + CPCB_ROLLING_WINDOW_HOURS);
    if (windowSlice.some((v) => v === null)) {
      rejectedBlocks += 1;
      continue;
    }
    completeBlocks += 1;
    const avg =
      (windowSlice as number[]).reduce((acc, v) => acc + v, 0) / CPCB_ROLLING_WINDOW_HOURS;
    if (maxAvg === null || avg > maxAvg) {
      maxAvg = avg;
    }
  }

  return {
    maxRolling8h: maxAvg !== null ? Math.round(maxAvg * 1000) / 1000 : null,
    validHours,
    completeBlocks,
    rejectedBlocks,
    duplicateTimestamps: 0,
  };
}

/**
 * Parses an Open-Meteo Asia/Kolkata timestamp ("YYYY-MM-DDTHH:MM" or ISO with offset) into epoch ms.
 */
export function parseIstTimestampToEpochMs(isoOrLocal: string): number | null {
  if (typeof isoOrLocal !== 'string' || isoOrLocal.trim().length < 13) {
    return null;
  }
  const trimmed = isoOrLocal.trim();
  const normalized = /[zZ]|[+-]\d{2}:\d{2}$/.test(trimmed)
    ? trimmed
    : trimmed.length === 16
      ? `${trimmed}:00+05:30`
      : `${trimmed}+05:30`;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Selects strictly the preceding 24-hour window `(refMs - 24h, refMs]` ending at or before
 * `referenceTimeIso`, preserving full timestamp-to-index bindings without silently compacting
 * gaps or truncating away duplicate/irregular records.
 *
 * Guarantees ZERO future forecast timestamps (`t > referenceEpochMs`) are ever included in
 * historical rolling-average calculations.
 */
export function extractPreceding24HourWindow(
  times: unknown[],
  referenceTimeIso: string
): Preceding24HourWindow {
  const refMs = parseIstTimestampToEpochMs(referenceTimeIso);
  if (refMs === null) {
    return {
      indices: [],
      entries: [],
      windowStartIso: null,
      windowEndIso: null,
      duplicateTimestampCount: 0,
      duplicateEpochMs: [],
    };
  }

  const windowStartBoundaryMs = refMs - 24 * HOUR_MS;
  const matched: HistoricalWindowEntry[] = [];

  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    if (typeof t !== 'string') continue;
    const tMs = parseIstTimestampToEpochMs(t);
    if (tMs === null) continue;
    // Strictly historical/current: (refMs - 24h, refMs] — NEVER include future timestamps (> refMs)
    if (tMs > windowStartBoundaryMs && tMs <= refMs) {
      matched.push({ index: i, epochMs: tMs, timestampIso: t });
    }
  }

  matched.sort((a, b) => a.epochMs - b.epochMs || a.index - b.index);

  const counts = new Map<number, number>();
  for (const entry of matched) {
    counts.set(entry.epochMs, (counts.get(entry.epochMs) ?? 0) + 1);
  }

  const duplicateEpochMs: number[] = [];
  let duplicateTimestampCount = 0;
  for (const [epochMs, count] of counts.entries()) {
    if (count > 1) {
      duplicateEpochMs.push(epochMs);
      duplicateTimestampCount += count - 1;
    }
  }

  return {
    indices: matched.map((m) => m.index),
    entries: matched,
    windowStartIso: matched.length > 0 ? matched[0].timestampIso : null,
    windowEndIso: matched.length > 0 ? matched[matched.length - 1].timestampIso : null,
    duplicateTimestampCount,
    duplicateEpochMs,
  };
}

export interface CpcbPollutantInput {
  averagedValue: number | null;
  instantaneousValue?: number | null;
  validHoursIn24hWindow?: number;
  status?: PollutantDataStatus;
  statusNote?: string;
}

/**
 * Aggregates CPCB-method AQI across all 8 official pollutants enforcing:
 * - Minimum 3 pollutants with valid sub-indices
 * - At least one valid particulate sub-index (PM2.5 or PM10)
 * - Overall AQI = max(valid sub-indices), dominant pollutant = pollutant(s) achieving the max.
 */
export function computeCpcbNaqiFromAveraged(
  inputs: Partial<Record<CpcbPollutantId, CpcbPollutantInput>>,
  options: {
    dataOrigin?: 'modelled' | 'measured' | 'estimated';
    windowStartIst?: string | null;
    windowEndIst?: string | null;
  } = {}
): {
  value: number | null;
  dominantPollutant: string;
  methodology: CpcbMethodologySummary;
} {
  const dataOrigin = options.dataOrigin ?? 'modelled';
  const pollutants: CpcbPollutantDetail[] = [];

  for (const id of CPCB_POLLUTANT_ORDER) {
    const spec = CPCB_POLLUTANT_SPECS[id];
    const input = inputs[id];
    const averagedValue =
      input &&
      typeof input.averagedValue === 'number' &&
      Number.isFinite(input.averagedValue) &&
      input.averagedValue >= 0
        ? Math.round(input.averagedValue * 1000) / 1000
        : null;
    const instantaneousValue =
      input &&
      typeof input.instantaneousValue === 'number' &&
      Number.isFinite(input.instantaneousValue) &&
      input.instantaneousValue >= 0
        ? Math.round(input.instantaneousValue * 1000) / 1000
        : null;
    const validHours = input?.validHoursIn24hWindow ?? (averagedValue !== null ? 24 : 0);
    const subIndex = computeCpcbSubIndex(id, averagedValue);

    let status: PollutantDataStatus;
    if (input?.status) {
      status = input.status;
    } else if (subIndex !== null) {
      status = dataOrigin;
    } else if (validHours > 0 || instantaneousValue !== null) {
      status = 'insufficient_data';
    } else {
      status = 'unavailable';
    }

    const defaultNote =
      status === 'unavailable'
        ? 'Not provided by current data source.'
        : status === 'insufficient_data'
          ? `Only ${validHours}/${CPCB_MIN_HOURS_IN_24H} required hourly readings available in preceding 24h window.`
          : status === 'modelled'
            ? `Open-Meteo CAMS modelled ${spec.averagingPeriodLabel} (${validHours}/24h valid).`
            : status === 'estimated'
              ? `Simulated demo ${spec.averagingPeriodLabel} (${validHours}/24h).`
              : `Measured ${spec.averagingPeriodLabel} (${validHours}/24h valid).`;

    pollutants.push({
      id,
      name: spec.name,
      formula: spec.formula,
      averagingPeriod: spec.averagingPeriod,
      averagingPeriodLabel: spec.averagingPeriodLabel,
      unit: spec.unit,
      instantaneousValue,
      averagedValue,
      subIndex,
      validHoursIn24hWindow: validHours,
      minimumHoursRequired: CPCB_MIN_HOURS_IN_24H,
      status,
      statusNote: input?.statusNote ?? defaultNote,
      cpcbLimitReference: spec.cpcbLimitReference,
    });
  }

  const validPollutants = pollutants.filter((p) => p.subIndex !== null);
  const hasRequiredParticulate = validPollutants.some(
    (p) => p.id === 'pm2_5' || p.id === 'pm10'
  );
  const isSufficient =
    validPollutants.length >= CPCB_MIN_POLLUTANTS_FOR_AQI && hasRequiredParticulate;

  let value: number | null = null;
  let dominantPollutant = 'Unavailable';
  let insufficiencyReason: string | null = null;

  if (isSufficient) {
    let maxSub = -1;
    for (const p of validPollutants) {
      if (p.subIndex !== null && p.subIndex > maxSub) {
        maxSub = p.subIndex;
      }
    }
    value = maxSub;
    const leaders = validPollutants.filter((p) => p.subIndex === maxSub).map((p) => p.name);
    dominantPollutant = leaders.join(' / ');
  } else {
    const reasons: string[] = [];
    if (validPollutants.length < CPCB_MIN_POLLUTANTS_FOR_AQI) {
      reasons.push(
        `only ${validPollutants.length} of minimum ${CPCB_MIN_POLLUTANTS_FOR_AQI} pollutants met the 16-hour CPCB completeness requirement`
      );
    }
    if (!hasRequiredParticulate) {
      reasons.push('neither PM2.5 nor PM10 met the 16-hour CPCB completeness requirement');
    }
    insufficiencyReason = `CPCB-method AQI withheld because ${reasons.join(' and ')}. Available individual pollutant values are shown below.`;
  }

  const displayLabel =
    dataOrigin === 'estimated'
      ? SIMULATED_CPCB_DEMO_LABEL
      : INDICATIVE_CPCB_MODELLED_LABEL;

  const unavailableNames = pollutants
    .filter((p) => p.status === 'unavailable')
    .map((p) => p.formula);

  const disclaimer =
    dataOrigin === 'estimated'
      ? 'Simulated winter-smog snapshot using CPCB breakpoints for preview only after a failed live fetch. Not live or official regulatory measurements.'
      : `Indicative estimate calculated using official CPCB 8-pollutant breakpoints, 24h averages (PM2.5, PM10, NO2, SO2, NH3, Pb), and 24h max 8h rolling averages (CO, O3) with >=16h data completeness on Open-Meteo/CAMS modelled atmospheric data${
          unavailableNames.length > 0 ? ` (${unavailableNames.join(', ')} unavailable in CAMS Global over India)` : ''
        }. Not an official calibrated CPCB CAAQMS regulatory station reading.`;

  return {
    value,
    dominantPollutant,
    methodology: {
      displayLabel,
      isOfficialCpcbMeasurement: false,
      dataOrigin,
      isSufficient,
      insufficiencyReason,
      validPollutantCount: validPollutants.length,
      totalOfficialPollutants: 8,
      hasRequiredParticulate,
      averagingWindowStartIst: options.windowStartIst ?? null,
      averagingWindowEndIst: options.windowEndIst ?? null,
      timezone: 'Asia/Kolkata',
      disclaimer,
      pollutants,
    },
  };
}

export function classifyAqi(value: number | null, indexType: AqiIndexType): AqiClassification {
  if (value === null || !Number.isFinite(value)) {
    return {
      indexType,
      value: null,
      level: 'unavailable',
      label: 'Unavailable',
      shortGuidance:
        indexType === 'india_naqi'
          ? 'Insufficient historical pollutant data to compute a CPCB-method AQI estimate. Review individual pollutant readings below.'
          : 'Live reading unavailable for this index.',
      accentHex: '#486268',
      surfaceClass: 'bg-[#EAF2F4]',
      textClass: 'text-[#3E5A60]',
      borderClass: 'border-[#D4E1E5]',
      meterPercent: 0,
    };
  }

  if (indexType === 'india_naqi') {
    const meterPercent = Math.min(100, Math.max(4, Math.round((value / 500) * 100)));
    if (value <= 50) {
      return {
        indexType,
        value,
        level: 'good',
        label: 'Good',
        shortGuidance: 'Minimal air quality impact for most households.',
        accentHex: '#157A5E',
        surfaceClass: 'bg-[#E6F4EF]',
        textClass: 'text-[#0F513E]',
        borderClass: 'border-[#B8DFD1]',
        meterPercent,
      };
    }
    if (value <= 100) {
      return {
        indexType,
        value,
        level: 'satisfactory',
        label: 'Satisfactory',
        shortGuidance: 'Minor breathing discomfort possible for highly sensitive individuals.',
        accentHex: '#2E7D32',
        surfaceClass: 'bg-[#ECF5EB]',
        textClass: 'text-[#1E5622]',
        borderClass: 'border-[#C2DFBE]',
        meterPercent,
      };
    }
    if (value <= 200) {
      return {
        indexType,
        value,
        level: 'moderate',
        label: 'Moderately Polluted',
        shortGuidance:
          'Breathing discomfort possible for children, seniors, and people with asthma or heart conditions.',
        accentHex: '#B45309',
        surfaceClass: 'bg-[#FEF4E6]',
        textClass: 'text-[#853D06]',
        borderClass: 'border-[#F2D19E]',
        meterPercent,
      };
    }
    if (value <= 300) {
      return {
        indexType,
        value,
        level: 'poor',
        label: 'Poor',
        shortGuidance:
          'Breathing discomfort on prolonged outdoor exposure; shift strenuous activity indoors.',
        accentHex: '#C2410C',
        surfaceClass: 'bg-[#FCEEE8]',
        textClass: 'text-[#8A2E08]',
        borderClass: 'border-[#F0BFA9]',
        meterPercent,
      };
    }
    if (value <= 400) {
      return {
        indexType,
        value,
        level: 'very_poor',
        label: 'Very Poor',
        shortGuidance:
          'High respiratory load on prolonged exposure. Minimize outdoor time and seal indoor air.',
        accentHex: '#B91C1C',
        surfaceClass: 'bg-[#FDECEC]',
        textClass: 'text-[#881414]',
        borderClass: 'border-[#F2B5B5]',
        meterPercent,
      };
    }
    return {
      indexType,
      value,
      level: 'severe',
      label: 'Severe',
      shortGuidance:
        'Severe pollution affecting even healthy adults. Stay indoors with filtration and use well-fitted N95 masks if travel is unavoidable.',
      accentHex: '#6B21A8',
      surfaceClass: 'bg-[#F5ECFA]',
      textClass: 'text-[#521782]',
      borderClass: 'border-[#D9B8EE]',
      meterPercent,
    };
  }

  if (indexType === 'us_aqi') {
    const meterPercent = Math.min(100, Math.max(4, Math.round((value / 500) * 100)));
    if (value <= 50) {
      return {
        indexType,
        value,
        level: 'good',
        label: 'Good',
        shortGuidance: 'Air quality is satisfactory with little risk from outdoor air.',
        accentHex: '#157A5E',
        surfaceClass: 'bg-[#E6F4EF]',
        textClass: 'text-[#0F513E]',
        borderClass: 'border-[#B8DFD1]',
        meterPercent,
      };
    }
    if (value <= 100) {
      return {
        indexType,
        value,
        level: 'satisfactory',
        label: 'Moderate',
        shortGuidance: 'Acceptable air quality; unusually sensitive people should monitor symptoms.',
        accentHex: '#B45309',
        surfaceClass: 'bg-[#FEF4E6]',
        textClass: 'text-[#853D06]',
        borderClass: 'border-[#F2D19E]',
        meterPercent,
      };
    }
    if (value <= 150) {
      return {
        indexType,
        value,
        level: 'moderate',
        label: 'Unhealthy for Sensitive Groups',
        shortGuidance:
          'Children, seniors, and people with respiratory or heart sensitivity should reduce prolonged outdoor exertion.',
        accentHex: '#C2410C',
        surfaceClass: 'bg-[#FCEEE8]',
        textClass: 'text-[#8A2E08]',
        borderClass: 'border-[#F0BFA9]',
        meterPercent,
      };
    }
    if (value <= 200) {
      return {
        indexType,
        value,
        level: 'poor',
        label: 'Unhealthy',
        shortGuidance:
          'Everyone may experience irritation; avoid vigorous outdoor exercise and wear N95 in traffic.',
        accentHex: '#B91C1C',
        surfaceClass: 'bg-[#FDECEC]',
        textClass: 'text-[#881414]',
        borderClass: 'border-[#F2B5B5]',
        meterPercent,
      };
    }
    if (value <= 300) {
      return {
        indexType,
        value,
        level: 'very_poor',
        label: 'Very Unhealthy',
        shortGuidance: 'Health alert: limit outdoor exposure and prioritize clean indoor air.',
        accentHex: '#991B1B',
        surfaceClass: 'bg-[#FCEAEA]',
        textClass: 'text-[#731414]',
        borderClass: 'border-[#EBB0B0]',
        meterPercent,
      };
    }
    return {
      indexType,
      value,
      level: 'severe',
      label: 'Hazardous',
      shortGuidance:
        'Emergency-level particulate conditions. Stay indoors and seek medical help for any breathing distress.',
      accentHex: '#6B21A8',
      surfaceClass: 'bg-[#F5ECFA]',
      textClass: 'text-[#521782]',
      borderClass: 'border-[#D9B8EE]',
      meterPercent,
    };
  }

  // European AQI (0–100+ scale)
  const meterPercent = Math.min(100, Math.max(4, Math.round((value / 120) * 100)));
  if (value <= 20) {
    return {
      indexType,
      value,
      level: 'good',
      label: 'Good',
      shortGuidance: 'Clean outdoor air suitable for regular activities.',
      accentHex: '#157A5E',
      surfaceClass: 'bg-[#E6F4EF]',
      textClass: 'text-[#0F513E]',
      borderClass: 'border-[#B8DFD1]',
      meterPercent,
    };
  }
  if (value <= 40) {
    return {
      indexType,
      value,
      level: 'satisfactory',
      label: 'Fair',
      shortGuidance: 'Generally fair air; sensitive groups can proceed with awareness.',
      accentHex: '#2E7D32',
      surfaceClass: 'bg-[#ECF5EB]',
      textClass: 'text-[#1E5622]',
      borderClass: 'border-[#C2DFBE]',
      meterPercent,
    };
  }
  if (value <= 60) {
    return {
      indexType,
      value,
      level: 'moderate',
      label: 'Moderate',
      shortGuidance: 'Sensitive groups should moderate intense outdoor exertion.',
      accentHex: '#B45309',
      surfaceClass: 'bg-[#FEF4E6]',
      textClass: 'text-[#853D06]',
      borderClass: 'border-[#F2D19E]',
      meterPercent,
    };
  }
  if (value <= 80) {
    return {
      indexType,
      value,
      level: 'poor',
      label: 'Poor',
      shortGuidance: 'Consider shortening outdoor exercise and closing windows during traffic peaks.',
      accentHex: '#C2410C',
      surfaceClass: 'bg-[#FCEEE8]',
      textClass: 'text-[#8A2E08]',
      borderClass: 'border-[#F0BFA9]',
      meterPercent,
    };
  }
  if (value <= 100) {
    return {
      indexType,
      value,
      level: 'very_poor',
      label: 'Very Poor',
      shortGuidance: 'Avoid prolonged outdoor physical activity; run indoor filtration if available.',
      accentHex: '#B91C1C',
      surfaceClass: 'bg-[#FDECEC]',
      textClass: 'text-[#881414]',
      borderClass: 'border-[#F2B5B5]',
      meterPercent,
    };
  }
  return {
    indexType,
    value,
    level: 'severe',
    label: 'Extremely Poor',
    shortGuidance:
      'High pollution hazard. Stay indoors and protect airways with N95 filtration if you must step out.',
    accentHex: '#6B21A8',
    surfaceClass: 'bg-[#F5ECFA]',
    textClass: 'text-[#521782]',
    borderClass: 'border-[#D9B8EE]',
    meterPercent,
  };
}

export function formatIstTimestamp(isoOrLocal: string): string {
  const normalized = /[zZ]|[+-]\d{2}:\d{2}$/.test(isoOrLocal)
    ? isoOrLocal
    : isoOrLocal.length === 16
      ? `${isoOrLocal}:00+05:30`
      : `${isoOrLocal}+05:30`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return `${isoOrLocal} IST`;
  }
  const formatter = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${formatter.format(date)} IST`;
}

export function formatHourLabelIst(isoLocal: string): string {
  const match = isoLocal.match(/T(\d{2}:\d{2})/);
  if (match) {
    return `${match[1]} IST`;
  }
  return isoLocal;
}

export function getFreshnessLabel(
  fetchedAtIso: string,
  nowMs: number = Date.now()
): {
  label: string;
  isStale: boolean;
} {
  const fetchedMs = new Date(fetchedAtIso).getTime();
  if (Number.isNaN(fetchedMs)) {
    return { label: 'Timestamp unknown', isStale: true };
  }
  const diffMin = Math.max(0, Math.round((nowMs - fetchedMs) / 60000));
  if (diffMin < 2) {
    return { label: 'Fresh · updated just now', isStale: false };
  }
  if (diffMin < 45) {
    return { label: `Fresh · updated ${diffMin} min ago`, isStale: false };
  }
  return { label: `Aging · updated ${diffMin} min ago — refresh recommended`, isStale: true };
}

function parseFiniteNonNegative(val: unknown): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
    return null;
  }
  return Math.round(val * 100) / 100;
}

interface RawOpenMeteoPayload {
  latitude?: unknown;
  longitude?: unknown;
  current_units?: Record<string, unknown>;
  hourly_units?: Record<string, unknown>;
  current?: Record<string, unknown>;
  hourly?: {
    time?: unknown;
    pm2_5?: unknown;
    pm10?: unknown;
    us_aqi?: unknown;
    european_aqi?: unknown;
    ozone?: unknown;
    nitrogen_dioxide?: unknown;
    sulphur_dioxide?: unknown;
    carbon_monoxide?: unknown;
    ammonia?: unknown;
  };
}

export function normalizeOpenMeteoResponse(
  raw: unknown,
  locationName: string,
  fetchedAtIso: string = new Date().toISOString()
): NormalizedAirQuality {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Malformed air-quality response: expected JSON object.');
  }

  const data = raw as RawOpenMeteoPayload;
  if (!data.current || typeof data.current !== 'object') {
    throw new Error('Malformed air-quality response: missing current readings.');
  }

  const lat =
    typeof data.latitude === 'number' && Number.isFinite(data.latitude) ? data.latitude : null;
  const lon =
    typeof data.longitude === 'number' && Number.isFinite(data.longitude) ? data.longitude : null;
  if (lat === null || lon === null) {
    throw new Error('Malformed air-quality response: invalid coordinates.');
  }

  const timeRaw = data.current.time;
  if (typeof timeRaw !== 'string' || parseIstTimestampToEpochMs(timeRaw) === null) {
    throw new Error('Malformed air-quality response: missing or invalid measurement timestamp.');
  }

  // Validate CO unit from Open-Meteo metadata (defaults to µg/m³ per Open-Meteo specification)
  const rawCoUnit = normalizeConcentrationUnit(
    data.hourly_units?.carbon_monoxide ?? data.current_units?.carbon_monoxide
  );
  const coIsAlreadyMg = rawCoUnit === 'mg/m³';

  const currentCoRaw = parseFiniteNonNegative(data.current.carbon_monoxide);
  const currentCoMg =
    currentCoRaw === null
      ? null
      : coIsAlreadyMg
        ? Math.round(currentCoRaw * 1000) / 1000
        : convertCoUgM3ToMgM3(currentCoRaw);
  const currentCoUg =
    currentCoRaw === null ? null : coIsAlreadyMg ? Math.round(currentCoRaw * 1000) : currentCoRaw;

  const current: PollutantReadings = {
    pm2_5: parseFiniteNonNegative(data.current.pm2_5),
    pm10: parseFiniteNonNegative(data.current.pm10),
    ozone: parseFiniteNonNegative(data.current.ozone),
    nitrogen_dioxide: parseFiniteNonNegative(data.current.nitrogen_dioxide),
    sulphur_dioxide: parseFiniteNonNegative(data.current.sulphur_dioxide),
    carbon_monoxide_ug_m3: currentCoUg,
    carbon_monoxide_mg_m3: currentCoMg,
    ammonia: parseFiniteNonNegative(data.current.ammonia),
    lead: null, // Not provided by Open-Meteo CAMS
  };

  const usAqi = parseFiniteNonNegative(data.current.us_aqi);
  const euAqi = parseFiniteNonNegative(data.current.european_aqi);

  if (
    current.pm2_5 === null &&
    current.pm10 === null &&
    usAqi === null &&
    euAqi === null
  ) {
    throw new Error(
      'Malformed air-quality response: all core pollutant values are null or invalid.'
    );
  }

  // Extract strictly the preceding 24-hour window (t <= current.time) — zero future leakage,
  // preserving full timestamp-to-observation bindings for continuity & duplicate validation
  const times = data.hourly && Array.isArray(data.hourly.time) ? data.hourly.time : [];
  const { entries: historicalEntries, windowStartIso, windowEndIso } =
    extractPreceding24HourWindow(times, timeRaw);

  const pickHistoricalSeries = (arr: unknown): TimestampedObservation[] => {
    if (!Array.isArray(arr)) return [];
    return historicalEntries.map((entry) => ({
      timestampIso: entry.timestampIso,
      epochMs: entry.epochMs,
      value: parseFiniteNonNegative(arr[entry.index]),
    }));
  };

  const pm25Hist = pickHistoricalSeries(data.hourly?.pm2_5);
  const pm10Hist = pickHistoricalSeries(data.hourly?.pm10);
  const no2Hist = pickHistoricalSeries(data.hourly?.nitrogen_dioxide);
  const so2Hist = pickHistoricalSeries(data.hourly?.sulphur_dioxide);
  const o3Hist = pickHistoricalSeries(data.hourly?.ozone);
  const nh3Hist = pickHistoricalSeries(data.hourly?.ammonia);
  const coHistRaw = pickHistoricalSeries(data.hourly?.carbon_monoxide);
  const coHistMg: TimestampedObservation[] = coHistRaw.map((obs) => ({
    timestampIso: obs.timestampIso,
    epochMs: obs.epochMs,
    value: obs.value === null ? null : coIsAlreadyMg ? obs.value : convertCoUgM3ToMgM3(obs.value),
  }));

  const pm25Avg = compute24HourAverage(pm25Hist);
  const pm10Avg = compute24HourAverage(pm10Hist);
  const no2Avg = compute24HourAverage(no2Hist);
  const so2Avg = compute24HourAverage(so2Hist);
  const nh3Avg = compute24HourAverage(nh3Hist);
  const o3Avg = computeMax8HourRollingAverage(o3Hist);
  const coAvg = computeMax8HourRollingAverage(coHistMg);

  const cpcbResult = computeCpcbNaqiFromAveraged(
    {
      pm2_5: {
        averagedValue: pm25Avg.average,
        instantaneousValue: current.pm2_5,
        validHoursIn24hWindow: pm25Avg.validHours,
      },
      pm10: {
        averagedValue: pm10Avg.average,
        instantaneousValue: current.pm10,
        validHoursIn24hWindow: pm10Avg.validHours,
      },
      no2: {
        averagedValue: no2Avg.average,
        instantaneousValue: current.nitrogen_dioxide,
        validHoursIn24hWindow: no2Avg.validHours,
      },
      so2: {
        averagedValue: so2Avg.average,
        instantaneousValue: current.sulphur_dioxide ?? null,
        validHoursIn24hWindow: so2Avg.validHours,
      },
      co: {
        averagedValue: coAvg.maxRolling8h,
        instantaneousValue: current.carbon_monoxide_mg_m3 ?? null,
        validHoursIn24hWindow: coAvg.validHours,
        statusNote:
          coAvg.maxRolling8h !== null
            ? `Open-Meteo CAMS modelled 8-hour max rolling average (converted µg/m³ → mg/m³; ${coAvg.validHours}/24h valid, ${coAvg.completeBlocks} complete 60-min contiguous 8h blocks).`
            : coAvg.validHours > 0
              ? `Insufficient strictly contiguous 8-hour blocks (exact 60-min hourly intervals without duplicates required) or <16 distinct valid hours (${coAvg.validHours}/24h valid).`
              : 'Not available from Open-Meteo response.',
      },
      o3: {
        averagedValue: o3Avg.maxRolling8h,
        instantaneousValue: current.ozone,
        validHoursIn24hWindow: o3Avg.validHours,
        statusNote:
          o3Avg.maxRolling8h !== null
            ? `Open-Meteo CAMS modelled 8-hour max rolling average (${o3Avg.validHours}/24h valid, ${o3Avg.completeBlocks} complete 60-min contiguous 8h blocks).`
            : o3Avg.validHours > 0
              ? `Insufficient strictly contiguous 8-hour blocks (exact 60-min hourly intervals without duplicates required) or <16 distinct valid hours (${o3Avg.validHours}/24h valid).`
              : 'Not available from Open-Meteo response.',
      },
      nh3: {
        averagedValue: nh3Avg.average,
        instantaneousValue: current.ammonia ?? null,
        validHoursIn24hWindow: nh3Avg.validHours,
        status: nh3Avg.average !== null ? 'modelled' : 'unavailable',
        statusNote:
          nh3Avg.average !== null
            ? `Open-Meteo CAMS modelled 24-hour average (${nh3Avg.validHours}/24h valid).`
            : 'Unavailable in Open-Meteo CAMS Global model over India (not substituted with zero).',
      },
      pb: {
        averagedValue: null,
        instantaneousValue: null,
        validHoursIn24hWindow: 0,
        status: 'unavailable',
        statusNote:
          'Lead (Pb) is not provided by Open-Meteo CAMS (requires laboratory/station particulate analysis).',
      },
    },
    {
      dataOrigin: 'modelled',
      windowStartIst: windowStartIso ? formatIstTimestamp(windowStartIso) : null,
      windowEndIst: windowEndIso ? formatIstTimestamp(windowEndIso) : null,
    }
  );

  // Build next-24h future forecast strip strictly for hours >= current reference hour
  const hourlyForecast: HourlyAirPoint[] = [];
  if (times.length > 0) {
    const pm25Arr = Array.isArray(data.hourly?.pm2_5) ? data.hourly.pm2_5 : [];
    const pm10Arr = Array.isArray(data.hourly?.pm10) ? data.hourly.pm10 : [];
    const usArr = Array.isArray(data.hourly?.us_aqi) ? data.hourly.us_aqi : [];
    const euArr = Array.isArray(data.hourly?.european_aqi) ? data.hourly.european_aqi : [];

    const currentHourPrefix = timeRaw.slice(0, 13);
    let startIdx = times.findIndex(
      (t) => typeof t === 'string' && t.slice(0, 13) >= currentHourPrefix
    );
    if (startIdx < 0) startIdx = 0;

    const endIdx = Math.min(times.length, startIdx + 24);
    for (let i = startIdx; i < endIdx; i++) {
      const t = times[i];
      if (typeof t !== 'string') continue;
      hourlyForecast.push({
        timeIso: t,
        hourLabelIst: formatHourLabelIst(t),
        pm2_5: parseFiniteNonNegative(pm25Arr[i]),
        pm10: parseFiniteNonNegative(pm10Arr[i]),
        us_aqi: parseFiniteNonNegative(usArr[i]),
        european_aqi: parseFiniteNonNegative(euArr[i]),
        // Single-hour future points are NOT 24-hour CPCB NAQI values
        india_naqi: null,
      });
    }
  }

  // Find lowest and highest 3-hour PM2.5 windows from next 24h forecast
  let lowestExposureWindow: NormalizedAirQuality['lowestExposureWindow'] = null;
  let peakPollutionWindow: NormalizedAirQuality['peakPollutionWindow'] = null;

  if (hourlyForecast.length >= 3) {
    let bestAvg = Number.POSITIVE_INFINITY;
    let bestIdx = -1;
    let worstAvg = -1;
    let worstIdx = -1;

    for (let i = 0; i <= hourlyForecast.length - 3; i++) {
      const slice = hourlyForecast.slice(i, i + 3);
      if (slice.some((pt) => pt.pm2_5 === null)) continue;
      const avg = ((slice[0].pm2_5 ?? 0) + (slice[1].pm2_5 ?? 0) + (slice[2].pm2_5 ?? 0)) / 3;
      if (avg < bestAvg) {
        bestAvg = avg;
        bestIdx = i;
      }
      if (avg > worstAvg) {
        worstAvg = avg;
        worstIdx = i;
      }
    }

    if (bestIdx >= 0) {
      const startLabel = hourlyForecast[bestIdx].hourLabelIst;
      const endLabel = hourlyForecast[bestIdx + 2].hourLabelIst;
      const roundedAvg = Math.round(bestAvg * 10) / 10;
      lowestExposureWindow = {
        startLabel,
        endLabel,
        avgPm25: roundedAvg,
        summary: `Forecast shows relatively lower PM2.5 (~${roundedAvg} µg/m³) between ${startLabel} and ${endLabel}.`,
      };
    }

    if (worstIdx >= 0) {
      const startLabel = hourlyForecast[worstIdx].hourLabelIst;
      const endLabel = hourlyForecast[worstIdx + 2].hourLabelIst;
      const roundedAvg = Math.round(worstAvg * 10) / 10;
      peakPollutionWindow = {
        startLabel,
        endLabel,
        avgPm25: roundedAvg,
        summary: `Highest forecast PM2.5 (~${roundedAvg} µg/m³) expected between ${startLabel} and ${endLabel}.`,
      };
    }
  }

  return {
    locationName,
    latitude: lat,
    longitude: lon,
    source: 'Open-Meteo Air Quality API (CAMS Global Atmospheric Model)',
    isDemoData: false,
    measurementTimeIso: timeRaw,
    measurementTimeIstLabel: formatIstTimestamp(timeRaw),
    fetchedAtIso,
    fetchedAtIstLabel: formatIstTimestamp(fetchedAtIso),
    current,
    indices: {
      india_naqi: cpcbResult.value,
      us_aqi: usAqi !== null ? Math.round(usAqi) : null,
      european_aqi: euAqi !== null ? Math.round(euAqi) : null,
    },
    dominantPollutant: cpcbResult.dominantPollutant,
    cpcbMethodology: cpcbResult.methodology,
    hourlyForecast,
    lowestExposureWindow,
    peakPollutionWindow,
  };
}

/**
 * Explicit simulated winter smog snapshot — ONLY offered to the user after a real live-fetch failure.
 */
export function buildExplicitDemoAirQuality(
  locationName: string,
  latitude: number,
  longitude: number
): NormalizedAirQuality {
  const nowIso = new Date().toISOString();
  const basePm25 = 168.4;
  const current: PollutantReadings = {
    pm2_5: basePm25,
    pm10: 274.0,
    ozone: 54.2,
    nitrogen_dioxide: 68.5,
    sulphur_dioxide: 28.4,
    carbon_monoxide_ug_m3: 1850,
    carbon_monoxide_mg_m3: 1.85,
    ammonia: null,
    lead: null,
  };

  const cpcbResult = computeCpcbNaqiFromAveraged(
    {
      pm2_5: { averagedValue: 168.4, instantaneousValue: 168.4, validHoursIn24hWindow: 24 },
      pm10: { averagedValue: 274.0, instantaneousValue: 274.0, validHoursIn24hWindow: 24 },
      no2: { averagedValue: 68.5, instantaneousValue: 68.5, validHoursIn24hWindow: 24 },
      so2: { averagedValue: 28.4, instantaneousValue: 28.4, validHoursIn24hWindow: 24 },
      co: { averagedValue: 1.85, instantaneousValue: 1.85, validHoursIn24hWindow: 24 },
      o3: { averagedValue: 54.2, instantaneousValue: 54.2, validHoursIn24hWindow: 24 },
      nh3: {
        averagedValue: null,
        instantaneousValue: null,
        validHoursIn24hWindow: 0,
        status: 'unavailable',
      },
      pb: {
        averagedValue: null,
        instantaneousValue: null,
        validHoursIn24hWindow: 0,
        status: 'unavailable',
      },
    },
    {
      dataOrigin: 'estimated',
      windowStartIst: 'Simulated 24h window',
      windowEndIst: `${formatIstTimestamp(nowIso)} (Simulated)`,
    }
  );

  const hourlyPattern = [
    185, 192, 198, 178, 152, 128, 114, 108, 118, 134, 156, 174, 188, 204, 212, 205, 195, 184, 176,
    169, 162, 158, 164, 172,
  ];
  const hourlyForecast: HourlyAirPoint[] = hourlyPattern.map((pm25, idx) => {
    const hourStr = String((7 + idx) % 24).padStart(2, '0');
    const pm10 = Math.round(pm25 * 1.6);
    return {
      timeIso: `2026-11-21T${hourStr}:00`,
      hourLabelIst: `${hourStr}:00 IST`,
      pm2_5: pm25,
      pm10,
      us_aqi: Math.min(500, Math.round(pm25 * 1.35)),
      european_aqi: Math.min(140, Math.round(pm25 * 0.65)),
      india_naqi: null,
    };
  });

  return {
    locationName,
    latitude,
    longitude,
    source: 'SIMULATED DEMO SNAPSHOT (Winter Smog Example — Not Live Readings)',
    isDemoData: true,
    measurementTimeIso: nowIso,
    measurementTimeIstLabel: `${formatIstTimestamp(nowIso)} (Simulated)`,
    fetchedAtIso: nowIso,
    fetchedAtIstLabel: `${formatIstTimestamp(nowIso)} (Simulated)`,
    current,
    indices: {
      india_naqi: cpcbResult.value,
      us_aqi: 218,
      european_aqi: 109,
    },
    dominantPollutant: cpcbResult.dominantPollutant,
    cpcbMethodology: cpcbResult.methodology,
    hourlyForecast,
    lowestExposureWindow: {
      startLabel: '13:00 IST',
      endLabel: '15:00 IST',
      avgPm25: 113.3,
      summary: 'Simulated afternoon dip (~113.3 µg/m³) between 13:00 IST and 15:00 IST.',
    },
    peakPollutionWindow: {
      startLabel: '20:00 IST',
      endLabel: '22:00 IST',
      avgPm25: 207.0,
      summary:
        'Simulated late-evening inversion peak (~207.0 µg/m³) between 20:00 IST and 22:00 IST.',
    },
  };
}
