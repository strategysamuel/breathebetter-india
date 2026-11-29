import { useState } from 'react';
import { CheckSquare, Square, Info } from 'lucide-react';
import type {
  AqiIndexType,
  NormalizedAirQuality,
  UserProfile,
} from '../types/airQuality.ts';
import { classifyAqi } from '../lib/aqi.ts';

interface IndoorAirSectionProps {
  air: NormalizedAirQuality;
  profile: UserProfile;
  selectedIndex: AqiIndexType;
}

const LOW_COST_CHECKLIST = [
  {
    id: 'damp_mop',
    label: 'Wet-mop floors and damp-wipe shelves instead of dry sweeping or feather dusting',
    why: 'Prevents settled PM10 and fine dust from re-entering breathing height.',
  },
  {
    id: 'exhaust_cooking',
    label: 'Switch on kitchen exhaust or chimney before heating oil/tadka, and keep on 10 min after',
    why: 'High-heat Indian frying and tadka can spike indoor PM2.5 above outdoor winter smog.',
  },
  {
    id: 'zero_combustion',
    label: 'Skip incense (agarbatti/dhoop), scented candles, mosquito coils, and indoor smoking',
    why: 'Indoor combustion adds concentrated fine soot directly inside enclosed rooms.',
  },
  {
    id: 'draft_seal',
    label: 'Place a rolled damp towel or weatherstrip along wide door gaps during peak smog hours',
    why: 'Cuts hall and stairwell smoke leakage into bedrooms overnight at near-zero cost.',
  },
  {
    id: 'timed_airing',
    label: 'Limit cross-ventilation to 10–15 minutes during the lowest-PM2.5 afternoon window',
    why: 'Flushes indoor CO2 buildup safely without letting peak morning/evening haze flood in.',
  },
];

export function IndoorAirSection({ air, profile, selectedIndex }: IndoorAirSectionProps) {
  const [checkedIds, setCheckedIds] = useState<string[]>(['exhaust_cooking', 'zero_combustion']);
  const classification = classifyAqi(air.indices[selectedIndex], selectedIndex);
  const isHighPollution =
    classification.level === 'poor' ||
    classification.level === 'very_poor' ||
    classification.level === 'severe';

  const hasPurifier = profile.indoorResources.includes('hepa_purifier');
  const hasExhaust = profile.indoorResources.includes('exhaust_fan');
  const bestWindow = air.lowestExposureWindow
    ? `${air.lowestExposureWindow.startLabel}–${air.lowestExposureWindow.endLabel}`
    : '13:00–16:00 IST';

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const pillars = [
    {
      title: '1. Window Timing & Safe Ventilation',
      status: isHighPollution ? 'Keep sealed during peak hours' : 'Timed natural ventilation',
      body: isHighPollution
        ? `Keep exterior doors and balcony windows closed during morning and evening inversions. To avoid stale CO2 buildup, cross-ventilate for just 10–15 minutes during ${bestWindow}, then close up again.`
        : `Air out rooms for 15–20 minutes during ${bestWindow} when traffic and boundary-layer dust are lowest, and close windows facing busy roads during rush hour.`,
    },
    {
      title: '2. Air Purifier Use & Placement',
      status: hasPurifier ? 'Purifier in your profile' : 'No purifier selected (alternatives below)',
      body: hasPurifier
        ? 'Run your HEPA purifier in a closed room sized to its Clean Air Delivery Rate (CADR), placed 30–50 cm away from walls and curtains. Avoid ionizer/ozone modes, vacuum pre-filters weekly, and prioritize the bedroom overnight.'
        : 'Without a commercial HEPA unit, focus first on source elimination (kitchen exhaust, zero incense/coils, wet mopping) and room-sealing during peaks. If budget later allows, a true HEPA (H13) unit matched to bedroom floor area is the highest-impact upgrade.',
    },
    {
      title: '3. Kitchen Exhaust & Cooking Smoke',
      status: hasExhaust ? 'Exhaust available' : 'Low-cost workaround',
      body: hasExhaust
        ? 'Start your kitchen chimney or exhaust fan 2 minutes before tadka, roasting, or frying, keep lids on pans where possible, and leave the exhaust running 10 minutes after turning off the stove.'
        : 'Keep lids on pans, favour steaming/pressure cooking over open high-heat frying on severe-smog days, and run a small fan directed outward near a briefly cracked kitchen window while cooking.',
    },
    {
      title: '4. Wet Cleaning & Zero Indoor Smoke',
      status: 'High-impact · zero cost',
      body: 'Replace dry brooms and feather dusters with a damp microfiber cloth and wet mop so fine dust is trapped rather than resuspended. Eliminate indoor agarbatti, dhoop, scented candles, mosquito coils (use nets/rackets instead), and indoor smoking.',
    },
  ];

  return (
    <section
      id="indoor-air"
      aria-labelledby="indoor-air-heading"
      className="rounded-xl border border-[#D4E1E5] bg-white p-6 md:p-8"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="indoor-air-heading" className="text-xl font-semibold text-[#0F2529]">
            Evidence-Based Indoor Air Protection
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-[#3E5A60]">
            Indoor PM2.5 often matches or exceeds outdoor winter smog unless infiltration and indoor
            combustion are controlled together.
          </p>
        </div>
        <span
          role="status"
          aria-live="polite"
          className="font-mono text-xs tabular-nums text-[#0D4A52] shrink-0"
        >
          {checkedIds.length}/{LOW_COST_CHECKLIST.length} low-cost steps active
        </span>
      </div>

      {/* 4 Core Evidence-Based Guidance Blocks */}
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {pillars.map((pillar) => (
          <div
            key={pillar.title}
            className="border-t border-[#E6EFF1] pt-4"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#0F2529]">{pillar.title}</h3>
              <span className="text-xs font-medium text-[#0D4A52]">{pillar.status}</span>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[#3E5A60]">{pillar.body}</p>
          </div>
        ))}
      </div>

      {/* Interactive Low-Cost Checklist + Evidence vs. Houseplants Distinction */}
      <div className="mt-8 grid gap-6 border-t border-[#E6EFF1] pt-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <h3 className="text-sm font-semibold text-[#0F2529]">
            Low-Cost Indoor Action Checklist
          </h3>
          <p className="mt-1 text-xs text-[#4B656B]">
            Practical steps any household can apply today without buying expensive equipment.
          </p>
          <ul className="mt-3.5 space-y-2.5">
            {LOW_COST_CHECKLIST.map((item) => {
              const checked = checkedIds.includes(item.id);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => toggleCheck(item.id)}
                    className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                      checked
                        ? 'border-[#B6D4D9] bg-[#F2F8F9]'
                        : 'border-[#E1ECEF] bg-white hover:bg-[#F8FBFC]'
                    }`}
                  >
                    {checked ? (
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
                      <span className="block text-sm font-medium text-[#0F2529]">{item.label}</span>
                      <span className="mt-0.5 block text-xs text-[#4B656B]">{item.why}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-lg border border-[#D4E1E5] bg-[#F6FAFB] p-5">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0D4A52]" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-semibold text-[#0F2529]">
                  Evidence-Based Controls vs. Indoor Plants
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#3E5A60]">
                  Houseplants such as snake plants, areca palms, or money plants bring visual calm
                  and pleasant indoor humidity. However, peer-reviewed building-science studies show
                  that potted plants remove particulates and VOCs far too slowly to substitute for
                  mechanical filtration in real homes—you would need hundreds of plants per room to
                  match a single HEPA purifier.
                </p>
                <div className="mt-4 space-y-2 border-t border-[#DFEAED] pt-3 text-xs">
                  <p className="text-[#0F2529]">
                    <strong className="font-semibold text-[#0D4A52]">Proven PM2.5 controls:</strong>{' '}
                    HEPA filtration, closing windows at peak hours, kitchen exhaust fans, wet
                    mopping, eliminating incense/coils, and well-fitted N95 masks.
                  </p>
                  <p className="text-[#3E5A60]">
                    <strong className="font-semibold text-[#0F2529]">Aesthetic comfort only:</strong>{' '}
                    Indoor plants (keep soil mold-free if anyone has asthma or allergies).
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
