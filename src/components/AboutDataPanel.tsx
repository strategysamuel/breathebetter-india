export function AboutDataPanel() {
  return (
    <section
      id="about-data"
      aria-labelledby="about-data-heading"
      className="rounded-xl border border-[#D4E1E5] bg-white p-6 md:p-8"
    >
      <h2 id="about-data-heading" className="text-xl font-semibold text-[#0F2529]">
        About Data, Privacy & Methodology
      </h2>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <div className="space-y-2 border-t border-[#E6EFF1] pt-4">
          <h3 className="text-sm font-semibold text-[#0F2529]">Live Air-Quality Data Sources</h3>
          <p className="text-xs leading-relaxed text-[#3E5A60]">
            Outdoor PM2.5, PM10, nitrogen dioxide (NO₂), sulphur dioxide (SO₂), carbon monoxide
            (CO, converted from µg/m³ to mg/m³), ozone (O₃), US AQI, European AQI, preceding
            24-hour history, and next 24-hour forecasts are fetched live from the public{' '}
            <strong className="font-medium text-[#0F2529]">Open-Meteo Air Quality API</strong>{' '}
            (Copernicus Atmosphere Monitoring Service — CAMS global atmospheric models) in IST
            (Asia/Kolkata). Ammonia (NH₃) and Lead (Pb) are unavailable in CAMS Global over India
            and are shown explicitly as unavailable rather than substituted with zero. Modelled
            values are not official calibrated CPCB CAAQMS regulatory station readings.
          </p>
        </div>

        <div className="space-y-2 border-t border-[#E6EFF1] pt-4">
          <h3 className="text-sm font-semibold text-[#0F2529]">Privacy & Local-First Profile</h3>
          <p className="text-xs leading-relaxed text-[#3E5A60]">
            BreatheBetter India requires no accounts, logins, or database storage. Your household
            profile, sensitivities, and checklist selections stay strictly in your browser memory
            unless you explicitly click <em>Generate Gemini Briefing</em> or submit a question in
            the assistant box—at which point only validated city measurements and selected category
            flags (never names, addresses, or personal identifiers) are sent to our server-side
            Gemini endpoint.
          </p>
        </div>

        <div className="space-y-2 border-t border-[#E6EFF1] pt-4">
          <h3 className="text-sm font-semibold text-[#0F2529]">
            CPCB-Method AQI & Baseline-Aware Emissions
          </h3>
          <p className="text-xs leading-relaxed text-[#3E5A60]">
            The <em>Indicative CPCB-Method AQI Estimate — Modelled Data</em> implements all 8
            official CPCB NAQI breakpoint tables, 24-hour arithmetic means (PM2.5, PM10, NO₂, SO₂,
            NH₃, Pb), 24-hour max 8-hour rolling averages (CO, O₃), the official CPCB ≥16-hour data
            completeness rule on strictly historical hours (zero future leakage), and the ≥3-pollutant
            (including PM2.5 or PM10) aggregation rule. As an additional application-level
            conservative safeguard (not directly specified by CPCB), each evaluated 8-hour block
            requires 8/8 contiguous valid hours. Direct CO2 savings (excluding CH4 and N2O; not
            total CO2e) use consistent passenger-km units strictly relative to your baseline mode
            (solo car 0.17, two-wheeler 0.06, bus 0.04, Metro 0.03, carpool 0.17 ÷ riders,
            walk/cycle 0.00 kg CO2/pkm), prevent double-counting mutually exclusive commute shifts,
            and separate direct reductions, estimated avoided trips, and behavioural assumptions.
          </p>
        </div>

        <div className="space-y-2 border-t border-[#E6EFF1] pt-4">
          <h3 className="text-sm font-semibold text-[#0F2529]">
            Emergency & Health Disclaimer
          </h3>
          <p className="text-xs leading-relaxed text-[#3E5A60]">
            All briefings, timelines, and Q&A outputs are general environmental information—not
            medical advice, clinical diagnosis, or emergency triage. If anyone in your household
            experiences severe shortness of breath, persistent wheezing, chest pain, dizziness, or
            an asthma attack that does not respond to prescribed medication, seek qualified medical
            care immediately or call India emergency services at{' '}
            <strong className="font-mono font-semibold text-[#0F2529]">112</strong> or ambulance{' '}
            <strong className="font-mono font-semibold text-[#0F2529]">108</strong>.
          </p>
        </div>
      </div>
    </section>
  );
}
