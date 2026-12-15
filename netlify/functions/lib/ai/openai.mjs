/**
 * NEWSHIVE — OpenAI Responses API Adapter
 */

import { parseAiJson } from './ai-schema.mjs';

const OPENAI_RESPONSES_ENDPOINT = 'https://api.openai.com/v1/responses';

const BILLING_OR_QUOTA_CODES = new Set([
  'credit_balance_exhausted',
  'insufficient_quota',
  'project_spend_limit_exceeded',
  'organization_spend_limit_exceeded'
]);

export async function callOpenAI({ apiKey, model, instructions, input, schema, schemaName, maxTokens, timeoutMs = 25000, fetchImpl = fetch }) {
  try {
    const res = await fetchImpl(OPENAI_RESPONSES_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        instructions,
        input,
        max_output_tokens: maxTokens,
        text: {
          format: {
            type: 'json_schema',
            name: schemaName,
            strict: true,
            schema
          }
        }
      }),
      signal: AbortSignal.timeout(timeoutMs)
    });

    const data = await res.json().catch(() => null);
    const errCode = data?.error?.code || '';

    if (res.status === 401 || res.status === 403) {
      return { ok: false, httpStatus: res.status, errorCode: 'invalid_api_key', retryable: false, error: 'OpenAI authentication failed.' };
    }
    if (BILLING_OR_QUOTA_CODES.has(errCode)) {
      return { ok: false, httpStatus: res.status, errorCode: errCode, retryable: false, error: 'OpenAI credit or spend limit reached.' };
    }
    if (res.status === 429 || errCode === 'rate_limit_exceeded' || errCode === 'slow_down') {
      return { ok: false, httpStatus: res.status || 429, errorCode: errCode || 'rate_limit_exceeded', retryable: true, error: 'OpenAI rate limit reached.' };
    }
    if (res.status >= 500 || !res.ok || !data) {
      return { ok: false, httpStatus: res.status || 503, errorCode: 'provider_unavailable', retryable: true, error: 'OpenAI temporarily unavailable.' };
    }
    if (data.status === 'incomplete') {
      return { ok: false, httpStatus: 502, errorCode: 'incomplete_response', retryable: true, error: 'OpenAI response incomplete.' };
    }

    const extracted = extractText(data);
    if (extracted.refusal) {
      return { ok: false, httpStatus: 422, errorCode: 'refusal', retryable: false, error: 'OpenAI declined content.' };
    }
    const parsed = parseAiJson(extracted.text);
    if (!parsed) {
      return { ok: false, httpStatus: 502, errorCode: 'malformed_json', retryable: true, error: 'OpenAI returned malformed JSON.' };
    }

    return { ok: true, httpStatus: res.status, data: parsed, model };
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    return {
      ok: false,
      httpStatus: 504,
      errorCode: isTimeout ? 'timeout' : 'network_error',
      retryable: true,
      error: isTimeout ? 'OpenAI request timed out.' : 'Network error contacting OpenAI.'
    };
  }
}

function extractText(data) {
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return { text: data.output_text, refusal: null };
  }
  let text = '';
  if (Array.isArray(data.output)) {
    for (const item of data.output) {
      if (item?.type === 'message' && Array.isArray(item.content)) {
        for (const part of item.content) {
          if (part?.type === 'refusal') return { text: '', refusal: part.refusal || 'Refused' };
          if (part?.type === 'output_text' && typeof part.text === 'string') text += part.text;
        }
      }
    }
  }
  return { text, refusal: null };
}
