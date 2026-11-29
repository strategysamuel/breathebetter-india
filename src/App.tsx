import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { EVALUATOR_PRESETS, findCityById, findNearestIndianCity } from './data/cities.ts';
import type {
  AqiIndexType,
  CityLocation,
  LowEmissionActionId,
  NormalizedAirQuality,
  UserProfile,
} from './types/airQuality.ts';
import { buildExplicitDemoAirQuality, classifyAqi } from './lib/aqi.ts';
import { fetchLiveAirQuality } from './lib/apiClient.ts';
import { calculatePersonalRisk } from './lib/riskEngine.ts';
import { buildDailyPlan } from './lib/planEngine.ts';
import {
  calculateImpactSummary,
  COMMUTE_REPLACEMENT_ACTION_IDS,
  getAvailableLowEmissionActions,
  getDefaultSelectedActions,
} from './lib/impactCalculator.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { CurrentAirCard } from './components/CurrentAirCard.tsx';
import { PersonalisationPanel } from './components/PersonalisationPanel.tsx';
import { AiBriefingPanel } from './components/AiBriefingPanel.tsx';
import { DailyPlanTimeline } from './components/DailyPlanTimeline.tsx';
import { IndoorAirSection } from './components/IndoorAirSection.tsx';
import { HouseholdCards } from './components/HouseholdCards.tsx';
import { ImpactPanel } from './components/ImpactPanel.tsx';
import { AboutDataPanel } from './components/AboutDataPanel.tsx';

export default function App() {
  const initialPreset = EVALUATOR_PRESETS[0];
  const [profile, setProfile] = useState<UserProfile>(initialPreset.profile);
  const [customCity, setCustomCity] = useState<CityLocation | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<AqiIndexType>('india_naqi');

  const [air, setAir] = useState<NormalizedAirQuality | null>(null);
  const [isLoadingAir, setIsLoadingAir] = useState<boolean>(true);
  const [airError, setAirError] = useState<string | null>(null);

  const [isProfileExpanded, setIsProfileExpanded] = useState<boolean>(false);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [isGeoLoading, setIsGeoLoading] = useState<boolean>(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('');

  const [selectedActions, setSelectedActions] = useState<LowEmissionActionId[]>(() =>
    getDefaultSelectedActions(initialPreset.profile)
  );

  const requestSeqRef = useRef(0);

  const activeCity: CityLocation = useMemo(() => {
    if (customCity) return customCity;
    return findCityById(profile.cityId);
  }, [customCity, profile.cityId]);

  const loadLiveAir = useCallback(async (targetCity: CityLocation) => {
    const seq = ++requestSeqRef.current;
    setIsLoadingAir(true);
    setAirError(null);

    try {
      const data = await fetchLiveAirQuality(targetCity);
      if (seq !== requestSeqRef.current) return;
      setAir(data);
      setAirError(null);

      const naqiClass = classifyAqi(data.indices.india_naqi, 'india_naqi');
      setLiveAnnouncement(
        `Live modelled air quality updated for ${data.locationName}: Indicative CPCB-Method AQI Estimate ${
          data.indices.india_naqi ?? 'unavailable'
        }, ${naqiClass.label}. Reading time ${data.measurementTimeIstLabel}.`
      );
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      const msg =
        err instanceof Error
          ? err.message
          : 'Network failure while fetching Open-Meteo live air quality.';
      setAirError(msg);
      // Clear previous city's data if city changed so stale other-city readings aren't mislabelled
      setAir((prev) => (prev && prev.locationName === targetCity.name ? prev : null));
      setLiveAnnouncement(
        `Unable to fetch live air quality for ${targetCity.name}. ${msg}`
      );
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoadingAir(false);
      }
    }
  }, []);

  useEffect(() => {
    loadLiveAir(activeCity);
  }, [activeCity, loadLiveAir]);

  const handleSelectCityId = (cityId: string) => {
    setCustomCity(null);
    setGeoStatus(null);
    setProfile((prev) => ({ ...prev, presetId: undefined, cityId }));
  };

  const handleApplyPreset = (presetId: string) => {
    const preset = EVALUATOR_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setCustomCity(null);
    setGeoStatus(null);
    setProfile(preset.profile);
    setSelectedActions(getDefaultSelectedActions(preset.profile));
    setLiveAnnouncement(`Applied ${preset.label} preset for ${findCityById(preset.profile.cityId).name}.`);
  };

  const handleRequestGeolocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoStatus(
        'Browser geolocation is not available on this device. Please select your city from the dropdown.'
      );
      return;
    }

    setIsGeoLoading(true);
    setGeoStatus('Requesting browser location permission...');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Math.round(position.coords.latitude * 10000) / 10000;
        const lon = Math.round(position.coords.longitude * 10000) / 10000;
        const { city, distanceKm } = findNearestIndianCity(lat, lon);
        const locationLabel =
          distanceKm <= 45 ? `Near ${city.name}` : `Current Location (${lat.toFixed(2)}°N, ${lon.toFixed(2)}°E)`;

        setCustomCity({
          id: 'custom_geo',
          name: locationLabel,
          state: distanceKm <= 45 ? city.state : '',
          latitude: lat,
          longitude: lon,
          isCustomGeolocation: true,
        });
        setGeoStatus(
          distanceKm <= 45
            ? `Using your live coordinates near ${city.name} (${lat.toFixed(2)}°N, ${lon.toFixed(2)}°E).`
            : `Using your live coordinates (${lat.toFixed(2)}°N, ${lon.toFixed(2)}°E).`
        );
        setIsGeoLoading(false);
      },
      (geoErr) => {
        const reason =
          geoErr.code === 1
            ? 'Location permission was declined. Continuing with manual city selection.'
            : geoErr.code === 3
              ? 'Location request timed out. Continuing with manual city selection.'
              : 'Could not determine browser location. Continuing with manual city selection.';
        setGeoStatus(reason);
        setIsGeoLoading(false);
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  };

  const handleEnableDemoMode = () => {
    const demo = buildExplicitDemoAirQuality(
      activeCity.name,
      activeCity.latitude,
      activeCity.longitude
    );
    setAir(demo);
    setAirError(null);
    setLiveAnnouncement(
      `Simulated demo data mode enabled for ${activeCity.name}. These values are simulated, not live readings.`
    );
  };

  const handleToggleLowEmissionAction = (id: LowEmissionActionId) => {
    const actionLabel =
      availableActions.find((opt) => opt.id === id)?.title ?? id.replace(/_/g, ' ');
    setSelectedActions((prev) => {
      if (prev.includes(id)) {
        setLiveAnnouncement(`Removed ${actionLabel} from your daily impact estimate.`);
        return prev.filter((item) => item !== id);
      }
      if (COMMUTE_REPLACEMENT_ACTION_IDS.includes(id)) {
        const hadOtherCommuteShift = prev.some((item) =>
          COMMUTE_REPLACEMENT_ACTION_IDS.includes(item)
        );
        setLiveAnnouncement(
          hadOtherCommuteShift
            ? `Switched commute replacement action to ${actionLabel} to avoid double-counting.`
            : `Selected ${actionLabel} in your daily impact estimate.`
        );
        return [
          ...prev.filter((item) => !COMMUTE_REPLACEMENT_ACTION_IDS.includes(item)),
          id,
        ];
      }
      setLiveAnnouncement(`Selected ${actionLabel} in your daily impact estimate.`);
      return [...prev, id];
    });
  };

  const risk = useMemo(() => {
    if (!air) return null;
    return calculatePersonalRisk(air, profile, selectedIndex);
  }, [air, profile, selectedIndex]);

  const dailyPlan = useMemo(() => {
    if (!air || !risk) return [];
    return buildDailyPlan(air, profile, risk, selectedIndex);
  }, [air, profile, risk, selectedIndex]);

  const availableActions = useMemo(() => getAvailableLowEmissionActions(profile), [profile]);
  const impactSummary = useMemo(
    () => calculateImpactSummary(selectedActions, profile, air),
    [selectedActions, profile, air]
  );

  const handleJumpToPersonalize = () => {
    setIsProfileExpanded(true);
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const el = document.getElementById('personalize');
    if (el) {
      el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
    const heading = document.getElementById('personalize-heading');
    if (heading) {
      heading.focus({ preventScroll: true });
    }
  };

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#F3F7F8] text-[#0F2529]">
        {/* Skip link for keyboard users */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#0D4A52] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
        >
          Skip to main content
        </a>

        {/* ARIA live region announcing air-quality refreshes and status changes */}
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {liveAnnouncement}
        </div>

        {/* Strict 3-Zone Top Bar Contract */}
        <header className="border-b border-[#D4E1E5] bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 py-4 sm:px-6 lg:px-8">
            <a
              href="#main-content"
              className="font-display text-lg font-bold tracking-tight text-[#0D4A52] whitespace-nowrap shrink-0"
            >
              BreatheBetter India
            </a>

            <nav
              aria-label="Primary sections"
              className="hidden items-center gap-6 text-sm font-medium text-[#3E5A60] md:flex"
            >
              <a
                href="#todays-plan"
                className="transition-colors hover:text-[#0D4A52] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                Today’s Plan
              </a>
              <a
                href="#indoor-air"
                className="transition-colors hover:text-[#0D4A52] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                Indoor Air
              </a>
              <a
                href="#household"
                className="transition-colors hover:text-[#0D4A52] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                Household
              </a>
              <a
                href="#impact"
                className="transition-colors hover:text-[#0D4A52] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                Impact
              </a>
              <a
                href="#about-data"
                className="transition-colors hover:text-[#0D4A52] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
              >
                About Data
              </a>
            </nav>

            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={handleJumpToPersonalize}
                className="min-h-10 rounded-lg bg-[#0D4A52] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#166570] whitespace-nowrap shrink-0"
              >
                Edit Profile
              </button>
            </div>
          </div>

          {/* Mobile section quick-jump bar for narrow screens */}
          <nav
            aria-label="Mobile section shortcuts"
            className="flex items-center gap-4 overflow-x-auto border-t border-[#E6EFF1] px-4 py-2 text-xs font-medium text-[#3E5A60] md:hidden"
          >
            <a
              href="#todays-plan"
              className="py-1 whitespace-nowrap shrink-0 hover:text-[#0D4A52] hover:underline underline-offset-4"
            >
              Today’s Plan
            </a>
            <a
              href="#indoor-air"
              className="py-1 whitespace-nowrap shrink-0 hover:text-[#0D4A52] hover:underline underline-offset-4"
            >
              Indoor Air
            </a>
            <a
              href="#household"
              className="py-1 whitespace-nowrap shrink-0 hover:text-[#0D4A52] hover:underline underline-offset-4"
            >
              Household
            </a>
            <a
              href="#impact"
              className="py-1 whitespace-nowrap shrink-0 hover:text-[#0D4A52] hover:underline underline-offset-4"
            >
              Impact
            </a>
            <a
              href="#about-data"
              className="py-1 whitespace-nowrap shrink-0 hover:text-[#0D4A52] hover:underline underline-offset-4"
            >
              About Data
            </a>
          </nav>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto max-w-6xl space-y-8 px-4 py-8 focus:outline-none sm:px-6 lg:px-8"
        >
          {/* Editorial Intro Header (Calm, purposeful context) */}
          <div className="max-w-3xl">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F2529] sm:text-3xl">
              Actionable daily routines for Indian urban air quality
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#3E5A60] sm:text-base">
              Turn live outdoor air measurements into safe indoor air steps, household guidance, and
              low-emission commute habits tailored to your family.
            </p>
          </div>

          {/* 1. Prominent Current-Air Card (Focal Anchor) */}
          <CurrentAirCard
            city={activeCity}
            air={air}
            selectedIndex={selectedIndex}
            onSelectIndex={(idx) => {
              setSelectedIndex(idx);
              if (air) {
                const cls = classifyAqi(air.indices[idx], idx);
                setLiveAnnouncement(
                  `Switched scale to ${idx.replace('_', ' ')}. Current value ${
                    air.indices[idx] ?? 'unavailable'
                  }, ${cls.label}.`
                );
              }
            }}
            isLoading={isLoadingAir}
            errorMessage={airError}
            onRetryLive={() => loadLiveAir(activeCity)}
            onEnableDemoMode={handleEnableDemoMode}
          />

          {/* 2. Onboarding / Personalisation Panel + Transparent Risk Breakdown */}
          <PersonalisationPanel
            profile={profile}
            activeCity={activeCity}
            risk={risk}
            onChangeProfile={setProfile}
            onApplyPreset={handleApplyPreset}
            onSelectCityId={handleSelectCityId}
            onRequestGeolocation={handleRequestGeolocation}
            geoStatus={geoStatus}
            isGeoLoading={isGeoLoading}
            isExpanded={isProfileExpanded}
            onToggleExpanded={() => setIsProfileExpanded((prev) => !prev)}
          />

          {/* Dependent Action Sections (shown once live or explicit demo data is loaded) */}
          {air && risk && (
            <>
              {/* 3. Gemini Personalised Briefing + 3-Step Priority Plan + Constrained Q&A */}
              <AiBriefingPanel
                air={air}
                profile={profile}
                risk={risk}
                selectedIndex={selectedIndex}
              />

              {/* 4. Today's Plan 5-Slot Timeline */}
              <DailyPlanTimeline items={dailyPlan} locationName={air.locationName} />

              {/* 5. Indoor Air Evidence-Based Controls */}
              <IndoorAirSection
                air={air}
                profile={profile}
                selectedIndex={selectedIndex}
              />

              {/* 6. Household-Specific Cards (Children, Seniors, Commuters) */}
              <HouseholdCards
                air={air}
                profile={profile}
                risk={risk}
                selectedIndex={selectedIndex}
              />

              {/* 7. Why This Matters Impact Panel */}
              <ImpactPanel
                options={availableActions}
                selectedIds={selectedActions}
                onToggleAction={handleToggleLowEmissionAction}
                summary={impactSummary}
              />
            </>
          )}

          {/* 8. About Data, Privacy & Methodology */}
          <AboutDataPanel />
        </main>

        <footer className="mt-12 border-t border-[#D4E1E5] bg-white">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-[#4B656B] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <p>
              BreatheBetter India · Live air quality via Open-Meteo (CAMS) · Browser-local household
              profiles
            </p>
            <p>General environmental guidance only — not medical advice.</p>
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  );
}
