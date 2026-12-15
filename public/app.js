(function () {
  'use strict';

  /* ==========================================================================
     1. CONSTANTS, UI TRANSLATIONS & STATE
     ========================================================================== */

  const API_ENDPOINT = '/.netlify/functions/api';

  const ALL_CATEGORIES = [
    { slug: 'wire', label: 'Latest' },
    { slug: 'daily5', label: 'Daily 5' },
    { slug: 'gk', label: 'Knowledge Corner' },
    { slug: 'india', label: 'India' },
    { slug: 'world', label: 'World' },
    { slug: 'science', label: 'Science' },
    { slug: 'technology', label: 'Technology' },
    { slug: 'health', label: 'Health' },
    { slug: 'environment', label: 'Environment' },
    { slug: 'education', label: 'Education' },
    { slug: 'business', label: 'Business' },
    { slug: 'politics', label: 'Politics' },
    { slug: 'sports', label: 'Sports' },
    { slug: 'entertainment', label: 'Entertainment' },
    { slug: 'artificial-intelligence', label: 'Artificial Intelligence' }
  ];

  const UI_STRINGS = {
    en: {
      nav_latest: 'Latest',
      nav_daily5: 'Daily 5',
      nav_gk: 'Knowledge Corner',
      nav_search: 'Search',
      nav_saved: 'Saved',
      cat_india: 'India',
      cat_world: 'World',
      cat_science: 'Science',
      cat_technology: 'Technology',
      btn_translate: 'Translate',
      btn_summarize: 'Summarize',
      btn_save: 'Save',
      btn_saved: 'Saved',
      btn_source: 'Read original',
      btn_original: 'View original',
      feed_title_latest: 'Latest Short News',
      digest_kicker: 'DAILY 5 — YOUR WORLD IN FIVE MINUTES',
      digest_title: 'Today’s Essential Briefing'
    },
    te: {
      nav_latest: 'తాజా వార్తలు',
      nav_daily5: 'డైలీ 5',
      nav_gk: 'జ్ఞాన కేంద్రం',
      nav_search: 'వెతకండి',
      nav_saved: 'సేవ్ చేసినవి',
      cat_india: 'భారత్',
      cat_world: 'ప్రపంచం',
      cat_science: 'సైన్స్',
      cat_technology: 'టెక్నాలజీ',
      btn_translate: 'అనువదించు',
      btn_summarize: 'సారాంశం',
      btn_save: 'సేవ్',
      btn_saved: 'సేవ్ అయింది',
      btn_source: 'పూర్తి కథనం',
      btn_original: 'అసలు భాష చూడండి',
      feed_title_latest: 'తాజా సంక్షిప్త వార్తలు',
      digest_kicker: 'డైలీ 5 — ఐదు నిమిషాల్లో ప్రపంచ వార్తలు',
      digest_title: 'నేటి ముఖ్య సమాచారం'
    },
    hi: {
      nav_latest: 'ताज़ा ख़बरें',
      nav_daily5: 'डेली 5',
      nav_gk: 'ज्ञान कोना',
      nav_search: 'खोजें',
      nav_saved: 'सहेजे गए',
      cat_india: 'भारत',
      cat_world: 'दुनिया',
      cat_science: 'विज्ञान',
      cat_technology: 'तकनीक',
      btn_translate: 'अनुवाद',
      btn_summarize: 'सारांश',
      btn_save: 'सहेजें',
      btn_saved: 'सहेजा गया',
      btn_source: 'मूल लेख पढ़ें',
      btn_original: 'मूल भाषा देखें',
      feed_title_latest: 'ताज़ा संक्षिप्त समाचार',
      digest_kicker: 'डेली 5 — पांच मिनट में दुनिया की ख़बरें',
      digest_title: 'आज का मुख्य सारांश'
    }
  };

  const CATEGORY_LABELS = Object.fromEntries(ALL_CATEGORIES.map((c) => [c.slug, c.label]));

  const STORAGE_KEYS = {
    THEME: 'newshive_theme',
    LANGUAGE: 'newshive_language',
    KIDS_MODE: 'newshive_kids_mode',
    BOOKMARKS: 'newshive_bookmarks_v2',
    LEGACY_BOOKMARKS: 'newshive_bookmarks',
    RECENT_SEARCHES: 'newshive_recent_searches',
    DIGEST_PREFIX: 'newshive_digest_v2_',
    TRANSLATE_PREFIX: 'newshive_tr_v1_',
    SUMMARY_PREFIX: 'newshive_sum_v1_',
    NOTIFY_PREFS: 'newshive_notify_prefs_v1'
  };

  const PUSH_CATEGORIES = [
    { slug: 'india', label: 'India' },
    { slug: 'world', label: 'World' },
    { slug: 'science', label: 'Science' },
    { slug: 'technology', label: 'Technology' },
    { slug: 'health', label: 'Health' },
    { slug: 'environment', label: 'Environment' },
    { slug: 'education', label: 'Education' },
    { slug: 'business', label: 'Business' }
  ];

  const state = {
    view: 'wire',
    category: 'latest',
    theme: 'dark',
    language: 'en',
    kidsMode: false,
    bookmarks: [],
    bookmarkFilter: 'all',
    recentSearches: [],
    articlesById: {},
    translationsByKey: {},  // `${articleId}_${lang}` -> { headline, description }
    translatePanelOpen: {}, // articleId -> boolean
    translateLoading: {},   // articleId -> boolean
    translateError: {},     // articleId -> string
    activeLangByArticle: {},// articleId -> 'en' | 'te' | 'hi'
    summariesById: {},      // `${articleId}_${kids}` -> summaryObj
    summaryMetaById: {},    // `${articleId}_${kids}` -> { providerLabel, fallbackTriggered }
    summaryLoading: {},     // articleId -> boolean
    summaryError: {},       // articleId -> { message, retryable } | null
    summaryTransByKey: {},  // `${articleId}_${lang}` -> translated summaryObj
    digest: null,
    digestViewLang: 'en',
    lastDigestRefreshClick: 0,
    feed: {
      articles: [],
      nextPage: null,
      loading: false,
      loadingMore: false
    },
    activeStoryId: null,
    search: {
      query: '',
      category: '',
      sortBy: 'publishedAt',
      articles: [],
      nextPage: null,
      loading: false,
      hasSearched: false,
      error: null
    },
    quiz: {
      currentIndex: 0,
      answers: [],
      completed: false
    },
    audio: {
      supported: typeof window !== 'undefined' && 'speechSynthesis' in window,
      status: 'idle',
      queue: [],
      queueIndex: 0,
      voices: [],
      selectedVoiceURI: '',
      currentLabel: ''
    },
    activeReaderArticleId: null,
    lastFocusedEl: null
  };

  let searchDebounceTimer = null;
  let toastTimer = null;
  let activeCardObserver = null;
  let infiniteScrollObserver = null;

  /* ==========================================================================
     2. INITIALIZATION
     ========================================================================== */

  document.addEventListener('DOMContentLoaded', () => {
    ThemeModule.init();
    LanguageModule.init();
    KidsModeModule.init();
    BookmarkModule.load();
    loadRecentSearches();
    SpeechModule.init();
    renderCategoryRail();
    renderEditionDate();
    BookmarkModule.updateBadge();
    PushModule.init();
    bindGlobalEvents();
    window.addEventListener('scroll', updateReadingProgress, { passive: true });

    if (window.location.hash === '#daily5') {
      navigateTo('daily5');
    } else {
      navigateTo('wire', 'latest');
    }
  });

  function loadRecentSearches() {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.RECENT_SEARCHES);
      state.recentSearches = saved ? JSON.parse(saved) : [];
      if (!Array.isArray(state.recentSearches)) state.recentSearches = [];
    } catch {
      state.recentSearches = [];
    }
  }

  function renderEditionDate() {
    const el = document.getElementById('editionDate');
    if (!el) return;
    try {
      el.textContent = new Date().toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
    } catch {
      el.textContent = '';
    }
  }

  function renderCategoryRail() {
    const rail = document.getElementById('categoryRail');
    if (!rail) return;
    rail.innerHTML = ALL_CATEGORIES.map((cat) =>
      `<button type="button" class="cat-pill" data-rail-slug="${escapeAttr(cat.slug)}">${escapeHtml(cat.label)}</button>`
    ).join('');
  }

  function updateReadingProgress() {
    const fill = document.getElementById('readingProgressFill');
    if (!fill) return;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    if (docHeight <= 0) {
      fill.style.width = '0%';
      return;
    }
    const pct = Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100));
    fill.style.width = `${pct.toFixed(1)}%`;
  }

  function t(key) {
    return UI_STRINGS[state.language]?.[key] || UI_STRINGS.en[key] || key;
  }

  /* ==========================================================================
     3. THEME, LANGUAGE & KIDS MODE MODULES
     ========================================================================== */

  const ThemeModule = {
    init() {
      let saved = 'dark';
      try { saved = localStorage.getItem(STORAGE_KEYS.THEME) || 'dark'; } catch {}
      this.apply(saved === 'light' ? 'light' : 'dark');
    },
    apply(theme) {
      state.theme = theme;
      document.documentElement.setAttribute('data-theme', theme);
      const sun = document.getElementById('themeIconSun');
      const moon = document.getElementById('themeIconMoon');
      if (sun && moon) {
        sun.style.display = theme === 'dark' ? 'block' : 'none';
        moon.style.display = theme === 'light' ? 'block' : 'none';
      }
      try { localStorage.setItem(STORAGE_KEYS.THEME, theme); } catch {}
    },
    toggle() {
      this.apply(state.theme === 'dark' ? 'light' : 'dark');
    }
  };

  const LanguageModule = {
    init() {
      let saved = 'en';
      try { saved = localStorage.getItem(STORAGE_KEYS.LANGUAGE) || 'en'; } catch {}
      if (!['en', 'te', 'hi'].includes(saved)) saved = 'en';
      state.language = saved;
      const sel = document.getElementById('langSelect');
      if (sel) sel.value = saved;
      this.applyUiStrings();
    },
    applyUiStrings() {
      document.documentElement.lang = state.language;
      document.querySelectorAll('[data-i18n]').forEach((el) => {
        const key = el.getAttribute('data-i18n');
        el.textContent = t(key);
      });
    },
    async setLanguage(lang) {
      if (!['en', 'te', 'hi'].includes(lang)) return;
      state.language = lang;
      try { localStorage.setItem(STORAGE_KEYS.LANGUAGE, lang); } catch {}
      this.applyUiStrings();

      if (state.view === 'daily5' || state.view === 'gk') {
        await DailyDigestModule.applyLanguage(lang);
      } else if (state.view === 'wire' || state.view === 'category') {
        if (lang === 'en') {
          state.feed.articles.forEach((a) => { state.activeLangByArticle[a.id] = 'en'; });
          ShortFeedModule.render();
        } else if (state.activeStoryId) {
          await TranslateModule.translateArticle(state.activeStoryId, lang);
        }
      }
    }
  };

  const KidsModeModule = {
    init() {
      let saved = false;
      try { saved = localStorage.getItem(STORAGE_KEYS.KIDS_MODE) === 'true'; } catch {}
      this.apply(saved, false);
    },
    apply(enabled, reloadView = true) {
      state.kidsMode = Boolean(enabled);
      document.documentElement.setAttribute('data-kids', state.kidsMode ? 'true' : 'false');
      const btn = document.getElementById('kidsModeToggleBtn');
      if (btn) btn.setAttribute('aria-pressed', state.kidsMode ? 'true' : 'false');
      try { localStorage.setItem(STORAGE_KEYS.KIDS_MODE, state.kidsMode ? 'true' : 'false'); } catch {}

      if (reloadView) {
        showToast(state.kidsMode ? 'Kids Mode enabled' : 'Standard Mode restored');
        if (state.view === 'daily5' || state.view === 'gk') {
          state.digest = null;
          DailyDigestModule.load(false);
        } else if (state.view === 'wire' || state.view === 'category') {
          ShortFeedModule.load(state.category || 'latest', '', false);
        } else if (state.view === 'search' && state.search.query.trim()) {
          SearchModule.execute('', false);
        }
      }
    },
    toggle() {
      this.apply(!state.kidsMode, true);
    }
  };

  /* ==========================================================================
     4. GOOGLE TRANSLATE & OPENAI SUMMARIZE MODULES
     ========================================================================== */

  const TranslateModule = {
    getLocalCache(key) {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.TRANSLATE_PREFIX + key);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    setLocalCache(key, val) {
      try { localStorage.setItem(STORAGE_KEYS.TRANSLATE_PREFIX + key, JSON.stringify(val)); } catch {}
    },
    async translateTexts(texts, target, source = 'en') {
      const res = await fetch(`${API_ENDPOINT}?action=translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texts, target, source })
      });
      const data = await res.json().catch(() => null);
      console.info('[NEWSHIVE] translate response', { status: res.status, ok: Boolean(data?.ok), errorCode: data?.errorCode || null });
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || `Translation failed (HTTP ${res.status}).`);
      }
      if (!Array.isArray(data.translations)) {
        throw new Error('Invalid translation response format.');
      }
      return data.translations;
    },
    async translateArticle(articleId, targetLang) {
      const article = findArticleById(articleId);
      if (!article) {
        showToast('Article not found.');
        return;
      }

      const syncUi = () => {
        ShortFeedModule.rerenderCard(articleId);
        if (state.activeReaderArticleId === articleId) {
          renderReaderBody(findArticleById(articleId));
        }
      };

      if (targetLang === 'en') {
        state.activeLangByArticle[articleId] = 'en';
        state.translateError[articleId] = '';
        syncUi();
        return;
      }

      const key = `${articleId}_${targetLang}`;
      if (state.translationsByKey[key]) {
        state.activeLangByArticle[articleId] = targetLang;
        syncUi();
        return;
      }

      const local = this.getLocalCache(key);
      if (local) {
        state.translationsByKey[key] = local;
        state.activeLangByArticle[articleId] = targetLang;
        syncUi();
        return;
      }

      state.translateLoading[articleId] = true;
      state.translateError[articleId] = '';
      syncUi();

      try {
        const bodySource = (article.description || article.content || '').slice(0, 900);
        const [trHeadline, trDesc] = await this.translateTexts(
          [article.headline, bodySource],
          targetLang
        );
        const entry = { headline: trHeadline, description: trDesc };
        state.translationsByKey[key] = entry;
        this.setLocalCache(key, entry);
        state.activeLangByArticle[articleId] = targetLang;
        console.info('[NEWSHIVE] translate rendered', { articleId, targetLang });
      } catch (err) {
        state.translateError[articleId] = err.message;
        showToast(err.message);
      } finally {
        state.translateLoading[articleId] = false;
        syncUi();
      }
    }
  };

  const SummarizeModule = {
    getLocalCache(key) {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.SUMMARY_PREFIX + key);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    setLocalCache(key, val) {
      try { localStorage.setItem(STORAGE_KEYS.SUMMARY_PREFIX + key, JSON.stringify(val)); } catch {}
    },
    async summarizeArticle(articleId) {
      const article = findArticleById(articleId);
      if (!article) {
        showToast('Article not found.');
        return;
      }

      const syncUi = () => {
        ShortFeedModule.rerenderCard(articleId);
        if (state.activeReaderArticleId === articleId) {
          renderReaderBody(findArticleById(articleId));
        }
      };

      const key = `${articleId}_${state.kidsMode ? 'kids' : 'std'}`;
      if (state.summariesById[key]) {
        syncUi();
        return;
      }

      const local = this.getLocalCache(key);
      if (local) {
        state.summariesById[key] = local.summary || local;
        if (local.meta) state.summaryMetaById[key] = local.meta;
        syncUi();
        return;
      }

      if (state.summaryLoading[articleId]) return;
      state.summaryLoading[articleId] = true;
      state.summaryError[articleId] = null;
      syncUi();

      try {
        const res = await fetch(`${API_ENDPOINT}?action=summarize`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: article.id,
            headline: article.headline,
            description: article.description || article.content || '',
            publisher: article.publisher,
            publishedAt: article.publishedAt,
            category: article.category,
            url: article.url,
            kidsMode: state.kidsMode
          })
        });
        const data = await res.json().catch(() => null);
        console.info('[NEWSHIVE] summarize response', {
          status: res.status,
          ok: Boolean(data?.ok),
          providerUsed: data?.providerUsed || null,
          errorCode: data?.errorCode || null
        });

        if (!res.ok || !data?.ok || !data?.summary) {
          const msg = data?.errorCode === 'NO_AI_PROVIDER_CONFIGURED'
            ? 'No AI provider keys configured on the server. You can still read the available news content.'
            : 'Enhanced explanation is temporarily unavailable. You can still read the available news content.';
          state.summaryError[articleId] = {
            message: msg,
            retryable: data?.errorCode !== 'SOURCE_RESTRICTED' && data?.errorCode !== 'NO_AI_PROVIDER_CONFIGURED'
          };
          showToast(msg);
          return;
        }

        state.summariesById[key] = data.summary;
        state.summaryMetaById[key] = {
          providerLabel: data.providerLabel || 'AI',
          fallbackTriggered: Boolean(data.fallbackTriggered)
        };
        this.setLocalCache(key, { summary: data.summary, meta: state.summaryMetaById[key] });
        console.info('[NEWSHIVE] summarize rendered', { articleId, provider: data.providerUsed });
      } catch (err) {
        state.summaryError[articleId] = {
          message: 'Enhanced explanation is temporarily unavailable. You can still read the available news content.',
          retryable: true
        };
        showToast('Network error while generating summary.');
      } finally {
        state.summaryLoading[articleId] = false;
        syncUi();
      }
    },
    async translateSummary(articleId, targetLang) {
      const baseKey = `${articleId}_${state.kidsMode ? 'kids' : 'std'}`;
      const base = state.summariesById[baseKey];
      if (!base) return;

      if (targetLang === 'en') {
        delete state.summaryTransByKey[articleId];
        ShortFeedModule.rerenderCard(articleId);
        return;
      }

      const cacheKey = `${baseKey}_tr_${targetLang}`;
      const cached = this.getLocalCache(cacheKey);
      if (cached) {
        state.summaryTransByKey[articleId] = { lang: targetLang, summary: cached };
        ShortFeedModule.rerenderCard(articleId);
        return;
      }

      state.summaryLoading[articleId] = true;
      ShortFeedModule.rerenderCard(articleId);

      try {
        const texts = [base.whatHappened, base.whyItMatters, base.remember, ...(base.keyPoints || [])];
        const translated = await TranslateModule.translateTexts(texts, targetLang);
        const trSummary = {
          whatHappened: translated[0],
          whyItMatters: translated[1],
          remember: translated[2],
          keyPoints: translated.slice(3),
          insufficientSource: base.insufficientSource
        };
        this.setLocalCache(cacheKey, trSummary);
        state.summaryTransByKey[articleId] = { lang: targetLang, summary: trSummary };
      } catch (err) {
        showToast(err.message);
      } finally {
        state.summaryLoading[articleId] = false;
        ShortFeedModule.rerenderCard(articleId);
      }
    }
  };

  /* ==========================================================================
     5. BOOKMARKS MODULE (Stories + GK Facts)
     ========================================================================== */

  const BookmarkModule = {
    load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.BOOKMARKS);
        if (raw) {
          const parsed = JSON.parse(raw);
          state.bookmarks = Array.isArray(parsed) ? parsed : [];
        } else {
          const legacy = localStorage.getItem(STORAGE_KEYS.LEGACY_BOOKMARKS);
          if (legacy) {
            const parsedLegacy = JSON.parse(legacy);
            state.bookmarks = Array.isArray(parsedLegacy)
              ? parsedLegacy.map((item) => ({ ...item, type: item.type || 'story' }))
              : [];
            this.save();
          }
        }
      } catch {
        state.bookmarks = [];
      }
    },
    save() {
      try { localStorage.setItem(STORAGE_KEYS.BOOKMARKS, JSON.stringify(state.bookmarks)); } catch {}
    },
    isSaved(id) {
      return state.bookmarks.some((b) => b.id === id);
    },
    toggleStory(id) {
      if (this.isSaved(id)) {
        state.bookmarks = state.bookmarks.filter((b) => b.id !== id);
        showToast('Removed from saved');
      } else {
        const article = findArticleById(id);
        if (!article) return;
        state.bookmarks.unshift({ ...article, type: 'story', savedAt: new Date().toISOString() });
        showToast('Story saved for later');
      }
      this.save();
      this.updateBadge();
      this.syncDom(id);
      if (state.view === 'bookmarks') this.renderView();
    },
    toggleGk(gkId) {
      if (this.isSaved(gkId)) {
        state.bookmarks = state.bookmarks.filter((b) => b.id !== gkId);
        showToast('Removed GK fact from saved');
      } else {
        const fact = (state.digest?.gkFacts || []).find((f) => f.id === gkId);
        if (!fact) return;
        state.bookmarks.unshift({ ...fact, type: 'gk', savedAt: new Date().toISOString() });
        showToast('GK fact saved for later');
      }
      this.save();
      this.updateBadge();
      this.syncDom(gkId);
      if (state.view === 'bookmarks') this.renderView();
    },
    updateBadge() {
      const badge = document.getElementById('bookmarkCountBadge');
      if (badge) badge.textContent = String(state.bookmarks.length);
      updateToolbarState();
    },
    syncDom(id) {
      const saved = this.isSaved(id);
      document.querySelectorAll(`[data-bookmark-id="${id}"], [data-bookmark-gk="${id}"]`).forEach((btn) => {
        btn.classList.toggle('is-saved', saved);
        btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
        const label = btn.querySelector('.bookmark-btn-text');
        if (label) label.textContent = saved ? t('btn_saved') : t('btn_save');
      });
      updateToolbarState();
    },
    renderView() {
      const main = document.getElementById('appMain');
      const storiesCount = state.bookmarks.filter((b) => b.type !== 'gk').length;
      const gkCount = state.bookmarks.filter((b) => b.type === 'gk').length;

      const filtered = state.bookmarks.filter((item) => {
        if (state.bookmarkFilter === 'stories') return item.type !== 'gk';
        if (state.bookmarkFilter === 'gk') return item.type === 'gk';
        return true;
      });

      let html = '<section class="section-block">';
      html += `<div class="section-header"><h1 class="section-title">${escapeHtml(t('nav_saved'))}</h1>` +
              `<span style="font-size:0.8125rem;color:var(--ink-muted);">${state.bookmarks.length} saved</span></div>`;

      html += '<div class="filter-tabs" role="tablist" aria-label="Filter saved items">';
      html += `<button type="button" class="tab-btn${state.bookmarkFilter === 'all' ? ' is-active' : ''}" data-bm-filter="all">All (${state.bookmarks.length})</button>`;
      html += `<button type="button" class="tab-btn${state.bookmarkFilter === 'stories' ? ' is-active' : ''}" data-bm-filter="stories">Stories (${storiesCount})</button>`;
      html += `<button type="button" class="tab-btn${state.bookmarkFilter === 'gk' ? ' is-active' : ''}" data-bm-filter="gk">GK Facts (${gkCount})</button>`;
      html += '</div>';

      if (filtered.length === 0) {
        html += renderEmptyBoxHtml('No saved items here', 'Save news stories or Knowledge Corner GK facts to read or review them anytime.');
      } else {
        const savedStories = filtered.filter((i) => i.type !== 'gk');
        const savedGk = filtered.filter((i) => i.type === 'gk');
        indexArticles(savedStories);

        if (savedStories.length > 0) {
          html += `<div class="short-feed-shell"><div class="short-feed-stream" style="margin-bottom:28px;">${savedStories.map(renderShortCardHtml).join('')}</div></div>`;
        }
        if (savedGk.length > 0) {
          html += `<div class="gk-grid">${savedGk.map(renderGkCardHtml).join('')}</div>`;
        }
      }
      html += '</section>';
      main.innerHTML = html;
    }
  };

  /* ==========================================================================
     6. READ-ALOUD MODULE (Web Speech API)
     ========================================================================== */

  const SpeechModule = {
    init() {
      if (!state.audio.supported) return;
      this.loadVoices();
      if (typeof window.speechSynthesis.onvoiceschanged !== 'undefined') {
        window.speechSynthesis.onvoiceschanged = () => this.loadVoices();
      }
    },
    loadVoices() {
      if (!state.audio.supported) return;
      const all = window.speechSynthesis.getVoices() || [];
      const english = all.filter((v) => v.lang && v.lang.toLowerCase().startsWith('en'));
      state.audio.voices = english.length > 0 ? english : all;

      const select = document.getElementById('audioVoiceSelect');
      if (!select) return;
      select.innerHTML = state.audio.voices.map((v) =>
        `<option value="${escapeAttr(v.voiceURI)}">${escapeHtml(v.name)} (${escapeHtml(v.lang)})</option>`
      ).join('');

      if (!state.audio.selectedVoiceURI && state.audio.voices.length > 0) {
        const preferred = state.audio.voices.find((v) => v.default) || state.audio.voices[0];
        state.audio.selectedVoiceURI = preferred.voiceURI;
        select.value = preferred.voiceURI;
      }
    },
    speakQueue(segments) {
      if (!state.audio.supported) {
        showToast('Read-aloud is not supported in this browser.');
        return;
      }
      if (!Array.isArray(segments) || segments.length === 0) return;

      window.speechSynthesis.cancel();
      state.audio.queue = segments;
      state.audio.queueIndex = 0;
      state.audio.status = 'playing';
      this.updateBar();
      this.playNext();
    },
    playNext() {
      if (state.audio.queueIndex >= state.audio.queue.length) {
        this.stop();
        return;
      }
      const item = state.audio.queue[state.audio.queueIndex];
      state.audio.currentLabel = item.label || 'Reading aloud';
      this.updateBar();

      const utter = new SpeechSynthesisUtterance(item.text);
      utter.lang = 'en-US';
      utter.rate = 0.98;
      if (state.audio.selectedVoiceURI) {
        const voice = state.audio.voices.find((v) => v.voiceURI === state.audio.selectedVoiceURI);
        if (voice) utter.voice = voice;
      }
      utter.onend = () => {
        if (state.audio.status === 'idle') return;
        state.audio.queueIndex += 1;
        this.playNext();
      };
      utter.onerror = () => this.stop();
      window.speechSynthesis.speak(utter);
    },
    togglePauseResume() {
      if (!state.audio.supported) return;
      if (state.audio.status === 'playing') {
        window.speechSynthesis.pause();
        state.audio.status = 'paused';
      } else if (state.audio.status === 'paused') {
        window.speechSynthesis.resume();
        state.audio.status = 'playing';
      }
      this.updateBar();
    },
    stop() {
      if (state.audio.supported) window.speechSynthesis.cancel();
      state.audio.status = 'idle';
      state.audio.queue = [];
      state.audio.queueIndex = 0;
      state.audio.currentLabel = '';
      this.updateBar();
    },
    updateBar() {
      const bar = document.getElementById('audioBar');
      const dot = document.getElementById('audioStatusDot');
      const text = document.getElementById('audioStatusText');
      const btn = document.getElementById('audioPauseResumeBtn');
      if (!bar || !text || !btn) return;

      if (state.audio.status === 'idle') {
        bar.style.display = 'none';
        return;
      }
      bar.style.display = 'block';
      dot.classList.toggle('is-paused', state.audio.status === 'paused');
      text.textContent = `${state.audio.status === 'paused' ? 'Paused: ' : 'Listening: '}${state.audio.currentLabel}`;
      btn.textContent = state.audio.status === 'paused' ? 'Resume' : 'Pause';
    }
  };

  /* ==========================================================================
     7. SHORT SCROLLING NEWS FEED MODULE
     ========================================================================== */

  const ShortFeedModule = {
    async load(category, page, append) {
      const label = category === 'latest' ? t('feed_title_latest') : (CATEGORY_LABELS[category] || category);

      if (!append) {
        state.feed = { articles: [], nextPage: null, loading: true, loadingMore: false };
        state.activeStoryId = null;
        renderGridSkeleton(label);
      } else {
        if (state.feed.loadingMore) return;
        state.feed.loadingMore = true;
        const btn = document.getElementById('loadMoreFeedBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Loading...'; }
      }

      try {
        const res = await apiFetch({
          action: 'news',
          category,
          page,
          kidsMode: state.kidsMode ? '1' : '0'
        });

        state.feed.loading = false;
        state.feed.loadingMore = false;

        if (!res.ok) {
          if (!append) {
            renderErrorState(
              formatErrorHeading(res.errorCode, `Unable to load ${label}`),
              res.error || 'News provider error.',
              'retryFeedBtn'
            );
          } else {
            showToast(res.error || 'Could not load more articles.');
          }
          return;
        }

        indexArticles(res.articles);
        updateFooterProvider(res.providerUsed, res.fallbackTriggered);

        state.feed.articles = append
          ? deduplicateClient(state.feed.articles.concat(res.articles || []))
          : (res.articles || []);
        state.feed.nextPage = res.nextPage || null;

        if (!state.activeStoryId && state.feed.articles.length > 0) {
          state.activeStoryId = state.feed.articles[0].id;
        }

        this.render(label);

        if (!append && state.language !== 'en' && state.activeStoryId) {
          TranslateModule.translateArticle(state.activeStoryId, state.language);
        }
      } catch (err) {
        state.feed.loading = false;
        state.feed.loadingMore = false;
        if (!append) renderErrorState('Network failure', err.message, 'retryFeedBtn');
        else showToast(err.message);
      }
    },
    render(titleOverride) {
      const main = document.getElementById('appMain');
      const label = titleOverride || (state.category === 'latest' ? t('feed_title_latest') : (CATEGORY_LABELS[state.category] || state.category));
      const articles = state.feed.articles;

      updateBreakingStrip(articles);

      let html = '<div class="short-feed-shell">';
      if (state.kidsMode) {
        html += '<div class="kids-banner"><span><strong>Kids Mode</strong> — Science, nature, space, education &amp; positive discoveries.</span>' +
                '<button type="button" class="btn-secondary btn-sm" id="exitKidsBtn">Switch to Standard</button></div>';
      }

      html += `<div class="section-header"><h1 class="section-title">${escapeHtml(label)}</h1>` +
              `<span style="font-size:0.8125rem;color:var(--ink-muted);">${articles.length} stories</span></div>`;

      if (articles.length === 0) {
        html += renderEmptyBoxHtml('No matching articles', `There are currently no recent dispatches in ${label}.`);
      } else {
        html += `<div class="short-feed-stream" id="shortFeedStream">${articles.map(renderShortCardHtml).join('')}</div>`;
        if (state.feed.nextPage) {
          html += '<div id="feedSentinel" style="height:20px;"></div>';
          html += '<div class="pagination-wrap"><button type="button" class="btn-secondary" id="loadMoreFeedBtn">Load more stories</button></div>';
        }
      }
      html += '</div>';
      main.innerHTML = html;

      this.setupObservers();
      updateToolbarState();
    },
    rerenderCard(articleId) {
      const card = document.querySelector(`.short-card[data-short-id="${articleId}"]`);
      const article = findArticleById(articleId);
      if (!card || !article) return;
      const temp = document.createElement('div');
      temp.innerHTML = renderShortCardHtml(article);
      const newCard = temp.firstElementChild;
      card.replaceWith(newCard);
      this.setupObservers();
      updateToolbarState();
    },
    setupObservers() {
      if (activeCardObserver) activeCardObserver.disconnect();
      if (infiniteScrollObserver) infiniteScrollObserver.disconnect();

      const cards = document.querySelectorAll('.short-card[data-short-id]');
      if (cards.length > 0 && 'IntersectionObserver' in window) {
        activeCardObserver = new IntersectionObserver((entries) => {
          let best = null;
          entries.forEach((entry) => {
            if (entry.isIntersecting && (!best || entry.intersectionRatio > best.intersectionRatio)) {
              best = entry;
            }
          });
          if (best) {
            const id = best.target.getAttribute('data-short-id');
            if (id && id !== state.activeStoryId) {
              state.activeStoryId = id;
              document.querySelectorAll('.short-card.is-active-story').forEach((el) => el.classList.remove('is-active-story'));
              best.target.classList.add('is-active-story');
              updateToolbarState();
            }
          }
        }, { threshold: [0.4, 0.7] });

        cards.forEach((c) => activeCardObserver.observe(c));
      }

      const sentinel = document.getElementById('feedSentinel');
      if (sentinel && state.feed.nextPage && 'IntersectionObserver' in window) {
        infiniteScrollObserver = new IntersectionObserver((entries) => {
          if (entries.some((e) => e.isIntersecting) && !state.feed.loadingMore) {
            ShortFeedModule.load(state.category, state.feed.nextPage, true);
          }
        }, { rootMargin: '250px' });
        infiniteScrollObserver.observe(sentinel);
      }
    }
  };

  function updateToolbarState() {
    const bar = document.getElementById('readingToolbar');
    const titleEl = document.getElementById('toolbarActiveTitle');
    const bmText = document.getElementById('toolbarBookmarkText');
    const bmBtn = document.getElementById('toolbarBookmarkBtn');
    if (!bar || !titleEl) return;

    const show = (state.view === 'wire' || state.view === 'category') && state.feed.articles.length > 0 && state.activeStoryId;
    bar.style.display = show ? 'block' : 'none';
    document.body.classList.toggle('has-reading-toolbar', Boolean(show));

    if (!show) return;
    const active = findArticleById(state.activeStoryId);
    if (!active) return;

    const lang = state.activeLangByArticle[active.id] || 'en';
    const tr = lang !== 'en' ? state.translationsByKey[`${active.id}_${lang}`] : null;
    titleEl.textContent = tr?.headline || active.headline;

    const saved = BookmarkModule.isSaved(active.id);
    if (bmText) bmText.textContent = saved ? t('btn_saved') : t('btn_save');
    if (bmBtn) bmBtn.classList.toggle('is-active', saved);
  }

  /* ==========================================================================
     8. DAILY 5 DIGEST, KNOWLEDGE CORNER & GOOD NEWS MODULE
     ========================================================================== */

  const DailyDigestModule = {
    getTodayDate() {
      return new Date().toISOString().slice(0, 10);
    },
    getCacheKey(dateStr, lang = 'en') {
      return `${STORAGE_KEYS.DIGEST_PREFIX}${dateStr}_${lang}_${state.kidsMode ? 'kids' : 'std'}`;
    },
    getLocalCachedDigest(dateStr, lang = 'en') {
      try {
        const raw = localStorage.getItem(this.getCacheKey(dateStr, lang));
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    saveLocalDigest(dateStr, data, lang = 'en') {
      try { localStorage.setItem(this.getCacheKey(dateStr, lang), JSON.stringify(data)); } catch {}
    },
    async load(forceRefresh = false) {
      const today = this.getTodayDate();
      state.digestViewLang = state.language;

      if (!forceRefresh) {
        const langCached = this.getLocalCachedDigest(today, state.language);
        if (langCached && langCached.aiAvailable) {
          state.digest = langCached;
          indexArticles(langCached.stories);
          QuizModule.reset(langCached.quiz || []);
          this.render(langCached);
          return;
        }

        const enCached = this.getLocalCachedDigest(today, 'en');
        if (enCached && enCached.aiAvailable) {
          state.digest = enCached;
          indexArticles(enCached.stories);
          QuizModule.reset(enCached.quiz || []);
          if (state.language !== 'en') {
            await this.applyLanguage(state.language);
          } else {
            this.render(enCached);
          }
          return;
        }
      }

      renderDigestSkeleton();

      try {
        const res = await apiFetch({
          action: 'digest',
          date: today,
          refresh: forceRefresh ? '1' : '0',
          kidsMode: state.kidsMode ? '1' : '0'
        });

        if (!res.ok) {
          renderErrorState('Daily 5 temporarily unavailable', res.error || 'News providers unavailable.', 'retryDigestBtn');
          return;
        }

        state.digest = res;
        if (res.aiAvailable) {
          this.saveLocalDigest(today, res, 'en');
          indexArticles(res.stories);
          QuizModule.reset(res.quiz || []);
          if (state.language !== 'en') {
            await this.applyLanguage(state.language);
            return;
          }
        } else if (Array.isArray(res.fallbackArticles)) {
          indexArticles(res.fallbackArticles);
        }

        updateFooterProvider(res.providerUsed, res.fallbackTriggered, res.digestDate);
        this.render(res);
      } catch (err) {
        renderErrorState('Unable to load Daily 5', err.message, 'retryDigestBtn');
      }
    },
    async applyLanguage(targetLang) {
      if (!state.digest || !state.digest.aiAvailable) {
        await this.load(false);
        return;
      }

      const today = state.digest.digestDate || this.getTodayDate();
      if (targetLang === 'en') {
        const enCached = this.getLocalCachedDigest(today, 'en') || state.digest;
        state.digest = enCached;
        state.digestViewLang = 'en';
        QuizModule.reset(enCached.quiz || []);
        this.render(enCached);
        return;
      }

      const cachedTr = this.getLocalCachedDigest(today, targetLang);
      if (cachedTr) {
        state.digest = cachedTr;
        state.digestViewLang = targetLang;
        QuizModule.reset(cachedTr.quiz || []);
        this.render(cachedTr);
        return;
      }

      const baseEn = this.getLocalCachedDigest(today, 'en') || state.digest;
      showToast(`Translating Daily 5 to ${targetLang === 'te' ? 'తెలుగు' : 'हिन्दी'}...`);

      try {
        const cloned = JSON.parse(JSON.stringify(baseEn));
        // Translate story headlines + explanations in bounded batches
        for (const st of (cloned.stories || [])) {
          const texts = [st.headline, st.explanation.whatHappened, st.explanation.whyItMatters, st.explanation.whatToUnderstand];
          const tr = await TranslateModule.translateTexts(texts, targetLang);
          st.headline = tr[0];
          st.explanation.whatHappened = tr[1];
          st.explanation.whyItMatters = tr[2];
          st.explanation.whatToUnderstand = tr[3];
        }
        // Translate GK facts
        if (Array.isArray(cloned.gkFacts) && cloned.gkFacts.length > 0) {
          const gkTexts = cloned.gkFacts.flatMap((g) => [g.title, g.fact, g.easyExplanation]);
          const trGk = await TranslateModule.translateTexts(gkTexts, targetLang);
          cloned.gkFacts.forEach((g, idx) => {
            g.title = trGk[idx * 3];
            g.fact = trGk[idx * 3 + 1];
            g.easyExplanation = trGk[idx * 3 + 2];
          });
        }
        cloned.translatedTo = targetLang;
        this.saveLocalDigest(today, cloned, targetLang);
        state.digest = cloned;
        state.digestViewLang = targetLang;
        this.render(cloned);
      } catch (err) {
        showToast(err.message);
        this.render(state.digest);
      }
    },
    refreshDigest() {
      const now = Date.now();
      if (now - state.lastDigestRefreshClick < 30000) {
        showToast('Edition is already up to date.');
        return;
      }
      state.lastDigestRefreshClick = now;
      this.load(true);
    },
    render(digest) {
      const main = document.getElementById('appMain');
      const formattedDate = formatDigestDate(digest.digestDate);

      let html = '';
      if (state.kidsMode) {
        html += '<div class="kids-banner"><span><strong>Kids Mode Daily 5</strong> — Student-friendly explanations &amp; discoveries.</span>' +
                '<button type="button" class="btn-secondary btn-sm" id="exitKidsBtn">Switch to Standard</button></div>';
      }

      html += '<section class="digest-hero" aria-label="Daily 5 Overview">';
      html += '<div class="digest-hero-top"><div>';
      html += `<div class="digest-kicker">${escapeHtml(t('digest_kicker'))}</div>`;
      html += `<h1 class="digest-title">${escapeHtml(t('digest_title'))}</h1>`;
      html += '<p class="digest-lead">Five important developments explained in simple language, paired with verified positive progress, daily general knowledge, and a five-question challenge.</p>';
      html += '<div class="digest-meta-pills">';
      html += `<span class="meta-pill">Edition: <strong>${escapeHtml(formattedDate)}</strong></span>`;
      if (digest.aiAvailable) {
        html += `<span class="meta-pill">Reading time: <strong>~${escapeHtml(String(digest.readingTimeMinutes || 5))} min</strong></span>`;
        html += `<span class="meta-pill">Stories: <strong>${(digest.stories || []).length}</strong></span>`;
      }
      if (digest.translatedTo && digest.translatedTo !== 'en') {
        html += '<span class="meta-pill">Translated by Sarvam AI</span>';
      }
      html += '</div></div></div>';

      html += '<div class="digest-hero-actions">';
      if (digest.aiAvailable) {
        html += '<button type="button" class="btn-primary" id="listenFullDigestBtn">Listen to Full Digest</button>';
      }
      if (digest.translatedTo && digest.translatedTo !== 'en') {
        html += `<button type="button" class="btn-secondary" id="viewOriginalDigestBtn">${escapeHtml(t('btn_original'))}</button>`;
      }
      html += '<button type="button" class="btn-secondary" id="refreshDigestBtn">Refresh Edition</button>';
      html += '<button type="button" class="btn-secondary" data-jump-category="latest">Latest Short Feed</button>';

      if (digest.aiAvailable) {
        html += '<div class="digest-jump-nav">';
        if ((digest.goodNews || []).length > 0) {
          html += '<button type="button" class="cat-pill" data-scroll-target="goodNewsSection">Good News</button>';
        }
        html += '<button type="button" class="cat-pill" data-scroll-target="knowledgeCornerSection">Knowledge Corner</button>';
        html += '<button type="button" class="cat-pill" data-scroll-target="dailyQuizSection">Daily Quiz</button>';
        html += '</div>';
      }
      html += '</div></section>';

      if (!digest.aiAvailable) {
        html += `<div class="state-box" style="margin-bottom:32px;">` +
          `<h2 class="state-title">AI Explanations &amp; Quiz Temporarily Unavailable</h2>` +
          `<p class="state-desc">${escapeHtml(digest.aiError || 'You can continue reading real news on the Latest feed.')}</p>` +
          `<button type="button" class="btn-secondary" data-jump-category="latest">Open Latest Short Feed</button>` +
        `</div>`;
        if (Array.isArray(digest.fallbackArticles) && digest.fallbackArticles.length > 0) {
          html += `<div class="short-feed-shell"><div class="short-feed-stream">${digest.fallbackArticles.map(renderShortCardHtml).join('')}</div></div>`;
        }
        main.innerHTML = html;
        return;
      }

      const stories = digest.stories || [];
      html += '<section class="section-block" id="daily5StoriesSection" aria-label="Daily 5 Stories">';
      html += '<div class="section-header"><div><h2 class="section-title">The Daily 5</h2>' +
              '<p class="section-subtitle">Original reporting from verified publishers with AI-assisted simple explanations.</p></div></div>';
      html += stories.length === 0
        ? renderEmptyBoxHtml('No digest stories available', 'Insufficient articles were returned today.')
        : `<div class="digest-list">${stories.map((st, idx) => renderDigestStoryCardHtml(st, idx)).join('')}</div>`;
      html += '</section>';

      const goodNews = digest.goodNews || [];
      html += '<section class="section-block" id="goodNewsSection" aria-label="Good News">';
      html += '<div class="section-header"><div><h2 class="section-title">GOOD NEWS — Progress Worth Knowing</h2>' +
              '<p class="section-subtitle">Verified positive developments supported directly by today’s reporting.</p></div></div>';
      html += goodNews.length === 0
        ? renderEmptyBoxHtml('No verified positive-development highlights in today’s five stories', 'NEWSHIVE only labels stories as Good News when source reporting supports it.')
        : `<div class="good-news-grid">${goodNews.map(renderGoodNewsCardHtml).join('')}</div>`;
      html += '</section>';

      const gkFacts = digest.gkFacts || [];
      html += '<section class="section-block" id="knowledgeCornerSection" aria-label="Knowledge Corner">';
      html += `<div class="section-header"><div><h2 class="section-title">${escapeHtml(t('nav_gk'))}</h2>` +
              '<p class="section-subtitle">Five daily general knowledge facts explained clearly.</p></div></div>';
      html += gkFacts.length === 0
        ? renderEmptyBoxHtml('Knowledge Corner unavailable', 'No GK facts were generated for this edition.')
        : `<div class="gk-grid">${gkFacts.map(renderGkCardHtml).join('')}</div>`;
      html += '</section>';

      html += '<section class="section-block" id="dailyQuizSection" aria-label="Today’s News Challenge">';
      html += '<div class="section-header"><div><h2 class="section-title">TODAY’S NEWS CHALLENGE</h2>' +
              '<p class="section-subtitle">Test your understanding of today’s five stories.</p></div></div>';
      html += `<div id="quizContainer">${QuizModule.renderHtml()}</div>`;
      html += '</section>';

      main.innerHTML = html;

      if (state.view === 'gk') {
        const gkEl = document.getElementById('knowledgeCornerSection');
        if (gkEl) setTimeout(() => gkEl.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
      }
    },
    listenToStory(story) {
      const e = story.explanation;
      const text = [story.headline, `Reported by ${story.publisher}.`, e.whatHappened, e.whyItMatters, e.whatToUnderstand].filter(Boolean).join(' ');
      SpeechModule.speakQueue([{ label: story.headline.slice(0, 55), text }]);
    },
    listenToGk(fact) {
      SpeechModule.speakQueue([{ label: `GK: ${fact.title}`, text: `${fact.title}. ${fact.fact}. ${fact.easyExplanation}` }]);
    },
    listenToFullDigest() {
      if (!state.digest || !state.digest.aiAvailable) return;
      const segments = [{ label: 'Daily 5 Intro', text: `NEWSHIVE Daily 5 for ${formatDigestDate(state.digest.digestDate)}.` }];
      (state.digest.stories || []).forEach((st, i) => {
        segments.push({
          label: `Story ${i + 1}: ${st.headline.slice(0, 40)}`,
          text: `Story ${i + 1}. ${st.headline}, by ${st.publisher}. ${st.explanation.whatHappened} ${st.explanation.whyItMatters}`
        });
      });
      (state.digest.gkFacts || []).forEach((gk, i) => {
        segments.push({ label: `GK ${i + 1}: ${gk.title}`, text: `${gk.title}. ${gk.fact}. ${gk.easyExplanation}` });
      });
      SpeechModule.speakQueue(segments);
    }
  };

  /* ==========================================================================
     9. QUIZ MODULE
     ========================================================================== */

  const QuizModule = {
    reset(questions) {
      state.quiz = { questions: Array.isArray(questions) ? questions : [], currentIndex: 0, answers: [], completed: false };
    },
    getQuestions() {
      return state.quiz.questions || state.digest?.quiz || [];
    },
    selectOption(optionIdx) {
      const questions = this.getQuestions();
      const idx = state.quiz.currentIndex;
      if (state.quiz.completed || state.quiz.answers[idx] !== undefined) return;
      const q = questions[idx];
      if (!q) return;
      state.quiz.answers[idx] = { selectedIndex: optionIdx, isCorrect: optionIdx === q.correctIndex };
      this.refreshContainer();
    },
    nextQuestion() {
      const questions = this.getQuestions();
      if (state.quiz.currentIndex + 1 < questions.length) state.quiz.currentIndex += 1;
      else state.quiz.completed = true;
      this.refreshContainer();
    },
    retry() {
      this.reset(this.getQuestions());
      this.refreshContainer();
    },
    refreshContainer() {
      const el = document.getElementById('quizContainer');
      if (el) el.innerHTML = this.renderHtml();
    },
    renderHtml() {
      const questions = this.getQuestions();
      if (!questions || questions.length === 0) return renderEmptyBoxHtml('Quiz unavailable', 'Questions could not be generated for this edition.');
      if (state.quiz.completed) return this.renderResultsHtml(questions);

      const idx = state.quiz.currentIndex;
      const q = questions[idx];
      const answer = state.quiz.answers[idx];
      const answered = answer !== undefined;
      const pct = Math.round(((idx + (answered ? 1 : 0)) / questions.length) * 100);
      const letters = ['A', 'B', 'C', 'D'];

      let html = '<div class="quiz-card">';
      html += `<div class="quiz-progress-row"><span>Question ${idx + 1} of ${questions.length}</span>` +
              `<span>Score: ${state.quiz.answers.filter((a) => a?.isCorrect).length} / ${questions.length}</span></div>`;
      html += `<div class="quiz-progress-bar"><div class="quiz-progress-fill" style="width:${pct}%;"></div></div>`;
      html += `<h3 class="quiz-question">${escapeHtml(q.question)}</h3><div class="quiz-options">`;

      q.options.forEach((opt, optIdx) => {
        let cls = 'quiz-option-btn';
        if (answered) {
          if (optIdx === q.correctIndex) cls += ' is-correct';
          else if (optIdx === answer.selectedIndex) cls += ' is-wrong';
        }
        html += `<button type="button" class="${cls}" data-quiz-option="${optIdx}"${answered ? ' disabled' : ''}>` +
                `<span class="quiz-option-letter">${letters[optIdx]}.</span><span>${escapeHtml(opt)}</span></button>`;
      });
      html += '</div>';

      if (answered) {
        const safeUrl = sanitizeHttpUrl(q.sourceUrl);
        html += `<div class="quiz-feedback"><div class="quiz-feedback-status ${answer.isCorrect ? 'is-correct' : 'is-wrong'}">` +
                `${answer.isCorrect ? 'Correct' : 'Incorrect'}</div>` +
                `<p class="explain-text" style="font-size:0.875rem;margin-bottom:8px;">${escapeHtml(q.explanation)}</p>` +
                (q.sourcePublisher && safeUrl ? `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="section-action">Source: ${escapeHtml(q.sourcePublisher)}</a>` : '') +
                `</div><button type="button" class="btn-primary" id="quizNextBtn">${idx + 1 >= questions.length ? 'View Results' : 'Next Question'}</button>`;
      }
      html += '</div>';
      return html;
    },
    renderResultsHtml(questions) {
      const score = state.quiz.answers.filter((a) => a?.isCorrect).length;
      let html = `<div class="quiz-card"><div class="quiz-results-score">${score} / ${questions.length}</div>` +
        `<p class="explain-text" style="margin-bottom:16px;">You answered ${score} out of ${questions.length} questions correctly.</p><div class="quiz-review-list">`;
      questions.forEach((q, i) => {
        const ok = state.quiz.answers[i]?.isCorrect;
        html += `<div class="quiz-review-item"><div style="font-weight:600;margin-bottom:4px;color:${ok ? 'var(--signal-positive)' : 'var(--signal-error)'};">` +
          `Q${i + 1}: ${ok ? 'Correct' : 'Incorrect'} — ${escapeHtml(q.question)}</div>` +
          `<div style="color:var(--ink-secondary);margin-bottom:4px;">Correct answer: <strong>${escapeHtml(q.options[q.correctIndex])}</strong></div>` +
          `<div style="color:var(--ink-secondary);">${escapeHtml(q.explanation)}</div></div>`;
      });
      html += '</div><button type="button" class="btn-primary" id="quizRetryBtn">Retry Challenge</button></div>';
      return html;
    }
  };

  /* ==========================================================================
     10. SEARCH MODULE
     ========================================================================== */

  const SearchModule = {
    renderView() {
      const main = document.getElementById('appMain');
      const s = state.search;
      const categoryOptions = '<option value="">All categories</option>' +
        ALL_CATEGORIES.filter((c) => !['daily5', 'wire', 'gk'].includes(c.slug))
          .map((c) => `<option value="${escapeAttr(c.slug)}"${s.category === c.slug ? ' selected' : ''}>${escapeHtml(c.label)}</option>`)
          .join('');

      const suggestions = state.recentSearches.length > 0
        ? state.recentSearches
        : ['Artificial Intelligence', 'Climate Science', 'India Economy', 'Public Health'];

      let html = '<section class="section-block">';
      html += `<div class="section-header"><h1 class="section-title">${escapeHtml(t('nav_search'))}</h1></div>`;
      html += '<div class="search-panel"><div class="search-bar-row"><div class="search-input-wrap">';
      html += `<input type="search" id="searchInput" class="search-input" placeholder="Search headlines, topics, or publishers..." value="${escapeAttr(s.query)}" aria-label="Search news">`;
      html += `<button type="button" id="searchClearBtn" class="search-clear-btn" aria-label="Clear search" style="display:${s.query ? 'grid' : 'none'};">&times;</button>`;
      html += '</div><button type="button" id="searchSubmitBtn" class="btn-primary">Search</button></div>';
      html += '<div class="search-filters">';
      html += `<select id="searchCategoryFilter" class="filter-select" aria-label="Filter by category">${categoryOptions}</select>`;
      html += `<select id="searchSortFilter" class="filter-select" aria-label="Sort results">` +
              `<option value="publishedAt"${s.sortBy === 'publishedAt' ? ' selected' : ''}>Newest first</option>` +
              `<option value="relevance"${s.sortBy === 'relevance' ? ' selected' : ''}>Most relevant</option></select>`;
      html += '</div>';
      html += `<div class="suggestions-row"><span class="suggestions-label">${state.recentSearches.length > 0 ? 'Recent:' : 'Suggested:'}</span>`;
      html += suggestions.map((term) => `<button type="button" class="suggestion-chip" data-suggest-query="${escapeAttr(term)}">${escapeHtml(term)}</button>`).join('');
      html += '</div></div>';
      html += `<div id="searchResultsContainer">${this.renderResultsHtml()}</div></section>`;

      main.innerHTML = html;
      this.bindControls();
      const input = document.getElementById('searchInput');
      if (input && !s.hasSearched) input.focus();
    },
    renderResultsHtml() {
      const s = state.search;
      if (s.loading) return `<div class="short-feed-shell"><div class="short-feed-stream">${[1, 2, 3].map(renderShortSkeletonHtml).join('')}</div></div>`;
      if (s.error) return `<div class="state-box"><h2 class="state-title">Search unavailable</h2><p class="state-desc">${escapeHtml(s.error)}</p></div>`;
      if (!s.hasSearched) return renderEmptyBoxHtml('Enter a keyword to search', 'Search across NewsData.io, Currents, and GDELT.');
      if (s.articles.length === 0) return renderEmptyBoxHtml('No matching articles', `No stories matched "${s.query}".`);

      let out = `<div class="short-feed-shell"><div class="short-feed-stream">${s.articles.map(renderShortCardHtml).join('')}</div>`;
      if (s.nextPage) out += '<div class="pagination-wrap"><button type="button" class="btn-secondary" id="loadMoreSearchBtn">Load more results</button></div>';
      out += '</div>';
      return out;
    },
    bindControls() {
      const input = document.getElementById('searchInput');
      const clearBtn = document.getElementById('searchClearBtn');
      const submitBtn = document.getElementById('searchSubmitBtn');
      const catFilter = document.getElementById('searchCategoryFilter');
      const sortFilter = document.getElementById('searchSortFilter');
      if (!input) return;

      input.addEventListener('input', () => {
        state.search.query = input.value;
        if (clearBtn) clearBtn.style.display = input.value ? 'grid' : 'none';
        clearTimeout(searchDebounceTimer);
        if (input.value.trim().length >= 2) searchDebounceTimer = setTimeout(() => this.execute('', false), 450);
      });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(searchDebounceTimer); this.execute('', false); } });
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          input.value = ''; state.search.query = ''; state.search.hasSearched = false; state.search.articles = [];
          clearBtn.style.display = 'none';
          document.getElementById('searchResultsContainer').innerHTML = this.renderResultsHtml();
          input.focus();
        });
      }
      if (submitBtn) submitBtn.addEventListener('click', () => { clearTimeout(searchDebounceTimer); this.execute('', false); });
      if (catFilter) catFilter.addEventListener('change', () => { state.search.category = catFilter.value; if (state.search.query.trim()) this.execute('', false); });
      if (sortFilter) sortFilter.addEventListener('change', () => { state.search.sortBy = sortFilter.value; if (state.search.query.trim()) this.execute('', false); });
      document.querySelectorAll('[data-suggest-query]').forEach((chip) => {
        chip.addEventListener('click', () => {
          const q = chip.getAttribute('data-suggest-query');
          input.value = q; state.search.query = q;
          if (clearBtn) clearBtn.style.display = 'grid';
          this.execute('', false);
        });
      });
    },
    async execute(page, append) {
      const q = state.search.query.trim();
      if (!q) return;
      saveRecentSearch(q);
      state.search.error = null;

      if (!append) {
        state.search.loading = true;
        state.search.hasSearched = true;
        const container = document.getElementById('searchResultsContainer');
        if (container) container.innerHTML = this.renderResultsHtml();
      } else {
        const btn = document.getElementById('loadMoreSearchBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Loading...'; }
      }

      try {
        const res = await apiFetch({
          action: 'search',
          q,
          category: state.search.category,
          sortBy: state.search.sortBy,
          page,
          kidsMode: state.kidsMode ? '1' : '0'
        });
        state.search.loading = false;
        if (!res.ok) state.search.error = res.error || 'Search failed.';
        else {
          indexArticles(res.articles);
          updateFooterProvider(res.providerUsed, res.fallbackTriggered);
          state.search.articles = append ? state.search.articles.concat(res.articles || []) : (res.articles || []);
          state.search.nextPage = res.nextPage || null;
        }
      } catch (err) {
        state.search.loading = false;
        state.search.error = err.message;
      }

      const container = document.getElementById('searchResultsContainer');
      if (container) container.innerHTML = this.renderResultsHtml();
    }
  };

  /* ==========================================================================
     11. EVENT BINDINGS & NAVIGATION
     ========================================================================== */

  function bindGlobalEvents() {
    document.getElementById('brandHomeLink').addEventListener('click', (e) => {
      e.preventDefault();
      navigateTo('wire', 'latest');
    });

    document.querySelector('.primary-nav').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-view]');
      if (!btn) return;
      const view = btn.getAttribute('data-view');
      const cat = btn.getAttribute('data-category');
      navigateTo(view, cat || (view === 'wire' ? 'latest' : view));
    });

    document.getElementById('categoryRail').addEventListener('click', (e) => {
      const pill = e.target.closest('[data-rail-slug]');
      if (!pill) return;
      const slug = pill.getAttribute('data-rail-slug');
      if (slug === 'daily5' || slug === 'gk') navigateTo(slug);
      else if (slug === 'wire') navigateTo('wire', 'latest');
      else navigateTo('category', slug);
    });

    document.getElementById('langSelect').addEventListener('change', (e) => LanguageModule.setLanguage(e.target.value));
    document.getElementById('headerSearchForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = document.getElementById('headerSearchInput')?.value?.trim();
      if (!q) { navigateTo('search'); return; }
      state.search.query = q;
      navigateTo('search');
      SearchModule.execute('', false);
    });
    document.getElementById('kidsModeToggleBtn').addEventListener('click', () => KidsModeModule.toggle());
    document.getElementById('navSearchBtn').addEventListener('click', () => navigateTo('search'));
    document.getElementById('navBookmarksBtn').addEventListener('click', () => navigateTo('bookmarks'));
    document.getElementById('navNotificationsBtn').addEventListener('click', () => PushModule.openModal());
    document.getElementById('notifyCloseBtn').addEventListener('click', () => PushModule.closeModal());
    document.getElementById('notifyBackdrop').addEventListener('click', function (e) { if (e.target === this) PushModule.closeModal(); });
    document.getElementById('themeToggleBtn').addEventListener('click', () => ThemeModule.toggle());

    // Fixed Bottom / Contextual Toolbar Actions
    document.getElementById('toolbarTranslateBtn').addEventListener('click', () => {
      const targetId = state.activeStoryId || state.feed.articles[0]?.id;
      if (!targetId) { showToast('No active story selected.'); return; }
      state.activeStoryId = targetId;
      state.translatePanelOpen[targetId] = !state.translatePanelOpen[targetId];
      ShortFeedModule.rerenderCard(targetId);
      const card = document.querySelector(`.short-card[data-short-id="${targetId}"]`);
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    document.getElementById('toolbarSummarizeBtn').addEventListener('click', () => {
      const targetId = state.activeStoryId || state.feed.articles[0]?.id;
      if (!targetId) { showToast('No active story selected.'); return; }
      state.activeStoryId = targetId;
      SummarizeModule.summarizeArticle(targetId);
    });
    document.getElementById('toolbarBookmarkBtn').addEventListener('click', () => {
      const targetId = state.activeStoryId || state.feed.articles[0]?.id;
      if (!targetId) return;
      BookmarkModule.toggleStory(targetId);
    });
    document.getElementById('toolbarShareBtn').addEventListener('click', () => {
      const targetId = state.activeStoryId || state.feed.articles[0]?.id;
      if (!targetId) return;
      const art = findArticleById(targetId);
      if (art) shareArticle(art);
    });

    // Audio & Reader Modal
    document.getElementById('audioPauseResumeBtn').addEventListener('click', () => SpeechModule.togglePauseResume());
    document.getElementById('audioStopBtn').addEventListener('click', () => SpeechModule.stop());
    document.getElementById('audioVoiceSelect').addEventListener('change', (e) => { state.audio.selectedVoiceURI = e.target.value; });
    document.getElementById('readerCloseBtn').addEventListener('click', () => closeReader(true));
    document.getElementById('readerBackdrop').addEventListener('click', function (e) { if (e.target === this) closeReader(true); });
    document.getElementById('readerBookmarkBtn').addEventListener('click', () => {
      if (!state.activeReaderArticleId) return;
      BookmarkModule.toggleStory(state.activeReaderArticleId);
      syncReaderBookmarkButton();
    });
    document.getElementById('readerShareBtn').addEventListener('click', () => {
      if (!state.activeReaderArticleId) return;
      const art = findArticleById(state.activeReaderArticleId);
      if (art) shareArticle(art);
    });

    window.addEventListener('popstate', () => {
      if (state.activeReaderArticleId) {
        closeReader(false);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (state.activeReaderArticleId) closeReader();
        const nb = document.getElementById('notifyBackdrop');
        if (nb && nb.classList.contains('is-open')) PushModule.closeModal();
      }
    });

    // Delegated main content clicks
    document.getElementById('appMain').addEventListener('click', (e) => {
      const bmStory = e.target.closest('[data-bookmark-id]');
      if (bmStory) { e.stopPropagation(); BookmarkModule.toggleStory(bmStory.getAttribute('data-bookmark-id')); return; }

      const bmGk = e.target.closest('[data-bookmark-gk]');
      if (bmGk) { e.stopPropagation(); BookmarkModule.toggleGk(bmGk.getAttribute('data-bookmark-gk')); return; }

      const bmFilter = e.target.closest('[data-bm-filter]');
      if (bmFilter) { state.bookmarkFilter = bmFilter.getAttribute('data-bm-filter'); BookmarkModule.renderView(); return; }

      const toggleTr = e.target.closest('[data-toggle-translate]');
      if (toggleTr) {
        e.stopPropagation();
        const id = toggleTr.getAttribute('data-toggle-translate');
        state.translatePanelOpen[id] = !state.translatePanelOpen[id];
        ShortFeedModule.rerenderCard(id);
        return;
      }

      const doTr = e.target.closest('[data-translate-id]');
      if (doTr) {
        e.stopPropagation();
        TranslateModule.translateArticle(doTr.getAttribute('data-translate-id'), doTr.getAttribute('data-target-lang'));
        return;
      }

      const doSum = e.target.closest('[data-summarize-id]');
      if (doSum) {
        e.stopPropagation();
        SummarizeModule.summarizeArticle(doSum.getAttribute('data-summarize-id'));
        return;
      }

      const doSumTr = e.target.closest('[data-sum-translate]');
      if (doSumTr) {
        e.stopPropagation();
        SummarizeModule.translateSummary(doSumTr.getAttribute('data-sum-translate'), doSumTr.getAttribute('data-sum-lang'));
        return;
      }

      const shareShortBtn = e.target.closest('[data-share-short]');
      if (shareShortBtn) {
        e.stopPropagation();
        const art = findArticleById(shareShortBtn.getAttribute('data-share-short'));
        if (art) shareArticle(art);
        return;
      }

      const openReaderBtn = e.target.closest('[data-open-reader]');
      if (openReaderBtn) {
        e.stopPropagation();
        openReader(openReaderBtn.getAttribute('data-open-reader'), openReaderBtn);
        return;
      }

      const listenStoryBtn = e.target.closest('[data-listen-story]');
      if (listenStoryBtn) {
        e.stopPropagation();
        const st = (state.digest?.stories || []).find((s) => s.id === listenStoryBtn.getAttribute('data-listen-story'));
        if (st) DailyDigestModule.listenToStory(st);
        return;
      }

      const listenGkBtn = e.target.closest('[data-listen-gk]');
      if (listenGkBtn) {
        e.stopPropagation();
        const gk = (state.digest?.gkFacts || []).find((f) => f.id === listenGkBtn.getAttribute('data-listen-gk'));
        if (gk) DailyDigestModule.listenToGk(gk);
        return;
      }

      if (e.target.closest('#listenFullDigestBtn')) { DailyDigestModule.listenToFullDigest(); return; }
      if (e.target.closest('#viewOriginalDigestBtn')) { DailyDigestModule.applyLanguage('en'); return; }
      if (e.target.closest('#refreshDigestBtn')) { DailyDigestModule.refreshDigest(); return; }
      if (e.target.closest('#exitKidsBtn')) { KidsModeModule.apply(false, true); return; }

      const scrollTarget = e.target.closest('[data-scroll-target]');
      if (scrollTarget) {
        const el = document.getElementById(scrollTarget.getAttribute('data-scroll-target'));
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      const quizOpt = e.target.closest('[data-quiz-option]');
      if (quizOpt) { QuizModule.selectOption(Number(quizOpt.getAttribute('data-quiz-option'))); return; }
      if (e.target.closest('#quizNextBtn')) { QuizModule.nextQuestion(); return; }
      if (e.target.closest('#quizRetryBtn')) { QuizModule.retry(); return; }

      const jumpCat = e.target.closest('[data-jump-category]');
      if (jumpCat) {
        const slug = jumpCat.getAttribute('data-jump-category');
        navigateTo(slug === 'latest' ? 'wire' : 'category', slug);
        return;
      }

      if (e.target.closest('#retryFeedBtn')) { ShortFeedModule.load(state.category || 'latest', '', false); return; }
      if (e.target.closest('#retryDigestBtn')) { DailyDigestModule.load(true); return; }
      if (e.target.closest('#loadMoreFeedBtn')) { ShortFeedModule.load(state.category, state.feed.nextPage, true); return; }
      if (e.target.closest('#loadMoreSearchBtn')) { SearchModule.execute(state.search.nextPage, true); }
    });
  }

  function navigateTo(view, category) {
    state.view = view;
    state.category = category || (view === 'wire' ? 'latest' : view);
    updateActiveNavIndicators();
    updateToolbarState();
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (view === 'daily5' || view === 'gk') {
      DailyDigestModule.load(false);
    } else if (view === 'wire' || view === 'category') {
      ShortFeedModule.load(state.category || 'latest', '', false);
    } else if (view === 'search') {
      SearchModule.renderView();
    } else if (view === 'bookmarks') {
      BookmarkModule.renderView();
    }
  }

  function updateActiveNavIndicators() {
    document.querySelectorAll('.primary-nav .nav-link').forEach((el) => {
      const v = el.getAttribute('data-view');
      const c = el.getAttribute('data-category');
      const active = (state.view === v && v !== 'category') ||
                     (state.view === 'category' && c === state.category);
      el.classList.toggle('is-active', active);
    });

    document.querySelectorAll('.category-rail .cat-pill').forEach((el) => {
      const slug = el.getAttribute('data-rail-slug');
      const active = (state.view === slug) ||
                     (state.view === 'category' && slug === state.category);
      el.classList.toggle('is-active', active);
    });

    document.getElementById('navSearchBtn').classList.toggle('is-active', state.view === 'search');
    document.getElementById('navBookmarksBtn').classList.toggle('is-active', state.view === 'bookmarks');
  }

  async function apiFetch(paramsObj) {
    const qs = new URLSearchParams();
    Object.entries(paramsObj).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    const response = await fetch(`${API_ENDPOINT}?${qs.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
    const data = await response.json().catch(() => null);
    if (!data) throw new Error(`Unexpected server response (HTTP ${response.status}).`);
    return data;
  }

  /* ==========================================================================
     12. HTML RENDERERS (SHORT CARDS, READER, DAILY 5, GK)
     ========================================================================== */

  function renderShortCardHtml(article) {
    const safeImg = sanitizeHttpUrl(article.imageUrl);
    const safeUrl = sanitizeHttpUrl(article.url);
    const saved = BookmarkModule.isSaved(article.id);
    const activeLang = state.activeLangByArticle[article.id] || 'en';
    const tr = activeLang !== 'en' ? state.translationsByKey[`${article.id}_${activeLang}`] : null;

    const displayHeadline = tr?.headline || article.headline;
    const rawBody = tr?.description || article.content || article.description || '';
    const displayBody = article.content && !tr ? rawBody : trimWords(rawBody, 85);
    const readMins = estimateReadMinutes(`${displayHeadline} ${displayBody}`);

    const sumKey = `${article.id}_${state.kidsMode ? 'kids' : 'std'}`;
    const summaryObj = state.summariesById[sumKey];
    const summaryMeta = state.summaryMetaById[sumKey];
    const sumTr = state.summaryTransByKey[article.id];
    const activeSummary = sumTr ? sumTr.summary : summaryObj;

    const isTrOpen = Boolean(state.translatePanelOpen[article.id]);
    const isTrLoading = Boolean(state.translateLoading[article.id]);
    const trErr = state.translateError[article.id];
    const isSumLoading = Boolean(state.summaryLoading[article.id]);
    const sumErr = state.summaryError[article.id];

    const isActive = state.activeStoryId === article.id;

    let html = `<article class="short-card${isActive ? ' is-active-story' : ''}" data-short-id="${escapeAttr(article.id)}">`;
    if (safeImg) {
      html += `<div class="short-card-media" data-open-reader="${escapeAttr(article.id)}"><img src="${escapeAttr(safeImg)}" alt="${escapeAttr(displayHeadline)}" loading="lazy" onerror="this.parentElement.style.display='none'"></div>`;
    }

    html += '<div class="short-card-body">';
    html += '<div class="short-card-top"><div class="short-card-meta-badges">';
    html += `<span class="article-kicker">${escapeHtml(CATEGORY_LABELS[article.category] || article.category || 'News')}</span>`;
    if (state.kidsMode) html += '<span class="positive-badge">Kids Friendly</span>';
    if (tr) html += '<span class="translated-badge">Translated by Sarvam AI</span>';
    html += `</div><span class="reading-time-pill">${readMins} min read</span></div>`;

    html += `<h2 class="short-headline" data-open-reader="${escapeAttr(article.id)}" tabindex="0">${escapeHtml(displayHeadline)}</h2>`;

    if (state.kidsMode) {
      html += displayBody
        ? `<p class="short-summary-text">${escapeHtml(displayBody)}</p>`
        : '<p class="short-summary-text">Click Summarize for a simple student-friendly explanation of this story.</p>';
      html += `<div class="key-term-callout"><strong>Why is this interesting?</strong> Tap <em>Summarize</em> for key facts and takeaways.</div>`;
    } else if (displayBody) {
      html += `<p class="short-summary-text">${escapeHtml(displayBody)}</p>`;
    } else {
      html += '<p class="short-summary-text">Full story details are available at the original publisher link below.</p>';
    }

    // Inline Translate Panel
    if (isTrOpen || isTrLoading || trErr) {
      html += '<div class="inline-panel">';
      html += '<div class="inline-panel-header"><span>Translate Story</span><span>Sarvam AI (Mayura)</span></div>';
      html += '<div class="translate-btn-row">';
      html += `<button type="button" class="btn-secondary btn-sm${activeLang === 'te' ? ' is-active' : ''}" data-translate-id="${escapeAttr(article.id)}" data-target-lang="te"${isTrLoading ? ' disabled' : ''}>తెలుగు</button>`;
      html += `<button type="button" class="btn-secondary btn-sm${activeLang === 'hi' ? ' is-active' : ''}" data-translate-id="${escapeAttr(article.id)}" data-target-lang="hi"${isTrLoading ? ' disabled' : ''}>हिन्दी</button>`;
      html += `<button type="button" class="btn-secondary btn-sm${activeLang === 'en' ? ' is-active' : ''}" data-translate-id="${escapeAttr(article.id)}" data-target-lang="en">${escapeHtml(t('btn_original'))}</button>`;
      html += '</div>';
      if (isTrLoading) html += '<span class="reading-time-pill">Translating...</span>';
      if (trErr) html += `<span style="font-size:0.8125rem;color:var(--signal-error);">${escapeHtml(trErr)}</span>`;
      html += '</div>';
    }

    // Inline AI Summary Panel — never show "AI-Generated Summary" heading when no summary exists!
    if (isSumLoading) {
      html += '<div class="inline-panel"><span class="reading-time-pill">Generating concise summary...</span></div>';
    } else if (sumErr) {
      html += '<div class="inline-panel" style="border-left-color:var(--border-strong);">' +
              `<p class="explain-text" style="font-size:0.875rem;color:var(--ink-secondary);">${escapeHtml(sumErr.message)}</p>` +
              (sumErr.retryable ? `<div><button type="button" class="btn-secondary btn-sm" data-summarize-id="${escapeAttr(article.id)}">Try again</button></div>` : '') +
              '</div>';
    } else if (activeSummary) {
      const providerBadge = summaryMeta?.providerLabel ? ` • Powered by ${escapeHtml(summaryMeta.providerLabel)}` : '';
      html += '<div class="inline-panel">';
      html += `<div class="inline-panel-header"><span>AI-Generated Summary${state.kidsMode ? ' (Kids Mode)' : ''}${providerBadge}</span>` +
              `<div style="display:flex;gap:6px;"><button type="button" class="cat-pill" data-sum-translate="${escapeAttr(article.id)}" data-sum-lang="te">తెలుగు</button>` +
              `<button type="button" class="cat-pill" data-sum-translate="${escapeAttr(article.id)}" data-sum-lang="hi">हिन्दी</button>` +
              `<button type="button" class="cat-pill" data-sum-translate="${escapeAttr(article.id)}" data-sum-lang="en">EN</button></div>` +
              '</div>';
      html += `<p class="explain-text" style="font-size:0.875rem;"><strong>What happened:</strong> ${escapeHtml(activeSummary.whatHappened)}</p>`;
      html += `<p class="explain-text" style="font-size:0.875rem;"><strong>Why it matters:</strong> ${escapeHtml(activeSummary.whyItMatters)}</p>`;
      if (activeSummary.keyPoints?.length) {
        html += '<ul class="facts-list">' + activeSummary.keyPoints.map((p) => `<li>${escapeHtml(p)}</li>`).join('') + '</ul>';
      }
      html += `<p class="explain-text" style="font-size:0.8125rem;color:var(--ink-secondary);"><strong>Remember:</strong> ${escapeHtml(activeSummary.remember)}</p>`;
      html += '</div>';
    }

    html += '<div class="short-source-row">';
    html += `<span><strong>${escapeHtml(article.publisher)}</strong> • ${escapeHtml(formatFullDate(article.publishedAt))}</span>`;
    if (safeUrl) {
      html += `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="subtle-source-link">Original source: ${escapeHtml(article.publisher)}</a>`;
    }
    html += '</div>';

    html += '<div class="short-card-actions"><div class="short-action-group">';
    html += `<button type="button" class="btn-secondary btn-sm" data-toggle-translate="${escapeAttr(article.id)}">${escapeHtml(t('btn_translate'))}</button>`;
    html += `<button type="button" class="btn-secondary btn-sm" data-summarize-id="${escapeAttr(article.id)}">${escapeHtml(t('btn_summarize'))}</button>`;
    html += `<button type="button" class="btn-secondary btn-sm${saved ? ' is-saved' : ''}" data-bookmark-id="${escapeAttr(article.id)}" aria-pressed="${saved ? 'true' : 'false'}"><span class="bookmark-btn-text">${saved ? escapeHtml(t('btn_saved')) : escapeHtml(t('btn_save'))}</span></button>`;
    html += `<button type="button" class="btn-secondary btn-sm" data-share-short="${escapeAttr(article.id)}">Share</button>`;
    html += '</div>';
    html += `<button type="button" class="cat-pill" data-open-reader="${escapeAttr(article.id)}">Read in app</button>`;
    html += '</div>';

    html += '</div></article>';
    return html;
  }

  function renderDigestStoryCardHtml(st, idx) {
    const safeImg = sanitizeHttpUrl(st.imageUrl);
    const safeUrl = sanitizeHttpUrl(st.url);
    const saved = BookmarkModule.isSaved(st.id);
    const e = st.explanation;

    let html = '<article class="digest-card">';
    html += `<div class="digest-card-grid${safeImg ? '' : ' no-image'}"><div class="digest-card-main">`;
    html += '<div class="digest-card-header"><div class="digest-badges">';
    html += `<span class="story-number-tag">Story ${idx + 1}</span><span class="article-kicker">${escapeHtml(st.category)}</span>`;
    if (st.isPositiveDevelopment) html += '<span class="positive-badge">Positive Development</span>';
    html += '</div></div>';
    html += `<h3 class="digest-headline">${escapeHtml(st.headline)}</h3>`;
    html += `<div class="digest-source-meta">Original reporting by <strong>${escapeHtml(st.publisher)}</strong> • ${escapeHtml(formatFullDate(st.publishedAt))}</div>`;

    html += '<div class="ai-explanation-box"><div class="ai-disclosure-label">AI-Assisted Simple Explanation (grounded in publisher dispatch)</div><div class="explain-grid">';
    html += `<div class="explain-block is-full"><span class="explain-label">What happened</span><p class="explain-text">${escapeHtml(e.whatHappened)}</p></div>`;
    if (e.whyItHappened) html += `<div class="explain-block"><span class="explain-label">Why did it happen</span><p class="explain-text">${escapeHtml(e.whyItHappened)}</p></div>`;
    html += `<div class="explain-block"><span class="explain-label">Who is affected</span><p class="explain-text">${escapeHtml(e.whoIsAffected)}</p></div>`;
    html += `<div class="explain-block"><span class="explain-label">Why it matters</span><p class="explain-text">${escapeHtml(e.whyItMatters)}</p></div>`;
    html += `<div class="explain-block"><span class="explain-label">What readers should understand</span><p class="explain-text">${escapeHtml(e.whatToUnderstand)}</p></div>`;
    html += '</div>';

    if (e.importantFacts?.length) {
      html += '<div class="explain-block"><span class="explain-label">Important facts</span><ul class="facts-list">' +
              e.importantFacts.map((f) => `<li>${escapeHtml(f)}</li>`).join('') + '</ul></div>';
    }
    if (e.keyTerm) {
      html += `<div class="key-term-callout"><strong>Term to know — ${escapeHtml(e.keyTerm.term)}:</strong> ${escapeHtml(e.keyTerm.definition)}</div>`;
    }
    html += '</div>';

    html += '<div class="digest-card-footer">';
    if (safeUrl) html += `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-secondary btn-sm">Read original on ${escapeHtml(st.publisher)}</a>`;
    html += `<div class="digest-footer-actions"><button type="button" class="btn-secondary btn-sm" data-listen-story="${escapeAttr(st.id)}">Listen</button>` +
            `<button type="button" class="btn-secondary btn-sm${saved ? ' is-saved' : ''}" data-bookmark-id="${escapeAttr(st.id)}" aria-pressed="${saved ? 'true' : 'false'}"><span class="bookmark-btn-text">${saved ? escapeHtml(t('btn_saved')) : escapeHtml(t('btn_save'))}</span></button></div></div></div>`;

    if (safeImg) html += `<div class="digest-card-media"><img src="${escapeAttr(safeImg)}" alt="${escapeAttr(st.headline)}" loading="lazy" onerror="this.parentElement.style.display='none'"></div>`;
    html += '</div></article>';
    return html;
  }

  function renderGoodNewsCardHtml(item) {
    const safeUrl = sanitizeHttpUrl(item.url);
    return `<article class="good-news-card"><span class="article-kicker">${escapeHtml(item.category)}</span>` +
      `<h3 class="good-news-headline">${escapeHtml(item.headline)}</h3>` +
      `<p class="good-news-highlight">${escapeHtml(item.highlight)}</p>` +
      `<div class="gk-footer"><span class="wire-meta">${escapeHtml(item.publisher)}</span>` +
      (safeUrl ? `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="section-action">Source</a>` : '') +
      '</div></article>';
  }

  function renderGkCardHtml(fact) {
    const saved = BookmarkModule.isSaved(fact.id);
    const safeUrl = sanitizeHttpUrl(fact.sourceUrl);
    return `<article class="gk-card"><span class="gk-domain">${escapeHtml(fact.domain)}</span>` +
      `<h3 class="gk-title">${escapeHtml(fact.title)}</h3>` +
      `<p class="gk-fact">${escapeHtml(fact.fact)}</p><p class="gk-explain">${escapeHtml(fact.easyExplanation)}</p>` +
      (fact.whyItMatters ? `<p class="gk-why"><strong>Why it matters:</strong> ${escapeHtml(fact.whyItMatters)}</p>` : '') +
      `<div class="gk-footer"><div style="display:flex;gap:8px;"><button type="button" class="btn-secondary btn-sm" data-listen-gk="${escapeAttr(fact.id)}">Listen</button>` +
      `<button type="button" class="btn-secondary btn-sm${saved ? ' is-saved' : ''}" data-bookmark-gk="${escapeAttr(fact.id)}" aria-pressed="${saved ? 'true' : 'false'}"><span class="bookmark-btn-text">${saved ? escapeHtml(t('btn_saved')) : escapeHtml(t('btn_save'))}</span></button></div>` +
      (fact.sourcePublisher && safeUrl ? `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="section-action">Ref: ${escapeHtml(fact.sourcePublisher)}</a>` : '') +
      '</div></article>';
  }

  function openReader(articleId, triggerEl) {
    const article = findArticleById(articleId);
    if (!article) return;

    state.activeReaderArticleId = articleId;
    state.lastFocusedEl = triggerEl || document.activeElement;

    try {
      history.pushState({ newshiveReader: articleId }, '', `#article=${encodeURIComponent(articleId)}`);
    } catch {}

    renderReaderBody(article);
    syncReaderBookmarkButton();

    const backdrop = document.getElementById('readerBackdrop');
    backdrop.classList.add('is-open');
    backdrop.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    document.getElementById('readerCloseBtn')?.focus();
  }

  function renderReaderBody(article) {
    if (!article) return;
    document.getElementById('readerKicker').textContent = CATEGORY_LABELS[article.category] || article.category || 'Dispatch';
    const body = document.getElementById('readerArticleBody');
    const safeUrl = sanitizeHttpUrl(article.url);
    const safeImg = sanitizeHttpUrl(article.imageUrl);

    const activeLang = state.activeLangByArticle[article.id] || 'en';
    const tr = activeLang !== 'en' ? state.translationsByKey[`${article.id}_${activeLang}`] : null;
    const displayHeadline = tr?.headline || article.headline;

    const metaParts = [`<span><strong>${escapeHtml(article.publisher)}</strong></span>`];
    if (article.author) metaParts.push(`<span>By ${escapeHtml(article.author)}</span>`);
    metaParts.push(`<span>${escapeHtml(formatFullDate(article.publishedAt))}</span>`);

    let html = `<h1 class="reader-headline" id="readerHeadline">${escapeHtml(displayHeadline)}</h1>`;
    html += `<div class="reader-meta">${metaParts.join('')}</div>`;
    if (safeImg) {
      html += `<img class="reader-cover" src="${escapeAttr(safeImg)}" alt="${escapeAttr(displayHeadline)}" loading="lazy" onerror="this.style.display='none'">`;
    }

    // In-app Translate & Summarize controls inside the reader
    const isTrLoading = Boolean(state.translateLoading[article.id]);
    const trErr = state.translateError[article.id];
    const isSumLoading = Boolean(state.summaryLoading[article.id]);
    html += '<div class="reader-inline-actions">';
    html += `<button type="button" class="btn-secondary btn-sm${activeLang === 'te' ? ' is-active' : ''}" data-reader-tr="te"${isTrLoading ? ' disabled' : ''}>తెలుగు</button>`;
    html += `<button type="button" class="btn-secondary btn-sm${activeLang === 'hi' ? ' is-active' : ''}" data-reader-tr="hi"${isTrLoading ? ' disabled' : ''}>हिन्दी</button>`;
    if (activeLang !== 'en') {
      html += `<button type="button" class="btn-secondary btn-sm" data-reader-tr="en">${escapeHtml(t('btn_original'))}</button>`;
    }
    html += `<button type="button" class="btn-secondary btn-sm" id="readerSummarizeBtn"${isSumLoading ? ' disabled' : ''}>${isSumLoading ? 'Summarizing...' : escapeHtml(t('btn_summarize'))}</button>`;
    html += '</div>';
    if (isTrLoading) {
      html += '<p class="reading-time-pill" style="margin-bottom:12px;">Translating with Sarvam AI...</p>';
    } else if (trErr) {
      html += `<p style="font-size:0.875rem;color:var(--signal-error);margin-bottom:14px;">${escapeHtml(trErr)}</p>`;
    }

    if (article.content && !tr) {
      html += '<span class="reader-content-tag">Full Licensed Report</span>';
      html += `<div class="reader-full-body">${article.content.split(/\n+/).map((p) => `<p>${escapeHtml(p)}</p>`).join('')}</div>`;
    } else {
      const excerpt = tr?.description || article.description || article.explanation?.whatHappened || '';
      html += `<span class="reader-content-tag">${tr ? 'Translated Excerpt (Sarvam AI)' : 'Publisher Excerpt'}</span>`;
      html += excerpt
        ? `<p class="reader-excerpt">${escapeHtml(excerpt)}</p>`
        : '<p class="reader-excerpt">No extended excerpt was provided by the publisher for this dispatch.</p>';
    }

    const sumKey = `${article.id}_${state.kidsMode ? 'kids' : 'std'}`;
    const summaryObj = state.summariesById[sumKey];
    const sumErr = state.summaryError[article.id];
    if (sumErr) {
      html += `<div class="inline-panel" style="margin-bottom:24px;"><p class="explain-text" style="font-size:0.875rem;color:var(--ink-secondary);">${escapeHtml(sumErr.message)}</p></div>`;
    } else if (summaryObj) {
      const meta = state.summaryMetaById[sumKey];
      html += `<div class="inline-panel" style="margin-bottom:24px;"><div class="inline-panel-header"><span>AI-Assisted Explanation${meta?.providerLabel ? ` • Powered by ${escapeHtml(meta.providerLabel)}` : ''}</span></div>` +
              `<p class="explain-text" style="font-size:0.9375rem;"><strong>What happened:</strong> ${escapeHtml(summaryObj.whatHappened)}</p>` +
              `<p class="explain-text" style="font-size:0.9375rem;"><strong>Why it matters:</strong> ${escapeHtml(summaryObj.whyItMatters)}</p>` +
              (summaryObj.keyPoints?.length ? `<ul class="facts-list">${summaryObj.keyPoints.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>` : '') +
              `<p class="explain-text" style="font-size:0.875rem;color:var(--ink-secondary);"><strong>Remember:</strong> ${escapeHtml(summaryObj.remember)}</p></div>`;
    }

    html += '<div class="reader-source-box">';
    html += `<span class="reader-source-note">Source attribution: <strong>${escapeHtml(article.publisher)}</strong></span>`;
    if (safeUrl) {
      html += `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="subtle-source-link">Visit original publisher</a>`;
    }
    html += '</div>';

    body.innerHTML = html;

    body.querySelectorAll('[data-reader-tr]').forEach((btn) => {
      btn.addEventListener('click', () => TranslateModule.translateArticle(article.id, btn.getAttribute('data-reader-tr')));
    });
    document.getElementById('readerSummarizeBtn')?.addEventListener('click', () => SummarizeModule.summarizeArticle(article.id));
  }

  function closeReader(updateHistory = false) {
    const backdrop = document.getElementById('readerBackdrop');
    backdrop.classList.remove('is-open');
    backdrop.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    state.activeReaderArticleId = null;
    if (updateHistory && window.location.hash.startsWith('#article=')) {
      try { history.back(); } catch {}
    }
    if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') state.lastFocusedEl.focus();
  }

  function syncReaderBookmarkButton() {
    const btn = document.getElementById('readerBookmarkBtn');
    const label = document.getElementById('readerBookmarkLabel');
    if (!btn || !label || !state.activeReaderArticleId) return;
    const saved = BookmarkModule.isSaved(state.activeReaderArticleId);
    btn.classList.toggle('is-active', saved);
    label.textContent = saved ? t('btn_saved') : t('btn_save');
  }

  function shareArticle(article) {
    if (navigator.share) {
      navigator.share({ title: article.headline, text: article.publisher, url: article.url }).catch(() => {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(article.url).then(() => showToast('Article link copied')).catch(() => showToast(`Link: ${article.url}`));
    }
  }

  /* ==========================================================================
     13. SKELETONS, ERROR STATES & UTILITIES
     ========================================================================== */

  function renderDigestSkeleton() {
    document.getElementById('appMain').innerHTML =
      '<div class="digest-hero"><div class="skeleton" style="width:220px;height:18px;margin-bottom:12px;"></div>' +
      '<div class="skeleton" style="width:65%;height:36px;margin-bottom:12px;"></div>' +
      '<div class="skeleton" style="width:85%;height:20px;"></div></div>' +
      '<div class="digest-list">' + [1, 2].map(() => '<div class="digest-card" style="padding:28px;"><div class="skeleton" style="width:75%;height:26px;margin-bottom:14px;"></div><div class="skeleton" style="width:100%;height:120px;"></div></div>').join('') + '</div>';
  }

  function renderGridSkeleton(title) {
    document.getElementById('appMain').innerHTML =
      `<div class="short-feed-shell"><div class="section-header"><h1 class="section-title">${escapeHtml(title)}</h1></div>` +
      `<div class="short-feed-stream">${[1, 2, 3].map(renderShortSkeletonHtml).join('')}</div></div>`;
  }

  function renderShortSkeletonHtml() {
    return '<div class="short-card"><div class="skeleton" style="aspect-ratio:16/9;width:100%;"></div>' +
      '<div class="short-card-body"><div class="skeleton" style="width:85%;height:24px;margin-bottom:8px;"></div>' +
      '<div class="skeleton" style="width:65%;height:18px;"></div></div></div>';
  }

  function renderEmptyBoxHtml(title, desc) {
    return `<div class="state-box"><h2 class="state-title">${escapeHtml(title)}</h2><p class="state-desc">${escapeHtml(desc)}</p></div>`;
  }

  function formatErrorHeading(errorCode, fallbackTitle) {
    const map = {
      INVALID_API_KEY: 'Invalid API key configuration',
      QUOTA_EXHAUSTED: 'API quota exhausted',
      PROVIDER_UNAVAILABLE: 'News provider unavailable',
      NETWORK_FAILURE: 'Network connection failure',
      MALFORMED_RESPONSE: 'Malformed provider response',
      INVALID_PARAMETERS: 'Invalid request filter'
    };
    return map[errorCode] || fallbackTitle;
  }

  function renderErrorState(title, desc, retryId) {
    document.getElementById('appMain').innerHTML = `<div class="state-box"><h2 class="state-title">${escapeHtml(title)}</h2>` +
      `<p class="state-desc">${escapeHtml(desc)}</p>` +
      (retryId ? `<button type="button" class="btn-secondary" id="${escapeAttr(retryId)}">Try again</button>` : '') + '</div>';
  }

  function updateBreakingStrip(stories) {
    const strip = document.getElementById('breakingStrip');
    const btn = document.getElementById('breakingHeadlineBtn');
    const meta = document.getElementById('breakingMeta');
    if (!strip || !btn || !meta) return;
    if (!stories || stories.length === 0) { strip.style.display = 'none'; return; }

    const lead = stories[0];
    const ageMs = Date.now() - new Date(lead.publishedAt).getTime();
    if (Number.isNaN(ageMs) || ageMs > 12 * 60 * 60 * 1000) { strip.style.display = 'none'; return; }

    btn.textContent = lead.headline;
    btn.onclick = () => openReader(lead.id, btn);
    meta.textContent = `${lead.publisher} • ${formatRelativeTime(lead.publishedAt)}`;
    strip.style.display = 'block';
  }

  function trimWords(text, maxWords) {
    if (!text) return '';
    const words = String(text).trim().split(/\s+/);
    if (words.length <= maxWords) return text;
    return `${words.slice(0, maxWords).join(' ')}...`;
  }

  function estimateReadMinutes(text) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words / 180));
  }

  function deduplicateClient(articles) {
    const seen = new Set();
    return articles.filter((a) => {
      if (!a?.id || seen.has(a.id)) return false;
      seen.add(a.id);
      return true;
    });
  }

  function saveRecentSearch(q) {
    const filtered = state.recentSearches.filter((item) => item.toLowerCase() !== q.toLowerCase());
    filtered.unshift(q);
    state.recentSearches = filtered.slice(0, 6);
    try { localStorage.setItem(STORAGE_KEYS.RECENT_SEARCHES, JSON.stringify(state.recentSearches)); } catch {}
  }

  function indexArticles(list) {
    if (!Array.isArray(list)) return;
    list.forEach((art) => { if (art && art.id) state.articlesById[art.id] = art; });
  }

  function findArticleById(id) {
    if (state.articlesById[id]) return state.articlesById[id];
    return state.bookmarks.find((b) => b.id === id && b.type !== 'gk') || null;
  }

  function updateFooterProvider(provider, fallbackTriggered, digestDate) {
    const el = document.getElementById('footerProviderStatus');
    if (!el) return;
    const names = { newsdata: 'NewsData.io V2', currents: 'Currents API', gdelt: 'GDELT DOC 2.0', newsapi: 'NewsAPI.org' };
    const label = names[provider] || 'Multilingual Editorial Wire';
    el.textContent = `${digestDate ? `${digestDate} • ` : ''}Source wire: ${label}${fallbackTriggered ? ' (fallback active)' : ''}`;
  }

  function formatDigestDate(dateStr) {
    if (!dateStr) return '';
    try {
      return new Date(`${dateStr}T00:00:00Z`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    } catch { return dateStr; }
  }

  function formatRelativeTime(isoStr) {
    if (!isoStr) return '';
    const diffSec = Math.floor((Date.now() - new Date(isoStr).getTime()) / 1000);
    if (Number.isNaN(diffSec) || diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return new Date(isoStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function formatFullDate(isoStr) {
    if (!isoStr) return '';
    try { return new Date(isoStr).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return isoStr; }
  }

  function sanitizeHttpUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : '';
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function escapeAttr(str) { return escapeHtml(str); }

  function showToast(msg) {
    const el = document.getElementById('toastEl');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
  }

  /* ==========================================================================
     14. WEB PUSH NOTIFICATIONS & SETTINGS MODULE
     ========================================================================== */

  const PushModule = {
    registration: null,
    subscription: null,
    busy: false,
    prefs: {
      dailyDigest: true,
      breakingAlerts: true,
      categories: ['india', 'world', 'science', 'technology', 'health', 'environment', 'education']
    },
    isSupported() {
      return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    },
    async init() {
      this.loadPrefs();
      if (!this.isSupported()) { this.updateBellIndicator(); return; }
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'NEWSHIVE_NAVIGATE' && event.data.data?.type === 'daily-digest') navigateTo('daily5');
      });
      try {
        this.registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        this.subscription = await this.registration.pushManager.getSubscription();
      } catch { this.registration = null; }
      this.updateBellIndicator();
    },
    loadPrefs() {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.NOTIFY_PREFS);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') {
            this.prefs = {
              dailyDigest: parsed.dailyDigest !== false,
              breakingAlerts: parsed.breakingAlerts !== false,
              categories: Array.isArray(parsed.categories) ? parsed.categories : this.prefs.categories
            };
          }
        }
      } catch {}
    },
    savePrefsLocal() {
      try { localStorage.setItem(STORAGE_KEYS.NOTIFY_PREFS, JSON.stringify(this.prefs)); } catch {}
    },
    getStatus() {
      if (!this.isSupported()) return 'unsupported';
      if (Notification.permission === 'denied') return 'blocked';
      if (Notification.permission === 'granted' && this.subscription) return 'enabled';
      return 'disabled';
    },
    updateBellIndicator() {
      const dot = document.getElementById('notifyActiveDot');
      const btn = document.getElementById('navNotificationsBtn');
      const enabled = this.getStatus() === 'enabled';
      if (dot) dot.style.display = enabled ? 'inline-block' : 'none';
      if (btn) btn.classList.toggle('is-active', enabled);
    },
    openModal() {
      this.renderModal();
      const backdrop = document.getElementById('notifyBackdrop');
      backdrop.classList.add('is-open');
      backdrop.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      document.getElementById('notifyCloseBtn')?.focus();
    },
    closeModal() {
      const backdrop = document.getElementById('notifyBackdrop');
      backdrop.classList.remove('is-open');
      backdrop.setAttribute('aria-hidden', 'true');
      document.body.style.overflow = '';
    },
    renderModal() {
      const body = document.getElementById('notifyModalBody');
      if (!body) return;
      const status = this.getStatus();
      const statusMeta = {
        enabled: { label: 'Enabled', cls: 'is-enabled' },
        disabled: { label: 'Disabled', cls: 'is-disabled' },
        blocked: { label: 'Blocked by browser', cls: 'is-blocked' },
        unsupported: { label: 'Unsupported', cls: 'is-disabled' }
      }[status];

      let html = `<div class="notify-header-row"><h2 class="notify-title" id="notifyModalTitle">Notification Settings</h2><span class="notify-status-pill ${statusMeta.cls}">${statusMeta.label}</span></div>`;
      if (status === 'unsupported') {
        html += '<div class="notify-section"><p class="notify-toggle-desc">Web Push notifications are not supported in this browser or context.</p></div>';
        body.innerHTML = html; return;
      }
      if (status === 'blocked') {
        html += '<div class="notify-section"><p class="notify-toggle-title">Notifications are blocked in your browser</p><p class="notify-toggle-desc">Open your browser site settings, set Notifications to Allow, and reload the page.</p></div>';
      }
      html += '<div class="notify-section">';
      html += `<label class="notify-toggle-row"><div><div class="notify-toggle-title">Daily 5 Digest (8:00 AM IST)</div><div class="notify-toggle-desc">One daily reminder when today’s five-minute briefing is ready.</div></div><input type="checkbox" class="notify-switch" id="prefDailyDigest"${this.prefs.dailyDigest ? ' checked' : ''}></label>`;
      html += `<label class="notify-toggle-row"><div><div class="notify-toggle-title">Important News Updates</div><div class="notify-toggle-desc">Up to 3 verified updates per day across your selected categories.</div></div><input type="checkbox" class="notify-switch" id="prefBreakingAlerts"${this.prefs.breakingAlerts ? ' checked' : ''}></label>`;
      html += '</div>';
      html += '<div class="notify-section"><div class="notify-toggle-title">Category Preferences</div><div class="notify-cat-grid">';
      PUSH_CATEGORIES.forEach((c) => {
        html += `<label class="notify-cat-label"><input type="checkbox" data-pref-cat="${escapeAttr(c.slug)}"${this.prefs.categories.includes(c.slug) ? ' checked' : ''}><span>${escapeHtml(c.label)}</span></label>`;
      });
      html += '</div></div><div class="notify-actions-row">';
      if (status === 'disabled') html += `<button type="button" class="btn-primary" id="enablePushBtn"${this.busy ? ' disabled' : ''}>Enable Notifications</button>`;
      else if (status === 'enabled') {
        html += `<button type="button" class="btn-primary" id="savePushPrefsBtn"${this.busy ? ' disabled' : ''}>Save Preferences</button>`;
        html += `<button type="button" class="btn-secondary" id="testPushBtn"${this.busy ? ' disabled' : ''}>Send Test Notification</button>`;
        html += `<button type="button" class="btn-secondary" id="disablePushBtn"${this.busy ? ' disabled' : ''}>Disable &amp; Unsubscribe</button>`;
      }
      html += '</div>';
      body.innerHTML = html;

      document.getElementById('enablePushBtn')?.addEventListener('click', () => this.enable());
      document.getElementById('savePushPrefsBtn')?.addEventListener('click', () => this.savePreferences());
      document.getElementById('testPushBtn')?.addEventListener('click', () => this.sendTest());
      document.getElementById('disablePushBtn')?.addEventListener('click', () => this.disable());
    },
    readPrefsFromModal() {
      this.prefs = {
        dailyDigest: document.getElementById('prefDailyDigest')?.checked ?? true,
        breakingAlerts: document.getElementById('prefBreakingAlerts')?.checked ?? true,
        categories: Array.from(document.querySelectorAll('[data-pref-cat]:checked')).map((el) => el.getAttribute('data-pref-cat'))
      };
      this.savePrefsLocal();
    },
    async enable() {
      if (this.busy) return;
      this.readPrefsFromModal(); this.busy = true; this.renderModal();
      try {
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') { showToast('Notification permission not granted.'); return; }
        if (!this.registration) this.registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        await navigator.serviceWorker.ready;
        const vapidData = await (await fetch('/.netlify/functions/subscribe')).json();
        if (!vapidData?.ok || !vapidData?.vapidPublicKey) throw new Error('VAPID key not configured on server.');
        this.subscription = await this.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidData.vapidPublicKey)
        });
        await this.syncSubscription();
        showToast('Notifications enabled');
      } catch (err) { showToast(err.message || 'Could not enable notifications.'); }
      finally { this.busy = false; this.updateBellIndicator(); this.renderModal(); }
    },
    async savePreferences() {
      if (this.busy || !this.subscription) return;
      this.readPrefsFromModal(); this.busy = true; this.renderModal();
      try { await this.syncSubscription(); showToast('Preferences saved'); }
      catch (err) { showToast(err.message); }
      finally { this.busy = false; this.renderModal(); }
    },
    async syncSubscription() {
      const res = await fetch('/.netlify/functions/subscribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: this.subscription.toJSON(), preferences: this.prefs })
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'Subscription sync failed.');
    },
    async sendTest() {
      if (this.busy || !this.subscription) return;
      this.busy = true; this.renderModal();
      try {
        const res = await fetch('/.netlify/functions/test-notification', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: this.subscription.toJSON() })
        });
        const data = await res.json();
        if (!res.ok || !data?.ok) throw new Error(data?.error || 'Test notification failed.');
        showToast('Test notification sent');
      } catch (err) { showToast(err.message); }
      finally { this.busy = false; this.renderModal(); }
    },
    async disable() {
      if (this.busy) return;
      this.busy = true; this.renderModal();
      try {
        const endpoint = this.subscription?.endpoint;
        if (this.subscription) { await this.subscription.unsubscribe(); this.subscription = null; }
        if (endpoint) {
          await fetch('/.netlify/functions/unsubscribe', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint })
          });
        }
        showToast('Notifications disabled');
      } catch (err) { showToast(err.message); }
      finally { this.busy = false; this.updateBellIndicator(); this.renderModal(); }
    }
  };

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }
})();
