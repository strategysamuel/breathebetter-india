# BreatheBetter India

An accessible, responsive urban air-quality assistant for Indian households. The application combines modelled outdoor air-quality data, transparent AQI calculations and AI-assisted explanations to help users make informed daily decisions.

> **Data transparency:** Modelled Open-Meteo/CAMS values and the application's indicative CPCB-method AQI estimate are not official CPCB regulatory station measurements. The application must keep this distinction clear.

## Features

- Outdoor air-quality information for supported Indian cities and optional browser geolocation.
- Indicative CPCB-method AQI estimate, with separate US AQI and European AQI views.
- Pollutant-level information, historical context and forecast information where available.
- Personalised risk insights and a five-part daily action plan.
- Indoor air-quality and household guidance.
- Household-aware recommendations.
- Direct CO2 impact estimates for selected lower-emission travel choices.
- Server-side Gemini-powered briefings and constrained question answering, with controlled fallback behaviour.

## Technology

- React, TypeScript and Vite
- Node.js and Express
- Google Gemini via `@google/genai`
- Open-Meteo air-quality data
- Redis-backed security and request controls where configured
- Bun for dependency installation and scripts

## Run locally

Requirements: Node.js version `>=22.18.0` and Bun.

```bash
bun install --frozen-lockfile
cp .env.example .env
# Configure the required environment variables in .env
bun run dev
```

The development server is started by `tsx server.ts`. Review `.env.example` and the deployment documentation before configuring external services.

## Quality checks

```bash
bun run lint
bun run test
bun run test:security
bun run build
```

## Documentation

- [Architecture and application overview](docs/architecture/ARCHITECTURE.md)
- [AQI methodology and data limitations](docs/scientific/AQI_METHODOLOGY.md)
- [Deployment runbook](docs/deployment/DEPLOYMENT_RUNBOOK.md)
- [Cloud Run environment matrix](docs/deployment/CLOUD_RUN_ENVIRONMENT_MATRIX.md)
- [Secret Manager setup](docs/deployment/SECRET_MANAGER_SETUP.md)
- [Redis connectivity](docs/deployment/REDIS_CONNECTIVITY.md)
- [Deployment security configuration](docs/security/DEPLOYMENT_SECURITY_CONFIGURATION.md)
- [Security test evidence](docs/security/SECURITY_TEST_EVIDENCE.md)
- [Production readiness checklist](docs/production/PRODUCTION_READINESS_CHECKLIST.md)
- [Current production blockers](docs/production/PRODUCTION_BLOCKERS.md)
- [Post-deployment verification](docs/production/POST_DEPLOYMENT_VERIFICATION_CHECKLIST.md)
- [Historical audit reports](docs/archive/historical-audit-reports/)

## Production status

A public application deployment exists. Public availability does not by itself establish production readiness. Review the current production blockers, environment configuration, security evidence and post-deployment checklist before any production release decision.

## Data and health disclaimer

Air-quality information and recommendations are informational and should not replace official public-health advisories or professional medical advice. Modelled data may differ from observations at calibrated regulatory monitoring stations. Check the data source, timestamp, coverage and limitations shown in the application.

## License

See the repository's license file, if present.
