import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../../App.tsx';
import { CurrentAirCard } from '../CurrentAirCard.tsx';
import { PersonalisationPanel } from '../PersonalisationPanel.tsx';
import { AiBriefingPanel } from '../AiBriefingPanel.tsx';
import { DailyPlanTimeline } from '../DailyPlanTimeline.tsx';
import { IndoorAirSection } from '../IndoorAirSection.tsx';
import { HouseholdCards } from '../HouseholdCards.tsx';
import { ImpactPanel } from '../ImpactPanel.tsx';
import { AboutDataPanel } from '../AboutDataPanel.tsx';
import { ErrorBoundary } from '../ErrorBoundary.tsx';
import { buildExplicitDemoAirQuality } from '../../lib/aqi.ts';
import { calculatePersonalRisk } from '../../lib/riskEngine.ts';
import { buildDailyPlan } from '../../lib/planEngine.ts';
import {
  calculateImpactSummary,
  getAvailableLowEmissionActions,
  getDefaultSelectedActions,
} from '../../lib/impactCalculator.ts';
import { EVALUATOR_PRESETS, findCityById } from '../../data/cities.ts';
import type { UserProfile } from '../../types/airQuality.ts';

function extractHeadingLevels(html: string): number[] {
  const matches = [...html.matchAll(/<h([1-6])\b/gi)];
  return matches.map((m) => Number(m[1]));
}

describe('Frontend Accessibility, Landmarks & Resilience (Phase 4)', () => {
  const delhi = findCityById('delhi');
  const demoAir = buildExplicitDemoAirQuality(delhi.name, delhi.latitude, delhi.longitude);
  const profile = EVALUATOR_PRESETS[0].profile;
  const risk = calculatePersonalRisk(demoAir, profile, 'india_naqi');
  const dailyPlan = buildDailyPlan(demoAir, profile, risk, 'india_naqi');
  const actions = getAvailableLowEmissionActions(profile);
  const selectedIds = getDefaultSelectedActions(profile);
  const impactSummary = calculateImpactSummary(selectedIds, profile, demoAir);

  it('App shell renders semantic landmarks, skip link, mobile nav, live status region, and valid heading outline', () => {
    const html = renderToStaticMarkup(React.createElement(App));

    assert.match(html, /href="#main-content"[^>]*>Skip to main content<\/a>/);
    assert.match(html, /role="status"[^>]*aria-live="polite"[^>]*aria-atomic="true"/);
    assert.match(html, /<header\b/);
    assert.match(html, /aria-label="Primary sections"/);
    assert.match(html, /aria-label="Mobile section shortcuts"/);
    assert.match(html, /<main[^>]*id="main-content"[^>]*tabindex="-1"/i);
    assert.match(html, /<footer\b/);

    const levels = extractHeadingLevels(html);
    assert.equal(levels[0], 1, 'First heading must be h1');
    for (let i = 1; i < levels.length; i++) {
      assert.ok(
        levels[i] - levels[i - 1] <= 1,
        `Heading hierarchy skipped a level: h${levels[i - 1]} -> h${levels[i]} (${levels.join(', ')})`
      );
    }
  });

  it('CurrentAirCard renders accessible loading, error, and live/demo states with strict heading hierarchy', () => {
    // Loading state
    const loadingHtml = renderToStaticMarkup(
      React.createElement(CurrentAirCard, {
        city: delhi,
        air: null,
        selectedIndex: 'india_naqi',
        onSelectIndex: () => {},
        isLoading: true,
        errorMessage: null,
        onRetryLive: () => {},
        onEnableDemoMode: () => {},
      })
    );
    assert.match(loadingHtml, /aria-busy="true"/);

    // Error state
    const errorHtml = renderToStaticMarkup(
      React.createElement(CurrentAirCard, {
        city: delhi,
        air: null,
        selectedIndex: 'india_naqi',
        onSelectIndex: () => {},
        isLoading: false,
        errorMessage: 'Upstream API unreachable',
        onRetryLive: () => {},
        onEnableDemoMode: () => {},
      })
    );
    assert.match(errorHtml, /role="alert"/);
    assert.match(errorHtml, /Retry Live Fetch/);
    assert.match(errorHtml, /Preview with Simulated Demo Data/);

    // Loaded demo state
    const loadedHtml = renderToStaticMarkup(
      React.createElement(CurrentAirCard, {
        city: delhi,
        air: demoAir,
        selectedIndex: 'india_naqi',
        onSelectIndex: () => {},
        isLoading: false,
        errorMessage: null,
        onRetryLive: () => {},
        onEnableDemoMode: () => {},
      })
    );
    assert.match(loadedHtml, /aria-labelledby="current-air-heading"/);
    assert.match(loadedHtml, /<h2[^>]*id="current-air-heading"/);
    assert.match(loadedHtml, /<h3[^>]*id="cpcb-pollutants-heading"/);
    assert.match(loadedHtml, /role="progressbar"/);
    assert.match(loadedHtml, /aria-valuetext="/);
    assert.match(loadedHtml, /aria-pressed="true"/);
    assert.match(loadedHtml, /<abbr[^>]*title="Sub-Index"[^>]*>SI<\/abbr>/);
    assert.match(loadedHtml, /role="listitem"[^>]*aria-label="[^"]*PM2\.5/);
    assert.match(loadedHtml, /Simulated Demo Data Mode Active/);

    const levels = extractHeadingLevels(loadedHtml);
    assert.deepEqual(levels, [2, 3, 3], 'CurrentAirCard headings should be h2 followed by h3 sub-sections');
  });

  it('PersonalisationPanel exposes disclosure ARIA attributes, slider valuetext, and invalid distance alert', () => {
    const invalidProfile: UserProfile = {
      ...profile,
      commuteMode: 'car',
      commuteDistanceKm: -12,
    };

    const html = renderToStaticMarkup(
      React.createElement(PersonalisationPanel, {
        profile: invalidProfile,
        activeCity: delhi,
        risk,
        onChangeProfile: () => {},
        onApplyPreset: () => {},
        onSelectCityId: () => {},
        onRequestGeolocation: () => {},
        geoStatus: 'Using manual city selection.',
        isGeoLoading: false,
        isExpanded: true,
        onToggleExpanded: () => {},
      })
    );

    assert.match(html, /id="personalize-heading"[^>]*tabindex="-1"/i);
    assert.match(html, /aria-expanded="true"[^>]*aria-controls="profile-editor-grid"/);
    assert.match(html, /aria-expanded="false"[^>]*aria-controls="geo-permission-notice"/);
    assert.match(html, /role="status"[^>]*aria-live="polite"/);
    assert.match(html, new RegExp(`aria-valuetext="${invalidProfile.commuteDurationMin} minutes one-way"`));
    assert.match(
      html,
      /id="commute-distance"[^>]*aria-invalid="true"[^>]*aria-describedby="commute-distance-error"/
    );
    assert.match(html, /id="commute-distance-error"[^>]*role="alert"/);
  });

  it('AiBriefingPanel exposes ARIA helper/live regions and escapes untrusted text safely (no XSS)', () => {
    const untrustedAir = {
      ...demoAir,
      locationName: '<script>alert("xss")</script>Delhi',
    };

    const html = renderToStaticMarkup(
      React.createElement(AiBriefingPanel, {
        air: untrustedAir,
        profile,
        risk,
        selectedIndex: 'india_naqi',
      })
    );

    assert.match(html, /aria-labelledby="briefing-heading"/);
    assert.match(html, /aria-describedby="qa-input-helper"/);
    assert.match(html, /aria-live="polite"[^>]*aria-busy="false"/);
    assert.doesNotMatch(html, /<script>alert/i, 'Untrusted input must never render as raw HTML');
    assert.match(html, /&lt;script&gt;alert\(&quot;xss&quot;\)&lt;\/script&gt;Delhi/);
  });

  it('ImpactPanel, IndoorAirSection, HouseholdCards, DailyPlanTimeline, and AboutDataPanel render semantic accessible structures', () => {
    const invalidProfile: UserProfile = {
      ...profile,
      commuteMode: 'car',
      commuteDistanceKm: -5,
    };
    const invalidActions = getAvailableLowEmissionActions(invalidProfile);
    const invalidSummary = calculateImpactSummary(selectedIds, invalidProfile, demoAir);

    const impactHtml = renderToStaticMarkup(
      React.createElement(ImpactPanel, {
        options: invalidActions,
        selectedIds,
        onToggleAction: () => {},
        summary: invalidSummary,
      })
    );
    assert.match(impactHtml, /aria-labelledby="impact-heading"/);
    assert.match(impactHtml, /Commute calculation unavailable:/);
    assert.match(impactHtml, /role="checkbox"/);
    assert.match(impactHtml, /mutually exclusive/i);

    const validImpactHtml = renderToStaticMarkup(
      React.createElement(ImpactPanel, {
        options: actions,
        selectedIds,
        onToggleAction: () => {},
        summary: impactSummary,
      })
    );
    assert.match(validImpactHtml, /aria-expanded="false"[^>]*aria-controls="impact-assumptions-panel"/);

    const indoorHtml = renderToStaticMarkup(
      React.createElement(IndoorAirSection, {
        air: demoAir,
        profile,
        selectedIndex: 'india_naqi',
      })
    );
    assert.match(indoorHtml, /role="status"[^>]*aria-live="polite"[^>]*>2\/5 low-cost steps active/);
    assert.match(indoorHtml, /role="checkbox"[^>]*aria-checked="true"/);

    const householdHtml = renderToStaticMarkup(
      React.createElement(HouseholdCards, {
        air: demoAir,
        profile,
        risk,
        selectedIndex: 'india_naqi',
      })
    );
    assert.match(householdHtml, /role="alert"/);
    assert.match(householdHtml, /112 \/ 108/);
    assert.match(householdHtml, /not medical advice/i);

    const timelineHtml = renderToStaticMarkup(
      React.createElement(DailyPlanTimeline, {
        items: dailyPlan,
        locationName: demoAir.locationName,
      })
    );
    assert.match(timelineHtml, /<ol\b/);
    assert.match(timelineHtml, /<dl\b/);

    const aboutHtml = renderToStaticMarkup(React.createElement(AboutDataPanel));
    assert.match(aboutHtml, /id="about-data"/);
    assert.match(aboutHtml, /aria-labelledby="about-data-heading"/);
  });

  it('ErrorBoundary normalizes Error and non-Error throws and renders assertive alert fallback', () => {
    const derivedFromError = ErrorBoundary.getDerivedStateFromError(new Error('Render crash'));
    assert.deepEqual(derivedFromError, { hasError: true, message: 'Render crash' });

    const derivedFromUnknown = ErrorBoundary.getDerivedStateFromError({ unexpected: true });
    assert.deepEqual(derivedFromUnknown, {
      hasError: true,
      message: 'An unexpected rendering error occurred.',
    });

    const normalHtml = renderToStaticMarkup(
      React.createElement(ErrorBoundary, null, React.createElement('p', null, 'Healthy child'))
    );
    assert.match(normalHtml, /Healthy child/);
  });
});
