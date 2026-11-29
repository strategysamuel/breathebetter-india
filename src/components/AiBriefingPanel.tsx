import { useState, useEffect, useRef } from 'react';
import { Send, RefreshCw, ShieldCheck } from 'lucide-react';
import type {
  AiBriefingResult,
  AiQuestionResult,
  AqiIndexType,
  NormalizedAirQuality,
  PersonalRiskAssessment,
  UserProfile,
} from '../types/airQuality.ts';
import { buildLocalFallbackBriefing } from '../lib/localFallback.ts';
import { requestConstrainedAnswer, requestPersonalizedBriefing } from '../lib/apiClient.ts';

interface AiBriefingPanelProps {
  air: NormalizedAirQuality;
  profile: UserProfile;
  risk: PersonalRiskAssessment;
  selectedIndex: AqiIndexType;
}

const SAMPLE_QUESTIONS = [
  'When is the safest time to air out my flat today?',
  'How should I manage my commute with lower exposure and emissions?',
  'What zero-cost kitchen steps cut indoor smoke tonight?',
  'Do indoor plants actually replace an air purifier during winter smog?',
];

export function AiBriefingPanel({
  air,
  profile,
  risk,
  selectedIndex,
}: AiBriefingPanelProps) {
  const [briefingResult, setBriefingResult] = useState<AiBriefingResult>(() =>
    buildLocalFallbackBriefing(air, profile, risk, selectedIndex)
  );
  const [hasRequestedGeminiBriefing, setHasRequestedGeminiBriefing] = useState(false);
  const [isBriefingLoading, setIsBriefingLoading] = useState(false);

  const [questionInput, setQuestionInput] = useState('');
  const [lastSubmittedQuestion, setLastSubmittedQuestion] = useState<string | null>(null);
  const [qaResult, setQaResult] = useState<AiQuestionResult | null>(null);
  const [isQaLoading, setIsQaLoading] = useState(false);
  const [qaValidationError, setQaValidationError] = useState<string | null>(null);

  const briefingSeqRef = useRef(0);
  const qaSeqRef = useRef(0);

  // Keep instant local summary synced whenever air/profile changes (preserving browser-only privacy until user explicitly clicks Gemini)
  useEffect(() => {
    briefingSeqRef.current += 1;
    qaSeqRef.current += 1;
    setBriefingResult(buildLocalFallbackBriefing(air, profile, risk, selectedIndex));
    setHasRequestedGeminiBriefing(false);
    setIsBriefingLoading(false);
    setIsQaLoading(false);
  }, [air, profile, risk, selectedIndex]);

  // Clear previous city's Q&A result when location or reading timestamp changes so stale answers are never misattributed
  useEffect(() => {
    setQaResult(null);
    setLastSubmittedQuestion(null);
    setQaValidationError(null);
  }, [air.locationName, air.measurementTimeIstLabel]);

  const handleGenerateGeminiBriefing = async () => {
    const seq = ++briefingSeqRef.current;
    setIsBriefingLoading(true);
    try {
      const result = await requestPersonalizedBriefing(air, profile, risk, selectedIndex);
      if (seq !== briefingSeqRef.current) return;
      setBriefingResult(result);
      setHasRequestedGeminiBriefing(true);
    } finally {
      if (seq === briefingSeqRef.current) {
        setIsBriefingLoading(false);
      }
    }
  };

  const handleSubmitQuestion = async (rawText?: string) => {
    const q = (rawText ?? questionInput).trim();
    if (q.length < 4) {
      setQaValidationError('Please enter at least 4 characters for your air-quality question.');
      return;
    }
    if (q.length > 240) {
      setQaValidationError('Please keep questions concise (under 240 characters).');
      return;
    }
    setQaValidationError(null);
    if (rawText) setQuestionInput(rawText);
    setLastSubmittedQuestion(q);

    const seq = ++qaSeqRef.current;
    setIsQaLoading(true);
    try {
      const res = await requestConstrainedAnswer(q, air, profile, risk, selectedIndex);
      if (seq !== qaSeqRef.current) return;
      setQaResult(res);
    } finally {
      if (seq === qaSeqRef.current) {
        setIsQaLoading(false);
      }
    }
  };

  return (
    <section
      aria-labelledby="briefing-heading"
      className="rounded-xl border border-[#D4E1E5] bg-white p-6 md:p-8"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 id="briefing-heading" className="text-xl font-semibold text-[#0F2529]">
            Personalised Briefing & 3-Step Priority Plan
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#3E5A60]">
            Instant rule-based guidance runs locally in your browser. Click below to synthesize a
            tailored Gemini briefing strictly from your validated live measurements and household
            settings.
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateGeminiBriefing}
          disabled={isBriefingLoading}
          className="inline-flex items-center gap-2 self-start rounded-lg bg-[#0D4A52] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#166570] disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isBriefingLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          {isBriefingLoading
            ? 'Generating Gemini Briefing...'
            : hasRequestedGeminiBriefing && briefingResult.source === 'gemini'
              ? 'Refresh Gemini Briefing'
              : 'Generate Gemini Briefing'}
        </button>
      </div>

      {/* Transparent source & diagnostic metadata */}
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4B656B]">
        <span className="inline-flex items-center gap-1.5 font-medium text-[#0D4A52]">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          {briefingResult.source === 'gemini'
            ? `Generated via Gemini (${briefingResult.model ?? 'server-side'})`
            : hasRequestedGeminiBriefing
              ? 'Local rule-based fallback active'
              : 'Local browser preview (profile not yet sent to Gemini)'}
        </span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">
          Data cited: {briefingResult.citedTimestampIst}
        </span>
        {briefingResult.requestId && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Ref: {briefingResult.requestId}</span>
          </>
        )}
      </div>

      {briefingResult.fallbackReason && hasRequestedGeminiBriefing && (
        <div
          role="status"
          className="mt-3 flex flex-col gap-2.5 rounded-lg border border-[#E6C78B] bg-[#FFF8EB] px-4 py-3 text-xs text-[#7C4308] sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="leading-relaxed">
            Gemini briefing unavailable ({briefingResult.fallbackReason}
            {briefingResult.requestId ? ` · Ref ${briefingResult.requestId}` : ''}). Showing
            deterministic local rule-based guidance grounded in the same live measurements.
          </p>
          <button
            type="button"
            onClick={handleGenerateGeminiBriefing}
            disabled={isBriefingLoading}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 self-start rounded-md border border-[#D9A754] bg-white px-3 py-1.5 text-xs font-semibold text-[#7C4308] transition-colors hover:bg-[#FEF2D6] disabled:opacity-60 whitespace-nowrap shrink-0 sm:self-center"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Retry Briefing
          </button>
        </div>
      )}

      {/* Briefing + 3 Priority Steps (strictly plain-text rendering) */}
      <div
        aria-busy={isBriefingLoading}
        className="mt-5 grid gap-6 border-t border-[#E6EFF1] pt-5 lg:grid-cols-12"
      >
        <div className="lg:col-span-5">
          <h3 className="text-xs font-semibold text-[#4B656B]">Today’s Summary</h3>
          <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#0F2529]">
            {briefingResult.briefing}
          </p>
          <p className="mt-3 text-xs text-[#4B656B]">{briefingResult.disclaimer}</p>
        </div>

        <div className="lg:col-span-7">
          <h3 className="text-xs font-semibold text-[#4B656B]">3-Step Priority Plan</h3>
          <ol className="mt-2.5 space-y-3">
            {briefingResult.prioritySteps.map((step, idx) => (
              <li
                key={`${idx}-${step.slice(0, 20)}`}
                className="flex items-start gap-3 rounded-lg border border-[#E3EDF0] bg-[#F8FBFC] p-3.5 text-sm leading-relaxed text-[#0F2529]"
              >
                <span className="font-mono text-xs font-semibold text-[#0D4A52] shrink-0 pt-0.5">
                  0{idx + 1}.
                </span>
                <span className="whitespace-pre-line">{step}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>

      {/* Constrained Air-Quality Question Box */}
      <div className="mt-7 border-t border-[#E6EFF1] pt-6">
        <h3 className="text-sm font-semibold text-[#0F2529]">
          Ask a Specific Question About Today’s Air
        </h3>
        <p className="mt-1 text-xs text-[#4B656B]">
          Constrained to your live readings ({air.locationName}, {air.measurementTimeIstLabel}),
          daily routines, indoor air controls, and low-emission options. Plain-text output only; no
          medical diagnosis.
        </p>

        {/* Quick sample question buttons */}
        <div className="mt-3 flex flex-wrap gap-2">
          {SAMPLE_QUESTIONS.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => handleSubmitQuestion(sample)}
              disabled={isQaLoading}
              className="min-h-9 rounded-md border border-[#D4E1E5] bg-[#F6FAFB] px-3 py-1.5 text-xs text-[#0F2529] transition-colors hover:border-[#0D4A52] hover:bg-[#EAF3F5] disabled:opacity-60 text-left"
            >
              {sample}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmitQuestion();
          }}
          noValidate
          className="mt-4 flex flex-col gap-2.5 sm:flex-row"
        >
          <label htmlFor="constrained-qa-input" className="sr-only">
            Ask a question about today’s air quality and routine
          </label>
          <input
            id="constrained-qa-input"
            type="text"
            maxLength={240}
            value={questionInput}
            aria-invalid={Boolean(qaValidationError)}
            aria-describedby="qa-input-helper"
            onChange={(e) => {
              setQuestionInput(e.target.value);
              if (qaValidationError) setQaValidationError(null);
            }}
            placeholder="e.g., Is it safer to run errands at 2 PM or 6 PM today?"
            className={`h-11 flex-1 rounded-lg border bg-white px-3.5 text-sm text-[#0F2529] placeholder:text-[#4F686E] ${
              qaValidationError ? 'border-[#B91C1C]' : 'border-[#C6D7DC]'
            }`}
          />
          <button
            type="submit"
            disabled={isQaLoading}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-[#0D4A52] px-5 text-sm font-medium text-white transition-colors hover:bg-[#166570] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {isQaLoading ? 'Answering...' : 'Ask Assistant'}
          </button>
        </form>

        <div className="mt-1.5 flex items-center justify-between gap-3 text-[11px] text-[#4B656B]">
          <span
            id="qa-input-helper"
            role={qaValidationError ? 'alert' : undefined}
            className={qaValidationError ? 'font-medium text-[#881414]' : undefined}
          >
            {qaValidationError
              ? qaValidationError
              : 'Scope: air quality, indoor protection & low-emission planning.'}
          </span>
          <span className="font-mono tabular-nums shrink-0">{questionInput.length}/240</span>
        </div>

        <div aria-live="polite" aria-busy={isQaLoading}>
          {qaResult && (
            <div className="mt-4 rounded-lg border border-[#D4E1E5] bg-[#F8FBFC] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4B656B]">
                <span className="font-medium text-[#0D4A52]">
                  {qaResult.source === 'gemini'
                    ? `Gemini response (${qaResult.model ?? 'server-side'})`
                    : 'Local rule-based response'}
                </span>
                <span className="font-mono tabular-nums">
                  Data timestamp: {qaResult.citedTimestampIst}
                  {qaResult.requestId ? ` · Ref: ${qaResult.requestId}` : ''}
                </span>
              </div>

              {qaResult.fallbackReason && (
                <div className="mt-2.5 flex flex-col gap-2 rounded-md border border-[#E6C78B] bg-[#FFF8EB] px-3 py-2 text-xs text-[#7C4308] sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    Gemini unavailable ({qaResult.fallbackReason}). Showing deterministic local
                    guidance instead.
                  </span>
                  {lastSubmittedQuestion && (
                    <button
                      type="button"
                      onClick={() => handleSubmitQuestion(lastSubmittedQuestion)}
                      disabled={isQaLoading}
                      className="inline-flex min-h-8 items-center justify-center gap-1.5 self-start rounded-md border border-[#D9A754] bg-white px-2.5 py-1 text-xs font-semibold text-[#7C4308] transition-colors hover:bg-[#FEF2D6] disabled:opacity-60 whitespace-nowrap shrink-0 sm:self-center"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      Retry Question
                    </button>
                  )}
                </div>
              )}

              <p className="mt-2.5 whitespace-pre-line text-sm leading-relaxed text-[#0F2529]">
                {qaResult.answer}
              </p>
              <p className="mt-3 text-[11px] text-[#4B656B]">{qaResult.disclaimer}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
