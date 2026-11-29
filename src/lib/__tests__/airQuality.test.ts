import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyAqi,
  computeCpcbNaqiFromAveraged,
  normalizeOpenMeteoResponse,
  buildExplicitDemoAirQuality,
  INDICATIVE_CPCB_MODELLED_LABEL,
} from '../aqi.ts';
import { calculatePersonalRisk } from '../riskEngine.ts';
import { buildDailyPlan } from '../planEngine.ts';
import {
  calculateImpactSummary,
  EMISSION_FACTORS,
  getAvailableLowEmissionActions,
} from '../impactCalculator.ts';
import { EVALUATOR_PRESETS } from '../../data/cities.ts';

function build24hHistoricalPlusFutureMock() {
  const times: string[] = [];
  const pm2_5: number[] = [];
  const pm10: number[] = [];
  const ozone: number[] = [];
  const nitrogen_dioxide: number[] = [];
  const sulphur_dioxide: number[] = [];
  const carbon_monoxide: number[] = [];
  const ammonia: Array<number | null> = [];
  const us_aqi: number[] = [];
  const european_aqi: number[] = [];

  // 24 preceding hours ending at 2026-11-21T08:00 (2026-11-20T09:00 .. 2026-11-21T08:00)
  const startMs = Date.parse('2026-11-20T09:00:00+05:30');
  for (let h = 0; h < 24; h++) {
    const dt = new Date(startMs + h * 3600 * 1000);
    const ist = new Date(dt.getTime() + 5.5 * 3600 * 1000);
    const isoLocal = ist.toISOString().slice(0, 16);
    times.push(isoLocal);
    pm2_5.push(140);
    pm10.push(220);
    ozone.push(40);
    nitrogen_dioxide.push(55);
    sulphur_dioxide.push(22);
    carbon_monoxide.push(1500); // 1.5 mg/m³
    ammonia.push(null);
    us_aqi.push(196);
    european_aqi.push(94);
  }

  // 5 future forecast hours (09:00 .. 13:00 IST) with a clear lower-exposure window 11:00–13:00
  const futureHours = [
    { t: '2026-11-21T09:00', pm25: 130, pm10: 200, o3: 35, no2: 52, us: 189, eu: 90 },
    { t: '2026-11-21T10:00', pm25: 110, pm10: 170, o3: 42, no2: 44, us: 179, eu: 82 },
    { t: '2026-11-21T11:00', pm25: 70, pm10: 120, o3: 55, no2: 30, us: 158, eu: 68 },
    { t: '2026-11-21T12:00', pm25: 62, pm10: 110, o3: 60, no2: 28, us: 154, eu: 62 },
    { t: '2026-11-21T13:00', pm25: 68, pm10: 115, o3: 58, no2: 32, us: 157, eu: 65 },
  ];

  for (const f of futureHours) {
    times.push(f.t);
    pm2_5.push(f.pm25);
    pm10.push(f.pm10);
    ozone.push(f.o3);
    nitrogen_dioxide.push(f.no2);
    sulphur_dioxide.push(18);
    carbon_monoxide.push(1200);
    ammonia.push(null);
    us_aqi.push(f.us);
    european_aqi.push(f.eu);
  }

  return {
    latitude: 28.6139,
    longitude: 77.209,
    current_units: { carbon_monoxide: 'μg/m³' },
    hourly_units: { carbon_monoxide: 'μg/m³' },
    current: {
      time: '2026-11-21T08:00',
      pm2_5: 140.4,
      pm10: 220.2,
      ozone: 32.1,
      nitrogen_dioxide: 58.6,
      sulphur_dioxide: 22.0,
      carbon_monoxide: 1500,
      ammonia: null,
      us_aqi: 196,
      european_aqi: 94,
    },
    hourly: {
      time: times,
      pm2_5,
      pm10,
      ozone,
      nitrogen_dioxide,
      sulphur_dioxide,
      carbon_monoxide,
      ammonia,
      us_aqi,
      european_aqi,
    },
  };
}

describe('AQI Classification & CPCB Sub-Index Regression', () => {
  it('computes indicative CPCB NAQI accurately from properly averaged pollutant inputs', () => {
    const good = computeCpcbNaqiFromAveraged({
      pm2_5: { averagedValue: 20, validHoursIn24hWindow: 24 },
      pm10: { averagedValue: 35, validHoursIn24hWindow: 24 },
      o3: { averagedValue: 25, validHoursIn24hWindow: 24 },
      no2: { averagedValue: 15, validHoursIn24hWindow: 24 },
    });
    assert.ok(good.value !== null && good.value <= 50);

    const veryPoor = computeCpcbNaqiFromAveraged({
      pm2_5: { averagedValue: 185, validHoursIn24hWindow: 24 },
      pm10: { averagedValue: 210, validHoursIn24hWindow: 24 },
      o3: { averagedValue: 40, validHoursIn24hWindow: 24 },
      no2: { averagedValue: 55, validHoursIn24hWindow: 24 },
    });
    assert.ok(veryPoor.value !== null && veryPoor.value >= 301 && veryPoor.value <= 400);
    assert.equal(veryPoor.dominantPollutant, 'PM2.5');

    const severe = computeCpcbNaqiFromAveraged({
      pm2_5: { averagedValue: 320, validHoursIn24hWindow: 24 },
      pm10: { averagedValue: 410, validHoursIn24hWindow: 24 },
      o3: { averagedValue: 45, validHoursIn24hWindow: 24 },
      no2: { averagedValue: 70, validHoursIn24hWindow: 24 },
    });
    assert.ok(severe.value !== null && severe.value >= 401);
  });

  it('classifies India NAQI, US AQI, and European AQI with official textual labels', () => {
    assert.equal(classifyAqi(42, 'india_naqi').label, 'Good');
    assert.equal(classifyAqi(85, 'india_naqi').label, 'Satisfactory');
    assert.equal(classifyAqi(145, 'india_naqi').label, 'Moderately Polluted');
    assert.equal(classifyAqi(250, 'india_naqi').label, 'Poor');
    assert.equal(classifyAqi(340, 'india_naqi').label, 'Very Poor');
    assert.equal(classifyAqi(440, 'india_naqi').label, 'Severe');

    assert.equal(classifyAqi(125, 'us_aqi').label, 'Unhealthy for Sensitive Groups');
    assert.equal(classifyAqi(315, 'us_aqi').label, 'Hazardous');

    assert.equal(classifyAqi(15, 'european_aqi').label, 'Good');
    assert.equal(classifyAqi(110, 'european_aqi').label, 'Extremely Poor');
    assert.equal(classifyAqi(null, 'india_naqi').label, 'Unavailable');
    assert.equal(classifyAqi(null, 'india_naqi').level, 'unavailable');
  });
});

describe('Open-Meteo API Normalization & Validation', () => {
  it('normalizes valid Open-Meteo payloads with 24h history and identifies lowest-exposure window', () => {
    const mockRaw = build24hHistoricalPlusFutureMock();
    const normalized = normalizeOpenMeteoResponse(mockRaw, 'Delhi', '2026-11-21T02:35:00.000Z');
    assert.equal(normalized.locationName, 'Delhi');
    assert.equal(normalized.isDemoData, false);
    assert.equal(normalized.current.pm2_5, 140.4);
    assert.equal(normalized.indices.us_aqi, 196);
    assert.equal(normalized.cpcbMethodology.displayLabel, INDICATIVE_CPCB_MODELLED_LABEL);
    assert.equal(normalized.cpcbMethodology.isSufficient, true);
    assert.equal(normalized.indices.india_naqi, 315); // PM2.5 24h avg = 140 -> 300 + (140-120)*(100/130) = 315
    assert.ok(normalized.measurementTimeIstLabel.includes('IST'));
    assert.ok(normalized.lowestExposureWindow !== null);
    assert.equal(normalized.lowestExposureWindow?.startLabel, '11:00 IST');
    assert.equal(normalized.lowestExposureWindow?.endLabel, '13:00 IST');
  });

  it('rejects malformed or empty API payloads without fabricating numbers', () => {
    assert.throws(() => normalizeOpenMeteoResponse(null, 'Delhi'));
    assert.throws(() => normalizeOpenMeteoResponse({ latitude: 28.6, longitude: 77.2 }, 'Delhi'));
    assert.throws(() =>
      normalizeOpenMeteoResponse(
        {
          latitude: 28.6,
          longitude: 77.2,
          current: {
            time: '2026-11-21T08:00',
            pm2_5: -5,
            pm10: null,
            us_aqi: 'bad',
            european_aqi: null,
          },
        },
        'Delhi'
      )
    );
  });
});

describe('Personal Risk Prioritization & Daily Plan', () => {
  const sampleAir = buildExplicitDemoAirQuality('Delhi', 28.6139, 77.209);

  it('assigns higher risk score to senior with respiratory/heart conditions than healthy adult under same air', () => {
    const proProfile = EVALUATOR_PRESETS.find((p) => p.id === 'working_professional')!.profile;
    const seniorProfile = EVALUATOR_PRESETS.find((p) => p.id === 'senior_citizen')!.profile;

    const proRisk = calculatePersonalRisk(sampleAir, proProfile, 'india_naqi');
    const seniorRisk = calculatePersonalRisk(sampleAir, seniorProfile, 'india_naqi');

    assert.ok(seniorRisk.score > proRisk.score);
    assert.equal(seniorRisk.level, 'Severe');
    assert.equal(seniorRisk.requiresSevereAdvisory, true);
    assert.ok(seniorRisk.factors.length >= 3);
  });

  it('generates all 5 daily plan slots with required action, why, health, and emission fields', () => {
    const familyProfile = EVALUATOR_PRESETS.find((p) => p.id === 'family_young_children')!.profile;
    const risk = calculatePersonalRisk(sampleAir, familyProfile, 'india_naqi');
    const plan = buildDailyPlan(sampleAir, familyProfile, risk, 'india_naqi');

    assert.deepEqual(
      plan.map((item) => item.id),
      ['morning', 'commute', 'daytime', 'evening', 'bedtime']
    );

    for (const slot of plan) {
      assert.ok(slot.action.length > 20);
      assert.ok(slot.whyItHelps.length > 20);
      assert.ok(slot.healthExposureImpact.length > 15);
      assert.ok(slot.lowEmissionImpact.length > 15);
    }
  });
});

describe('Impact Calculator & Transparent Assumptions Regression', () => {
  it('calculates consistent CO2 savings from transparent emission factors', () => {
    const proProfile = EVALUATOR_PRESETS.find((p) => p.id === 'working_professional')!.profile;
    const options = getAvailableLowEmissionActions(proProfile);
    const idlingOption = options.find((o) => o.id === 'stop_engine_idling')!;

    assert.equal(
      idlingOption.dailyCo2KgSaved,
      Math.round(15 * EMISSION_FACTORS.carIdlingKgCo2PerMin * 100) / 100
    );

    const summary = calculateImpactSummary(
      ['shift_to_metro', 'stop_engine_idling'],
      proProfile,
      null
    );

    assert.ok(summary.dailyCo2KgSaved > 0);
    assert.equal(summary.directReductionKgPerDay, summary.dailyCo2KgSaved);
    assert.equal(summary.estimatedAvoidedKgPerDay, 0);
    assert.equal(summary.behaviouralAssumptionKgPerDay, 0);
    assert.equal(summary.monthlyCo2KgSaved, Math.round(summary.dailyCo2KgSaved * 22 * 10) / 10);
    assert.equal(summary.breakdown.length, 2);
    assert.ok(summary.assumptions.length >= 3);
    assert.ok(['Low', 'Moderate', 'Substantial'].includes(summary.qualitativeAvoidedExposure));
  });
});
