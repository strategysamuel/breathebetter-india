import crypto from 'crypto';
import { INDIAN_CITIES } from '../src/data/cities.ts';
import { buildExplicitDemoAirQuality, classifyAqi } from '../src/lib/aqi.ts';
import { calculatePersonalRisk } from '../src/lib/riskEngine.ts';
import type {
  AqiIndexType,
  BudgetLevel,
  CommuteMode,
  HouseholdMemberFlag,
  IndoorResourceFlag,
  NormalizedAirQuality,
  OutdoorActivityFlag,
  PersonalRiskAssessment,
  UserProfile,
  WorkSchoolTiming,
} from '../src/types/airQuality.ts';
import type { OpenMeteoCache } from './openMeteoCache.ts';

const ALLOWED_INDICES = new Set<AqiIndexType>(['india_naqi', 'us_aqi', 'european_aqi']);
const ALLOWED_HOUSEHOLD = new Set<HouseholdMemberFlag>([
  'children',
  'seniors',
  'asthma_respiratory',
  'heart_condition',
  'pregnant',
]);
const ALLOWED_COMMUTE = new Set<CommuteMode>([
  'car',
  'two_wheeler',
  'metro',
  'bus',
  'metro_bus',
  'carpool_shared',
  'walk_cycle',
  'mixed_mode',
  'work_from_home',
]);
const ALLOWED_OUTDOOR = new Set<OutdoorActivityFlag>([
  'morning_walk_jog',
  'school_playground',
  'market_errands',
  'evening_exercise',
  'mostly_indoors',
]);
const ALLOWED_TIMING = new Set<WorkSchoolTiming>([
  'early_morning',
  'standard_day',
  'late_shift',
  'flexible_home',
]);
const ALLOWED_RESOURCES = new Set<IndoorResourceFlag>([
  'closable_windows',
  'exhaust_fan',
  'hepa_purifier',
  'n95_masks',
  'wet_mop',
]);
const ALLOWED_BUDGET = new Set<BudgetLevel>(['low_cost', 'moderate', 'invest_filtration']);

export function sanitizePlainText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function parseCoordinateParam(raw: unknown, min: number, max: number): number | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 32) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < min || value > max) return null;
  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export interface ValidatedAiRequestInput {
  cityId: string;
  locationName: string;
  latitude: number;
  longitude: number;
  isDemoData: boolean;
  selectedIndex: AqiIndexType;
  profile: UserProfile;
  question?: string;
}

export type AiInputValidationResult =
  | { ok: true; value: ValidatedAiRequestInput }
  | {
      ok: false;
      errorCode: 'UNTRUSTED_CLIENT_CONTEXT' | 'INVALID_REQUEST';
      message: string;
    };

function validateEnumArray<T extends string>(
  raw: unknown,
  allowed: Set<T>,
  maxItems: number
): T[] | null {
  if (!Array.isArray(raw)) return null;
  if (raw.length > maxItems) return null;
  const out: T[] = [];
  const seen = new Set<T>();
  for (const item of raw) {
    if (typeof item !== 'string' || !allowed.has(item as T)) {
      return null;
    }
    const typed = item as T;
    if (!seen.has(typed)) {
      seen.add(typed);
      out.push(typed);
    }
  }
  return out;
}

/**
 * Validates AI request inputs strictly without trusting client-supplied environmental readings
 * or risk calculations. Explicitly rejects forged `air` or `risk` objects so attackers cannot
 * manipulate AQI values, pollutant readings, timestamps, or personal risk scores.
 */
export function validateAiRequestBody(
  body: unknown,
  options: { requireQuestion: boolean }
): AiInputValidationResult {
  if (!isPlainObject(body)) {
    return {
      ok: false,
      errorCode: 'INVALID_REQUEST',
      message: 'A valid JSON request body is required.',
    };
  }

  // P1-A: Explicitly reject client-supplied air quality or risk payloads (never trust client readings)
  if (body.air !== undefined || body.risk !== undefined) {
    return {
      ok: false,
      errorCode: 'UNTRUSTED_CLIENT_CONTEXT',
      message:
        'Client-supplied air quality and risk fields are not accepted. Provide validated location and household profile inputs so the server reconstructs authoritative readings.',
    };
  }

  const selectedIndex = body.selectedIndex as AqiIndexType;
  if (!ALLOWED_INDICES.has(selectedIndex)) {
    return {
      ok: false,
      errorCode: 'INVALID_REQUEST',
      message: 'A valid selectedIndex (india_naqi, us_aqi, or european_aqi) is required.',
    };
  }

  if (body.isDemoData !== undefined && typeof body.isDemoData !== 'boolean') {
    return {
      ok: false,
      errorCode: 'INVALID_REQUEST',
      message: 'isDemoData must be a boolean when provided.',
    };
  }
  const isDemoData = body.isDemoData === true;

  // Validate profile strictly
  const rawProfile = body.profile;
  if (!isPlainObject(rawProfile)) {
    return {
      ok: false,
      errorCode: 'INVALID_REQUEST',
      message: 'A validated household profile is required.',
    };
  }

  const commuteMode = rawProfile.commuteMode as CommuteMode;
  const workSchoolTiming = rawProfile.workSchoolTiming as WorkSchoolTiming;
  const budget = rawProfile.budget as BudgetLevel;
  if (
    !ALLOWED_COMMUTE.has(commuteMode) ||
    !ALLOWED_TIMING.has(workSchoolTiming) ||
    !ALLOWED_BUDGET.has(budget)
  ) {
    return {
      ok: false,
      errorCode: 'INVALID_REQUEST',
      message: 'Invalid household profile commute, timing, or budget value.',
    };
  }

  const durationRaw = rawProfile.commuteDurationMin;
  if (
    typeof durationRaw !== 'number' ||
    !Number.isFinite(durationRaw) ||
    durationRaw < 0 ||
    durationRaw > 180
  ) {
    return {
      ok: false,
      errorCode: 'INVALID_REQUEST',
      message: 'commuteDurationMin must be a finite number between 0 and 180.',
    };
  }

  const householdMembers = validateEnumArray(rawProfile.householdMembers, ALLOWED_HOUSEHOLD, 5);
  const outdoorActivities = validateEnumArray(rawProfile.outdoorActivities, ALLOWED_OUTDOOR, 5);
  const indoorResources = validateEnumArray(rawProfile.indoorResources, ALLOWED_RESOURCES, 5);
  if (!householdMembers || !outdoorActivities || !indoorResources) {
    return {
      ok: false,
      errorCode: 'INVALID_REQUEST',
      message: 'Household profile contains unrecognized or malformed array items.',
    };
  }

  // Resolve location strictly: prefer canonical server city directory when cityId matches;
  // otherwise validate finite coordinates strictly within [-90, 90] and [-180, 180].
  const rawLocation = isPlainObject(body.location) ? body.location : null;
  const requestedCityId =
    (typeof rawLocation?.cityId === 'string' ? rawLocation.cityId.trim() : '') ||
    (typeof rawProfile.cityId === 'string' ? rawProfile.cityId.trim() : '');

  const canonicalCity = INDIAN_CITIES.find((c) => c.id === requestedCityId) ?? null;

  let cityId: string;
  let locationName: string;
  let latitude: number;
  let longitude: number;

  if (canonicalCity && (!rawLocation || rawLocation.latitude === undefined)) {
    cityId = canonicalCity.id;
    locationName = canonicalCity.name;
    latitude = canonicalCity.latitude;
    longitude = canonicalCity.longitude;
  } else if (
    rawLocation &&
    typeof rawLocation.latitude === 'number' &&
    typeof rawLocation.longitude === 'number' &&
    Number.isFinite(rawLocation.latitude) &&
    Number.isFinite(rawLocation.longitude) &&
    rawLocation.latitude >= -90 &&
    rawLocation.latitude <= 90 &&
    rawLocation.longitude >= -180 &&
    rawLocation.longitude <= 180
  ) {
    if (
      canonicalCity &&
      Math.abs(rawLocation.latitude - canonicalCity.latitude) < 0.01 &&
      Math.abs(rawLocation.longitude - canonicalCity.longitude) < 0.01
    ) {
      cityId = canonicalCity.id;
      locationName = canonicalCity.name;
      latitude = canonicalCity.latitude;
      longitude = canonicalCity.longitude;
    } else {
      cityId = 'custom_geo';
      // Never allow arbitrary untrusted city names into LLM prompts — derive safe coordinate label
      locationName = `Selected Location (${rawLocation.latitude.toFixed(2)}N, ${rawLocation.longitude.toFixed(2)}E)`;
      latitude = rawLocation.latitude;
      longitude = rawLocation.longitude;
    }
  } else if (canonicalCity) {
    cityId = canonicalCity.id;
    locationName = canonicalCity.name;
    latitude = canonicalCity.latitude;
    longitude = canonicalCity.longitude;
  } else {
    return {
      ok: false,
      errorCode: 'INVALID_REQUEST',
      message: 'A valid Indian cityId or finite latitude/longitude coordinates are required.',
    };
  }

  const profile: UserProfile = {
    cityId,
    householdMembers,
    commuteMode,
    commuteDurationMin: Math.round(durationRaw),
    outdoorActivities,
    workSchoolTiming,
    indoorResources,
    budget,
  };

  let question: string | undefined;
  if (options.requireQuestion) {
    if (typeof body.question !== 'string') {
      return {
        ok: false,
        errorCode: 'INVALID_REQUEST',
        message: 'A short plain-text question (4–240 characters) is required.',
      };
    }
    const sanitized = sanitizePlainText(body.question, 240);
    if (sanitized.length < 4) {
      return {
        ok: false,
        errorCode: 'INVALID_REQUEST',
        message: 'A short plain-text question (4–240 characters) is required.',
      };
    }
    question = sanitized;
  }

  return {
    ok: true,
    value: {
      cityId,
      locationName,
      latitude,
      longitude,
      isDemoData,
      selectedIndex,
      profile,
      question,
    },
  };
}

export interface AuthoritativeAiContext {
  air: NormalizedAirQuality;
  risk: PersonalRiskAssessment;
  selectedIndex: AqiIndexType;
  selectedIndexCategory: string;
  profile: UserProfile;
  question?: string;
  serializedContextJson: string;
  requestFingerprint: string;
}

/**
 * Reconstructs authoritative air-quality readings and server-side personal risk assessment
 * from trusted backend data sources (cached Open-Meteo or server-built demo snapshot) and
 * the deterministic risk engine.
 */
export async function buildAuthoritativeAiContext(params: {
  input: ValidatedAiRequestInput;
  openMeteoCache: OpenMeteoCache;
  maxInputChars: number;
  signal?: AbortSignal;
}): Promise<AuthoritativeAiContext> {
  const { input, openMeteoCache, maxInputChars, signal } = params;

  const air: NormalizedAirQuality = input.isDemoData
    ? buildExplicitDemoAirQuality(input.locationName, input.latitude, input.longitude)
    : (
        await openMeteoCache.getOrFetch({
          lat: input.latitude,
          lon: input.longitude,
          cityLabel: input.locationName,
          signal,
        })
      ).data;

  const risk = calculatePersonalRisk(air, input.profile, input.selectedIndex);
  const selectedIndexValue = air.indices[input.selectedIndex];
  const classification = classifyAqi(selectedIndexValue, input.selectedIndex);

  const indexName =
    input.selectedIndex === 'india_naqi'
      ? 'Indicative CPCB-Method AQI Estimate (Modelled Data — NOT official CPCB station data)'
      : input.selectedIndex === 'us_aqi'
        ? 'US AQI (Modelled Data)'
        : 'European AQI (Modelled Data)';

  const contextPayload = {
    city: air.locationName,
    data_mode: air.isDemoData
      ? 'simulated demo data (explicitly non-live, NOT official CPCB measurements)'
      : 'live Open-Meteo modelled atmospheric data (NOT official CPCB ground-station measurements)',
    data_timestamp_ist: air.measurementTimeIstLabel,
    selected_aqi_index: indexName,
    aqi_value: selectedIndexValue,
    aqi_category: classification.label,
    dominant_pollutant: air.dominantPollutant,
    pollutants_ug_m3: {
      pm2_5: air.current.pm2_5,
      pm10: air.current.pm10,
      ozone: air.current.ozone,
      nitrogen_dioxide: air.current.nitrogen_dioxide,
    },
    lowest_exposure_window: air.lowestExposureWindow?.summary ?? null,
    peak_pollution_window: air.peakPollutionWindow?.summary ?? null,
    calculated_personal_risk: {
      level: risk.level,
      score_out_of_100: risk.score,
    },
    household_profile: {
      sensitivities: input.profile.householdMembers,
      commute_mode: input.profile.commuteMode,
      commute_one_way_minutes: input.profile.commuteDurationMin,
      outdoor_activities: input.profile.outdoorActivities,
      work_school_timing: input.profile.workSchoolTiming,
      indoor_resources: input.profile.indoorResources,
      budget_preference: input.profile.budget,
    },
  };

  const serializedContextJson = JSON.stringify(contextPayload);
  if (serializedContextJson.length + (input.question?.length ?? 0) > maxInputChars) {
    throw new Error('AI_INPUT_TOO_LARGE');
  }

  const fingerprintSource = JSON.stringify({
    city: air.locationName,
    lat: input.latitude.toFixed(2),
    lon: input.longitude.toFixed(2),
    demo: air.isDemoData,
    ts: air.isDemoData ? 'demo' : air.measurementTimeIso,
    idx: input.selectedIndex,
    profile: input.profile,
    q: input.question ?? '',
  });
  const requestFingerprint = crypto
    .createHash('sha256')
    .update(fingerprintSource)
    .digest('hex')
    .slice(0, 24);

  return {
    air,
    risk,
    selectedIndex: input.selectedIndex,
    selectedIndexCategory: classification.label,
    profile: input.profile,
    question: input.question,
    serializedContextJson,
    requestFingerprint,
  };
}
