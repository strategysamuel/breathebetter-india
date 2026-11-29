import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CPCB_POLLUTANT_ORDER,
  INDICATIVE_CPCB_MODELLED_LABEL,
  computeCpcbSubIndex,
  compute24HourAverage,
  computeMax8HourRollingAverage,
  computeCpcbNaqiFromAveraged,
  convertCoUgM3ToMgM3,
  normalizeConcentrationUnit,
  parseIstTimestampToEpochMs,
  extractPreceding24HourWindow,
  normalizeOpenMeteoResponse,
} from '../aqi.ts';

function generateIstHourlyTimestamps(endIsoLocal: string, countBeforeAndIncludingEnd: number, futureHours: number): string[] {
  const endMs = parseIstTimestampToEpochMs(endIsoLocal)!;
  const result: string[] = [];
  for (let offset = -(countBeforeAndIncludingEnd - 1); offset <= futureHours; offset++) {
    const ms = endMs + offset * 3600 * 1000;
    const istDate = new Date(ms + 5.5 * 3600 * 1000);
    result.push(istDate.toISOString().slice(0, 16));
  }
  return result;
}

describe('CPCB 8-Pollutant Sub-Index Breakpoints & Linear Interpolation', () => {
  it('supports all 8 official CPCB NAQI pollutants across bands and Severe continuation', () => {
    assert.deepEqual(CPCB_POLLUTANT_ORDER, ['pm2_5', 'pm10', 'no2', 'so2', 'co', 'o3', 'nh3', 'pb']);

    // PM2.5 (24h, µg/m³)
    assert.equal(computeCpcbSubIndex('pm2_5', 0), 0);
    assert.equal(computeCpcbSubIndex('pm2_5', 30), 50);
    assert.equal(computeCpcbSubIndex('pm2_5', 60), 100);
    assert.equal(computeCpcbSubIndex('pm2_5', 75), 150);
    assert.equal(computeCpcbSubIndex('pm2_5', 90), 200);
    assert.equal(computeCpcbSubIndex('pm2_5', 120), 300);
    assert.equal(computeCpcbSubIndex('pm2_5', 250), 400);
    assert.equal(computeCpcbSubIndex('pm2_5', 315), 450);
    assert.equal(computeCpcbSubIndex('pm2_5', 500), 500); // capped at 500

    // PM10 (24h, µg/m³)
    assert.equal(computeCpcbSubIndex('pm10', 50), 50);
    assert.equal(computeCpcbSubIndex('pm10', 100), 100);
    assert.equal(computeCpcbSubIndex('pm10', 175), 150);
    assert.equal(computeCpcbSubIndex('pm10', 350), 300);
    assert.equal(computeCpcbSubIndex('pm10', 430), 400);
    assert.equal(computeCpcbSubIndex('pm10', 470), 450);

    // NO2 (24h, µg/m³)
    assert.equal(computeCpcbSubIndex('no2', 40), 50);
    assert.equal(computeCpcbSubIndex('no2', 80), 100);
    assert.equal(computeCpcbSubIndex('no2', 130), 150);
    assert.equal(computeCpcbSubIndex('no2', 400), 400);
    assert.equal(computeCpcbSubIndex('no2', 460), 450);

    // SO2 (24h, µg/m³)
    assert.equal(computeCpcbSubIndex('so2', 40), 50);
    assert.equal(computeCpcbSubIndex('so2', 80), 100);
    assert.equal(computeCpcbSubIndex('so2', 230), 150);
    assert.equal(computeCpcbSubIndex('so2', 1600), 400);
    assert.equal(computeCpcbSubIndex('so2', 2000), 450);

    // CO (8h, mg/m³) — continuous fractional interpolation without gaps
    assert.equal(computeCpcbSubIndex('co', 0.5), 25);
    assert.equal(computeCpcbSubIndex('co', 1.0), 50);
    assert.equal(computeCpcbSubIndex('co', 1.5), 75);
    assert.equal(computeCpcbSubIndex('co', 2.0), 100);
    assert.equal(computeCpcbSubIndex('co', 6.0), 150);
    assert.equal(computeCpcbSubIndex('co', 17.0), 300);
    assert.equal(computeCpcbSubIndex('co', 34.0), 400);
    assert.equal(computeCpcbSubIndex('co', 42.5), 450);

    // O3 (8h, µg/m³)
    assert.equal(computeCpcbSubIndex('o3', 50), 50);
    assert.equal(computeCpcbSubIndex('o3', 100), 100);
    assert.equal(computeCpcbSubIndex('o3', 134), 150);
    assert.equal(computeCpcbSubIndex('o3', 208), 300);
    assert.equal(computeCpcbSubIndex('o3', 748), 400);
    assert.equal(computeCpcbSubIndex('o3', 1018), 450);

    // NH3 (24h, µg/m³)
    assert.equal(computeCpcbSubIndex('nh3', 200), 50);
    assert.equal(computeCpcbSubIndex('nh3', 400), 100);
    assert.equal(computeCpcbSubIndex('nh3', 600), 150);
    assert.equal(computeCpcbSubIndex('nh3', 1800), 400);
    assert.equal(computeCpcbSubIndex('nh3', 2100), 450);

    // Pb (24h, µg/m³) — continuous fractional interpolation
    assert.equal(computeCpcbSubIndex('pb', 0.25), 25);
    assert.equal(computeCpcbSubIndex('pb', 0.5), 50);
    assert.equal(computeCpcbSubIndex('pb', 0.75), 75);
    assert.equal(computeCpcbSubIndex('pb', 1.0), 100);
    assert.equal(computeCpcbSubIndex('pb', 1.5), 150);
    assert.equal(computeCpcbSubIndex('pb', 3.5), 400);
    assert.equal(computeCpcbSubIndex('pb', 3.75), 450);
  });

  it('returns null for negative, NaN, Infinity, or missing concentrations', () => {
    assert.equal(computeCpcbSubIndex('pm2_5', -1), null);
    assert.equal(computeCpcbSubIndex('co', Number.NaN), null);
    assert.equal(computeCpcbSubIndex('o3', Number.POSITIVE_INFINITY), null);
    assert.equal(computeCpcbSubIndex('nh3', null), null);
    assert.equal(computeCpcbSubIndex('pb', undefined), null);
  });
});

describe('Unit Conversions & Normalization', () => {
  it('converts CO from µg/m³ to mg/m³ accurately and rejects invalid inputs', () => {
    assert.equal(convertCoUgM3ToMgM3(0), 0);
    assert.equal(convertCoUgM3ToMgM3(1000), 1);
    assert.equal(convertCoUgM3ToMgM3(1850), 1.85);
    assert.equal(convertCoUgM3ToMgM3(245), 0.245);
    assert.equal(convertCoUgM3ToMgM3(-50), null);
    assert.equal(convertCoUgM3ToMgM3(null), null);
    assert.equal(convertCoUgM3ToMgM3(Number.NaN), null);
  });

  it('normalizes Greek mu (U+03BC) and micro sign (U+00B5) unit strings cleanly', () => {
    assert.equal(normalizeConcentrationUnit('μg/m³'), 'µg/m³');
    assert.equal(normalizeConcentrationUnit('µg/m³'), 'µg/m³');
    assert.equal(normalizeConcentrationUnit('ug/m3'), 'µg/m³');
    assert.equal(normalizeConcentrationUnit('mg/m³'), 'mg/m³');
    assert.equal(normalizeConcentrationUnit('mg/m3'), 'mg/m³');
    assert.equal(normalizeConcentrationUnit('ppm'), null);
    assert.equal(normalizeConcentrationUnit(null), null);
  });
});

describe('Official CPCB Averaging Periods & Data Completeness Rules', () => {
  it('enforces >=16 valid hours for 24-hour averages and never substitutes missing hours with zero', () => {
    // 16 valid hours of value 100 + 8 nulls => average MUST be 100 (NOT 66.67)
    const sixteenValid: Array<number | null> = [
      ...Array(16).fill(100),
      ...Array(8).fill(null),
    ];
    const pass = compute24HourAverage(sixteenValid);
    assert.equal(pass.validHours, 16);
    assert.equal(pass.average, 100);

    // 15 valid hours + 9 nulls => MUST reject (<16h CPCB rule)
    const fifteenValid: Array<number | null> = [
      ...Array(15).fill(100),
      ...Array(9).fill(null),
    ];
    const fail = compute24HourAverage(fifteenValid);
    assert.equal(fail.validHours, 15);
    assert.equal(fail.average, null);
  });

  it('computes max 8-hour rolling average requiring >=16h in 24h AND complete 8/8 contiguous blocks', () => {
    // 24 hours where hours 8..15 peak at 120 and other hours are 40 -> max 8h rolling avg = 120
    const series = [
      ...Array(8).fill(40),
      ...Array(8).fill(120),
      ...Array(8).fill(40),
    ];
    const res = computeMax8HourRollingAverage(series);
    assert.equal(res.validHours, 24);
    assert.equal(res.completeBlocks, 17);
    assert.equal(res.maxRolling8h, 120);

    // 15 valid contiguous hours => fails 16-hour CPCB rule
    const under16 = [...Array(15).fill(80), ...Array(9).fill(null)];
    const resUnder16 = computeMax8HourRollingAverage(under16);
    assert.equal(resUnder16.validHours, 15);
    assert.equal(resUnder16.maxRolling8h, null);

    // 20 valid hours with a null every 6th hour => ZERO complete 8/8 blocks (no invented 6-of-8 shortcut!)
    const fragmented24: Array<number | null> = Array.from({ length: 24 }, (_, idx) =>
      idx % 6 === 5 ? null : 90
    );
    const resFrag = computeMax8HourRollingAverage(fragmented24);
    assert.equal(resFrag.validHours, 20);
    assert.equal(resFrag.completeBlocks, 0);
    assert.equal(resFrag.maxRolling8h, null);
  });

  it('enforces >=3 valid pollutants including at least PM2.5 or PM10 for overall AQI', () => {
    // 4 gaseous pollutants WITHOUT PM2.5 or PM10 => overall AQI withheld, individual sub-indices preserved
    const noPm = computeCpcbNaqiFromAveraged({
      no2: { averagedValue: 80, validHoursIn24hWindow: 24 },
      so2: { averagedValue: 40, validHoursIn24hWindow: 24 },
      co: { averagedValue: 2.0, validHoursIn24hWindow: 24 },
      o3: { averagedValue: 100, validHoursIn24hWindow: 24 },
    });
    assert.equal(noPm.value, null);
    assert.equal(noPm.methodology.isSufficient, false);
    assert.equal(noPm.methodology.hasRequiredParticulate, false);
    assert.equal(noPm.methodology.validPollutantCount, 4);
    assert.ok(noPm.methodology.insufficiencyReason?.includes('neither PM2.5 nor PM10'));
    assert.equal(noPm.methodology.pollutants.find((p) => p.id === 'no2')?.subIndex, 100);

    // Only 2 pollutants even with PM2.5 and PM10 => overall AQI withheld
    const onlyTwo = computeCpcbNaqiFromAveraged({
      pm2_5: { averagedValue: 90, validHoursIn24hWindow: 24 },
      pm10: { averagedValue: 150, validHoursIn24hWindow: 24 },
    });
    assert.equal(onlyTwo.value, null);
    assert.equal(onlyTwo.methodology.isSufficient, false);
    assert.equal(onlyTwo.methodology.validPollutantCount, 2);
    assert.equal(onlyTwo.methodology.pollutants.find((p) => p.id === 'pm2_5')?.subIndex, 200);

    // Exactly 3 pollutants including PM10 (even without PM2.5) => valid
    const threeWithPm10 = computeCpcbNaqiFromAveraged({
      pm10: { averagedValue: 250, validHoursIn24hWindow: 20 },
      no2: { averagedValue: 40, validHoursIn24hWindow: 20 },
      so2: { averagedValue: 40, validHoursIn24hWindow: 20 },
    });
    assert.equal(threeWithPm10.value, 200);
    assert.equal(threeWithPm10.dominantPollutant, 'PM10');
    assert.equal(threeWithPm10.methodology.isSufficient, true);
  });
});

describe('Historical Windowing, Zero Future-Forecast Leakage & Provenance', () => {
  it('strictly excludes future forecast timestamps from the preceding 24-hour window', () => {
    const times = generateIstHourlyTimestamps('2026-11-21T10:00', 24, 48);
    assert.equal(times.length, 72);

    const win = extractPreceding24HourWindow(times, '2026-11-21T10:00');
    assert.equal(win.indices.length, 24);
    assert.equal(win.windowStartIso, '2026-11-20T11:00');
    assert.equal(win.windowEndIso, '2026-11-21T10:00');

    const refMs = parseIstTimestampToEpochMs('2026-11-21T10:00')!;
    for (const idx of win.indices) {
      const tMs = parseIstTimestampToEpochMs(times[idx])!;
      assert.ok(tMs <= refMs, `Included future timestamp ${times[idx]} beyond reference`);
    }
  });

  it('prevents extreme future forecast spikes from influencing current CPCB AQI and sets exact provenance labels', () => {
    const times = generateIstHourlyTimestamps('2026-11-21T10:00', 24, 24);
    // Past 24h (indices 0..23): clean PM2.5=30 (sub-index 50), PM10=50 (50), NO2=40 (50), SO2=40 (50), O3=50 (50), CO=1000 µg/m³=1.0 mg/m³ (50)
    // Future 24h (indices 24..47): massive PM2.5=450 spike that MUST NOT leak into CPCB NAQI
    const pm2_5 = times.map((_, idx) => (idx < 24 ? 30 : 450));
    const pm10 = times.map((_, idx) => (idx < 24 ? 50 : 600));
    const no2 = times.map((_, idx) => (idx < 24 ? 40 : 400));
    const so2 = times.map((_, idx) => (idx < 24 ? 40 : 800));
    const o3 = times.map((_, idx) => (idx < 24 ? 50 : 500));
    const co = times.map((_, idx) => (idx < 24 ? 1000 : 40000));
    const nh3 = times.map(() => null);
    const usAqi = times.map((_, idx) => (idx < 24 ? 89 : 450));
    const euAqi = times.map((_, idx) => (idx < 24 ? 45 : 150));

    const normalized = normalizeOpenMeteoResponse(
      {
        latitude: 28.6139,
        longitude: 77.209,
        current_units: { carbon_monoxide: 'μg/m³' },
        hourly_units: { carbon_monoxide: 'μg/m³' },
        current: {
          time: '2026-11-21T10:00',
          pm2_5: 30,
          pm10: 50,
          nitrogen_dioxide: 40,
          sulphur_dioxide: 40,
          ozone: 50,
          carbon_monoxide: 1000,
          ammonia: null,
          us_aqi: 89,
          european_aqi: 45,
        },
        hourly: {
          time: times,
          pm2_5,
          pm10,
          nitrogen_dioxide: no2,
          sulphur_dioxide: so2,
          ozone: o3,
          carbon_monoxide: co,
          ammonia: nh3,
          us_aqi: usAqi,
          european_aqi: euAqi,
        },
      },
      'Delhi',
      '2026-11-21T04:35:00.000Z'
    );

    // Must equal 50 (from past 24h), NOT 500 (from future forecast spike)
    assert.equal(normalized.indices.india_naqi, 50);
    assert.equal(normalized.cpcbMethodology.displayLabel, INDICATIVE_CPCB_MODELLED_LABEL);
    assert.equal(normalized.cpcbMethodology.isOfficialCpcbMeasurement, false);
    assert.equal(normalized.cpcbMethodology.validPollutantCount, 6);
    assert.equal(normalized.current.carbon_monoxide_mg_m3, 1);

    // NH3 & Pb must be explicitly 'unavailable' and null — never substituted with 0
    const nh3Detail = normalized.cpcbMethodology.pollutants.find((p) => p.id === 'nh3')!;
    const pbDetail = normalized.cpcbMethodology.pollutants.find((p) => p.id === 'pb')!;
    assert.equal(nh3Detail.status, 'unavailable');
    assert.equal(nh3Detail.averagedValue, null);
    assert.equal(nh3Detail.subIndex, null);
    assert.equal(pbDetail.status, 'unavailable');
    assert.equal(pbDetail.averagedValue, null);
    assert.equal(pbDetail.subIndex, null);

    // Single-hour future forecast points must NOT fabricate 24h CPCB NAQI values
    assert.ok(normalized.hourlyForecast.length > 0);
    for (const pt of normalized.hourlyForecast) {
      assert.equal(pt.india_naqi, null);
    }
  });

  it('withholds overall CPCB AQI cleanly when Open-Meteo response has fewer than 16 preceding hours', () => {
    const shortTimes = generateIstHourlyTimestamps('2026-11-21T10:00', 8, 16);
    const normalized = normalizeOpenMeteoResponse(
      {
        latitude: 28.6139,
        longitude: 77.209,
        current: {
          time: '2026-11-21T10:00',
          pm2_5: 120,
          pm10: 200,
          nitrogen_dioxide: 60,
          sulphur_dioxide: 20,
          ozone: 45,
          carbon_monoxide: 1400,
          ammonia: null,
          us_aqi: 184,
          european_aqi: 88,
        },
        hourly: {
          time: shortTimes,
          pm2_5: shortTimes.map(() => 120),
          pm10: shortTimes.map(() => 200),
          nitrogen_dioxide: shortTimes.map(() => 60),
          sulphur_dioxide: shortTimes.map(() => 20),
          ozone: shortTimes.map(() => 45),
          carbon_monoxide: shortTimes.map(() => 1400),
          ammonia: shortTimes.map(() => null),
          us_aqi: shortTimes.map(() => 184),
          european_aqi: shortTimes.map(() => 88),
        },
      },
      'Delhi'
    );

    assert.equal(normalized.indices.india_naqi, null);
    assert.equal(normalized.cpcbMethodology.isSufficient, false);
    assert.ok(normalized.cpcbMethodology.insufficiencyReason !== null);
    assert.equal(normalized.current.pm2_5, 120);
  });
});

describe('Hourly Timestamp Continuity, Duplicate-Timestamp & Irregular-Interval Safeguards', () => {
  function buildIstTimestampsAtStepMinutes(
    startIsoLocal: string,
    count: number,
    stepMinutes: number
  ): string[] {
    const startMs = parseIstTimestampToEpochMs(startIsoLocal)!;
    const result: string[] = [];
    for (let i = 0; i < count; i++) {
      const ms = startMs + i * stepMinutes * 60 * 1000;
      const istDate = new Date(ms + 5.5 * 3600 * 1000);
      result.push(istDate.toISOString().slice(0, 16));
    }
    return result;
  }

  function buildOpenMeteoPayloadForTimes(
    times: string[],
    refTimeIso: string,
    overrides?: {
      pm2_5?: Array<number | null>;
      pm10?: Array<number | null>;
      no2?: Array<number | null>;
      so2?: Array<number | null>;
      o3?: Array<number | null>;
      co?: Array<number | null>;
    }
  ) {
    return {
      latitude: 28.6139,
      longitude: 77.209,
      current_units: { carbon_monoxide: 'μg/m³' },
      hourly_units: { carbon_monoxide: 'μg/m³' },
      current: {
        time: refTimeIso,
        pm2_5: 60,
        pm10: 100,
        nitrogen_dioxide: 40,
        sulphur_dioxide: 40,
        ozone: 80,
        carbon_monoxide: 1500,
        ammonia: null,
        us_aqi: 150,
        european_aqi: 65,
      },
      hourly: {
        time: times,
        pm2_5: overrides?.pm2_5 ?? times.map(() => 60),
        pm10: overrides?.pm10 ?? times.map(() => 100),
        nitrogen_dioxide: overrides?.no2 ?? times.map(() => 40),
        sulphur_dioxide: overrides?.so2 ?? times.map(() => 40),
        ozone: overrides?.o3 ?? times.map(() => 80),
        carbon_monoxide: overrides?.co ?? times.map(() => 1500),
        ammonia: times.map(() => null),
        us_aqi: times.map(() => 150),
        european_aqi: times.map(() => 65),
      },
    };
  }

  it('validates contiguous 60-minute hourly observations (24h, 16h minimum, and out-of-order input)', () => {
    const times24 = generateIstHourlyTimestamps('2026-11-21T23:00', 24, 0);
    const series24 = times24.map((timestampIso, idx) => ({
      timestampIso,
      value: idx >= 8 && idx < 16 ? 120 : 40,
    }));

    const avg24 = compute24HourAverage(series24);
    assert.equal(avg24.validHours, 24);
    assert.equal(avg24.duplicateTimestamps, 0);
    assert.equal(avg24.average, Math.round(((16 * 40 + 8 * 120) / 24) * 1000) / 1000);

    const roll24 = computeMax8HourRollingAverage(series24);
    assert.equal(roll24.validHours, 24);
    assert.equal(roll24.completeBlocks, 17);
    assert.equal(roll24.rejectedBlocks, 0);
    assert.equal(roll24.maxRolling8h, 120);

    // Exactly 16 contiguous hourly observations (minimum CPCB threshold) => 9 complete 8h blocks
    const series16 = series24.slice(0, 16);
    const roll16 = computeMax8HourRollingAverage(series16);
    assert.equal(roll16.validHours, 16);
    assert.equal(roll16.completeBlocks, 9);
    assert.equal(roll16.rejectedBlocks, 0);
    assert.equal(roll16.maxRolling8h, 120);

    // Out-of-order input preserves timestamp-to-observation bindings after chronological sort
    const reversed = [...series24].reverse();
    const rollReversed = computeMax8HourRollingAverage(reversed);
    assert.equal(rollReversed.validHours, 24);
    assert.equal(rollReversed.completeBlocks, 17);
    assert.equal(rollReversed.maxRolling8h, 120);
  });

  it('rejects candidate 8-hour blocks spanning missing hourly timestamps without compacting gaps', () => {
    // Build 24 hours (00:00..23:00) and OMIT hour 11:00 completely from the timeline (23 entries)
    const full24 = generateIstHourlyTimestamps('2026-11-21T23:00', 24, 0);
    const gappedSeries = full24
      .map((timestampIso, idx) => ({
        timestampIso,
        // Place peak 200 across indices 8,9,10 and 12,13,14,15,16 (8 entries straddling missing hour 11)
        value: (idx >= 8 && idx <= 10) || (idx >= 12 && idx <= 16) ? 200 : 40,
      }))
      .filter((_, idx) => idx !== 11); // Omit 11:00 entirely

    assert.equal(gappedSeries.length, 23);
    const res = computeMax8HourRollingAverage(gappedSeries);
    // 23 unique valid hours >= 16, so CPCB 16h check passes
    assert.equal(res.validHours, 23);
    // Pre-gap has 11 hours (00..10 => 4 valid 8h blocks); post-gap has 12 hours (12..23 => 5 valid 8h blocks)
    // All 7 candidate slices crossing the 10:00 -> 12:00 (120-minute) gap MUST be rejected!
    assert.equal(res.completeBlocks, 9);
    assert.equal(res.rejectedBlocks, 7);
    // Best valid contiguous block is 12:00..19:00 = (5*200 + 3*40)/8 = 140 — NEVER 200 from compacted gap!
    assert.equal(res.maxRolling8h, 140);

    // Omit every 6th timestamp from the timeline (20 remaining timestamps, max contiguous run = 5 hours)
    const fragmentedTimeline = full24
      .filter((_, idx) => idx % 6 !== 5)
      .map((timestampIso) => ({ timestampIso, value: 90 }));
    assert.equal(fragmentedTimeline.length, 20);
    const fragRes = computeMax8HourRollingAverage(fragmentedTimeline);
    assert.equal(fragRes.validHours, 20);
    assert.equal(fragRes.completeBlocks, 0);
    assert.equal(fragRes.maxRolling8h, null);
  });

  it('prevents duplicate timestamps from inflating the 16-valid-hour requirement or overweighting 24h means', () => {
    // 15 unique hours + 5 duplicate copies of the 15th hour = 20 raw rows, ONLY 15 unique hours
    const times15 = generateIstHourlyTimestamps('2026-11-21T14:00', 15, 0);
    const duplicated15 = [
      ...times15.map((timestampIso) => ({ timestampIso, value: 100 })),
      ...Array.from({ length: 5 }, () => ({ timestampIso: times15[14], value: 100 })),
    ];
    assert.equal(duplicated15.length, 20);

    const avgFail = compute24HourAverage(duplicated15);
    assert.equal(avgFail.validHours, 15);
    assert.equal(avgFail.duplicateTimestamps, 5);
    assert.equal(avgFail.average, null);

    const rollFail = computeMax8HourRollingAverage(duplicated15);
    assert.equal(rollFail.validHours, 15);
    assert.equal(rollFail.completeBlocks, 0);
    assert.equal(rollFail.maxRolling8h, null);

    // 16 unique hours where hour 15 (value 200) is duplicated 4 extra times (20 raw rows)
    // Mean must be (15*40 + 1*200)/16 = 50 (NOT (15*40 + 5*200)/20 = 80!)
    const times16 = generateIstHourlyTimestamps('2026-11-21T15:00', 16, 0);
    const weightedCheck = [
      ...times16.map((timestampIso, idx) => ({
        timestampIso,
        value: idx === 15 ? 200 : 40,
      })),
      ...Array.from({ length: 4 }, () => ({ timestampIso: times16[15], value: 200 })),
    ];
    const avgPass = compute24HourAverage(weightedCheck);
    assert.equal(avgPass.validHours, 16);
    assert.equal(avgPass.duplicateTimestamps, 4);
    assert.equal(avgPass.average, 50);

    // 16 unique hours where one timestamp has conflicting duplicate values (100 vs 250) => excluded => 15 valid (<16)
    const conflictingDup = [
      ...times16.map((timestampIso) => ({ timestampIso, value: 100 })),
      { timestampIso: times16[15], value: 250 },
    ];
    const avgConflict = compute24HourAverage(conflictingDup);
    assert.equal(avgConflict.validHours, 15);
    assert.equal(avgConflict.duplicateTimestamps, 1);
    assert.equal(avgConflict.average, null);
  });

  it('rejects any candidate 8-hour block containing a duplicate timestamp (internal, boundary, or cross-format)', () => {
    const times24 = generateIstHourlyTimestamps('2026-11-21T23:00', 24, 0);
    // Duplicate hour 07:00 using explicit +05:30 offset format (same epochMs as 2026-11-21T07:00)
    // Give 00:00..07:00 high value 220 and 08:00..23:00 value 50
    const withBoundaryDup = [
      ...times24.map((timestampIso, idx) => ({
        timestampIso,
        value: idx <= 7 ? 220 : 50,
      })),
      { timestampIso: `${times24[7]}:00+05:30`, value: 220 },
    ];

    const res = computeMax8HourRollingAverage(withBoundaryDup);
    assert.equal(res.validHours, 24);
    assert.equal(res.duplicateTimestamps, 1);
    // Every block touching 07:00 (including 00:00..07:00 and 07:00..14:00) MUST be rejected!
    // Only clean contiguous blocks in 08:00..23:00 (16 hours => 9 blocks) survive, all averaging 50.
    assert.equal(res.completeBlocks, 9);
    assert.equal(res.maxRolling8h, 50);

    // Duplicates at hours 06, 12, 18 break every possible 8-hour block across 24 hours
    const allBlocksBroken = [
      ...times24.map((timestampIso) => ({ timestampIso, value: 80 })),
      { timestampIso: times24[6], value: 80 },
      { timestampIso: times24[12], value: 80 },
      { timestampIso: times24[18], value: 80 },
    ];
    const brokenRes = computeMax8HourRollingAverage(allBlocksBroken);
    assert.equal(brokenRes.validHours, 24);
    assert.equal(brokenRes.completeBlocks, 0);
    assert.equal(brokenRes.maxRolling8h, null);
  });

  it('rejects irregular intervals (30-min, 45-min, 90-min, and 59/61-min jitter) and never substitutes missing values with zero', () => {
    // 1. 30-minute intervals: 24 entries spanning only 12 hours => 12 distinct clock hours (<16) & 0 valid 8h blocks
    const times30m = buildIstTimestampsAtStepMinutes('2026-11-21T00:00', 24, 30);
    const series30m = times30m.map((timestampIso) => ({ timestampIso, value: 95 }));
    const avg30m = compute24HourAverage(series30m);
    assert.equal(avg30m.validHours, 12);
    assert.equal(avg30m.average, null);
    const roll30m = computeMax8HourRollingAverage(series30m);
    assert.equal(roll30m.validHours, 12);
    assert.equal(roll30m.completeBlocks, 0);
    assert.equal(roll30m.maxRolling8h, null);

    // 2. 45-minute intervals: 24 entries spanning 17.25 hours => 0 valid 8h blocks (45 min !== 60 min)
    const times45m = buildIstTimestampsAtStepMinutes('2026-11-21T00:00', 24, 45);
    const series45m = times45m.map((timestampIso) => ({ timestampIso, value: 95 }));
    const roll45m = computeMax8HourRollingAverage(series45m);
    assert.equal(roll45m.completeBlocks, 0);
    assert.equal(roll45m.maxRolling8h, null);

    // 3. 90-minute intervals: 16 entries spanning 22.5 hours => 16 distinct hours, 0 valid 8h blocks (90 min !== 60 min)
    const times90m = buildIstTimestampsAtStepMinutes('2026-11-21T00:00', 16, 90);
    const series90m = times90m.map((timestampIso) => ({ timestampIso, value: 95 }));
    const roll90m = computeMax8HourRollingAverage(series90m);
    assert.equal(roll90m.validHours, 16);
    assert.equal(roll90m.completeBlocks, 0);
    assert.equal(roll90m.maxRolling8h, null);

    // 4. Single jittered timestamp (07:05 instead of 07:00 => 65-min & 55-min intervals)
    const times24 = generateIstHourlyTimestamps('2026-11-21T23:00', 24, 0);
    const jittered = times24.map((timestampIso, idx) => ({
      timestampIso: idx === 7 ? '2026-11-21T07:05' : timestampIso,
      value: idx <= 7 ? 200 : 60,
    }));
    const rollJitter = computeMax8HourRollingAverage(jittered);
    assert.equal(rollJitter.validHours, 24);
    // Every block containing 07:05 fails 60-min interval check; only 08:00..23:00 (9 blocks) remain valid
    assert.equal(rollJitter.completeBlocks, 9);
    assert.equal(rollJitter.maxRolling8h, 60);

    // 5. Missing (null) values at valid hourly timestamps are NEVER substituted with zero
    const withNulls = times24.map((timestampIso, idx) => ({
      timestampIso,
      value: idx < 16 ? 100 : null,
    }));
    const avgNulls = compute24HourAverage(withNulls);
    assert.equal(avgNulls.validHours, 16);
    assert.equal(avgNulls.average, 100); // NOT 66.667
    const rollNulls = computeMax8HourRollingAverage(withNulls);
    assert.equal(rollNulls.validHours, 16);
    assert.equal(rollNulls.completeBlocks, 9); // Only indices 0..15 form complete 8h blocks
    assert.equal(rollNulls.maxRolling8h, 100);
  });

  it('enforces timestamp continuity and duplicate protection end-to-end in normalizeOpenMeteoResponse', () => {
    // Case A: 15 distinct hours + 5 duplicate copies of the final hour => overall CPCB AQI MUST be withheld
    const times15 = generateIstHourlyTimestamps('2026-11-21T10:00', 15, 0);
    const dupTimes = [...times15, ...Array(5).fill(times15[14])];
    const winDup = extractPreceding24HourWindow(dupTimes, '2026-11-21T10:00');
    assert.equal(winDup.entries.length, 20);
    assert.equal(winDup.duplicateTimestampCount, 5);

    const dupNormalized = normalizeOpenMeteoResponse(
      buildOpenMeteoPayloadForTimes(dupTimes, '2026-11-21T10:00'),
      'Delhi'
    );
    assert.equal(dupNormalized.indices.india_naqi, null);
    assert.equal(dupNormalized.cpcbMethodology.isSufficient, false);
    assert.equal(
      dupNormalized.cpcbMethodology.pollutants.find((p) => p.id === 'pm2_5')?.validHoursIn24hWindow,
      15
    );
    assert.equal(
      dupNormalized.cpcbMethodology.pollutants.find((p) => p.id === 'o3')?.averagedValue,
      null
    );

    // Case B: 20 hourly timestamps with every 6th hour omitted => PM2.5/PM10/NO2/SO2 valid (20h >= 16h),
    // but O3 and CO MUST be null because no 8-hour block has 60-minute continuity!
    const full24 = generateIstHourlyTimestamps('2026-11-21T10:00', 24, 0);
    const gapped20 = full24.filter((_, idx) => idx % 6 !== 5);
    const gappedNormalized = normalizeOpenMeteoResponse(
      buildOpenMeteoPayloadForTimes(gapped20, '2026-11-21T10:00', {
        o3: gapped20.map(() => 300), // Would dominate AQI if erroneously compacted!
        co: gapped20.map(() => 20000), // 20 mg/m³ — would dominate AQI if erroneously compacted!
      }),
      'Delhi'
    );
    const o3Detail = gappedNormalized.cpcbMethodology.pollutants.find((p) => p.id === 'o3')!;
    const coDetail = gappedNormalized.cpcbMethodology.pollutants.find((p) => p.id === 'co')!;
    const pm25Detail = gappedNormalized.cpcbMethodology.pollutants.find((p) => p.id === 'pm2_5')!;
    assert.equal(pm25Detail.validHoursIn24hWindow, 20);
    assert.equal(pm25Detail.averagedValue, 60);
    assert.equal(o3Detail.validHoursIn24hWindow, 20);
    assert.equal(o3Detail.averagedValue, null);
    assert.equal(o3Detail.subIndex, null);
    assert.equal(coDetail.validHoursIn24hWindow, 20);
    assert.equal(coDetail.averagedValue, null);
    assert.equal(coDetail.subIndex, null);
    // Overall AQI computed strictly from the 4 valid 24h pollutants (PM2.5=100, PM10=100, NO2=50, SO2=50)
    assert.equal(gappedNormalized.indices.india_naqi, 100);

    // Case C: 24 timestamps at 30-minute intervals spanning only 12 hours (22:00..09:30) => overall CPCB AQI withheld
    const times30m = buildIstTimestampsAtStepMinutes('2026-11-20T22:00', 24, 30);
    const ref30m = times30m[times30m.length - 1];
    const irregularNormalized = normalizeOpenMeteoResponse(
      buildOpenMeteoPayloadForTimes(times30m, ref30m),
      'Delhi'
    );
    assert.equal(irregularNormalized.indices.india_naqi, null);
    assert.equal(irregularNormalized.cpcbMethodology.isSufficient, false);
    assert.equal(
      irregularNormalized.cpcbMethodology.pollutants.find((p) => p.id === 'pm2_5')
        ?.validHoursIn24hWindow,
      12
    );
    assert.equal(
      irregularNormalized.cpcbMethodology.pollutants.find((p) => p.id === 'o3')?.averagedValue,
      null
    );
  });
});
