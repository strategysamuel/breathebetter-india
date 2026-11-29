import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { MixedModeLeg, UserProfile } from '../../types/airQuality.ts';
import {
  EMISSION_FACTORS,
  validateOccupancy,
  validateMixedModeLegs,
  resolveBaselineCommute,
  calculateCommuteModeShiftSavings,
  getAvailableLowEmissionActions,
  getDefaultSelectedActions,
  calculateImpactSummary,
} from '../impactCalculator.ts';

function makeProfile(overrides: Partial<UserProfile>): UserProfile {
  return {
    cityId: 'delhi',
    householdMembers: [],
    commuteMode: 'car',
    commuteDurationMin: 30,
    commuteDistanceKm: 10, // 20 km round trip
    carpoolOccupancy: 2,
    outdoorActivities: [],
    workSchoolTiming: 'standard_day',
    indoorResources: ['closable_windows'],
    budget: 'moderate',
    ...overrides,
  };
}

describe('Baseline-Aware CO2 Emissions Calculations — Commute Mode Shifts', () => {
  it('1. Car to Metro: computes exact positive CO2 savings from solo car baseline', () => {
    const res = calculateCommuteModeShiftSavings({
      baselineMode: 'car',
      targetMode: 'metro',
      oneWayDistanceKm: 10, // 20 km round trip
    });
    assert.equal(res.applicable, true);
    assert.equal(res.calculationStatus, 'applicable');
    // 20 km * (0.17 - 0.03) = 2.80 kg CO2/day
    assert.equal(res.baselineKgPerDay, 3.4);
    assert.equal(res.targetKgPerDay, 0.6);
    assert.equal(res.dailyCo2KgSaved, 2.8);
  });

  it('2. Car to Bus: computes exact positive CO2 savings distinct from Metro', () => {
    const res = calculateCommuteModeShiftSavings({
      baselineMode: 'car',
      targetMode: 'bus',
      oneWayDistanceKm: 10, // 20 km round trip
    });
    assert.equal(res.applicable, true);
    assert.equal(res.calculationStatus, 'applicable');
    // 20 km * (0.17 - 0.04) = 2.60 kg CO2/day
    assert.equal(res.baselineKgPerDay, 3.4);
    assert.equal(res.targetKgPerDay, 0.8);
    assert.equal(res.dailyCo2KgSaved, 2.6);
  });

  it('3. Single-occupancy car to carpool: scales strictly with rider occupancy', () => {
    const occ2 = calculateCommuteModeShiftSavings({
      baselineMode: 'car',
      targetMode: 'carpool_shared',
      oneWayDistanceKm: 10, // 20 km round trip
      targetCarpoolOccupancy: 2,
    });
    // 20 * (0.17 - 0.085) = 1.70 kg CO2
    assert.equal(occ2.applicable, true);
    assert.equal(occ2.dailyCo2KgSaved, 1.7);

    const occ3 = calculateCommuteModeShiftSavings({
      baselineMode: 'car',
      targetMode: 'carpool_shared',
      oneWayDistanceKm: 10,
      targetCarpoolOccupancy: 3,
    });
    // 20 * (0.17 - 0.17/3) = 2.27 kg CO2
    assert.equal(occ3.applicable, true);
    assert.equal(occ3.dailyCo2KgSaved, 2.27);

    const occ4 = calculateCommuteModeShiftSavings({
      baselineMode: 'car',
      targetMode: 'carpool_shared',
      oneWayDistanceKm: 10,
      targetCarpoolOccupancy: 4,
    });
    // 20 * (0.17 - 0.0425) = 2.55 kg CO2
    assert.equal(occ4.applicable, true);
    assert.equal(occ4.dailyCo2KgSaved, 2.55);

    // Existing 2-rider carpool moving to 4-rider carpool saves difference
    const carpool2To4 = calculateCommuteModeShiftSavings({
      baselineMode: 'carpool_shared',
      targetMode: 'carpool_shared',
      oneWayDistanceKm: 10,
      baselineCarpoolOccupancy: 2,
      targetCarpoolOccupancy: 4,
    });
    // 20 * (0.085 - 0.0425) = 0.85 kg CO2
    assert.equal(carpool2To4.applicable, true);
    assert.equal(carpool2To4.dailyCo2KgSaved, 0.85);

    // Existing 3-rider carpool with same or lower target occupancy -> genuine zero savings
    const carpool3To2 = calculateCommuteModeShiftSavings({
      baselineMode: 'carpool_shared',
      targetMode: 'carpool_shared',
      oneWayDistanceKm: 10,
      baselineCarpoolOccupancy: 3,
      targetCarpoolOccupancy: 2,
    });
    assert.equal(carpool3To2.applicable, false);
    assert.equal(carpool3To2.calculationStatus, 'zero_savings');
    assert.equal(carpool3To2.dailyCo2KgSaved, 0);

    // Existing carpool profile without higher target occupancy must not receive phantom carpool savings
    const existingCarpoolProfile = makeProfile({
      commuteMode: 'carpool_shared',
      carpoolOccupancy: 3,
      baselineCarpoolOccupancy: undefined,
    });
    const carpoolOpt = getAvailableLowEmissionActions(existingCarpoolProfile).find(
      (o) => o.id === 'carpool_commute'
    )!;
    assert.equal(carpoolOpt.applicable, false);
    assert.equal(carpoolOpt.calculationStatus, 'zero_savings');
    assert.equal(carpoolOpt.dailyCo2KgSaved, 0);
  });

  it('4. Two-wheeler to public transport & two-wheeler idling factor (not car idling)', () => {
    const profile = makeProfile({ commuteMode: 'two_wheeler', commuteDistanceKm: 10 });
    const actions = getAvailableLowEmissionActions(profile);

    const toMetro = actions.find((a) => a.id === 'shift_to_metro')!;
    // 20 * (0.06 - 0.03) = 0.60 kg CO2
    assert.equal(toMetro.applicable, true);
    assert.equal(toMetro.dailyCo2KgSaved, 0.6);

    const toBus = actions.find((a) => a.id === 'shift_to_bus')!;
    // 20 * (0.06 - 0.04) = 0.40 kg CO2
    assert.equal(toBus.applicable, true);
    assert.equal(toBus.dailyCo2KgSaved, 0.4);

    // Carpooling genuinely has zero savings for a two-wheeler baseline
    const carpool = actions.find((a) => a.id === 'carpool_commute')!;
    assert.equal(carpool.applicable, false);
    assert.equal(carpool.calculationStatus, 'zero_savings');
    assert.equal(carpool.dailyCo2KgSaved, 0);

    // Idling uses two-wheeler factor (0.007 kg/min * 15 min = 0.11 kg), NOT car factor (0.45 kg)
    const idling = actions.find((a) => a.id === 'stop_engine_idling')!;
    assert.equal(idling.applicable, true);
    assert.equal(
      idling.dailyCo2KgSaved,
      Math.round(15 * EMISSION_FACTORS.twoWheelerIdlingKgCo2PerMin * 100) / 100
    );
  });

  it('5. Metro to Metro and Metro to Bus return 0 (zero_savings, never negative) and no car-idling savings', () => {
    const metroProfile = makeProfile({ commuteMode: 'metro', commuteDistanceKm: 12 });
    const actions = getAvailableLowEmissionActions(metroProfile);

    for (const id of ['shift_to_metro', 'shift_to_bus', 'carpool_commute', 'stop_engine_idling'] as const) {
      const opt = actions.find((a) => a.id === id)!;
      assert.equal(opt.applicable, false);
      assert.equal(opt.calculationStatus, 'zero_savings');
      assert.equal(opt.dailyCo2KgSaved, 0);
    }

    const defaults = getDefaultSelectedActions(metroProfile);
    assert.ok(!defaults.includes('stop_engine_idling'));
    assert.ok(!defaults.includes('shift_to_metro'));
  });

  it('6. Bus to Bus returns 0, Bus to Metro returns positive savings, and Bus gets no car-idling savings', () => {
    const busProfile = makeProfile({ commuteMode: 'bus', commuteDistanceKm: 10 });
    const actions = getAvailableLowEmissionActions(busProfile);

    const toBus = actions.find((a) => a.id === 'shift_to_bus')!;
    assert.equal(toBus.applicable, false);
    assert.equal(toBus.calculationStatus, 'zero_savings');
    assert.equal(toBus.dailyCo2KgSaved, 0);

    const toMetro = actions.find((a) => a.id === 'shift_to_metro')!;
    // 20 km * (0.04 - 0.03) = 0.20 kg CO2
    assert.equal(toMetro.applicable, true);
    assert.equal(toMetro.dailyCo2KgSaved, 0.2);

    const idling = actions.find((a) => a.id === 'stop_engine_idling')!;
    assert.equal(idling.applicable, false);
    assert.equal(idling.calculationStatus, 'zero_savings');
    assert.equal(idling.dailyCo2KgSaved, 0);
  });

  it('7. Walking and cycling baselines are explicitly zero_emissions and receive zero_savings for commute/errand actions', () => {
    const walkProfile = makeProfile({ commuteMode: 'walk_cycle', commuteDistanceKm: 5 });
    const baseline = resolveBaselineCommute(walkProfile);
    assert.equal(baseline.baselineStatus, 'zero_emissions');
    assert.equal(baseline.baselineFactorKgPerKm, 0);
    assert.equal(baseline.baselineDailyCo2Kg, 0);

    const actions = getAvailableLowEmissionActions(walkProfile);
    for (const id of [
      'shift_to_metro',
      'shift_to_bus',
      'carpool_commute',
      'remote_work_day',
      'stop_engine_idling',
      'combine_errands',
    ] as const) {
      const opt = actions.find((a) => a.id === id)!;
      assert.equal(opt.applicable, false, `Expected ${id} to be inapplicable for walk_cycle`);
      assert.equal(opt.calculationStatus, 'zero_savings');
      assert.equal(opt.dailyCo2KgSaved, 0);
    }

    const summary = calculateImpactSummary(
      ['shift_to_metro', 'stop_engine_idling', 'remote_work_day', 'combine_errands'],
      walkProfile,
      null
    );
    assert.equal(summary.baselineStatus, 'zero_emissions');
    assert.equal(summary.dailyCo2KgSaved, 0);
    assert.equal(summary.directReductionKgPerDay, 0);
    assert.equal(summary.breakdown.length, 0);
  });

  it('8. Work from home is explicitly zero_emissions and receives zero_savings for commute/errand actions', () => {
    const wfhProfile = makeProfile({
      commuteMode: 'work_from_home',
      commuteDurationMin: 0,
      commuteDistanceKm: null,
    });
    const baseline = resolveBaselineCommute(wfhProfile);
    assert.equal(baseline.baselineStatus, 'zero_emissions');
    assert.equal(baseline.baselineFactorKgPerKm, 0);
    assert.equal(baseline.baselineDailyCo2Kg, 0);

    const actions = getAvailableLowEmissionActions(wfhProfile);
    for (const id of [
      'shift_to_metro',
      'shift_to_bus',
      'carpool_commute',
      'remote_work_day',
      'stop_engine_idling',
      'combine_errands',
    ] as const) {
      const opt = actions.find((a) => a.id === id)!;
      assert.equal(opt.applicable, false);
      assert.equal(opt.calculationStatus, 'zero_savings');
      assert.equal(opt.dailyCo2KgSaved, 0);
    }

    const summary = calculateImpactSummary(['consolidate_deliveries'], wfhProfile, null);
    assert.equal(summary.baselineStatus, 'zero_emissions');
    assert.equal(summary.directReductionKgPerDay, 0);
    assert.equal(summary.estimatedAvoidedKgPerDay, 0);
    assert.equal(
      summary.behaviouralAssumptionKgPerDay,
      EMISSION_FACTORS.deliveryConsolidationKgCo2PerDay
    );
  });

  it('9. Mixed-mode commutes use weighted leg factors and apply carpool/idling strictly to private motorized legs', () => {
    const mixedProfile = makeProfile({
      commuteMode: 'mixed_mode',
      commuteDistanceKm: 10, // 20 km round trip
      carpoolOccupancy: 2,
      mixedModeLegs: [
        { mode: 'car', share: 0.5 }, // 50% * 0.17 = 0.085
        { mode: 'metro', share: 0.5 }, // 50% * 0.03 = 0.015 => weighted 0.100 kg/pkm
      ],
    });
    const baseline = resolveBaselineCommute(mixedProfile);
    assert.equal(baseline.baselineStatus, 'valid');
    assert.equal(baseline.baselineFactorKgPerKm, 0.1);
    assert.equal(baseline.baselineDailyCo2Kg, 2.0);
    assert.equal(baseline.carLegShare, 0.5);

    const actions = getAvailableLowEmissionActions(mixedProfile);
    // Shift whole mixed commute to Metro: 20 * (0.10 - 0.03) = 1.40 kg CO2
    assert.equal(actions.find((a) => a.id === 'shift_to_metro')!.dailyCo2KgSaved, 1.4);
    // Carpool applies ONLY to the 50% car leg (10 km round trip): 10 * (0.17 - 0.085) = 0.85 kg CO2
    assert.equal(actions.find((a) => a.id === 'carpool_commute')!.dailyCo2KgSaved, 0.85);
    // Idling scales to the 50% car leg: 15 * (0.5 * 0.03) = 0.23 kg CO2
    assert.equal(actions.find((a) => a.id === 'stop_engine_idling')!.dailyCo2KgSaved, 0.23);
  });

  it('10. Missing distance and missing/invalid occupancy return explicit missing_input/invalid_input with null (never fabricated 0)', () => {
    // Missing distance & 0 duration => missing_input (NOT phantom 2 km floor, NOT silently 0 emissions)
    const noDistProfile = makeProfile({
      commuteMode: 'car',
      commuteDurationMin: 0,
      commuteDistanceKm: null,
    });
    const baseline = resolveBaselineCommute(noDistProfile);
    assert.equal(baseline.baselineStatus, 'missing_input');
    assert.equal(baseline.distanceBasis, 'missing_input');
    assert.equal(baseline.roundTripKm, null);
    assert.equal(baseline.baselineDailyCo2Kg, null);

    const noDistActions = getAvailableLowEmissionActions(noDistProfile);
    const metroAction = noDistActions.find((a) => a.id === 'shift_to_metro')!;
    assert.equal(metroAction.applicable, false);
    assert.equal(metroAction.calculationStatus, 'missing_input');
    assert.equal(metroAction.dailyCo2KgSaved, null);

    const idlingAction = noDistActions.find((a) => a.id === 'stop_engine_idling')!;
    assert.equal(idlingAction.applicable, false);
    assert.equal(idlingAction.calculationStatus, 'missing_input');
    assert.equal(idlingAction.dailyCo2KgSaved, null);

    // Missing target carpool occupancy -> missing_input & null (never fabricated 0)
    for (const missingOcc of [null, undefined]) {
      const res = calculateCommuteModeShiftSavings({
        baselineMode: 'car',
        targetMode: 'carpool_shared',
        oneWayDistanceKm: 10,
        targetCarpoolOccupancy: missingOcc,
      });
      assert.equal(res.applicable, false);
      assert.equal(res.calculationStatus, 'missing_input');
      assert.equal(res.dailyCo2KgSaved, null);
    }

    // Invalid target carpool occupancy -> invalid_input & null (never fabricated 0)
    for (const badOcc of [0, 1, -2, 2.5, Number.NaN, 15]) {
      const res = calculateCommuteModeShiftSavings({
        baselineMode: 'car',
        targetMode: 'carpool_shared',
        oneWayDistanceKm: 10,
        targetCarpoolOccupancy: badOcc,
      });
      assert.equal(res.applicable, false);
      assert.equal(res.calculationStatus, 'invalid_input');
      assert.equal(res.dailyCo2KgSaved, null);
    }

    // Baseline carpool with missing occupancy -> baselineFactorKgPerKm MUST be null (NOT 0!)
    const missingBaseOcc = resolveBaselineCommute(
      makeProfile({
        commuteMode: 'carpool_shared',
        carpoolOccupancy: null,
        baselineCarpoolOccupancy: null,
      })
    );
    assert.equal(missingBaseOcc.baselineStatus, 'missing_input');
    assert.equal(missingBaseOcc.occupancyMissingForBaselineCarpool, true);
    assert.equal(missingBaseOcc.baselineFactorKgPerKm, null);
    assert.equal(missingBaseOcc.baselineDailyCo2Kg, null);
  });

  it('11. Explicit 0 km journey returns zero_savings (0); invalid distances return invalid_input (null) without NaN/Infinity', () => {
    // Explicit 0 km journey -> genuine 0.00 kg savings
    const zeroKm = calculateCommuteModeShiftSavings({
      baselineMode: 'car',
      targetMode: 'metro',
      oneWayDistanceKm: 0,
    });
    assert.equal(zeroKm.applicable, false);
    assert.equal(zeroKm.calculationStatus, 'zero_savings');
    assert.equal(zeroKm.dailyCo2KgSaved, 0);
    assert.equal(zeroKm.baselineKgPerDay, 0);

    // Invalid distances -> invalid_input & null (never NaN, never negative, never fabricated 0)
    for (const badKm of [-10, Number.NaN, Number.POSITIVE_INFINITY, 9999]) {
      const res = calculateCommuteModeShiftSavings({
        baselineMode: 'car',
        targetMode: 'metro',
        oneWayDistanceKm: badKm,
      });
      assert.equal(res.applicable, false);
      assert.equal(res.calculationStatus, 'invalid_input');
      assert.equal(res.dailyCo2KgSaved, null);
      assert.equal(res.baselineKgPerDay, null);
    }

    const badProfile = makeProfile({
      commuteMode: 'car',
      commuteDistanceKm: -5,
      commuteDurationMin: Number.NaN,
      carpoolOccupancy: -1,
    });
    const summary = calculateImpactSummary(
      ['shift_to_metro', 'shift_to_bus', 'carpool_commute', 'stop_engine_idling'],
      badProfile,
      null
    );
    assert.equal(summary.baselineStatus, 'invalid_input');
    assert.equal(summary.baselineDailyCo2Kg, null);
    assert.equal(summary.hasUnavailableCalculations, true);
    assert.equal(summary.dailyCo2KgSaved, 0);
    assert.equal(summary.breakdown.length, 0);
    assert.ok(Number.isFinite(summary.monthlyCo2KgSaved));
  });

  it('12. Separates direct CO2 reductions, estimated avoided CO2, and behavioural assumptions transparently', () => {
    const carProfile = makeProfile({ commuteMode: 'car', commuteDistanceKm: 10 });
    const summary = calculateImpactSummary(
      ['shift_to_metro', 'combine_errands', 'consolidate_deliveries'],
      carProfile,
      null
    );

    assert.equal(summary.directReductionKgPerDay, 2.8); // shift_to_metro
    assert.equal(summary.estimatedAvoidedKgPerDay, 0.85); // 5 km * 0.17
    assert.equal(summary.behaviouralAssumptionKgPerDay, 0.35); // delivery consolidation
    assert.equal(
      summary.dailyCo2KgSaved,
      Math.round(
        (summary.directReductionKgPerDay +
          summary.estimatedAvoidedKgPerDay +
          summary.behaviouralAssumptionKgPerDay) *
          100
      ) / 100
    );
  });

  it('13. Prevents double-counting when multiple mutually exclusive commute replacements are selected simultaneously', () => {
    const carProfile = makeProfile({ commuteMode: 'car', commuteDistanceKm: 10 }); // 20 km RT -> 3.40 kg/day baseline
    const summary = calculateImpactSummary(
      ['shift_to_metro', 'shift_to_bus', 'carpool_commute', 'remote_work_day'],
      carProfile,
      null
    );

    assert.deepEqual(summary.selectedActionIds, ['remote_work_day']);
    assert.equal(summary.directReductionKgPerDay, 3.4);
    assert.equal(summary.dailyCo2KgSaved, 3.4);
    assert.equal(summary.breakdown.length, 1);
  });
});

describe('Invalid Occupancy, Mixed-Mode & Explicit 5-State Regression Suite', () => {
  it('distinguishes missing vs invalid vs valid occupancy via validateOccupancy', () => {
    assert.equal(validateOccupancy(null).status, 'missing_input');
    assert.equal(validateOccupancy(undefined).status, 'missing_input');
    assert.equal(validateOccupancy(1).status, 'invalid_input');
    assert.equal(validateOccupancy(0).status, 'invalid_input');
    assert.equal(validateOccupancy(-3).status, 'invalid_input');
    assert.equal(validateOccupancy(2.5).status, 'invalid_input');
    assert.equal(validateOccupancy(9).status, 'invalid_input');
    assert.equal(validateOccupancy(Number.NaN).status, 'invalid_input');
    assert.equal(validateOccupancy(3).status, 'valid');
    assert.equal(validateOccupancy(3).value, 3);
  });

  it('never represents invalid baseline carpool occupancy as zero emissions and propagates unavailability to actions & summary', () => {
    const invalidCarpoolProfile = makeProfile({
      commuteMode: 'carpool_shared',
      commuteDistanceKm: 12,
      carpoolOccupancy: 1, // invalid (<2 riders)
      baselineCarpoolOccupancy: 1,
    });
    const baseline = resolveBaselineCommute(invalidCarpoolProfile);
    assert.equal(baseline.baselineStatus, 'invalid_input');
    assert.equal(baseline.baselineFactorKgPerKm, null);
    assert.equal(baseline.baselineDailyCo2Kg, null);

    const actions = getAvailableLowEmissionActions(invalidCarpoolProfile);
    for (const id of [
      'shift_to_metro',
      'shift_to_bus',
      'carpool_commute',
      'remote_work_day',
      'stop_engine_idling',
      'combine_errands',
    ] as const) {
      const opt = actions.find((a) => a.id === id)!;
      assert.equal(opt.applicable, false);
      assert.equal(opt.calculationStatus, 'invalid_input');
      assert.equal(opt.dailyCo2KgSaved, null);
    }

    const summary = calculateImpactSummary(
      ['shift_to_metro', 'stop_engine_idling', 'combine_errands'],
      invalidCarpoolProfile,
      null
    );
    assert.equal(summary.baselineStatus, 'invalid_input');
    assert.equal(summary.baselineFactorKgPerKm, null);
    assert.equal(summary.baselineDailyCo2Kg, null);
    assert.equal(summary.hasUnavailableCalculations, true);
    assert.equal(summary.breakdown.length, 0);
  });

  it('never represents invalid or empty mixed-mode legs as zero emissions', () => {
    const invalidLegSets: MixedModeLeg[][] = [
      [],
      [{ mode: 'car', share: 0 }],
      [{ mode: 'car', share: -0.5 }],
      [{ mode: 'metro', share: Number.NaN }],
      [{ mode: 'car', share: 0.5 }, { mode: 'bus', share: -0.1 }],
    ];

    for (const badLegs of invalidLegSets) {
      const validation = validateMixedModeLegs(badLegs);
      assert.equal(validation.status, 'invalid_input');

      const mixedProfile = makeProfile({
        commuteMode: 'mixed_mode',
        commuteDistanceKm: 10,
        mixedModeLegs: badLegs,
      });
      const baseline = resolveBaselineCommute(mixedProfile);
      assert.equal(baseline.baselineStatus, 'invalid_input');
      assert.equal(baseline.baselineFactorKgPerKm, null);
      assert.equal(baseline.baselineDailyCo2Kg, null);

      const actions = getAvailableLowEmissionActions(mixedProfile);
      assert.equal(actions.find((a) => a.id === 'shift_to_metro')!.dailyCo2KgSaved, null);
      assert.equal(actions.find((a) => a.id === 'shift_to_metro')!.calculationStatus, 'invalid_input');
      assert.equal(actions.find((a) => a.id === 'stop_engine_idling')!.dailyCo2KgSaved, null);
      assert.equal(actions.find((a) => a.id === 'combine_errands')!.dailyCo2KgSaved, null);
    }

    // Valid all-walk_cycle mixed-mode IS genuine zero_emissions (0), distinct from invalid_input (null)
    const zeroMixed = resolveBaselineCommute(
      makeProfile({
        commuteMode: 'mixed_mode',
        commuteDistanceKm: 5,
        mixedModeLegs: [{ mode: 'walk_cycle', share: 1 }],
      })
    );
    assert.equal(zeroMixed.baselineStatus, 'zero_emissions');
    assert.equal(zeroMixed.baselineFactorKgPerKm, 0);
    assert.equal(zeroMixed.baselineDailyCo2Kg, 0);
  });
});
