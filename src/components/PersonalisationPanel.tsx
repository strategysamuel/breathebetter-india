import { useState } from 'react';
import { LocateFixed, SlidersHorizontal, ChevronDown, ChevronUp, ShieldAlert } from 'lucide-react';
import { EVALUATOR_PRESETS, INDIAN_CITIES } from '../data/cities.ts';
import type {
  BudgetLevel,
  CityLocation,
  CommuteMode,
  HouseholdMemberFlag,
  IndoorResourceFlag,
  OutdoorActivityFlag,
  PersonalRiskAssessment,
  UserProfile,
  WorkSchoolTiming,
} from '../types/airQuality.ts';

interface PersonalisationPanelProps {
  profile: UserProfile;
  activeCity: CityLocation;
  risk: PersonalRiskAssessment | null;
  onChangeProfile: (next: UserProfile) => void;
  onApplyPreset: (presetId: string) => void;
  onSelectCityId: (cityId: string) => void;
  onRequestGeolocation: () => void;
  geoStatus: string | null;
  isGeoLoading: boolean;
  isExpanded: boolean;
  onToggleExpanded: () => void;
}

const HOUSEHOLD_OPTIONS: Array<{ id: HouseholdMemberFlag; label: string }> = [
  { id: 'children', label: 'Young children (<12)' },
  { id: 'seniors', label: 'Seniors (65+)' },
  { id: 'asthma_respiratory', label: 'Asthma / respiratory sensitivity' },
  { id: 'heart_condition', label: 'Heart / cardiovascular condition' },
  { id: 'pregnant', label: 'Pregnant member' },
];

const COMMUTE_OPTIONS: Array<{ id: CommuteMode; label: string }> = [
  { id: 'car', label: 'Solo Private Car / Cab' },
  { id: 'two_wheeler', label: 'Two-Wheeler / Scooter' },
  { id: 'carpool_shared', label: 'Carpool / Shared Car' },
  { id: 'bus', label: 'City / AC Bus' },
  { id: 'metro', label: 'Metro Rail' },
  { id: 'mixed_mode', label: 'Mixed-Mode (Feeder + Transit)' },
  { id: 'walk_cycle', label: 'Walking / Cycling' },
  { id: 'work_from_home', label: 'Work / Study From Home' },
];

const OUTDOOR_OPTIONS: Array<{ id: OutdoorActivityFlag; label: string }> = [
  { id: 'morning_walk_jog', label: 'Morning walk or jog' },
  { id: 'school_playground', label: 'School / playground time' },
  { id: 'market_errands', label: 'Local market & errands' },
  { id: 'evening_exercise', label: 'Evening outdoor exercise' },
  { id: 'mostly_indoors', label: 'Mostly indoors' },
];

const TIMING_OPTIONS: Array<{ id: WorkSchoolTiming; label: string }> = [
  { id: 'early_morning', label: 'Early morning (07:00–15:00)' },
  { id: 'standard_day', label: 'Standard day (09:00–18:30)' },
  { id: 'late_shift', label: 'Late shift (12:00–21:00)' },
  { id: 'flexible_home', label: 'Flexible / Retired / Home' },
];

const RESOURCE_OPTIONS: Array<{ id: IndoorResourceFlag; label: string }> = [
  { id: 'closable_windows', label: 'Closable windows & doors' },
  { id: 'exhaust_fan', label: 'Kitchen chimney / exhaust fan' },
  { id: 'hepa_purifier', label: 'HEPA air purifier' },
  { id: 'n95_masks', label: 'N95 / KN95 masks' },
  { id: 'wet_mop', label: 'Wet mop / damp dusting cloth' },
];

const BUDGET_OPTIONS: Array<{ id: BudgetLevel; label: string }> = [
  { id: 'low_cost', label: 'Zero / low-cost steps only' },
  { id: 'moderate', label: 'Moderate (masks, draft seals, filters)' },
  { id: 'invest_filtration', label: 'Can invest in HEPA / monitors' },
];

function getRiskVisuals(level: PersonalRiskAssessment['level']) {
  switch (level) {
    case 'Severe':
      return {
        bg: 'bg-[#F5ECFA]',
        text: 'text-[#521782]',
        border: 'border-[#D9B8EE]',
        bar: '#6B21A8',
      };
    case 'High':
      return {
        bg: 'bg-[#FDECEC]',
        text: 'text-[#881414]',
        border: 'border-[#F2B5B5]',
        bar: '#B91C1C',
      };
    case 'Elevated':
      return {
        bg: 'bg-[#FCEEE8]',
        text: 'text-[#8A2E08]',
        border: 'border-[#F0BFA9]',
        bar: '#C2410C',
      };
    case 'Moderate':
      return {
        bg: 'bg-[#FEF4E6]',
        text: 'text-[#853D06]',
        border: 'border-[#F2D19E]',
        bar: '#B45309',
      };
    default:
      return {
        bg: 'bg-[#E6F4EF]',
        text: 'text-[#0F513E]',
        border: 'border-[#B8DFD1]',
        bar: '#157A5E',
      };
  }
}

export function PersonalisationPanel({
  profile,
  activeCity,
  risk,
  onChangeProfile,
  onApplyPreset,
  onSelectCityId,
  onRequestGeolocation,
  geoStatus,
  isGeoLoading,
  isExpanded,
  onToggleExpanded,
}: PersonalisationPanelProps) {
  const [showGeoNotice, setShowGeoNotice] = useState(false);

  const toggleArrayItem = <T extends string>(arr: T[], item: T): T[] =>
    arr.includes(item) ? arr.filter((v) => v !== item) : [...arr, item];

  const riskVisuals = risk ? getRiskVisuals(risk.level) : null;

  return (
    <section
      id="personalize"
      aria-labelledby="personalize-heading"
      className="w-full box-border rounded-xl border border-[#D4E1E5] bg-white p-5 sm:p-6 md:p-8"
    >
      {/* Top Bar: Heading + Toggle Detailed Controls */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <h2
            id="personalize-heading"
            tabIndex={-1}
            className="text-xl font-semibold text-[#0F2529] focus:outline-none"
          >
            Household Profile & Transparent Risk Level
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[#3E5A60] [overflow-wrap:anywhere]">
            Choose a sample household scenario or customize your city, sensitivities, commute, and
            indoor setup. Everything updates immediately in your browser.
          </p>
        </div>

        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={isExpanded}
          aria-controls="profile-editor-grid"
          className="inline-flex min-h-10 max-w-full items-center justify-center gap-2 self-start rounded-lg border border-[#D4E1E5] bg-[#F3F7F8] px-3.5 py-2 text-xs font-semibold text-[#0F2529] transition-colors hover:bg-[#E6EFF1] shrink-0"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[#0D4A52]" aria-hidden="true" />
          <span className="whitespace-nowrap">
            {isExpanded ? 'Hide Detailed Controls' : 'Customize All Settings'}
          </span>
          {isExpanded ? (
            <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Quick Scenario Presets */}
      <div className="mt-5 w-full box-border">
        <p className="text-xs font-medium text-[#4B656B]">Quick scenario presets</p>
        <div
          role="group"
          aria-label="Sample household scenarios"
          className="mt-2.5 grid grid-cols-1 gap-3 md:grid-cols-[repeat(3,minmax(0,1fr))]"
        >
          {EVALUATOR_PRESETS.map((preset) => {
            const isSelected = profile.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => onApplyPreset(preset.id)}
                className={`min-w-0 w-full box-border rounded-lg border p-3.5 text-left transition-colors ${
                  isSelected
                    ? 'border-[#0D4A52] bg-[#E8F3F5]'
                    : 'border-[#D4E1E5] bg-white hover:bg-[#F6FAFB]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-[#0F2529] [overflow-wrap:anywhere]">
                    {preset.label}
                  </span>
                  {isSelected && (
                    <span className="text-xs font-semibold text-[#0D4A52] shrink-0">Active</span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#3E5A60] [overflow-wrap:anywhere]">
                  {preset.shortSubtitle}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Location Controls & Transparent Risk Card: Two equal independent columns on desktop (lg+), stacked cleanly below */}
      <div className="mt-6 grid grid-cols-1 items-start gap-6 border-t border-[#E6EFF1] pt-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Column 1: City Selector, Use My Location, Permission Note */}
        <div className="min-w-0 w-full box-border">
          <label
            htmlFor="city-select"
            className="block text-xs font-semibold text-[#0F2529]"
          >
            Indian City / Monitoring Coordinates
          </label>

          <div className="mt-2 flex flex-wrap items-stretch gap-2.5">
            <select
              id="city-select"
              value={activeCity.isCustomGeolocation ? 'custom_geo' : profile.cityId}
              onChange={(e) => {
                if (e.target.value !== 'custom_geo') {
                  onSelectCityId(e.target.value);
                }
              }}
              className="h-10 min-w-0 w-full flex-1 basis-[210px] max-w-full box-border rounded-lg border border-[#C6D7DC] bg-white px-3 text-sm text-[#0F2529] focus:border-[#0D4A52]"
            >
              {activeCity.isCustomGeolocation && (
                <option value="custom_geo">{activeCity.name} (GPS Location)</option>
              )}
              {INDIAN_CITIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}, {c.state}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowGeoNotice((prev) => !prev)}
              disabled={isGeoLoading}
              aria-expanded={showGeoNotice}
              aria-controls="geo-permission-notice"
              className="inline-flex min-h-10 w-full sm:w-auto max-w-full flex-none items-center justify-center gap-1.5 box-border rounded-lg border border-[#D4E1E5] bg-[#F3F7F8] px-3.5 py-2 text-xs font-semibold text-[#0D4A52] transition-colors hover:bg-[#E5F0F2] disabled:opacity-60"
            >
              <LocateFixed className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{isGeoLoading ? 'Locating...' : 'Use My Location'}</span>
            </button>
          </div>

          {showGeoNotice && (
            <div
              id="geo-permission-notice"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setShowGeoNotice(false);
                }
              }}
              className="mt-3 w-full box-border rounded-lg border border-[#D4E1E5] bg-[#F6FAFB] p-3.5 text-xs leading-relaxed text-[#3E5A60] [overflow-wrap:anywhere]"
            >
              <p>
                <strong className="font-semibold text-[#0F2529]">Location permission note:</strong>{' '}
                Your coordinates are used once to request live Open-Meteo air-quality readings for
                your area and are never stored on any server. You can switch to any city manually at
                any time.
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowGeoNotice(false);
                    onRequestGeolocation();
                  }}
                  className="min-h-9 rounded-md bg-[#0D4A52] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#166570]"
                >
                  Allow & Fetch Local Air
                </button>
                <button
                  type="button"
                  onClick={() => setShowGeoNotice(false)}
                  className="min-h-9 px-1 text-xs font-medium text-[#3E5A60] underline underline-offset-2 hover:text-[#0F2529]"
                >
                  Keep Manual City
                </button>
              </div>
            </div>
          )}

          <div role="status" aria-live="polite" aria-atomic="true">
            {geoStatus && (
              <p className="mt-2.5 w-full text-xs leading-relaxed text-[#3E5A60] [overflow-wrap:anywhere]">
                {geoStatus}
              </p>
            )}
          </div>
        </div>

        {/* Column 2: Transparent Personal Risk Breakdown */}
        <div className="min-w-0 w-full box-border">
          {risk && riskVisuals ? (
            <div className="w-full box-border rounded-lg border border-[#D4E1E5] bg-[#F8FBFC] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[#4B656B]">
                    Your Personal Risk Level
                  </span>
                  <span
                    className={`rounded-md border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${riskVisuals.bg} ${riskVisuals.text} ${riskVisuals.border}`}
                  >
                    {risk.level} Risk
                  </span>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#3E5A60] whitespace-nowrap">
                  Transparent index: <strong className="text-[#0F2529]">{risk.score}/100</strong>
                </span>
              </div>

              <p className="mt-2.5 text-sm leading-relaxed text-[#0F2529] [overflow-wrap:anywhere]">
                {risk.summary}
              </p>

              {/* Transparent factor math */}
              <div className="mt-3.5 border-t border-[#E1ECEF] pt-3">
                <p className="text-xs font-medium leading-relaxed text-[#4B656B] [overflow-wrap:anywhere]">
                  Why this level applies ({risk.baseAirPoints} air + {risk.vulnerabilityPoints}{' '}
                  sensitivity{' '}
                  {risk.exposurePoints >= 0
                    ? `+ ${risk.exposurePoints}`
                    : `− ${Math.abs(risk.exposurePoints)}`}{' '}
                  exposure):
                </p>
                <ul className="mt-2 space-y-2 text-xs text-[#3E5A60]">
                  {risk.factors.map((f) => (
                    <li key={f.label} className="flex items-start justify-between gap-3">
                      <span className="min-w-0 flex-1 leading-relaxed [overflow-wrap:anywhere]">
                        <strong className="font-medium text-[#0F2529]">{f.label}:</strong> {f.reason}
                      </span>
                      <span className="font-mono text-[11px] font-medium tabular-nums text-[#0D4A52] shrink-0 pt-0.5">
                        {f.points > 0 ? `+${f.points}` : f.points}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {risk.requiresSevereAdvisory && (
                <div
                  role="status"
                  className="mt-3.5 flex items-start gap-2 rounded-md border border-[#E6B8B8] bg-[#FDF2F2] p-3 text-xs leading-relaxed text-[#7F1D1D]"
                >
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <strong className="font-semibold">High-Pollution Protective Notice:</strong>{' '}
                    Stay indoors with sealed windows/filtration where possible and use a well-fitted
                    N95 mask if travel is unavoidable. If anyone experiences wheezing, shortness of
                    breath, chest discomfort, or dizziness, seek qualified medical help promptly.
                    This is general environmental information, not medical advice.
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="w-full box-border rounded-lg border border-[#D4E1E5] bg-[#F8FBFC] p-4 text-sm text-[#4B656B]">
              Personal risk calculation will appear once live air-quality readings are loaded.
            </div>
          )}
        </div>
      </div>

      {/* Expandable Full Customisation Controls */}
      {isExpanded && (
        <div
          id="profile-editor-grid"
          className="mt-6 grid grid-cols-1 items-start gap-6 border-t border-[#E6EFF1] pt-6 md:grid-cols-[repeat(2,minmax(0,1fr))] lg:grid-cols-[repeat(3,minmax(0,1fr))]"
        >
          {/* Household Sensitivities */}
          <fieldset className="min-w-0 w-full box-border">
            <legend className="text-xs font-semibold text-[#0F2529]">
              Household Members & Sensitivities
            </legend>
            <div className="mt-2.5 space-y-2">
              {HOUSEHOLD_OPTIONS.map((opt) => {
                const checked = profile.householdMembers.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className="flex cursor-pointer items-start gap-2.5 text-sm leading-snug text-[#0F2529]"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        onChangeProfile({
                          ...profile,
                          presetId: undefined,
                          householdMembers: toggleArrayItem(profile.householdMembers, opt.id),
                        })
                      }
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#B7CBD1] text-[#0D4A52] accent-[#0D4A52]"
                    />
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{opt.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Commute Mode, Duration & Work Timing */}
          <div className="min-w-0 w-full box-border space-y-4">
            <div className="min-w-0 w-full">
              <label
                htmlFor="commute-mode"
                className="block text-xs font-semibold text-[#0F2529]"
              >
                Primary Commute Mode
              </label>
              <select
                id="commute-mode"
                value={profile.commuteMode}
                onChange={(e) =>
                  onChangeProfile({
                    ...profile,
                    presetId: undefined,
                    commuteMode: e.target.value as CommuteMode,
                  })
                }
                className="mt-1.5 h-10 w-full max-w-full box-border rounded-lg border border-[#C6D7DC] bg-white px-3 text-sm text-[#0F2529]"
              >
                {COMMUTE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0 w-full">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="commute-duration"
                  className="text-xs font-semibold text-[#0F2529]"
                >
                  One-Way Commute Duration
                </label>
                <span className="font-mono text-xs font-semibold tabular-nums text-[#0D4A52]">
                  {profile.commuteDurationMin} min
                </span>
              </div>
              <input
                id="commute-duration"
                type="range"
                min={0}
                max={90}
                step={5}
                value={profile.commuteDurationMin}
                aria-valuetext={`${profile.commuteDurationMin} minutes one-way`}
                onChange={(e) =>
                  onChangeProfile({
                    ...profile,
                    presetId: undefined,
                    commuteDurationMin: Number(e.target.value),
                  })
                }
                className="mt-2 w-full accent-[#0D4A52]"
              />
              <div className="flex justify-between font-mono text-[11px] text-[#4B656B]">
                <span>0 min</span>
                <span>45 min</span>
                <span>90 min</span>
              </div>
            </div>

            {profile.commuteMode !== 'work_from_home' && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0 w-full">
                  <label
                    htmlFor="commute-distance"
                    className="block text-xs font-semibold text-[#0F2529]"
                  >
                    One-Way Distance (km, optional)
                  </label>
                  {(() => {
                    const isDistanceInvalid =
                      profile.commuteDistanceKm !== null &&
                      profile.commuteDistanceKm !== undefined &&
                      (!Number.isFinite(profile.commuteDistanceKm) ||
                        profile.commuteDistanceKm < 0 ||
                        profile.commuteDistanceKm > 250);
                    return (
                      <>
                        <input
                          id="commute-distance"
                          type="number"
                          min={0}
                          max={250}
                          step={0.5}
                          placeholder="Auto from duration"
                          aria-invalid={isDistanceInvalid}
                          aria-describedby={
                            isDistanceInvalid ? 'commute-distance-error' : undefined
                          }
                          value={profile.commuteDistanceKm ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            const parsed = raw === '' ? null : Number(raw);
                            onChangeProfile({
                              ...profile,
                              presetId: undefined,
                              commuteDistanceKm:
                                parsed !== null && Number.isFinite(parsed) ? parsed : null,
                            });
                          }}
                          className={`mt-1.5 h-10 w-full max-w-full box-border rounded-lg border bg-white px-3 text-sm text-[#0F2529] placeholder:text-[#4F686E] ${
                            isDistanceInvalid ? 'border-[#B91C1C]' : 'border-[#C6D7DC]'
                          }`}
                        />
                        {isDistanceInvalid && (
                          <p
                            id="commute-distance-error"
                            role="alert"
                            className="mt-1 text-[11px] font-medium text-[#881414]"
                          >
                            Enter a distance between 0 and 250 km. Invalid values are flagged
                            instead of treated as zero.
                          </p>
                        )}
                      </>
                    );
                  })()}
                </div>

                {(profile.commuteMode === 'car' ||
                  profile.commuteMode === 'carpool_shared' ||
                  profile.commuteMode === 'mixed_mode') && (
                  <div className="min-w-0 w-full">
                    <label
                      htmlFor="carpool-occupancy"
                      className="block text-xs font-semibold text-[#0F2529]"
                    >
                      {profile.commuteMode === 'carpool_shared'
                        ? 'Current Carpool Riders'
                        : 'Target Carpool Riders'}
                    </label>
                    <select
                      id="carpool-occupancy"
                      value={profile.carpoolOccupancy ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const occ = raw === '' ? null : Number(raw);
                        onChangeProfile({
                          ...profile,
                          presetId: undefined,
                          carpoolOccupancy: occ,
                          baselineCarpoolOccupancy:
                            profile.commuteMode === 'carpool_shared'
                              ? occ
                              : profile.baselineCarpoolOccupancy,
                        });
                      }}
                      className="mt-1.5 h-10 w-full max-w-full box-border rounded-lg border border-[#C6D7DC] bg-white px-3 text-sm text-[#0F2529]"
                    >
                      <option value="">Not specified</option>
                      <option value="2">2 riders (shared car)</option>
                      <option value="3">3 riders (shared car)</option>
                      <option value="4">4 riders (full carpool)</option>
                      <option value="5">5 riders</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            <div className="min-w-0 w-full">
              <label
                htmlFor="work-timing"
                className="block text-xs font-semibold text-[#0F2529]"
              >
                Work / School Timing
              </label>
              <select
                id="work-timing"
                value={profile.workSchoolTiming}
                onChange={(e) =>
                  onChangeProfile({
                    ...profile,
                    presetId: undefined,
                    workSchoolTiming: e.target.value as WorkSchoolTiming,
                  })
                }
                className="mt-1.5 h-10 w-full max-w-full box-border rounded-lg border border-[#C6D7DC] bg-white px-3 text-sm text-[#0F2529]"
              >
                {TIMING_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Outdoor Activities, Indoor Resources & Budget */}
          <div className="min-w-0 w-full box-border space-y-4 md:col-span-2 lg:col-span-1">
            <fieldset className="min-w-0 w-full">
              <legend className="text-xs font-semibold text-[#0F2529]">
                Regular Outdoor Activities
              </legend>
              <div className="mt-2 space-y-1.5">
                {OUTDOOR_OPTIONS.map((opt) => (
                  <label
                    key={opt.id}
                    className="flex cursor-pointer items-start gap-2.5 text-sm leading-snug text-[#0F2529]"
                  >
                    <input
                      type="checkbox"
                      checked={profile.outdoorActivities.includes(opt.id)}
                      onChange={() =>
                        onChangeProfile({
                          ...profile,
                          presetId: undefined,
                          outdoorActivities: toggleArrayItem(profile.outdoorActivities, opt.id),
                        })
                      }
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#B7CBD1] accent-[#0D4A52]"
                    />
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{opt.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="min-w-0 w-full">
              <legend className="text-xs font-semibold text-[#0F2529]">
                Available Indoor Resources
              </legend>
              <div className="mt-2 space-y-1.5">
                {RESOURCE_OPTIONS.map((opt) => (
                  <label
                    key={opt.id}
                    className="flex cursor-pointer items-start gap-2.5 text-sm leading-snug text-[#0F2529]"
                  >
                    <input
                      type="checkbox"
                      checked={profile.indoorResources.includes(opt.id)}
                      onChange={() =>
                        onChangeProfile({
                          ...profile,
                          presetId: undefined,
                          indoorResources: toggleArrayItem(profile.indoorResources, opt.id),
                        })
                      }
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#B7CBD1] accent-[#0D4A52]"
                    />
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{opt.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="min-w-0 w-full">
              <label
                htmlFor="budget-level"
                className="block text-xs font-semibold text-[#0F2529]"
              >
                Budget & Resource Preference
              </label>
              <select
                id="budget-level"
                value={profile.budget}
                onChange={(e) =>
                  onChangeProfile({
                    ...profile,
                    presetId: undefined,
                    budget: e.target.value as BudgetLevel,
                  })
                }
                className="mt-1.5 h-10 w-full max-w-full box-border rounded-lg border border-[#C6D7DC] bg-white px-3 text-sm text-[#0F2529]"
              >
                {BUDGET_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
