import { fetchJSON, getGenres } from './api.js';
import { showLoading, showError, renderMovies, makeGenreMap } from './ui.js';

const collections = [
  { id: 'trending-grid', endpoint: '/trending/movie/week?language=en-US', label: 'trending movies' },
  { id: 'top-rated-grid', endpoint: '/movie/top_rated?language=en-US&page=1', label: 'top-rated movies' },
  { id: 'popular-grid', endpoint: '/movie/popular?language=en-US&page=1', label: 'popular movies' },
  {
    id: 'new-releases-grid',
    endpoint: () => {
      const today = new Date();
      const past = new Date(today);
      past.setDate(today.getDate() - 90);
      const date = value => value.toISOString().slice(0, 10);
      return `/discover/movie?language=en-US&sort_by=primary_release_date.desc&primary_release_date.gte=${date(past)}&primary_release_date.lte=${date(today)}&vote_count.gte=20`;
    },
    label: 'new releases'
  }
];

async function loadCollection(collection, genreMap) {
  const grid = document.getElementById(collection.id);
  showLoading(grid, `Loading ${collection.label}…`);
  try {
    const endpoint = typeof collection.endpoint === 'function' ? collection.endpoint() : collection.endpoint;
    const data = await fetchJSON(endpoint);
    renderMovies(grid, data.results || [], genreMap, 10);
  } catch (error) {
    showError(grid, error, () => loadCollection(collection, genreMap));
  }
}

async function initTrending() {
  collections.forEach(collection => showLoading(document.getElementById(collection.id)));
  let genreMap = new Map();
  try { genreMap = makeGenreMap(await getGenres()); } catch { /* Cards still render without genre names. */ }
  await Promise.all(collections.map(collection => loadCollection(collection, genreMap)));
}

document.querySelector('.tab-bar')?.addEventListener('click', event => {
  const tab = event.target.closest('.tab');
  if (!tab) return;
  document.querySelectorAll('.tab').forEach(item => {
    const selected = item === tab;
    item.classList.toggle('active', selected);
    item.setAttribute('aria-selected', String(selected));
  });
  document.getElementById(tab.dataset.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

initTrending();
