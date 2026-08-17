import { fetchJSON, getGenres, buildEndpoint } from './api.js';
import { showLoading, showError, renderMovies, makeGenreMap, showToast } from './ui.js';

const form = document.getElementById('recommend-form');
const options = document.getElementById('genre-options');
const resultsSection = document.getElementById('recommend-results-section');
const resultsGrid = document.getElementById('recommend-results');
const hint = document.getElementById('selection-hint');
const reason = document.querySelector('#recommendation-reason p');
let genres = [];
let genreMap = new Map();
let lastEndpoint = '';

function selectedGenres() {
  return [...options.querySelectorAll('input:checked')].map(input => ({ id: Number(input.value), name: input.dataset.name }));
}

function updateHint() {
  const selected = selectedGenres();
  hint.textContent = selected.length ? `${selected.length} genre${selected.length === 1 ? '' : 's'} selected.` : 'Choose at least one genre to begin.';
}

async function generateRecommendations(refresh = false) {
  const selected = selectedGenres();
  if (!selected.length) {
    hint.textContent = 'Please choose at least one genre first.';
    options.querySelector('input')?.focus();
    showToast('Select at least one genre to generate recommendations.', { type: 'warning', title: 'Choose a genre' });
    return;
  }

  resultsSection.hidden = false;
  resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  showLoading(resultsGrid, 'Curating your recommendations…');
  const page = refresh ? Math.floor(Math.random() * 5) + 1 : 1;
  lastEndpoint = buildEndpoint('/discover/movie', {
    language: 'en-US', include_adult: false, sort_by: 'vote_average.desc',
    with_genres: selected.map(genre => genre.id).join('|'),
    'vote_count.gte': 250, 'vote_average.gte': 6.2, page
  });

  try {
    const data = await fetchJSON(lastEndpoint);
    const pool = [...(data.results || [])].sort(() => Math.random() - .5);
    renderMovies(resultsGrid, pool, genreMap, 10);
    const names = selected.map(genre => genre.name);
    const joined = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
    reason.textContent = `These well-reviewed picks match your interest in ${joined}. We prioritised established audience favourites and added a little variety so there’s still something unexpected.`;
    showToast(refresh ? 'Your recommendations have been refreshed.' : 'Your personalised picks are ready.', { type: 'success', title: refresh ? 'Fresh picks' : 'Recommendations ready', duration: 3200 });
  } catch (error) {
    showError(resultsGrid, error, () => generateRecommendations(refresh));
  }
}

async function initRecommendations() {
  try {
    genres = await getGenres();
    genreMap = makeGenreMap(genres);
    options.innerHTML = genres.map(genre => `<div class="genre-option"><input id="genre-${genre.id}" type="checkbox" value="${genre.id}" data-name="${genre.name}"><label for="genre-${genre.id}">${genre.name}</label></div>`).join('');
  } catch (error) {
    showError(options, error, initRecommendations);
  }
}

options.addEventListener('change', updateHint);
form.addEventListener('submit', event => { event.preventDefault(); generateRecommendations(); });
document.getElementById('shuffle-button').addEventListener('click', () => generateRecommendations(true));

initRecommendations();
