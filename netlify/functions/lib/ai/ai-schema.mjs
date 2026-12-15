/**
 * NEWSHIVE — Common AI Output Schemas, Prompts & Strict Validators
 */

export const SUMMARY_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['whatHappened', 'whyItMatters', 'keyPoints', 'remember', 'language', 'sourceArticleId', 'insufficientSource'],
  properties: {
    whatHappened: { type: 'string' },
    whyItMatters: { type: 'string' },
    keyPoints: { type: 'array', items: { type: 'string' } },
    remember: { type: 'string' },
    language: { type: 'string' },
    sourceArticleId: { type: 'string' },
    insufficientSource: { type: 'boolean' }
  }
};

export const DIGEST_JSON_SCHEMA = {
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
          'sourceArticleId', 'topicCategory', 'whatHappened', 'whyItHappened',
          'whyItMatters', 'whoIsAffected', 'whatToUnderstand', 'importantFacts',
          'keyTerm', 'isPositiveDevelopment', 'positiveHighlight'
        ],
        properties: {
          sourceArticleId: { type: 'string' },
          topicCategory: { type: 'string' },
          whatHappened: { type: 'string' },
          whyItHappened: { type: ['string', 'null'] },
          whyItMatters: { type: 'string' },
          whoIsAffected: { type: 'string' },
          whatToUnderstand: { type: 'string' },
          importantFacts: { type: 'array', items: { type: 'string' } },
          keyTerm: {
            type: ['object', 'null'],
            additionalProperties: false,
            required: ['term', 'definition'],
            properties: { term: { type: 'string' }, definition: { type: 'string' } }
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
          options: { type: 'array', items: { type: 'string' } },
          correctIndex: { type: 'integer' },
          explanation: { type: 'string' },
          sourceArticleId: { type: 'string' }
        }
      }
    }
  }
};

export function cleanAiText(str) {
  if (!str) return '';
  return String(str).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
}

export function buildSummaryPrompt({ id, headline, description, publisher, publishedAt, category, url, kidsMode }) {
  const tone = kidsMode
    ? 'Write for curious students aged 9-14 using very simple words, short sentences, and a friendly educational tone.'
    : 'Write in clear, simple English with no unnecessary technical jargon.';

  const instructions = [
    'You are an accurate news summarizer for NEWSHIVE.',
    tone,
    'Return ONLY a valid JSON object matching these exact keys:',
    '{"whatHappened": string, "whyItMatters": string, "keyPoints": [string, string, string], "remember": string, "language": "en", "sourceArticleId": string, "insufficientSource": boolean}',
    'Requirements:',
    '- Total length ~40-60 words.',
    '- keyPoints MUST have exactly 3 concise points.',
    `- sourceArticleId MUST be "${id}".`,
    '- NEVER invent numbers, quotes, people, dates, or causes not present in the source.',
    '- If source description is empty or too short, set insufficientSource to true and summarize only what the headline states.'
  ].join('\n');

  const input = JSON.stringify({ id, headline, description, publisher, publishedAt, category, url });
  return { instructions, input };
}

export function buildDigestPrompt({ digestDate, candidates, kidsMode }) {
  const targetStoryCount = Math.min(5, candidates.length);
  const audienceNote = kidsMode
    ? 'AUDIENCE: Curious students aged 9-14 (Kids Mode). Use short sentences, very easy vocabulary, friendly examples, and exclude frightening or violent topics.'
    : 'AUDIENCE: Students and general readers seeking clear 5-minute daily understanding.';

  const instructions = [
    'You are the educational editor for NEWSHIVE ("The World. Without the Noise.").',
    audienceNote,
    'Return ONLY valid JSON with keys: digestDate, stories, gkFacts, quiz.',
    'STRICT FACTUALITY RULES:',
    '1. Base all news stories and quiz questions ONLY on the provided source articles. NEVER invent events, statistics, quotes, people, organizations, dates, or URLs.',
    '2. Every story and quiz item MUST reference an exact "id" from the provided articles in "sourceArticleId".',
    '3. If a source description does not explain why something happened, set "whyItHappened" to null.',
    `4. Select up to ${targetStoryCount} stories prioritizing public importance, educational value, category diversity, and timeliness.`,
    '5. Set "isPositiveDevelopment" to true ONLY when the reporting genuinely describes verified progress.',
    '6. Provide 5 accurate Knowledge Corner GK facts (Science, Space, Environment, Tech, Geography, History, Health, Education).',
    '7. Provide 5 multiple-choice quiz questions based on the selected digest stories, each with EXACTLY 4 distinct options and "correctIndex" 0..3.'
  ].join('\n');

  const boundedArticles = candidates.map((a) => ({
    id: a.id,
    headline: a.headline.slice(0, 220),
    description: (a.description || '').slice(0, 420),
    publisher: a.publisher,
    publishedAt: a.publishedAt,
    category: a.category,
    url: a.url
  }));

  const input = JSON.stringify({ digestDate, targetStoryCount, sourceArticles: boundedArticles });
  return { instructions, input };
}

/**
 * Validates and normalizes an article summary from any AI provider.
 */
export function validateSummaryOutput(raw, expectedId) {
  if (!raw || typeof raw !== 'object') return { ok: false, error: 'Summary is not an object.' };

  const whatHappened = cleanAiText(raw.whatHappened);
  const whyItMatters = cleanAiText(raw.whyItMatters);
  const remember = cleanAiText(raw.remember);
  const keyPoints = Array.isArray(raw.keyPoints) ? raw.keyPoints.map(cleanAiText).filter(Boolean) : [];

  if (!whatHappened || !whyItMatters || !remember || keyPoints.length !== 3) {
    return { ok: false, error: 'Summary failed schema validation (missing required fields or 3 keyPoints).' };
  }

  return {
    ok: true,
    summary: {
      whatHappened,
      whyItMatters,
      keyPoints,
      remember,
      language: cleanAiText(raw.language || 'en') || 'en',
      sourceArticleId: expectedId,
      insufficientSource: Boolean(raw.insufficientSource)
    }
  };
}

/**
 * Parses JSON text safely, stripping markdown code fences if a provider adds them.
 */
export function parseAiJson(text) {
  if (!text || typeof text !== 'string') return null;
  let cleaned = text.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}
