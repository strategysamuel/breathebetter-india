import { useState } from 'react';
import { CheckSquare, Square, ChevronDown, ChevronUp, AlertTriangle } from 'lucide-react';
import type {
  ActionCalculationStatus,
  BaselineCalculationStatus,
  EmissionsSavingsCategory,
  ImpactSummary,
  LowEmissionActionId,
  LowEmissionActionOption,
} from '../types/airQuality.ts';

interface ImpactPanelProps {
  options: LowEmissionActionOption[];
  selectedIds: LowEmissionActionId[];
  onToggleAction: (id: LowEmissionActionId) => void;
  summary: ImpactSummary;
}

function getCategoryStyle(category: EmissionsSavingsCategory): string {
  switch (category) {
    case 'direct_reduction':
      return 'bg-[#E6F4EF] text-[#0F513E] border-[#B8DFD1]';
    case 'estimated_avoided':
      return 'bg-[#E8F3F5] text-[#0D4A52] border-[#C1DCE1]';
    case 'behavioural_assumption':
      return 'bg-[#FEF4E6] text-[#853D06] border-[#F2D19E]';
  }
}

function getBaselineStatusBadge(status: BaselineCalculationStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'zero_emissions':
      return {
        label: 'Actual zero emissions',
        className: 'bg-[#E6F4EF] text-[#0F513E] border-[#B8DFD1]',
      };
    case 'valid':
      return {
        label: 'Calculated baseline',
        className: 'bg-[#E8F3F5] text-[#0D4A52] border-[#C1DCE1]',
      };
    case 'missing_input':
      return {
        label: 'Missing input',
        className: 'bg-[#FEF4E6] text-[#853D06] border-[#F2D19E]',
      };
    case 'invalid_input':
      return {
        label: 'Invalid input',
        className: 'bg-[#FDECEC] text-[#881414] border-[#F2B5B5]',
      };
    case 'calculation_unavailable':
      return {
        label: 'Calculation unavailable',
        className: 'bg-[#EAF2F4] text-[#3E5A60] border-[#D4E1E5]',
      };
  }
}

function getActionValueDisplay(opt: LowEmissionActionOption): {
  text: string;
  className: string;
  statusBadge?: { label: string; className: string };
} {
  if (opt.calculationStatus === 'applicable' && opt.dailyCo2KgSaved !== null) {
    return {
      text: `~${opt.dailyCo2KgSaved.toFixed(2)} kg CO2/day`,
      className: 'text-[#0D4A52]',
    };
  }
  if (opt.calculationStatus === 'zero_savings') {
    return {
      text: '0.00 kg CO2/day',
      className: 'text-[#4B656B]',
      statusBadge: {
        label: 'Zero calculated savings',
        className: 'bg-[#EAF2F4] text-[#3E5A60] border-[#D4E1E5]',
      },
    };
  }
  if (opt.calculationStatus === 'missing_input') {
    return {
      text: 'Unavailable',
      className: 'text-[#853D06]',
      statusBadge: {
        label: 'Missing input',
        className: 'bg-[#FEF4E6] text-[#853D06] border-[#F2D19E]',
      },
    };
  }
  if (opt.calculationStatus === 'invalid_input') {
    return {
      text: 'Unavailable',
      className: 'text-[#881414]',
      statusBadge: {
        label: 'Invalid input',
        className: 'bg-[#FDECEC] text-[#881414] border-[#F2B5B5]',
      },
    };
  }
  return {
    text: 'Unavailable',
    className: 'text-[#3E5A60]',
    statusBadge: {
      label: 'Calculation unavailable',
      className: 'bg-[#EAF2F4] text-[#3E5A60] border-[#D4E1E5]',
    },
  };
}

function formatDistanceSummary(summary: ImpactSummary): string {
  if (summary.distanceBasis === 'explicit_km' && summary.resolvedOneWayKm !== null) {
    return `${summary.resolvedOneWayKm} km (entered)`;
  }
  if (summary.distanceBasis === 'estimated_from_duration' && summary.resolvedOneWayKm !== null) {
    return `${summary.resolvedOneWayKm} km (estimated from duration)`;
  }
  if (summary.distanceBasis === 'zero_distance') {
    return '0 km (zero-distance journey)';
  }
  if (summary.distanceBasis === 'invalid_input') {
    return 'Invalid input';
  }
  return 'Missing input';
}

export function ImpactPanel({
  options,
  selectedIds,
  onToggleAction,
  summary,
}: ImpactPanelProps) {
  const [showMath, setShowMath] = useState(false);
  const baselineBadge = getBaselineStatusBadge(summary.baselineStatus);
  const isBaselineUnavailable =
    summary.baselineStatus === 'missing_input' ||
    summary.baselineStatus === 'invalid_input' ||
    summary.baselineStatus === 'calculation_unavailable';

  return (
    <section
      id="impact"
      aria-labelledby="impact-heading"
      className="rounded-xl border border-[#D4E1E5] bg-white p-6 md:p-8"
    >
      <div>
        <h2 id="impact-heading" className="text-xl font-semibold text-[#0F2529]">
          Why This Matters — Baseline-Aware Exposure &amp; CO2 Impact
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-[#3E5A60]">
          Estimates direct <strong>CO2 emissions</strong> (not full CO2e; CH4 and N2O are excluded)
          strictly relative to your actual baseline transport mode and distance. Direct reductions,
          estimated avoided trips, and internal behavioural assumptions are reported separately.
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2 font-mono text-xs text-[#0D4A52]">
          <span
            className={`rounded border px-2 py-0.5 font-sans text-[11px] font-semibold ${baselineBadge.className}`}
          >
            {baselineBadge.label}
          </span>
          <span>
            Baseline: <strong>{summary.baselineModeLabel}</strong> (
            {summary.baselineFactorKgPerKm !== null
              ? `${summary.baselineFactorKgPerKm.toFixed(3)} kg CO2/pkm`
              : 'Factor unavailable'}
            ) · One-way distance: <strong>{formatDistanceSummary(summary)}</strong>
          </span>
        </div>

        {isBaselineUnavailable && summary.baselineStatusReason && (
          <div
            role="status"
            className="mt-3 flex items-start gap-2.5 rounded-lg border border-[#F2D19E] bg-[#FEF4E6] px-3.5 py-2.5 text-xs text-[#853D06]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Commute calculation unavailable:</strong> {summary.baselineStatusReason}{' '}
              Missing or invalid inputs are never treated as zero emissions.
            </span>
          </div>
        )}
      </div>

      {/* Top Impact Summary Row */}
      <div className="mt-6 grid gap-5 border-y border-[#E6EFF1] py-6 md:grid-cols-3">
        <div>
          <p className="text-xs font-medium text-[#4B656B]">Qualitative Avoided Exposure</p>
          <p className="mt-1.5 font-display text-2xl font-semibold text-[#0D4A52]">
            {summary.qualitativeAvoidedExposure}
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-[#3E5A60]">
            {summary.exposureExplanation}
          </p>
        </div>

        <div className="border-t border-[#EDF3F5] pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-6">
          <p className="text-xs font-medium text-[#4B656B]">Estimated Daily CO2 Reduced</p>
          <p className="mt-1.5 font-mono text-3xl font-semibold tabular-nums text-[#0F2529]">
            {summary.dailyCo2KgSaved.toFixed(2)}{' '}
            <span className="text-sm font-normal text-[#4B656B]">kg CO2/day</span>
          </p>
          <div className="mt-2 space-y-0.5 font-mono text-[11px] tabular-nums text-[#3E5A60]">
            <p>Direct CO2 reductions: {summary.directReductionKgPerDay.toFixed(2)} kg/day</p>
            <p>Estimated avoided trips: {summary.estimatedAvoidedKgPerDay.toFixed(2)} kg/day</p>
            <p>
              Behavioural assumptions: {summary.behaviouralAssumptionKgPerDay.toFixed(2)} kg/day
            </p>
          </div>
        </div>

        <div className="border-t border-[#EDF3F5] pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-6">
          <p className="text-xs font-medium text-[#4B656B]">
            Projected Monthly Total (22 active days)
          </p>
          <p className="mt-1.5 font-mono text-3xl font-semibold tabular-nums text-[#0F2529]">
            {summary.monthlyCo2KgSaved.toFixed(1)}{' '}
            <span className="text-sm font-normal text-[#4B656B]">kg CO2/mo</span>
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-[#3E5A60]">
            Counts only applicable, verified CO2 reductions versus your baseline. Unavailable
            calculations are excluded rather than fabricated.
          </p>
        </div>
      </div>

      {/* Interactive Action Selection Grid */}
      <div className="mt-6">
        <p className="text-xs font-semibold text-[#0F2529]">
          Toggle applicable actions to model your household’s daily CO2 impact
        </p>
        <p className="mt-0.5 text-xs text-[#4B656B]">
          Commute mode shifts (Metro, Bus, Carpool, Remote Work) are mutually exclusive so daily
          savings are never double-counted.
        </p>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {options.map((opt) => {
            const active = opt.applicable && selectedIds.includes(opt.id);
            const valueDisplay = getActionValueDisplay(opt);
            return (
              <button
                key={opt.id}
                type="button"
                role="checkbox"
                aria-checked={active}
                disabled={!opt.applicable}
                onClick={() => opt.applicable && onToggleAction(opt.id)}
                className={`flex items-start gap-3 rounded-lg border p-4 text-left transition-colors ${
                  !opt.applicable
                    ? 'cursor-not-allowed border-[#E6EFF1] bg-[#F8FAFB] opacity-85'
                    : active
                      ? 'border-[#0D4A52] bg-[#F2F8F9]'
                      : 'border-[#DCE7EA] bg-white hover:bg-[#F8FBFC]'
                }`}
              >
                {active ? (
                  <CheckSquare
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#0D4A52]"
                    aria-hidden="true"
                  />
                ) : (
                  <Square
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#4B656B]"
                    aria-hidden="true"
                  />
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-sm font-semibold text-[#0F2529]">{opt.title}</span>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${valueDisplay.className}`}
                    >
                      {valueDisplay.text}
                    </span>
                  </span>

                  <span className="mt-1.5 inline-flex flex-wrap items-center gap-1.5">
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${getCategoryStyle(opt.category)}`}
                    >
                      {opt.categoryLabel}
                    </span>
                    {valueDisplay.statusBadge && (
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${valueDisplay.statusBadge.className}`}
                      >
                        {valueDisplay.statusBadge.label}
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-[#4B656B]">
                      {opt.emissionFactorUsed}
                    </span>
                  </span>

                  <span className="mt-1.5 block text-xs leading-relaxed text-[#3E5A60]">
                    {opt.description}
                  </span>
                  <span className="mt-1 block text-[11px] text-[#4B656B]">
                    Exposure note: {opt.dailyExposureNote}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Transparent Calculation Details & Assumptions */}
      <div className="mt-6 border-t border-[#E6EFF1] pt-5">
        <button
          type="button"
          onClick={() => setShowMath((prev) => !prev)}
          aria-expanded={showMath}
          aria-controls="impact-assumptions-panel"
          className="inline-flex min-h-9 items-center gap-2 text-xs font-semibold text-[#0D4A52] hover:underline underline-offset-2"
        >
          {showMath
            ? 'Hide calculation details & assumptions'
            : 'View transparent calculation details & assumptions'}
          {showMath ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        {showMath && (
          <div
            id="impact-assumptions-panel"
            className="mt-4 rounded-lg border border-[#DCE7EA] bg-[#F8FBFC] p-4 text-xs"
          >
            <h3 className="font-semibold text-[#0F2529]">Line-by-Line Formula Breakdown</h3>
            {summary.breakdown.length > 0 ? (
              <div className="mt-2.5 overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <caption className="sr-only">
                    Selected low-emission actions and calculated daily CO2 savings
                  </caption>
                  <thead>
                    <tr className="border-b border-[#DCE7EA] text-[#4B656B]">
                      <th scope="col" className="py-2 pr-4 font-medium">
                        Selected Action
                      </th>
                      <th scope="col" className="py-2 pr-4 font-medium">
                        Category
                      </th>
                      <th scope="col" className="py-2 pr-4 font-medium">
                        Calculation &amp; Factor
                      </th>
                      <th scope="col" className="py-2 text-right font-medium">
                        Daily Saving
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8F0F2] text-[#0F2529]">
                    {summary.breakdown.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2 pr-4 font-medium">{row.title}</td>
                        <td className="py-2 pr-4 text-[#3E5A60]">{row.categoryLabel}</td>
                        <td className="py-2 pr-4 text-[#3E5A60]">{row.formulaDescription}</td>
                        <td className="py-2 text-right font-mono tabular-nums">
                          {row.dailyCo2KgSaved.toFixed(2)} kg CO2
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-2 text-[#4B656B]">No applicable actions currently selected.</p>
            )}

            <h3 className="mt-4 font-semibold text-[#0F2529]">Model Scope &amp; Assumptions</h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#3E5A60]">
              {summary.assumptions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

export type { ActionCalculationStatus };
