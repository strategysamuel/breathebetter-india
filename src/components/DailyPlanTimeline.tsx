import type { TimelineRecommendation } from '../types/airQuality.ts';

interface DailyPlanTimelineProps {
  items: TimelineRecommendation[];
  locationName: string;
}

export function DailyPlanTimeline({ items, locationName }: DailyPlanTimelineProps) {
  return (
    <section
      id="todays-plan"
      aria-labelledby="todays-plan-heading"
      className="rounded-xl border border-[#D4E1E5] bg-white p-6 md:p-8"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="todays-plan-heading" className="text-xl font-semibold text-[#0F2529]">
            Today’s Low-Emission Daily Plan
          </h2>
          <p className="mt-1 text-sm text-[#3E5A60]">
            Structured across five daily phases for {locationName}, pairing respiratory protection
            with practical emissions reduction. We never advise unsafe outdoor exertion to cut
            emissions.
          </p>
        </div>
      </div>

      <ol className="mt-6 divide-y divide-[#E6EFF1]">
        {items.map((item, idx) => (
          <li key={item.id} className="py-6 first:pt-2 last:pb-0">
            <div className="grid gap-4 lg:grid-cols-12">
              {/* Left column: Time Block & Priority */}
              <div className="lg:col-span-3">
                <div className="flex items-baseline gap-2 lg:flex-col lg:gap-1">
                  <span className="font-mono text-xs font-medium text-[#4B656B]">
                    0{idx + 1}. {item.timeBlockLabel}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-[#0D4A52]">
                    {item.timeWindowHint}
                  </span>
                </div>
                <p
                  className={`mt-2 text-xs font-semibold ${
                    item.priority === 'Essential'
                      ? 'text-[#9A3412]'
                      : item.priority === 'Recommended'
                        ? 'text-[#0D4A52]'
                        : 'text-[#157A5E]'
                  }`}
                >
                  {item.priority}
                </p>
              </div>

              {/* Right column: Structured Action, Why, Health Impact, Low-Emission Impact */}
              <div className="lg:col-span-9">
                <h3 className="text-base font-semibold text-[#0F2529]">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#0F2529]">{item.action}</p>

                <dl className="mt-4 grid gap-4 border-t border-[#EDF3F5] pt-4 sm:grid-cols-3">
                  <div>
                    <dt className="text-xs font-semibold text-[#4B656B]">Why it helps</dt>
                    <dd className="mt-1 text-xs leading-relaxed text-[#3E5A60]">
                      {item.whyItHelps}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-[#4B656B]">
                      Health & exposure impact
                    </dt>
                    <dd className="mt-1 text-xs leading-relaxed text-[#3E5A60]">
                      {item.healthExposureImpact}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-semibold text-[#0D4A52]">
                      Low-emission & community impact
                    </dt>
                    <dd className="mt-1 text-xs leading-relaxed text-[#3E5A60]">
                      {item.lowEmissionImpact}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
