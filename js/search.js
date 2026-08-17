import { fetchJSON, getGenres, buildEndpoint } from './api.js';
import {
  showLoading, showError, renderMovies, makeGenreMap,
  renderSearchSuggestions, renderSearchHistory, showToast
} from './ui.js';

const HISTORY_KEY = 'cinepick-search-history';
const form = document.getElementById('search-form');
const input = document.getElementById('search-input');
const suggestions = document.getElementById('search-suggestions');
const historyContainer = document.getElementById('search-history');
const genreToggle = document.getElementById('genre-toggle');
const genreOptions = document.getElementById('genre-options');
const genreSummary = document.getElementById('genre-summary');
const yearMin = document.getElementById('year-min');
const yearMax = document.getElementById('year-max');
const yearOutput = document.getElementById('year-output');
const ratingInput = document.getElementById('rating-filter');
const ratingOutput = document.getElementById('rating-output');
const languageSelect = document.getElementById('language-filter');
const adultInput = document.getElementById('adult-filter');
const resultsGrid = document.getElementById('search-results');
const loadMoreButton = document.getElementById('load-more');
let genreMap = new Map();
let currentPage = 1;
let totalPages = 1;
let accumulatedMovies = [];
let suggestionMovies = [];
let activeSuggestion = -1;
let suggestionTimer;
let suggestionController;
let searchController;

function selectedGenres() {
  return [...genreOptions.querySelectorAll('input:checked')].map(control => Number(control.value));
}

function filterState() {
  return {
    genres: selectedGenres(),
    yearStart: Number(yearMin.value),
    yearEnd: Number(yearMax.value),
    rating: Number(ratingInput.value),
    language: languageSelect.value,
    includeAdult: adultInput.checked
  };
}

function hasActiveFilters() {
  const filters = filterState();
  return filters.genres.length || filters.yearStart > Number(yearMin.min) || filters.yearEnd < Number(yearMax.max) || filters.rating || filters.language || filters.includeAdult;
}

export function buildSearchQuery(page = 1) {
  const query = input.value.trim();
  const filters = filterState();
  const common = { language: 'en-US', page, include_adult: filters.includeAdult };
  if (query) return buildEndpoint('/search/movie', { ...common, query });
  return buildEndpoint('/discover/movie', {
    ...common,
    sort_by: 'popularity.desc',
    with_genres: filters.genres.join(','),
    with_original_language: filters.language,
    'primary_release_date.gte': filters.yearStart > Number(yearMin.min) ? `${filters.yearStart}-01-01` : '',
    'primary_release_date.lte': filters.yearEnd < Number(yearMax.max) ? `${filters.yearEnd}-12-31` : '',
    'vote_average.gte': filters.rating,
    'vote_count.gte': filters.rating > 0 ? 50 : ''
  });
}

function applyClientFilters(movies) {
  const filters = filterState();
  const yearIsFiltered = filters.yearStart > Number(yearMin.min) || filters.yearEnd < Number(yearMax.max);
  return movies.filter(movie => {
    const releaseYear = Number((movie.release_date || '').slice(0, 4));
    const matchesGenres = !filters.genres.length || filters.genres.every(id => movie.genre_ids?.includes(id));
    const matchesYear = !yearIsFiltered || releaseYear >= filters.yearStart && releaseYear <= filters.yearEnd;
    return matchesGenres && matchesYear &&
      (!filters.rating || movie.vote_average >= filters.rating) &&
      (!filters.language || movie.original_language === filters.language) &&
      (filters.includeAdult || !movie.adult);
  });
}

function getHistory() {
  try {
    const value = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(value) ? value.filter(item => typeof item === 'string').slice(0, 10) : [];
  } catch { return []; }
}

function displayHistory() { renderSearchHistory(historyContainer, getHistory()); }

function saveSearch(query) {
  if (!query) return;
  const history = getHistory().filter(item => item.toLocaleLowerCase() !== query.toLocaleLowerCase());
  history.unshift(query);
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, 10))); } catch { /* Search still works when storage is unavailable. */ }
  displayHistory();
}

function closeSuggestions() {
  clearTimeout(suggestionTimer);
  suggestionController?.abort();
  suggestionMovies = [];
  activeSuggestion = -1;
  renderSearchSuggestions(suggestions, []);
  input.setAttribute('aria-expanded', 'false');
  input.removeAttribute('aria-activedescendant');
}

function paintSuggestions() {
  renderSearchSuggestions(suggestions, suggestionMovies, activeSuggestion);
  input.setAttribute('aria-expanded', String(suggestionMovies.length > 0));
  if (activeSuggestion >= 0) input.setAttribute('aria-activedescendant', `search-suggestion-${activeSuggestion}`);
  else input.removeAttribute('aria-activedescendant');
}

async function fetchSuggestions() {
  const query = input.value.trim();
  if (query.length < 2) return closeSuggestions();
  suggestionController?.abort();
  suggestionController = new AbortController();
  try {
    const data = await fetchJSON(buildEndpoint('/search/movie', {
      query, language: 'en-US', page: 1, include_adult: adultInput.checked
    }), { signal: suggestionController.signal });
    if (query !== input.value.trim()) return;
    suggestionMovies = (data.results || []).slice(0, 6);
    activeSuggestion = -1;
    paintSuggestions();
  } catch (error) {
    if (error.name !== 'AbortError') closeSuggestions();
  }
}

function chooseSuggestion(index) {
  const movie = suggestionMovies[index];
  if (!movie) return;
  input.value = movie.title || '';
  closeSuggestions();
  saveSearch(input.value.trim());
  runSearch();
}

function updateGenreSummary() {
  const names = [...genreOptions.querySelectorAll('input:checked + label')].map(label => label.textContent);
  genreSummary.textContent = names.length === 0 ? 'All genres' : names.length <= 2 ? names.join(', ') : `${names.length} genres selected`;
}

function updateRangeDisplays(event) {
  if (Number(yearMin.value) > Number(yearMax.value)) {
    if (event?.target === yearMin) yearMin.value = yearMax.value;
    else yearMax.value = yearMin.value;
  }
  yearOutput.value = `${yearMin.value}–${yearMax.value}`;
  ratingOutput.value = Number(ratingInput.value) ? `${Number(ratingInput.value).toFixed(1)}+` : 'Any';
  const span = Number(yearMax.max) - Number(yearMin.min);
  const range = yearMin.closest('.dual-range');
  range.style.setProperty('--range-start', `${(Number(yearMin.value) - Number(yearMin.min)) / span * 100}%`);
  range.style.setProperty('--range-end', `${(Number(yearMax.value) - Number(yearMin.min)) / span * 100}%`);
}

async function runSearch({ page = 1, append = false } = {}) {
  currentPage = page;
  closeSuggestions();
  searchController?.abort();
  searchController = new AbortController();
  if (!append) showLoading(resultsGrid, 'Searching the catalogue…');
  loadMoreButton.hidden = true;
  try {
    const data = await fetchJSON(buildSearchQuery(page), { signal: searchController.signal });
    const filtered = applyClientFilters(data.results || []);
    accumulatedMovies = append ? [...accumulatedMovies, ...filtered] : filtered;
    totalPages = Math.min(data.total_pages || 1, 500);
    renderMovies(resultsGrid, accumulatedMovies, genreMap);
    const query = input.value.trim();
    document.getElementById('results-title').textContent = query ? `Results for “${query}”` : 'Popular movies';
    document.getElementById('results-eyebrow').textContent = query || hasActiveFilters() ? 'Your results' : 'Discover';
    document.getElementById('result-count').textContent = query && hasActiveFilters()
      ? `${accumulatedMovies.length.toLocaleString()} matching titles shown`
      : `${data.total_results?.toLocaleString() || 0} titles`;
    loadMoreButton.hidden = currentPage >= totalPages;
  } catch (error) {
    if (error.name === 'AbortError') return;
    if (!append) showError(resultsGrid, error, () => runSearch());
    else showToast(error?.isRateLimit ? 'Please wait a moment before loading more titles.' : error.message, { type: error?.isRateLimit ? 'warning' : 'error' });
  }
}

async function initSearch() {
  const currentYear = new Date().getFullYear();
  yearMin.max = String(currentYear);
  yearMax.max = String(currentYear);
  yearMax.value = String(currentYear);
  updateRangeDisplays();
  displayHistory();
  try {
    const genres = await getGenres();
    genreMap = makeGenreMap(genres);
    genreOptions.innerHTML = genres.map(genre => `<div class="genre-check"><input id="search-genre-${genre.id}" type="checkbox" value="${genre.id}"><label for="search-genre-${genre.id}">${genre.name}</label></div>`).join('');
  } catch { /* Search remains usable if genres fail to load. */ }
  await runSearch();
}

form.addEventListener('submit', event => {
  event.preventDefault();
  saveSearch(input.value.trim());
  runSearch();
});
input.addEventListener('input', () => {
  clearTimeout(suggestionTimer);
  suggestionTimer = window.setTimeout(fetchSuggestions, 280);
});
input.addEventListener('keydown', event => {
  if (!suggestionMovies.length) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    activeSuggestion = (activeSuggestion + direction + suggestionMovies.length) % suggestionMovies.length;
    paintSuggestions();
    suggestions.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
  } else if (event.key === 'Enter' && activeSuggestion >= 0) {
    event.preventDefault();
    chooseSuggestion(activeSuggestion);
  } else if (event.key === 'Escape') closeSuggestions();
});
suggestions.addEventListener('mousedown', event => event.preventDefault());
suggestions.addEventListener('click', event => {
  const option = event.target.closest('[data-suggestion-index]');
  if (option) chooseSuggestion(Number(option.dataset.suggestionIndex));
});
historyContainer.addEventListener('click', event => {
  const historyButton = event.target.closest('[data-history-query]');
  if (historyButton) {
    input.value = historyButton.dataset.historyQuery;
    runSearch();
    input.focus();
  } else if (event.target.closest('.clear-history')) {
    try { localStorage.removeItem(HISTORY_KEY); } catch { /* Ignore unavailable storage. */ }
    displayHistory();
  }
});
genreToggle.addEventListener('click', () => {
  const opening = genreOptions.hidden;
  genreOptions.hidden = !opening;
  genreToggle.setAttribute('aria-expanded', String(opening));
});
genreOptions.addEventListener('change', () => {
  updateGenreSummary();
  runSearch();
});
[yearMin, yearMax, ratingInput].forEach(control => control.addEventListener('input', updateRangeDisplays));
[yearMin, yearMax, ratingInput, languageSelect, adultInput].forEach(control => control.addEventListener('change', () => runSearch()));
document.addEventListener('click', event => {
  if (!event.target.closest('.search-combobox')) closeSuggestions();
  if (!event.target.closest('.genre-filter')) {
    genreOptions.hidden = true;
    genreToggle.setAttribute('aria-expanded', 'false');
  }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !genreOptions.hidden) {
    genreOptions.hidden = true;
    genreToggle.setAttribute('aria-expanded', 'false');
    genreToggle.focus();
  }
});
document.getElementById('clear-filters').addEventListener('click', () => {
  form.reset();
  yearMax.value = yearMax.max;
  updateRangeDisplays();
  updateGenreSummary();
  runSearch();
  input.focus();
  showToast('Search filters have been reset.', { type: 'success', title: 'Filters cleared', duration: 2600 });
});
loadMoreButton.addEventListener('click', () => runSearch({ page: currentPage + 1, append: true }));

initSearch();
