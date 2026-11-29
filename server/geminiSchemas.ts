import { Type } from '@google/genai';

export const BRIEFING_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: '2-3 concise sentences under 65 words citing the exact data_timestamp_ist.',
    },
    prioritySteps: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Exactly 3 concise, practical priority steps under 28 words each.',
    },
    citedTimestampIst: {
      type: Type.STRING,
      description: 'Exact data_timestamp_ist string from the provided context JSON.',
    },
    disclaimer: {
      type: Type.STRING,
      description: 'One short sentence noting general environmental information, not medical advice.',
    },
  },
  required: ['summary', 'prioritySteps', 'citedTimestampIst', 'disclaimer'],
};

export const QA_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    answer: {
      type: Type.STRING,
      description: 'Concise plain-text answer under 110 words citing exact data_timestamp_ist.',
    },
    citedTimestampIst: {
      type: Type.STRING,
      description: 'Exact data_timestamp_ist string from the provided context JSON.',
    },
    disclaimer: {
      type: Type.STRING,
      description: 'Short disclaimer noting general environmental guidance, not medical advice.',
    },
  },
  required: ['answer', 'citedTimestampIst', 'disclaimer'],
};

const DEFAULT_BRIEFING_DISCLAIMER =
  'General environmental information only, not medical advice. Seek qualified medical care for concerning symptoms.';

const DEFAULT_QA_DISCLAIMER =
  'General environmental guidance only — not medical advice. Please consult a qualified doctor for breathing or cardiac symptoms.';

/**
 * Strips HTML tags, dangerous protocol schemes, markdown control markers,
 * and control / zero-width characters from LLM output so no executable content reaches clients.
 */
export function sanitizeLlmOutputText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\b(?:javascript|vbscript|data)\s*:/gi, '')
    .replace(/[\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/g, ' ')
    .replace(/[*`#]/g, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export interface ValidatedBriefingOutput {
  briefing: string;
  prioritySteps: string[];
  citedTimestampIst: string;
  disclaimer: string;
}

export interface ValidatedQaOutput {
  answer: string;
  citedTimestampIst: string;
  disclaimer: string;
}

/**
 * Strictly parses and validates structured JSON Gemini briefing responses.
 * Returns null if JSON is malformed, schema-invalid, or lacks required non-empty fields.
 */
export function parseAndValidateBriefingOutput(
  rawText: string | undefined,
  authoritativeTimestampIst: string
): ValidatedBriefingOutput | null {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null;
  }

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.summary !== 'string' || !Array.isArray(obj.prioritySteps)) {
    return null;
  }

  const briefing = sanitizeLlmOutputText(obj.summary, 800);
  const prioritySteps = obj.prioritySteps
    .slice(0, 3)
    .map((step) => sanitizeLlmOutputText(step, 280))
    .filter((step) => step.length > 0);

  if (!briefing || prioritySteps.length === 0) {
    return null;
  }

  const disclaimer =
    sanitizeLlmOutputText(obj.disclaimer, 240) || DEFAULT_BRIEFING_DISCLAIMER;

  return {
    briefing,
    prioritySteps,
    // Always pin citedTimestampIst to the authoritative server measurement timestamp
    citedTimestampIst: authoritativeTimestampIst,
    disclaimer,
  };
}

/**
 * Strictly parses and validates structured JSON Gemini Q&A responses.
 * Returns null if JSON is malformed, schema-invalid, or answer is empty after sanitization.
 */
export function parseAndValidateQaOutput(
  rawText: string | undefined,
  authoritativeTimestampIst: string
): ValidatedQaOutput | null {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return null;
  }

  const obj = parsed as Record<string, unknown>;
  if (typeof obj.answer !== 'string') {
    return null;
  }

  const answer = sanitizeLlmOutputText(obj.answer, 1200);
  if (!answer) {
    return null;
  }

  const disclaimer = sanitizeLlmOutputText(obj.disclaimer, 240) || DEFAULT_QA_DISCLAIMER;

  return {
    answer,
    citedTimestampIst: authoritativeTimestampIst,
    disclaimer,
  };
}

export interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
}

/**
 * Extracts actual token-equivalent usage units from Gemini response metadata.
 *
 * Conservative accounting policy:
 * - Missing, non-object, negative, non-numeric, non-finite, or zero usage metadata MUST NOT
 *   reduce budget accounting below `conservativeFallbackUnits` (the reserved amount).
 * - Only strictly positive, finite token counts from Gemini `usageMetadata` are used
 *   to reconcile actual spending against the reservation.
 */
export function extractActualUsageUnits(
  usageMetadata: GeminiUsageMetadata | undefined,
  conservativeFallbackUnits: number
): number {
  if (!usageMetadata || typeof usageMetadata !== 'object') {
    return conservativeFallbackUnits;
  }

  const telemetryFields = [
    usageMetadata.totalTokenCount,
    usageMetadata.promptTokenCount,
    usageMetadata.candidatesTokenCount,
    usageMetadata.thoughtsTokenCount,
  ];
  for (const val of telemetryFields) {
    if (val !== undefined && (typeof val !== 'number' || !Number.isFinite(val) || val < 0)) {
      return conservativeFallbackUnits;
    }
  }

  if (typeof usageMetadata.totalTokenCount === 'number' && usageMetadata.totalTokenCount > 0) {
    return Math.ceil(usageMetadata.totalTokenCount);
  }

  const prompt = usageMetadata.promptTokenCount ?? 0;
  const candidates = usageMetadata.candidatesTokenCount ?? 0;
  const thoughts = usageMetadata.thoughtsTokenCount ?? 0;

  const summed = prompt + candidates + thoughts;
  return summed > 0 ? Math.ceil(summed) : conservativeFallbackUnits;
}
