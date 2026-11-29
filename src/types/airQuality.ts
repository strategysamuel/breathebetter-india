export type AqiIndexType = 'india_naqi' | 'us_aqi' | 'european_aqi';

export type AqiSeverityLevel =
  | 'good'
  | 'satisfactory'
  | 'moderate'
  | 'poor'
  | 'very_poor'
  | 'severe'
  | 'unavailable';

export interface CityLocation {
  id: string;
  name: string;
  state: string;
  latitude: number;
  longitude: number;
  isCustomGeolocation?: boolean;
}

export type CpcbPollutantId =
  | 'pm2_5'
  | 'pm10'
  | 'no2'
  | 'so2'
  | 'co'
  | 'o3'
  | 'nh3'
  | 'pb';

export type PollutantDataStatus =
  | 'measured'
  | 'modelled'
  | 'estimated'
  | 'insufficient_data'
  | 'unavailable';

export type CpcbAveragingPeriod = '24h_mean' | '8h_max_rolling';

export interface CpcbPollutantDetail {
  id: CpcbPollutantId;
  name: string;
  formula: string;
  averagingPeriod: CpcbAveragingPeriod;
  averagingPeriodLabel: string;
  unit: 'µg/m³' | 'mg/m³';
  /** Raw instantaneous reading if available (kept strictly separate from averaged value) */
  instantaneousValue: number | null;
  /** CPCB averaged concentration (24h arithmetic mean or 24h max of 8h rolling averages) */
  averagedValue: number | null;
  /** CPCB sub-index (0–500) computed ONLY from the valid averaged value */
  subIndex: number | null;
  /** Number of valid hourly points present in the preceding 24-hour window */
  validHoursIn24hWindow: number;
  /** Official CPCB minimum hourly data requirement (16 hours) */
  minimumHoursRequired: number;
  status: PollutantDataStatus;
  statusNote: string;
  cpcbLimitReference: string;
}

export interface CpcbMethodologySummary {
  displayLabel: string;
  isOfficialCpcbMeasurement: false;
  dataOrigin: 'modelled' | 'measured' | 'estimated';
  isSufficient: boolean;
  insufficiencyReason: string | null;
  validPollutantCount: number;
  totalOfficialPollutants: 8;
  hasRequiredParticulate: boolean;
  averagingWindowStartIst: string | null;
  averagingWindowEndIst: string | null;
  timezone: 'Asia/Kolkata';
  disclaimer: string;
  pollutants: CpcbPollutantDetail[];
}

export interface PollutantReadings {
  pm2_5: number | null; // µg/m³ (current / instantaneous)
  pm10: number | null; // µg/m³ (current / instantaneous)
  ozone: number | null; // µg/m³ (current / instantaneous)
  nitrogen_dioxide: number | null; // µg/m³ (current / instantaneous)
  sulphur_dioxide?: number | null; // µg/m³ (current / instantaneous)
  carbon_monoxide_ug_m3?: number | null; // µg/m³ raw from Open-Meteo
  carbon_monoxide_mg_m3?: number | null; // mg/m³ converted (ug/m³ ÷ 1000)
  ammonia?: number | null; // µg/m³ (unavailable in CAMS Global over India)
  lead?: number | null; // µg/m³ (unavailable in Open-Meteo CAMS)
}

export interface HourlyAirPoint {
  timeIso: string; // Local IST timestamp from Open-Meteo e.g. "2026-11-21T14:00"
  hourLabelIst: string; // e.g. "14:00 IST"
  pm2_5: number | null;
  pm10: number | null;
  us_aqi: number | null;
  european_aqi: number | null;
  /** Null for single-hour forecast points (single hours are not 24h CPCB NAQI) */
  india_naqi: number | null;
}

export interface NormalizedAirQuality {
  locationName: string;
  latitude: number;
  longitude: number;
  source: string;
  isDemoData: boolean;
  measurementTimeIso: string; // e.g. "2026-11-21T14:00"
  measurementTimeIstLabel: string;
  fetchedAtIso: string;
  fetchedAtIstLabel: string;
  current: PollutantReadings;
  indices: {
    india_naqi: number | null;
    us_aqi: number | null;
    european_aqi: number | null;
  };
  dominantPollutant: string;
  cpcbMethodology: CpcbMethodologySummary;
  hourlyForecast: HourlyAirPoint[];
  lowestExposureWindow: {
    startLabel: string;
    endLabel: string;
    avgPm25: number;
    summary: string;
  } | null;
  peakPollutionWindow: {
    startLabel: string;
    endLabel: string;
    avgPm25: number;
    summary: string;
  } | null;
}

export interface AqiClassification {
  indexType: AqiIndexType;
  value: number | null;
  level: AqiSeverityLevel;
  label: string;
  shortGuidance: string;
  accentHex: string;
  surfaceClass: string;
  textClass: string;
  borderClass: string;
  meterPercent: number;
}

export type HouseholdMemberFlag =
  | 'children'
  | 'seniors'
  | 'asthma_respiratory'
  | 'heart_condition'
  | 'pregnant';

export type CommuteMode =
  | 'car'
  | 'two_wheeler'
  | 'metro'
  | 'bus'
  | 'metro_bus'
  | 'carpool_shared'
  | 'walk_cycle'
  | 'mixed_mode'
  | 'work_from_home';

export type MixedModeLegType = 'car' | 'two_wheeler' | 'metro' | 'bus' | 'walk_cycle';

export interface MixedModeLeg {
  mode: MixedModeLegType;
  /** Fraction of one-way commute distance (0 to 1); legs are normalized if sum > 0 */
  share: number;
}

export type OutdoorActivityFlag =
  | 'morning_walk_jog'
  | 'school_playground'
  | 'market_errands'
  | 'evening_exercise'
  | 'mostly_indoors';

export type WorkSchoolTiming =
  | 'early_morning'
  | 'standard_day'
  | 'late_shift'
  | 'flexible_home';

export type IndoorResourceFlag =
  | 'closable_windows'
  | 'exhaust_fan'
  | 'hepa_purifier'
  | 'n95_masks'
  | 'wet_mop';

export type BudgetLevel = 'low_cost' | 'moderate' | 'invest_filtration';

export interface UserProfile {
  presetId?: string;
  cityId: string;
  householdMembers: HouseholdMemberFlag[];
  commuteMode: CommuteMode;
  commuteDurationMin: number; // One-way minutes (0–120)
  /** Optional explicit one-way commute distance in km (overrides speed-based duration estimate) */
  commuteDistanceKm?: number | null;
  /** Vehicle occupancy when commuting by carpool or modelling a carpool shift (2–6 riders) */
  carpoolOccupancy?: number | null;
  /** Optional baseline occupancy if user already carpools (defaults to carpoolOccupancy when commuteMode === 'carpool_shared') */
  baselineCarpoolOccupancy?: number | null;
  /** Optional leg shares when commuteMode === 'mixed_mode' */
  mixedModeLegs?: MixedModeLeg[];
  outdoorActivities: OutdoorActivityFlag[];
  workSchoolTiming: WorkSchoolTiming;
  indoorResources: IndoorResourceFlag[];
  budget: BudgetLevel;
}

export interface RiskFactorDetail {
  label: string;
  points: number;
  reason: string;
}

export type PersonalRiskLevel = 'Low' | 'Moderate' | 'Elevated' | 'High' | 'Severe';

export interface PersonalRiskAssessment {
  level: PersonalRiskLevel;
  score: number; // 0 to 100 normalized transparent score
  baseAirPoints: number;
  vulnerabilityPoints: number;
  exposurePoints: number;
  summary: string;
  factors: RiskFactorDetail[];
  requiresSevereAdvisory: boolean;
}

export type TimelineSlotId = 'morning' | 'commute' | 'daytime' | 'evening' | 'bedtime';

export interface TimelineRecommendation {
  id: TimelineSlotId;
  timeBlockLabel: string;
  timeWindowHint: string;
  priority: 'Essential' | 'Recommended' | 'Low-Emission Opportunity';
  title: string;
  action: string;
  whyItHelps: string;
  healthExposureImpact: string;
  lowEmissionImpact: string;
}

export type LowEmissionActionId =
  | 'shift_to_metro'
  | 'shift_to_bus'
  | 'carpool_commute'
  | 'remote_work_day'
  | 'combine_errands'
  | 'stop_engine_idling'
  | 'consolidate_deliveries';

export type EmissionsSavingsCategory =
  | 'direct_reduction'
  | 'estimated_avoided'
  | 'behavioural_assumption';

export type BaselineCalculationStatus =
  | 'zero_emissions'
  | 'valid'
  | 'missing_input'
  | 'invalid_input'
  | 'calculation_unavailable';

export type ActionCalculationStatus =
  | 'applicable'
  | 'zero_savings'
  | 'missing_input'
  | 'invalid_input'
  | 'calculation_unavailable';

export type DistanceResolutionBasis =
  | 'explicit_km'
  | 'estimated_from_duration'
  | 'zero_distance'
  | 'missing_input'
  | 'invalid_input';

export interface LowEmissionActionOption {
  id: LowEmissionActionId;
  title: string;
  description: string;
  category: EmissionsSavingsCategory;
  categoryLabel: string;
  applicable: boolean;
  calculationStatus: ActionCalculationStatus;
  inapplicableReason?: string;
  /** Null when essential inputs are missing/invalid or calculation is unavailable (never fabricated as 0) */
  dailyCo2KgSaved: number | null;
  dailyExposureNote: string;
  formulaDescription: string;
  assumptionSource: string;
  emissionFactorUsed: string;
}

export interface ImpactSummary {
  baselineModeLabel: string;
  baselineStatus: BaselineCalculationStatus;
  baselineStatusReason: string | null;
  /** Null when baseline factor cannot be calculated due to missing/invalid occupancy or invalid mixed-mode legs */
  baselineFactorKgPerKm: number | null;
  /** Null when baseline daily commute emissions cannot be calculated */
  baselineDailyCo2Kg: number | null;
  resolvedOneWayKm: number | null;
  distanceBasis: DistanceResolutionBasis;
  hasUnavailableCalculations: boolean;
  selectedActionIds: LowEmissionActionId[];
  dailyCo2KgSaved: number;
  monthlyCo2KgSaved: number; // 22 active commute/workdays
  directReductionKgPerDay: number;
  estimatedAvoidedKgPerDay: number;
  behaviouralAssumptionKgPerDay: number;
  qualitativeAvoidedExposure: 'Baseline' | 'Low' | 'Moderate' | 'Substantial';
  exposureExplanation: string;
  assumptions: string[];
  breakdown: {
    id: LowEmissionActionId;
    title: string;
    category: EmissionsSavingsCategory;
    categoryLabel: string;
    dailyCo2KgSaved: number;
    formulaDescription: string;
    emissionFactorUsed: string;
  }[];
}

export interface AiBriefingResult {
  source: 'gemini' | 'local_fallback';
  model?: string;
  requestId?: string;
  retryable?: boolean;
  fallbackReason?: string;
  briefing: string;
  prioritySteps: string[];
  citedTimestampIst: string;
  disclaimer: string;
}

export interface AiQuestionResult {
  source: 'gemini' | 'local_fallback';
  model?: string;
  requestId?: string;
  retryable?: boolean;
  fallbackReason?: string;
  answer: string;
  citedTimestampIst: string;
  disclaimer: string;
}
