# AQI methodology and data limitations

The application presents modelled air-quality information and an **indicative CPCB-method AQI estimate**. It must not be described as an official CPCB station reading.

The implementation uses pollutant breakpoint and averaging-period logic documented in the source calculation modules. Review the calculation code and its tests before changing scientific assumptions.

## Required user-facing distinctions

- Open-Meteo/CAMS values are modelled data.
- Official CPCB CAAQMS readings are measurements from calibrated regulatory monitoring stations.
- CPCB-method indicative estimates, US AQI and European AQI are distinct representations and must not be treated as interchangeable.

## Validation expectations

Before a production release, verify pollutant units, averaging periods, data completeness, breakpoint boundaries, missing-data behaviour, timestamps and category labels against the applicable authoritative methodology. Retain reference test cases and independent review evidence.

Modelled data coverage, station calibration and forecast horizons can affect interpretation. Display source, timestamp and limitations clearly.
