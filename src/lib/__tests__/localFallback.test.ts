import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildLocalFallbackAnswer, buildLocalFallbackBriefing } from '../localFallback.ts';
import { buildExplicitDemoAirQuality } from '../aqi.ts';
import { EVALUATOR_PRESETS } from '../../data/cities.ts';
import { calculatePersonalRisk } from '../riskEngine.ts';
import type { NormalizedAirQuality, UserProfile } from '../../types/airQuality.ts';

describe('Local Rule-Based Fallback Engine (src/lib/localFallback.ts)', () => {
  const severeAir = buildExplicitDemoAirQuality('New Delhi', 28.6139, 77.209);
  const moderateAir: NormalizedAirQuality = {
    ...severeAir,
    locationName: 'Bengaluru',
    current: { ...severeAir.current, pm2_5: 28 },
    indices: { india_naqi: 68, us_aqi: 72, european_aqi: 34 },
    dominantPollutant: 'PM2.5',
  };

  it('generates grounded severe-risk briefing with purifier and solo-car guidance', () => {
    const profile: UserProfile = {
      ...EVALUATOR_PRESETS[0].profile,
      commuteMode: 'car',
      indoorResources: ['hepa_purifier', 'exhaust_fan'],
      householdMembers: ['children'],
    };
    const risk = calculatePersonalRisk(severeAir, profile, 'india_naqi');
    const result = buildLocalFallbackBriefing(severeAir, profile, risk, 'india_naqi', 'Rate limited', {
      requestId: 'req_123',
      retryable: true,
    });

    assert.equal(result.source, 'local_fallback');
    assert.equal(result.requestId, 'req_123');
    assert.equal(result.retryable, true);
    assert.equal(result.fallbackReason, 'Rate limited');
    assert.equal(result.prioritySteps.length, 3);
    assert.match(result.briefing, /New Delhi/);
    assert.match(result.prioritySteps[0], /HEPA purifier/);
    assert.match(result.prioritySteps[1], /Recirculate/);
    assert.match(result.prioritySteps[2], /sensitive household members/i);
    assert.match(result.disclaimer, /not medical advice/i);
  });

  it('adapts briefing steps for moderate air, two-wheeler riders without purifier, and non-sensitive households', () => {
    const profile: UserProfile = {
      ...EVALUATOR_PRESETS[2].profile,
      commuteMode: 'two_wheeler',
      indoorResources: ['closable_windows'],
      householdMembers: [],
    };
    const risk = calculatePersonalRisk(moderateAir, profile, 'us_aqi');
    const result = buildLocalFallbackBriefing(moderateAir, profile, risk, 'us_aqi');

    assert.equal(result.source, 'local_fallback');
    assert.match(result.briefing, /US AQI/);
    assert.match(result.prioritySteps[0], /Time your ventilation/i);
    assert.match(result.prioritySteps[1], /helmet/i);
    assert.match(result.prioritySteps[2], /Cut neighborhood smog/i);
  });

  it('answers all constrained topic domains truthfully using active air readings', () => {
    const profile = EVALUATOR_PRESETS[0].profile;
    const severeRisk = calculatePersonalRisk(severeAir, profile, 'india_naqi');
    const moderateRisk = calculatePersonalRisk(moderateAir, profile, 'india_naqi');

    const topics: Array<{ q: string; expected: RegExp; air?: NormalizedAirQuality; risk?: typeof severeRisk }> = [
      { q: 'When should I open windows to ventilate?', expected: /cross-ventilation/i },
      { q: 'Should I wear a cloth mask or N95?', expected: /N95 or KN95/i },
      { q: 'Do indoor plants replace a purifier?', expected: /cannot meaningfully remove PM2\.5/i },
      { q: 'How do I reduce kitchen cooking smoke?', expected: /chimney or exhaust fan/i },
      { q: 'Can my child play in the park today?', expected: /Move outdoor walks, jogging, or playground time indoors/i },
      {
        q: 'Is an afternoon walk okay for seniors?',
        expected: /Shorter outdoor walks away from main roads/i,
        air: moderateAir,
        risk: moderateRisk,
      },
      { q: 'Should I take the Metro or scooter for my commute?', expected: /Metro, AC bus, or carpooling/i },
      { q: 'What is my top priority right now?', expected: /household risk level/i },
    ];

    for (const tc of topics) {
      const targetAir = tc.air ?? severeAir;
      const targetRisk = tc.risk ?? severeRisk;
      const res = buildLocalFallbackAnswer(tc.q, targetAir, profile, targetRisk, 'india_naqi');
      assert.equal(res.source, 'local_fallback');
      assert.equal(res.citedTimestampIst, targetAir.measurementTimeIstLabel);
      assert.match(res.answer, tc.expected, `Failed topic match for question: ${tc.q}`);
      assert.match(res.disclaimer, /not medical advice/i);
    }
  });
});
