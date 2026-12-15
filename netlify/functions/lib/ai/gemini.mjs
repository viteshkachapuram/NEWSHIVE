/**
 * NEWSHIVE — Google Gemini generateContent Adapter
 */

import { parseAiJson } from './ai-schema.mjs';

export async function callGemini({ apiKey, model = 'gemini-2.5-flash', instructions, input, maxTokens, timeoutMs = 25000, fetchImpl = fetch }) {
  const cleanModel = String(model || 'gemini-2.5-flash').replace(/^models\//i, '').trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: instructions }]
        },
        contents: [
          { role: 'user', parts: [{ text: input }] }
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          maxOutputTokens: maxTokens,
          temperature: 0.2
        }
      }),
      signal: AbortSignal.timeout(timeoutMs)
    });

    const data = await res.json().catch(() => null);

    if (res.status === 401 || res.status === 403) {
      return { ok: false, httpStatus: res.status, errorCode: 'invalid_api_key', retryable: false, error: 'Gemini authentication failed.' };
    }
    if (res.status === 429) {
      return { ok: false, httpStatus: 429, errorCode: 'rate_limit_exceeded', retryable: true, error: 'Gemini quota or rate limit reached.' };
    }
    if (!res.ok || !data) {
      return { ok: false, httpStatus: res.status || 503, errorCode: 'provider_unavailable', retryable: true, error: 'Gemini temporarily unavailable.' };
    }

    const candidateText = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    const parsed = parseAiJson(candidateText);
    if (!parsed) {
      return { ok: false, httpStatus: 502, errorCode: 'malformed_json', retryable: true, error: 'Gemini returned malformed JSON.' };
    }

    return { ok: true, httpStatus: res.status, data: parsed, model };
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    return {
      ok: false,
      httpStatus: 504,
      errorCode: isTimeout ? 'timeout' : 'network_error',
      retryable: true,
      error: isTimeout ? 'Gemini request timed out.' : 'Network error contacting Gemini.'
    };
  }
}
