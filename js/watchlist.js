import { getGenres } from './api.js';
import { makeGenreMap, renderMovies, showToast } from './ui.js';

const WATCHLIST_KEY = 'cinepick-watchlist';
const grid = document.querySelector('#watchlist-grid');
const sortSelect = document.querySelector('#watchlist-sort');
const clearButton = document.querySelector('#clear-watchlist');
const count = document.querySelector('#watchlist-count');
let genreMap = new Map();

function readWatchlist() {
  try {
    const items = JSON.parse(localStorage.getItem(WATCHLIST_KEY) || '[]');
    return Array.isArray(items) ? items.filter(item => item && Number.isFinite(Number(item.id))) : [];
  } catch {
    return [];
  }
}

function writeWatchlist(items) {
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(items));
    return true;
  } catch {
    showToast('Your browser did not allow the watchlist to be updated.', { type: 'error', title: 'Watchlist unavailable' });
    return false;
  }
}

function sorted(items) {
  const copy = [...items];
  if (sortSelect.value === 'rating') return copy.sort((a, b) => Number(b.vote_average || 0) - Number(a.vote_average || 0) || String(a.title).localeCompare(String(b.title)));
  if (sortSelect.value === 'release-date') return copy.sort((a, b) => String(b.release_date || '').localeCompare(String(a.release_date || '')) || String(a.title).localeCompare(String(b.title)));
  return copy.sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), undefined, { sensitivity: 'base' }));
}

function render() {
  const items = readWatchlist();
  count.textContent = `${items.length} ${items.length === 1 ? 'movie' : 'movies'}`;
  clearButton.disabled = items.length === 0;
  if (!items.length) {
    grid.innerHTML = `<div class="empty-state watchlist-empty"><span class="empty-icon" aria-hidden="true">＋</span><strong>Your watchlist is empty</strong><span>Add movies from any movie details window, then they’ll appear here.</span><a class="button button-primary" href="trending.html">Browse trending movies</a></div>`;
    return;
  }
  renderMovies(grid, sorted(items), genreMap, undefined, { removable: true });
}

grid.addEventListener('click', event => {
  const button = event.target.closest('[data-watchlist-remove]');
  if (!button) return;
  const id = Number(button.dataset.watchlistRemove);
  const items = readWatchlist();
  const movie = items.find(item => Number(item.id) === id);
  if (!writeWatchlist(items.filter(item => Number(item.id) !== id))) return;
  render();
  showToast(`${movie?.title || 'Movie'} was removed from your watchlist.`, { title: 'Removed from watchlist', duration: 3000 });
});

sortSelect.addEventListener('change', render);

clearButton.addEventListener('click', () => {
  const items = readWatchlist();
  if (!items.length || !window.confirm(`Remove all ${items.length} movies from your watchlist?`)) return;
  if (!writeWatchlist([])) return;
  render();
  showToast('All saved movies were removed.', { title: 'Watchlist cleared' });
});

window.addEventListener('cinepick:watchlist-changed', render);
window.addEventListener('storage', event => {
  if (event.key === WATCHLIST_KEY) render();
});

render();
getGenres().then(genres => {
  genreMap = makeGenreMap(genres);
  render();
}).catch(() => { /* Saved movies still render when genre metadata is offline. */ });
