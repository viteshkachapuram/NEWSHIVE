/**
 * NEWSHIVE — Unified Netlify Serverless API (/.netlify/functions/api)
 * Tagline: The World. Without the Noise.
 *
 * Providers (Priority: NewsData.io -> Currents API -> NewsCatcher -> GDELT DOC 2.0 -> optional licensed NewsAPI.org):
 * - NewsData.io V2: NEWSDATA_API_KEY
 * - Currents API: CURRENTS_API_KEY
 * - NewsCatcher v3: NEWSCATCHER_API_KEY
 * - GDELT DOC 2.0: No API key required (discovery fallback)
 * - NewsAPI.org: NEWSAPI_API_KEY + NEWSAPI_ENABLED=true (licensed production only)
 *
 * AI & Translation:
 * - OpenAI Responses API: OPENAI_API_KEY, OPENAI_MODEL (Daily 5, GK, Quiz, Summarize)
 * - Sarvam AI Text Translation: SARVAM_API_KEY (mayura:v1, modern-colloquial, en-IN/te-IN/hi-IN)
 */

import crypto from 'node:crypto';
import { runWithAiFallback, getAiAvailabilitySummary } from './lib/ai/ai-router.mjs';
import {
  SUMMARY_JSON_SCHEMA,
  DIGEST_JSON_SCHEMA,
  buildSummaryPrompt,
  buildDigestPrompt,
  validateSummaryOutput
} from './lib/ai/ai-schema.mjs';

const CONFIG = {
  CACHE_TTL_FEED_MS: 5 * 60 * 1000,
  CACHE_TTL_SEARCH_MS: 3 * 60 * 1000,
  CACHE_TTL_DIGEST_MS: 60 * 60 * 1000,
  CACHE_TTL_TRANSLATE_MS: 24 * 60 * 60 * 1000,
  CACHE_TTL_SUMMARY_MS: 24 * 60 * 60 * 1000,
  REQUEST_TIMEOUT_MS: 12000,
  OPENAI_TIMEOUT_MS: 35000,
  RATE_LIMIT_WINDOW_MS: 60 * 1000,
  RATE_LIMIT_MAX_REQ: 80,
  REFRESH_COOLDOWN_MS: 5 * 60 * 1000,
  NEWSDATA_ENDPOINT: 'https://newsdata.io/api/2/news',
  CURRENTS_LATEST_ENDPOINT: 'https://api.currentsapi.services/v1/latest-news',
  CURRENTS_SEARCH_ENDPOINT: 'https://api.currentsapi.services/v1/search',
  NEWSCATCHER_SEARCH_ENDPOINT: 'https://v3-api.newscatcherapi.com/api/search',
  GDELT_DOC_ENDPOINT: 'https://api.gdeltproject.org/api/v2/doc/doc',
  NEWSAPI_TOP_ENDPOINT: 'https://newsapi.org/v2/top-headlines',
  NEWSAPI_EVERYTHING_ENDPOINT: 'https://newsapi.org/v2/everything',
  OPENAI_RESPONSES_ENDPOINT: 'https://api.openai.com/v1/responses',
  SARVAM_TRANSLATE_ENDPOINT: 'https://api.sarvam.ai/translate',
  SARVAM_MAX_CHARS: 950,
  DEFAULT_OPENAI_MODEL: 'gpt-4o-mini',
  DEFAULT_LANGUAGE: 'en',
  DEFAULT_PAGE_SIZE: 10
};

export const CATEGORY_MAP = {
  'top': {
    label: 'Top Stories',
    newsdata: { category: 'top', language: 'en' },
    currents: { category: 'general', language: 'en' },
    gdelt: { query: 'world OR science OR technology OR economy' },
    newsapi: { endpoint: 'top', category: 'general', language: 'en' }
  },
  'latest': {
    label: 'Latest',
    newsdata: { language: 'en' },
    currents: { language: 'en' },
    gdelt: { query: 'international OR science OR technology OR India' },
    newsapi: { endpoint: 'top', language: 'en' }
  },
  'india': {
    label: 'India',
    newsdata: { country: 'in', language: 'en' },
    currents: { country: 'IN', language: 'en' },
    gdelt: { query: 'India OR New Delhi OR Mumbai OR Bengaluru' },
    newsapi: { endpoint: 'top', country: 'in' }
  },
  'world': {
    label: 'World',
    newsdata: { category: 'world', language: 'en' },
    currents: { category: 'world', language: 'en' },
    gdelt: { query: 'global OR international OR diplomacy OR summit' },
    newsapi: { endpoint: 'everything', q: 'world OR international OR global', language: 'en' }
  },
  'politics': {
    label: 'Politics',
    newsdata: { category: 'politics', language: 'en' },
    currents: { category: 'politics', language: 'en' },
    gdelt: { query: 'politics OR government OR parliament OR election' },
    newsapi: { endpoint: 'everything', q: 'politics OR government OR parliament OR election', language: 'en' }
  },
  'business': {
    label: 'Business',
    newsdata: { category: 'business', language: 'en' },
    currents: { category: 'business', language: 'en' },
    gdelt: { query: 'business OR economy OR markets OR finance' },
    newsapi: { endpoint: 'top', category: 'business', language: 'en' }
  },
  'technology': {
    label: 'Technology',
    newsdata: { category: 'technology', language: 'en' },
    currents: { category: 'technology', language: 'en' },
    gdelt: { query: 'technology OR software OR computing OR innovation' },
    newsapi: { endpoint: 'top', category: 'technology', language: 'en' }
  },
  'science': {
    label: 'Science',
    newsdata: { category: 'science', language: 'en' },
    currents: { category: 'science', language: 'en' },
    gdelt: { query: 'science OR research OR space OR physics OR biology' },
    newsapi: { endpoint: 'top', category: 'science', language: 'en' }
  },
  'artificial-intelligence': {
    label: 'Artificial Intelligence',
    newsdata: { q: '"artificial intelligence" OR "machine learning" OR "generative AI"', category: 'technology', language: 'en' },
    currents: { keywords: 'artificial intelligence', category: 'technology', language: 'en' },
    gdelt: { query: '"artificial intelligence" OR "machine learning"' },
    newsapi: { endpoint: 'everything', q: '"artificial intelligence" OR "machine learning" OR "LLM"', language: 'en' }
  },
  'education': {
    label: 'Education',
    newsdata: { category: 'education', language: 'en' },
    currents: { category: 'academia', language: 'en' },
    gdelt: { query: 'education OR university OR school OR students' },
    newsapi: { endpoint: 'everything', q: 'education OR university OR academic', language: 'en' }
  },
  'sports': {
    label: 'Sports',
    newsdata: { category: 'sports', language: 'en' },
    currents: { category: 'sports', language: 'en' },
    gdelt: { query: 'sports OR cricket OR olympics OR championship' },
    newsapi: { endpoint: 'top', category: 'sports', language: 'en' }
  },
  'entertainment': {
    label: 'Entertainment',
    newsdata: { category: 'entertainment', language: 'en' },
    currents: { category: 'entertainment', language: 'en' },
    gdelt: { query: 'cinema OR music OR film OR culture' },
    newsapi: { endpoint: 'top', category: 'entertainment', language: 'en' }
  },
  'health': {
    label: 'Health',
    newsdata: { category: 'health', language: 'en' },
    currents: { category: 'health', language: 'en' },
    gdelt: { query: 'health OR medicine OR vaccine OR hospital' },
    newsapi: { endpoint: 'top', category: 'health', language: 'en' }
  },
  'environment': {
    label: 'Environment',
    newsdata: { category: 'environment', language: 'en' },
    currents: { keywords: 'climate environment', language: 'en' },
    gdelt: { query: 'climate OR environment OR renewable OR wildlife' },
    newsapi: { endpoint: 'everything', q: 'climate OR environment OR sustainability OR energy', language: 'en' }
  }
};

const VALID_ACTIONS = new Set(['home', 'news', 'category', 'search', 'digest', 'quiz', 'translate', 'summarize', 'status']);
const VALID_SORTS = new Set(['publishedAt', 'relevance', 'popularity']);
const SUPPORTED_TRANSLATE_LANGS = new Set(['en', 'te', 'hi']);
const SARVAM_LANG_MAP = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN'
};

// Kids Mode content safety filter
const KIDS_BLOCKED_PATTERN = /\b(murder|homicide|killed|killing|massacre|shooting|stabbing|rape|sexual assault|terrorist|terrorism|bombing|airstrike|warfare|suicide|overdose|cartel|torture|beheading|gunman|kidnapping|corpse|deadly crash|bloodshed|porn|explicit)\b/i;
const KIDS_PREFERRED_CATEGORIES = new Set(['science', 'technology', 'environment', 'education', 'health', 'sports', 'world', 'artificial-intelligence']);

const responseCache = new Map();
const rateLimitStore = new Map();
const inFlightDigests = new Map();
const inFlightSummaries = new Map();
const inFlightTranslations = new Map();
const lastDigestRefreshByKey = new Map();

/* ==========================================================================
   NETLIFY FUNCTION HANDLER
   ========================================================================== */

export default async function handler(req, context) {
  const clientIp = context?.ip || req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || 'unknown';
  const rateCheck = checkRateLimit(clientIp);
  if (!rateCheck.allowed) {
    return jsonResponse(
      { ok: false, errorCode: 'RATE_LIMITED', error: 'Too many requests. Please wait a moment before trying again.' },
      429,
      { 'Retry-After': String(rateCheck.retryAfterSec), 'Cache-Control': 'no-store' }
    );
  }

  const url = new URL(req.url);
  const params = url.searchParams;
  const action = (params.get('action') || 'home').toLowerCase().trim();
  console.log('[api] invoked', { method: req.method, action });

  if (!VALID_ACTIONS.has(action)) {
    return jsonResponse({ ok: false, errorCode: 'INVALID_ACTION', error: 'Invalid action parameter.' }, 400, { 'Cache-Control': 'no-store' });
  }

  // POST-capable actions: translate & summarize
  if (action === 'translate') {
    if (req.method !== 'POST' && req.method !== 'GET') {
      return jsonResponse({ ok: false, error: 'Method not allowed.' }, 405, { 'Cache-Control': 'no-store' });
    }
    let body = {};
    if (req.method === 'POST') {
      body = await req.json().catch(() => null);
      if (!body) return jsonResponse({ ok: false, errorCode: 'INVALID_BODY', error: 'Invalid JSON body.' }, 400, { 'Cache-Control': 'no-store' });
    } else {
      body = {
        texts: params.get('text') ? [params.get('text')] : [],
        target: params.get('target') || 'te',
        source: params.get('source') || ''
      };
    }
    const result = await handleTranslate(body);
    return jsonResponse(result, result.ok ? 200 : (result.statusCode || 502), { 'Cache-Control': 'no-store' });
  }

  if (action === 'summarize') {
    if (req.method !== 'POST') {
      return jsonResponse({ ok: false, error: 'Method not allowed. Use POST.' }, 405, { 'Cache-Control': 'no-store' });
    }
    const body = await req.json().catch(() => null);
    if (!body) return jsonResponse({ ok: false, errorCode: 'INVALID_BODY', error: 'Invalid JSON body.' }, 400, { 'Cache-Control': 'no-store' });
    const result = await handleSummarize(body);
    return jsonResponse(result, result.ok ? 200 : (result.statusCode || 502), { 'Cache-Control': 'no-store' });
  }

  if (req.method !== 'GET') {
    return jsonResponse({ ok: false, error: 'Method not allowed. Use GET.' }, 405, { 'Cache-Control': 'no-store' });
  }

  if (action === 'status') {
    return jsonResponse(getEngineStatus(), 200, { 'Cache-Control': 'no-store' });
  }

  const kidsMode = params.get('kidsMode') === '1' || params.get('kidsMode') === 'true';

  if (action === 'home') {
    const bundle = await getHomepageBundle(fetch, { kidsMode });
    return jsonResponse(
      bundle,
      bundle.ok ? 200 : 502,
      { 'Cache-Control': bundle.ok ? 'public, max-age=60, s-maxage=300' : 'no-store' }
    );
  }

  if (action === 'news' || action === 'category') {
    const rawCat = sanitizeSlug(params.get('category') || 'latest');
    if (!CATEGORY_MAP[rawCat]) {
      return jsonResponse({ ok: false, errorCode: 'INVALID_PARAMETERS', error: 'Unsupported category.' }, 400, { 'Cache-Control': 'no-store' });
    }
    const sortBy = VALID_SORTS.has(params.get('sortBy')) ? params.get('sortBy') : 'publishedAt';
    const page = sanitizePage(params.get('page'));
    const country = sanitizeCode(params.get('country'));
    const language = sanitizeCode(params.get('language')) || CONFIG.DEFAULT_LANGUAGE;

    const result = await getCategoryNews({ category: rawCat, page, sortBy, country, language, kidsMode });
    return jsonResponse(
      result,
      result.ok ? 200 : 502,
      { 'Cache-Control': result.ok ? 'public, max-age=60, s-maxage=300' : 'no-store' }
    );
  }

  if (action === 'search') {
    const query = (params.get('q') || '').trim().slice(0, 200);
    if (!query) {
      return jsonResponse({ ok: true, articles: [], nextPage: null, totalResults: 0, providerUsed: null }, 200);
    }
    const rawCat = params.get('category') ? sanitizeSlug(params.get('category')) : '';
    if (rawCat && !CATEGORY_MAP[rawCat]) {
      return jsonResponse({ ok: false, errorCode: 'INVALID_PARAMETERS', error: 'Unsupported category filter.' }, 400, { 'Cache-Control': 'no-store' });
    }
    const sortBy = VALID_SORTS.has(params.get('sortBy')) ? params.get('sortBy') : 'publishedAt';
    const page = sanitizePage(params.get('page'));

    const result = await searchNews({ query, category: rawCat, sortBy, page, kidsMode });
    return jsonResponse(
      result,
      result.ok ? 200 : 502,
      { 'Cache-Control': result.ok ? 'public, max-age=30, s-maxage=180' : 'no-store' }
    );
  }

  if (action === 'digest' || action === 'quiz') {
    const dateParam = sanitizeDate(params.get('date')) || getTodayDateUtc();
    const language = sanitizeCode(params.get('language')) || CONFIG.DEFAULT_LANGUAGE;
    const refresh = params.get('refresh') === '1';

    const result = await getDailyDigest({ date: dateParam, language, refresh, kidsMode });
    const cacheHeader = (!refresh && result.ok && result.aiAvailable)
      ? 'public, max-age=300, s-maxage=3600, stale-while-revalidate=600'
      : 'no-store';

    return jsonResponse(result, result.ok ? 200 : 502, { 'Cache-Control': cacheHeader });
  }

  return jsonResponse({ ok: false, error: 'Unhandled request.' }, 400, { 'Cache-Control': 'no-store' });
}

/* ==========================================================================
   ENVIRONMENT & STATUS
   ========================================================================== */

export function getProviderConfig() {
  const newsdataKey = (process.env.NEWSDATA_API_KEY || '').trim();
  const currentsKey = (process.env.CURRENTS_API_KEY || '').trim();
  const newscatcherKey = (process.env.NEWSCATCHER_API_KEY || '').trim();
  const newsapiKey = (process.env.NEWSAPI_API_KEY || '').trim();
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  const deployContext = (process.env.CONTEXT || 'dev').toLowerCase();
  const rawSarvam = process.env.SARVAM_API_KEY;
  const sarvamKey = String(rawSarvam || '').trim().replace(/^['"]|['"]$/g, '');
  console.log('[sarvam] env_check', {
    envVar: 'SARVAM_API_KEY',
    exists: rawSarvam !== undefined && rawSarvam !== '',
    length: sarvamKey.length,
    context: deployContext
  });
  const openaiModel = (process.env.OPENAI_MODEL || CONFIG.DEFAULT_OPENAI_MODEL).trim();
  const newsdataEnabled = (process.env.NEWSDATA_ENABLED || 'true').toLowerCase() !== 'false';
  const currentsEnabled = (process.env.CURRENTS_ENABLED || 'true').toLowerCase() !== 'false';
  const newscatcherEnabled = (process.env.NEWSCATCHER_ENABLED || 'true').toLowerCase() !== 'false';
  const gdeltEnabled = (process.env.GDELT_ENABLED || 'true').toLowerCase() !== 'false';

  const rawNewsApiEnabled = process.env.NEWSAPI_ENABLED;
  const newsapiEnabled = rawNewsApiEnabled !== undefined
    ? rawNewsApiEnabled.toLowerCase() === 'true'
    : false;

  const rawPriority = (process.env.PROVIDER_PRIORITY || 'newsdata,currents,newscatcher,gdelt,newsapi').toLowerCase();
  const priority = rawPriority.split(',').map((p) => p.trim()).filter(Boolean);

  return {
    keys: {
      newsdata: newsdataKey,
      currents: currentsKey,
      newscatcher: newscatcherKey,
      gdelt: 'public',
      newsapi: newsapiKey,
      openai: openaiKey,
      sarvam: sarvamKey
    },
    enabled: {
      newsdata: newsdataEnabled && Boolean(newsdataKey),
      currents: currentsEnabled && Boolean(currentsKey),
      newscatcher: newscatcherEnabled && Boolean(newscatcherKey),
      gdelt: gdeltEnabled,
      newsapi: newsapiEnabled && Boolean(newsapiKey),
      openai: Boolean(openaiKey),
      translate: Boolean(sarvamKey)
    },
    openaiModel,
    priority: priority.length > 0 ? priority : ['newsdata', 'currents', 'newscatcher', 'gdelt'],
    context: deployContext
  };
}

export function getEngineStatus() {
  const cfg = getProviderConfig();
  return {
    ok: true,
    providers: {
      newsdata: { configured: Boolean(cfg.keys.newsdata), enabled: cfg.enabled.newsdata },
      currents: { configured: Boolean(cfg.keys.currents), enabled: cfg.enabled.currents },
      newscatcher: { configured: Boolean(cfg.keys.newscatcher), enabled: cfg.enabled.newscatcher },
      gdelt: { configured: true, enabled: cfg.enabled.gdelt },
      newsapi: { configured: Boolean(cfg.keys.newsapi), enabled: cfg.enabled.newsapi },
      openai: { configured: Boolean(cfg.keys.openai), model: cfg.openaiModel },
      aiProviders: getAiAvailabilitySummary(),
      translate: { configured: Boolean(cfg.keys.sarvam), provider: 'sarvam', model: 'mayura:v1', languages: ['en', 'te', 'hi'] }
    },
    priority: cfg.priority,
    context: cfg.context,
    timestamp: new Date().toISOString()
  };
}

/* ==========================================================================
   SARVAM AI TEXT TRANSLATION API (mayura:v1, modern-colloquial)
   ========================================================================== */

export function chunkTextForSarvam(text, maxLen = CONFIG.SARVAM_MAX_CHARS) {
  const clean = String(text || '').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks = [];
  let remaining = clean;
  while (remaining.length > maxLen) {
    let sliceAt = remaining.lastIndexOf('. ', maxLen);
    if (sliceAt < Math.floor(maxLen * 0.4)) {
      sliceAt = remaining.lastIndexOf(' ', maxLen);
    }
    if (sliceAt <= 0) sliceAt = maxLen;
    else sliceAt += 1;
    chunks.push(remaining.slice(0, sliceAt).trim());
    remaining = remaining.slice(sliceAt).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

async function callSarvamTranslateSingle(apiKey, input, sourceCode, targetCode, fetchImpl) {
  const payload = {
    input,
    source_language_code: sourceCode,
    target_language_code: targetCode,
    model: 'mayura:v1',
    mode: 'modern-colloquial'
  };

  // At most 1 safe retry for transient 5xx / network errors (never retry 400/402/403/429)
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchImpl(CONFIG.SARVAM_TRANSLATE_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-subscription-key': apiKey
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(CONFIG.REQUEST_TIMEOUT_MS)
      });

      const data = await res.json().catch(() => null);
      console.log('[sarvam] response', { status: res.status, hasTranslatedText: typeof data?.translated_text === 'string' });

      if (res.status === 403 || res.status === 401) {
        console.error('[sarvam] auth_failed', { status: res.status });
        return { ok: false, statusCode: res.status, errorCode: 'INVALID_API_KEY', error: 'Sarvam AI API key is invalid or unauthorized.' };
      }
      if (res.status === 402) {
        console.error('[sarvam] credits_exhausted', { status: res.status });
        return { ok: false, statusCode: 402, errorCode: 'CREDITS_EXHAUSTED', error: 'Sarvam AI free credits exhausted.' };
      }
      if (res.status === 429) {
        console.error('[sarvam] rate_limited', { status: res.status });
        return { ok: false, statusCode: 429, errorCode: 'QUOTA_EXHAUSTED', error: 'Sarvam AI rate limit exceeded. Please wait briefly.' };
      }
      if (res.status === 400) {
        const msg = data?.error?.message || data?.message || 'Invalid translation request parameters.';
        console.error('[sarvam] invalid_request', { status: 400, msg });
        return { ok: false, statusCode: 400, errorCode: 'INVALID_PARAMETERS', error: msg };
      }
      if (!res.ok || !data || typeof data.translated_text !== 'string') {
        const msg = data?.error?.message || data?.message || `Sarvam AI HTTP ${res.status} error.`;
        if (attempt === 0 && res.status >= 500) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        return { ok: false, statusCode: res.status || 502, errorCode: 'PROVIDER_UNAVAILABLE', error: msg };
      }

      return { ok: true, translatedText: data.translated_text };
    } catch (err) {
      const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      console.error('[sarvam] network_failure', { message: err.message });
      return {
        ok: false,
        statusCode: 504,
        errorCode: 'NETWORK_FAILURE',
        error: isTimeout ? 'Sarvam AI translation timed out.' : 'Network error contacting Sarvam AI.'
      };
    }
  }
  return { ok: false, statusCode: 502, errorCode: 'PROVIDER_UNAVAILABLE', error: 'Sarvam AI translation failed.' };
}

export async function handleTranslate(body, fetchImpl = fetch) {
  const target = String(body?.target || '').toLowerCase().trim();
  const source = String(body?.source || 'en').toLowerCase().trim();

  if (!SUPPORTED_TRANSLATE_LANGS.has(target) || !SUPPORTED_TRANSLATE_LANGS.has(source)) {
    return {
      ok: false,
      statusCode: 400,
      errorCode: 'INVALID_PARAMETERS',
      error: 'Source and target languages must be one of: en, te, hi.'
    };
  }

  const rawTexts = Array.isArray(body?.texts) ? body.texts : [];
  if (rawTexts.length === 0 || rawTexts.length > 20) {
    return {
      ok: false,
      statusCode: 400,
      errorCode: 'INVALID_PARAMETERS',
      error: 'Provide between 1 and 20 text items to translate.'
    };
  }

  const texts = rawTexts.map((t) => String(t || '').trim().slice(0, 2500));
  const totalChars = texts.reduce((sum, t) => sum + t.length, 0);
  if (totalChars === 0 || source === target) {
    return { ok: true, source, target, translations: texts, attribution: null, fromCache: true };
  }
  if (totalChars > 8000) {
    return {
      ok: false,
      statusCode: 400,
      errorCode: 'INPUT_TOO_LARGE',
      error: 'Translation input exceeds maximum allowed size.'
    };
  }

  const cacheHash = crypto.createHash('sha256').update(`${source}:${target}:${texts.join('\u0000')}`).digest('hex').slice(0, 24);
  const cacheKey = `tr_sarvam_${source}_${target}_${cacheHash}`;
  const cached = getCache(cacheKey);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  if (inFlightTranslations.has(cacheKey)) {
    return inFlightTranslations.get(cacheKey);
  }

  const cfg = getProviderConfig();
  if (!cfg.keys.sarvam) {
    console.error('[sarvam] missing_api_key', {
      envVar: 'SARVAM_API_KEY',
      present: Boolean(process.env.SARVAM_API_KEY),
      context: cfg.context
    });
    return {
      ok: false,
      statusCode: 503,
      errorCode: 'TRANSLATE_NOT_CONFIGURED',
      error: 'Sarvam AI API key is not configured on the server (SARVAM_API_KEY).'
    };
  }

  const sourceCode = SARVAM_LANG_MAP[source];
  const targetCode = SARVAM_LANG_MAP[target];

  const job = (async () => {
    const translations = [];
    for (const itemText of texts) {
      if (!itemText) {
        translations.push('');
        continue;
      }
      const chunks = chunkTextForSarvam(itemText, CONFIG.SARVAM_MAX_CHARS);
      const translatedChunks = [];
      for (const chunk of chunks) {
        const res = await callSarvamTranslateSingle(cfg.keys.sarvam, chunk, sourceCode, targetCode, fetchImpl);
        if (!res.ok) {
          return res;
        }
        translatedChunks.push(res.translatedText);
      }
      translations.push(translatedChunks.join(' '));
    }

    const result = {
      ok: true,
      source,
      target,
      model: 'mayura:v1',
      translations,
      attribution: 'Translated by Sarvam AI',
      fromCache: false
    };

    setCache(cacheKey, result, CONFIG.CACHE_TTL_TRANSLATE_MS);
    return result;
  })().finally(() => {
    inFlightTranslations.delete(cacheKey);
  });

  inFlightTranslations.set(cacheKey, job);
  return job;
}

/* ==========================================================================
   MULTI-PROVIDER AI ARTICLE SUMMARIZATION
   ========================================================================== */

export async function handleSummarize(body, fetchImpl = fetch) {
  const headline = cleanText(body?.headline || '').slice(0, 240);
  const description = cleanText(body?.description || '').slice(0, 700);
  const publisher = cleanText(body?.publisher || 'Unknown Source').slice(0, 100);
  const publishedAt = cleanText(body?.publishedAt || '');
  const category = cleanText(body?.category || 'general');
  const url = cleanText(body?.url || '');
  const kidsMode = Boolean(body?.kidsMode);
  const id = String(body?.id || buildArticleId('sum', url || headline)).replace(/[^a-zA-Z0-9_-]/g, '');

  if (!headline) {
    return { ok: false, statusCode: 400, errorCode: 'INVALID_PARAMETERS', error: 'Article headline is required.' };
  }

  if (/theguardian\.com/i.test(url) || /guardian/i.test(publisher)) {
    return {
      ok: false,
      statusCode: 403,
      errorCode: 'SOURCE_RESTRICTED',
      error: 'Summary unavailable for this publisher. You can still read the news story.'
    };
  }

  const cacheKey = `sum_${id}_${kidsMode ? 'kids' : 'std'}`;
  const cached = getCache(cacheKey);
  if (cached) {
    return { ...cached, fromCache: true };
  }

  if (inFlightSummaries.has(cacheKey)) {
    return inFlightSummaries.get(cacheKey);
  }

  const job = (async () => {
    const { instructions, input } = buildSummaryPrompt({
      id, headline, description, publisher, publishedAt, category, url, kidsMode
    });

    const result = await runWithAiFallback({
      instructions,
      input,
      schema: SUMMARY_JSON_SCHEMA,
      schemaName: 'newshive_article_summary',
      maxTokens: 450,
      timeoutMs: CONFIG.OPENAI_TIMEOUT_MS,
      fetchImpl,
      validateFn: (raw) => {
        const check = validateSummaryOutput(raw, id);
        return check.ok ? { ok: true, value: check.summary } : check;
      }
    });

    console.log('[summarize] result', {
      id,
      ok: result.ok,
      providerUsed: result.providerUsed || null,
      errorCode: result.errorCode || null,
      attempts: result.diagnostics?.attempts?.length || 0
    });

    if (!result.ok) {
      return {
        ok: false,
        statusCode: 503,
        errorCode: result.errorCode,
        error: result.userMessage || 'Enhanced explanation is temporarily unavailable. You can still read the available news content.',
        diagnostics: result.diagnostics
      };
    }

    const summaryPayload = {
      ok: true,
      id,
      summary: result.data,
      isAiSummary: true,
      kidsMode,
      providerUsed: result.providerUsed,
      providerLabel: result.providerLabel,
      modelUsed: result.modelUsed,
      fallbackTriggered: result.fallbackTriggered,
      diagnostics: result.diagnostics,
      fromCache: false
    };
    setCache(cacheKey, summaryPayload, CONFIG.CACHE_TTL_SUMMARY_MS);
    return summaryPayload;
  })().finally(() => {
    inFlightSummaries.delete(cacheKey);
  });

  inFlightSummaries.set(cacheKey, job);
  return job;
}

/* ==========================================================================
   KIDS MODE CONTENT FILTERING
   ========================================================================== */

export function filterKidsFriendlyArticles(articles) {
  if (!Array.isArray(articles)) return [];
  return articles.filter((art) => {
    if (!art || !art.headline) return false;
    const text = `${art.headline} ${art.description || ''}`;
    if (KIDS_BLOCKED_PATTERN.test(text)) return false;
    return true;
  }).sort((a, b) => {
    const aPref = KIDS_PREFERRED_CATEGORIES.has((a.category || '').toLowerCase()) ? 1 : 0;
    const bPref = KIDS_PREFERRED_CATEGORIES.has((b.category || '').toLowerCase()) ? 1 : 0;
    if (bPref !== aPref) return bPref - aPref;
    return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
  });
}

/* ==========================================================================
   DAILY 5 DIGEST + GK + GOOD NEWS + QUIZ ENGINE
   ========================================================================== */

export async function getDailyDigest({ date, language = 'en', refresh = false, kidsMode = false }, fetchImpl = fetch) {
  const digestDate = sanitizeDate(date) || getTodayDateUtc();
  const cacheKey = `digest_${digestDate}_${language}_${kidsMode ? 'kids' : 'std'}`;

  if (!refresh) {
    const cached = getCache(cacheKey);
    if (cached) {
      return { ...cached, fromCache: true };
    }
  } else {
    const lastRefresh = lastDigestRefreshByKey.get(cacheKey) || 0;
    if (Date.now() - lastRefresh < CONFIG.REFRESH_COOLDOWN_MS) {
      const existing = getCache(cacheKey);
      if (existing) {
        return {
          ...existing,
          fromCache: true,
          cooldownActive: true,
          notice: 'Showing recently generated edition to preserve API credits.'
        };
      }
    }
  }

  if (inFlightDigests.has(cacheKey)) {
    return inFlightDigests.get(cacheKey);
  }

  const jobPromise = buildDailyDigestPipeline(digestDate, language, cacheKey, refresh, kidsMode, fetchImpl)
    .finally(() => {
      inFlightDigests.delete(cacheKey);
    });

  inFlightDigests.set(cacheKey, jobPromise);
  return jobPromise;
}

async function buildDailyDigestPipeline(digestDate, language, cacheKey, refresh, kidsMode, fetchImpl) {
  const [stemRes, worldRes, indiaRes] = await Promise.all([
    fetchDigestCandidates({ category: 'science,technology,health,environment,education', language: 'en' }, { category: 'science', language: 'en' }, fetchImpl),
    fetchDigestCandidates({ category: 'world', language: 'en' }, { category: 'world', language: 'en' }, fetchImpl),
    fetchDigestCandidates({ country: 'in', language: 'en' }, { category: 'india', language: 'en' }, fetchImpl)
  ]);

  let combined = [];
  let providerUsed = null;
  let fallbackTriggered = false;

  if (stemRes.ok) {
    combined = combined.concat(stemRes.articles);
    providerUsed = stemRes.providerUsed;
    fallbackTriggered = stemRes.fallbackTriggered;
  }
  if (worldRes.ok) {
    combined = combined.concat(worldRes.articles);
    if (!providerUsed) providerUsed = worldRes.providerUsed;
  }
  if (indiaRes.ok) {
    combined = combined.concat(indiaRes.articles);
    if (!providerUsed) providerUsed = indiaRes.providerUsed;
  }

  combined = deduplicateArticles(combined);
  combined = sortArticles(combined, 'publishedAt');

  // Exclude Guardian & non-AI-eligible discovery-only items from OpenAI digest input
  let aiEligiblePool = combined.filter((a) => a.aiEligible !== false && !/theguardian\.com/i.test(a.url));
  if (kidsMode) {
    aiEligiblePool = filterKidsFriendlyArticles(aiEligiblePool);
  }

  if (aiEligiblePool.length === 0) {
    return {
      ok: false,
      error: stemRes.error || worldRes.error || indiaRes.error || 'Unable to retrieve eligible news articles for today’s digest.',
      errorCode: stemRes.errorCode || worldRes.errorCode || indiaRes.errorCode || 'PROVIDER_UNAVAILABLE',
      digestDate
    };
  }

  const candidates = selectDiverseCandidates(aiEligiblePool, 12);
  const { instructions, input } = buildDigestPrompt({ digestDate, candidates, kidsMode });

  const aiResult = await runWithAiFallback({
    instructions,
    input,
    schema: DIGEST_JSON_SCHEMA,
    schemaName: 'newshive_daily_digest',
    maxTokens: 4500,
    timeoutMs: CONFIG.OPENAI_TIMEOUT_MS,
    fetchImpl,
    validateFn: (raw) => {
      const grounded = validateAndGroundDigest(raw, candidates, digestDate);
      if (!grounded.stories || grounded.stories.length === 0) {
        return { ok: false, error: 'Digest contained zero grounded stories.' };
      }
      return { ok: true, value: grounded };
    }
  });

  if (!aiResult.ok) {
    return {
      ok: true,
      digestDate,
      kidsMode,
      generatedAt: new Date().toISOString(),
      providerUsed,
      fallbackTriggered,
      aiAvailable: false,
      aiError: 'Daily 5 AI explanations are temporarily unavailable. You can still read today’s news stories below.',
      fallbackArticles: candidates.slice(0, 5),
      readingTimeMinutes: 0,
      stories: [],
      gkFacts: [],
      quiz: [],
      goodNews: []
    };
  }

  const validated = aiResult.data;

  const payload = {
    ok: true,
    digestDate: validated.digestDate,
    kidsMode,
    generatedAt: new Date().toISOString(),
    providerUsed,
    fallbackTriggered,
    aiModel: aiResult.modelUsed,
    aiProviderUsed: aiResult.providerUsed,
    aiProviderLabel: aiResult.providerLabel,
    aiFallbackTriggered: aiResult.fallbackTriggered,
    aiAvailable: true,
    aiError: null,
    readingTimeMinutes: validated.readingTimeMinutes,
    stories: validated.stories,
    gkFacts: validated.gkFacts,
    quiz: validated.quiz,
    goodNews: validated.goodNews,
    sourceArticlesCount: candidates.length,
    fromCache: false
  };

  setCache(cacheKey, payload, CONFIG.CACHE_TTL_DIGEST_MS);
  if (refresh) {
    lastDigestRefreshByKey.set(cacheKey, Date.now());
  }
  return payload;
}

async function fetchDigestCandidates(newsdataCustom, fallbackOptions, fetchImpl) {
  const cfg = getProviderConfig();
  const activeProviders = cfg.priority.filter((name) => cfg.enabled[name] && cfg.keys[name]);

  if (activeProviders.length === 0) {
    return {
      ok: false,
      errorCode: 'NO_PROVIDER_CONFIGURED',
      error: 'No active news providers configured. Set NEWSDATA_API_KEY in Netlify environment variables.'
    };
  }

  const errors = [];
  let lastCode = 'PROVIDER_UNAVAILABLE';
  for (let i = 0; i < activeProviders.length; i++) {
    const provider = activeProviders[i];
    let res;
    if (provider === 'newsdata') {
      res = await fetchFromNewsDataRaw(cfg.keys.newsdata, newsdataCustom, fetchImpl);
    } else if (provider === 'currents') {
      res = await fetchFromCurrents(cfg.keys.currents, fallbackOptions, fetchImpl);
    } else if (provider === 'newscatcher') {
      res = await fetchFromNewsCatcher(cfg.keys.newscatcher, fallbackOptions, fetchImpl);
    } else if (provider === 'gdelt') {
      res = await fetchFromGdelt(fallbackOptions, fetchImpl);
    } else if (provider === 'newsapi') {
      res = await fetchFromNewsAPI(cfg.keys.newsapi, fallbackOptions, fetchImpl);
    } else {
      continue;
    }

    if (res.ok) {
      return {
        ok: true,
        articles: res.articles,
        providerUsed: provider,
        fallbackTriggered: i > 0
      };
    }
    lastCode = res.errorCode || lastCode;
    errors.push(res.error);
  }

  return { ok: false, errorCode: lastCode, error: errors.join(' | ') };
}

function selectDiverseCandidates(articles, limit) {
  const picked = [];
  const seenIds = new Set();
  const categoryCounts = {};

  for (const art of articles) {
    const cat = (art.category || 'general').toLowerCase();
    if ((categoryCounts[cat] || 0) < 2) {
      picked.push(art);
      seenIds.add(art.id);
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
      if (picked.length >= limit) return picked;
    }
  }

  for (const art of articles) {
    if (!seenIds.has(art.id)) {
      picked.push(art);
      if (picked.length >= limit) break;
    }
  }
  return picked;
}

/* ==========================================================================
   SOURCE GROUNDING & DIGEST VALIDATION
   ========================================================================== */

export function validateAndGroundDigest(aiData, candidates, digestDate) {
  const articleMap = new Map(candidates.map((a) => [a.id, a]));
  const usedStoryIds = new Set();
  const stories = [];

  for (const s of (Array.isArray(aiData?.stories) ? aiData.stories : [])) {
    if (stories.length >= 5) break;
    const real = articleMap.get(s?.sourceArticleId);
    if (!real || usedStoryIds.has(real.id)) continue;
    usedStoryIds.add(real.id);

    stories.push({
      id: real.id,
      headline: real.headline,
      category: cleanText(s.topicCategory || real.category || 'World'),
      publisher: real.publisher,
      author: real.author,
      publishedAt: real.publishedAt,
      imageUrl: real.imageUrl,
      url: real.url,
      provider: real.provider,
      isAiExplanation: true,
      explanation: {
        whatHappened: cleanText(s.whatHappened) || real.description || 'Summary based on publisher dispatch.',
        whyItHappened: s.whyItHappened ? cleanText(s.whyItHappened) : null,
        whyItMatters: cleanText(s.whyItMatters),
        whoIsAffected: cleanText(s.whoIsAffected),
        whatToUnderstand: cleanText(s.whatToUnderstand),
        importantFacts: Array.isArray(s.importantFacts) ? s.importantFacts.map(cleanText).filter(Boolean).slice(0, 4) : [],
        keyTerm: (s.keyTerm?.term && s.keyTerm?.definition)
          ? { term: cleanText(s.keyTerm.term), definition: cleanText(s.keyTerm.definition) }
          : null
      },
      isPositiveDevelopment: Boolean(s.isPositiveDevelopment),
      positiveHighlight: (s.isPositiveDevelopment && s.positiveHighlight) ? cleanText(s.positiveHighlight) : null
    });
  }

  const goodNews = stories.filter((st) => st.isPositiveDevelopment).map((st) => ({
    id: `good_${st.id}`,
    storyId: st.id,
    headline: st.headline,
    category: st.category,
    highlight: st.positiveHighlight || st.explanation.whyItMatters,
    publisher: st.publisher,
    publishedAt: st.publishedAt,
    url: st.url,
    imageUrl: st.imageUrl
  }));

  const gkFacts = [];
  for (let i = 0; i < (Array.isArray(aiData?.gkFacts) ? aiData.gkFacts : []).length && gkFacts.length < 5; i++) {
    const f = aiData.gkFacts[i];
    if (!f?.title || !f?.fact || !f?.easyExplanation) continue;
    const linked = f.sourceArticleId ? articleMap.get(f.sourceArticleId) : null;
    gkFacts.push({
      id: `gk_${digestDate}_${i + 1}`,
      title: cleanText(f.title),
      fact: cleanText(f.fact),
      easyExplanation: cleanText(f.easyExplanation),
      whyItMatters: cleanText(f.whyItMatters || ''),
      domain: cleanText(f.domain || 'General Knowledge'),
      sourceArticleId: linked ? linked.id : null,
      sourcePublisher: linked ? linked.publisher : null,
      sourceUrl: linked ? linked.url : null
    });
  }

  const quiz = [];
  for (let i = 0; i < (Array.isArray(aiData?.quiz) ? aiData.quiz : []).length && quiz.length < 5; i++) {
    const q = aiData.quiz[i];
    if (!q?.question || !Array.isArray(q.options) || q.options.length !== 4) continue;
    const cleanOpts = q.options.map(cleanText);
    if (cleanOpts.some((o) => !o)) continue;
    const idx = Number(q.correctIndex);
    if (!Number.isInteger(idx) || idx < 0 || idx > 3) continue;

    const linked = articleMap.get(q.sourceArticleId) || stories[0] || null;
    quiz.push({
      id: `quiz_${digestDate}_${i + 1}`,
      question: cleanText(q.question),
      options: cleanOpts,
      correctIndex: idx,
      explanation: cleanText(q.explanation || ''),
      sourcePublisher: linked ? linked.publisher : null,
      sourceUrl: linked ? linked.url : null
    });
  }

  const wordParts = [];
  stories.forEach((st) => wordParts.push(st.headline, st.explanation.whatHappened, st.explanation.whyItMatters, st.explanation.whatToUnderstand));
  gkFacts.forEach((g) => wordParts.push(g.title, g.fact, g.easyExplanation));
  const totalWords = wordParts.join(' ').trim().split(/\s+/).filter(Boolean).length;

  return {
    digestDate,
    readingTimeMinutes: Math.max(1, Math.round(totalWords / 185)),
    stories,
    gkFacts,
    quiz,
    goodNews
  };
}

/* ==========================================================================
   REGULAR NEWS ENDPOINTS & MULTI-PROVIDER ORCHESTRATION
   ========================================================================== */

export async function getHomepageBundle(fetchImpl = fetch, { kidsMode = false } = {}) {
  const cacheKey = `home_bundle_v3_${kidsMode ? 'kids' : 'std'}`;
  const cached = getCache(cacheKey);
  if (cached) return { ...cached, fromCache: true };

  const topRes = await fetchWithFallback({ category: 'top', kidsMode }, fetchImpl);
  if (!topRes.ok) {
    return { ok: false, error: topRes.error, errorCode: topRes.errorCode, providerErrors: topRes.providerErrors };
  }

  const [indiaRes, worldRes, businessRes, techRes] = await Promise.all([
    fetchWithFallback({ category: 'india', kidsMode }, fetchImpl),
    fetchWithFallback({ category: 'world', kidsMode }, fetchImpl),
    fetchWithFallback({ category: 'business', kidsMode }, fetchImpl),
    fetchWithFallback({ category: 'technology', kidsMode }, fetchImpl)
  ]);

  const bundle = {
    ok: true,
    kidsMode,
    providerUsed: topRes.providerUsed,
    fallbackTriggered: topRes.fallbackTriggered,
    topStories: topRes.articles,
    nextPage: topRes.nextPage,
    sections: {
      india: indiaRes.ok ? indiaRes.articles.slice(0, 4) : [],
      world: worldRes.ok ? worldRes.articles.slice(0, 4) : [],
      business: businessRes.ok ? businessRes.articles.slice(0, 4) : [],
      technology: techRes.ok ? techRes.articles.slice(0, 4) : []
    },
    fetchedAt: new Date().toISOString(),
    fromCache: false
  };

  setCache(cacheKey, bundle, CONFIG.CACHE_TTL_FEED_MS);
  return bundle;
}

export async function getCategoryNews(options, fetchImpl = fetch) {
  const kids = Boolean(options.kidsMode);
  const cacheKey = `cat_${options.category}_${options.page || '1'}_${options.sortBy}_${options.country || 'all'}_${options.language}_${kids ? 'k' : 's'}`;
  const cached = getCache(cacheKey);
  if (cached) return { ...cached, fromCache: true };

  const result = await fetchWithFallback(options, fetchImpl);
  if (result.ok) {
    setCache(cacheKey, result, CONFIG.CACHE_TTL_FEED_MS);
  }
  return { ...result, fromCache: false };
}

export async function searchNews(options, fetchImpl = fetch) {
  const kids = Boolean(options.kidsMode);
  const cacheKey = `srch_${options.query.toLowerCase()}_${options.category}_${options.sortBy}_${options.page || '1'}_${kids ? 'k' : 's'}`;
  const cached = getCache(cacheKey);
  if (cached) return { ...cached, fromCache: true };

  const result = await fetchWithFallback({ ...options, isSearch: true }, fetchImpl);
  if (result.ok) {
    setCache(cacheKey, result, CONFIG.CACHE_TTL_SEARCH_MS);
  }
  return { ...result, fromCache: false };
}

export async function fetchWithFallback(options, fetchImpl = fetch) {
  const cfg = getProviderConfig();
  const providerErrors = [];
  const activeProviders = cfg.priority.filter((name) => cfg.enabled[name]);

  if (activeProviders.length === 0) {
    return {
      ok: false,
      errorCode: 'NO_PROVIDER_CONFIGURED',
      error: 'No active news providers configured.',
      providerErrors: []
    };
  }

  for (let i = 0; i < activeProviders.length; i++) {
    const provider = activeProviders[i];
    let response;

    if (provider === 'newsdata') {
      response = await fetchFromNewsData(cfg.keys.newsdata, options, fetchImpl);
    } else if (provider === 'currents') {
      response = await fetchFromCurrents(cfg.keys.currents, options, fetchImpl);
    } else if (provider === 'newscatcher') {
      response = await fetchFromNewsCatcher(cfg.keys.newscatcher, options, fetchImpl);
    } else if (provider === 'gdelt') {
      response = await fetchFromGdelt(options, fetchImpl);
    } else if (provider === 'newsapi') {
      response = await fetchFromNewsAPI(cfg.keys.newsapi, options, fetchImpl);
    } else {
      continue;
    }

    if (response.ok) {
      let articles = deduplicateArticles(response.articles);
      if (options.kidsMode) {
        articles = filterKidsFriendlyArticles(articles);
      }
      articles = sortArticles(articles, options.sortBy || 'publishedAt');

      return {
        ok: true,
        articles,
        nextPage: response.nextPage || null,
        totalResults: response.totalResults ?? articles.length,
        providerUsed: provider,
        fallbackTriggered: i > 0,
        providerErrors,
        diagnostics: {
          providerUsed: provider,
          requestedCategory: options.category || null,
          httpStatus: response.httpStatus || 200,
          totalResults: response.totalResults ?? articles.length,
          returnedCount: articles.length,
          languageFallbackUsed: Boolean(response.languageFallbackUsed),
          errorCode: null
        }
      };
    }

    providerErrors.push({
      provider,
      reason: response.error,
      errorCode: response.errorCode || 'PROVIDER_UNAVAILABLE',
      statusCode: response.statusCode || null
    });
  }

  const primaryErr = providerErrors[0] || {};
  return {
    ok: false,
    error: primaryErr.reason || 'All configured news providers are currently unavailable.',
    errorCode: primaryErr.errorCode || 'PROVIDER_UNAVAILABLE',
    providerErrors,
    diagnostics: {
      providerUsed: null,
      requestedCategory: options.category || null,
      httpStatus: primaryErr.statusCode || 502,
      totalResults: 0,
      returnedCount: 0,
      languageFallbackUsed: false,
      errorCode: primaryErr.errorCode || 'PROVIDER_UNAVAILABLE'
    }
  };
}

/* ==========================================================================
   PROVIDER 1: NEWSDATA.IO V2
   ========================================================================== */

async function fetchFromNewsData(apiKey, options, fetchImpl) {
  const catConfig = options.category && CATEGORY_MAP[options.category]
    ? CATEGORY_MAP[options.category].newsdata
    : null;

  const language = options.language !== undefined
    ? options.language
    : (catConfig?.language || CONFIG.DEFAULT_LANGUAGE);

  const customParams = {
    language,
    category: catConfig?.category || '',
    country: options.country || catConfig?.country || '',
    page: options.page || ''
  };

  const qTerms = [];
  if (options.query) qTerms.push(options.query);
  if (catConfig?.q) qTerms.push(catConfig.q);
  if (qTerms.length > 0) customParams.q = qTerms.join(' AND ');

  const firstRes = await fetchFromNewsDataRaw(apiKey, customParams, fetchImpl, options.category);

  if (
    firstRes.ok &&
    firstRes.articles.length === 0 &&
    customParams.language &&
    customParams.category &&
    !options.page
  ) {
    const retryRes = await fetchFromNewsDataRaw(apiKey, { ...customParams, language: '' }, fetchImpl, options.category);
    if (retryRes.ok) {
      return { ...retryRes, languageFallbackUsed: true };
    }
  }

  return { ...firstRes, languageFallbackUsed: false };
}

async function fetchFromNewsDataRaw(apiKey, params, fetchImpl, fallbackCategory = '') {
  const query = new URLSearchParams();
  query.set('apikey', apiKey);
  if (params.language) query.set('language', params.language);
  if (params.q) query.set('q', params.q);
  if (params.category) query.set('category', params.category);
  if (params.country) query.set('country', params.country);
  if (params.page && params.page !== '1') query.set('page', params.page);

  const url = `${CONFIG.NEWSDATA_ENDPOINT}?${query.toString()}`;

  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      signal: AbortSignal.timeout(CONFIG.REQUEST_TIMEOUT_MS)
    });

    const data = await res.json().catch(() => null);

    if (res.status === 401 || res.status === 403) {
      console.error('[newsdata] auth_failed', { status: res.status, category: params.category || null });
      return { ok: false, statusCode: res.status, errorCode: 'INVALID_API_KEY', error: 'NewsData.io API key is invalid or unauthorized.' };
    }
    if (res.status === 429) {
      console.error('[newsdata] quota_exhausted', { status: res.status, category: params.category || null });
      return { ok: false, statusCode: res.status, errorCode: 'QUOTA_EXHAUSTED', error: 'NewsData.io daily credit quota or rate limit exceeded.' };
    }
    if (res.status === 422) {
      const msg = data?.results?.message || 'NewsData.io rejected query parameters (HTTP 422).';
      console.error('[newsdata] invalid_params', { status: res.status, category: params.category || null, msg });
      return { ok: false, statusCode: res.status, errorCode: 'INVALID_PARAMETERS', error: msg };
    }
    if (!res.ok) {
      const msg = data?.results?.message || `NewsData.io HTTP ${res.status} error.`;
      console.error('[newsdata] provider_error', { status: res.status, category: params.category || null, msg });
      return { ok: false, statusCode: res.status, errorCode: 'PROVIDER_UNAVAILABLE', error: msg };
    }
    if (!data || data.status !== 'success' || !Array.isArray(data.results)) {
      const msg = data?.results?.message || 'Malformed or error response from NewsData.io.';
      console.error('[newsdata] malformed_response', { status: res.status, statusField: data?.status, msg });
      return { ok: false, statusCode: res.status, errorCode: 'MALFORMED_RESPONSE', error: msg };
    }

    const articles = data.results.map((item) => normalizeNewsDataArticle(item, fallbackCategory)).filter(Boolean);
    const totalResults = data.totalResults ?? data.total_results ?? articles.length;

    return {
      ok: true,
      httpStatus: res.status,
      articles,
      nextPage: data.nextPage || data.next_page || null,
      totalResults
    };
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    console.error('[newsdata] network_failure', { category: params.category || null, message: err.message });
    return {
      ok: false,
      statusCode: 504,
      errorCode: 'NETWORK_FAILURE',
      error: isTimeout ? 'NewsData.io request timed out.' : `Network failure contacting NewsData.io: ${err.message}`
    };
  }
}

function normalizeNewsDataArticle(item, requestedCategory) {
  const articleUrl = item?.url || item?.link || '';
  if (!item || !item.title || !articleUrl) return null;

  let author = '';
  if (Array.isArray(item.creator) && item.creator.length > 0) {
    author = item.creator.filter(Boolean).join(', ');
  } else if (typeof item.creator === 'string') {
    author = item.creator;
  }

  let category = requestedCategory || '';
  if (!category && Array.isArray(item.category) && item.category.length > 0) {
    category = String(item.category[0]).toLowerCase();
  }

  const rawImage = item.media?.image_url || item.image_url || '';
  const rawPublisher = item.source?.name || item.source_name || item.source_id || extractDomain(articleUrl) || 'Unknown Source';
  const rawPubDate = item.published_at || item.pubDate || '';
  const rawId = item.id || item.article_id || articleUrl;

  const rawContent = (item.content && !/ONLY AVAILABLE IN/i.test(item.content)) ? cleanText(item.content) : '';

  return {
    id: buildArticleId('newsdata', rawId),
    headline: cleanText(item.title),
    description: cleanText(item.description || item.meta_description || ''),
    content: rawContent,
    imageUrl: validateImageUrl(rawImage),
    publisher: cleanText(rawPublisher),
    author: cleanText(author),
    publishedAt: parseDateToIso(rawPubDate),
    url: articleUrl,
    language: item.language || 'en',
    country: Array.isArray(item.country) ? (item.country[0] || '') : (item.country || ''),
    category: category || 'general',
    provider: 'newsdata',
    sourceId: item.source_id || item.source?.id || '',
    aiEligible: !/theguardian\.com/i.test(articleUrl)
  };
}

/* ==========================================================================
   PROVIDER 2: CURRENTS API
   ========================================================================== */

export async function fetchFromCurrents(apiKey, options, fetchImpl = fetch) {
  const catConfig = options.category && CATEGORY_MAP[options.category]
    ? CATEGORY_MAP[options.category].currents
    : null;

  const isSearch = Boolean(options.isSearch || options.query || catConfig?.keywords);
  const endpoint = isSearch ? CONFIG.CURRENTS_SEARCH_ENDPOINT : CONFIG.CURRENTS_LATEST_ENDPOINT;

  const query = new URLSearchParams();
  query.set('language', options.language || catConfig?.language || 'en');
  if (catConfig?.category) query.set('category', catConfig.category);
  if (options.country || catConfig?.country) query.set('country', (options.country || catConfig.country).toUpperCase());
  const keywords = [options.query, catConfig?.keywords].filter(Boolean).join(' ');
  if (keywords) query.set('keywords', keywords);

  const pageNum = parseInt(options.page, 10);
  if (!Number.isNaN(pageNum) && pageNum > 0) {
    query.set('page_number', String(pageNum));
  }

  const url = `${endpoint}?${query.toString()}`;

  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { 'Authorization': `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(CONFIG.REQUEST_TIMEOUT_MS)
    });

    const data = await res.json().catch(() => null);

    if (res.status === 401 || res.status === 403) {
      console.error('[currents] auth_failed', { status: res.status });
      return { ok: false, statusCode: res.status, errorCode: 'INVALID_API_KEY', error: 'Currents API key is invalid or unauthorized.' };
    }
    if (res.status === 429) {
      console.error('[currents] quota_exhausted', { status: res.status });
      return { ok: false, statusCode: 429, errorCode: 'QUOTA_EXHAUSTED', error: 'Currents API daily quota exceeded.' };
    }
    if (!res.ok || !data || data.status !== 'ok' || !Array.isArray(data.news)) {
      const msg = data?.message || `Currents API HTTP ${res.status} error.`;
      console.error('[currents] provider_error', { status: res.status, msg });
      return { ok: false, statusCode: res.status || 502, errorCode: 'PROVIDER_UNAVAILABLE', error: msg };
    }

    const articles = data.news.map((item) => normalizeCurrentsArticle(item, options.category)).filter(Boolean);
    const currentPage = (!Number.isNaN(pageNum) && pageNum > 0) ? pageNum : 1;

    return {
      ok: true,
      httpStatus: res.status,
      articles,
      nextPage: articles.length >= 20 ? String(currentPage + 1) : null,
      totalResults: articles.length
    };
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    console.error('[currents] network_failure', { message: err.message });
    return {
      ok: false,
      statusCode: 504,
      errorCode: 'NETWORK_FAILURE',
      error: isTimeout ? 'Currents API request timed out.' : `Currents API request failed: ${err.message}`
    };
  }
}

function normalizeCurrentsArticle(item, requestedCategory) {
  if (!item || !item.title || !item.url) return null;
  const rawImg = (item.image && item.image !== 'None') ? item.image : '';
  const domain = extractDomain(item.url);

  return {
    id: buildArticleId('currents', item.id || item.url),
    headline: cleanText(item.title),
    description: cleanText(item.description || ''),
    imageUrl: validateImageUrl(rawImg),
    publisher: cleanText(domain || item.author || 'Currents Wire'),
    author: cleanText(item.author || ''),
    publishedAt: parseDateToIso(item.published),
    url: item.url,
    language: item.language || 'en',
    country: '',
    category: requestedCategory || (Array.isArray(item.category) ? (item.category[0] || 'general') : 'general'),
    provider: 'currents',
    sourceId: domain,
    aiEligible: false // Respect Currents attribution & licensing terms
  };
}

/* ==========================================================================
   PROVIDER 3: NEWSCATCHER NEWS API V3 (x-api-token, 1 req/sec, 10k/30d free)
   ========================================================================== */

export async function fetchFromNewsCatcher(apiKey, options, fetchImpl = fetch) {
  const catConfig = options.category && CATEGORY_MAP[options.category]
    ? CATEGORY_MAP[options.category].gdelt
    : null;

  const q = options.query || catConfig?.query || (options.category === 'india' ? 'India' : 'world OR science OR technology');
  const pageNum = parseInt(options.page, 10);

  const body = {
    q,
    lang: options.language || 'en',
    page_size: 10,
    page: (!Number.isNaN(pageNum) && pageNum > 0) ? pageNum : 1
  };
  if (options.country || options.category === 'india') {
    body.countries = (options.country || 'IN').toUpperCase();
  }

  try {
    const res = await fetchImpl(CONFIG.NEWSCATCHER_SEARCH_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-token': apiKey
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(CONFIG.REQUEST_TIMEOUT_MS)
    });

    const data = await res.json().catch(() => null);

    if (res.status === 401 || res.status === 403) {
      console.error('[newscatcher] auth_failed', { status: res.status });
      return { ok: false, statusCode: res.status, errorCode: 'INVALID_API_KEY', error: 'NewsCatcher API key is invalid or unauthorized.' };
    }
    if (res.status === 429) {
      console.error('[newscatcher] rate_or_quota', { status: res.status });
      return { ok: false, statusCode: 429, errorCode: 'QUOTA_EXHAUSTED', error: 'NewsCatcher rate limit (1 req/s) or credit limit reached.' };
    }
    if (!res.ok || !data || !Array.isArray(data.articles)) {
      return { ok: false, statusCode: res.status || 502, errorCode: 'PROVIDER_UNAVAILABLE', error: data?.message || `NewsCatcher HTTP ${res.status} error.` };
    }

    const articles = data.articles.map((item) => normalizeNewsCatcherArticle(item, options.category)).filter(Boolean);
    const totalPages = data.total_pages || 1;
    const nextPage = body.page < totalPages ? String(body.page + 1) : null;

    return {
      ok: true,
      httpStatus: res.status,
      articles,
      nextPage,
      totalResults: data.total_hits ?? articles.length
    };
  } catch (err) {
    const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    console.error('[newscatcher] network_failure', { message: err.message });
    return {
      ok: false,
      statusCode: 504,
      errorCode: 'NETWORK_FAILURE',
      error: isTimeout ? 'NewsCatcher request timed out.' : `NewsCatcher request failed: ${err.message}`
    };
  }
}

function normalizeNewsCatcherArticle(item, requestedCategory) {
  if (!item || !item.title || !item.link) return null;
  const domain = cleanText(item.domain_url || item.clean_url || extractDomain(item.link));
  return {
    id: buildArticleId('newscatcher', item.id || item.link),
    headline: cleanText(item.title),
    description: cleanText(item.summary || item.excerpt || ''),
    content: '', // Free plan provides metadata, summaries & snippets only
    imageUrl: validateImageUrl(item.media),
    publisher: cleanText(item.name_source || domain || 'NewsCatcher Source'),
    publisherDomain: domain,
    author: cleanText(item.author || ''),
    publishedAt: parseDateToIso(item.published_date),
    url: item.link,
    language: item.language || 'en',
    country: cleanText(item.country || ''),
    category: requestedCategory || (item.topic ? String(item.topic).toLowerCase() : 'world'),
    provider: 'newscatcher',
    sourceId: domain,
    aiEligible: false // Respect NewsCatcher free-plan licensing terms
  };
}

/* ==========================================================================
   PROVIDER 4: GDELT DOC 2.0 API (No API key required; article-discovery source)
   ========================================================================== */

let gdeltCooldownUntil = 0;

export async function fetchFromGdelt(options, fetchImpl = fetch) {
  if (Date.now() < gdeltCooldownUntil) {
    return { ok: false, statusCode: 429, errorCode: 'QUOTA_EXHAUSTED', error: 'GDELT cooldown active after rate limit.' };
  }

  const catConfig = options.category && CATEGORY_MAP[options.category]
    ? CATEGORY_MAP[options.category].gdelt
    : null;

  const qTerms = [];
  if (options.query) qTerms.push(`(${options.query})`);
  if (catConfig?.query) qTerms.push(`(${catConfig.query})`);
  if (qTerms.length === 0) qTerms.push('(world OR science OR technology)');
  qTerms.push('sourcelang:english');

  const query = new URLSearchParams({
    query: qTerms.join(' '),
    mode: 'ArtList',
    format: 'json',
    sort: 'DateDesc',
    timespan: '72h',
    maxrecords: '20'
  });

  const url = `${CONFIG.GDELT_DOC_ENDPOINT}?${query.toString()}`;

  // Controlled exponential backoff: max 1 retry (500ms) for timeout / 5xx; never retry 429
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchImpl(url, {
        method: 'GET',
        signal: AbortSignal.timeout(CONFIG.REQUEST_TIMEOUT_MS)
      });

      if (res.status === 429) {
        gdeltCooldownUntil = Date.now() + 60 * 1000;
        console.error('[gdelt] rate_limited_cooldown', { cooldownSeconds: 60 });
        return { ok: false, statusCode: 429, errorCode: 'QUOTA_EXHAUSTED', error: 'GDELT rate limit reached.' };
      }
      if (res.status >= 500 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      if (!res.ok) {
        return { ok: false, statusCode: res.status, errorCode: 'PROVIDER_UNAVAILABLE', error: `GDELT HTTP ${res.status} error.` };
      }

      const data = await res.json().catch(() => null);
      if (!data || !Array.isArray(data.articles)) {
        return { ok: false, statusCode: res.status, errorCode: 'MALFORMED_RESPONSE', error: 'Malformed response from GDELT DOC 2.0.' };
      }

      const articles = data.articles.map((item) => normalizeGdeltArticle(item, options.category)).filter(Boolean);
      return {
        ok: true,
        httpStatus: res.status,
        articles,
        nextPage: null,
        totalResults: articles.length
      };
    } catch (err) {
      const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      console.error('[gdelt] network_failure', { message: err.message });
      return {
        ok: false,
        statusCode: 504,
        errorCode: 'NETWORK_FAILURE',
        error: isTimeout ? 'GDELT request timed out.' : `GDELT request failed: ${err.message}`
      };
    }
  }
  return { ok: false, statusCode: 502, errorCode: 'PROVIDER_UNAVAILABLE', error: 'GDELT request failed.' };
}

function normalizeGdeltArticle(item, requestedCategory) {
  if (!item || !item.title || !item.url) return null;
  const domain = cleanText(item.domain || extractDomain(item.url));
  return {
    id: buildArticleId('gdelt', item.url),
    headline: cleanText(item.title),
    description: '', // GDELT is an article-discovery source, not full article content
    content: '',
    imageUrl: validateImageUrl(item.socialimage),
    publisher: domain || 'Global Source',
    publisherDomain: domain,
    author: '',
    publishedAt: parseGdeltDate(item.seendate),
    url: item.url,
    language: item.language || 'en',
    country: cleanText(item.sourcecountry || ''),
    category: requestedCategory || 'world',
    provider: 'gdelt',
    sourceId: domain,
    aiEligible: false // Discovery-only source
  };
}

function parseGdeltDate(seenDate) {
  if (!seenDate) return new Date().toISOString();
  // Format: YYYYMMDDTHHMMSSZ
  const m = String(seenDate).match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (m) {
    return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;
  }
  return parseDateToIso(seenDate);
}

/* ==========================================================================
   PROVIDER 4: NEWSAPI.ORG (Optional Licensed Secondary Provider)
   ========================================================================== */

async function fetchFromNewsAPI(apiKey, options, fetchImpl) {
  const catConfig = options.category && CATEGORY_MAP[options.category]
    ? CATEGORY_MAP[options.category].newsapi
    : null;
  const useEverything = Boolean(options.isSearch || catConfig?.endpoint === 'everything');

  const query = new URLSearchParams();
  query.set('pageSize', String(CONFIG.DEFAULT_PAGE_SIZE));

  const pageNum = parseInt(options.page, 10);
  if (!Number.isNaN(pageNum) && pageNum > 0) query.set('page', String(pageNum));

  let endpoint;
  if (useEverything) {
    endpoint = CONFIG.NEWSAPI_EVERYTHING_ENDPOINT;
    const qTerms = [];
    if (options.query) qTerms.push(`(${options.query})`);
    if (catConfig?.q) qTerms.push(`(${catConfig.q})`);
    if (qTerms.length === 0) qTerms.push('news');
    query.set('q', qTerms.join(' AND '));
    query.set('language', options.language || 'en');
    query.set('sortBy', mapNewsApiSort(options.sortBy));
  } else {
    endpoint = CONFIG.NEWSAPI_TOP_ENDPOINT;
    if (options.query) query.set('q', options.query);
    const country = options.country || catConfig?.country || '';
    if (country) query.set('country', country);
    if (catConfig?.category) query.set('category', catConfig.category);
    if (!country && !catConfig?.category && !options.query) query.set('language', options.language || 'en');
  }

  try {
    const res = await fetchImpl(`${endpoint}?${query.toString()}`, {
      method: 'GET',
      headers: { 'X-Api-Key': apiKey },
      signal: AbortSignal.timeout(CONFIG.REQUEST_TIMEOUT_MS)
    });

    const data = await res.json().catch(() => null);
    if (res.status === 401 || res.status === 403 || res.status === 426) {
      return { ok: false, statusCode: res.status, errorCode: 'INVALID_API_KEY', error: 'NewsAPI.org authentication or plan restriction.' };
    }
    if (res.status === 429) {
      return { ok: false, statusCode: 429, errorCode: 'QUOTA_EXHAUSTED', error: 'NewsAPI.org rate limit or quota exceeded.' };
    }
    if (!res.ok || !data || data.status !== 'ok') {
      return { ok: false, statusCode: res.status, errorCode: 'PROVIDER_UNAVAILABLE', error: data?.message || `NewsAPI.org HTTP ${res.status} error.` };
    }

    const rawArticles = Array.isArray(data.articles) ? data.articles : [];
    const articles = rawArticles.map((item) => normalizeNewsAPIArticle(item, options.category)).filter(Boolean);
    const currentPage = (!Number.isNaN(pageNum) && pageNum > 0) ? pageNum : 1;
    const hasMore = (currentPage * CONFIG.DEFAULT_PAGE_SIZE) < (data.totalResults || 0);

    return { ok: true, httpStatus: res.status, articles, nextPage: hasMore ? String(currentPage + 1) : null, totalResults: data.totalResults ?? articles.length };
  } catch (err) {
    return { ok: false, statusCode: 504, errorCode: 'NETWORK_FAILURE', error: `NewsAPI.org request failed: ${err.message}` };
  }
}

function normalizeNewsAPIArticle(item, requestedCategory) {
  if (!item || !item.title || !item.url || item.title === '[Removed]') return null;
  return {
    id: buildArticleId('newsapi', item.url),
    headline: cleanText(item.title),
    description: cleanText(item.description || ''),
    imageUrl: validateImageUrl(item.urlToImage),
    publisher: cleanText(item.source?.name || 'Unknown Source'),
    author: cleanText(item.author || ''),
    publishedAt: parseDateToIso(item.publishedAt),
    url: item.url,
    language: 'en',
    country: '',
    category: requestedCategory || 'general',
    provider: 'newsapi',
    sourceId: item.source?.id || '',
    aiEligible: !/theguardian\.com/i.test(item.url)
  };
}

function mapNewsApiSort(sortBy) {
  if (sortBy === 'relevance') return 'relevancy';
  if (sortBy === 'popularity') return 'popularity';
  return 'publishedAt';
}

/* ==========================================================================
   HELPERS: DEDUPLICATION, SORTING, SANITIZATION, CACHE, RATE LIMIT
   ========================================================================== */

export function deduplicateArticles(articles) {
  const seenUrls = new Set();
  const seenTitles = new Set();
  const unique = [];

  for (const art of articles) {
    const normUrl = art.url.split('?')[0].replace(/\/+$/, '').toLowerCase();
    const normTitle = art.headline.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64);

    if (seenUrls.has(normUrl) || (normTitle.length > 15 && seenTitles.has(normTitle))) {
      continue;
    }
    seenUrls.add(normUrl);
    if (normTitle) seenTitles.add(normTitle);
    unique.push(art);
  }
  return unique;
}

export function sortArticles(articles, sortBy) {
  if (sortBy === 'relevance') return articles;
  return [...articles].sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());
}

function buildArticleId(provider, rawId) {
  return crypto.createHash('md5').update(`${provider}:${rawId}`).digest('hex').slice(0, 16);
}

function extractDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

function decodeHtmlEntities(str) {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function parseDateToIso(dateStr) {
  if (!dateStr) return new Date().toISOString();
  let normalized = String(dateStr).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(normalized)) {
    normalized = normalized.replace(' ', 'T') + 'Z';
  }
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function validateImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

function cleanText(str) {
  if (!str) return '';
  return String(str).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

function sanitizeSlug(str) {
  return String(str || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
}

function sanitizeCode(str) {
  return String(str || '').toLowerCase().replace(/[^a-z,]/g, '').slice(0, 20);
}

function sanitizePage(str) {
  return String(str || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
}

function sanitizeDate(str) {
  const s = String(str || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function getTodayDateUtc() {
  return new Date().toISOString().slice(0, 10);
}

function getCache(key) {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCache(key, value, ttlMs) {
  if (responseCache.size > 300) {
    const oldestKey = responseCache.keys().next().value;
    responseCache.delete(oldestKey);
  }
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function checkRateLimit(ip) {
  const now = Date.now();
  const entry = rateLimitStore.get(ip);
  if (!entry || now > entry.resetAt) {
    rateLimitStore.set(ip, { count: 1, resetAt: now + CONFIG.RATE_LIMIT_WINDOW_MS });
    return { allowed: true };
  }
  if (entry.count >= CONFIG.RATE_LIMIT_MAX_REQ) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count += 1;
  return { allowed: true };
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders
    }
  });
}

export function __clearCachesForTest() {
  responseCache.clear();
  rateLimitStore.clear();
  inFlightDigests.clear();
  inFlightSummaries.clear();
  inFlightTranslations.clear();
  lastDigestRefreshByKey.clear();
  gdeltCooldownUntil = 0;
}
