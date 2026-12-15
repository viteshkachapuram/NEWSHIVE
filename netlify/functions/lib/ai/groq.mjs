/**
 * NEWSHIVE — Groq Chat Completions Adapter
 */

import { parseAiJson } from './ai-schema.mjs';

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

export async function callGroq({ apiKey, model = 'llama-3.3-70b-versatile', instructions, input, maxTokens, timeoutMs = 25000, fetchImpl = fetch }) {
  try {
    const res = await fetchImpl(GROQ_ENDPOINT, {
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
      return { ok: false, httpStatus: res.status, errorCode: 'invalid_api_key', retryable: false, error: 'Groq authentication failed.' };
    }
    if (res.status === 429) {
      return { ok: false, httpStatus: 429, errorCode: 'rate_limit_exceeded', retryable: true, error: 'Groq rate limit reached.' };
    }
    if (!res.ok || !data) {
      return { ok: false, httpStatus: res.status || 503, errorCode: 'provider_unavailable', retryable: true, error: 'Groq temporarily unavailable.' };
    }

    const content = data?.choices?.[0]?.message?.content || '';
    const parsed = parseAiJson(content);
    if (!parsed) {
      return { ok: false, httpStatus: 502, errorCode: 'malformed_json', retryable: true, error: 'Groq returned malformed JSON.' };
    }

    return { ok: true, httpStatus: res.status, data: parsed, model };
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    return {
      ok: false,
      httpStatus: 504,
      errorCode: isTimeout ? 'timeout' : 'network_error',
      retryable: true,
      error: isTimeout ? 'Groq request timed out.' : 'Network error contacting Groq.'
    };
  }
}
