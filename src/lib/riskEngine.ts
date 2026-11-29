import type {
  AqiIndexType,
  NormalizedAirQuality,
  PersonalRiskAssessment,
  PersonalRiskLevel,
  RiskFactorDetail,
  UserProfile,
} from '../types/airQuality.ts';
import { classifyAqi } from './aqi.ts';

const SEVERITY_BASE_POINTS: Record<string, number> = {
  good: 10,
  satisfactory: 20,
  moderate: 36,
  poor: 52,
  very_poor: 66,
  severe: 80,
  unavailable: 36,
};

export function calculatePersonalRisk(
  air: NormalizedAirQuality,
  profile: UserProfile,
  selectedIndex: AqiIndexType
): PersonalRiskAssessment {
  const indexValue = air.indices[selectedIndex];
  const classification = classifyAqi(indexValue, selectedIndex);

  const factors: RiskFactorDetail[] = [];

  // 1. Base outdoor air score (0–80)
  const baseAirPoints = SEVERITY_BASE_POINTS[classification.level] ?? 36;
  factors.push({
    label: `Outdoor air (${classification.label})`,
    points: baseAirPoints,
    reason:
      indexValue !== null
        ? `Current indicative reading is ${indexValue} (${classification.label}) with ${air.dominantPollutant} as the main driver.`
        : 'Composite AQI unavailable due to insufficient averaging history; using conservative moderate baseline while individual pollutant values are displayed.',
  });

  // 2. Vulnerability adjustments (up to +24)
  let vulnerabilityPoints = 0;

  if (profile.householdMembers.includes('asthma_respiratory')) {
    vulnerabilityPoints += 10;
    factors.push({
      label: 'Asthma or respiratory sensitivity',
      points: 10,
      reason: 'Fine particles (PM2.5) and NO2 trigger airway inflammation at lower thresholds.',
    });
  }

  if (profile.householdMembers.includes('heart_condition')) {
    vulnerabilityPoints += 10;
    factors.push({
      label: 'Cardiovascular / heart sensitivity',
      points: 10,
      reason: 'Sustained elevated PM2.5 increases cardiovascular strain and warrants stricter indoor protection.',
    });
  }

  if (profile.householdMembers.includes('seniors')) {
    vulnerabilityPoints += 8;
    factors.push({
      label: 'Senior household member (65+)',
      points: 8,
      reason: 'Older adults face greater respiratory and circulatory strain during winter inversion peaks.',
    });
  }

  if (profile.householdMembers.includes('children')) {
    vulnerabilityPoints += 7;
    factors.push({
      label: 'Young children in household',
      points: 7,
      reason: 'Children breathe more air per kg of body weight and spend more time active outdoors.',
    });
  }

  if (profile.householdMembers.includes('pregnant')) {
    vulnerabilityPoints += 7;
    factors.push({
      label: 'Pregnant household member',
      points: 7,
      reason: 'Minimizing fine-particulate exposure supports maternal respiratory comfort.',
    });
  }

  const rawVulnerabilityPoints = vulnerabilityPoints;
  vulnerabilityPoints = Math.min(24, rawVulnerabilityPoints);
  if (rawVulnerabilityPoints > 24) {
    const capReduction = rawVulnerabilityPoints - 24;
    factors.push({
      label: 'Sensitivity cap applied',
      points: -capReduction,
      reason:
        'Combined household sensitivity adjustments are capped at +24 points to keep the 0–100 risk index balanced.',
    });
  }

  // 3. Daily exposure & mitigation balance (-5 to +20)
  let exposurePoints = 0;
  const safeCommuteMin =
    Number.isFinite(profile.commuteDurationMin) && profile.commuteDurationMin > 0
      ? Math.round(profile.commuteDurationMin)
      : 0;

  const isPolluted =
    classification.level === 'moderate' ||
    classification.level === 'poor' ||
    classification.level === 'very_poor' ||
    classification.level === 'severe';

  if (isPolluted) {
    if (
      safeCommuteMin > 0 &&
      (profile.commuteMode === 'two_wheeler' || profile.commuteMode === 'walk_cycle')
    ) {
      const commutePts = safeCommuteMin >= 30 ? 10 : 6;
      exposurePoints += commutePts;
      factors.push({
        label: 'Unenclosed roadside commute',
        points: commutePts,
        reason: `Open-air travel (${safeCommuteMin} min one-way) places you directly in roadside tailpipe PM2.5 and NO2.`,
      });
    } else if (profile.commuteMode !== 'work_from_home' && safeCommuteMin >= 40) {
      exposurePoints += 5;
      factors.push({
        label: 'Extended daily commute',
        points: 5,
        reason: `${safeCommuteMin} min each way increases cumulative in-transit exposure during traffic peaks.`,
      });
    }

    if (
      profile.outdoorActivities.includes('morning_walk_jog') ||
      profile.outdoorActivities.includes('evening_exercise')
    ) {
      exposurePoints += 6;
      factors.push({
        label: 'Outdoor exercise during inversion hours',
        points: 6,
        reason: 'Elevated breathing rate during morning or evening exercise multiplies inhaled fine particulates.',
      });
    }

    if (!profile.indoorResources.includes('hepa_purifier') && !profile.indoorResources.includes('n95_masks')) {
      exposurePoints += 4;
      factors.push({
        label: 'Limited filtration resources',
        points: 4,
        reason: 'Without HEPA filtration or N95 masks, timing, window sealing, and indoor source control become essential.',
      });
    }
  }

  if (profile.indoorResources.includes('hepa_purifier') && profile.indoorResources.includes('closable_windows')) {
    exposurePoints -= 5;
    factors.push({
      label: 'Indoor filtration available',
      points: -5,
      reason: 'Closable rooms paired with a HEPA purifier meaningfully lower indoor PM2.5.',
    });
  }

  const rawScore = baseAirPoints + vulnerabilityPoints + exposurePoints;
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  let level: PersonalRiskLevel;
  if (score >= 80) {
    level = 'Severe';
  } else if (score >= 62) {
    level = 'High';
  } else if (score >= 44) {
    level = 'Elevated';
  } else if (score >= 26) {
    level = 'Moderate';
  } else {
    level = 'Low';
  }

  const requiresSevereAdvisory =
    classification.level === 'very_poor' ||
    classification.level === 'severe' ||
    level === 'Severe';

  const summary = buildRiskSummary(
    level,
    classification.level,
    classification.label,
    air.dominantPollutant,
    profile
  );

  return {
    level,
    score,
    baseAirPoints,
    vulnerabilityPoints,
    exposurePoints,
    summary,
    factors,
    requiresSevereAdvisory,
  };
}

function buildRiskSummary(
  level: PersonalRiskLevel,
  aqiLevel: string,
  aqiLabel: string,
  dominantPollutant: string,
  profile: UserProfile
): string {
  const hasVulnerable = profile.householdMembers.length > 0;
  if (aqiLevel === 'unavailable') {
    return `Composite AQI is temporarily unavailable due to insufficient averaging history${
      hasVulnerable ? ', and your household includes sensitive groups' : ''
    }. Review the individual pollutant readings above and follow routine indoor ventilation and source-control precautions.`;
  }
  if (level === 'Severe') {
    return `Outdoor air is ${aqiLabel} (driven by ${dominantPollutant})${
      hasVulnerable ? ' and your household includes sensitive groups' : ''
    }. Prioritize staying indoors with clean air, avoid outdoor exertion, and use a well-fitted N95 mask for any essential travel.`;
  }
  if (level === 'High') {
    return `With ${aqiLabel} air driven by ${dominantPollutant}, your routine carries high particulate exposure. Shift exercise indoors, protect your commute, and tighten indoor source control today.`;
  }
  if (level === 'Elevated') {
    return `Air quality is ${aqiLabel} with ${dominantPollutant} elevated. Combine outdoor errands into lower-pollution afternoon hours and keep cooking exhaust running.`;
  }
  if (level === 'Moderate') {
    return `Air quality is ${aqiLabel}. Most everyday activities are manageable, while sensitive members should still pace intense roadside exertion.`;
  }
  return `Outdoor air is currently ${aqiLabel}. This is a good window to ventilate rooms naturally and choose walking, cycling, or public transit.`;
}
