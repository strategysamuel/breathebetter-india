import type {
  AiBriefingResult,
  AiQuestionResult,
  AqiIndexType,
  NormalizedAirQuality,
  PersonalRiskAssessment,
  UserProfile,
} from '../types/airQuality.ts';
import { classifyAqi } from './aqi.ts';

const MEDICAL_DISCLAIMER =
  'General environmental guidance only — not medical advice or diagnosis. Seek qualified medical care if you experience breathing difficulty, chest tightness, wheezing, or dizziness.';

export function buildLocalFallbackBriefing(
  air: NormalizedAirQuality,
  profile: UserProfile,
  risk: PersonalRiskAssessment,
  selectedIndex: AqiIndexType,
  fallbackReason?: string,
  meta?: { requestId?: string; retryable?: boolean }
): AiBriefingResult {
  const classification = classifyAqi(air.indices[selectedIndex], selectedIndex);
  const indexLabel =
    selectedIndex === 'india_naqi'
      ? 'Indicative CPCB-Method AQI Estimate (Modelled)'
      : selectedIndex === 'us_aqi'
        ? 'US AQI'
        : 'European AQI';
  const indexVal = air.indices[selectedIndex] ?? 'unavailable';

  const bestWindow = air.lowestExposureWindow
    ? `${air.lowestExposureWindow.startLabel} to ${air.lowestExposureWindow.endLabel}`
    : 'mid-afternoon hours';

  const briefing = `As of ${air.measurementTimeIstLabel} in ${air.locationName}, ${indexLabel} is ${indexVal} (${classification.label}), primarily driven by ${air.dominantPollutant}${
    air.current.pm2_5 !== null ? ` with PM2.5 at ${air.current.pm2_5} µg/m³` : ''
  }. Based on your household profile, your personal exposure risk is ${risk.level}. ${risk.summary}`;

  const steps: string[] = [];

  if (risk.requiresSevereAdvisory || risk.level === 'High') {
    steps.push(
      `Protect indoor air now: keep windows shut during peak hours, avoid incense or dry sweeping, and ${
        profile.indoorResources.includes('hepa_purifier')
          ? 'run your HEPA purifier continuously in the main occupied room'
          : 'wet-mop floors and run kitchen exhaust during every cooking session'
      }.`
    );
  } else {
    steps.push(
      `Time your ventilation: air out rooms briefly during ${bestWindow} when PM2.5 is forecast to dip, and keep kitchen exhaust running while cooking.`
    );
  }

  if (profile.commuteMode === 'car' || profile.commuteMode === 'two_wheeler') {
    steps.push(
      `Lower commute exposure & emissions: consider Metro/bus or carpooling for today's ${profile.commuteDurationMin}-minute commute, avoid idling at signals, and ${
        profile.commuteMode === 'two_wheeler'
          ? 'wear a snug N95 mask under your helmet'
          : 'keep car AC on Recirculate mode'
      }.`
    );
  } else {
    steps.push(
      `Shield unavoidable outdoor trips: bundle errands into ${bestWindow}, wear a well-fitted N95 mask along busy roads, and keep strenuous exercise indoors if air is Poor or worse.`
    );
  }

  if (profile.householdMembers.length > 0) {
    steps.push(
      `Support sensitive household members: keep rescue inhalers or prescribed medications accessible, avoid early-morning outdoor walks for seniors or children, and seek qualified medical care for any persistent symptoms.`
    );
  } else {
    steps.push(
      `Cut neighborhood smog at the source: combine errands into one trip, batch online deliveries, and skip burning candles, coils, or dry waste.`
    );
  }

  return {
    source: 'local_fallback',
    requestId: meta?.requestId,
    retryable: meta?.retryable,
    fallbackReason,
    briefing,
    prioritySteps: steps.slice(0, 3),
    citedTimestampIst: air.measurementTimeIstLabel,
    disclaimer: MEDICAL_DISCLAIMER,
  };
}

export function buildLocalFallbackAnswer(
  question: string,
  air: NormalizedAirQuality,
  profile: UserProfile,
  risk: PersonalRiskAssessment,
  selectedIndex: AqiIndexType,
  fallbackReason?: string,
  meta?: { requestId?: string; retryable?: boolean }
): AiQuestionResult {
  const q = question.toLowerCase();
  const classification = classifyAqi(air.indices[selectedIndex], selectedIndex);
  const indexVal = air.indices[selectedIndex];
  const pm25 = air.current.pm2_5;
  const bestWindow = air.lowestExposureWindow
    ? `${air.lowestExposureWindow.startLabel}–${air.lowestExposureWindow.endLabel} (forecast PM2.5 ~${air.lowestExposureWindow.avgPm25} µg/m³)`
    : 'mid-afternoon (13:00–16:00 IST)';

  let answer: string;

  if (q.includes('window') || q.includes('ventilat') || q.includes('air out') || q.includes('open')) {
    answer = `Based on the ${air.measurementTimeIstLabel} reading for ${air.locationName} (${classification.label}, PM2.5: ${pm25 ?? 'N/A'} µg/m³): keep windows closed during morning and evening smog peaks. If you need fresh air to clear indoor CO2, do a brief 10–15 minute cross-ventilation during ${bestWindow}, then close up again${
      profile.indoorResources.includes('hepa_purifier') ? ' and run your HEPA purifier' : ''
    }.`;
  } else if (q.includes('mask') || q.includes('n95') || q.includes('cloth')) {
    answer = `As of ${air.measurementTimeIstLabel} (${classification.label}, PM2.5: ${pm25 ?? 'N/A'} µg/m³), a well-fitted N95 or KN95 mask (sealed tightly at the nose bridge and cheeks) is far more effective against PM2.5 than cloth masks or surgical masks. Prioritize wearing one during roadside travel or waiting at transit stops.`;
  } else if (q.includes('plant')) {
    answer = `Based on current ${air.locationName} conditions (${air.measurementTimeIstLabel}, PM2.5: ${pm25 ?? 'N/A'} µg/m³): indoor plants add visual calm, but research shows they cannot meaningfully remove PM2.5 during urban smog episodes. Rely on HEPA filtration, closing windows at peak hours, kitchen exhaust, wet mopping, and avoiding incense or coils instead.`;
  } else if (q.includes('cook') || q.includes('kitchen') || q.includes('smoke') || q.includes('incense')) {
    answer = `With ${air.locationName} air at ${classification.label} as of ${air.measurementTimeIstLabel}, controlling indoor smoke is crucial. Turn on your chimney or exhaust fan before frying/tadka and leave it on for 10 minutes afterward, cover pans, and avoid incense, candles, or mosquito coils indoors.`;
  } else if (q.includes('child') || q.includes('school') || q.includes('park') || q.includes('play') || q.includes('senior') || q.includes('walk') || q.includes('jog') || q.includes('run')) {
    const isHigh =
      classification.level === 'poor' ||
      classification.level === 'very_poor' ||
      classification.level === 'severe';
    answer = isHigh
      ? `As of ${air.measurementTimeIstLabel}, ${air.locationName} is ${classification.label} (index ${indexVal ?? 'N/A'}, PM2.5 ${pm25 ?? 'N/A'} µg/m³). Move outdoor walks, jogging, or playground time indoors today—especially for children, seniors, or anyone with respiratory sensitivity. For unavoidable school runs, use enclosed transit or carpool with AC on Recirculate and switch off engines while waiting.`
      : `As of ${air.measurementTimeIstLabel}, ${air.locationName} is ${classification.label} (PM2.5 ${pm25 ?? 'N/A'} µg/m³). Shorter outdoor walks away from main roads are reasonable, ideally timed near ${bestWindow}. Pace activity if sensitive household members notice any irritation.`;
  } else if (q.includes('commut') || q.includes('metro') || q.includes('bus') || q.includes('car') || q.includes('bike') || q.includes('scooter')) {
    answer = `Based on the ${air.measurementTimeIstLabel} reading (${classification.label}, PM2.5 ${pm25 ?? 'N/A'} µg/m³): choosing Metro, AC bus, or carpooling reduces both local tailpipe emissions and traffic congestion. Pair short station walks with a snug N95 mask, and avoid long outdoor cycling or open two-wheeler rides when air is Poor or worse.`;
  } else {
    answer = `Using the ${air.measurementTimeIstLabel} reading for ${air.locationName} (${classification.label}, dominant pollutant ${air.dominantPollutant}, PM2.5 ${pm25 ?? 'N/A'} µg/m³), your household risk level is ${risk.level}. Focus on keeping windows shut during peak hours, running kitchen exhaust, timing unavoidable errands around ${bestWindow}, and shifting solo drives to Metro/carpool where safe.`;
  }

  return {
    source: 'local_fallback',
    requestId: meta?.requestId,
    retryable: meta?.retryable,
    fallbackReason,
    answer,
    citedTimestampIst: air.measurementTimeIstLabel,
    disclaimer: MEDICAL_DISCLAIMER,
  };
}
