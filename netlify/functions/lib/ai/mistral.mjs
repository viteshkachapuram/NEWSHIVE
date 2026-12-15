/**
 * NEWSHIVE — Mistral AI Chat Completions Adapter (Optional Fallback)
 */

import { parseAiJson } from './ai-schema.mjs';

const MISTRAL_ENDPOINT = 'https://api.mistral.ai/v1/chat/completions';

export async function callMistral({ apiKey, model = 'mistral-small-latest', instructions, input, maxTokens, timeoutMs = 25000, fetchImpl = fetch }) {
  try {
    const res = await fetchImpl(MISTRAL_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: instructions },
          { role: 'user', content: input }
        ],
        response_format: { type: 'json_object' },
        max_tokens: maxTokens,
        temperature: 0.2
      }),
      signal: AbortSignal.timeout(timeoutMs)
    });

    const data = await res.json().catch(() => null);

    if (res.status === 401 || res.status === 403) {
      return { ok: false, httpStatus: res.status, errorCode: 'invalid_api_key', retryable: false, error: 'Mistral authentication failed.' };
    }
    if (res.status === 429) {
      return { ok: false, httpStatus: 429, errorCode: 'rate_limit_exceeded', retryable: true, error: 'Mistral rate limit reached.' };
    }
    if (!res.ok || !data) {
      return { ok: false, httpStatus: res.status || 503, errorCode: 'provider_unavailable', retryable: true, error: 'Mistral temporarily unavailable.' };
    }

    const content = data?.choices?.[0]?.message?.content || '';
    const parsed = parseAiJson(content);
    if (!parsed) {
      return { ok: false, httpStatus: 502, errorCode: 'malformed_json', retryable: true, error: 'Mistral returned malformed JSON.' };
    }

    return { ok: true, httpStatus: res.status, data: parsed, model };
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    return {
      ok: false,
      httpStatus: 504,
      errorCode: isTimeout ? 'timeout' : 'network_error',
      retryable: true,
      error: isTimeout ? 'Mistral request timed out.' : 'Network error contacting Mistral.'
    };
  }
}
