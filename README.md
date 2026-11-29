# BreatheBetter India

An accessible, responsive Urban Air Quality Assistant for families and communities facing winter smog across Indian cities. It turns **live modelled** outdoor air-quality data into transparent personal risk assessments, low-emission daily routines, evidence-based indoor air protection, and tailored household guidance.

## Features

- **Live Modelled Air Quality via Open-Meteo CAMS (No Hardcoded AQI)**: Fetches the preceding 24-hour historical window (`past_days=1`) and next-48h hourly forecast for PM2.5, PM10, NO₂, SO₂, CO, O₃, NH₃, US AQI, and European AQI across 10 Indian cities (Delhi, Lucknow, Patna, Jaipur, Mumbai, Kolkata, Bengaluru, Hyderabad, Chennai, Pune) plus optional browser geolocation with explicit permission disclosure and manual fallback. All timestamps are aligned to IST (`Asia/Kolkata`).
- **CPCB-Method AQI Calculation & Data Provenance**: Computes an **Indicative CPCB-Method AQI Estimate — Modelled Data** using all 8 official India CPCB NAQI breakpoint tables (`PM2.5`, `PM10`, `NO2`, `SO2`, `CO`, `O3`, `NH3`, `Pb`), CPCB averaging periods, and official completeness criteria—while clearly distinguishing modelled Open-Meteo/CAMS values from official calibrated CPCB CAAQMS regulatory station readings.
- **Honest Failure Handling & Post-Failure Demo Mode**: Never fabricates live readings when network calls fail or when historical hours are insufficient. Shows clear error + retry controls, offering an explicitly labelled simulated winter-smog snapshot only after a failed fetch.
- **Personalised Risk & 5-Slot Daily Plan**: Maps live hourly pollution windows and household sensitivities into a transparent 0–100 risk score and five actionable daily phases (Morning, Commute, Daytime, Evening, Bedtime), detailing action, mechanism, personal exposure impact, and low-emission community impact.
- **Indoor Air & Household Guidance**: Practical ventilation timing, HEPA placement, wet cleaning, kitchen exhaust guidance, interactive low-cost checklist, an explicit distinction between proven particulate controls and houseplants, and tailored cards for children, seniors, and commuters.
- **Baseline-Aware Low-Emission CO2 Impact Calculator**: Estimates **direct CO2 emissions** (`kg CO2/km`, `kg CO2/pkm`, `kg CO2/day` — **not** total CO2e; CH4 and N2O are excluded), separates **Direct CO2 Reductions**, **Estimated Avoided CO2**, and **Internal Behavioural Assumptions**, distinguishes all 5 calculation states (*Actual zero emissions*, *Zero calculated savings*, *Missing input*, *Invalid input*, *Calculation unavailable*), prevents double-counting mutually exclusive commute shifts, and scales carpooling dynamically by rider occupancy.
- **Server-Side Gemini Integration with Local Fallback**: Generates a concise briefing, 3-step priority plan, and answers to a constrained plain-text Q&A box using server-side `@google/genai` (`gemini-4-hydrogen` with automatic failover to `gemini-3.1-flash-lite`), citing exact IST timestamps with prompt-injection resistance and a deterministic local rule-based fallback if Gemini is unavailable.

---

## CPCB-Method AQI Methodology & Data Limitations

- **Authoritative Reference**: Central Pollution Control Board (CPCB) & Indian Institute of Technology (IIT) Kanpur, *National Air Quality Index* (Report CUPS/82/2014-15, October 2014), Table 2.5 (`https://cpcb.nic.in/`).
- **Official CPCB Requirements Implemented**:
  - **8 Official Pollutants & Breakpoint Tables**: `PM2.5` (µg/m³), `PM10` (µg/m³), `NO₂` (µg/m³), `SO₂` (µg/m³), `CO` (mg/m³), `O₃` (µg/m³), `NH₃` (µg/m³), and `Pb` (µg/m³) with continuous piecewise linear sub-index interpolation and Severe (> Very Poor upper breakpoint) continuation capped at `500`.
  - **Official Averaging Periods**:
    - 24-hour arithmetic mean for `PM2.5`, `PM10`, `NO₂`, `SO₂`, `NH₃`, and `Pb`.
    - Maximum 8-hour rolling average within the preceding 24 hours for `CO` (converted from Open-Meteo `µg/m³` to CPCB `mg/m³` via `CO_mg_m3 = CO_ug_m3 / 1000`) and `O₃`.
  - **Official Time-Adequacy Rule**: Minimum **16 valid hourly observations** in the preceding 24-hour window to compute a pollutant sub-index.
  - **Official Overall AQI Aggregation Rule**: Minimum **3 valid pollutant sub-indices**, at least **one of which must be `PM2.5` or `PM10`**. Overall AQI equals `max(valid sub-indices)`. When unmet, overall AQI is returned as `Unavailable` (`null`) while valid individual pollutant sub-indices remain visible.
- **Additional Application-Level Conservative Safeguards (Not Directly Specified by CPCB)**:
  - **Timestamp-Preserving Historical Windowing (Zero Future Leakage & No Gap Compaction)**: `extractPreceding24HourWindow()` selects strictly `(current.time - 24h, current.time]` in `Asia/Kolkata` (IST) and preserves full `{ index, timestampIso, epochMs }` bindings for every matched observation rather than slicing raw indices or compacting away missing hours. Future forecast hours (`t > current.time`) are strictly excluded, and single future forecast hours never display fabricated 24-hour CPCB NAQI values (`india_naqi: null`).
  - **Strict 60-Minute Hourly Timestamp Continuity for 8-Hour Rolling Blocks (`CO` and `O₃`)**: Within the preceding 24-hour window (after satisfying the official CPCB ≥ 16 distinct valid hours rule), each candidate 8-hour rolling block evaluated by `computeMax8HourRollingAverage()` must contain **8/8 valid observations** where every adjacent pair is separated by **exactly 60 minutes (`3,600,000 ms`)** and **no timestamp in the block is duplicated anywhere in the window** (including at block boundaries or across ISO offset formatting variants). Any candidate 8-hour block containing a missing hour, duplicate timestamp, irregular interval (e.g., 30-, 45-, 59-, 61-, or 90-minute spacing), or `null`/invalid reading is strictly rejected rather than compacted or interpolated. This is an application-level conservative data-quality policy, not a directly specified CPCB rule.
  - **Duplicate-Timestamp & Sub-Hourly Inflation Protection (24-Hour & 8-Hour Completeness)**: `compute24HourAverage()` and `computeMax8HourRollingAverage()` deduplicate exact duplicate timestamps and bucket valid readings by distinct IST clock hour so duplicate rows or sub-hourly bursts (e.g., 30-minute samples spanning fewer than 16 clock hours) can never inflate the official 16-valid-hour requirement or overweight a duplicated hour in 24-hour means. Exact duplicate timestamps carrying conflicting values (including valid vs. `null`) are excluded as ambiguous.
  - **No Zero-Substitution**: Missing, `null`, or excluded ambiguous readings are omitted from arithmetic denominators and never substituted with `0`.
- **Modelled vs. Official Regulatory Station Data**:
  - Open-Meteo serves CAMS Global atmospheric model outputs (~40 km resolution), **not** calibrated CPCB CAAQMS regulatory ground monitors. The UI always labels values **`Indicative CPCB-Method AQI Estimate — Modelled Data`**.
  - `NH₃` is currently `null`/unavailable over India in CAMS Global, and `Pb` (Lead) is not provided by Open-Meteo; both are explicitly displayed as `Unavailable` and never zero-filled.

---

## Direct CO2 Emissions Calculation Traceability & Methodology

> **Important Greenhouse Gas Scope Disclosure**: This calculator estimates **direct carbon dioxide (CO2) emissions** in `kg CO2/km`, `kg CO2/pkm`, and `kg CO2/day`. It does **not** calculate full CO2-equivalent (`CO2e`) greenhouse gas inventories because methane (`CH4`), nitrous oxide (`N2O`), and GWP weighting are not included.

### 1. Explicit Mathematical Formulas & 5-State Input Validation

All commute mode comparisons evaluate distance in `km/day` multiplied by emission intensity in `kg CO2/passenger-km` (`kg CO2/pkm`), yielding `kg CO2/day`.

**Explicit 5-State Model (Never Fabricates `0` for Missing or Invalid Inputs)**:
1. `Actual zero emissions` (`baselineStatus: 'zero_emissions'`, `baselineFactorKgPerKm = 0`, `baselineDailyCo2Kg = 0`): Applied strictly to `walk_cycle`, `work_from_home`, or a valid `mixed_mode` whose legs are 100% `walk_cycle`.
2. `Zero calculated savings` (`calculationStatus: 'zero_savings'`, `dailyCo2KgSaved = 0`): Valid baseline and target where target emissions are `>=` baseline emissions (e.g., Metro→Metro, Metro→Bus, Bus→Bus, carpool target occupancy `<=` baseline occupancy, or explicit `0 km` journey).
3. `Missing input` (`missing_input`, numeric result = `null`): Essential input omitted (e.g., commute distance/duration omitted, baseline carpool occupancy omitted, or target carpool occupancy omitted).
4. `Invalid input` (`invalid_input`, numeric result = `null`): Out-of-range or malformed input (e.g., negative/`NaN`/`>250 km` distance, occupancy not an integer in `2..8`, empty or non-positive/non-finite mixed-mode legs).
5. `Calculation unavailable` (`calculation_unavailable`, numeric result = `null`): Any dependent calculation whose baseline inputs are unavailable.

#### (a) Daily Round-Trip Distance (`D_rt`, in `km/day`)
```text
If baseline mode == 'work_from_home':
    D_rt = 0  (distanceBasis = 'zero_distance', baselineStatus = 'zero_emissions')
Else if explicit one-way distance d_km is provided (d_km !== null and d_km !== undefined):
    If not finite(d_km) OR d_km < 0 OR d_km > 250:
        D_rt = null  (distanceBasis = 'invalid_input')
    Else if d_km == 0:
        D_rt = 0     (distanceBasis = 'zero_distance')
    Else:
        d_one_way = round_1dp(d_km)
        D_rt      = round_1dp(2 * d_one_way)     (distanceBasis = 'explicit_km')
Else (explicit distance omitted -> duration fallback):
    If duration t_min is null, undefined, or 0:
        D_rt = null  (distanceBasis = 'missing_input')
    Else if not finite(t_min) OR t_min < 0 OR t_min > 300:
        D_rt = null  (distanceBasis = 'invalid_input')
    Else:
        d_one_way = round_1dp(t_min * 0.35)      // 0.35 km/min (~21 km/h fallback urban speed)
        D_rt      = round_1dp(2 * d_one_way)     (distanceBasis = 'estimated_from_duration')
```

#### (b) Baseline Daily Commute Emissions (`E_base`, in `kg CO2/day`)
```text
f_base (kg CO2/pkm) =
    solo car ('car'):                  0.17 / 1       = 0.170
    two-wheeler ('two_wheeler'):       0.06 / 1       = 0.060
    carpool ('carpool_shared'):        0.17 / O_base  if O_base is integer in [2, 8]
                                       null           otherwise (missing_input or invalid_input — NEVER 0)
    city bus ('bus'):                  0.040
    metro rail ('metro'):              0.030
    legacy alias ('metro_bus'):        0.035
    mixed-mode ('mixed_mode'):         f_mixed        if legs valid (see (e))
                                       null           if legs empty/invalid (invalid_input — NEVER 0)
    walk / cycle ('walk_cycle'):       0.000          (baselineStatus = 'zero_emissions')
    work from home ('work_from_home'): 0.000          (baselineStatus = 'zero_emissions')

If f_base is null OR D_rt is null:
    E_base = null   (calculation unavailable — NEVER fabricated as 0)
Else:
    E_base = round_2dp(D_rt * f_base)
```

#### (c) Target Commute Emissions (`E_target`, in `kg CO2/day`)
```text
If E_base is null OR D_rt is null:
    E_target = null
Else:
    Shift to Metro ('shift_to_metro'):    E_target = round_2dp(D_rt * 0.030)
    Shift to City Bus ('shift_to_bus'):   E_target = round_2dp(D_rt * 0.040)
    Remote Work Day ('remote_work_day'):  E_target = 0.00
    Carpool Commute ('carpool_commute'):  E_target = round_2dp(max(0, E_base - Delta_E_carpool))
```

#### (d) Daily Commute Savings (`Delta_E_commute`, in `kg CO2/day`)
```text
If baselineStatus in {'missing_input', 'invalid_input', 'calculation_unavailable'}:
    applicable = false,  calculationStatus = baselineStatus,  Delta_E_commute = null
Else if baselineStatus == 'zero_emissions' OR D_rt == 0:
    applicable = false,  calculationStatus = 'zero_savings',  Delta_E_commute = 0.00
Else for shift to Metro or City Bus:
    If baseline mode == target mode OR f_base <= f_target:
        applicable = false,  calculationStatus = 'zero_savings',  Delta_E_commute = 0.00
    Else:
        applicable = true,   calculationStatus = 'applicable',    Delta_E_commute = round_2dp(D_rt * (f_base - f_target))
Else for Remote Work Day:
    applicable = (E_base > 0),  Delta_E_commute = E_base
```

#### (e) Mixed-Mode Weighted Emissions (`f_mixed`, in `kg CO2/pkm`)
```text
If mixedModeLegs === undefined:
    Use default legs: 35% two-wheeler (0.06) + 65% Metro (0.03) => f_mixed = 0.041 kg CO2/pkm
Else if mixedModeLegs is empty OR any leg has invalid mode or share <= 0 or non-finite share:
    baselineStatus = 'invalid_input',  f_mixed = null,  E_base = null
Else:
    S = sum_j(s_j)
    w_i = s_i / S                                        // Normalized distance shares (sum w_i = 1.0)
    f_mixed = round_3dp( sum_i(w_i * f_leg(mode_i)) )
    w_car         = sum_{mode_i == 'car'}(w_i)
    w_two_wheeler = sum_{mode_i == 'two_wheeler'}(w_i)
```

#### (f) Carpool Occupancy Adjustment (`Delta_E_carpool`, in `kg CO2/day`)
```text
If baselineStatus in {'missing_input', 'invalid_input', 'calculation_unavailable'}:
    calculationStatus = baselineStatus,  Delta_E_carpool = null
Else if baselineStatus == 'zero_emissions' OR D_rt == 0 OR w_car <= 0:
    calculationStatus = 'zero_savings',  Delta_E_carpool = 0.00
Else if targetCarpoolOccupancy is null or undefined:
    calculationStatus = 'missing_input', Delta_E_carpool = null
Else if targetCarpoolOccupancy is not a finite integer in [2, 8]:
    calculationStatus = 'invalid_input', Delta_E_carpool = null
Else if O_target <= O_base:
    calculationStatus = 'zero_savings',  Delta_E_carpool = 0.00
Else:
    D_car_rt = D_rt * w_car
    Delta_E_carpool = round_2dp( D_car_rt * ( (0.17 / O_base) - (0.17 / O_target) ) )
```

#### (g) Private-Vehicle Idling Emissions (`Delta_E_idle`, in `kg CO2/day`)
```text
If baseline unavailable AND (w_car > 0 OR w_two_wheeler > 0 OR invalid mixed-mode legs):
    calculationStatus = baselineStatus,  Delta_E_idle = null
Else if (w_car == 0 AND w_two_wheeler == 0) OR D_rt == 0:
    calculationStatus = 'zero_savings',  Delta_E_idle = 0.00
Else:
    O_base_car = O_base (1 for solo car/mixed-mode car leg; explicit occupancy for baseline carpool)
    r_idle (kg CO2/min) = w_car * (0.03 / O_base_car) + w_two_wheeler * 0.007
    Delta_E_idle = round_2dp( 15 * r_idle )              // 15 min/day internal idling assumption
```

#### (h) Estimated Avoided CO2 & Internal Behavioural Assumptions (`kg CO2/day`)
```text
1. Estimated Avoided CO2 ('combine_errands'):
    If f_base is null:
        calculationStatus = baselineStatus,  Delta_E_errand = null
    Else if f_base == 0 (walk/cycle, work from home):
        calculationStatus = 'zero_savings',  Delta_E_errand = 0.00
    Else:
        Delta_E_errand = round_2dp( 5.0 * f_base )       // 5.0 km/day internal errand round-trip assumption

2. Internal Behavioural Assumption ('consolidate_deliveries'):
    Delta_E_delivery = 0.35 kg CO2/day                   // Internal upstream parcel dispatch assumption
```

#### (i) Prevention of Double-Counting & Category Subtotals
```text
Let M = { shift_to_metro, shift_to_bus, carpool_commute, remote_work_day }
Let A = { opt in selected_options : opt.applicable == true AND opt.dailyCo2KgSaved !== null AND opt.dailyCo2KgSaved > 0 }

If |A intersect M| > 1:
    m_star  = argmax_{opt in (A intersect M)} (opt.dailyCo2KgSaved)
    A_dedup = (A \ M) union { m_star }                   // At most one daily commute replacement counted
Else:
    A_dedup = A

Subtotals (reported separately — unavailable/null options never summed):
    E_direct      = round_2dp( sum_{opt in A_dedup, category == 'direct_reduction'}       opt.dailyCo2KgSaved )
    E_avoided     = round_2dp( sum_{opt in A_dedup, category == 'estimated_avoided'}      opt.dailyCo2KgSaved )
    E_behavioural = round_2dp( sum_{opt in A_dedup, category == 'behavioural_assumption'} opt.dailyCo2KgSaved )

Combined totals:
    E_daily_total   = round_2dp( E_direct + E_avoided + E_behavioural )
    E_monthly_total = round_1dp( E_daily_total * 22 )    // 22 active commute days/month
```

---

### 2. Independent Emission Factor Provenance Audit (4-Tier Classification)

Every factor is classified independently into one of four categories:
1. **Directly published** — exact verbatim figure verified in an authoritative primary source.
2. **Mathematically derived from published values** — computed via explicit formula from published values.
3. **Representative application estimate** — adopted single fleet-representative figure informed by published ranges (not a verbatim single table entry).
4. **Internal behavioural assumption** — application-chosen behavioural or fallback parameter (not externally published).

| Factor | Value & Unit | Classification | Source Publication, Organisation & Year | Verified Table / Page & URL | Verification Status & Derivation / Calibration Notes |
| --- | --- | --- | --- | --- | --- |
| Solo car (`carKgCo2PerKm`) | `0.17 kg CO2/vkm` (`= 0.17 kg CO2/pkm` at 1 occupant) | **3. Representative application estimate** | *India Specific Road Transport Emission Factors*, India GHG Program (WRI India, CII, TERI), 2015 | Passenger-car matrices *(exact PDF page/table not directly opened; published sub-category values checked via web literature summaries)* · `https://indiaghgp.org/` · `https://shaktifoundation.in/` | Published Indian car factors span `~0.103` (<800 cc petrol), `~0.130–0.140` (<1400 cc petrol hatchback), `~0.142` (<1600 cc petrol sedan), up to `~0.186–0.248 kg CO2/vkm` (SUV/MUV). `0.17` is **not** a single published table cell; it is an adopted urban fleet midpoint across sedan/SUV segments. |
| Two-wheeler (`twoWheelerKgCo2PerKm`) | `0.06 kg CO2/vkm` (`= 0.06 kg CO2/pkm` at 1 rider) | **3. Representative application estimate** | *India Specific Road Transport Emission Factors*, India GHG Program (WRI India, CII, TERI), 2015 | Two-wheeler matrices *(exact PDF page/table not directly opened)* · `https://indiaghgp.org/` · `https://shaktifoundation.in/` | Published values span `~0.0290–0.0387` (<100–150 cc), `~0.0417–0.0458` (<200 cc), and `~0.0540–0.0597 kg CO2/vkm` (300–500 cc with uplift). `0.06` matches only the upper bracket (`0.0597`) and exceeds typical 110–150 cc scooters (`~0.035–0.040`). Left unchanged pending reviewer calibration decision. |
| City bus (`busKgCo2PerKm`) | `0.04 kg CO2/pkm` | **3. Representative application estimate** | *India Specific Road Transport Emission Factors*, India GHG Program (WRI India, CII, TERI), 2015 *(benchmark contrast only)* | Intracity Bus factor (`0.015161 kg CO2/pax-km`, SRTU non-AC weighted average; *exact PDF page not directly opened*) · `https://indiaghgp.org/` · `https://shaktifoundation.in/` | `0.04 kg CO2/pkm` is **not** directly published by India GHG Program (2015) (which publishes `0.015161` for high-occupancy non-AC SRTU buses). It is an adopted conservative estimate representing lower-occupancy / air-conditioned urban buses. |
| Metro rail (`metroKgCo2PerKm`) | `0.03 kg CO2/pkm` | **3. Representative application estimate** | *CO2 Baseline Database for the Indian Power Sector*, Central Electricity Authority (CEA), Ministry of Power, Govt. of India (v19/v20, 2023–2024) | Grid Emission Factor framework (`tCO2/MWh` = `kg CO2/kWh`) *(exact city-level Metro kWh/pkm report page not directly opened)* · `https://www.cea.nic.in/` | Order-of-magnitude benchmark (`~0.04 kWh/pkm × ~0.72 kg CO2/kWh ≈ 0.029 kg CO2/pkm`). Note: DMRC/TERI's `32.38 g CO2/pkm` (*CarbonLite*, `https://www.delhimetrorail.com/`) is a *net savings* figure vs. road vehicles, not Metro's gross factor. |
| Legacy Metro/Bus blend (`metroBusBlendKgCo2PerKm`) | `0.035 kg CO2/pkm` | **2. Mathematically derived** *(from two representative estimates)* | Arithmetic midpoint of `metroKgCo2PerKm` (`0.03`) and `busKgCo2PerKm` (`0.04`) | Legacy `metro_bus` alias only | `(0.03 + 0.04) / 2 = 0.035 kg CO2/pkm`. |
| Walk / Cycle (`walkCycleKgCo2PerKm`) | `0.00 kg CO2/pkm` | **1. Physical zero baseline** | Direct tailpipe combustion = `0` | — | Zero fuel combustion. |
| Car idling (`carIdlingKgCo2PerMin`) | `0.03 kg CO2/min` (`1.80 kg CO2/hr`) | **2. Mathematically derived from published values** *(with mid-AC fuel-rate selection)* | *2006 IPCC Guidelines for National Greenhouse Gas Inventories*, Vol. 2, Ch. 3, **Table 3.2.1** (IPCC, 2006) + CRRI/PCRA urban hot-idle studies | **IPCC 2006 Vol. 2, Ch. 3, Table 3.2.1** (Motor Gasoline default = `69,300 kg CO2/TJ`) · `https://www.ipcc-nggip.iges.or.jp/public/2006gl/vol2.html`; CRRI/PCRA hot-idle range (`0.60–1.0 L/hr`, exact CRRI report page not directly opened) | Calculation: `69,300 kg CO2/TJ × 44.3 TJ/Gg × ~0.745 kg/L ≈ 2.29–2.31 kg CO2/L`. Applying mid-AC urban car idle burn `~0.78 L/hr` (inside `0.60 L/hr` no-AC to `1.0 L/hr` AC-on range): `0.78 L/hr × 2.31 kg CO2/L = 1.80 kg CO2/hr ÷ 60 = 0.030 kg CO2/min`. |
| Two-wheeler idling (`twoWheelerIdlingKgCo2PerMin`) | `0.007 kg CO2/min` (`0.42 kg CO2/hr`) | **2. Mathematically derived from published values** | IPCC (2006) Vol. 2, Ch. 3, **Table 3.2.1** + CRRI/PCRA urban two-wheeler hot-idle studies | **IPCC 2006 Vol. 2, Ch. 3, Table 3.2.1** · `https://www.ipcc-nggip.iges.or.jp/public/2006gl/vol2.html`; CRRI/PCRA two-wheeler idle range (`0.14–0.20 L/hr`, exact CRRI report page not directly opened) | Calculation: `0.18 L/hr × 2.31 kg CO2/L = 0.416 kg CO2/hr ÷ 60 = 0.00693 → 0.007 kg CO2/min`. |
| Urban speed fallback (`avgUrbanSpeedKmPerMin`) | `0.35 km/min` (`21 km/h`) | **4. Internal behavioural / application assumption** | Not externally sourced | — | Fallback speed used only if explicit one-way `km` is omitted. |
| Avoided idling time (`idlingMinutesPerDay`) | `15 min/day` | **4. Internal behavioural assumption** | Not externally sourced | — | Assumed daily avoidable signal/gate idling for private motorized vehicles. |
| Local errand distance (`errandRoundTripKm`) | `5.0 km/day` | **4. Internal behavioural assumption** | Not externally sourced | — | Assumed single avoided local errand round trip (*Estimated Avoided CO2*). |
| Delivery consolidation (`deliveryConsolidationKgCo2PerDay`) | `0.35 kg CO2/day` | **4. Internal behavioural assumption** | Not externally sourced | — | Amortized upstream parcel dispatch assumption (*Behavioural Assumptions*). |
| Active monthly commute days (`activeDaysPerMonth`) | `22 days/month` | **4. Internal behavioural / calendar assumption** | Not externally sourced | — | Standard 5-day work/school month multiplier. |

---

## Test Coverage Scope (RC1 — Production Code Only, Test Files Excluded)

- **Automated unit, server integration, security & frontend accessibility tests**: **92 tests passing across 31 suites** (`src/lib/__tests__/airQuality.test.ts`, `src/lib/__tests__/cpcbAqi.test.ts`, `src/lib/__tests__/emissionsCalculator.test.ts`, `src/lib/__tests__/apiClient.test.ts`, `src/lib/__tests__/localFallback.test.ts`, `src/lib/__tests__/riskAndPlan.test.ts`, `src/components/__tests__/accessibility.test.tsx`, `server.test.ts`, and `server/__tests__/security.test.ts` — 21 dedicated security tests).
- **Production source coverage (strictly excluding test files via `--test-coverage-exclude="src/lib/__tests__/**" --test-coverage-exclude="src/components/__tests__/**" --test-coverage-exclude="server.test.ts" --test-coverage-exclude="server/__tests__/**"`)**:
  - `server.ts`: **82.63% lines** | 74.89% branches | 83.93% functions
  - `server/openMeteoCache.ts`: **99.15% lines** | 90.91% branches | 93.75% functions
  - `server/proxyTrust.ts`: **97.38% lines** | 71.03% branches | 100.00% functions
  - `server/config.ts`: **97.36% lines** | 40.00% branches | 75.00% functions
  - `server/geminiSchemas.ts`: **94.62% lines** | 66.67% branches | 100.00% functions
  - `server/aiContext.ts`: **85.42% lines** | 74.29% branches | 100.00% functions
  - `server/session.ts`: **78.79% lines** | 68.97% branches | 100.00% functions
  - `server/securityStore.ts`: **68.15% lines** | 89.71% branches | 55.81% functions *(Note: `RedisSecurityStore` Lua/ioredis execution paths require an external Redis server not provisioned in this local sandbox)*
  - `src/lib/aqi.ts`: **92.06% lines** | 84.03% branches | 100.00% functions
  - `src/lib/impactCalculator.ts`: **93.36% lines** | 90.98% branches | 92.31% functions
  - `src/lib/riskEngine.ts`: **96.61% lines** | 98.18% branches | 100.00% functions
  - `src/lib/planEngine.ts`: **97.87% lines** | 98.98% branches | 100.00% functions
  - `src/lib/apiClient.ts`: **93.89% lines** | 78.05% branches | 66.67% functions
  - `src/lib/localFallback.ts`: **91.61% lines** | 78.57% branches | 100.00% functions
  - `src/data/cities.ts`: **99.13% lines** | 100.00% branches | 100.00% functions
  - `src/App.tsx` & `src/components/*.tsx` (10 UI modules via SSR/accessibility render tests): **47.27%–100.00% lines** (`AboutDataPanel` 100.00%, `DailyPlanTimeline` 94.51%, `CurrentAirCard` 91.22%, `HouseholdCards` 85.47%, `IndoorAirSection` 79.91%, `PersonalisationPanel` 73.65%, `ImpactPanel` 73.01%, `AiBriefingPanel` 61.36%, `App` 54.10%, `ErrorBoundary` 47.27%).
  - **Aggregate across all 25 covered production modules**: **84.85% lines | 79.82% branches | 76.12% functions**.
- **Uncovered areas**:
  - `src/main.tsx` (browser DOM root mount entrypoint), interactive browser-only event handlers not exercised by SSR tests, and live external Redis server round-trips in `RedisSecurityStore`.

---

## Build, Security & Deployment Status (Release Candidate 1)

> **Current Acceptance Status**: **`IMPLEMENTATION COMPLETE — DEPLOYMENT CONFIGURATION PENDING`**
> Application-level P0, P1, and P2 security controls are implemented and verified by automated tests, but production deployment still requires operator-provisioned external Redis (`REDIS_URL`), production signing secret (`SESSION_SIGNING_SECRET`), environment-specific `TRUSTED_PROXY_IPS`, GCP/Gemini billing caps, and live staging verification (see `DEPLOYMENT_SECURITY_CONFIGURATION.md` and `PRODUCTION_READINESS_CHECKLIST.md`).

1. **Vite 8 Native Config & Production Bundle (`vite.config.ts`, `package.json`)**: `NODE_ENV=production vite build` compiles cleanly with Rolldown vendor code-splitting and **0 build warnings**.
2. **Strict Production CSP (`index.html`, `server.ts`)**: Removed the redundant inline `<script>` from `index.html` (already handled in `src/main.tsx`) so production HTML serves strict `script-src 'self'` with no `'unsafe-inline'` or `'unsafe-eval'`, configurable `CSP_REPORT_ONLY`, and `frame-ancestors 'none'` / `X-Frame-Options: DENY` by default in production.
3. **Production Container & Lifecycle (`Dockerfile`, `.dockerignore`, `server.ts`)**: Multi-stage Node 22 Alpine container running as non-root `node` user, explicit HTTP timeouts (`keepAliveTimeout=65s`, `headersTimeout=66s`, `requestTimeout=35s`), cached startup `dist/index.html` check, separate `/api/health` (liveness) and `/api/ready` (fail-closed readiness), and graceful `SIGTERM`/`SIGINT` draining closing HTTP sockets, Vite, and Redis cleanly.

---

## Architecture

- **Frontend (`src/`)**: React 19 + TypeScript + Tailwind CSS v4
  - `src/lib/aqi.ts`: Official 8-pollutant CPCB NAQI breakpoint engine, 24h/8h historical windowing, unit conversion, US/European AQI classifiers, IST formatting, and strict Open-Meteo validation.
  - `src/lib/riskEngine.ts`: Transparent vulnerability + pollutant + exposure risk engine with sum-exact `+24` sensitivity-cap disclosure, zero-minute commute guards, and truthful unavailable-AQI messaging.
  - `src/lib/planEngine.ts`: Five-slot daily plan generator grounded in live hourly forecast windows, incorporating `workSchoolTiming` schedules, safe zero-minute commute formatting, and unavailable-AQI handling.
  - `src/lib/impactCalculator.ts`: Baseline-aware, occupancy-dependent direct CO2 calculator with 5-state validation and double-counting protection.
  - `src/lib/apiClient.ts`: Server-proxy client with strictly in-memory anonymous Bearer session token acquisition (`POST /api/session`), automatic 1x refresh on `401 SESSION_EXPIRED`, and authoritative location/profile-only AI payloads (never sends client-computed air/risk data as authoritative).
  - `src/lib/localFallback.ts`: Deterministic local briefing & constrained Q&A fallback.
  - `src/data/cities.ts`: Indian city catalog, evaluator presets, and NaN/antipode-safe haversine nearest-city helper.
  - `src/components/`: Modular accessible components (`CurrentAirCard`, `PersonalisationPanel`, `AiBriefingPanel`, `DailyPlanTimeline`, `IndoorAirSection`, `HouseholdCards`, `ImpactPanel`, `AboutDataPanel`, `ErrorBoundary`) meeting WCAG 2.1 AA contrast and keyboard/landmark accessibility.
- **Backend (`server.ts` & `server/*.ts`)**: Hardened Express server on port `3000` (native Node 22 TypeScript compatible)
  - `server/config.ts`: Validated environment-driven security, proxy, Redis, rate-limit, budget, CSP, cache, and lifecycle configuration (fails closed in production when secrets or Redis are absent).
  - `server/proxyTrust.ts`: CIDR-verified right-to-left proxy chain resolution (`PROXY_TRUST_MODE=direct|trusted_proxies`, `TRUSTED_PROXY_IPS`) defeating spoofed `X-Forwarded-For` / `Forwarded` / `X-Forwarded-Proto` headers, plus HMAC-SHA256 privacy-preserving IP key hashing.
  - `server/securityStore.ts`: Distributed Redis Lua-script store (`ioredis`) for atomic rate limiting, duplicate-request cooldown, leased concurrency slots, and daily/monthly AI spending budget reservation + usage reconciliation; strict production fail-closed `UnavailableSecurityStore` (never silently falls back to memory in production); non-FIFO-evicting local dev/test atomic store.
  - `server/session.ts`: Short-lived HMAC-SHA256 signed anonymous session tokens bound to client IP hash (`POST /api/session`, `crypto.timingSafeEqual`).
  - `server/openMeteoCache.ts`: Bounded LRU + TTL server-side Open-Meteo cache with single-flight stampede protection and error non-caching.
  - `server/aiContext.ts`: Rejects client-supplied `air`/`risk` fields (`400 UNTRUSTED_CLIENT_CONTEXT`) and reconstructs authoritative air quality (from cached Open-Meteo or server demo snapshot) + server-computed `calculatePersonalRisk()` before invoking Gemini.
  - `server/geminiSchemas.ts`: Structured JSON `responseSchema` enforcement, strict runtime schema validation, HTML/script stripping, and `usageMetadata` token reconciliation with conservative fallback.
  - **Endpoints**: `GET /api/health`, `GET /api/ready`, `POST /api/session`, `GET /api/air-quality`, `POST /api/ai/briefing`, `POST /api/ai/ask`.

## Setup & Commands

1. Install dependencies: `npm install`
2. Configure environment variables (see `.env.example` and `DEPLOYMENT_SECURITY_CONFIGURATION.md`)
3. Development server (port 3000): `npm run dev`
4. Production build: `npm run build`
5. Production start (Node >= 22.18): `npm start`
6. Type-check: `npm run lint`
7. Complete test suite: `npm test`
8. Dedicated security suite: `npm run test:security`

## Privacy & Medical Disclaimer

- Household profiles stay strictly in browser memory unless the user explicitly clicks **Generate Gemini Briefing** or submits a question. Anonymous signed session tokens are held strictly in JavaScript memory (never written to `localStorage` or `sessionStorage`), and client IP addresses are HMAC-hashed before use in security-store keys.
- All outputs are general environmental information, not medical advice or clinical diagnosis. Seek qualified medical care or call India emergency services (`112` / `108`) for acute breathing or cardiac symptoms.
