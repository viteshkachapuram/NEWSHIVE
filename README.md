# NEWSHIVE — Five-Minute Daily News & GK Platform

**The World. Without the Noise.**  
_Stay Informed. Learn Something New. Every Day._

A fast, distraction-free daily news, general knowledge, and learning platform built with HTML5, CSS3, Vanilla JavaScript, and a single minimal Netlify Serverless Function (`/.netlify/functions/api`) communicating with NewsData.io V2, optional licensed NewsAPI.org, and the OpenAI Responses API.

## File Structure

```text
NEWSHIVE/
├── public/
│   ├── index.html             # Semantic HTML5 shell, audio bar, reader modal
│   ├── styles.css             # CRED-inspired obsidian (#0A0B0D / #C9A86A) & newsprint (#F7F6F2 / #8C6D32) styles
│   └── app.js                 # Daily 5, Knowledge Corner, Good News, Quiz, Web Speech Read-Aloud, Bookmarks, News Wire
├── netlify/
│   └── functions/
│       └── api.mjs            # Serverless endpoint for NewsData.io, NewsAPI.org, and OpenAI Responses API
├── netlify.toml               # Netlify publish, functions, headers, and dev config
├── .env.example               # Local environment variable template (copy to .env)
├── .gitignore                 # Excludes .env, .netlify, node_modules
└── README.md                  # Setup & deployment guide
```

## Features

- **DAILY 5 — Your World in Five Minutes:** Five important, category-diverse developments with original publisher reporting, AI-assisted simple explanations (_What happened, Why did it happen, Why it matters, Who is affected, Key takeaway, Important facts, Key term_), estimated reading time, and reading progress bar.
- **GOOD NEWS — Progress Worth Knowing:** Verified positive developments grounded strictly in today's reporting.
- **KNOWLEDGE CORNER:** Five daily general knowledge facts with easy explanations, relevance, and verified source references.
- **TODAY'S NEWS CHALLENGE:** Interactive 5-question multiple-choice quiz (one question at a time, locked answers before submission, explanations, final scorecard, and retry).
- **Read-Aloud (Web Speech API):** Listen to the full digest, individual stories, or GK facts with Pause, Resume, Stop, and English voice selection.
- **Save for Later:** Bookmark both news stories and GK facts in `localStorage` with category filters (`All`, `Stories`, `GK Facts`).
- **Regular News Wire:** Breaking news, Top stories, all 12 categories (`India`, `World`, `Science`, `Technology`, `Health`, `Environment`, `Education`, `Business`, `Politics`, `Sports`, `Entertainment`, `Artificial Intelligence`), debounced search, and article reader with related coverage.

## Security & Netlify Environment Variables

All API keys remain **strictly server-side** inside `netlify/functions/api.mjs`. Never place keys in `public/` or commit `.env` to GitHub.

Add these environment variables in **Netlify Dashboard → Site configuration → Environment variables**:

| Variable           | Required             | Description                                                                                                               |
| ------------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `NEWSDATA_API_KEY` | Yes                  | Your NewsData.io V2 API key (primary provider)                                                                            |
| `CURRENTS_API_KEY` | Optional             | Your Currents API key (secondary international provider, 250 req/day free tier)                                           |
| `NEWSCATCHER_API_KEY` | Optional          | Your NewsCatcher v3 API key (`x-api-token`, 10,000 credits/30 days free tier, 1 req/sec)                                  |
| `SARVAM_API_KEY` | Optional (for te/hi) | Sarvam AI Text Translation key (`mayura:v1`, `modern-colloquial`) for English, Telugu (`te`), and Hindi (`hi`) |
| `OPENAI_API_KEY`   | Optional (Primary AI) | OpenAI Responses API key for Daily 5, GK, Quiz & Summarize                                                               |
| `OPENAI_MODEL`     | Optional             | Defaults to `gpt-4o-mini`                                                                                                 |
| `GEMINI_API_KEY`   | Optional (Fallback 1)| Google Gemini API key (`generateContent` fallback)                                                                        |
| `GEMINI_MODEL`     | Optional             | Defaults to `gemini-2.5-flash`                                                                                            |
| `GROQ_API_KEY`     | Optional (Fallback 2)| Groq API key (OpenAI-compatible fallback)                                                                                 |
| `GROQ_MODEL`       | Optional             | Defaults to `llama-3.3-70b-versatile`                                                                                     |
| `MISTRAL_API_KEY`  | Optional (Fallback 3)| Mistral AI API key (optional third fallback)                                                                              |
| `MISTRAL_MODEL`    | Optional             | Defaults to `mistral-small-latest`                                                                                        |
| `NEWSAPI_API_KEY`  | Optional             | NewsAPI.org key (secondary fallback)                                                                                      |
| `NEWSAPI_ENABLED`  | Optional             | Set to `true` **only** in production if your account has a commercial NewsAPI licence (defaults to `false` in production) |
| `VAPID_PUBLIC_KEY` | Yes (for Push)       | Public VAPID key generated via `npx web-push generate-vapid-keys`                                                         |
| `VAPID_PRIVATE_KEY`| Yes (for Push)       | Private VAPID key (kept strictly server-side)                                                                             |
| `VAPID_SUBJECT`    | Yes (for Push)       | Contact URI such as `mailto:editorial@newshive.app`                                                                       |

### Scheduled Push Notifications

- **`daily-digest.mjs`** (`30 2 * * *` UTC = **8:00 AM IST**): Generates/validates the Daily 5 digest, caches it in Netlify Blobs, and sends one push notification per subscriber per day.
- **`news-alerts.mjs`** (`0 * * * *` UTC = **Hourly**): Checks for genuinely new articles within the last 18 hours, deduplicates against Netlify Blobs history, applies category preferences, and caps alerts at 3 per subscriber per day.

## Local Development (Netlify CLI)

1. Copy `.env.example` to `.env` and fill in your keys:
   ```bash
   cp .env.example .env
   ```
1. Run Netlify CLI locally (serves `public/` + `netlify/functions/api.mjs`):
   ```bash
   netlify dev
   ```
1. Open `http://localhost:8888`.

## Deployment to Netlify

1. Push this repository to GitHub (verify `.env` is ignored).
2. In Netlify, choose **Add new site → Import an existing project** and select your repository.
3. Netlify reads `netlify.toml` (`publish = "public"`, `functions = "netlify/functions"`).
4. Add the environment variables listed above in Netlify's Site Configuration.
5. Deploy and verify:
   - `https://<your-site>.netlify.app/.netlify/functions/api?action=status`
   - `https://<your-site>.netlify.app/.netlify/functions/api?action=digest` (check `Cache-Control` response headers on the deployed CDN).
