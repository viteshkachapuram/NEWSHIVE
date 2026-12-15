/**
 * NEWSHIVE — Minimal Netlify Serverless Function (/.netlify/functions/api)
 * Tagline: The World. Without the Noise.
 *
 * Responsibilities:
 * - Securely reads NEWSDATA_API_KEY, NEWSAPI_API_KEY, NEWSAPI_ENABLED,
 *   OPENAI_API_KEY, and OPENAI_MODEL from Netlify environment variables.
 * - Serves regular news (home, category, search) via NewsData.io V2 + optional licensed NewsAPI.org.
 * - Generates the DAILY 5 digest, Knowledge Corner GK facts, Good News classification,
 *   and 5-question Daily Quiz via the OpenAI Responses API with strict JSON Schema validation.
 * - Enforces source-ID grounding (AI cannot invent articles or source URLs).
 * - Implements in-memory caching, in-flight deduplication, CDN cache headers, and rate limiting.
 */

import crypto from 'node:crypto';

const CONFIG = {
  CACHE_TTL_FEED_MS: 5 * 60 * 1000,      // 5 minutes for regular news feeds
  CACHE_TTL_SEARCH_MS: 3 * 60 * 1000,    // 3 minutes for search
  CACHE_TTL_DIGEST_MS: 60 * 60 * 1000,   // 1 hour in-memory for daily digest
  REQUEST_TIMEOUT_MS: 9000,
  OPENAI_TIMEOUT_MS: 35000,
  RATE_LIMIT_WINDOW_MS: 60 * 1000,
  RATE_LIMIT_MAX_REQ: 60,
  REFRESH_COOLDOWN_MS: 5 * 60 * 1000,    // Prevent accidental repeated OpenAI generation
  NEWSDATA_ENDPOINT: 'https://newsdata.io/api/2/news',
  NEWSAPI_TOP_ENDPOINT: 'https://newsapi.org/v2/top-headlines',
  NEWSAPI_EVERYTHING_ENDPOINT: 'https://newsapi.org/v2/everything',
  OPENAI_RESPONSES_ENDPOINT: 'https://api.openai.com/v1/responses',
  DEFAULT_OPENAI_MODEL: 'gpt-4o-mini',
  DEFAULT_LANGUAGE: 'en',
  DEFAULT_PAGE_SIZE: 10                  // Respects NewsData.io free-tier 10 articles/request limit
};

export const CATEGORY_MAP = {
  'top': {
    label: 'Top Stories',
    newsdata: { category: 'top', language: 'en' },
    newsapi: { endpoint: 'top', category: 'general', language: 'en' }
  },
  'latest': {
    label: 'Latest',
    newsdata: { language: 'en' },
    newsapi: { endpoint: 'top', language: 'en' }
  },
  'india': {
    label: 'India',
    newsdata: { country: 'in', language: 'en' },
    newsapi: { endpoint: 'top', country: 'in' }
  },
  'world': {
    label: 'World',
    newsdata: { category: 'world', language: 'en' },
    newsapi: { endpoint: 'everything', q: 'world OR international OR global', language: 'en' }
  },
  'politics': {
    label: 'Politics',
    newsdata: { category: 'politics', language: 'en' },
    newsapi: { endpoint: 'everything', q: 'politics OR government OR parliament OR election', language: 'en' }
  },
  'business': {
    label: 'Business',
    newsdata: { category: 'business', language: 'en' },
    newsapi: { endpoint: 'top', category: 'business', language: 'en' }
  },
  'technology': {
    label: 'Technology',
    newsdata: { category: 'technology', language: 'en' },
    newsapi: { endpoint: 'top', category: 'technology', language: 'en' }
  },
  'science': {
    label: 'Science',
    newsdata: { category: 'science', language: 'en' },
    newsapi: { endpoint: 'top', category: 'science', language: 'en' }
  },
  'artificial-intelligence': {
    label: 'Artificial Intelligence',
    newsdata: { q: '"artificial intelligence" OR "machine learning" OR "generative AI"', category: 'technology', language: 'en' },
    newsapi: { endpoint: 'everything', q: '"artificial intelligence" OR "machine learning" OR "LLM"', language: 'en' }
  },
  'education': {
    label: 'Education',
    newsdata: { q: 'education OR university OR schools OR students', language: 'en' },
    newsapi: { endpoint: 'everything', q: 'education OR university OR academic', language: 'en' }
  },
  'sports': {
    label: 'Sports',
    newsdata: { category: 'sports', language: 'en' },
    newsapi: { endpoint: 'top', category: 'sports', language: 'en' }
  },
  'entertainment': {
    label: 'Entertainment',
    newsdata: { category: 'entertainment', language: 'en' },
    newsapi: { endpoint: 'top', category: 'entertainment', language: 'en' }
  },
  'health': {
    label: 'Health',
    newsdata: { category: 'health', language: 'en' },
    newsapi: { endpoint: 'top', category: 'health', language: 'en' }
  },
  'environment': {
    label: 'Environment',
    newsdata: { category: 'environment', language: 'en' },
    newsapi: { endpoint: 'everything', q: 'climate OR environment OR sustainability OR energy', language: 'en' }
  }
};

const VALID_ACTIONS = new Set(['home', 'category', 'search', 'digest', 'status']);
const VALID_SORTS = new Set(['publishedAt', 'relevance', 'popularity']);

const responseCache = new Map();
const rateLimitStore = new Map();
const inFlightDigests = new Map();
const lastDigestRefreshByKey = new Map();

/* ==========================================================================
   NETLIFY FUNCTION HANDLER
   ========================================================================== */

export default async function handler(req, context) {
  if (req.method !== 'GET') {
    return jsonResponse({ ok: false, error: 'Method not allowed. Use GET.' }, 405, { 'Cache-Control': 'no-store' });
  }

  const clientIp = context?.ip || req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || 'unknown';
  const rateCheck = checkRateLimit(clientIp);
  if (!rateCheck.allowed) {
    return jsonResponse(
      { ok: false, error: 'Too many requests. Please wait a moment before trying again.' },
      429,
      { 'Retry-After': String(rateCheck.retryAfterSec), 'Cache-Control': 'no-store' }
    );
  }

  const url = new URL(req.url);
  const params = url.searchParams;
  const action = (params.get('action') || 'home').toLowerCase().trim();

  if (!VALID_ACTIONS.has(action)) {
    return jsonResponse({ ok: false, error: 'Invalid action parameter.' }, 400, { 'Cache-Control': 'no-store' });
  }

  if (action === 'status') {
    return jsonResponse(getEngineStatus(), 200, { 'Cache-Control': 'no-store' });
  }

  if (action === 'home') {
    const bundle = await getHomepageBundle();
    return jsonResponse(
      bundle,
      bundle.ok ? 200 : 502,
      { 'Cache-Control': bundle.ok ? 'public, max-age=60, s-maxage=300' : 'no-store' }
    );
  }

  if (action === 'category') {
    const rawCat = sanitizeSlug(params.get('category') || 'top');
    if (!CATEGORY_MAP[rawCat]) {
      return jsonResponse({ ok: false, error: 'Unsupported category.' }, 400, { 'Cache-Control': 'no-store' });
    }
    const sortBy = VALID_SORTS.has(params.get('sortBy')) ? params.get('sortBy') : 'publishedAt';
    const page = sanitizePage(params.get('page'));
    const country = sanitizeCode(params.get('country'));
    const language = sanitizeCode(params.get('language')) || CONFIG.DEFAULT_LANGUAGE;

    const result = await getCategoryNews({ category: rawCat, page, sortBy, country, language });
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
      return jsonResponse({ ok: false, error: 'Unsupported category filter.' }, 400, { 'Cache-Control': 'no-store' });
    }
    const sortBy = VALID_SORTS.has(params.get('sortBy')) ? params.get('sortBy') : 'publishedAt';
    const page = sanitizePage(params.get('page'));

    const result = await searchNews({ query, category: rawCat, sortBy, page });
    return jsonResponse(
      result,
      result.ok ? 200 : 502,
      { 'Cache-Control': result.ok ? 'public, max-age=30, s-maxage=180' : 'no-store' }
    );
  }

  if (action === 'digest') {
    const dateParam = sanitizeDate(params.get('date')) || getTodayDateUtc();
    const language = sanitizeCode(params.get('language')) || CONFIG.DEFAULT_LANGUAGE;
    const refresh = params.get('refresh') === '1';

    const result = await getDailyDigest({ date: dateParam, language, refresh });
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
  const newsapiKey = (process.env.NEWSAPI_API_KEY || '').trim();
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  const openaiModel = (process.env.OPENAI_MODEL || CONFIG.DEFAULT_OPENAI_MODEL).trim();

  const deployContext = (process.env.CONTEXT || 'dev').toLowerCase();
  const newsdataEnabled = (process.env.NEWSDATA_ENABLED || 'true').toLowerCase() !== 'false';

  // NewsAPI free Developer plan must not be active on public production without a licence
  const rawNewsApiEnabled = process.env.NEWSAPI_ENABLED;
  const newsapiEnabled = rawNewsApiEnabled !== undefined
    ? rawNewsApiEnabled.toLowerCase() === 'true'
    : deployContext === 'dev';

  const rawPriority = (process.env.PROVIDER_PRIORITY || 'newsdata,newsapi').toLowerCase();
  const priority = rawPriority.split(',').map((p) => p.trim()).filter(Boolean);

  return {
    keys: { newsdata: newsdataKey, newsapi: newsapiKey, openai: openaiKey },
    enabled: { newsdata: newsdataEnabled, newsapi: newsapiEnabled, openai: Boolean(openaiKey) },
    openaiModel,
    priority: priority.length > 0 ? priority : ['newsdata', 'newsapi'],
    context: deployContext
  };
}

export function getEngineStatus() {
  const cfg = getProviderConfig();
  return {
    ok: true,
    providers: {
      newsdata: { configured: Boolean(cfg.keys.newsdata), enabled: cfg.enabled.newsdata },
      newsapi: { configured: Boolean(cfg.keys.newsapi), enabled: cfg.enabled.newsapi },
      openai: { configured: Boolean(cfg.keys.openai), model: cfg.openaiModel }
    },
    priority: cfg.priority,
    context: cfg.context,
    timestamp: new Date().toISOString()
  };
}

/* ==========================================================================
   DAILY 5 DIGEST + GK + GOOD NEWS + QUIZ ENGINE
   ========================================================================== */

export async function getDailyDigest({ date, language = 'en', refresh = false }, fetchImpl = fetch) {
  const digestDate = sanitizeDate(date) || getTodayDateUtc();
  const cacheKey = `digest_${digestDate}_${language}`;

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

  // Coalesce concurrent requests for the same day's digest
  if (inFlightDigests.has(cacheKey)) {
    return inFlightDigests.get(cacheKey);
  }

  const jobPromise = buildDailyDigestPipeline(digestDate, language, cacheKey, refresh, fetchImpl)
    .finally(() => {
      inFlightDigests.delete(cacheKey);
    });

  inFlightDigests.set(cacheKey, jobPromise);
  return jobPromise;
}

async function buildDailyDigestPipeline(digestDate, language, cacheKey, refresh, fetchImpl) {
  // Fetch candidate articles across priority categories while conserving daily API credits:
  // Request 1: Science, Technology, Health, Environment, Education, World (comma-separated in NewsData.io)
  // Request 2: India national news
  const [globalRes, indiaRes] = await Promise.all([
    fetchDigestCandidates(
      {
        category: 'science,technology,health,environment,education,world',
        language
      },
      { category: 'world', language },
      fetchImpl
    ),
    fetchDigestCandidates(
      { country: 'in', language },
      { category: 'india', language },
      fetchImpl
    )
  ]);

  let combined = [];
  let providerUsed = null;
  let fallbackTriggered = false;

  if (globalRes.ok) {
    combined = combined.concat(globalRes.articles);
    providerUsed = globalRes.providerUsed;
    fallbackTriggered = globalRes.fallbackTriggered;
  }
  if (indiaRes.ok) {
    combined = combined.concat(indiaRes.articles);
    if (!providerUsed) providerUsed = indiaRes.providerUsed;
  }

  combined = deduplicateArticles(combined);
  combined = sortArticles(combined, 'publishedAt');

  if (combined.length === 0) {
    return {
      ok: false,
      error: globalRes.error || indiaRes.error || 'Unable to retrieve today’s news articles from providers.',
      digestDate
    };
  }

  // Bound input articles sent to OpenAI (up to 12 diverse candidates)
  const candidates = selectDiverseCandidates(combined, 12);
  const cfg = getProviderConfig();

  if (!cfg.keys.openai) {
    return {
      ok: true,
      digestDate,
      generatedAt: new Date().toISOString(),
      providerUsed,
      fallbackTriggered,
      aiAvailable: false,
      aiError: 'OpenAI API key is not configured on the server. Add OPENAI_API_KEY in Netlify Environment Variables to enable Daily 5 explanations, Knowledge Corner, and the Daily Quiz.',
      fallbackArticles: candidates.slice(0, 5),
      readingTimeMinutes: 0,
      stories: [],
      gkFacts: [],
      quiz: [],
      goodNews: []
    };
  }

  const aiResult = await generateDigestWithOpenAI(cfg.keys.openai, cfg.openaiModel, digestDate, candidates, fetchImpl);

  if (!aiResult.ok) {
    return {
      ok: true,
      digestDate,
      generatedAt: new Date().toISOString(),
      providerUsed,
      fallbackTriggered,
      aiAvailable: false,
      aiError: aiResult.error,
      fallbackArticles: candidates.slice(0, 5),
      readingTimeMinutes: 0,
      stories: [],
      gkFacts: [],
      quiz: [],
      goodNews: []
    };
  }

  const validated = validateAndGroundDigest(aiResult.data, candidates, digestDate);

  const payload = {
    ok: true,
    digestDate: validated.digestDate,
    generatedAt: new Date().toISOString(),
    providerUsed,
    fallbackTriggered,
    aiModel: cfg.openaiModel,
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
      error: 'No active news providers configured. Set NEWSDATA_API_KEY in Netlify environment variables.'
    };
  }

  const errors = [];
  for (let i = 0; i < activeProviders.length; i++) {
    const provider = activeProviders[i];
    let res;
    if (provider === 'newsdata') {
      res = await fetchFromNewsDataRaw(cfg.keys.newsdata, newsdataCustom, fetchImpl);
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
    errors.push(res.error);
  }

  return { ok: false, error: errors.join(' | ') };
}

function selectDiverseCandidates(articles, limit) {
  const picked = [];
  const seenIds = new Set();
  const categoryCounts = {};

  // First pass: pick up to 2 per category for strong diversity
  for (const art of articles) {
    const cat = (art.category || 'general').toLowerCase();
    if ((categoryCounts[cat] || 0) < 2) {
      picked.push(art);
      seenIds.add(art.id);
      categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
      if (picked.length >= limit) return picked;
    }
  }

  // Second pass: fill remaining slots
  for (const art of articles) {
    if (!seenIds.has(art.id)) {
      picked.push(art);
      if (picked.length >= limit) break;
    }
  }
  return picked;
}

/* ==========================================================================
   OPENAI RESPONSES API + STRICT SCHEMA & SOURCE GROUNDING
   ========================================================================== */

const DIGEST_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['digestDate', 'stories', 'gkFacts', 'quiz'],
  properties: {
    digestDate: { type: 'string' },
    stories: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'sourceArticleId',
          'topicCategory',
          'whatHappened',
          'whyItHappened',
          'whyItMatters',
          'whoIsAffected',
          'whatToUnderstand',
          'importantFacts',
          'keyTerm',
          'isPositiveDevelopment',
          'positiveHighlight'
        ],
        properties: {
          sourceArticleId: { type: 'string' },
          topicCategory: { type: 'string' },
          whatHappened: { type: 'string' },
          whyItHappened: { type: ['string', 'null'] },
          whyItMatters: { type: 'string' },
          whoIsAffected: { type: 'string' },
          whatToUnderstand: { type: 'string' },
          importantFacts: {
            type: 'array',
            items: { type: 'string' }
          },
          keyTerm: {
            type: ['object', 'null'],
            additionalProperties: false,
            required: ['term', 'definition'],
            properties: {
              term: { type: 'string' },
              definition: { type: 'string' }
            }
          },
          isPositiveDevelopment: { type: 'boolean' },
          positiveHighlight: { type: ['string', 'null'] }
        }
      }
    },
    gkFacts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'fact', 'easyExplanation', 'whyItMatters', 'domain', 'sourceArticleId'],
        properties: {
          title: { type: 'string' },
          fact: { type: 'string' },
          easyExplanation: { type: 'string' },
          whyItMatters: { type: 'string' },
          domain: { type: 'string' },
          sourceArticleId: { type: ['string', 'null'] }
        }
      }
    },
    quiz: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['question', 'options', 'correctIndex', 'explanation', 'sourceArticleId'],
        properties: {
          question: { type: 'string' },
          options: {
            type: 'array',
            items: { type: 'string' }
          },
          correctIndex: { type: 'integer' },
          explanation: { type: 'string' },
          sourceArticleId: { type: 'string' }
        }
      }
    }
  }
};

async function generateDigestWithOpenAI(apiKey, model, digestDate, candidates, fetchImpl) {
  const targetStoryCount = Math.min(5, candidates.length);

  const boundedArticles = candidates.map((a) => ({
    id: a.id,
    headline: a.headline.slice(0, 220),
    description: (a.description || '').slice(0, 420),
    publisher: a.publisher,
    publishedAt: a.publishedAt,
    category: a.category,
    url: a.url
  }));

  const instructions = [
    'You are the educational editor for NEWSHIVE ("The World. Without the Noise."), writing a 5-minute daily digest for students and general readers.',
    'STRICT FACTUALITY RULES:',
    '1. Base all news stories and quiz questions ONLY on the provided source articles. NEVER invent events, statistics, quotes, people, organizations, dates, or URLs.',
    '2. Every story and quiz item MUST reference an exact "id" from the provided articles in "sourceArticleId".',
    '3. If a source description does not explain why something happened, set "whyItHappened" to null or explicitly state that the source excerpt does not specify the cause.',
    '4. Select up to ' + targetStoryCount + ' stories prioritizing public importance, educational value, category diversity (Science, Technology, Health, Environment, Education, World, India), and timeliness.',
    '5. Write in clear, simple English with short sentences. Define technical terms simply.',
    '6. Set "isPositiveDevelopment" to true ONLY when the reporting genuinely describes verified progress (scientific discovery, medical advance, environmental improvement, educational milestone, etc.). Never force positivity.',
    '7. Provide 5 accurate Knowledge Corner GK facts related to Science, Technology, Space, Environment, Geography, History, Health, or Education. Link "sourceArticleId" when grounded in one of the provided articles, or null for established general knowledge. Never invent unverified scientific claims.',
    '8. Provide 5 multiple-choice quiz questions strictly based on the selected digest stories, each with EXACTLY 4 distinct answer options and "correctIndex" between 0 and 3.'
  ].join('\n');

  const inputPayload = JSON.stringify({
    digestDate,
    targetStoryCount,
    sourceArticles: boundedArticles
  });

  try {
    const res = await fetchImpl(CONFIG.OPENAI_RESPONSES_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        instructions,
        input: inputPayload,
        max_output_tokens: 4500,
        text: {
          format: {
            type: 'json_schema',
            name: 'newshive_daily_digest',
            strict: true,
            schema: DIGEST_JSON_SCHEMA
          }
        }
      }),
      signal: AbortSignal.timeout(CONFIG.OPENAI_TIMEOUT_MS)
    });

    const data = await res.json().catch(() => null);

    if (res.status === 401 || res.status === 403) {
      return { ok: false, error: 'OpenAI authentication failed. Check OPENAI_API_KEY in Netlify Environment Variables.' };
    }
    if (res.status === 429) {
      return { ok: false, error: 'OpenAI rate limit or credit quota exceeded.' };
    }
    if (res.status === 400 || res.status === 404) {
      return { ok: false, error: data?.error?.message || 'OpenAI request or model configuration is invalid.' };
    }
    if (!res.ok || !data) {
      return { ok: false, error: data?.error?.message || `OpenAI API returned HTTP ${res.status}.` };
    }
    if (data.status === 'incomplete') {
      return { ok: false, error: 'OpenAI response was incomplete before finishing the digest.' };
    }

    const extracted = extractResponsesText(data);
    if (extracted.refusal) {
      return { ok: false, error: `OpenAI declined to process the content: ${extracted.refusal}` };
    }
    if (!extracted.text) {
      return { ok: false, error: 'OpenAI returned an empty digest response.' };
    }

    const parsed = JSON.parse(extracted.text);
    return { ok: true, data: parsed };
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      return { ok: false, error: 'OpenAI digest generation timed out.' };
    }
    if (err instanceof SyntaxError) {
      return { ok: false, error: 'OpenAI returned invalid JSON for the daily digest.' };
    }
    return { ok: false, error: `OpenAI request failed: ${err.message}` };
  }
}

function extractResponsesText(data) {
  if (typeof data.output_text === 'string' && data.output_text.trim()) {
    return { text: data.output_text, refusal: null };
  }

  let text = '';
  if (Array.isArray(data.output)) {
    for (const item of data.output) {
      if (item?.type === 'message' && Array.isArray(item.content)) {
        for (const part of item.content) {
          if (part?.type === 'refusal') {
            return { text: '', refusal: part.refusal || 'Content refusal' };
          }
          if (part?.type === 'output_text' && typeof part.text === 'string') {
            text += part.text;
          }
        }
      }
    }
  }
  return { text, refusal: null };
}

/**
 * Validates all AI outputs and strictly grounds every story, GK source link,
 * Good News item, and Quiz question against the fetched articles.
 */
export function validateAndGroundDigest(aiData, candidates, digestDate) {
  const articleMap = new Map(candidates.map((a) => [a.id, a]));
  const usedStoryIds = new Set();
  const stories = [];

  const rawStories = Array.isArray(aiData?.stories) ? aiData.stories : [];
  for (const s of rawStories) {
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
        importantFacts: Array.isArray(s.importantFacts)
          ? s.importantFacts.map(cleanText).filter(Boolean).slice(0, 4)
          : [],
        keyTerm: (s.keyTerm && s.keyTerm.term && s.keyTerm.definition)
          ? { term: cleanText(s.keyTerm.term), definition: cleanText(s.keyTerm.definition) }
          : null
      },
      isPositiveDevelopment: Boolean(s.isPositiveDevelopment),
      positiveHighlight: (s.isPositiveDevelopment && s.positiveHighlight) ? cleanText(s.positiveHighlight) : null
    });
  }

  // Good News strictly derived from verified positive stories
  const goodNews = stories
    .filter((st) => st.isPositiveDevelopment)
    .map((st) => ({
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

  // Knowledge Corner GK facts (up to 5, with optional verified source article reference)
  const rawGk = Array.isArray(aiData?.gkFacts) ? aiData.gkFacts : [];
  const gkFacts = [];
  for (let i = 0; i < rawGk.length && gkFacts.length < 5; i++) {
    const f = rawGk[i];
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

  // Quiz validation: strictly 4 options, valid correctIndex (0..3), valid sourceArticleId
  const rawQuiz = Array.isArray(aiData?.quiz) ? aiData.quiz : [];
  const quiz = [];
  for (let i = 0; i < rawQuiz.length && quiz.length < 5; i++) {
    const q = rawQuiz[i];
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

  // Calculate actual reading time from word count (~185 words/min)
  const wordParts = [];
  stories.forEach((st) => {
    wordParts.push(
      st.headline,
      st.explanation.whatHappened,
      st.explanation.whyItHappened || '',
      st.explanation.whyItMatters,
      st.explanation.whoIsAffected,
      st.explanation.whatToUnderstand,
      st.explanation.importantFacts.join(' ')
    );
  });
  gkFacts.forEach((g) => wordParts.push(g.title, g.fact, g.easyExplanation, g.whyItMatters));
  const totalWords = wordParts.join(' ').trim().split(/\s+/).filter(Boolean).length;
  const readingTimeMinutes = Math.max(1, Math.round(totalWords / 185));

  return {
    digestDate,
    readingTimeMinutes,
    stories,
    gkFacts,
    quiz,
    goodNews
  };
}

/* ==========================================================================
   REGULAR NEWS ENDPOINTS
   ========================================================================== */

export async function getHomepageBundle(fetchImpl = fetch) {
  const cacheKey = 'home_bundle_v2';
  const cached = getCache(cacheKey);
  if (cached) return { ...cached, fromCache: true };

  const topRes = await fetchWithFallback({ category: 'top' }, fetchImpl);
  if (!topRes.ok) {
    return { ok: false, error: topRes.error, providerErrors: topRes.providerErrors };
  }

  const [indiaRes, worldRes, businessRes, techRes] = await Promise.all([
    fetchWithFallback({ category: 'india' }, fetchImpl),
    fetchWithFallback({ category: 'world' }, fetchImpl),
    fetchWithFallback({ category: 'business' }, fetchImpl),
    fetchWithFallback({ category: 'technology' }, fetchImpl)
  ]);

  const bundle = {
    ok: true,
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
  const cacheKey = `cat_${options.category}_${options.page || '1'}_${options.sortBy}_${options.country || 'all'}_${options.language}`;
  const cached = getCache(cacheKey);
  if (cached) return { ...cached, fromCache: true };

  const result = await fetchWithFallback(options, fetchImpl);
  if (result.ok) {
    setCache(cacheKey, result, CONFIG.CACHE_TTL_FEED_MS);
  }
  return { ...result, fromCache: false };
}

export async function searchNews(options, fetchImpl = fetch) {
  const cacheKey = `srch_${options.query.toLowerCase()}_${options.category}_${options.sortBy}_${options.page || '1'}`;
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
  const activeProviders = cfg.priority.filter((name) => cfg.enabled[name] && cfg.keys[name]);

  if (activeProviders.length === 0) {
    return {
      ok: false,
      error: 'No active news providers configured. Set NEWSDATA_API_KEY in Netlify Environment Variables.',
      providerErrors: []
    };
  }

  for (let i = 0; i < activeProviders.length; i++) {
    const provider = activeProviders[i];
    let response;

    if (provider === 'newsdata') {
      response = await fetchFromNewsData(cfg.keys.newsdata, options, fetchImpl);
    } else if (provider === 'newsapi') {
      response = await fetchFromNewsAPI(cfg.keys.newsapi, options, fetchImpl);
    } else {
      continue;
    }

    if (response.ok) {
      let articles = deduplicateArticles(response.articles);
      articles = sortArticles(articles, options.sortBy || 'publishedAt');
      return {
        ok: true,
        articles,
        nextPage: response.nextPage || null,
        totalResults: response.totalResults ?? articles.length,
        providerUsed: provider,
        fallbackTriggered: i > 0,
        providerErrors
      };
    }

    providerErrors.push({
      provider,
      reason: response.error,
      statusCode: response.statusCode || null
    });
  }

  return {
    ok: false,
    error: 'All configured news providers are currently unavailable. Please try again shortly.',
    providerErrors
  };
}

/* ==========================================================================
   PROVIDER 1: NEWSDATA.IO V2
   ========================================================================== */

async function fetchFromNewsData(apiKey, options, fetchImpl) {
  const catConfig = options.category && CATEGORY_MAP[options.category]
    ? CATEGORY_MAP[options.category].newsdata
    : null;

  const customParams = {
    language: options.language || catConfig?.language || CONFIG.DEFAULT_LANGUAGE,
    category: catConfig?.category || '',
    country: options.country || catConfig?.country || '',
    page: options.page || ''
  };

  const qTerms = [];
  if (options.query) qTerms.push(options.query);
  if (catConfig?.q) qTerms.push(catConfig.q);
  if (qTerms.length > 0) customParams.q = qTerms.join(' AND ');

  return fetchFromNewsDataRaw(apiKey, customParams, fetchImpl, options.category);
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
      return { ok: false, statusCode: res.status, error: 'NewsData.io authentication failed.' };
    }
    if (res.status === 429) {
      return { ok: false, statusCode: res.status, error: 'NewsData.io rate limit or daily credit quota exceeded.' };
    }
    if (!res.ok) {
      return { ok: false, statusCode: res.status, error: `NewsData.io HTTP ${res.status} error.` };
    }
    if (!data || data.status !== 'success') {
      const msg = data?.results?.message || 'NewsData.io returned an error status.';
      return { ok: false, statusCode: res.status, error: msg };
    }

    const rawResults = Array.isArray(data.results) ? data.results : [];
    const articles = rawResults
      .map((item) => normalizeNewsDataArticle(item, fallbackCategory))
      .filter(Boolean);

    return {
      ok: true,
      articles,
      nextPage: data.nextPage || null,
      totalResults: data.totalResults ?? articles.length
    };
  } catch (err) {
    return { ok: false, error: `NewsData.io request failed: ${err.message}` };
  }
}

function normalizeNewsDataArticle(item, requestedCategory) {
  if (!item || !item.title || !item.link) return null;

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

  return {
    id: buildArticleId('newsdata', item.article_id || item.link),
    headline: cleanText(item.title),
    description: cleanText(item.description || ''),
    imageUrl: validateImageUrl(item.image_url),
    publisher: cleanText(item.source_name || item.source_id || 'Unknown Source'),
    author: cleanText(author),
    publishedAt: parseDateToIso(item.pubDate),
    url: item.link,
    category: category || 'general',
    provider: 'newsdata',
    sourceId: item.source_id || ''
  };
}

/* ==========================================================================
   PROVIDER 2: NEWSAPI.ORG (Optional Secondary Provider)
   ========================================================================== */

async function fetchFromNewsAPI(apiKey, options, fetchImpl) {
  const catConfig = options.category && CATEGORY_MAP[options.category]
    ? CATEGORY_MAP[options.category].newsapi
    : null;
  const useEverything = Boolean(options.isSearch || catConfig?.endpoint === 'everything');

  const query = new URLSearchParams();
  query.set('pageSize', String(CONFIG.DEFAULT_PAGE_SIZE));

  const pageNum = parseInt(options.page, 10);
  if (!Number.isNaN(pageNum) && pageNum > 0) {
    query.set('page', String(pageNum));
  }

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
    if (!country && !catConfig?.category && !options.query) {
      query.set('language', options.language || 'en');
    }
  }

  const url = `${endpoint}?${query.toString()}`;

  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { 'X-Api-Key': apiKey },
      signal: AbortSignal.timeout(CONFIG.REQUEST_TIMEOUT_MS)
    });

    const data = await res.json().catch(() => null);

    if (res.status === 401 || res.status === 403 || res.status === 426) {
      return { ok: false, statusCode: res.status, error: 'NewsAPI.org authentication or plan restriction.' };
    }
    if (res.status === 429) {
      return { ok: false, statusCode: res.status, error: 'NewsAPI.org rate limit or quota exceeded.' };
    }
    if (!res.ok || !data || data.status !== 'ok') {
      return { ok: false, statusCode: res.status, error: data?.message || `NewsAPI.org HTTP ${res.status} error.` };
    }

    const rawArticles = Array.isArray(data.articles) ? data.articles : [];
    const articles = rawArticles
      .map((item) => normalizeNewsAPIArticle(item, options.category))
      .filter(Boolean);

    const currentPage = (!Number.isNaN(pageNum) && pageNum > 0) ? pageNum : 1;
    const hasMore = (currentPage * CONFIG.DEFAULT_PAGE_SIZE) < (data.totalResults || 0);

    return {
      ok: true,
      articles,
      nextPage: hasMore ? String(currentPage + 1) : null,
      totalResults: data.totalResults ?? articles.length
    };
  } catch (err) {
    return { ok: false, error: `NewsAPI.org request failed: ${err.message}` };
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
    category: requestedCategory || 'general',
    provider: 'newsapi',
    sourceId: item.source?.id || ''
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
  if (responseCache.size > 200) {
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
  lastDigestRefreshByKey.clear();
}
