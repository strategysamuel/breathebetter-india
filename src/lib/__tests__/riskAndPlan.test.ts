import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculatePersonalRisk } from '../riskEngine.ts';
import { buildDailyPlan } from '../planEngine.ts';
import { buildExplicitDemoAirQuality } from '../aqi.ts';
import { EVALUATOR_PRESETS, findCityById, findNearestIndianCity } from '../../data/cities.ts';
import type { CommuteMode, NormalizedAirQuality, UserProfile } from '../../types/airQuality.ts';

function makeAirWithIndex(
  indiaNaqi: number | null,
  overrides: Partial<NormalizedAirQuality> = {}
): NormalizedAirQuality {
  const base = buildExplicitDemoAirQuality('Delhi', 28.6139, 77.209);
  return {
    ...base,
    indices: {
      india_naqi: indiaNaqi,
      us_aqi: indiaNaqi,
      european_aqi: indiaNaqi !== null ? Math.min(100, Math.round(indiaNaqi / 4)) : null,
    },
    ...overrides,
  };
}

describe('Personal Risk Engine (src/lib/riskEngine.ts)', () => {
  const baseProfile: UserProfile = {
    ...EVALUATOR_PRESETS[0].profile,
    householdMembers: [],
    commuteMode: 'metro',
    commuteDurationMin: 20,
    outdoorActivities: ['mostly_indoors'],
    indoorResources: ['closable_windows', 'n95_masks'],
  };

  it('produces all five risk tiers cleanly and keeps factor math sum-exact even when vulnerability cap applies', () => {
    // Low risk (Good air + purifier credit)
    const low = calculatePersonalRisk(
      makeAirWithIndex(35),
      { ...baseProfile, indoorResources: ['closable_windows', 'hepa_purifier'] },
      'india_naqi'
    );
    assert.equal(low.level, 'Low');
    assert.equal(low.requiresSevereAdvisory, false);
    assert.match(low.summary, /good window to ventilate/i);

    // Moderate risk (Moderate air, no sensitivities)
    const moderate = calculatePersonalRisk(makeAirWithIndex(140), baseProfile, 'india_naqi');
    assert.equal(moderate.level, 'Moderate');
    assert.equal(moderate.requiresSevereAdvisory, false);

    // Elevated risk (Poor air, basic profile)
    const elevated = calculatePersonalRisk(makeAirWithIndex(240), baseProfile, 'india_naqi');
    assert.equal(elevated.level, 'Elevated');

    // High risk (Very Poor air, no sensitivities -> 66)
    const high = calculatePersonalRisk(makeAirWithIndex(330), baseProfile, 'india_naqi');
    assert.equal(high.level, 'High');
    assert.equal(high.requiresSevereAdvisory, true);

    // Severe risk + all 5 vulnerabilities selected (raw = 42, capped at 24 -> transparent -18 cap factor)
    const maxSensitiveProfile: UserProfile = {
      ...baseProfile,
      householdMembers: ['asthma_respiratory', 'heart_condition', 'seniors', 'children', 'pregnant'],
      commuteMode: 'two_wheeler',
      commuteDurationMin: 35,
      outdoorActivities: ['morning_walk_jog'],
      indoorResources: ['closable_windows'], // triggers +4 limited filtration
    };
    const severe = calculatePersonalRisk(makeAirWithIndex(430), maxSensitiveProfile, 'india_naqi');
    assert.equal(severe.level, 'Severe');
    assert.equal(severe.score, 100);
    assert.equal(severe.vulnerabilityPoints, 24);
    assert.equal(severe.requiresSevereAdvisory, true);
    assert.ok(severe.factors.some((f) => f.label === 'Sensitivity cap applied' && f.points === -18));

    const factorSum = severe.factors.reduce((sum, f) => sum + f.points, 0);
    assert.equal(
      factorSum,
      severe.baseAirPoints + severe.vulnerabilityPoints + severe.exposurePoints,
      'Displayed risk factor points must sum identically to base + vulnerability + exposure'
    );
  });

  it('guards zero-minute open-air commutes and handles unavailable composite AQI truthfully', () => {
    const zeroMinScooter = calculatePersonalRisk(
      makeAirWithIndex(260),
      { ...baseProfile, commuteMode: 'two_wheeler', commuteDurationMin: 0 },
      'india_naqi'
    );
    assert.ok(
      !zeroMinScooter.factors.some((f) => f.label === 'Unenclosed roadside commute'),
      '0-minute commute must not receive a roadside exposure penalty'
    );

    const shortScooter = calculatePersonalRisk(
      makeAirWithIndex(260),
      { ...baseProfile, commuteMode: 'two_wheeler', commuteDurationMin: 15 },
      'india_naqi'
    );
    assert.ok(
      shortScooter.factors.some((f) => f.label === 'Unenclosed roadside commute' && f.points === 6)
    );

    const unavailable = calculatePersonalRisk(
      makeAirWithIndex(null),
      { ...baseProfile, householdMembers: ['children'] },
      'india_naqi'
    );
    assert.equal(unavailable.baseAirPoints, 36);
    assert.match(unavailable.summary, /temporarily unavailable/i);
    assert.doesNotMatch(unavailable.summary, /Air quality is Unavailable\. Most everyday/i);
  });
});

describe('Daily Plan Engine (src/lib/planEngine.ts)', () => {
  const highAir = makeAirWithIndex(340);
  const lowAir = makeAirWithIndex(45);
  const unavailableAir = makeAirWithIndex(null, {
    lowestExposureWindow: null,
    peakPollutionWindow: null,
  });

  it('generates all 5 daily slots across every commute mode and enforces safety-first guidance in poor air', () => {
    const modes: CommuteMode[] = [
      'work_from_home',
      'car',
      'two_wheeler',
      'walk_cycle',
      'mixed_mode',
      'metro',
      'bus',
      'metro_bus',
      'carpool_shared',
    ];

    for (const mode of modes) {
      for (const air of [highAir, lowAir]) {
        const profile: UserProfile = {
          ...EVALUATOR_PRESETS[0].profile,
          commuteMode: mode,
          commuteDurationMin: 35,
          workSchoolTiming: mode === 'car' ? 'early_morning' : mode === 'two_wheeler' ? 'late_shift' : 'flexible_home',
          indoorResources:
            mode === 'car'
              ? ['closable_windows', 'hepa_purifier', 'exhaust_fan', 'n95_masks']
              : ['closable_windows'],
          householdMembers: mode === 'work_from_home' ? ['children', 'seniors'] : [],
          outdoorActivities: mode === 'walk_cycle' ? ['morning_walk_jog'] : ['market_errands'],
        };
        const risk = calculatePersonalRisk(air, profile, 'india_naqi');
        const plan = buildDailyPlan(air, profile, risk, 'india_naqi');

        assert.equal(plan.length, 5, `Expected 5 timeline slots for mode=${mode}`);
        assert.deepEqual(
          plan.map((s) => s.id),
          ['morning', 'commute', 'daytime', 'evening', 'bedtime']
        );

        const commuteSlot = plan[1];
        if (mode === 'walk_cycle' && air === highAir) {
          assert.match(commuteSlot.action, /Health comes first: during very poor air/i);
          assert.match(commuteSlot.whyItHelps, /never recommend unsafe outdoor exertion/i);
        }
        if (mode === 'car' && air === highAir) {
          assert.match(commuteSlot.timeWindowHint, /07:00–15:00 schedule/);
          assert.match(commuteSlot.action, /Early-morning departures/i);
        }
        if (mode === 'two_wheeler' && air === highAir) {
          assert.match(commuteSlot.timeWindowHint, /12:00–21:00 shift/);
          assert.match(commuteSlot.action, /evening return overlaps/i);
        }
      }
    }
  });

  it('handles unavailable AQI, missing forecast windows, and 0-minute commute cleanly without broken copy', () => {
    const profile: UserProfile = {
      ...EVALUATOR_PRESETS[2].profile,
      commuteMode: 'car',
      commuteDurationMin: 0,
      indoorResources: ['closable_windows'],
    };
    const risk = calculatePersonalRisk(unavailableAir, profile, 'india_naqi');
    const plan = buildDailyPlan(unavailableAir, profile, risk, 'india_naqi');

    assert.equal(plan.length, 5);
    assert.match(plan[0].whyItHelps, /Composite AQI is temporarily unavailable/i);
    assert.doesNotMatch(plan[0].whyItHelps, /Current Unavailable air/i);
    assert.equal(plan[1].timeWindowHint, 'Short local trip · flexible timing');
    assert.doesNotMatch(plan[1].action, /0-minute solo drive/);
    assert.equal(plan[2].timeWindowHint, '12:00 – 16:30 IST');
  });
});

describe('Indian Cities & Geolocation Helper (src/data/cities.ts)', () => {
  it('resolves known cities, defaults unknown IDs to Delhi, and computes nearest city safely', () => {
    assert.equal(findCityById('bengaluru').name, 'Bengaluru');
    assert.equal(findCityById('unknown_city_xyz').id, 'delhi');

    const nearMumbai = findNearestIndianCity(19.1, 72.9);
    assert.equal(nearMumbai.city.id, 'mumbai');
    assert.ok(nearMumbai.distanceKm >= 0 && nearMumbai.distanceKm < 15);

    const nearKolkata = findNearestIndianCity(22.57, 88.36);
    assert.equal(nearKolkata.city.id, 'kolkata');
    assert.equal(nearKolkata.distanceKm, 0);

    // Antipodal and non-finite coordinates never produce NaN or Infinity
    const antipodal = findNearestIndianCity(-28.6139, -102.791);
    assert.ok(Number.isFinite(antipodal.distanceKm) && antipodal.distanceKm > 0);

    const invalidCoords = findNearestIndianCity(Number.NaN, Number.POSITIVE_INFINITY);
    assert.equal(invalidCoords.city.id, 'delhi');
    assert.equal(invalidCoords.distanceKm, 0);
  });
});
