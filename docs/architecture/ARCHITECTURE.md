# Architecture overview

BreatheBetter India is a React/TypeScript frontend served by a Node.js/Express application. The backend integrates external air-quality data and server-side Google Gemini functionality.

## Main areas

- `src/`: frontend components, data, calculation and presentation logic.
- `server.ts`: Express application, API routes and server lifecycle.
- `server/`: configuration, AI context, Gemini schema handling, Open-Meteo cache, security store, session and related backend modules.
- `server/__tests__/`, `src/**/__tests__/` and `server.test.ts`: automated tests.
- `docs/`: maintained architecture, scientific, deployment, security and production documentation.

## External services

- Open-Meteo provides modelled air-quality data.
- Google Gemini provides server-side generative AI functionality.
- Redis is used for distributed security and request controls when configured.

## Trust boundaries

API credentials must remain server-side. Treat external data and user input as untrusted. Validate inputs and model outputs, enforce request and budget controls, and avoid presenting modelled AQI estimates as official regulatory station measurements.

See the deployment and security guides for environment-specific configuration. This document is a high-level map; source code and tests remain authoritative for implementation details.
