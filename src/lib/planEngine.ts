import type {
  AqiIndexType,
  NormalizedAirQuality,
  PersonalRiskAssessment,
  TimelineRecommendation,
  UserProfile,
} from '../types/airQuality.ts';
import { classifyAqi } from './aqi.ts';

export function buildDailyPlan(
  air: NormalizedAirQuality,
  profile: UserProfile,
  risk: PersonalRiskAssessment,
  selectedIndex: AqiIndexType
): TimelineRecommendation[] {
  const classification = classifyAqi(air.indices[selectedIndex], selectedIndex);
  const isHighPollution =
    classification.level === 'poor' ||
    classification.level === 'very_poor' ||
    classification.level === 'severe';
  const isModerateOrWorse = classification.level === 'moderate' || isHighPollution;

  const hasPurifier = profile.indoorResources.includes('hepa_purifier');
  const hasExhaust = profile.indoorResources.includes('exhaust_fan');
  const hasMasks = profile.indoorResources.includes('n95_masks');
  const hasChildren = profile.householdMembers.includes('children');
  const hasSeniors = profile.householdMembers.includes('seniors');
  const hasMorningExercise = profile.outdoorActivities.includes('morning_walk_jog');

  const bestWindowText = air.lowestExposureWindow
    ? `${air.lowestExposureWindow.startLabel}–${air.lowestExposureWindow.endLabel} (forecast PM2.5 ~${air.lowestExposureWindow.avgPm25} µg/m³)`
    : 'mid-afternoon (typically 13:00–16:00 IST)';

  const peakWindowText = air.peakPollutionWindow
    ? `${air.peakPollutionWindow.startLabel}–${air.peakPollutionWindow.endLabel} (forecast PM2.5 ~${air.peakPollutionWindow.avgPm25} µg/m³)`
    : 'early morning and late evening';

  // 1. Morning
  const morning: TimelineRecommendation = isHighPollution
    ? {
        id: 'morning',
        timeBlockLabel: 'Morning',
        timeWindowHint: '06:00 – 09:00 IST',
        priority: 'Essential',
        title: hasMorningExercise
          ? 'Move your morning walk or jog indoors'
          : 'Keep exterior doors & windows closed during morning inversion',
        action: hasMorningExercise
          ? 'Skip outdoor jogging/walking during cool morning hours and do 20–30 minutes of indoor mobility, yoga, or staircase movement instead. Keep balcony doors sealed and wet-wipe dusty ledges.'
          : 'Keep bedroom and living-room windows shut through the morning temperature inversion. Run your kitchen exhaust fan during breakfast preparation and avoid lighting incense or dhoop.',
        whyItHelps: `Cold winter mornings trap ${air.dominantPollutant} near ground level before sunlight disperses the boundary layer. Outdoor exercise raises breathing volume 4–6×, pulling fine particulates deeper into the lungs.`,
        healthExposureImpact:
          hasSeniors || hasChildren
            ? 'Substantially cuts morning fine-particulate inhalation for sensitive household members.'
            : 'Prevents a high-dose morning spike in fine particulate inhalation.',
        lowEmissionImpact:
          'Avoids early-morning vehicle trips to distant parks and cuts indoor combustion particles (incense/smoke) entering shared apartment air.',
      }
    : {
        id: 'morning',
        timeBlockLabel: 'Morning',
        timeWindowHint: '06:00 – 09:00 IST',
        priority: 'Recommended',
        title: 'Short morning airing and low-smoke breakfast prep',
        action:
          'Briefly cross-ventilate rooms for 10–15 minutes before rush-hour traffic builds, then run your kitchen exhaust fan while cooking breakfast.',
        whyItHelps:
          classification.level === 'unavailable'
            ? 'Composite AQI is temporarily unavailable; check individual pollutant readings before extended morning airing.'
            : `Current ${classification.label} air allows quick indoor CO2 flushing before peak roadside NO2 builds up.`,
        healthExposureImpact: 'Refreshes stale overnight indoor air while keeping particulate ingress low.',
        lowEmissionImpact: 'Natural ventilation reduces reliance on daytime mechanical cooling or fans.',
      };

  // 2. Commute
  const commute: TimelineRecommendation = buildCommuteRecommendation(
    profile,
    isHighPollution,
    isModerateOrWorse,
    classification.label,
    hasMasks,
    hasChildren,
    bestWindowText
  );

  // 3. Daytime
  const daytime: TimelineRecommendation = {
    id: 'daytime',
    timeBlockLabel: 'Daytime',
    timeWindowHint: air.lowestExposureWindow
      ? `Best window: ${air.lowestExposureWindow.startLabel}–${air.lowestExposureWindow.endLabel}`
      : '12:00 – 16:30 IST',
    priority: isHighPollution ? 'Recommended' : 'Low-Emission Opportunity',
    title: isHighPollution
      ? 'Consolidate essential errands into the lowest-PM2.5 window'
      : 'Use the midday window for errands and safe cross-ventilation',
    action: isHighPollution
      ? `Bundle grocery, pharmacy, or bank errands into a single trip during ${bestWindowText}. Open windows for only 10–15 minutes during that window to refresh indoor CO2, then close again${hasPurifier ? ' and run the HEPA purifier on medium' : ''}.`
      : `Schedule outdoor errands and a 20-minute cross-ventilation break around ${bestWindowText}. Combine household deliveries into a single weekly drop-off slot.`,
    whyItHelps: air.lowestExposureWindow
      ? `${air.lowestExposureWindow.summary} Warmer afternoon sunlight lifts the mixing layer, lowering ground-level PM2.5.`
      : 'Midday solar heating disperses stagnant winter pollutants more effectively than morning or night hours.',
    healthExposureImpact:
      'Shifts unavoidable outdoor exposure away from peak inversion hours while preventing stuffy indoor CO2 buildup.',
    lowEmissionImpact:
      'Combining 2–3 separate errands into one planned trip and consolidating deliveries eliminates redundant local vehicle trips and cold-start emissions.',
  };

  // 4. Evening
  const evening: TimelineRecommendation = {
    id: 'evening',
    timeBlockLabel: 'Evening',
    timeWindowHint: '17:00 – 20:30 IST',
    priority: isHighPollution ? 'Essential' : 'Recommended',
    title: isHighPollution
      ? 'Close up before evening traffic peak & control cooking smoke'
      : 'Low-emission evening wind-down and clean kitchen ventilation',
    action: isHighPollution
      ? `Close windows and exterior doors before ${peakWindowText}. ${
          hasExhaust
            ? 'Run the kitchen exhaust or chimney before heating oil/tadka and keep it on for 10 minutes after cooking.'
            : 'Cover pans while cooking, minimize deep-frying/charring, and use a table fan angled out a slightly cracked kitchen window only while actively cooking.'
        } Wet-mop high-traffic floors instead of dry brooming.`
      : `Choose indoor play or calm walks away from arterial roads. ${
          hasExhaust ? 'Use the kitchen exhaust during dinner prep' : 'Cover pans and ventilate the kitchen during dinner prep'
        } and avoid burning dry leaves, candles, or incense.`,
    whyItHelps: `Evening commuter traffic and falling night temperatures cause ${air.dominantPollutant} to spike rapidly; meanwhile, high-heat Indian cooking (tadka/frying) can briefly push indoor PM2.5 above outdoor smog levels.`,
    healthExposureImpact: hasChildren
      ? 'Keeps children out of peak roadside evening haze and lowers indoor cooking-smoke peaks in the living room.'
      : 'Prevents indoor PM2.5 spikes from cooking and evening traffic infiltration.',
    lowEmissionImpact:
      'Switching off idling engines at gates/markets and eliminating open biomass, incense, or waste burning directly reduces neighborhood fine-particle load.',
  };

  // 5. Bedtime
  const bedtime: TimelineRecommendation = {
    id: 'bedtime',
    timeBlockLabel: 'Bedtime',
    timeWindowHint: '21:00 – 06:00 IST',
    priority: risk.requiresSevereAdvisory ? 'Essential' : 'Recommended',
    title: hasPurifier
      ? 'Create a clean-air sleep zone for overnight recovery'
      : 'Seal drafts and keep the bedroom particulate-free overnight',
    action: hasPurifier
      ? 'Close the bedroom door and windows, place the HEPA purifier 30–50 cm clear of walls/curtains, run on high for 20 minutes before sleep, then switch to quiet/medium overnight. Check filter dust once a week.'
      : 'Keep bedroom windows shut overnight, place a rolled damp cloth along wide under-door gaps if hallway smoke enters, avoid mosquito coils (prefer plug-in nets or window screens), and wash face/hands before sleep.',
    whyItHelps:
      'You spend ~8 continuous hours breathing bedroom air; lowering overnight PM2.5 gives airways an extended recovery period even when outdoor smog peaks past midnight.',
    healthExposureImpact:
      hasSeniors || profile.householdMembers.includes('asthma_respiratory')
        ? 'Supports calmer overnight breathing and reduces morning throat irritation or wheezing.'
        : 'Provides 7–8 hours of substantially cleaner recovery air overnight.',
    lowEmissionImpact:
      'Proper room sealing lets a single purifier run on low wattage (~15–25 W) instead of overworking across an open home, saving electricity.',
  };

  return [morning, commute, daytime, evening, bedtime];
}

function formatTimingSuffix(timing: UserProfile['workSchoolTiming']): string {
  switch (timing) {
    case 'early_morning':
      return ' · 07:00–15:00 schedule';
    case 'late_shift':
      return ' · 12:00–21:00 shift';
    case 'flexible_home':
      return ' · flexible timing';
    default:
      return '';
  }
}

function buildCommuteRecommendation(
  profile: UserProfile,
  isHighPollution: boolean,
  isModerateOrWorse: boolean,
  aqiLabel: string,
  hasMasks: boolean,
  hasChildren: boolean,
  bestWindowText: string
): TimelineRecommendation {
  const safeDurationMin =
    Number.isFinite(profile.commuteDurationMin) && profile.commuteDurationMin > 0
      ? Math.round(profile.commuteDurationMin)
      : 0;
  const durationLabel =
    safeDurationMin > 0 ? `${safeDurationMin} min one-way` : 'Short local trip';
  const timingHint = `${durationLabel}${formatTimingSuffix(profile.workSchoolTiming)}`;
  const timingTip =
    profile.workSchoolTiming === 'early_morning' && isHighPollution
      ? ' Early-morning departures coincide with peak winter inversion, so keep masks/cabin sealing active from the start of your trip.'
      : profile.workSchoolTiming === 'late_shift' && isHighPollution
        ? ' Your evening return overlaps with night inversion buildup, so keep an N95 mask ready for the trip home.'
        : '';

  if (profile.commuteMode === 'work_from_home') {
    return {
      id: 'commute',
      timeBlockLabel: 'Commute',
      timeWindowHint: 'Work / School Transitions',
      priority: 'Low-Emission Opportunity',
      title: hasChildren
        ? 'Coordinate shared school drop-offs & avoid curbside idling'
        : 'Maintain remote-work advantage on high-smog days',
      action: hasChildren
        ? 'If doing a school run, coordinate a neighborhood carpool or school bus, keep vehicle AC on Recirculate mode, and switch off the engine while waiting outside school gates.'
        : 'Keep meetings remote today rather than scheduling optional across-town trips. If you must travel, leave closer to midday when dispersion improves.',
      whyItHelps:
        'Staying off congested winter roads avoids the highest roadside concentration of ultrafine PM2.5 and NO2 (often 2–3× neighborhood ambient levels).',
      healthExposureImpact: 'Eliminates direct roadside commute exposure.',
      lowEmissionImpact:
        'Each remote workday avoids an entire round-trip commute of tailpipe CO2, NOx, and brake/tire particulate emissions.',
    };
  }

  if (profile.commuteMode === 'car') {
    return {
      id: 'commute',
      timeBlockLabel: 'Commute',
      timeWindowHint: timingHint,
      priority: isHighPollution ? 'Essential' : 'Low-Emission Opportunity',
      title: isHighPollution
        ? 'Shift to Metro/carpool where feasible, or seal cabin air & cut idling'
        : 'Replace solo car trips with Metro, bus, or carpool',
      action: isHighPollution
        ? `Check if you can work remotely today, shift to the Metro with a well-fitted N95 mask on the short walk leg, or carpool with 1–2 colleagues. If driving is unavoidable, set cabin AC to Recirculate (briefly open for 30 sec every 20 min to manage CO2), switch off the engine at red lights >30 sec, and depart outside peak jam hours where possible.${timingTip}`
        : `Switch ${
            safeDurationMin > 0 ? `today's ${safeDurationMin}-minute solo drive` : 'solo car errands'
          } to Metro, AC bus, or a 2–3 person carpool, and avoid engine idling at signals and pickup zones.`,
      whyItHelps:
        'Solo cars are a leading urban source of NO2 and secondary PM2.5, while cabin Recirculate mode cuts in-car particulate ingress by over half compared to open windows.',
      healthExposureImpact:
        'Protects occupants from dense bumper-to-bumper exhaust while avoiding unsafe long walks in severe smog.',
      lowEmissionImpact:
        'Shifting a solo car commute to Metro/bus or carpooling cuts per-passenger commute CO2 by 50–80% and reduces neighborhood tailpipe particulates.',
    };
  }

  if (profile.commuteMode === 'two_wheeler') {
    return {
      id: 'commute',
      timeBlockLabel: 'Commute',
      timeWindowHint: timingHint,
      priority: 'Essential',
      title: isHighPollution
        ? 'Switch from two-wheeler to enclosed Metro/bus or wear a snug N95'
        : 'Protect roadside breathing & avoid idling in traffic',
      action: isHighPollution
        ? `Two-wheeler riders inhale direct exhaust at tailpipe height. Switch to Metro, AC bus, or a shared cab/carpool today if available. If you must ride, wear a tight-fitting N95/KN95 mask (${
            hasMasks ? 'you have masks on hand' : 'consider keeping 2–3 N95 masks ready'
          }) under your helmet, choose quieter side streets over heavy diesel corridors, and switch off your engine at long signals.${timingTip}`
        : `Wear a snug N95 mask along heavy traffic corridors, avoid idling at signals, and combine return-home errands along your route rather than making a second trip.`,
      whyItHelps:
        'Open-air riding exposes riders to sharp roadside spikes of PM2.5 and NO2 from adjacent buses and trucks.',
      healthExposureImpact:
        'A properly sealed N95 mask or enclosed Metro transit drastically reduces inhaled roadside soot compared to cloth scarves or handkerchiefs.',
      lowEmissionImpact:
        'Moving to Metro/bus and avoiding signal idling cuts both personal exposure and street-level combustion emissions.',
    };
  }

  if (profile.commuteMode === 'walk_cycle') {
    return {
      id: 'commute',
      timeBlockLabel: 'Commute',
      timeWindowHint: timingHint,
      priority: isHighPollution ? 'Essential' : 'Recommended',
      title: isHighPollution
        ? 'Do not push long outdoor walks/cycling during poor air — shorten or use transit'
        : 'Keep active transit on quieter streets away from diesel traffic',
      action: isHighPollution
        ? `Health comes first: during ${aqiLabel.toLowerCase()} air, replace long walking or cycling legs with Metro, electric feeder, or shared transit. For unavoidable short walks, wear a well-fitted N95 mask, slow your pace to avoid heavy mouth-breathing, and aim for ${bestWindowText}.${timingTip}`
        : `Stick to tree-lined or low-traffic back lanes rather than main arterial roads, keep a steady pace, and wear an N95 mask if crossing congested intersections.`,
      whyItHelps:
        'We never recommend unsafe outdoor exertion just to cut emissions—vigorous cycling or brisk walking in heavy smog multiplies inhaled particulate dose.',
      healthExposureImpact:
        'Protects lung health during high-pollution spikes while preserving low-emission habits on cleaner days.',
      lowEmissionImpact:
        'Pairing short masked walk legs with Metro or electric e-rickshaw feeders keeps travel low-emission without compromising respiratory safety.',
    };
  }

  if (profile.commuteMode === 'mixed_mode') {
    return {
      id: 'commute',
      timeBlockLabel: 'Commute',
      timeWindowHint: timingHint,
      priority: isModerateOrWorse ? 'Recommended' : 'Low-Emission Opportunity',
      title: 'Protect open feeder legs & keep main transit low-emission',
      action: isHighPollution
        ? `Your mixed-mode trip already keeps main-leg emissions down. Wear a snug N95 mask on open-air feeder or station walks, switch off any private vehicle at signals >30 sec, and consider shifting the feeder leg to enclosed transit on Severe days.${timingTip}`
        : 'Continue combining low-emission transit with short feeder legs, and bundle quick errands near your transit hub to avoid extra trips.',
      whyItHelps:
        'Feeder waiting zones and roadside transfers typically contribute the highest short-term PM2.5 spike in a multi-modal commute.',
      healthExposureImpact:
        'Reduces particulate inhalation on the exposed transfer legs of a mixed-mode commute.',
      lowEmissionImpact:
        'Replacing private-vehicle feeder segments with transit or consolidated trips further lowers per-trip emissions.',
    };
  }

  // metro, bus, metro_bus, or carpool_shared
  const modeDisplay =
    profile.commuteMode === 'metro'
      ? 'Metro rail'
      : profile.commuteMode === 'bus'
        ? 'city bus'
        : profile.commuteMode === 'metro_bus'
          ? 'Metro/bus'
          : 'carpool';

  return {
    id: 'commute',
    timeBlockLabel: 'Commute',
    timeWindowHint: timingHint,
    priority: isModerateOrWorse ? 'Recommended' : 'Low-Emission Opportunity',
    title: 'Keep using shared/public transit and shield your last-mile walk',
    action: isHighPollution
      ? `Your ${modeDisplay} commute already keeps per-passenger emissions low. Wear a snug N95 mask while waiting at roadside stops or walking the last mile, and if possible stagger arrival/departure by 30–45 minutes to avoid peak traffic queues.${timingTip}`
      : `Continue with ${modeDisplay} travel and bundle quick errands near your station/stop so no extra vehicle trip is needed later.`,
    whyItHelps:
      'Enclosed Metro coaches, buses, and shared rides limit total vehicles on the road; wearing an N95 during curbside boarding protects against the highest-exposure 10 minutes of the trip.',
    healthExposureImpact:
      'Shields the highest-concentration boarding and last-mile segments of a transit trip.',
    lowEmissionImpact:
      'Sustaining public transit or higher-occupancy carpooling avoids adding solo private vehicles to congested urban corridors.',
  };
}
