import { fetchJSON, imageURL, getGenres } from './api.js';
import { initMovieModal } from './modal.js';

const escapeHTML = (value = '') => String(value).replace(/[&<>'"]/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
}[char]));

export function showLoading(container, label = 'Loading movies…') {
  const count = container.classList.contains('movie-grid-preview') ? 4 : 10;
  container.setAttribute('aria-busy', 'true');
  container.innerHTML = `<span class="sr-only" role="status">${escapeHTML(label)}</span>${Array.from({ length: count }, (_, index) => `
    <article class="movie-card skeleton-card" aria-hidden="true" style="--card-index:${index}">
      <div class="movie-poster skeleton-block"></div>
      <div class="movie-info"><span class="skeleton-line skeleton-title"></span><span class="skeleton-line skeleton-meta"></span></div>
    </article>`).join('')}`;
}

export function showError(container, error, retry) {
  const message = error?.message || 'Something went wrong while loading movies.';
  container.removeAttribute('aria-busy');
  container.innerHTML = `<div class="error-state" role="alert"><strong>We hit a plot twist.</strong><span>${escapeHTML(message)}</span>${retry ? '<button class="button button-secondary" type="button">Try again</button>' : ''}</div>`;
  if (retry) container.querySelector('button')?.addEventListener('click', retry, { once: true });
  showToast(error?.isRateLimit ? 'TMDB’s rate limit was reached. Please wait a moment and try again.' : message, {
    type: error?.isRateLimit ? 'warning' : 'error',
    title: error?.isRateLimit ? 'Too many requests' : 'Unable to load movies'
  });
}

export function showEmpty(container, title = 'No movies found', message = 'Try changing your search or filters.') {
  container.removeAttribute('aria-busy');
  container.innerHTML = `<div class="empty-state"><strong>${escapeHTML(title)}</strong><span>${escapeHTML(message)}</span></div>`;
}

export function createMovieCard(movie, genreMap = new Map(), { removable = false } = {}) {
  const title = movie.title || movie.name || 'Untitled';
  const year = (movie.release_date || movie.first_air_date || '').slice(0, 4) || 'TBA';
  const rating = Number(movie.vote_average || 0).toFixed(1);
  const genres = (movie.genre_ids || []).slice(0, 2).map(id => genreMap.get(id)).filter(Boolean).join(' · ') || 'Movie';
  const poster = imageURL(movie.poster_path, 'w500');
  const posterMarkup = poster
    ? `<img src="${poster}" alt="Poster for ${escapeHTML(title)}" loading="lazy" width="500" height="750">`
    : `<div class="poster-placeholder"><span>🎬<br>${escapeHTML(title)}</span></div>`;

  return `<article class="movie-card" data-movie-id="${Number(movie.id)}" role="button" tabindex="0" aria-label="View details for ${escapeHTML(title)}">
    <div class="movie-poster">${posterMarkup}<span class="movie-rating"><span>★</span> ${rating}</span>${removable ? `<button class="movie-remove" type="button" data-watchlist-remove="${Number(movie.id)}" aria-label="Remove ${escapeHTML(title)} from watchlist" title="Remove from watchlist">×</button>` : ''}<div class="movie-overlay"><span>View details</span></div></div>
    <div class="movie-info"><h3 title="${escapeHTML(title)}">${escapeHTML(title)}</h3><p class="movie-meta"><span>${escapeHTML(year)}</span><span class="dot"></span><span>${escapeHTML(genres)}</span></p></div>
  </article>`;
}

export function renderMovies(container, movies, genreMap = new Map(), limit, options = {}) {
  const visible = typeof limit === 'number' ? movies.slice(0, limit) : movies;
  if (!visible.length) return showEmpty(container);
  container.removeAttribute('aria-busy');
  container.innerHTML = visible.map((movie, index) => createMovieCard(movie, genreMap, options).replace('class="movie-card"', `class="movie-card movie-card-enter" style="--card-index:${index}"`)).join('');
}

export function makeGenreMap(genres) {
  return new Map(genres.map(genre => [genre.id, genre.name]));
}

export function renderSearchSuggestions(container, movies, activeIndex = -1) {
  if (!movies.length) {
    container.replaceChildren();
    container.hidden = true;
    return;
  }

  container.innerHTML = movies.map((movie, index) => {
    const title = movie.title || 'Untitled';
    const year = (movie.release_date || '').slice(0, 4) || 'TBA';
    const poster = imageURL(movie.poster_path, 'w92');
    const posterMarkup = poster
      ? `<img src="${poster}" alt="" width="46" height="69">`
      : '<span class="suggestion-poster-placeholder" aria-hidden="true">🎬</span>';
    return `<button id="search-suggestion-${index}" class="search-suggestion${index === activeIndex ? ' active' : ''}" type="button" role="option" aria-selected="${index === activeIndex}" data-suggestion-index="${index}">${posterMarkup}<span><strong>${escapeHTML(title)}</strong><small>${escapeHTML(year)}</small></span></button>`;
  }).join('');
  container.hidden = false;
}

export function renderSearchHistory(container, searches) {
  if (!searches.length) {
    container.replaceChildren();
    container.hidden = true;
    return;
  }

  container.innerHTML = `<span>Recent</span><div>${searches.map(search => `<button type="button" data-history-query="${escapeHTML(search)}"><span aria-hidden="true">↺</span>${escapeHTML(search)}</button>`).join('')}</div><button class="clear-history" type="button">Clear</button>`;
  container.hidden = false;
}

function initTheme() {
  const root = document.documentElement;
  const toggle = document.querySelector('.theme-toggle');
  let saved;
  try { saved = localStorage.getItem('cinepick-theme'); } catch { /* Storage may be unavailable in privacy mode. */ }
  const preferred = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  const apply = theme => {
    root.dataset.theme = theme;
    if (toggle) {
      toggle.querySelector('.theme-icon').textContent = theme === 'dark' ? '☀' : '☾';
      toggle.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
    }
  };
  apply(saved || preferred);
  toggle?.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('cinepick-theme', next); } catch { /* The theme still applies for this visit. */ }
    apply(next);
    showToast(`${next === 'dark' ? 'Dark' : 'Light'} mode is now active.`, { type: 'success', title: 'Theme updated', duration: 2600 });
  });
}

const toastIcons = { success: '✓', error: '!', warning: '⚠' };

export function showToast(message, { type = 'success', title, duration = 5000 } = {}) {
  let region = document.querySelector('.toast-region');
  if (!region) {
    region = document.createElement('div');
    region.className = 'toast-region';
    region.setAttribute('aria-label', 'Notifications');
    region.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
    document.body.append(region);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
  toast.innerHTML = `<span class="toast-icon" aria-hidden="true">${toastIcons[type] || 'i'}</span><div><strong>${escapeHTML(title || (type === 'success' ? 'Success' : type === 'warning' ? 'Heads up' : 'Something went wrong'))}</strong><p>${escapeHTML(message)}</p></div><button type="button" aria-label="Dismiss notification">×</button>`;
  region.append(toast);

  let timer;
  const dismiss = () => {
    clearTimeout(timer);
    toast.classList.add('toast-leaving');
    toast.addEventListener('animationend', () => toast.remove(), { once: true });
  };
  toast.querySelector('button').addEventListener('click', dismiss);
  requestAnimationFrame(() => toast.classList.add('toast-visible'));
  timer = window.setTimeout(dismiss, duration);
  return dismiss;
}

function initPageTransitions() {
  requestAnimationFrame(() => document.body.classList.add('page-ready'));
  window.addEventListener('pageshow', () => {
    document.body.classList.remove('page-exit');
    requestAnimationFrame(() => document.body.classList.add('page-ready'));
  });
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.target || link.hasAttribute('download')) return;
    const destination = new URL(link.href, window.location.href);
    if (destination.origin !== window.location.origin || destination.pathname === window.location.pathname && destination.hash) return;
    if (!destination.pathname.endsWith('.html') && destination.pathname !== '/') return;
    event.preventDefault();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      window.location.href = destination.href;
      return;
    }
    document.body.classList.add('page-exit');
    window.setTimeout(() => { window.location.href = destination.href; }, 180);
  });
}

function initNavigation() {
  const button = document.querySelector('.nav-toggle');
  const nav = document.querySelector('.primary-nav');
  const header = document.querySelector('.site-header');
  if (!nav || !header || !button) return;

  const page = document.body.dataset.page;
  const pageFiles = { home: 'index.html', trending: 'trending.html', search: 'search.html', recommend: 'recommend.html', watchlist: 'watchlist.html', about: 'about.html' };
  const currentFile = pageFiles[page] || window.location.pathname.split('/').pop() || 'index.html';
  nav.querySelectorAll('a').forEach(link => {
    const active = new URL(link.href, window.location.href).pathname.endsWith(currentFile);
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  const setMenu = open => {
    nav.classList.toggle('open', open);
    header.classList.toggle('menu-open', open);
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  };

  button?.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  nav?.addEventListener('click', event => {
    if (event.target.matches('a')) setMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.classList.contains('open')) {
      setMenu(false);
      button?.focus();
    }
  });
  document.addEventListener('click', event => {
    if (nav.classList.contains('open') && !header.contains(event.target)) setMenu(false);
  });
  window.matchMedia('(min-width: 769px)').addEventListener('change', event => {
    if (event.matches) setMenu(false);
  });

  const updateHeader = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  updateHeader();
  window.addEventListener('scroll', updateHeader, { passive: true });
}

async function initHomePreview() {
  const grid = document.querySelector('#home-trending');
  if (!grid) return;
  showLoading(grid, 'Finding what’s trending…');
  try {
    const [movies, genres] = await Promise.all([
      fetchJSON('/trending/movie/week?language=en-US'),
      getGenres()
    ]);
    renderMovies(grid, movies.results || [], makeGenreMap(genres), 4);
  } catch (error) {
    showError(grid, error, initHomePreview);
  }
}

initTheme();
initNavigation();
initPageTransitions();
initMovieModal();
document.addEventListener('cinepick:toast', event => showToast(event.detail.message, event.detail.options));
if (document.body.dataset.page === 'home') initHomePreview();
