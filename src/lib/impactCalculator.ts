import type {
  ActionCalculationStatus,
  BaselineCalculationStatus,
  CommuteMode,
  DistanceResolutionBasis,
  EmissionsSavingsCategory,
  ImpactSummary,
  LowEmissionActionId,
  LowEmissionActionOption,
  MixedModeLeg,
  MixedModeLegType,
  NormalizedAirQuality,
  UserProfile,
} from '../types/airQuality.ts';

/**
 * Transparent CO2 emission factors and application parameters for Indian urban travel.
 * NOTE: This calculator estimates direct CO2 emissions (kg CO2/km, kg CO2/pkm, kg CO2/day),
 * NOT total CO2-equivalent (CO2e) greenhouse gas emissions (CH4 and N2O are excluded).
 *
 * Factor provenance classification (see README.md for complete verification & citations):
 * - Representative application estimates informed by published Indian/international literature:
 *   carKgCo2PerKm (0.17 kg CO2/vkm), twoWheelerKgCo2PerKm (0.06 kg CO2/vkm),
 *   busKgCo2PerKm (0.04 kg CO2/pkm), metroKgCo2PerKm (0.03 kg CO2/pkm).
 * - Mathematically derived from published values:
 *   carIdlingKgCo2PerMin (0.03 kg CO2/min), twoWheelerIdlingKgCo2PerMin (0.007 kg CO2/min),
 *   metroBusBlendKgCo2PerKm (0.035 kg CO2/pkm).
 * - Physical zero-combustion baseline: walkCycleKgCo2PerKm (0.00 kg CO2/pkm).
 * - Internal behavioural / application assumptions:
 *   avgUrbanSpeedKmPerMin, idlingMinutesPerDay, errandRoundTripKm,
 *   deliveryConsolidationKgCo2PerDay, activeDaysPerMonth, maxRealisticOneWayKm.
 */
export const EMISSION_FACTORS = {
  carKgCo2PerKm: 0.17, // Representative urban passenger car (kg CO2/vehicle-km; 1 occupant baseline)
  twoWheelerKgCo2PerKm: 0.06, // Representative petrol two-wheeler (kg CO2/vehicle-km; 1 rider baseline)
  busKgCo2PerKm: 0.04, // Representative conservative urban/AC city bus (kg CO2/passenger-km)
  metroKgCo2PerKm: 0.03, // Representative urban Metro rail, India grid-average (kg CO2/passenger-km)
  metroBusBlendKgCo2PerKm: 0.035, // Arithmetic midpoint of Metro & Bus (legacy metro_bus alias only)
  walkCycleKgCo2PerKm: 0.0, // Zero tailpipe CO2 emissions
  avgUrbanSpeedKmPerMin: 0.35, // ~21 km/h fallback urban speed (used only if explicit km omitted)
  carIdlingKgCo2PerMin: 0.03, // ~1.80 kg CO2/hr derived from IPCC petrol CO2/L & CRRI/PCRA hot-idle range
  twoWheelerIdlingKgCo2PerMin: 0.007, // ~0.42 kg CO2/hr derived from IPCC petrol CO2/L & CRRI/PCRA idle range
  idlingMinutesPerDay: 15, // Internal behavioural assumption: avoidable signal/gate idling (private vehicles only)
  errandRoundTripKm: 5.0, // Internal assumption: single avoided local errand round trip
  deliveryConsolidationKgCo2PerDay: 0.35, // Internal behavioural assumption: amortized upstream dispatch reduction
  activeDaysPerMonth: 22, // Standard 5-day work/school month multiplier
  maxRealisticOneWayKm: 250, // Input validation guardrail
} as const;

export const DEFAULT_MIXED_MODE_LEGS: MixedModeLeg[] = [
  { mode: 'two_wheeler', share: 0.35 },
  { mode: 'metro', share: 0.65 },
];

/**
 * Mutually exclusive daily commute-replacement actions: a commuter cannot simultaneously
 * replace the same daily commute with Metro, Bus, Carpool, and Remote Work on the same day.
 */
export const COMMUTE_REPLACEMENT_ACTION_IDS: readonly LowEmissionActionId[] = [
  'shift_to_metro',
  'shift_to_bus',
  'carpool_commute',
  'remote_work_day',
] as const;

const CATEGORY_LABELS: Record<EmissionsSavingsCategory, string> = {
  direct_reduction: 'Direct CO2 reduction',
  estimated_avoided: 'Estimated avoided CO2',
  behavioural_assumption: 'Behavioural assumption',
};

const MODE_LABELS: Record<CommuteMode, string> = {
  car: 'Solo Private Car / Cab',
  two_wheeler: 'Two-Wheeler / Scooter',
  carpool_shared: 'Carpool / Shared Car',
  bus: 'City Bus',
  metro: 'Metro Rail',
  metro_bus: 'Metro / City Bus',
  mixed_mode: 'Mixed-Mode Commute',
  walk_cycle: 'Walking / Cycling',
  work_from_home: 'Work / Study From Home',
};

const VALID_LEG_MODES: readonly MixedModeLegType[] = [
  'car',
  'two_wheeler',
  'bus',
  'metro',
  'walk_cycle',
];

function round2(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round((n + 1e-12) * 100) / 100;
}

function round3(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round((n + 1e-12) * 1000) / 1000;
}

export interface OccupancyValidationResult {
  status: 'valid' | 'missing_input' | 'invalid_input';
  value: number | null;
  reason: string | null;
}

/**
 * Validates carpool rider occupancy explicitly distinguishing missing vs. invalid vs. valid (2–8 riders).
 */
export function validateOccupancy(occupancy: unknown): OccupancyValidationResult {
  if (occupancy === null || occupancy === undefined) {
    return {
      status: 'missing_input',
      value: null,
      reason: 'Carpool occupancy (2–8 riders) is missing.',
    };
  }
  if (typeof occupancy !== 'number' || !Number.isFinite(occupancy)) {
    return {
      status: 'invalid_input',
      value: null,
      reason: 'Carpool occupancy must be a finite number between 2 and 8 riders.',
    };
  }
  if (!Number.isInteger(occupancy) || occupancy < 2 || occupancy > 8) {
    return {
      status: 'invalid_input',
      value: null,
      reason: `Carpool occupancy (${occupancy}) is invalid; enter a whole number between 2 and 8 riders.`,
    };
  }
  return { status: 'valid', value: occupancy, reason: null };
}

export function sanitizeOccupancy(occupancy: unknown): number | null {
  return validateOccupancy(occupancy).value;
}

export function getSingleLegFactor(mode: MixedModeLegType): number {
  switch (mode) {
    case 'car':
      return EMISSION_FACTORS.carKgCo2PerKm;
    case 'two_wheeler':
      return EMISSION_FACTORS.twoWheelerKgCo2PerKm;
    case 'bus':
      return EMISSION_FACTORS.busKgCo2PerKm;
    case 'metro':
      return EMISSION_FACTORS.metroKgCo2PerKm;
    case 'walk_cycle':
      return EMISSION_FACTORS.walkCycleKgCo2PerKm;
  }
}

export interface MixedModeValidationResult {
  status: 'valid' | 'invalid_input';
  legs: MixedModeLeg[];
  reason: string | null;
}

/**
 * Validates mixed-mode legs.
 * - If `legs === undefined`, uses DEFAULT_MIXED_MODE_LEGS (35% two-wheeler + 65% Metro).
 * - If `legs` is explicitly provided (e.g., empty array, non-positive share, NaN, unknown mode),
 *   strictly returns `'invalid_input'` instead of silently fabricating 0 emissions.
 */
export function validateMixedModeLegs(
  legs: MixedModeLeg[] | undefined
): MixedModeValidationResult {
  if (legs === undefined) {
    return {
      status: 'valid',
      legs: DEFAULT_MIXED_MODE_LEGS,
      reason: null,
    };
  }
  if (!Array.isArray(legs) || legs.length === 0) {
    return {
      status: 'invalid_input',
      legs: [],
      reason: 'Mixed-mode legs array is empty; provide at least one valid mode leg with positive share.',
    };
  }

  for (const leg of legs) {
    if (
      !leg ||
      typeof leg.share !== 'number' ||
      !Number.isFinite(leg.share) ||
      leg.share <= 0 ||
      !VALID_LEG_MODES.includes(leg.mode)
    ) {
      return {
        status: 'invalid_input',
        legs: [],
        reason:
          'One or more mixed-mode legs have an invalid transport mode or non-positive/non-finite share.',
      };
    }
  }

  const totalShare = legs.reduce((sum, leg) => sum + leg.share, 0);
  if (!Number.isFinite(totalShare) || totalShare <= 0) {
    return {
      status: 'invalid_input',
      legs: [],
      reason: 'Mixed-mode leg shares must sum to a positive finite number.',
    };
  }

  return {
    status: 'valid',
    legs: legs.map((leg) => ({ mode: leg.mode, share: leg.share / totalShare })),
    reason: null,
  };
}

export function normalizeMixedModeLegs(legs: MixedModeLeg[] | undefined): MixedModeLeg[] {
  return validateMixedModeLegs(legs).legs;
}

interface DistanceValidationResult {
  oneWayKm: number | null;
  roundTripKm: number | null;
  basis: DistanceResolutionBasis;
  reason: string | null;
}

function resolveDistance(
  commuteDistanceKm: number | null | undefined,
  commuteDurationMin: number | null | undefined
): DistanceValidationResult {
  // Explicit km takes priority when supplied
  if (commuteDistanceKm !== undefined && commuteDistanceKm !== null) {
    if (
      typeof commuteDistanceKm !== 'number' ||
      !Number.isFinite(commuteDistanceKm) ||
      commuteDistanceKm < 0 ||
      commuteDistanceKm > EMISSION_FACTORS.maxRealisticOneWayKm
    ) {
      return {
        oneWayKm: null,
        roundTripKm: null,
        basis: 'invalid_input',
        reason: `One-way commute distance (${String(commuteDistanceKm)}) is invalid; enter a value between 0 and ${EMISSION_FACTORS.maxRealisticOneWayKm} km.`,
      };
    }
    if (commuteDistanceKm === 0) {
      return {
        oneWayKm: 0,
        roundTripKm: 0,
        basis: 'zero_distance',
        reason: null,
      };
    }
    const oneWayKm = Math.round(commuteDistanceKm * 10) / 10;
    return {
      oneWayKm,
      roundTripKm: Math.round(oneWayKm * 2 * 10) / 10,
      basis: 'explicit_km',
      reason: null,
    };
  }

  // Fallback to duration when explicit distance is omitted
  if (commuteDurationMin === undefined || commuteDurationMin === null || commuteDurationMin === 0) {
    return {
      oneWayKm: null,
      roundTripKm: null,
      basis: 'missing_input',
      reason: 'Commute distance and duration are not provided; enter one-way km or duration.',
    };
  }

  if (
    typeof commuteDurationMin !== 'number' ||
    !Number.isFinite(commuteDurationMin) ||
    commuteDurationMin < 0 ||
    commuteDurationMin > 300
  ) {
    return {
      oneWayKm: null,
      roundTripKm: null,
      basis: 'invalid_input',
      reason: `Commute duration (${String(commuteDurationMin)} min) is invalid; enter 0–300 minutes.`,
    };
  }

  const oneWayKm = Math.round(commuteDurationMin * EMISSION_FACTORS.avgUrbanSpeedKmPerMin * 10) / 10;
  return {
    oneWayKm,
    roundTripKm: Math.round(oneWayKm * 2 * 10) / 10,
    basis: 'estimated_from_duration',
    reason: null,
  };
}

export interface BaselineCommuteMetrics {
  mode: CommuteMode;
  modeLabel: string;
  baselineStatus: BaselineCalculationStatus;
  baselineStatusReason: string | null;
  /** Actual 0 ONLY for zero-emission modes; null when missing/invalid occupancy or invalid mixed-mode legs */
  baselineFactorKgPerKm: number | null;
  /** Actual 0 ONLY for zero-emission modes or explicit 0 km; null when essential inputs are missing/invalid */
  baselineDailyCo2Kg: number | null;
  factorDescription: string;
  oneWayKm: number | null;
  roundTripKm: number | null;
  distanceBasis: DistanceResolutionBasis;
  carLegShare: number;
  twoWheelerLegShare: number;
  baselineOccupancy: number | null;
  occupancyMissingForBaselineCarpool: boolean;
}

/**
 * Resolves the user's baseline commute factor and daily CO2 emissions without inventing
 * phantom distance floors or silently collapsing missing/invalid inputs into zero emissions.
 */
export function resolveBaselineCommute(profile: UserProfile): BaselineCommuteMetrics {
  const mode = profile.commuteMode;
  const modeLabel = MODE_LABELS[mode] ?? 'Commute';

  // 1. Work from home — genuine zero commute emissions
  if (mode === 'work_from_home') {
    return {
      mode,
      modeLabel,
      baselineStatus: 'zero_emissions',
      baselineStatusReason: null,
      baselineFactorKgPerKm: 0,
      baselineDailyCo2Kg: 0,
      factorDescription: '0.000 kg CO2/pkm (actual zero emissions — no daily commute)',
      oneWayKm: 0,
      roundTripKm: 0,
      distanceBasis: 'zero_distance',
      carLegShare: 0,
      twoWheelerLegShare: 0,
      baselineOccupancy: null,
      occupancyMissingForBaselineCarpool: false,
    };
  }

  const dist = resolveDistance(profile.commuteDistanceKm, profile.commuteDurationMin);

  // 2. Walking / cycling — genuine zero tailpipe CO2 emissions
  if (mode === 'walk_cycle') {
    return {
      mode: 'walk_cycle',
      modeLabel: MODE_LABELS.walk_cycle,
      baselineStatus: 'zero_emissions',
      baselineStatusReason: null,
      baselineFactorKgPerKm: 0,
      baselineDailyCo2Kg: 0,
      factorDescription: '0.000 kg CO2/pkm (actual zero tailpipe emissions)',
      oneWayKm: dist.oneWayKm,
      roundTripKm: dist.roundTripKm,
      distanceBasis: dist.basis,
      carLegShare: 0,
      twoWheelerLegShare: 0,
      baselineOccupancy: null,
      occupancyMissingForBaselineCarpool: false,
    };
  }

  // Helper to attach distance status to a valid motorized mode factor
  const finalizeMotorized = (params: {
    label: string;
    factor: number;
    factorDescription: string;
    carLegShare: number;
    twoWheelerLegShare: number;
    baselineOccupancy: number | null;
  }): BaselineCommuteMetrics => {
    if (dist.basis === 'missing_input') {
      return {
        mode,
        modeLabel: params.label,
        baselineStatus: 'missing_input',
        baselineStatusReason: dist.reason,
        baselineFactorKgPerKm: params.factor,
        baselineDailyCo2Kg: null,
        factorDescription: params.factorDescription,
        oneWayKm: null,
        roundTripKm: null,
        distanceBasis: 'missing_input',
        carLegShare: params.carLegShare,
        twoWheelerLegShare: params.twoWheelerLegShare,
        baselineOccupancy: params.baselineOccupancy,
        occupancyMissingForBaselineCarpool: false,
      };
    }
    if (dist.basis === 'invalid_input') {
      return {
        mode,
        modeLabel: params.label,
        baselineStatus: 'invalid_input',
        baselineStatusReason: dist.reason,
        baselineFactorKgPerKm: params.factor,
        baselineDailyCo2Kg: null,
        factorDescription: params.factorDescription,
        oneWayKm: null,
        roundTripKm: null,
        distanceBasis: 'invalid_input',
        carLegShare: params.carLegShare,
        twoWheelerLegShare: params.twoWheelerLegShare,
        baselineOccupancy: params.baselineOccupancy,
        occupancyMissingForBaselineCarpool: false,
      };
    }

    const rtKm = dist.roundTripKm ?? 0;
    const dailyCo2 = round2(rtKm * params.factor);
    return {
      mode,
      modeLabel: params.label,
      baselineStatus: params.factor === 0 ? 'zero_emissions' : 'valid',
      baselineStatusReason: null,
      baselineFactorKgPerKm: params.factor,
      baselineDailyCo2Kg: dailyCo2,
      factorDescription: params.factorDescription,
      oneWayKm: dist.oneWayKm,
      roundTripKm: rtKm,
      distanceBasis: dist.basis,
      carLegShare: params.carLegShare,
      twoWheelerLegShare: params.twoWheelerLegShare,
      baselineOccupancy: params.baselineOccupancy,
      occupancyMissingForBaselineCarpool: false,
    };
  };

  if (mode === 'car') {
    return finalizeMotorized({
      label: modeLabel,
      factor: EMISSION_FACTORS.carKgCo2PerKm,
      factorDescription: `${EMISSION_FACTORS.carKgCo2PerKm.toFixed(2)} kg CO2/pkm (solo passenger car, 1 occupant)`,
      carLegShare: 1,
      twoWheelerLegShare: 0,
      baselineOccupancy: 1,
    });
  }

  if (mode === 'two_wheeler') {
    return finalizeMotorized({
      label: modeLabel,
      factor: EMISSION_FACTORS.twoWheelerKgCo2PerKm,
      factorDescription: `${EMISSION_FACTORS.twoWheelerKgCo2PerKm.toFixed(2)} kg CO2/pkm (petrol two-wheeler, 1 rider)`,
      carLegShare: 0,
      twoWheelerLegShare: 1,
      baselineOccupancy: 1,
    });
  }

  if (mode === 'carpool_shared') {
    const rawOcc =
      profile.baselineCarpoolOccupancy !== undefined
        ? profile.baselineCarpoolOccupancy
        : profile.carpoolOccupancy;
    const occCheck = validateOccupancy(rawOcc);
    if (occCheck.status !== 'valid' || occCheck.value === null) {
      // NEVER represent missing or invalid carpool occupancy as 0.000 kg CO2/pkm!
      return {
        mode,
        modeLabel,
        baselineStatus: occCheck.status,
        baselineStatusReason: occCheck.reason,
        baselineFactorKgPerKm: null,
        baselineDailyCo2Kg: null,
        factorDescription:
          occCheck.status === 'missing_input'
            ? 'Unavailable — baseline carpool occupancy (2–8 riders) is missing'
            : `Unavailable — ${occCheck.reason}`,
        oneWayKm: dist.oneWayKm,
        roundTripKm: dist.roundTripKm,
        distanceBasis: dist.basis,
        carLegShare: 1,
        twoWheelerLegShare: 0,
        baselineOccupancy: null,
        occupancyMissingForBaselineCarpool: true,
      };
    }

    const occ = occCheck.value;
    const factor = round3(EMISSION_FACTORS.carKgCo2PerKm / occ);
    return finalizeMotorized({
      label: `Carpool (${occ} riders)`,
      factor,
      factorDescription: `${factor.toFixed(3)} kg CO2/pkm (${EMISSION_FACTORS.carKgCo2PerKm} kg CO2/vkm ÷ ${occ} riders)`,
      carLegShare: 1,
      twoWheelerLegShare: 0,
      baselineOccupancy: occ,
    });
  }

  if (mode === 'bus') {
    return finalizeMotorized({
      label: modeLabel,
      factor: EMISSION_FACTORS.busKgCo2PerKm,
      factorDescription: `${EMISSION_FACTORS.busKgCo2PerKm.toFixed(2)} kg CO2/pkm (representative city/AC bus)`,
      carLegShare: 0,
      twoWheelerLegShare: 0,
      baselineOccupancy: null,
    });
  }

  if (mode === 'metro') {
    return finalizeMotorized({
      label: modeLabel,
      factor: EMISSION_FACTORS.metroKgCo2PerKm,
      factorDescription: `${EMISSION_FACTORS.metroKgCo2PerKm.toFixed(2)} kg CO2/pkm (representative Metro rail)`,
      carLegShare: 0,
      twoWheelerLegShare: 0,
      baselineOccupancy: null,
    });
  }

  if (mode === 'metro_bus') {
    return finalizeMotorized({
      label: modeLabel,
      factor: EMISSION_FACTORS.metroBusBlendKgCo2PerKm,
      factorDescription: `${EMISSION_FACTORS.metroBusBlendKgCo2PerKm.toFixed(3)} kg CO2/pkm (Metro/Bus midpoint)`,
      carLegShare: 0,
      twoWheelerLegShare: 0,
      baselineOccupancy: null,
    });
  }

  // mixed_mode
  const legValidation = validateMixedModeLegs(profile.mixedModeLegs);
  if (legValidation.status !== 'valid') {
    // NEVER represent invalid mixed-mode legs as 0.000 kg CO2/pkm!
    return {
      mode,
      modeLabel,
      baselineStatus: 'invalid_input',
      baselineStatusReason: legValidation.reason,
      baselineFactorKgPerKm: null,
      baselineDailyCo2Kg: null,
      factorDescription: `Unavailable — ${legValidation.reason}`,
      oneWayKm: dist.oneWayKm,
      roundTripKm: dist.roundTripKm,
      distanceBasis: dist.basis,
      carLegShare: 0,
      twoWheelerLegShare: 0,
      baselineOccupancy: null,
      occupancyMissingForBaselineCarpool: false,
    };
  }

  const legs = legValidation.legs;
  const weightedFactor = round3(
    legs.reduce((sum, leg) => sum + leg.share * getSingleLegFactor(leg.mode), 0)
  );
  const carLegShare = legs
    .filter((l) => l.mode === 'car')
    .reduce((sum, l) => sum + l.share, 0);
  const twoWheelerLegShare = legs
    .filter((l) => l.mode === 'two_wheeler')
    .reduce((sum, l) => sum + l.share, 0);
  const legSummary = legs
    .map((l) => `${Math.round(l.share * 100)}% ${l.mode.replace('_', ' ')}`)
    .join(' + ');

  return finalizeMotorized({
    label: `Mixed-Mode (${legSummary})`,
    factor: weightedFactor,
    factorDescription: `${weightedFactor.toFixed(3)} kg CO2/pkm weighted (${legSummary})`,
    carLegShare,
    twoWheelerLegShare,
    baselineOccupancy: carLegShare > 0 ? 1 : null,
  });
}

/**
 * Pure, directly testable mode-shift savings helper.
 * Explicitly distinguishes:
 * - 'applicable' (positive CO2 savings > 0)
 * - 'zero_savings' (valid calculation where savings are genuinely 0.00 kg CO2/day)
 * - 'missing_input' (essential input omitted -> dailyCo2KgSaved is null)
 * - 'invalid_input' (out-of-range/NaN/negative input -> dailyCo2KgSaved is null)
 * - 'calculation_unavailable' (baseline cannot be computed -> dailyCo2KgSaved is null)
 */
export function calculateCommuteModeShiftSavings(params: {
  baselineMode: CommuteMode;
  targetMode: 'metro' | 'bus' | 'carpool_shared' | 'remote_work';
  oneWayDistanceKm: number | null;
  baselineCarpoolOccupancy?: number | null;
  targetCarpoolOccupancy?: number | null;
  mixedModeLegs?: MixedModeLeg[];
}): {
  applicable: boolean;
  calculationStatus: ActionCalculationStatus;
  dailyCo2KgSaved: number | null;
  baselineKgPerDay: number | null;
  targetKgPerDay: number | null;
  reason?: string;
} {
  const syntheticProfile: UserProfile = {
    cityId: 'delhi',
    householdMembers: [],
    commuteMode: params.baselineMode,
    commuteDurationMin: 0,
    commuteDistanceKm: params.oneWayDistanceKm,
    baselineCarpoolOccupancy: params.baselineCarpoolOccupancy,
    carpoolOccupancy:
      params.baselineMode === 'carpool_shared'
        ? params.baselineCarpoolOccupancy ?? params.targetCarpoolOccupancy
        : params.targetCarpoolOccupancy,
    mixedModeLegs: params.mixedModeLegs,
    outdoorActivities: [],
    workSchoolTiming: 'standard_day',
    indoorResources: [],
    budget: 'moderate',
  };

  const baseline = resolveBaselineCommute(syntheticProfile);

  // Genuine zero-emission baselines (walk/cycle, WFH) always produce 0.00 savings (not an error)
  if (baseline.baselineStatus === 'zero_emissions') {
    return {
      applicable: false,
      calculationStatus: 'zero_savings',
      dailyCo2KgSaved: 0,
      baselineKgPerDay: 0,
      targetKgPerDay: 0,
      reason: 'Your baseline commute already produces zero direct tailpipe CO2 emissions.',
    };
  }

  // Missing or invalid baseline inputs MUST return null (never silently fabricate 0)
  if (
    baseline.baselineStatus === 'missing_input' ||
    baseline.baselineStatus === 'invalid_input' ||
    baseline.baselineStatus === 'calculation_unavailable' ||
    baseline.baselineFactorKgPerKm === null ||
    baseline.roundTripKm === null ||
    baseline.baselineDailyCo2Kg === null
  ) {
    const status: ActionCalculationStatus =
      baseline.baselineStatus === 'missing_input'
        ? 'missing_input'
        : baseline.baselineStatus === 'invalid_input'
          ? 'invalid_input'
          : 'calculation_unavailable';
    return {
      applicable: false,
      calculationStatus: status,
      dailyCo2KgSaved: null,
      baselineKgPerDay: null,
      targetKgPerDay: null,
      reason:
        baseline.baselineStatusReason ??
        'Baseline commute calculation is unavailable due to missing or invalid inputs.',
    };
  }

  const roundTripKm = baseline.roundTripKm;
  const baselineKgPerDay = baseline.baselineDailyCo2Kg;

  // Explicit 0 km journey -> genuine 0.00 kg savings
  if (roundTripKm === 0) {
    return {
      applicable: false,
      calculationStatus: 'zero_savings',
      dailyCo2KgSaved: 0,
      baselineKgPerDay: 0,
      targetKgPerDay: 0,
      reason: 'Commute distance is 0 km; zero commute CO2 savings calculated.',
    };
  }

  if (params.targetMode === 'remote_work') {
    return {
      applicable: baselineKgPerDay > 0,
      calculationStatus: baselineKgPerDay > 0 ? 'applicable' : 'zero_savings',
      dailyCo2KgSaved: baselineKgPerDay,
      baselineKgPerDay,
      targetKgPerDay: 0,
    };
  }

  if (params.targetMode === 'metro' || params.targetMode === 'bus') {
    const targetFactor =
      params.targetMode === 'metro'
        ? EMISSION_FACTORS.metroKgCo2PerKm
        : EMISSION_FACTORS.busKgCo2PerKm;

    if (
      params.baselineMode === params.targetMode ||
      (params.baselineMode === 'metro_bus' && params.targetMode === 'bus') ||
      baseline.baselineFactorKgPerKm <= targetFactor
    ) {
      return {
        applicable: false,
        calculationStatus: 'zero_savings',
        dailyCo2KgSaved: 0,
        baselineKgPerDay,
        targetKgPerDay: baselineKgPerDay,
        reason: `Your baseline (${baseline.modeLabel}) already matches or emits less CO2 than ${
          params.targetMode === 'metro' ? 'Metro' : 'City Bus'
        }.`,
      };
    }

    const targetKgPerDay = round2(roundTripKm * targetFactor);
    const saved = round2(roundTripKm * (baseline.baselineFactorKgPerKm - targetFactor));
    return {
      applicable: saved > 0,
      calculationStatus: saved > 0 ? 'applicable' : 'zero_savings',
      dailyCo2KgSaved: saved,
      baselineKgPerDay,
      targetKgPerDay,
    };
  }

  // targetMode === 'carpool_shared'
  // Non-car baselines genuinely have zero carpool applicability (no car leg to share)
  if (baseline.carLegShare <= 0) {
    return {
      applicable: false,
      calculationStatus: 'zero_savings',
      dailyCo2KgSaved: 0,
      baselineKgPerDay,
      targetKgPerDay: baselineKgPerDay,
      reason: 'Carpooling only reduces CO2 when replacing solo or lower-occupancy car travel.',
    };
  }

  const targetOccCheck = validateOccupancy(params.targetCarpoolOccupancy);
  if (targetOccCheck.status !== 'valid' || targetOccCheck.value === null) {
    return {
      applicable: false,
      calculationStatus:
        targetOccCheck.status === 'missing_input' ? 'missing_input' : 'invalid_input',
      dailyCo2KgSaved: null,
      baselineKgPerDay,
      targetKgPerDay: null,
      reason: targetOccCheck.reason ?? 'Target carpool occupancy (2–8 riders) is unavailable.',
    };
  }

  const targetOcc = targetOccCheck.value;
  const baseOcc = baseline.baselineOccupancy ?? 1;
  if (targetOcc <= baseOcc) {
    return {
      applicable: false,
      calculationStatus: 'zero_savings',
      dailyCo2KgSaved: 0,
      baselineKgPerDay,
      targetKgPerDay: baselineKgPerDay,
      reason: `Target occupancy (${targetOcc}) does not exceed your current vehicle occupancy (${baseOcc}).`,
    };
  }

  const carRoundTripKm = roundTripKm * baseline.carLegShare;
  const baseCarPerPerson = EMISSION_FACTORS.carKgCo2PerKm / baseOcc;
  const targetCarPerPerson = EMISSION_FACTORS.carKgCo2PerKm / targetOcc;
  const saved = round2(carRoundTripKm * (baseCarPerPerson - targetCarPerPerson));
  const targetKgPerDay = round2(Math.max(0, baselineKgPerDay - saved));

  return {
    applicable: saved > 0,
    calculationStatus: saved > 0 ? 'applicable' : 'zero_savings',
    dailyCo2KgSaved: saved,
    baselineKgPerDay,
    targetKgPerDay,
  };
}

function formatUnavailableFormula(status: ActionCalculationStatus): string {
  switch (status) {
    case 'missing_input':
      return 'Calculation unavailable (missing required input)';
    case 'invalid_input':
      return 'Calculation unavailable (invalid input)';
    case 'calculation_unavailable':
      return 'Calculation unavailable';
    default:
      return '0.00 kg CO2/day (no additional reduction vs. baseline)';
  }
}

export function getAvailableLowEmissionActions(profile: UserProfile): LowEmissionActionOption[] {
  const baseline = resolveBaselineCommute(profile);
  const { roundTripKm, baselineFactorKgPerKm } = baseline;
  const baselineUnavailable =
    baseline.baselineStatus === 'missing_input' ||
    baseline.baselineStatus === 'invalid_input' ||
    baseline.baselineStatus === 'calculation_unavailable';

  // Keep raw distance input intact for mode-shift validation when explicit distance was invalid
  const effectiveOneWayKmForHelper: number | null =
    profile.commuteDistanceKm !== undefined && profile.commuteDistanceKm !== null
      ? profile.commuteDistanceKm
      : baseline.oneWayKm;

  const baseCarpoolArg =
    profile.commuteMode === 'carpool_shared'
      ? profile.baselineCarpoolOccupancy !== undefined
        ? profile.baselineCarpoolOccupancy
        : profile.carpoolOccupancy
      : 1;

  // 1. Shift commute to Metro Rail (direct CO2 reduction)
  const metroShift = calculateCommuteModeShiftSavings({
    baselineMode: profile.commuteMode,
    targetMode: 'metro',
    oneWayDistanceKm: effectiveOneWayKmForHelper,
    baselineCarpoolOccupancy: baseCarpoolArg,
    mixedModeLegs: profile.mixedModeLegs,
  });

  // 2. Shift commute to City Bus (direct CO2 reduction)
  const busShift = calculateCommuteModeShiftSavings({
    baselineMode: profile.commuteMode,
    targetMode: 'bus',
    oneWayDistanceKm: effectiveOneWayKmForHelper,
    baselineCarpoolOccupancy: baseCarpoolArg,
    mixedModeLegs: profile.mixedModeLegs,
  });

  // 3. Carpool commute (direct CO2 reduction, strictly occupancy-dependent)
  const targetOccValidation = validateOccupancy(profile.carpoolOccupancy);
  const carpoolShift = calculateCommuteModeShiftSavings({
    baselineMode: profile.commuteMode,
    targetMode: 'carpool_shared',
    oneWayDistanceKm: effectiveOneWayKmForHelper,
    baselineCarpoolOccupancy: baseCarpoolArg,
    targetCarpoolOccupancy: profile.carpoolOccupancy,
    mixedModeLegs: profile.mixedModeLegs,
  });

  // 4. Work or study remotely on high-smog days (direct CO2 reduction)
  const remoteShift = calculateCommuteModeShiftSavings({
    baselineMode: profile.commuteMode,
    targetMode: 'remote_work',
    oneWayDistanceKm: effectiveOneWayKmForHelper,
    baselineCarpoolOccupancy: baseCarpoolArg,
    mixedModeLegs: profile.mixedModeLegs,
  });

  // 5. Stop private vehicle engine idling (direct CO2 reduction — private motorized vehicles ONLY)
  const hasPrivateMotorizedVehicle =
    baseline.carLegShare > 0 || baseline.twoWheelerLegShare > 0;
  let stopIdlingSaved: number | null = 0;
  let stopIdlingStatus: ActionCalculationStatus = 'zero_savings';
  let stopIdlingFormula = '0.00 kg CO2/day (no private motorized vehicle in baseline commute)';
  let stopIdlingFactor = '0.000 kg CO2/min';
  let stopIdlingReason: string | undefined;

  if (baselineUnavailable) {
    if (profile.commuteMode === 'mixed_mode' && baselineFactorKgPerKm === null) {
      stopIdlingSaved = null;
      stopIdlingStatus = 'invalid_input';
      stopIdlingFactor = 'Unavailable';
      stopIdlingReason = baseline.baselineStatusReason ?? 'Mixed-mode legs are invalid.';
      stopIdlingFormula = formatUnavailableFormula(stopIdlingStatus);
    } else if (hasPrivateMotorizedVehicle) {
      stopIdlingSaved = null;
      stopIdlingStatus =
        baseline.baselineStatus === 'missing_input'
          ? 'missing_input'
          : baseline.baselineStatus === 'invalid_input'
            ? 'invalid_input'
            : 'calculation_unavailable';
      stopIdlingFactor = 'Unavailable';
      stopIdlingReason =
        baseline.baselineStatusReason ?? 'Baseline commute inputs are missing or invalid.';
      stopIdlingFormula = formatUnavailableFormula(stopIdlingStatus);
    } else {
      stopIdlingSaved = 0;
      stopIdlingStatus = 'zero_savings';
      stopIdlingReason =
        'Engine idling savings apply only to commuters operating a private car or two-wheeler.';
    }
  } else if (!hasPrivateMotorizedVehicle) {
    stopIdlingSaved = 0;
    stopIdlingStatus = 'zero_savings';
    stopIdlingReason =
      'Engine idling savings apply only to commuters operating a private car or two-wheeler.';
  } else if (roundTripKm === 0) {
    stopIdlingSaved = 0;
    stopIdlingStatus = 'zero_savings';
    stopIdlingReason = 'Commute distance is 0 km; zero commute idling savings calculated.';
    stopIdlingFormula = '0.00 kg CO2/day (0 km commute)';
  } else {
    const carOcc = baseline.baselineOccupancy ?? 1;
    const weightedIdlePerMin =
      baseline.carLegShare * (EMISSION_FACTORS.carIdlingKgCo2PerMin / carOcc) +
      baseline.twoWheelerLegShare * EMISSION_FACTORS.twoWheelerIdlingKgCo2PerMin;
    stopIdlingSaved = round2(EMISSION_FACTORS.idlingMinutesPerDay * weightedIdlePerMin);
    stopIdlingStatus = stopIdlingSaved > 0 ? 'applicable' : 'zero_savings';
    stopIdlingFactor = `${weightedIdlePerMin.toFixed(3)} kg CO2/min`;
    stopIdlingFormula = `${EMISSION_FACTORS.idlingMinutesPerDay} min avoided idling × ${weightedIdlePerMin.toFixed(3)} kg CO2/min`;
  }

  // 6. Combine local errands into one midday trip (estimated avoided — scaled to actual baseline factor)
  let combineErrandsSaved: number | null = 0;
  let combineErrandsStatus: ActionCalculationStatus = 'zero_savings';
  let combineErrandsReason: string | undefined;
  let combineErrandsFormula = '0.00 kg CO2/day (zero-emission or home-based baseline)';
  let combineErrandsFactor = '0.000 kg CO2/pkm × 5.0 km assumed errand';

  if (baselineFactorKgPerKm === null) {
    combineErrandsSaved = null;
    combineErrandsStatus =
      baseline.baselineStatus === 'missing_input'
        ? 'missing_input'
        : baseline.baselineStatus === 'invalid_input'
          ? 'invalid_input'
          : 'calculation_unavailable';
    combineErrandsReason =
      baseline.baselineStatusReason ??
      'Baseline emission factor is unavailable due to missing or invalid inputs.';
    combineErrandsFormula = formatUnavailableFormula(combineErrandsStatus);
    combineErrandsFactor = 'Baseline factor unavailable';
  } else if (baselineFactorKgPerKm === 0) {
    combineErrandsSaved = 0;
    combineErrandsStatus = 'zero_savings';
    combineErrandsReason =
      'Zero-emission/home baseline — no private motorized errand trip assumed.';
  } else {
    combineErrandsSaved = round2(EMISSION_FACTORS.errandRoundTripKm * baselineFactorKgPerKm);
    combineErrandsStatus = combineErrandsSaved > 0 ? 'applicable' : 'zero_savings';
    combineErrandsFormula = `${EMISSION_FACTORS.errandRoundTripKm} km avoided errand × ${baselineFactorKgPerKm.toFixed(3)} kg CO2/pkm (your baseline factor)`;
    combineErrandsFactor = `${baselineFactorKgPerKm.toFixed(3)} kg CO2/pkm × 5.0 km assumed errand`;
  }

  const baseFactorDisplay =
    baselineFactorKgPerKm !== null ? baselineFactorKgPerKm.toFixed(3) : 'Unavailable';

  return [
    {
      id: 'shift_to_metro',
      title: 'Shift commute to Metro rail',
      description: metroShift.applicable
        ? `Replaces ~${roundTripKm} km round-trip ${baseline.modeLabel.toLowerCase()} travel with Metro rail.`
        : metroShift.reason ?? 'No additional CO2 reduction versus your current baseline.',
      category: 'direct_reduction',
      categoryLabel: CATEGORY_LABELS.direct_reduction,
      applicable: metroShift.applicable,
      calculationStatus: metroShift.calculationStatus,
      inapplicableReason: metroShift.applicable ? undefined : metroShift.reason,
      dailyCo2KgSaved: metroShift.dailyCo2KgSaved,
      dailyExposureNote:
        'Lowers roadside exhaust inhalation when paired with an N95 mask on short station walks.',
      formulaDescription:
        metroShift.applicable && baselineFactorKgPerKm !== null && roundTripKm !== null
          ? `${roundTripKm} km round trip × (${baselineFactorKgPerKm.toFixed(3)} − ${EMISSION_FACTORS.metroKgCo2PerKm.toFixed(2)}) kg CO2/pkm`
          : formatUnavailableFormula(metroShift.calculationStatus),
      assumptionSource:
        'Representative urban passenger-km CO2 factors informed by India GHG Program (2015) & CEA grid intensity.',
      emissionFactorUsed: `Baseline ${baseFactorDisplay} → Metro ${EMISSION_FACTORS.metroKgCo2PerKm.toFixed(2)} kg CO2/pkm`,
    },
    {
      id: 'shift_to_bus',
      title: 'Shift commute to City / AC Bus',
      description: busShift.applicable
        ? `Replaces ~${roundTripKm} km round-trip ${baseline.modeLabel.toLowerCase()} travel with city bus transit.`
        : busShift.reason ?? 'No additional CO2 reduction versus your current baseline.',
      category: 'direct_reduction',
      categoryLabel: CATEGORY_LABELS.direct_reduction,
      applicable: busShift.applicable,
      calculationStatus: busShift.calculationStatus,
      inapplicableReason: busShift.applicable ? undefined : busShift.reason,
      dailyCo2KgSaved: busShift.dailyCo2KgSaved,
      dailyExposureNote:
        'Enclosed AC bus travel reduces roadside soot inhalation compared to open two-wheelers.',
      formulaDescription:
        busShift.applicable && baselineFactorKgPerKm !== null && roundTripKm !== null
          ? `${roundTripKm} km round trip × (${baselineFactorKgPerKm.toFixed(3)} − ${EMISSION_FACTORS.busKgCo2PerKm.toFixed(2)}) kg CO2/pkm`
          : formatUnavailableFormula(busShift.calculationStatus),
      assumptionSource:
        'Conservative urban/AC city bus estimate (0.04 kg CO2/pkm); see README for comparison with India GHG Program SRTU non-AC figure.',
      emissionFactorUsed: `Baseline ${baseFactorDisplay} → Bus ${EMISSION_FACTORS.busKgCo2PerKm.toFixed(2)} kg CO2/pkm`,
    },
    {
      id: 'carpool_commute',
      title:
        targetOccValidation.value !== null
          ? `Carpool (${targetOccValidation.value} riders per car)`
          : 'Carpool with colleagues or school parents',
      description: carpoolShift.applicable
        ? `Splits your car commute across ${targetOccValidation.value} riders, reducing per-person car CO2 proportionally to occupancy.`
        : carpoolShift.reason ?? 'Not applicable to your current baseline mode.',
      category: 'direct_reduction',
      categoryLabel: CATEGORY_LABELS.direct_reduction,
      applicable: carpoolShift.applicable,
      calculationStatus: carpoolShift.calculationStatus,
      inapplicableReason: carpoolShift.applicable ? undefined : carpoolShift.reason,
      dailyCo2KgSaved: carpoolShift.dailyCo2KgSaved,
      dailyExposureNote:
        'Keeps cabin air enclosed (on Recirculate) while removing extra cars from local traffic.',
      formulaDescription:
        carpoolShift.applicable && targetOccValidation.value !== null && roundTripKm !== null
          ? `${round2(roundTripKm * baseline.carLegShare)} km car leg × (${(
              EMISSION_FACTORS.carKgCo2PerKm / (baseline.baselineOccupancy ?? 1)
            ).toFixed(3)} − ${(EMISSION_FACTORS.carKgCo2PerKm / targetOccValidation.value).toFixed(3)}) kg CO2/pkm`
          : formatUnavailableFormula(carpoolShift.calculationStatus),
      assumptionSource:
        targetOccValidation.value !== null
          ? `Occupancy-based split (${baseline.baselineOccupancy ?? 1} → ${targetOccValidation.value} riders in a ${EMISSION_FACTORS.carKgCo2PerKm} kg CO2/vkm car).`
          : targetOccValidation.reason ?? 'Requires valid carpool occupancy (2–8 riders).',
      emissionFactorUsed:
        targetOccValidation.value !== null
          ? `Car ${EMISSION_FACTORS.carKgCo2PerKm.toFixed(2)} ÷ ${targetOccValidation.value} = ${(EMISSION_FACTORS.carKgCo2PerKm / targetOccValidation.value).toFixed(3)} kg CO2/pkm`
          : targetOccValidation.status === 'invalid_input'
            ? 'Invalid occupancy'
            : 'Occupancy missing',
    },
    {
      id: 'remote_work_day',
      title: 'Work or study remotely on high-smog days',
      description: remoteShift.applicable
        ? `Eliminates your ~${roundTripKm} km round-trip ${baseline.modeLabel.toLowerCase()} commute on peak-smog days.`
        : remoteShift.reason ?? 'Already working/studying from home or zero-emission commute.',
      category: 'direct_reduction',
      categoryLabel: CATEGORY_LABELS.direct_reduction,
      applicable: remoteShift.applicable,
      calculationStatus: remoteShift.calculationStatus,
      inapplicableReason: remoteShift.applicable ? undefined : remoteShift.reason,
      dailyCo2KgSaved: remoteShift.dailyCo2KgSaved,
      dailyExposureNote:
        'Substantially lowers cumulative roadside PM2.5 and NO2 inhalation on poor-air days.',
      formulaDescription:
        remoteShift.applicable && baselineFactorKgPerKm !== null && roundTripKm !== null
          ? `${roundTripKm} km round trip × ${baselineFactorKgPerKm.toFixed(3)} kg CO2/pkm avoided`
          : formatUnavailableFormula(remoteShift.calculationStatus),
      assumptionSource: 'Applies only on days remote work replaces an actual motorized commute.',
      emissionFactorUsed:
        baselineFactorKgPerKm !== null
          ? `${baselineFactorKgPerKm.toFixed(3)} kg CO2/pkm baseline avoided`
          : 'Baseline factor unavailable',
    },
    {
      id: 'stop_engine_idling',
      title: 'Switch off engine at signals & pickup gates (15 min/day)',
      description:
        stopIdlingStatus === 'applicable'
          ? 'Turns off ignition during signal waits over 30 seconds and outside school or market gates.'
          : stopIdlingReason ?? 'Applies only to private motorized vehicle commuters.',
      category: 'direct_reduction',
      categoryLabel: CATEGORY_LABELS.direct_reduction,
      applicable: stopIdlingStatus === 'applicable',
      calculationStatus: stopIdlingStatus,
      inapplicableReason: stopIdlingStatus === 'applicable' ? undefined : stopIdlingReason,
      dailyCo2KgSaved: stopIdlingSaved,
      dailyExposureNote:
        'Directly prevents concentrated tailpipe exhaust plumes near pedestrians and school gates.',
      formulaDescription: stopIdlingFormula,
      assumptionSource:
        'Derived from IPCC (2006) Table 3.2.1 petrol CO2/L & CRRI/PCRA urban hot-idle studies: car ~0.03 kg CO2/min (~1.8 kg/hr); two-wheeler ~0.007 kg CO2/min (~0.42 kg/hr).',
      emissionFactorUsed: stopIdlingFactor,
    },
    {
      id: 'combine_errands',
      title: 'Combine motorized errands into one midday trip',
      description:
        combineErrandsStatus === 'applicable'
          ? 'Bundles market, pharmacy, and local errands into one trip during lower-PM2.5 hours, assuming 1 avoided 5 km motorized errand round trip.'
          : combineErrandsReason ??
            'Your baseline commute is zero-emission or home-based; no motorized errand baseline is assumed.',
      category: 'estimated_avoided',
      categoryLabel: CATEGORY_LABELS.estimated_avoided,
      applicable: combineErrandsStatus === 'applicable',
      calculationStatus: combineErrandsStatus,
      inapplicableReason: combineErrandsStatus === 'applicable' ? undefined : combineErrandsReason,
      dailyCo2KgSaved: combineErrandsSaved,
      dailyExposureNote:
        'Cuts outdoor errand duration and shifts exposure to afternoon dispersion hours.',
      formulaDescription: combineErrandsFormula,
      assumptionSource:
        'Internal assumption: assumes eliminating one 5.0 km local errand round trip scaled by your baseline kg CO2/pkm factor.',
      emissionFactorUsed: combineErrandsFactor,
    },
    {
      id: 'consolidate_deliveries',
      title: 'Consolidate online & grocery deliveries',
      description:
        'Batches quick-commerce and parcel orders into fewer weekly delivery slots (internal behavioural upstream routing assumption).',
      category: 'behavioural_assumption',
      categoryLabel: CATEGORY_LABELS.behavioural_assumption,
      applicable: true,
      calculationStatus: 'applicable',
      dailyCo2KgSaved: EMISSION_FACTORS.deliveryConsolidationKgCo2PerDay,
      dailyExposureNote:
        'Reduces repeated two-wheeler and van dispatches along residential lanes.',
      formulaDescription:
        'Internal behavioural assumption: ~0.35 kg CO2/day amortized from cutting 3–4 separate local dispatches/week',
      assumptionSource:
        'Internal behavioural estimate for urban last-mile delivery consolidation (not externally published or a direct personal tailpipe measurement).',
      emissionFactorUsed: '0.35 kg CO2/day (internal behavioural assumption)',
    },
  ];
}

export function getDefaultSelectedActions(profile: UserProfile): LowEmissionActionId[] {
  const options = getAvailableLowEmissionActions(profile);
  const isApplicable = (id: LowEmissionActionId) =>
    options.some((opt) => opt.id === id && opt.applicable);

  if (profile.commuteMode === 'car') {
    return (['shift_to_metro', 'combine_errands', 'stop_engine_idling'] as LowEmissionActionId[]).filter(
      isApplicable
    );
  }
  if (profile.commuteMode === 'two_wheeler') {
    return (
      ['shift_to_metro', 'stop_engine_idling', 'consolidate_deliveries'] as LowEmissionActionId[]
    ).filter(isApplicable);
  }
  if (profile.commuteMode === 'carpool_shared') {
    return (['combine_errands', 'stop_engine_idling', 'consolidate_deliveries'] as LowEmissionActionId[]).filter(
      isApplicable
    );
  }
  if (profile.commuteMode === 'bus') {
    return (['shift_to_metro', 'consolidate_deliveries'] as LowEmissionActionId[]).filter(
      isApplicable
    );
  }
  if (profile.commuteMode === 'mixed_mode') {
    return (['shift_to_metro', 'combine_errands', 'consolidate_deliveries'] as LowEmissionActionId[]).filter(
      isApplicable
    );
  }
  // metro, metro_bus, walk_cycle, work_from_home: never default to car-idling or bogus transit shifts
  return (['consolidate_deliveries'] as LowEmissionActionId[]).filter(isApplicable);
}

export function calculateImpactSummary(
  selectedIds: LowEmissionActionId[],
  profile: UserProfile,
  air: NormalizedAirQuality | null
): ImpactSummary {
  const baseline = resolveBaselineCommute(profile);
  const options = getAvailableLowEmissionActions(profile);

  const hasUnavailableCalculations =
    baseline.baselineStatus === 'missing_input' ||
    baseline.baselineStatus === 'invalid_input' ||
    baseline.baselineStatus === 'calculation_unavailable' ||
    options.some(
      (opt) =>
        opt.calculationStatus === 'missing_input' ||
        opt.calculationStatus === 'invalid_input' ||
        opt.calculationStatus === 'calculation_unavailable'
    );

  // Strictly include ONLY applicable selected options with verified positive numeric CO2 savings.
  // Enforce mutual exclusivity among daily commute-replacement actions so the same daily commute
  // is never double-counted across multiple replacement modes (keep the single highest-saving choice).
  const applicableSelected = options.filter(
    (opt): opt is LowEmissionActionOption & { dailyCo2KgSaved: number } =>
      opt.applicable &&
      selectedIds.includes(opt.id) &&
      opt.dailyCo2KgSaved !== null &&
      opt.dailyCo2KgSaved > 0
  );
  const selectedCommuteShifts = applicableSelected.filter((opt) =>
    COMMUTE_REPLACEMENT_ACTION_IDS.includes(opt.id)
  );
  const winningCommuteShiftId =
    selectedCommuteShifts.length > 0
      ? selectedCommuteShifts.reduce((best, cur) =>
          cur.dailyCo2KgSaved > best.dailyCo2KgSaved ? cur : best
        ).id
      : null;

  const activeSelectedOptions = applicableSelected.filter(
    (opt) =>
      !COMMUTE_REPLACEMENT_ACTION_IDS.includes(opt.id) || opt.id === winningCommuteShiftId
  );

  const directReductionKgPerDay = round2(
    activeSelectedOptions
      .filter((o) => o.category === 'direct_reduction')
      .reduce((sum, item) => sum + item.dailyCo2KgSaved, 0)
  );
  const estimatedAvoidedKgPerDay = round2(
    activeSelectedOptions
      .filter((o) => o.category === 'estimated_avoided')
      .reduce((sum, item) => sum + item.dailyCo2KgSaved, 0)
  );
  const behaviouralAssumptionKgPerDay = round2(
    activeSelectedOptions
      .filter((o) => o.category === 'behavioural_assumption')
      .reduce((sum, item) => sum + item.dailyCo2KgSaved, 0)
  );

  const dailyCo2KgSaved = round2(
    directReductionKgPerDay + estimatedAvoidedKgPerDay + behaviouralAssumptionKgPerDay
  );
  const monthlyCo2KgSaved =
    Math.round(dailyCo2KgSaved * EMISSION_FACTORS.activeDaysPerMonth * 10) / 10;

  // Qualitative avoided-exposure tier (explicitly NOT a clinical or medical percentage)
  const activeIdSet = new Set(activeSelectedOptions.map((o) => o.id));
  let exposurePoints = 0;
  if (activeIdSet.has('remote_work_day')) exposurePoints += 3;
  if (activeIdSet.has('shift_to_metro') || activeIdSet.has('shift_to_bus')) exposurePoints += 2;
  if (activeIdSet.has('combine_errands')) exposurePoints += 2;
  if (activeIdSet.has('carpool_commute')) exposurePoints += 1;
  if (activeIdSet.has('stop_engine_idling')) exposurePoints += 1;
  if (profile.indoorResources.includes('hepa_purifier')) exposurePoints += 2;
  if (profile.indoorResources.includes('n95_masks')) exposurePoints += 1;

  let qualitativeAvoidedExposure: ImpactSummary['qualitativeAvoidedExposure'] = 'Baseline';
  if (exposurePoints >= 6) {
    qualitativeAvoidedExposure = 'Substantial';
  } else if (exposurePoints >= 4) {
    qualitativeAvoidedExposure = 'Moderate';
  } else if (exposurePoints >= 1) {
    qualitativeAvoidedExposure = 'Low';
  }

  const pm25Note =
    air?.current.pm2_5 !== null && air?.current.pm2_5 !== undefined
      ? `At current ambient PM2.5 (${air.current.pm2_5} µg/m³), `
      : '';

  const exposureExplanation =
    qualitativeAvoidedExposure === 'Substantial'
      ? `${pm25Note}combining reduced roadside travel with indoor filtration/masking qualitatively offers substantial reduction in personal fine-particulate exposure. Individual health outcomes vary and are not quantified here.`
      : qualitativeAvoidedExposure === 'Moderate'
        ? `${pm25Note}shifting errands into lower-PM2.5 hours and trimming roadside time provides a moderate qualitative reduction in daily particulate intake.`
        : qualitativeAvoidedExposure === 'Low'
          ? `${pm25Note}your selected actions reduce local CO2 emissions or avoid some peak traffic exposure; pairing them with indoor source control increases personal protection.`
          : 'Select applicable actions above to model CO2 reductions relative to your current baseline transport mode.';

  const distanceAssumption =
    baseline.distanceBasis === 'explicit_km' && baseline.oneWayKm !== null && baseline.roundTripKm !== null
      ? `Using your explicit one-way commute distance of ${baseline.oneWayKm} km (${baseline.roundTripKm} km round trip).`
      : baseline.distanceBasis === 'estimated_from_duration' &&
          baseline.oneWayKm !== null &&
          baseline.roundTripKm !== null
        ? `Derived one-way distance (${baseline.oneWayKm} km; ${baseline.roundTripKm} km round trip) from ${profile.commuteDurationMin} min at an assumed 21 km/h (${EMISSION_FACTORS.avgUrbanSpeedKmPerMin} km/min) urban speed.`
        : baseline.distanceBasis === 'zero_distance'
          ? 'Commute distance is 0 km; commute mode-shift savings are genuinely 0.00 kg CO2/day.'
          : baseline.distanceBasis === 'invalid_input'
            ? `Commute distance/duration input is invalid (${baseline.baselineStatusReason ?? 'out of range'}); commute calculations are marked unavailable rather than fabricated as zero.`
            : 'Commute distance and duration are missing; commute calculations are marked unavailable rather than fabricated as zero.';

  return {
    baselineModeLabel: baseline.modeLabel,
    baselineStatus: baseline.baselineStatus,
    baselineStatusReason: baseline.baselineStatusReason,
    baselineFactorKgPerKm: baseline.baselineFactorKgPerKm,
    baselineDailyCo2Kg: baseline.baselineDailyCo2Kg,
    resolvedOneWayKm: baseline.oneWayKm,
    distanceBasis: baseline.distanceBasis,
    hasUnavailableCalculations,
    selectedActionIds: activeSelectedOptions.map((o) => o.id),
    dailyCo2KgSaved,
    monthlyCo2KgSaved,
    directReductionKgPerDay,
    estimatedAvoidedKgPerDay,
    behaviouralAssumptionKgPerDay,
    qualitativeAvoidedExposure,
    exposureExplanation,
    assumptions: [
      'Scope: Estimates direct CO2 emissions (kg CO2/km, kg CO2/pkm, kg CO2/day), NOT total CO2-equivalent (CO2e) greenhouse gas emissions; CH4 and N2O are excluded.',
      `Baseline transport mode: ${baseline.modeLabel} (${baseline.factorDescription}). Savings are awarded strictly when an action emits less CO2 than your baseline.`,
      distanceAssumption,
      `Representative CO2 factors: Solo car ${EMISSION_FACTORS.carKgCo2PerKm} kg CO2/vkm, Two-wheeler ${EMISSION_FACTORS.twoWheelerKgCo2PerKm} kg CO2/vkm, City/AC bus ${EMISSION_FACTORS.busKgCo2PerKm} kg CO2/pkm, Metro ${EMISSION_FACTORS.metroKgCo2PerKm} kg CO2/pkm, Walk/Cycle 0.00 kg CO2/pkm; derived hot-idle rates: Car ${EMISSION_FACTORS.carIdlingKgCo2PerMin} kg CO2/min, Two-wheeler ${EMISSION_FACTORS.twoWheelerIdlingKgCo2PerMin} kg CO2/min.`,
      'Savings are separated into Direct CO2 Reductions (mutually exclusive commute shifts + idling), Estimated Avoided CO2 (mode-scaled 5 km errand assumption), and Internal Behavioural Assumptions (parcel dispatch consolidation).',
      `Monthly projection multiplies active daily CO2 savings by ${EMISSION_FACTORS.activeDaysPerMonth} commute/workdays. Exposure impact is strictly qualitative.`,
    ],
    breakdown: activeSelectedOptions.map((opt) => ({
      id: opt.id,
      title: opt.title,
      category: opt.category,
      categoryLabel: opt.categoryLabel,
      dailyCo2KgSaved: opt.dailyCo2KgSaved,
      formulaDescription: opt.formulaDescription,
      emissionFactorUsed: opt.emissionFactorUsed,
    })),
  };
}
