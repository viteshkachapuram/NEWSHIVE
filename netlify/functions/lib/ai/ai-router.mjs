/**
 * NEWSHIVE — Sequential Multi-Provider AI Fallback Router
 * Priority: OpenAI -> Google Gemini -> Groq -> Mistral AI -> Graceful error
 */

import { callOpenAI } from './openai.mjs';
import { callGemini } from './gemini.mjs';
import { callGroq } from './groq.mjs';
import { callMistral } from './mistral.mjs';

const PROVIDER_LABELS = {
  openai: 'OpenAI',
  gemini: 'Gemini',
  groq: 'Groq',
  mistral: 'Mistral'
};

function sanitizeSecret(val) {
  return String(val || '').trim().replace(/^['"]|['"]$/g, '').replace(/^Bearer\s+/i, '').trim();
}

export function getAiProvidersConfig() {
  const openaiKey = sanitizeSecret(process.env.OPENAI_API_KEY);
  const geminiKey = sanitizeSecret(process.env.GEMINI_API_KEY);
  const groqKey = sanitizeSecret(process.env.GROQ_API_KEY);
  const mistralKey = sanitizeSecret(process.env.MISTRAL_API_KEY);

  return [
    {
      name: 'openai',
      label: PROVIDER_LABELS.openai,
      enabled: Boolean(openaiKey),
      apiKey: openaiKey,
      model: (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
      call: callOpenAI
    },
    {
      name: 'gemini',
      label: PROVIDER_LABELS.gemini,
      enabled: Boolean(geminiKey),
      apiKey: geminiKey,
      model: (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim(),
      call: callGemini
    },
    {
      name: 'groq',
      label: PROVIDER_LABELS.groq,
      enabled: Boolean(groqKey),
      apiKey: groqKey,
      model: (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile').trim(),
      call: callGroq
    },
    {
      name: 'mistral',
      label: PROVIDER_LABELS.mistral,
      enabled: Boolean(mistralKey),
      apiKey: mistralKey,
      model: (process.env.MISTRAL_MODEL || 'mistral-small-latest').trim(),
      call: callMistral
    }
  ];
}

export function getAiAvailabilitySummary() {
  return getAiProvidersConfig().map((p) => ({
    provider: p.name,
    label: p.label,
    configured: p.enabled,
    model: p.model
  }));
}

/**
 * Executes an AI generation task sequentially across configured providers.
 * Never exposes raw provider errors or secret keys to callers.
 */
export async function runWithAiFallback({
  instructions,
  input,
  schema,
  schemaName,
  maxTokens = 1200,
  timeoutMs = 25000,
  validateFn = null,
  fetchImpl = fetch,
  providersOverride = null
}) {
  const providers = (providersOverride || getAiProvidersConfig()).filter((p) => p.enabled && p.apiKey);
  const attempts = [];

  if (providers.length === 0) {
    return {
      ok: false,
      errorCode: 'NO_AI_PROVIDER_CONFIGURED',
      userMessage: 'AI summary is temporarily unavailable. You can still read the original news.',
      diagnostics: { attempts, fallbackCount: 0, providerUsed: null }
    };
  }

  for (let i = 0; i < providers.length; i++) {
    const provider = providers[i];
    const t0 = Date.now();

    const res = await provider.call({
      apiKey: provider.apiKey,
      model: provider.model,
      instructions,
      input,
      schema,
      schemaName,
      maxTokens,
      timeoutMs,
      fetchImpl
    });

    const durationMs = Date.now() - t0;

    if (!res.ok) {
      attempts.push({
        provider: provider.name,
        model: provider.model,
        ok: false,
        durationMs,
        httpStatus: res.httpStatus || null,
        errorCode: res.errorCode || 'provider_error'
      });
      console.error('[ai-router] attempt_failed', {
        provider: provider.name,
        model: provider.model,
        httpStatus: res.httpStatus,
        errorCode: res.errorCode,
        durationMs
      });
      continue;
    }

    if (typeof validateFn === 'function') {
      const check = validateFn(res.data);
      if (!check.ok) {
        attempts.push({
          provider: provider.name,
          model: provider.model,
          ok: false,
          durationMs,
          httpStatus: res.httpStatus || 200,
          errorCode: 'invalid_schema'
        });
        console.error('[ai-router] schema_validation_failed', {
          provider: provider.name,
          reason: check.error
        });
        continue;
      }

      attempts.push({
        provider: provider.name,
        model: provider.model,
        ok: true,
        durationMs,
        httpStatus: res.httpStatus || 200,
        errorCode: null
      });

      return {
        ok: true,
        data: check.value !== undefined ? check.value : res.data,
        providerUsed: provider.name,
        providerLabel: provider.label,
        modelUsed: provider.model,
        fallbackTriggered: i > 0,
        diagnostics: {
          attempts,
          fallbackCount: i,
          providerUsed: provider.name
        }
      };
    }

    attempts.push({
      provider: provider.name,
      model: provider.model,
      ok: true,
      durationMs,
      httpStatus: res.httpStatus || 200,
      errorCode: null
    });

    return {
      ok: true,
      data: res.data,
      providerUsed: provider.name,
      providerLabel: provider.label,
      modelUsed: provider.model,
      fallbackTriggered: i > 0,
      diagnostics: {
        attempts,
        fallbackCount: i,
        providerUsed: provider.name
      }
    };
  }

  return {
    ok: false,
    errorCode: 'ALL_AI_PROVIDERS_UNAVAILABLE',
    userMessage: 'AI summary is temporarily unavailable. You can still read the original news.',
    diagnostics: {
      attempts,
      fallbackCount: attempts.length,
      providerUsed: null
    }
  };
}
