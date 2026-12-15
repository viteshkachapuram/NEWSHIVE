(function () {
  'use strict';

  /* ==========================================================================
     1. CONSTANTS, CATEGORIES & STATE
     ========================================================================== */

  const API_ENDPOINT = '/.netlify/functions/api';

  const ALL_CATEGORIES = [
    { slug: 'daily5', label: 'Daily 5' },
    { slug: 'wire', label: 'News Wire' },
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

  const CATEGORY_LABELS = Object.fromEntries(ALL_CATEGORIES.map((c) => [c.slug, c.label]));

  const STORAGE_KEYS = {
    THEME: 'newshive_theme',
    BOOKMARKS: 'newshive_bookmarks_v2',
    LEGACY_BOOKMARKS: 'newshive_bookmarks',
    RECENT_SEARCHES: 'newshive_recent_searches',
    DIGEST_PREFIX: 'newshive_digest_v1_',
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
    view: 'daily5',
    category: 'daily5',
    theme: 'dark',
    bookmarks: [], // { id, type: 'story' | 'gk', ... }
    bookmarkFilter: 'all',
    recentSearches: [],
    articlesById: {},
    digest: null,
    lastDigestRefreshClick: 0,
    homeBundle: null,
    categoryFeed: {
      articles: [],
      nextPage: null,
      loading: false
    },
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
      answers: [], // { selectedIndex, isCorrect }
      completed: false
    },
    audio: {
      supported: typeof window !== 'undefined' && 'speechSynthesis' in window,
      status: 'idle', // 'idle' | 'playing' | 'paused'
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

  /* ==========================================================================
     2. INITIALIZATION
     ========================================================================== */

  document.addEventListener('DOMContentLoaded', () => {
    ThemeModule.init();
    BookmarkModule.load();
    loadRecentSearches();
    SpeechModule.init();
    renderCategoryRail();
    renderEditionDate();
    BookmarkModule.updateBadge();
    PushModule.init();
    bindGlobalEvents();
    window.addEventListener('scroll', updateReadingProgress, { passive: true });
    if (window.location.hash && window.location.hash.startsWith('#alert=')) {
      navigateTo('wire');
    } else {
      navigateTo('daily5');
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

  /* ==========================================================================
     3. THEME MANAGEMENT MODULE
     ========================================================================== */

  const ThemeModule = {
    init() {
      let saved = 'dark';
      try {
        saved = localStorage.getItem(STORAGE_KEYS.THEME) || 'dark';
      } catch {}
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
      try {
        localStorage.setItem(STORAGE_KEYS.THEME, theme);
      } catch {}
    },
    toggle() {
      this.apply(state.theme === 'dark' ? 'light' : 'dark');
    }
  };

  /* ==========================================================================
     4. BOOKMARKS MODULE (Stories + GK Facts)
     ========================================================================== */

  const BookmarkModule = {
    load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.BOOKMARKS);
        if (raw) {
          const parsed = JSON.parse(raw);
          state.bookmarks = Array.isArray(parsed) ? parsed : [];
        } else {
          // Migrate legacy bookmarks if present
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
      try {
        localStorage.setItem(STORAGE_KEYS.BOOKMARKS, JSON.stringify(state.bookmarks));
      } catch {}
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
    },
    syncDom(id) {
      const saved = this.isSaved(id);
      document.querySelectorAll(`[data-bookmark-id="${id}"], [data-bookmark-gk="${id}"]`).forEach((btn) => {
        btn.classList.toggle('is-saved', saved);
        btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
        const label = btn.querySelector('.bookmark-btn-text');
        if (label) label.textContent = saved ? 'Saved' : 'Save';
      });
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
      html += `<div class="section-header"><h1 class="section-title">Saved Collection</h1>` +
              `<span style="font-size:0.8125rem;color:var(--ink-muted);">${state.bookmarks.length} saved</span></div>`;

      html += '<div class="filter-tabs" role="tablist" aria-label="Filter saved items">';
      html += `<button type="button" class="tab-btn${state.bookmarkFilter === 'all' ? ' is-active' : ''}" data-bm-filter="all">All (${state.bookmarks.length})</button>`;
      html += `<button type="button" class="tab-btn${state.bookmarkFilter === 'stories' ? ' is-active' : ''}" data-bm-filter="stories">Stories (${storiesCount})</button>`;
      html += `<button type="button" class="tab-btn${state.bookmarkFilter === 'gk' ? ' is-active' : ''}" data-bm-filter="gk">GK Facts (${gkCount})</button>`;
      html += '</div>';

      if (filtered.length === 0) {
        html += renderEmptyBoxHtml(
          'No saved items here',
          'Save news stories or Knowledge Corner GK facts to read or review them anytime.'
        );
      } else {
        const savedStories = filtered.filter((i) => i.type !== 'gk');
        const savedGk = filtered.filter((i) => i.type === 'gk');
        indexArticles(savedStories);

        if (savedStories.length > 0) {
          html += `<div class="category-grid-4" style="margin-bottom:28px;">${savedStories.map(renderArticleCardHtml).join('')}</div>`;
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
     5. READ-ALOUD MODULE (Web Speech API)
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
      utter.onerror = () => {
        this.stop();
      };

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
      if (state.audio.supported) {
        window.speechSynthesis.cancel();
      }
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
      const prefix = state.audio.status === 'paused' ? 'Paused: ' : 'Listening: ';
      text.textContent = `${prefix}${state.audio.currentLabel}`;
      btn.textContent = state.audio.status === 'paused' ? 'Resume' : 'Pause';
    }
  };

  /* ==========================================================================
     6. EVENT BINDINGS & NAVIGATION
     ========================================================================== */

  function bindGlobalEvents() {
    document.getElementById('brandHomeLink').addEventListener('click', (e) => {
      e.preventDefault();
      navigateTo('daily5');
    });

    document.querySelector('.primary-nav').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-view]');
      if (!btn) return;
      const view = btn.getAttribute('data-view');
      const cat = btn.getAttribute('data-category');
      navigateTo(view, cat || view);
    });

    document.getElementById('categoryRail').addEventListener('click', (e) => {
      const pill = e.target.closest('[data-rail-slug]');
      if (!pill) return;
      const slug = pill.getAttribute('data-rail-slug');
      if (slug === 'daily5' || slug === 'wire') {
        navigateTo(slug);
      } else {
        navigateTo('category', slug);
      }
    });

    document.getElementById('navSearchBtn').addEventListener('click', () => navigateTo('search'));
    document.getElementById('navBookmarksBtn').addEventListener('click', () => navigateTo('bookmarks'));
    document.getElementById('navNotificationsBtn').addEventListener('click', () => PushModule.openModal());
    document.getElementById('notifyCloseBtn').addEventListener('click', () => PushModule.closeModal());
    document.getElementById('notifyBackdrop').addEventListener('click', function (e) {
      if (e.target === this) PushModule.closeModal();
    });
    document.getElementById('themeToggleBtn').addEventListener('click', () => ThemeModule.toggle());

    // Audio bar controls
    document.getElementById('audioPauseResumeBtn').addEventListener('click', () => SpeechModule.togglePauseResume());
    document.getElementById('audioStopBtn').addEventListener('click', () => SpeechModule.stop());
    document.getElementById('audioVoiceSelect').addEventListener('change', (e) => {
      state.audio.selectedVoiceURI = e.target.value;
    });

    // Reader modal controls
    document.getElementById('readerCloseBtn').addEventListener('click', closeReader);
    document.getElementById('readerBackdrop').addEventListener('click', function (e) {
      if (e.target === this) closeReader();
    });
    document.getElementById('readerBookmarkBtn').addEventListener('click', () => {
      if (!state.activeReaderArticleId) return;
      BookmarkModule.toggleStory(state.activeReaderArticleId);
      syncReaderBookmarkButton();
    });
    document.getElementById('readerListenBtn').addEventListener('click', () => {
      if (!state.activeReaderArticleId) return;
      const article = findArticleById(state.activeReaderArticleId);
      if (article) {
        SpeechModule.speakQueue([{
          label: article.headline.slice(0, 60),
          text: `${article.headline}. ${article.description || ''}`
        }]);
      }
    });
    document.getElementById('readerShareBtn').addEventListener('click', () => {
      if (!state.activeReaderArticleId) return;
      const article = findArticleById(state.activeReaderArticleId);
      if (article) shareArticle(article);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (state.activeReaderArticleId) closeReader();
        const notifyBackdrop = document.getElementById('notifyBackdrop');
        if (notifyBackdrop && notifyBackdrop.classList.contains('is-open')) PushModule.closeModal();
      }
    });

    // Delegated main content interactions
    document.getElementById('appMain').addEventListener('click', (e) => {
      const bmStory = e.target.closest('[data-bookmark-id]');
      if (bmStory) {
        e.stopPropagation();
        BookmarkModule.toggleStory(bmStory.getAttribute('data-bookmark-id'));
        return;
      }

      const bmGk = e.target.closest('[data-bookmark-gk]');
      if (bmGk) {
        e.stopPropagation();
        BookmarkModule.toggleGk(bmGk.getAttribute('data-bookmark-gk'));
        return;
      }

      const bmFilter = e.target.closest('[data-bm-filter]');
      if (bmFilter) {
        state.bookmarkFilter = bmFilter.getAttribute('data-bm-filter');
        BookmarkModule.renderView();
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

      if (e.target.closest('#listenFullDigestBtn')) {
        DailyDigestModule.listenToFullDigest();
        return;
      }

      if (e.target.closest('#refreshDigestBtn')) {
        DailyDigestModule.refreshDigest();
        return;
      }

      const scrollTarget = e.target.closest('[data-scroll-target]');
      if (scrollTarget) {
        const el = document.getElementById(scrollTarget.getAttribute('data-scroll-target'));
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      const quizOpt = e.target.closest('[data-quiz-option]');
      if (quizOpt) {
        QuizModule.selectOption(Number(quizOpt.getAttribute('data-quiz-option')));
        return;
      }

      if (e.target.closest('#quizNextBtn')) {
        QuizModule.nextQuestion();
        return;
      }

      if (e.target.closest('#quizRetryBtn')) {
        QuizModule.retry();
        return;
      }

      const card = e.target.closest('[data-article-id]');
      if (card) {
        openReader(card.getAttribute('data-article-id'), card);
        return;
      }

      const jumpCat = e.target.closest('[data-jump-category]');
      if (jumpCat) {
        const slug = jumpCat.getAttribute('data-jump-category');
        navigateTo(slug === 'wire' ? 'wire' : 'category', slug);
        return;
      }

      if (e.target.closest('#retryHomeBtn')) {
        state.homeBundle = null;
        NewsWireModule.loadHomepage();
        return;
      }

      if (e.target.closest('#retryDigestBtn')) {
        DailyDigestModule.load(true);
        return;
      }

      if (e.target.closest('#loadMoreCategoryBtn')) {
        NewsWireModule.loadCategoryPage(state.category, state.categoryFeed.nextPage, true);
        return;
      }

      if (e.target.closest('#loadMoreSearchBtn')) {
        SearchModule.execute(state.search.nextPage, true);
      }
    });
  }

  function navigateTo(view, category) {
    state.view = view;
    state.category = category || view;
    updateActiveNavIndicators();
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (view === 'daily5') {
      DailyDigestModule.load(false);
    } else if (view === 'wire') {
      NewsWireModule.loadHomepage();
    } else if (view === 'category') {
      NewsWireModule.loadCategoryPage(state.category, '', false);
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
     7. DAILY 5 DIGEST, KNOWLEDGE CORNER & GOOD NEWS MODULE
     ========================================================================== */

  const DailyDigestModule = {
    getTodayDate() {
      return new Date().toISOString().slice(0, 10);
    },
    getLocalCachedDigest(dateStr) {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.DIGEST_PREFIX + dateStr);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    saveLocalDigest(dateStr, data) {
      try {
        localStorage.setItem(STORAGE_KEYS.DIGEST_PREFIX + dateStr, JSON.stringify(data));
      } catch {}
    },
    async load(forceRefresh = false) {
      const today = this.getTodayDate();

      if (!forceRefresh) {
        if (state.digest && state.digest.digestDate === today && state.digest.aiAvailable) {
          this.render(state.digest);
          return;
        }
        const local = this.getLocalCachedDigest(today);
        if (local && local.aiAvailable) {
          state.digest = local;
          indexArticles(local.stories);
          this.render(local);
          return;
        }
      }

      renderDigestSkeleton();

      try {
        const res = await apiFetch({
          action: 'digest',
          date: today,
          refresh: forceRefresh ? '1' : '0'
        });

        if (!res.ok) {
          renderErrorState(
            'Daily 5 temporarily unavailable',
            res.error || 'News providers could not be reached right now.',
            'retryDigestBtn'
          );
          return;
        }

        state.digest = res;
        if (res.aiAvailable) {
          this.saveLocalDigest(today, res);
          indexArticles(res.stories);
          QuizModule.reset(res.quiz || []);
        } else if (Array.isArray(res.fallbackArticles)) {
          indexArticles(res.fallbackArticles);
        }

        updateFooterProvider(res.providerUsed, res.fallbackTriggered, res.digestDate);
        this.render(res);
      } catch (err) {
        renderErrorState('Unable to load Daily 5', err.message, 'retryDigestBtn');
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

      // HERO HEADER
      html += '<section class="digest-hero" aria-label="Daily 5 Overview">';
      html += '<div class="digest-hero-top">';
      html += '<div>';
      html += '<div class="digest-kicker">DAILY 5 — YOUR WORLD IN FIVE MINUTES</div>';
      html += '<h1 class="digest-title">Today’s Essential Briefing</h1>';
      html += '<p class="digest-lead">Five important developments explained in clear, simple language, paired with verified positive progress, daily general knowledge, and a five-question challenge.</p>';
      html += '<div class="digest-meta-pills">';
      html += `<span class="meta-pill">Edition: <strong>${escapeHtml(formattedDate)}</strong></span>`;
      if (digest.aiAvailable) {
        html += `<span class="meta-pill">Reading time: <strong>~${escapeHtml(String(digest.readingTimeMinutes || 5))} min</strong></span>`;
        html += `<span class="meta-pill">Stories: <strong>${(digest.stories || []).length}</strong></span>`;
      }
      if (digest.generatedAt) {
        html += `<span class="meta-pill">Updated: <strong>${escapeHtml(formatRelativeTime(digest.generatedAt))}</strong></span>`;
      }
      html += '</div></div>';
      html += '</div>';

      html += '<div class="digest-hero-actions">';
      if (digest.aiAvailable) {
        html += '<button type="button" class="btn-primary" id="listenFullDigestBtn">Listen to Full Digest</button>';
      }
      html += '<button type="button" class="btn-secondary" id="refreshDigestBtn">Refresh Edition</button>';
      html += '<button type="button" class="btn-secondary" data-jump-category="wire">Browse News Wire</button>';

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

      // IF AI IS UNAVAILABLE: Honest disclosure + real news fallback
      if (!digest.aiAvailable) {
        html += `<div class="state-box" style="margin-bottom:32px;">` +
          `<h2 class="state-title">AI Explanations & Quiz Temporarily Unavailable</h2>` +
          `<p class="state-desc">${escapeHtml(digest.aiError || 'The educational AI service is currently unavailable. You can still read today’s real news headlines below or explore the full News Wire.')}</p>` +
          `<button type="button" class="btn-secondary" data-jump-category="wire">Open Full News Wire</button>` +
        `</div>`;

        if (Array.isArray(digest.fallbackArticles) && digest.fallbackArticles.length > 0) {
          html += '<section class="section-block">';
          html += '<div class="section-header"><h2 class="section-title">Latest Retrieved Headlines</h2></div>';
          html += `<div class="category-grid-4">${digest.fallbackArticles.map(renderArticleCardHtml).join('')}</div>`;
          html += '</section>';
        }

        main.innerHTML = html;
        return;
      }

      // 1. DAILY 5 STORIES
      const stories = digest.stories || [];
      html += '<section class="section-block" id="daily5StoriesSection" aria-label="Daily 5 Stories">';
      html += '<div class="section-header"><div><h2 class="section-title">The Daily 5</h2>' +
              '<p class="section-subtitle">Original reporting from verified publishers with AI-assisted simple explanations.</p></div></div>';

      if (stories.length === 0) {
        html += renderEmptyBoxHtml('No digest stories available', 'Insufficient news articles were returned today.');
      } else {
        html += `<div class="digest-list">${stories.map((st, idx) => renderDigestStoryCardHtml(st, idx)).join('')}</div>`;
      }
      html += '</section>';

      // 2. GOOD NEWS — PROGRESS WORTH KNOWING
      const goodNews = digest.goodNews || [];
      html += '<section class="section-block" id="goodNewsSection" aria-label="Good News">';
      html += '<div class="section-header"><div><h2 class="section-title">GOOD NEWS — Progress Worth Knowing</h2>' +
              '<p class="section-subtitle">Verified positive developments supported directly by today’s reporting.</p></div></div>';
      if (goodNews.length === 0) {
        html += renderEmptyBoxHtml('No verified positive-development highlights in today’s five stories', 'NEWSHIVE only labels stories as Good News when the source reporting genuinely supports it.');
      } else {
        html += `<div class="good-news-grid">${goodNews.map(renderGoodNewsCardHtml).join('')}</div>`;
      }
      html += '</section>';

      // 3. KNOWLEDGE CORNER
      const gkFacts = digest.gkFacts || [];
      html += '<section class="section-block" id="knowledgeCornerSection" aria-label="Knowledge Corner">';
      html += '<div class="section-header"><div><h2 class="section-title">KNOWLEDGE CORNER</h2>' +
              '<p class="section-subtitle">Five daily general knowledge facts explained clearly.</p></div></div>';
      if (gkFacts.length === 0) {
        html += renderEmptyBoxHtml('Knowledge Corner unavailable', 'No GK facts were generated for this edition.');
      } else {
        html += `<div class="gk-grid">${gkFacts.map(renderGkCardHtml).join('')}</div>`;
      }
      html += '</section>';

      // 4. TODAY'S NEWS CHALLENGE (QUIZ)
      html += '<section class="section-block" id="dailyQuizSection" aria-label="Today’s News Challenge">';
      html += '<div class="section-header"><div><h2 class="section-title">TODAY’S NEWS CHALLENGE</h2>' +
              '<p class="section-subtitle">Test your understanding of today’s five stories.</p></div></div>';
      html += `<div id="quizContainer">${QuizModule.renderHtml()}</div>`;
      html += '</section>';

      main.innerHTML = html;
    },
    listenToStory(story) {
      const e = story.explanation;
      const parts = [
        story.headline,
        `Reported by ${story.publisher}.`,
        e.whatHappened,
        e.whyItHappened || '',
        `Why it matters: ${e.whyItMatters}`,
        `Who is affected: ${e.whoIsAffected}`,
        `Key takeaway: ${e.whatToUnderstand}`
      ].filter(Boolean).join(' ');

      SpeechModule.speakQueue([{ label: story.headline.slice(0, 55), text: parts }]);
    },
    listenToGk(fact) {
      const text = `${fact.title}. ${fact.fact}. ${fact.easyExplanation}. Why it matters: ${fact.whyItMatters}`;
      SpeechModule.speakQueue([{ label: `GK: ${fact.title}`, text }]);
    },
    listenToFullDigest() {
      if (!state.digest || !state.digest.aiAvailable) return;
      const segments = [
        {
          label: 'Daily 5 Introduction',
          text: `Welcome to NEWSHIVE Daily 5 for ${formatDigestDate(state.digest.digestDate)}. Here are today's top developments.`
        }
      ];
      (state.digest.stories || []).forEach((st, i) => {
        const e = st.explanation;
        segments.push({
          label: `Story ${i + 1}: ${st.headline.slice(0, 42)}`,
          text: `Story ${i + 1}. ${st.headline}, reported by ${st.publisher}. ${e.whatHappened} Why it matters: ${e.whyItMatters} ${e.whatToUnderstand}`
        });
      });
      (state.digest.gkFacts || []).forEach((gk, i) => {
        segments.push({
          label: `Knowledge Corner ${i + 1}: ${gk.title}`,
          text: `Knowledge fact ${i + 1}. ${gk.title}. ${gk.fact}. ${gk.easyExplanation}`
        });
      });
      SpeechModule.speakQueue(segments);
    }
  };

  /* ==========================================================================
     8. TODAY'S NEWS CHALLENGE (QUIZ MODULE)
     ========================================================================== */

  const QuizModule = {
    reset(questions) {
      state.quiz = {
        questions: Array.isArray(questions) ? questions : [],
        currentIndex: 0,
        answers: [],
        completed: false
      };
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

      state.quiz.answers[idx] = {
        selectedIndex: optionIdx,
        isCorrect: optionIdx === q.correctIndex
      };
      this.refreshContainer();
    },
    nextQuestion() {
      const questions = this.getQuestions();
      if (state.quiz.currentIndex + 1 < questions.length) {
        state.quiz.currentIndex += 1;
      } else {
        state.quiz.completed = true;
      }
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
      if (!questions || questions.length === 0) {
        return renderEmptyBoxHtml('Quiz unavailable', 'Questions could not be generated for this edition.');
      }

      if (state.quiz.completed) {
        return this.renderResultsHtml(questions);
      }

      const idx = state.quiz.currentIndex;
      const q = questions[idx];
      const answer = state.quiz.answers[idx];
      const answered = answer !== undefined;
      const pct = Math.round(((idx + (answered ? 1 : 0)) / questions.length) * 100);
      const letters = ['A', 'B', 'C', 'D'];

      let html = '<div class="quiz-card">';
      html += '<div class="quiz-progress-row">' +
              `<span>Question ${idx + 1} of ${questions.length}</span>` +
              `<span>Score: ${state.quiz.answers.filter((a) => a?.isCorrect).length} / ${questions.length}</span>` +
              '</div>';
      html += `<div class="quiz-progress-bar"><div class="quiz-progress-fill" style="width:${pct}%;"></div></div>`;
      html += `<h3 class="quiz-question">${escapeHtml(q.question)}</h3>`;

      html += '<div class="quiz-options">';
      q.options.forEach((opt, optIdx) => {
        let cls = 'quiz-option-btn';
        if (answered) {
          if (optIdx === q.correctIndex) cls += ' is-correct';
          else if (optIdx === answer.selectedIndex) cls += ' is-wrong';
        }
        html += `<button type="button" class="${cls}" data-quiz-option="${optIdx}"${answered ? ' disabled' : ''}>` +
                `<span class="quiz-option-letter">${letters[optIdx]}.</span>` +
                `<span>${escapeHtml(opt)}</span>` +
                '</button>';
      });
      html += '</div>';

      if (answered) {
        const safeUrl = sanitizeHttpUrl(q.sourceUrl);
        html += '<div class="quiz-feedback">';
        html += `<div class="quiz-feedback-status ${answer.isCorrect ? 'is-correct' : 'is-wrong'}">` +
                `${answer.isCorrect ? 'Correct' : 'Incorrect'}` +
                '</div>';
        html += `<p class="explain-text" style="font-size:0.875rem;margin-bottom:8px;">${escapeHtml(q.explanation)}</p>`;
        if (q.sourcePublisher && safeUrl) {
          html += `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="section-action">Source: ${escapeHtml(q.sourcePublisher)}</a>`;
        }
        html += '</div>';

        const isLast = idx + 1 >= questions.length;
        html += `<button type="button" class="btn-primary" id="quizNextBtn">${isLast ? 'View Results' : 'Next Question'}</button>`;
      }

      html += '</div>';
      return html;
    },
    renderResultsHtml(questions) {
      const score = state.quiz.answers.filter((a) => a?.isCorrect).length;
      let html = '<div class="quiz-card">';
      html += `<div class="quiz-results-score">${score} / ${questions.length}</div>`;
      html += `<p class="explain-text" style="margin-bottom:16px;">You answered ${score} out of ${questions.length} questions correctly in Today’s News Challenge.</p>`;

      html += '<div class="quiz-review-list">';
      questions.forEach((q, i) => {
        const ans = state.quiz.answers[i];
        const ok = ans?.isCorrect;
        html += '<div class="quiz-review-item">';
        html += `<div style="font-weight:600;margin-bottom:4px;color:${ok ? 'var(--signal-positive)' : 'var(--signal-error)'};">` +
                `Q${i + 1}: ${ok ? 'Correct' : 'Incorrect'} — ${escapeHtml(q.question)}` +
                '</div>';
        html += `<div style="color:var(--ink-secondary);margin-bottom:4px;">Correct answer: <strong>${escapeHtml(q.options[q.correctIndex])}</strong></div>`;
        html += `<div style="color:var(--ink-secondary);">${escapeHtml(q.explanation)}</div>`;
        html += '</div>';
      });
      html += '</div>';

      html += '<button type="button" class="btn-primary" id="quizRetryBtn">Retry Challenge</button>';
      html += '</div>';
      return html;
    }
  };

  /* ==========================================================================
     9. REGULAR NEWS WIRE, CATEGORIES & SEARCH
     ========================================================================== */

  const NewsWireModule = {
    async loadHomepage() {
      if (state.homeBundle) {
        this.renderHomepage(state.homeBundle);
        return;
      }

      renderHomeSkeleton();
      try {
        const res = await apiFetch({ action: 'home' });
        if (!res.ok) {
          renderErrorState('Unable to reach news providers', res.error || 'Please try again shortly.', 'retryHomeBtn');
          return;
        }
        state.homeBundle = res;
        indexArticles(res.topStories);
        Object.values(res.sections || {}).forEach(indexArticles);
        updateFooterProvider(res.providerUsed, res.fallbackTriggered);
        this.renderHomepage(res);
      } catch (err) {
        renderErrorState('Connection error', err.message, 'retryHomeBtn');
      }
    },
    renderHomepage(bundle) {
      const main = document.getElementById('appMain');
      const stories = bundle.topStories || [];
      updateBreakingStrip(stories);

      if (stories.length === 0) {
        main.innerHTML = renderEmptyBoxHtml('No top stories available right now', 'Try checking another category or refreshing shortly.');
        return;
      }

      const lead = stories[0];
      const supporting = stories.slice(1, 3);
      const wire = stories.slice(3, 7);
      const latest = stories.slice(7);

      let html = '';
      html += '<section class="section-block" aria-label="Top Stories">';
      html += '<div class="section-header"><h1 class="section-title">Top Stories — Live Wire</h1>' +
              '<button type="button" class="section-action" data-jump-category="latest">All latest</button></div>';

      html += '<div class="hero-grid">';
      html += renderLeadCardHtml(lead);
      if (supporting.length > 0) {
        html += `<div class="supporting-stack">${supporting.map(renderSupportingCardHtml).join('')}</div>`;
      }
      html += '</div>';

      if (wire.length > 0) {
        html += `<div class="headline-wire">${wire.map(renderWireItemHtml).join('')}</div>`;
      }
      html += '</section>';

      const topics = extractRealTopics(bundle);
      html += '<section class="section-block editorial-split" aria-label="Latest News">';
      html += '<div><div class="section-header"><h2 class="section-title">Latest Wire</h2>' +
              '<button type="button" class="section-action" data-jump-category="latest">View full feed</button></div>';
      html += latest.length > 0
        ? `<div class="feed-list">${latest.map(renderFeedRowHtml).join('')}</div>`
        : '<p style="color:var(--ink-secondary);font-size:0.9375rem;">Additional wire dispatches will appear here as they publish.</p>';
      html += '</div>';

      html += '<aside class="sidebar-panel" aria-label="Active topics and editions">';
      html += '<h2 class="sidebar-title">Active Editions & Topics</h2><div class="topic-list">';
      topics.forEach((t) => {
        html += `<button type="button" class="topic-btn" data-jump-category="${escapeAttr(t.slug)}">` +
                `<span>${escapeHtml(t.label)}</span><span class="topic-count">${escapeHtml(String(t.count))}</span></button>`;
      });
      html += '</div></aside></section>';

      [
        { key: 'india', label: 'India' },
        { key: 'world', label: 'World' },
        { key: 'business', label: 'Business' },
        { key: 'technology', label: 'Technology' }
      ].forEach((sec) => {
        const list = bundle.sections?.[sec.key] || [];
        if (list.length === 0) return;
        html += `<section class="section-block" aria-label="${escapeAttr(sec.label)}">`;
        html += `<div class="section-header"><h2 class="section-title">${escapeHtml(sec.label)}</h2>` +
                `<button type="button" class="section-action" data-jump-category="${escapeAttr(sec.key)}">More in ${escapeHtml(sec.label)}</button></div>`;
        html += `<div class="category-grid-4">${list.map(renderArticleCardHtml).join('')}</div></section>`;
      });

      main.innerHTML = html;
    },
    async loadCategoryPage(category, page, append) {
      const label = CATEGORY_LABELS[category] || category;

      if (!append) {
        state.categoryFeed = { articles: [], nextPage: null, loading: true };
        renderGridSkeleton(label);
      } else {
        const btn = document.getElementById('loadMoreCategoryBtn');
        if (btn) {
          btn.disabled = true;
          btn.textContent = 'Loading...';
        }
      }

      try {
        const res = await apiFetch({ action: 'category', category, page });
        if (!res.ok) {
          if (!append) renderErrorState(`Unable to load ${label}`, res.error || 'Provider error.', null);
          else showToast(res.error || 'Could not load more articles.');
          return;
        }
        indexArticles(res.articles);
        updateFooterProvider(res.providerUsed, res.fallbackTriggered);
        state.categoryFeed.articles = append
          ? state.categoryFeed.articles.concat(res.articles || [])
          : (res.articles || []);
        state.categoryFeed.nextPage = res.nextPage || null;
        state.categoryFeed.loading = false;
        this.renderCategoryView(label);
      } catch (err) {
        if (!append) renderErrorState(`Unable to load ${label}`, err.message, null);
        else showToast(err.message);
      }
    },
    renderCategoryView(label) {
      const main = document.getElementById('appMain');
      const articles = state.categoryFeed.articles;
      let html = '<section class="section-block">';
      html += `<div class="section-header"><h1 class="section-title">${escapeHtml(label)}</h1>` +
              `<span style="font-size:0.8125rem;color:var(--ink-muted);">${articles.length} articles loaded</span></div>`;

      if (articles.length === 0) {
        html += renderEmptyBoxHtml('No articles found', `There are currently no recent dispatches in ${label}.`);
      } else {
        html += `<div class="category-grid-4">${articles.map(renderArticleCardHtml).join('')}</div>`;
        if (state.categoryFeed.nextPage) {
          html += '<div class="pagination-wrap"><button type="button" class="btn-secondary" id="loadMoreCategoryBtn">Load more stories</button></div>';
        }
      }
      html += '</section>';
      main.innerHTML = html;
    }
  };

  const SearchModule = {
    renderView() {
      const main = document.getElementById('appMain');
      const s = state.search;
      const categoryOptions = '<option value="">All categories</option>' +
        ALL_CATEGORIES.filter((c) => !['daily5', 'wire'].includes(c.slug))
          .map((c) => `<option value="${escapeAttr(c.slug)}"${s.category === c.slug ? ' selected' : ''}>${escapeHtml(c.label)}</option>`)
          .join('');

      const suggestions = state.recentSearches.length > 0
        ? state.recentSearches
        : ['Artificial Intelligence', 'Climate Science', 'India Economy', 'Public Health'];

      let html = '<section class="section-block">';
      html += '<div class="section-header"><h1 class="section-title">Search the Archive & Wire</h1></div>';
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
      html += suggestions.map((t) => `<button type="button" class="suggestion-chip" data-suggest-query="${escapeAttr(t)}">${escapeHtml(t)}</button>`).join('');
      html += '</div></div>';
      html += `<div id="searchResultsContainer">${this.renderResultsHtml()}</div></section>`;

      main.innerHTML = html;
      this.bindControls();
      const input = document.getElementById('searchInput');
      if (input && !s.hasSearched) input.focus();
    },
    renderResultsHtml() {
      const s = state.search;
      if (s.loading) return `<div class="category-grid-4">${[1, 2, 3, 4].map(renderCardSkeletonHtml).join('')}</div>`;
      if (s.error) return `<div class="state-box"><h2 class="state-title">Search unavailable</h2><p class="state-desc">${escapeHtml(s.error)}</p></div>`;
      if (!s.hasSearched) return renderEmptyBoxHtml('Enter a keyword to search', 'Search across live global news providers by topic, headline, or keyword.');
      if (s.articles.length === 0) return renderEmptyBoxHtml('No matching articles', `No stories matched "${s.query}".`);

      let out = `<div class="category-grid-4">${s.articles.map(renderArticleCardHtml).join('')}</div>`;
      if (s.nextPage) out += '<div class="pagination-wrap"><button type="button" class="btn-secondary" id="loadMoreSearchBtn">Load more results</button></div>';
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
        if (input.value.trim().length >= 2) {
          searchDebounceTimer = setTimeout(() => this.execute('', false), 450);
        }
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          clearTimeout(searchDebounceTimer);
          this.execute('', false);
        }
      });
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          input.value = '';
          state.search.query = '';
          state.search.hasSearched = false;
          state.search.articles = [];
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
          input.value = q;
          state.search.query = q;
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
          page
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
     10. ARTICLE READER MODAL (WITH RELATED NEWS)
     ========================================================================== */

  function openReader(articleId, triggerEl) {
    const article = findArticleById(articleId);
    if (!article) return;

    state.activeReaderArticleId = articleId;
    state.lastFocusedEl = triggerEl || document.activeElement;

    const kicker = document.getElementById('readerKicker');
    if (kicker) kicker.textContent = CATEGORY_LABELS[article.category] || article.category || 'Dispatch';

    const body = document.getElementById('readerArticleBody');
    const safeUrl = sanitizeHttpUrl(article.url);
    const safeImg = sanitizeHttpUrl(article.imageUrl);

    const metaParts = [`<span><strong>${escapeHtml(article.publisher)}</strong></span>`];
    if (article.author) metaParts.push(`<span>By ${escapeHtml(article.author)}</span>`);
    metaParts.push(`<span>${escapeHtml(formatFullDate(article.publishedAt))}</span>`);

    let html = `<h1 class="reader-headline" id="readerHeadline">${escapeHtml(article.headline)}</h1>`;
    html += `<div class="reader-meta">${metaParts.join('')}</div>`;
    if (safeImg) {
      html += `<img class="reader-cover" src="${escapeAttr(safeImg)}" alt="${escapeAttr(article.headline)}" loading="lazy" onerror="this.style.display='none'">`;
    }

    const summaryText = article.description || article.explanation?.whatHappened || '';
    html += summaryText
      ? `<p class="reader-excerpt">${escapeHtml(summaryText)}</p>`
      : '<p class="reader-excerpt">Full story summary is available directly from the original publisher.</p>';

    html += '<div class="reader-source-box">';
    html += `<span class="reader-source-note">Read the complete reporting on ${escapeHtml(article.publisher)}</span>`;
    if (safeUrl) {
      html += `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-primary">Read full article</a>`;
    }
    html += '</div>';

    // Related News from indexed real articles
    const related = Object.values(state.articlesById)
      .filter((a) => a.id !== article.id && (a.category === article.category || a.publisher === article.publisher))
      .slice(0, 3);

    if (related.length > 0) {
      html += '<div class="reader-related"><h2 class="reader-related-title">Related Coverage</h2><div class="reader-related-list">';
      related.forEach((rel) => {
        html += `<button type="button" class="reader-related-item" data-article-id="${escapeAttr(rel.id)}">` +
                `<span>${escapeHtml(rel.headline)}</span>` +
                `<span style="color:var(--ink-muted);white-space:nowrap;">${escapeHtml(rel.publisher)}</span>` +
                '</button>';
      });
      html += '</div></div>';
    }

    body.innerHTML = html;
    body.querySelectorAll('.reader-related-item').forEach((btn) => {
      btn.addEventListener('click', () => openReader(btn.getAttribute('data-article-id'), btn));
    });

    syncReaderBookmarkButton();

    const backdrop = document.getElementById('readerBackdrop');
    backdrop.classList.add('is-open');
    backdrop.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';

    const closeBtn = document.getElementById('readerCloseBtn');
    if (closeBtn) closeBtn.focus();
  }

  function closeReader() {
    const backdrop = document.getElementById('readerBackdrop');
    backdrop.classList.remove('is-open');
    backdrop.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    state.activeReaderArticleId = null;
    if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === 'function') {
      state.lastFocusedEl.focus();
    }
  }

  function syncReaderBookmarkButton() {
    const btn = document.getElementById('readerBookmarkBtn');
    const label = document.getElementById('readerBookmarkLabel');
    if (!btn || !label || !state.activeReaderArticleId) return;
    const saved = BookmarkModule.isSaved(state.activeReaderArticleId);
    btn.classList.toggle('is-active', saved);
    label.textContent = saved ? 'Saved' : 'Save';
  }

  function shareArticle(article) {
    if (navigator.share) {
      navigator.share({ title: article.headline, text: article.publisher, url: article.url }).catch(() => {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(article.url)
        .then(() => showToast('Article link copied'))
        .catch(() => showToast(`Link: ${article.url}`));
    }
  }

  /* ==========================================================================
     11. HTML RENDERERS
     ========================================================================== */

  function renderDigestStoryCardHtml(st, idx) {
    const safeImg = sanitizeHttpUrl(st.imageUrl);
    const safeUrl = sanitizeHttpUrl(st.url);
    const saved = BookmarkModule.isSaved(st.id);
    const e = st.explanation;

    let html = `<article class="digest-card">`;
    html += `<div class="digest-card-grid${safeImg ? '' : ' no-image'}">`;
    html += '<div class="digest-card-main">';

    html += '<div class="digest-card-header"><div class="digest-badges">';
    html += `<span class="story-number-tag">Story ${idx + 1}</span>`;
    html += `<span class="article-kicker">${escapeHtml(st.category)}</span>`;
    if (st.isPositiveDevelopment) {
      html += '<span class="positive-badge">Positive Development</span>';
    }
    html += '</div></div>';

    html += `<h3 class="digest-headline">${escapeHtml(st.headline)}</h3>`;
    html += `<div class="digest-source-meta">Original reporting by <strong>${escapeHtml(st.publisher)}</strong> • ${escapeHtml(formatFullDate(st.publishedAt))}</div>`;

    // Visually distinct AI-assisted explanation panel
    html += '<div class="ai-explanation-box">';
    html += '<div class="ai-disclosure-label">AI-Assisted Simple Explanation (grounded in publisher dispatch)</div>';
    html += '<div class="explain-grid">';
    html += `<div class="explain-block is-full"><span class="explain-label">What happened</span><p class="explain-text">${escapeHtml(e.whatHappened)}</p></div>`;
    if (e.whyItHappened) {
      html += `<div class="explain-block"><span class="explain-label">Why did it happen</span><p class="explain-text">${escapeHtml(e.whyItHappened)}</p></div>`;
    }
    html += `<div class="explain-block"><span class="explain-label">Who is affected</span><p class="explain-text">${escapeHtml(e.whoIsAffected)}</p></div>`;
    html += `<div class="explain-block"><span class="explain-label">Why it matters</span><p class="explain-text">${escapeHtml(e.whyItMatters)}</p></div>`;
    html += `<div class="explain-block"><span class="explain-label">What readers should understand</span><p class="explain-text">${escapeHtml(e.whatToUnderstand)}</p></div>`;
    html += '</div>';

    if (e.importantFacts && e.importantFacts.length > 0) {
      html += '<div class="explain-block"><span class="explain-label">Important facts</span><ul class="facts-list">';
      e.importantFacts.forEach((f) => { html += `<li>${escapeHtml(f)}</li>`; });
      html += '</ul></div>';
    }

    if (e.keyTerm) {
      html += `<div class="key-term-callout"><strong>Term to know — ${escapeHtml(e.keyTerm.term)}:</strong> ${escapeHtml(e.keyTerm.definition)}</div>`;
    }
    html += '</div>';

    html += '<div class="digest-card-footer">';
    if (safeUrl) {
      html += `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn-secondary btn-sm">Read original article on ${escapeHtml(st.publisher)}</a>`;
    }
    html += '<div class="digest-footer-actions">';
    html += `<button type="button" class="btn-secondary btn-sm" data-listen-story="${escapeAttr(st.id)}">Listen</button>`;
    html += `<button type="button" class="btn-secondary btn-sm${saved ? ' is-saved' : ''}" data-bookmark-id="${escapeAttr(st.id)}" aria-pressed="${saved ? 'true' : 'false'}"><span class="bookmark-btn-text">${saved ? 'Saved' : 'Save'}</span></button>`;
    html += '</div></div>';

    html += '</div>';

    if (safeImg) {
      html += `<div class="digest-card-media"><img src="${escapeAttr(safeImg)}" alt="${escapeAttr(st.headline)}" loading="lazy" onerror="this.parentElement.style.display='none'"></div>`;
    }
    html += '</div></article>';
    return html;
  }

  function renderGoodNewsCardHtml(item) {
    const safeUrl = sanitizeHttpUrl(item.url);
    return '<article class="good-news-card">' +
      `<span class="article-kicker">${escapeHtml(item.category)}</span>` +
      `<h3 class="good-news-headline">${escapeHtml(item.headline)}</h3>` +
      `<p class="good-news-highlight">${escapeHtml(item.highlight)}</p>` +
      '<div class="gk-footer">' +
        `<span class="wire-meta">${escapeHtml(item.publisher)}</span>` +
        (safeUrl ? `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="section-action">Source</a>` : '') +
      '</div></article>';
  }

  function renderGkCardHtml(fact) {
    const saved = BookmarkModule.isSaved(fact.id);
    const safeUrl = sanitizeHttpUrl(fact.sourceUrl);
    return '<article class="gk-card">' +
      `<span class="gk-domain">${escapeHtml(fact.domain)}</span>` +
      `<h3 class="gk-title">${escapeHtml(fact.title)}</h3>` +
      `<p class="gk-fact">${escapeHtml(fact.fact)}</p>` +
      `<p class="gk-explain">${escapeHtml(fact.easyExplanation)}</p>` +
      (fact.whyItMatters ? `<p class="gk-why"><strong>Why it matters:</strong> ${escapeHtml(fact.whyItMatters)}</p>` : '') +
      '<div class="gk-footer">' +
        '<div style="display:flex;gap:8px;">' +
          `<button type="button" class="btn-secondary btn-sm" data-listen-gk="${escapeAttr(fact.id)}">Listen</button>` +
          `<button type="button" class="btn-secondary btn-sm${saved ? ' is-saved' : ''}" data-bookmark-gk="${escapeAttr(fact.id)}" aria-pressed="${saved ? 'true' : 'false'}"><span class="bookmark-btn-text">${saved ? 'Saved' : 'Save'}</span></button>` +
        '</div>' +
        (fact.sourcePublisher && safeUrl
          ? `<a href="${escapeAttr(safeUrl)}" target="_blank" rel="noopener noreferrer" class="section-action">Ref: ${escapeHtml(fact.sourcePublisher)}</a>`
          : '') +
      '</div></article>';
  }

  function renderLeadCardHtml(article) {
    const safeImg = sanitizeHttpUrl(article.imageUrl);
    const kicker = CATEGORY_LABELS[article.category] || article.category || 'Top Story';
    return `<article class="lead-card" data-article-id="${escapeAttr(article.id)}" tabindex="0">` +
      (safeImg ? `<div class="lead-media"><img src="${escapeAttr(safeImg)}" alt="${escapeAttr(article.headline)}" loading="lazy" onerror="this.parentElement.style.display='none'"></div>` : '') +
      '<div class="lead-body">' +
        `<span class="article-kicker">${escapeHtml(kicker)}</span>` +
        `<h2 class="lead-headline">${escapeHtml(article.headline)}</h2>` +
        (article.description ? `<p class="lead-excerpt">${escapeHtml(article.description)}</p>` : '') +
        '<div class="article-meta-row">' +
          `<span class="meta-publisher">${escapeHtml(article.publisher)}</span>` +
          `<span>${escapeHtml(formatRelativeTime(article.publishedAt))}</span>` +
        '</div></div></article>';
  }

  function renderSupportingCardHtml(article) {
    const safeImg = sanitizeHttpUrl(article.imageUrl);
    return `<article class="supporting-card" data-article-id="${escapeAttr(article.id)}" tabindex="0">` +
      '<div class="supporting-body">' +
        `<h3 class="supporting-headline">${escapeHtml(article.headline)}</h3>` +
        (article.description ? `<p class="supporting-excerpt">${escapeHtml(article.description)}</p>` : '') +
        `<div class="wire-meta">${escapeHtml(article.publisher)} • ${escapeHtml(formatRelativeTime(article.publishedAt))}</div>` +
      '</div>' +
      (safeImg ? `<div class="supporting-media"><img src="${escapeAttr(safeImg)}" alt="${escapeAttr(article.headline)}" loading="lazy" onerror="this.parentElement.style.display='none'"></div>` : '') +
    '</article>';
  }

  function renderWireItemHtml(article) {
    return `<article class="wire-item" data-article-id="${escapeAttr(article.id)}" tabindex="0">` +
      `<h3 class="wire-headline">${escapeHtml(article.headline)}</h3>` +
      `<div class="wire-meta">${escapeHtml(article.publisher)} • ${escapeHtml(formatRelativeTime(article.publishedAt))}</div>` +
    '</article>';
  }

  function renderFeedRowHtml(article) {
    const safeImg = sanitizeHttpUrl(article.imageUrl);
    return `<article class="feed-row" data-article-id="${escapeAttr(article.id)}" tabindex="0">` +
      '<div class="feed-content">' +
        `<h3 class="feed-headline">${escapeHtml(article.headline)}</h3>` +
        (article.description ? `<p class="feed-excerpt">${escapeHtml(article.description)}</p>` : '') +
        '<div class="feed-footer">' +
          `<span>${escapeHtml(article.publisher)} • ${escapeHtml(formatRelativeTime(article.publishedAt))}</span>` +
          renderBookmarkIconHtml(article.id) +
        '</div></div>' +
      (safeImg ? `<div class="feed-thumb"><img src="${escapeAttr(safeImg)}" alt="${escapeAttr(article.headline)}" loading="lazy" onerror="this.parentElement.style.display='none'"></div>` : '') +
    '</article>';
  }

  function renderArticleCardHtml(article) {
    const safeImg = sanitizeHttpUrl(article.imageUrl);
    return `<article class="article-card" data-article-id="${escapeAttr(article.id)}" tabindex="0">` +
      (safeImg ? `<div class="card-media"><img src="${escapeAttr(safeImg)}" alt="${escapeAttr(article.headline)}" loading="lazy" onerror="this.parentElement.style.display='none'"></div>` : '') +
      '<div class="card-body">' +
        `<h3 class="card-headline">${escapeHtml(article.headline)}</h3>` +
        (article.description ? `<p class="card-excerpt">${escapeHtml(article.description)}</p>` : '') +
        '<div class="card-actions">' +
          `<span>${escapeHtml(article.publisher)} • ${escapeHtml(formatRelativeTime(article.publishedAt))}</span>` +
          renderBookmarkIconHtml(article.id) +
        '</div></div></article>';
  }

  function renderBookmarkIconHtml(id) {
    const saved = BookmarkModule.isSaved(id);
    return `<button type="button" class="bookmark-icon-btn${saved ? ' is-saved' : ''}" data-bookmark-id="${escapeAttr(id)}" aria-label="Bookmark article" aria-pressed="${saved ? 'true' : 'false'}">` +
      `<svg width="15" height="15" viewBox="0 0 24 24" fill="${saved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
        '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg></button>';
  }

  /* ==========================================================================
     12. SKELETONS, EMPTY/ERROR STATES & UTILITIES
     ========================================================================== */

  function renderDigestSkeleton() {
    const main = document.getElementById('appMain');
    main.innerHTML =
      '<div class="digest-hero"><div class="skeleton" style="width:220px;height:18px;margin-bottom:12px;"></div>' +
      '<div class="skeleton" style="width:65%;height:36px;margin-bottom:12px;"></div>' +
      '<div class="skeleton" style="width:85%;height:20px;"></div></div>' +
      '<div class="digest-list">' +
      [1, 2].map(() => '<div class="digest-card" style="padding:28px;"><div class="skeleton" style="width:75%;height:26px;margin-bottom:14px;"></div><div class="skeleton" style="width:100%;height:120px;"></div></div>').join('') +
      '</div>';
  }

  function renderHomeSkeleton() {
    const main = document.getElementById('appMain');
    main.innerHTML =
      '<section class="section-block">' +
        '<div class="section-header"><div class="skeleton" style="width:160px;height:28px;"></div></div>' +
        '<div class="hero-grid">' +
          '<div class="lead-card" style="min-height:380px;"><div class="skeleton" style="width:100%;height:240px;"></div><div style="padding:24px;"><div class="skeleton" style="width:85%;height:28px;margin-bottom:12px;"></div><div class="skeleton" style="width:65%;height:18px;"></div></div></div>' +
          '<div class="supporting-stack">' +
            '<div class="supporting-card" style="min-height:170px;"><div class="skeleton" style="width:100%;height:100%;"></div></div>' +
            '<div class="supporting-card" style="min-height:170px;"><div class="skeleton" style="width:100%;height:100%;"></div></div>' +
          '</div></div></section>';
  }

  function renderGridSkeleton(title) {
    const main = document.getElementById('appMain');
    main.innerHTML = `<section class="section-block"><div class="section-header"><h1 class="section-title">${escapeHtml(title)}</h1></div>` +
      `<div class="category-grid-4">${[1, 2, 3, 4, 5, 6, 7, 8].map(renderCardSkeletonHtml).join('')}</div></section>`;
  }

  function renderCardSkeletonHtml() {
    return '<div class="article-card" style="min-height:260px;"><div class="skeleton" style="aspect-ratio:16/10;width:100%;"></div>' +
      '<div class="card-body"><div class="skeleton" style="width:90%;height:18px;margin-bottom:8px;"></div>' +
      '<div class="skeleton" style="width:70%;height:18px;"></div></div></div>';
  }

  function renderEmptyBoxHtml(title, desc) {
    return `<div class="state-box"><h2 class="state-title">${escapeHtml(title)}</h2><p class="state-desc">${escapeHtml(desc)}</p></div>`;
  }

  function renderErrorState(title, desc, retryId) {
    const main = document.getElementById('appMain');
    main.innerHTML = `<div class="state-box"><h2 class="state-title">${escapeHtml(title)}</h2><p class="state-desc">${escapeHtml(desc)}</p>` +
      (retryId ? `<button type="button" class="btn-secondary" id="${escapeAttr(retryId)}">Try again</button>` : '') +
      '</div>';
  }

  function updateBreakingStrip(stories) {
    const strip = document.getElementById('breakingStrip');
    const btn = document.getElementById('breakingHeadlineBtn');
    const meta = document.getElementById('breakingMeta');
    if (!strip || !btn || !meta) return;

    if (!stories || stories.length === 0) {
      strip.style.display = 'none';
      return;
    }

    const lead = stories[0];
    const ageMs = Date.now() - new Date(lead.publishedAt).getTime();
    if (Number.isNaN(ageMs) || ageMs > 6 * 60 * 60 * 1000) {
      strip.style.display = 'none';
      return;
    }

    btn.textContent = lead.headline;
    btn.setAttribute('data-article-id', lead.id);
    btn.onclick = () => openReader(lead.id, btn);
    meta.textContent = `${lead.publisher} • ${formatRelativeTime(lead.publishedAt)}`;
    strip.style.display = 'block';
  }

  function extractRealTopics(bundle) {
    const list = [];
    const labels = { india: 'India', world: 'World', business: 'Business', technology: 'Technology' };
    Object.entries(labels).forEach(([slug, label]) => {
      const len = bundle.sections?.[slug]?.length || 0;
      if (len > 0) list.push({ slug, label, count: `${len} stories` });
    });
    ['science', 'health', 'environment', 'education'].forEach((slug) => {
      if (list.length < 6) list.push({ slug, label: CATEGORY_LABELS[slug] || slug, count: 'Explore' });
    });
    return list.slice(0, 6);
  }

  function saveRecentSearch(q) {
    const filtered = state.recentSearches.filter((item) => item.toLowerCase() !== q.toLowerCase());
    filtered.unshift(q);
    state.recentSearches = filtered.slice(0, 6);
    try {
      localStorage.setItem(STORAGE_KEYS.RECENT_SEARCHES, JSON.stringify(state.recentSearches));
    } catch {}
  }

  function indexArticles(list) {
    if (!Array.isArray(list)) return;
    list.forEach((art) => {
      if (art && art.id) state.articlesById[art.id] = art;
    });
  }

  function findArticleById(id) {
    if (state.articlesById[id]) return state.articlesById[id];
    return state.bookmarks.find((b) => b.id === id && b.type !== 'gk') || null;
  }

  function updateFooterProvider(provider, fallbackTriggered, digestDate) {
    const el = document.getElementById('footerProviderStatus');
    if (!el) return;
    const label = provider === 'newsdata' ? 'NewsData.io V2' : (provider === 'newsapi' ? 'NewsAPI.org' : 'Daily Edition');
    el.textContent = `${digestDate ? `${digestDate} • ` : ''}Source wire: ${label}${fallbackTriggered ? ' (fallback active)' : ''}`;
  }

  function formatDigestDate(dateStr) {
    if (!dateStr) return '';
    try {
      return new Date(`${dateStr}T00:00:00Z`).toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC'
      });
    } catch {
      return dateStr;
    }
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
    try {
      return new Date(isoStr).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return isoStr;
    }
  }

  function sanitizeHttpUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : '';
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeAttr(str) {
    return escapeHtml(str);
  }

  function showToast(msg) {
    const el = document.getElementById('toastEl');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
  }

  /* ==========================================================================
     13. WEB PUSH NOTIFICATIONS & SETTINGS MODULE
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
      return typeof window !== 'undefined' &&
        'serviceWorker' in navigator &&
        'PushManager' in window &&
        'Notification' in window;
    },
    async init() {
      this.loadPrefs();
      if (!this.isSupported()) {
        this.updateBellIndicator();
        return;
      }

      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'NEWSHIVE_NAVIGATE') {
          if (event.data.data?.type === 'daily-digest') {
            navigateTo('daily5');
          }
        }
      });

      try {
        // Register service worker quietly — NEVER prompt for notification permission automatically
        this.registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        this.subscription = await this.registration.pushManager.getSubscription();
      } catch {
        this.registration = null;
      }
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
      try {
        localStorage.setItem(STORAGE_KEYS.NOTIFY_PREFS, JSON.stringify(this.prefs));
      } catch {}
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
      const closeBtn = document.getElementById('notifyCloseBtn');
      if (closeBtn) closeBtn.focus();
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

      let html = '<div class="notify-header-row">';
      html += '<h2 class="notify-title" id="notifyModalTitle">Notification Settings</h2>';
      html += `<span class="notify-status-pill ${statusMeta.cls}">${statusMeta.label}</span>`;
      html += '</div>';

      if (status === 'unsupported') {
        html += '<div class="notify-section"><p class="notify-toggle-desc">Your current browser or context does not support Web Push notifications. Try opening NEWSHIVE over HTTPS in a modern desktop or mobile browser.</p></div>';
        body.innerHTML = html;
        return;
      }

      if (status === 'blocked') {
        html += '<div class="notify-section">' +
          '<p class="notify-toggle-title">Notifications are blocked in your browser</p>' +
          '<p class="notify-toggle-desc">To enable NEWSHIVE alerts, open your browser site settings (click the lock or tune icon next to the URL), set <strong>Notifications</strong> to <strong>Allow</strong>, and reload the page.</p>' +
          '</div>';
      }

      html += '<div class="notify-section">';
      html += '<label class="notify-toggle-row"><div><div class="notify-toggle-title">Daily 5 Digest (8:00 AM IST)</div><div class="notify-toggle-desc">Receive one daily reminder when today’s five-minute briefing and quiz are ready.</div></div>' +
              `<input type="checkbox" class="notify-switch" id="prefDailyDigest"${this.prefs.dailyDigest ? ' checked' : ''}></label>`;
      html += '<label class="notify-toggle-row"><div><div class="notify-toggle-title">Important News Updates</div><div class="notify-toggle-desc">Up to 3 verified updates per day across your selected categories.</div></div>' +
              `<input type="checkbox" class="notify-switch" id="prefBreakingAlerts"${this.prefs.breakingAlerts ? ' checked' : ''}></label>`;
      html += '</div>';

      html += '<div class="notify-section">';
      html += '<div class="notify-toggle-title">Category Preferences</div>';
      html += '<div class="notify-cat-grid">';
      PUSH_CATEGORIES.forEach((c) => {
        const checked = this.prefs.categories.includes(c.slug) ? ' checked' : '';
        html += `<label class="notify-cat-label"><input type="checkbox" data-pref-cat="${escapeAttr(c.slug)}"${checked}><span>${escapeHtml(c.label)}</span></label>`;
      });
      html += '</div></div>';

      html += '<div class="notify-actions-row">';
      if (status === 'disabled') {
        html += `<button type="button" class="btn-primary" id="enablePushBtn"${this.busy ? ' disabled' : ''}>Enable Notifications</button>`;
      } else if (status === 'enabled') {
        html += `<button type="button" class="btn-primary" id="savePushPrefsBtn"${this.busy ? ' disabled' : ''}>Save Preferences</button>`;
        html += `<button type="button" class="btn-secondary" id="testPushBtn"${this.busy ? ' disabled' : ''}>Send Test Notification</button>`;
        html += `<button type="button" class="btn-secondary" id="disablePushBtn"${this.busy ? ' disabled' : ''}>Disable & Unsubscribe</button>`;
      }
      html += '</div>';

      body.innerHTML = html;
      this.bindModalEvents();
    },
    readPrefsFromModal() {
      const daily = document.getElementById('prefDailyDigest');
      const alerts = document.getElementById('prefBreakingAlerts');
      const cats = Array.from(document.querySelectorAll('[data-pref-cat]:checked'))
        .map((el) => el.getAttribute('data-pref-cat'));

      this.prefs = {
        dailyDigest: daily ? daily.checked : true,
        breakingAlerts: alerts ? alerts.checked : true,
        categories: cats
      };
      this.savePrefsLocal();
    },
    bindModalEvents() {
      const enableBtn = document.getElementById('enablePushBtn');
      const saveBtn = document.getElementById('savePushPrefsBtn');
      const testBtn = document.getElementById('testPushBtn');
      const disableBtn = document.getElementById('disablePushBtn');

      if (enableBtn) enableBtn.addEventListener('click', () => this.enable());
      if (saveBtn) saveBtn.addEventListener('click', () => this.savePreferences());
      if (testBtn) testBtn.addEventListener('click', () => this.sendTest());
      if (disableBtn) disableBtn.addEventListener('click', () => this.disable());
    },
    async enable() {
      if (this.busy) return;
      this.readPrefsFromModal();
      this.busy = true;
      this.renderModal();

      try {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
          showToast(permission === 'denied' ? 'Notifications blocked by browser.' : 'Permission dismissed.');
          this.busy = false;
          this.updateBellIndicator();
          this.renderModal();
          return;
        }

        if (!this.registration) {
          this.registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        }
        await navigator.serviceWorker.ready;

        const vapidRes = await fetch('/.netlify/functions/subscribe', { method: 'GET' });
        const vapidData = await vapidRes.json();
        if (!vapidData?.ok || !vapidData?.vapidPublicKey) {
          throw new Error('Server VAPID public key is not configured.');
        }

        const appServerKey = urlBase64ToUint8Array(vapidData.vapidPublicKey);
        this.subscription = await this.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey
        });

        await this.syncSubscription();
        showToast('Notifications enabled');
      } catch (err) {
        showToast(err.message || 'Could not enable notifications.');
      } finally {
        this.busy = false;
        this.updateBellIndicator();
        this.renderModal();
      }
    },
    async savePreferences() {
      if (this.busy || !this.subscription) return;
      this.readPrefsFromModal();
      this.busy = true;
      this.renderModal();
      try {
        await this.syncSubscription();
        showToast('Notification preferences saved');
      } catch (err) {
        showToast(err.message || 'Failed to save preferences.');
      } finally {
        this.busy = false;
        this.renderModal();
      }
    },
    async syncSubscription() {
      const res = await fetch('/.netlify/functions/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: this.subscription.toJSON(),
          preferences: this.prefs
        })
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Subscription sync failed.');
      }
    },
    async sendTest() {
      if (this.busy || !this.subscription) return;
      this.busy = true;
      this.renderModal();
      try {
        const res = await fetch('/.netlify/functions/test-notification', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: this.subscription.toJSON() })
        });
        const data = await res.json();
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || 'Test notification failed.');
        }
        showToast('Test notification sent');
      } catch (err) {
        showToast(err.message || 'Test notification failed.');
      } finally {
        this.busy = false;
        this.renderModal();
      }
    },
    async disable() {
      if (this.busy) return;
      this.busy = true;
      this.renderModal();
      try {
        const endpoint = this.subscription?.endpoint;
        if (this.subscription) {
          await this.subscription.unsubscribe();
          this.subscription = null;
        }
        if (endpoint) {
          await fetch('/.netlify/functions/unsubscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint })
          });
        }
        showToast('Notifications disabled');
      } catch (err) {
        showToast(err.message || 'Could not unsubscribe cleanly.');
      } finally {
        this.busy = false;
        this.updateBellIndicator();
        this.renderModal();
      }
    }
  };

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }
})();
