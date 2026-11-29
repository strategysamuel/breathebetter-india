import { AlertCircle } from 'lucide-react';
import type {
  AqiIndexType,
  NormalizedAirQuality,
  PersonalRiskAssessment,
  UserProfile,
} from '../types/airQuality.ts';
import { classifyAqi } from '../lib/aqi.ts';

interface HouseholdCardsProps {
  air: NormalizedAirQuality;
  profile: UserProfile;
  risk: PersonalRiskAssessment;
  selectedIndex: AqiIndexType;
}

export function HouseholdCards({
  air,
  profile,
  risk,
  selectedIndex,
}: HouseholdCardsProps) {
  const classification = classifyAqi(air.indices[selectedIndex], selectedIndex);
  const isHigh =
    classification.level === 'poor' ||
    classification.level === 'very_poor' ||
    classification.level === 'severe';
  const isVerySevere =
    classification.level === 'very_poor' || classification.level === 'severe';

  const hasChildren = profile.householdMembers.includes('children');
  const hasSeniors = profile.householdMembers.includes('seniors');
  const isCommuter = profile.commuteMode !== 'work_from_home';

  const cards = [
    {
      id: 'children',
      group: 'Children & School Routines',
      activeInProfile: hasChildren,
      headline: isHigh
        ? 'Shift outdoor play indoors & protect school transit'
        : 'Prefer midday play away from heavy traffic corridors',
      points: isHigh
        ? [
            'Move afternoon playground or sports practice indoors while air is Poor or worse.',
            'During school drop-off/pick-up, keep vehicle windows closed on Recirculate mode and turn off idling engines outside school gates.',
            'Use a properly sized child N95/KF94 mask only if comfortable and well-sealed (avoid ill-fitting adult masks; never mask infants under 2).',
            'Encourage warm fluids, saline nasal rinses if advised by your pediatrician, and watch for coughing or unusual fatigue.',
          ]
        : [
            'Schedule outdoor play in parks buffered from arterial roads, ideally during the lowest-PM2.5 afternoon window.',
            'Coordinate shared neighborhood school carpools or school buses to cut gate-side tailpipe fumes.',
            'Keep rescue inhalers accessible if a child has wheezing or asthma sensitivity.',
          ],
    },
    {
      id: 'seniors',
      group: 'Seniors & Respiratory / Heart Care',
      activeInProfile:
        hasSeniors ||
        profile.householdMembers.includes('asthma_respiratory') ||
        profile.householdMembers.includes('heart_condition'),
      headline: isHigh
        ? 'Pause early-morning walks & maintain a clean indoor room'
        : 'Keep walks gentle and avoid roadside exhaust hours',
      points: isHigh
        ? [
            'Replace early-morning outdoor walks (peak winter inversion) with gentle indoor stretching or hallway walking.',
            'Stay in the best-sealed room with clean air; avoid incense, mosquito coils, and kitchen smoke.',
            'Keep prescribed inhalers, blood-pressure, or cardiac medications on schedule and within easy reach.',
            'Delegate outdoor market errands to another household member or bundle them into midday with a snug N95 mask.',
          ]
        : [
            'Prefer late-morning or mid-afternoon walks in residential lanes over dawn walks along busy roads.',
            'Monitor breathlessness or throat irritation and step indoors early if haze thickens.',
            'Stay well hydrated and keep indoor floors damp-mopped to reduce coarse dust.',
          ],
    },
    {
      id: 'commuters',
      group: 'Daily Commuters & Office-Goers',
      activeInProfile: isCommuter,
      headline: isHigh
        ? 'Prioritize enclosed transit, N95 fit & remote flexibility'
        : 'Lock in low-emission transit and trip-chaining habits',
      points: isHigh
        ? [
            'Ask to work remotely or shift start/end times by 45–60 minutes to bypass peak rush-hour congestion where feasible.',
            'Avoid open two-wheeler or brisk cycling commutes during severe haze; choose Metro, AC bus, or carpool with AC on Recirculate.',
            'Wear a snug N95/KN95 mask (pinched firmly over the nose bridge) on station platforms, bus stops, and last-mile walks.',
            'Switch off vehicle engines at red lights over 30 seconds and bundle errands along your return route.',
          ]
        : [
            'Choose Metro, city bus, carpooling, or short masked walks to cut per-trip emissions.',
            'Avoid idling at signals and consolidate deliveries/errands to reduce neighborhood traffic.',
            'Keep a spare N95 mask in your work bag for sudden evening smog spikes.',
          ],
    },
  ];

  return (
    <section
      id="household"
      aria-labelledby="household-heading"
      className="rounded-xl border border-[#D4E1E5] bg-white p-6 md:p-8"
    >
      <div>
        <h2 id="household-heading" className="text-xl font-semibold text-[#0F2529]">
          Household-Specific Protective Guidance
        </h2>
        <p className="mt-1 text-sm text-[#3E5A60]">
          Tailored actions for children, older adults, and commuters under current{' '}
          <strong className="font-medium text-[#0F2529]">{classification.label}</strong> air in{' '}
          {air.locationName}.
        </p>
      </div>

      {/* Prominent Severe / Very Poor Medical Caution Banner */}
      {(isVerySevere || risk.requiresSevereAdvisory) && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-3 rounded-lg border border-[#E5B3B3] bg-[#FDF2F2] p-4 text-sm text-[#7F1D1D]"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold">
              Severe / Very Poor Air Protective Advisory ({air.measurementTimeIstLabel})
            </p>
            <p className="text-xs leading-relaxed">
              Limit outdoor activity to essential travel only, keep indoor spaces sealed with
              filtration or low-cost source controls, and wear a tightly fitted N95/N99 mask
              outdoors. If you or a family member develop shortness of breath, persistent wheezing,
              chest tightness, dizziness, or bluish lips, seek qualified medical attention
              immediately (emergency helplines in India: 112 / 108).
            </p>
          </div>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {cards.map((card) => (
          <article
            key={card.id}
            className={`flex flex-col rounded-lg border p-5 ${
              card.activeInProfile
                ? 'border-[#0D4A52] bg-[#F4F9FA]'
                : 'border-[#DCE7EA] bg-white'
            }`}
          >
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#0F2529]">{card.group}</h3>
              {card.activeInProfile && (
                <span className="text-xs font-semibold text-[#0D4A52] whitespace-nowrap shrink-0">
                  In your profile
                </span>
              )}
            </div>
            <p className="mt-2 text-sm font-medium text-[#0D4A52]">{card.headline}</p>
            <ul className="mt-3.5 space-y-2 text-xs leading-relaxed text-[#3E5A60]">
              {card.points.map((pt) => (
                <li key={pt} className="flex items-start gap-2">
                  <span aria-hidden="true" className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#0D4A52]" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>

      <p className="mt-5 border-t border-[#E6EFF1] pt-4 text-xs text-[#4B656B]">
        <strong className="font-semibold text-[#0F2529]">Health disclaimer:</strong> BreatheBetter
        India provides general environmental and air-quality information, not medical advice,
        diagnosis, or treatment. Always consult a qualified physician for personal health decisions
        or concerning respiratory/cardiac symptoms.
      </p>
    </section>
  );
}
