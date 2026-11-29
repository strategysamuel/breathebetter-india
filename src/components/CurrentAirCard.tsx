import { RefreshCw, AlertTriangle, MapPin, Clock, Info } from 'lucide-react';
import type {
  AqiIndexType,
  CityLocation,
  NormalizedAirQuality,
} from '../types/airQuality.ts';
import { classifyAqi, getFreshnessLabel } from '../lib/aqi.ts';

interface CurrentAirCardProps {
  city: CityLocation;
  air: NormalizedAirQuality | null;
  selectedIndex: AqiIndexType;
  onSelectIndex: (idx: AqiIndexType) => void;
  isLoading: boolean;
  errorMessage: string | null;
  onRetryLive: () => void;
  onEnableDemoMode: () => void;
}

const INDEX_OPTIONS: Array<{ id: AqiIndexType; label: string; shortNote: string }> = [
  {
    id: 'india_naqi',
    label: 'Indicative CPCB-Method AQI',
    shortNote: 'Modelled 24h/8h estimate (0–500)',
  },
  { id: 'us_aqi', label: 'US AQI', shortNote: 'Open-Meteo EPA 0–500' },
  { id: 'european_aqi', label: 'European AQI', shortNote: 'Open-Meteo CAMS 0–100+' },
];

export function CurrentAirCard({
  city,
  air,
  selectedIndex,
  onSelectIndex,
  isLoading,
  errorMessage,
  onRetryLive,
  onEnableDemoMode,
}: CurrentAirCardProps) {
  if (isLoading && !air) {
    return (
      <section
        aria-label="Loading live air quality"
        aria-busy="true"
        className="rounded-xl border border-[#D4E1E5] bg-white p-6 md:p-8"
      >
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="space-y-3">
            <div className="h-4 w-48 animate-pulse rounded bg-[#EAF2F4]" />
            <div className="h-12 w-56 animate-pulse rounded bg-[#EAF2F4]" />
            <div className="h-4 w-80 max-w-full animate-pulse rounded bg-[#EAF2F4]" />
          </div>
          <div className="h-10 w-64 animate-pulse rounded-lg bg-[#EAF2F4]" />
        </div>
        <div className="mt-8 grid grid-cols-2 gap-4 border-t border-[#E6EFF1] pt-6 sm:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="space-y-2">
              <div className="h-3 w-16 animate-pulse rounded bg-[#EAF2F4]" />
              <div className="h-7 w-24 animate-pulse rounded bg-[#EAF2F4]" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (errorMessage && !air) {
    return (
      <section
        role="alert"
        aria-label="Live air quality fetch error"
        className="rounded-xl border border-[#E6B8A2] bg-white p-6 md:p-8"
      >
        <div className="flex items-start gap-3.5">
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309]"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-[#0F2529]">
              Live air-quality data could not be retrieved for {city.name}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#3E5A60]">{errorMessage}</p>
            <p className="mt-2 text-sm leading-relaxed text-[#3E5A60]">
              BreatheBetter India never invents live readings when an API request fails. You can
              retry the live Open-Meteo connection or preview the workflow using an explicitly
              labelled simulated winter-smog snapshot.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onRetryLive}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0D4A52] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#166570] whitespace-nowrap shrink-0"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Retry Live Fetch
              </button>
              <button
                type="button"
                onClick={onEnableDemoMode}
                className="inline-flex items-center gap-2 rounded-lg border border-[#D4E1E5] bg-[#F3F7F8] px-4 py-2.5 text-sm font-medium text-[#0F2529] transition-colors hover:bg-[#E5EEF0] whitespace-nowrap shrink-0"
              >
                Preview with Simulated Demo Data
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (!air) return null;

  const activeValue = air.indices[selectedIndex];
  const classification = classifyAqi(activeValue, selectedIndex);
  const freshness = getFreshnessLabel(air.fetchedAtIso);
  const cpcb = air.cpcbMethodology;

  const statusBadgeText = (status: string): string => {
    switch (status) {
      case 'modelled':
        return 'Modelled';
      case 'measured':
        return 'Measured';
      case 'estimated':
        return 'Simulated';
      case 'insufficient_data':
        return 'Insufficient (<16h)';
      default:
        return 'Unavailable';
    }
  };

  // Pick 8 evenly spaced points from the next 24h forecast for a clean hourly strip
  const forecastSamples = air.hourlyForecast.filter((_, i) => i % 3 === 0).slice(0, 8);
  const maxForecastPm25 = Math.max(
    40,
    ...forecastSamples.map((pt) => pt.pm2_5 ?? 0)
  );

  return (
    <section
      aria-labelledby="current-air-heading"
      className="rounded-xl border border-[#D4E1E5] bg-white"
    >
      <h2 id="current-air-heading" className="sr-only">
        Current air quality in {air.locationName}
      </h2>
      {air.isDemoData && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-t-xl border-b border-[#E6C78B] bg-[#FFF8EB] px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5 text-sm text-[#7C4308]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong className="font-semibold">Simulated Demo Data Mode Active</strong> — Live
              fetch failed earlier. Values shown below are an example winter-smog snapshot, not live
              readings.
            </span>
          </div>
          <button
            type="button"
            onClick={onRetryLive}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D9A754] bg-white px-3 py-1.5 text-xs font-semibold text-[#7C4308] transition-colors hover:bg-[#FEF2D6] whitespace-nowrap shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry Live Data
          </button>
        </div>
      )}

      {errorMessage && air && !air.isDemoData && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6C78B] bg-[#FFF8EB] px-6 py-2.5 text-xs text-[#7C4308]"
        >
          <span>Refresh failed ({errorMessage}). Showing last fetched live reading.</span>
          <button
            type="button"
            onClick={onRetryLive}
            className="font-semibold underline underline-offset-2 hover:text-[#5C3105]"
          >
            Try again
          </button>
        </div>
      )}

      <div className="p-6 md:p-8">
        {/* Header row: Location + AQI Index Switcher + Refresh */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-[#3E5A60]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#0F2529]">
                <MapPin className="h-4 w-4 text-[#0D4A52]" aria-hidden="true" />
                {air.locationName}
                {city.state && !city.isCustomGeolocation ? `, ${city.state}` : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-xs tabular-nums text-[#4B656B]">
                {air.latitude.toFixed(2)}°N, {air.longitude.toFixed(2)}°E
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-xs font-medium text-[#0D4A52]">
                {air.isDemoData ? 'Simulated snapshot' : freshness.label}
              </span>
            </div>

            {/* Hero AQI Metric + Explicit Textual Severity Label */}
            <div className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-3">
              <div>
                <p className="text-xs font-semibold text-[#0D4A52]">
                  {selectedIndex === 'india_naqi'
                    ? cpcb.displayLabel
                    : `${INDEX_OPTIONS.find((i) => i.id === selectedIndex)?.label} (${
                        INDEX_OPTIONS.find((i) => i.id === selectedIndex)?.shortNote
                      })`}
                </p>
                <div className="mt-1 flex items-baseline gap-4">
                  <span
                    className="font-mono text-5xl font-semibold tracking-tight tabular-nums text-[#0F2529] sm:text-6xl"
                    aria-label={`AQI value ${activeValue ?? 'unavailable'}`}
                  >
                    {activeValue !== null ? activeValue : '—'}
                  </span>
                  <div className="pb-1">
                    <span
                      className={`inline-block rounded-md border px-2.5 py-1 text-sm font-semibold ${classification.surfaceClass} ${classification.textClass} ${classification.borderClass}`}
                    >
                      {classification.label}
                    </span>
                    <p className="mt-1 text-xs text-[#4B656B]">
                      Primary driver:{' '}
                      <strong className="font-medium text-[#0F2529]">{air.dominantPollutant}</strong>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Accessible severity bar */}
            <div className="mt-4 max-w-md">
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-[#EAF2F4]"
                role="progressbar"
                aria-label="AQI severity scale"
                aria-valuenow={activeValue !== null ? activeValue : undefined}
                aria-valuetext={
                  activeValue !== null
                    ? `${activeValue} out of ${selectedIndex === 'european_aqi' ? 120 : 500}, ${classification.label}`
                    : 'Air quality index unavailable'
                }
                aria-valuemin={0}
                aria-valuemax={selectedIndex === 'european_aqi' ? 120 : 500}
              >
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${classification.meterPercent}%`,
                    backgroundColor: classification.accentHex,
                  }}
                />
              </div>
              <p className="mt-2.5 text-sm leading-relaxed text-[#3E5A60]">
                {classification.shortGuidance}
              </p>
            </div>

            {/* Explicit CPCB-Method Indicative Disclaimer & Completeness Summary */}
            {selectedIndex === 'india_naqi' && (
              <div className="mt-4 max-w-2xl rounded-lg border border-[#D4E1E5] bg-[#F6FAFB] px-3.5 py-2.5 text-xs leading-relaxed text-[#3E5A60]">
                <p>
                  <strong className="font-semibold text-[#0F2529]">
                    Indicative estimate — not an official CPCB CAAQMS measurement:
                  </strong>{' '}
                  {cpcb.disclaimer}
                </p>
                {cpcb.insufficiencyReason && (
                  <p className="mt-1.5 font-medium text-[#853D06]">{cpcb.insufficiencyReason}</p>
                )}
                <p className="mt-1 font-mono text-[11px] tabular-nums text-[#4B656B]">
                  Valid CPCB pollutants: {cpcb.validPollutantCount}/{cpcb.totalOfficialPollutants} ·
                  Preceding 24h window:{' '}
                  {cpcb.averagingWindowStartIst && cpcb.averagingWindowEndIst
                    ? `${cpcb.averagingWindowStartIst} → ${cpcb.averagingWindowEndIst}`
                    : 'Incomplete historical window'}
                </p>
              </div>
            )}
          </div>

          {/* Interactive controls: Index selector + Refresh */}
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center lg:flex-col lg:items-end">
            <div
              role="group"
              aria-label="Select air quality index scale"
              className="flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-[#EAF2F4] p-1"
            >
              {INDEX_OPTIONS.map((opt) => {
                const active = selectedIndex === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectIndex(opt.id)}
                    className={`min-h-8 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-[#0F2529] shadow-xs'
                        : 'text-[#3E5A60] hover:text-[#0F2529]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onRetryLive}
              disabled={isLoading}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-[#D4E1E5] bg-white px-3.5 py-2 text-xs font-medium text-[#0F2529] transition-colors hover:bg-[#F3F7F8] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-[#0D4A52] ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isLoading ? 'Refreshing...' : 'Refresh Live Data'}
            </button>
          </div>
        </div>

        {/* All 8 CPCB Pollutants Grid: Averaged Value, Sub-Index, Instantaneous Reading, Provenance */}
        <div
          aria-labelledby="cpcb-pollutants-heading"
          className="mt-7 border-t border-[#E6EFF1] pt-6"
        >
          <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
            <h3 id="cpcb-pollutants-heading" className="text-sm font-semibold text-[#0F2529]">
              CPCB 8-Pollutant Breakdown (Averaged Sub-Indices & Data Status)
            </h3>
            <p className="text-xs text-[#4B656B]">
              24h mean for PM2.5, PM10, NO₂, SO₂, NH₃, Pb · 8h max rolling mean for CO (mg/m³), O₃
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-x-5 gap-y-5 sm:grid-cols-4">
            {cpcb.pollutants.map((p) => {
              const isUnavailable = p.status === 'unavailable' || p.status === 'insufficient_data';
              const decimals = p.id === 'co' || p.id === 'pb' ? 2 : 1;
              return (
                <div
                  key={p.id}
                  className={`min-w-0 rounded-lg border p-3 ${
                    isUnavailable
                      ? 'border-[#E6EFF1] bg-[#FAFDFD]'
                      : 'border-[#E1ECEF] bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-[#0F2529]">{p.name}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        p.status === 'modelled'
                          ? 'bg-[#E8F3F5] text-[#0D4A52]'
                          : p.status === 'estimated'
                            ? 'bg-[#FFF8EB] text-[#7C4308]'
                            : p.status === 'insufficient_data'
                              ? 'bg-[#FEF4E6] text-[#853D06]'
                              : 'bg-[#EEF3F5] text-[#486268]'
                      }`}
                    >
                      {statusBadgeText(p.status)}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-baseline gap-1">
                    <span className="font-mono text-xl font-semibold tabular-nums text-[#0F2529]">
                      {p.averagedValue !== null ? p.averagedValue.toFixed(decimals) : '—'}
                    </span>
                    <span className="font-mono text-[11px] text-[#4B656B]">{p.unit}</span>
                  </div>

                  <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                    <span className="text-[#3E5A60]">{p.averagingPeriodLabel}</span>
                    <span className="font-mono font-medium tabular-nums text-[#0D4A52]">
                      <abbr title="Sub-Index" className="no-underline">
                        SI
                      </abbr>
                      : {p.subIndex !== null ? p.subIndex : '—'}
                    </span>
                  </div>

                  {p.instantaneousValue !== null && (
                    <p className="mt-1 font-mono text-[10px] tabular-nums text-[#4B656B]">
                      Instantaneous: {p.instantaneousValue.toFixed(decimals)} {p.unit}
                    </p>
                  )}
                  <p className="mt-0.5 text-[10px] text-[#4B656B]">
                    {p.status === 'unavailable'
                      ? 'Unavailable in Open-Meteo CAMS'
                      : `${p.cpcbLimitReference} (${p.validHoursIn24hWindow}/24h)`}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* 24-Hour Live Forecast Strip (showing Lowest-Exposure & Peak Windows) */}
        {forecastSamples.length > 0 && (
          <div className="mt-7 border-t border-[#E6EFF1] pt-6">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
              <h3 className="text-sm font-semibold text-[#0F2529]">
                Next 24-Hour PM2.5 Trend (Live Forecast)
              </h3>
              {air.lowestExposureWindow && (
                <p className="text-xs text-[#0D4A52]">
                  Lowest window: <strong className="font-semibold">{air.lowestExposureWindow.startLabel}–{air.lowestExposureWindow.endLabel}</strong> (avg ~{air.lowestExposureWindow.avgPm25} µg/m³)
                </p>
              )}
            </div>

            <div
              className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-8"
              role="list"
              aria-label="Hourly PM2.5 forecast samples"
            >
              {forecastSamples.map((pt) => {
                const pm = pt.pm2_5 ?? 0;
                const barHeight = Math.max(14, Math.round((pm / maxForecastPm25) * 44));
                const isLowest =
                  air.lowestExposureWindow &&
                  (pt.hourLabelIst === air.lowestExposureWindow.startLabel ||
                    pt.hourLabelIst === air.lowestExposureWindow.endLabel);
                const accessibleReading =
                  pt.pm2_5 !== null
                    ? `${pt.hourLabelIst}: PM2.5 ${Math.round(pt.pm2_5)} micrograms per cubic metre${
                        isLowest ? ', lowest exposure window' : ''
                      }`
                    : `${pt.hourLabelIst}: PM2.5 unavailable`;
                return (
                  <div
                    key={pt.timeIso}
                    role="listitem"
                    aria-label={accessibleReading}
                    className={`flex flex-col items-center justify-end rounded-lg px-2 py-2.5 ${
                      isLowest ? 'bg-[#E6F4EF]' : 'bg-[#F6FAFB]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="font-mono text-xs font-medium tabular-nums text-[#0F2529]"
                    >
                      {pt.pm2_5 !== null ? Math.round(pt.pm2_5) : '—'}
                    </span>
                    <div aria-hidden="true" className="mt-1.5 flex h-11 items-end">
                      <div
                        className="w-3.5 rounded-t-sm"
                        style={{
                          height: `${barHeight}px`,
                          backgroundColor: isLowest
                            ? '#157A5E'
                            : pm > 120
                              ? '#B91C1C'
                              : pm > 60
                                ? '#C2410C'
                                : '#166570',
                        }}
                      />
                    </div>
                    <span
                      aria-hidden="true"
                      className="mt-1.5 font-mono text-[11px] tabular-nums text-[#4B656B]"
                    >
                      {pt.hourLabelIst.replace(' IST', '')}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Provenance Footer: Clean unboxed inline metadata */}
        <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[#E6EFF1] pt-4 text-xs text-[#4B656B]">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-[#0D4A52]" aria-hidden="true" />
            Reading time: <strong className="font-mono font-medium text-[#0F2529]">{air.measurementTimeIstLabel}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5 text-[#0D4A52]" aria-hidden="true" />
            Source: {air.source}
          </span>
        </div>
      </div>
    </section>
  );
}
