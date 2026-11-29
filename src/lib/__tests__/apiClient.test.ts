import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchLiveAirQuality,
  requestConstrainedAnswer,
  requestPersonalizedBriefing,
  resetInMemoryAiSession,
} from '../apiClient.ts';
import { buildExplicitDemoAirQuality } from '../aqi.ts';
import { EVALUATOR_PRESETS, findCityById } from '../../data/cities.ts';
import { calculatePersonalRisk } from '../riskEngine.ts';

function buildOpenMeteoPayload() {
  const times: string[] = [];
  const pm25: number[] = [];
  const pm10: number[] = [];
  const no2: number[] = [];
  const so2: number[] = [];
  const co: number[] = [];
  const o3: number[] = [];
  const usAqi: number[] = [];
  const euAqi: number[] = [];

  for (let i = 0; i < 48; i++) {
    const dt = new Date(Date.UTC(2026, 10, 14, 12, 0, 0) + i * 3600_000);
    const iso = dt.toISOString().slice(0, 16);
    times.push(iso);
    pm25.push(80 + (i % 10));
    pm10.push(140 + (i % 15));
    no2.push(35);
    so2.push(18);
    co.push(900);
    o3.push(42);
    usAqi.push(155);
    euAqi.push(68);
  }

  return {
    latitude: 28.6139,
    longitude: 77.209,
    current: {
      time: times[23],
      pm2_5: 85,
      pm10: 145,
      nitrogen_dioxide: 35,
      sulphur_dioxide: 18,
      carbon_monoxide: 900,
      ozone: 42,
      us_aqi: 155,
      european_aqi: 68,
    },
    hourly: {
      time: times,
      pm2_5: pm25,
      pm10,
      nitrogen_dioxide: no2,
      sulphur_dioxide: so2,
      carbon_monoxide: co,
      ozone: o3,
      us_aqi: usAqi,
      european_aqi: euAqi,
    },
  };
}

async function withMockedFetch<T>(
  mockFn: typeof globalThis.fetch,
  run: () => Promise<T>
): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = mockFn;
  try {
    return await run();
  } finally {
    globalThis.fetch = original;
  }
}

function sessionResponse(token = 'mock-session-token-v1') {
  return new Response(
    JSON.stringify({
      token,
      expiresAt: new Date(Date.now() + 1_800_000).toISOString(),
      ttlSeconds: 1800,
    }),
    { status: 201, headers: { 'Content-Type': 'application/json' } }
  );
}

describe('Client API Wrapper (src/lib/apiClient.ts)', () => {
  const delhi = findCityById('delhi');
  const demoAir = buildExplicitDemoAirQuality(delhi.name, delhi.latitude, delhi.longitude);
  const profile = EVALUATOR_PRESETS[0].profile;
  const risk = calculatePersonalRisk(demoAir, profile, 'india_naqi');

  beforeEach(() => {
    resetInMemoryAiSession();
  });

  it('returns validated live air-quality payload directly from /api/air-quality proxy', async () => {
    const urls: string[] = [];
    const result = await withMockedFetch(
      (async (input: RequestInfo | URL) => {
        urls.push(String(input));
        return new Response(JSON.stringify(demoAir), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof globalThis.fetch,
      () => fetchLiveAirQuality(delhi)
    );

    assert.equal(urls.length, 1);
    assert.ok(urls[0].startsWith('/api/air-quality?'));
    assert.equal(result.locationName, demoAir.locationName);
    assert.equal(result.indices.india_naqi, demoAir.indices.india_naqi);
  });

  it('respects server 400/429/502/504 responses and does NOT bypass to direct Open-Meteo', async () => {
    for (const status of [400, 429, 502, 504]) {
      const urls: string[] = [];
      await assert.rejects(
        () =>
          withMockedFetch(
            (async (input: RequestInfo | URL) => {
              urls.push(String(input));
              return new Response(
                JSON.stringify({ error: 'BLOCKED', message: `Proxy status ${status}` }),
                { status, headers: { 'Content-Type': 'application/json' } }
              );
            }) as typeof globalThis.fetch,
            () => fetchLiveAirQuality(delhi)
          ),
        (err: unknown) => {
          assert.ok(err instanceof Error);
          assert.equal(err.name, 'ProxyHttpError');
          assert.match(err.message, new RegExp(`Proxy status ${status}`));
          return true;
        }
      );
      assert.equal(urls.length, 1, `HTTP ${status} must not trigger direct Open-Meteo fallback`);
    }
  });

  it('falls back to direct Open-Meteo HTTPS fetch when /api/air-quality returns 404 or is unreachable', async () => {
    const omPayload = buildOpenMeteoPayload();

    const urls404: string[] = [];
    const res404 = await withMockedFetch(
      (async (input: RequestInfo | URL) => {
        const url = String(input);
        urls404.push(url);
        if (url.startsWith('/api/air-quality')) {
          return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
        }
        return new Response(JSON.stringify(omPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof globalThis.fetch,
      () => fetchLiveAirQuality(delhi)
    );
    assert.equal(urls404.length, 2);
    assert.ok(urls404[1].startsWith('https://air-quality-api.open-meteo.com/v1/air-quality?'));
    assert.equal(res404.locationName, delhi.name);
    assert.equal(res404.isDemoData, false);

    await assert.rejects(
      () =>
        withMockedFetch(
          (async (input: RequestInfo | URL) => {
            const url = String(input);
            if (url.startsWith('/api/air-quality')) {
              throw new TypeError('fetch failed');
            }
            return new Response('upstream down', { status: 503 });
          }) as typeof globalThis.fetch,
          () => fetchLiveAirQuality(delhi)
        ),
      /Open-Meteo Air Quality API returned HTTP 503/
    );
  });

  it('acquires in-memory anonymous session token, sends only location/profile (no client air/risk), and refreshes once on 401 SESSION_EXPIRED', async () => {
    const seenRequests: Array<{
      url: string;
      sessionHeader: string | null;
      auth: string | null;
      body?: Record<string, unknown>;
    }> = [];
    let sessionCount = 0;
    let briefingCalls = 0;

    const okPayload = {
      source: 'gemini',
      model: 'gemini-3.1-flash-lite',
      requestId: 'req_brief_ok',
      briefing: 'Stay indoors this morning.',
      prioritySteps: ['Close windows', 'Run exhaust', 'Use Metro'],
      citedTimestampIst: demoAir.measurementTimeIstLabel,
      disclaimer: 'General guidance only.',
    };

    const result = await withMockedFetch(
      (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
        seenRequests.push({
          url,
          sessionHeader: headers.get('X-BB-Session'),
          auth: headers.get('Authorization'),
          body,
        });

        if (url === '/api/session') {
          sessionCount += 1;
          return sessionResponse(`tok_${sessionCount}`);
        }
        briefingCalls += 1;
        if (briefingCalls === 1) {
          return new Response(
            JSON.stringify({ error: 'SESSION_EXPIRED', message: 'Expired session.' }),
            { status: 401, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify(okPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof globalThis.fetch,
      () => requestPersonalizedBriefing(demoAir, profile, risk, 'india_naqi')
    );

    assert.equal(result.source, 'gemini');
    assert.equal(result.requestId, 'req_brief_ok');
    assert.equal(sessionCount, 2);
    assert.equal(briefingCalls, 2);

    const aiCalls = seenRequests.filter((r) => r.url === '/api/ai/briefing');
    assert.equal(aiCalls[0].sessionHeader, 'tok_1');
    assert.equal(aiCalls[1].sessionHeader, 'tok_2');
    // Must not use Authorization header so Cloud Run IAM / AI Studio proxies do not reject with 403
    assert.equal(aiCalls[0].auth, null);
    assert.equal(aiCalls[1].auth, null);
    // Verify client does NOT send untrusted air or risk fields
    assert.equal(aiCalls[0].body?.air, undefined);
    assert.equal(aiCalls[0].body?.risk, undefined);
    assert.equal(aiCalls[0].body?.isDemoData, true);
  });

  it('handles Gemini briefing structured HTTP errors, nested JSON errors, and AbortError timeouts', async () => {
    const nestedErrResult = await withMockedFetch(
      (async (input: RequestInfo | URL) => {
        if (String(input) === '/api/session') return sessionResponse();
        return new Response(
          JSON.stringify({
            requestId: 'req_nested',
            retryable: true,
            message: JSON.stringify({ error: { message: 'Upstream quota temporarily busy' } }),
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof globalThis.fetch,
      () => requestPersonalizedBriefing(demoAir, profile, risk, 'india_naqi')
    );
    assert.equal(nestedErrResult.source, 'local_fallback');
    assert.equal(nestedErrResult.requestId, 'req_nested');
    assert.equal(nestedErrResult.retryable, true);
    assert.equal(nestedErrResult.fallbackReason, 'Upstream quota temporarily busy');

    const timeoutResult = await withMockedFetch(
      (async (input: RequestInfo | URL) => {
        if (String(input) === '/api/session') return sessionResponse();
        const err = new Error('aborted');
        err.name = 'AbortError';
        throw err;
      }) as typeof globalThis.fetch,
      () => requestPersonalizedBriefing(demoAir, profile, risk, 'india_naqi')
    );
    assert.equal(timeoutResult.source, 'local_fallback');
    assert.match(timeoutResult.fallbackReason ?? '', /timed out after 28 seconds/i);
  });

  it('handles constrained Q&A Gemini success, server errors, and network failures gracefully', async () => {
    const okQa = await withMockedFetch(
      (async (input: RequestInfo | URL) => {
        if (String(input) === '/api/session') return sessionResponse();
        return new Response(
          JSON.stringify({
            source: 'gemini',
            model: 'gemini-3.1-flash-lite',
            requestId: 'req_qa_ok',
            answer: 'Ventilate briefly between 13:00 and 15:00 IST.',
            citedTimestampIst: demoAir.measurementTimeIstLabel,
            disclaimer: 'General guidance only.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as typeof globalThis.fetch,
      () => requestConstrainedAnswer('When can I open windows?', demoAir, profile, risk, 'india_naqi')
    );
    assert.equal(okQa.source, 'gemini');
    assert.equal(okQa.requestId, 'req_qa_ok');

    resetInMemoryAiSession();
    const failQa = await withMockedFetch(
      (async () => {
        throw new Error('offline');
      }) as typeof globalThis.fetch,
      () => requestConstrainedAnswer('Do indoor plants help?', demoAir, profile, risk, 'india_naqi')
    );
    assert.equal(failQa.source, 'local_fallback');
    assert.equal(failQa.retryable, true);
    assert.match(failQa.answer, /HEPA filtration/i);
    assert.match(failQa.fallbackReason ?? '', /Unable to reach/i);
  });

  it('never displays misleading "HTTP 200" errors when a 200 response returns HTML or incomplete JSON', async () => {
    const html200 = await withMockedFetch(
      (async (input: RequestInfo | URL) => {
        if (String(input) === '/api/session') return sessionResponse();
        return new Response('<!doctype html><html><body>SPA</body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }) as typeof globalThis.fetch,
      () => requestPersonalizedBriefing(demoAir, profile, risk, 'india_naqi')
    );
    assert.equal(html200.source, 'local_fallback');
    assert.equal(html200.retryable, true);
    assert.doesNotMatch(html200.fallbackReason ?? '', /Gemini service returned HTTP 200\./);
    assert.match(html200.fallbackReason ?? '', /non-JSON response/i);

    const incomplete200 = await withMockedFetch(
      (async (input: RequestInfo | URL) => {
        if (String(input) === '/api/session') return sessionResponse();
        return new Response(JSON.stringify({ source: 'gemini', briefing: '' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }) as typeof globalThis.fetch,
      () => requestPersonalizedBriefing(demoAir, profile, risk, 'india_naqi')
    );
    assert.equal(incomplete200.source, 'local_fallback');
    assert.equal(incomplete200.retryable, true);
    assert.match(incomplete200.fallbackReason ?? '', /incomplete response payload/i);

    const qaHtml200 = await withMockedFetch(
      (async (input: RequestInfo | URL) => {
        if (String(input) === '/api/session') return sessionResponse();
        return new Response('<html>redirect</html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        });
      }) as typeof globalThis.fetch,
      () => requestConstrainedAnswer('When can I open windows?', demoAir, profile, risk, 'india_naqi')
    );
    assert.equal(qaHtml200.source, 'local_fallback');
    assert.match(qaHtml200.fallbackReason ?? '', /non-JSON response/i);
  });
});
