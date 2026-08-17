import { fetchJSON, imageURL } from './api.js';

const WATCHLIST_KEY = 'cinepick-watchlist';
const FOCUSABLE = 'a[href], button:not([disabled]), iframe, [tabindex]:not([tabindex="-1"])';
let modal;
let content;
let lastTrigger;
let requestController;
let activeMovieId;

const escapeHTML = (value = '') => String(value).replace(/[&<>'"]/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
}[char]));

function readWatchlist() {
  try {
    const stored = JSON.parse(localStorage.getItem(WATCHLIST_KEY) || '[]');
    return Array.isArray(stored) ? stored : [];
  } catch { return []; }
}

function saveWatchlist(items) {
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent('cinepick:watchlist-changed', { detail: { items } }));
    return true;
  } catch { return false; }
}

function formatDate(value) {
  if (!value) return 'Release date TBA';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.valueOf()) ? value : new Intl.DateTimeFormat('en', {
    day: 'numeric', month: 'long', year: 'numeric'
  }).format(date);
}

function formatRuntime(minutes) {
  if (!minutes) return 'Runtime TBA';
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return `${hours ? `${hours}h ` : ''}${remainder ? `${remainder}m` : ''}`.trim();
}

function trailerFor(videos = []) {
  const youtube = videos.filter(video => video.site === 'YouTube' && video.key);
  return youtube.find(video => video.type === 'Trailer' && video.official) ||
    youtube.find(video => video.type === 'Trailer') || youtube[0];
}

function crewNames(crew, jobs) {
  return [...new Set(crew.filter(person => jobs.includes(person.job)).map(person => person.name))].slice(0, 3);
}

function similarCard(movie) {
  const title = movie.title || 'Untitled';
  const poster = imageURL(movie.poster_path, 'w342');
  return `<article class="modal-similar-card" data-movie-id="${Number(movie.id)}" role="button" tabindex="0" aria-label="View details for ${escapeHTML(title)}">
    <div class="modal-similar-poster">${poster
      ? `<img src="${poster}" alt="" loading="lazy" width="342" height="513">`
      : '<span aria-hidden="true">🎬</span>'}</div>
    <strong title="${escapeHTML(title)}">${escapeHTML(title)}</strong>
    <span>${escapeHTML((movie.release_date || '').slice(0, 4) || 'TBA')} · ★ ${Number(movie.vote_average || 0).toFixed(1)}</span>
  </article>`;
}

function setWatchlistButton(button, movie) {
  const inWatchlist = readWatchlist().some(item => Number(item.id) === Number(movie.id));
  button.classList.toggle('button-secondary', inWatchlist);
  button.classList.toggle('button-primary', !inWatchlist);
  button.setAttribute('aria-pressed', String(inWatchlist));
  button.innerHTML = inWatchlist ? '<span aria-hidden="true">✓</span> In Watchlist' : '<span aria-hidden="true">＋</span> Add to Watchlist';
}

function renderDetails(movie) {
  const title = movie.title || 'Untitled';
  const poster = imageURL(movie.poster_path, 'w500');
  const cast = (movie.credits?.cast || []).slice(0, 10);
  const crew = movie.credits?.crew || [];
  const directors = crewNames(crew, ['Director']);
  const writers = crewNames(crew, ['Writer', 'Screenplay', 'Story']);
  const trailer = trailerFor(movie.videos?.results || []);
  const similar = (movie.similar?.results || []).filter(item => item.id !== movie.id).slice(0, 12);
  const rating = Math.max(0, Math.min(10, Number(movie.vote_average || 0)));

  content.innerHTML = `<div class="modal-detail-layout">
    <aside class="modal-poster">${poster
      ? `<img src="${poster}" alt="Poster for ${escapeHTML(title)}" width="500" height="750">`
      : `<div class="poster-placeholder"><span>🎬<br>${escapeHTML(title)}</span></div>`}
    </aside>
    <div class="modal-summary">
      <p class="eyebrow">Movie details</p>
      <h2 id="movie-modal-title">${escapeHTML(title)}</h2>
      <div class="modal-facts"><span>${escapeHTML(formatDate(movie.release_date))}</span><span aria-hidden="true">•</span><span>${escapeHTML(formatRuntime(movie.runtime))}</span></div>
      <div class="modal-genres">${(movie.genres || []).length ? movie.genres.map(genre => `<span>${escapeHTML(genre.name)}</span>`).join('') : '<span>Genre unavailable</span>'}</div>
      <div class="modal-rating" aria-label="TMDB rating ${rating.toFixed(1)} out of 10">
        <span class="rating-stars" aria-hidden="true"><span>★★★★★</span><span style="width:${rating * 10}%">★★★★★</span></span>
        <strong>${rating.toFixed(1)}</strong><small>/ 10 TMDB</small>
      </div>
      <p class="modal-overview">${escapeHTML(movie.overview || 'No overview is available for this movie.')}</p>
      <button class="button button-primary modal-watchlist" type="button"></button>
    </div>
  </div>
  <section class="modal-section" aria-labelledby="modal-trailer-heading">
    <h3 id="modal-trailer-heading">Trailer</h3>
    ${trailer
      ? `<div class="modal-video"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(trailer.key)}" title="${escapeHTML(title)} trailer" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>`
      : '<p class="modal-unavailable">No trailer is currently available.</p>'}
  </section>
  <section class="modal-section" aria-labelledby="modal-cast-heading">
    <h3 id="modal-cast-heading">Cast</h3>
    ${cast.length ? `<div class="modal-cast-list">${cast.map(person => {
      const photo = imageURL(person.profile_path, 'w185');
      return `<article>${photo ? `<img src="${photo}" alt="" loading="lazy" width="92" height="138">` : '<span class="cast-placeholder" aria-hidden="true">●</span>'}<strong>${escapeHTML(person.name)}</strong><small>${escapeHTML(person.character || 'Role unavailable')}</small></article>`;
    }).join('')}</div>` : '<p class="modal-unavailable">Cast information is unavailable.</p>'}
  </section>
  <section class="modal-section modal-crew" aria-labelledby="modal-crew-heading">
    <h3 id="modal-crew-heading">Crew highlights</h3>
    <dl><div><dt>Director</dt><dd>${escapeHTML(directors.join(', ') || 'Unavailable')}</dd></div><div><dt>Writer</dt><dd>${escapeHTML(writers.join(', ') || 'Unavailable')}</dd></div></dl>
  </section>
  <section class="modal-section" aria-labelledby="modal-similar-heading">
    <div class="modal-section-heading"><h3 id="modal-similar-heading">Similar Movies</h3>${similar.length > 1 ? '<div><button class="modal-carousel-button" type="button" data-carousel-direction="-1" aria-label="Scroll similar movies left">‹</button><button class="modal-carousel-button" type="button" data-carousel-direction="1" aria-label="Scroll similar movies right">›</button></div>' : ''}</div>
    ${similar.length ? `<div class="modal-similar-carousel">${similar.map(similarCard).join('')}</div>` : '<p class="modal-unavailable">No similar movies were found.</p>'}
  </section>`;

  const watchlistButton = content.querySelector('.modal-watchlist');
  setWatchlistButton(watchlistButton, movie);
  watchlistButton.addEventListener('click', () => {
    const items = readWatchlist();
    const index = items.findIndex(item => Number(item.id) === Number(movie.id));
    const added = index === -1;
    if (added) items.push({
      id: movie.id,
      title,
      poster_path: movie.poster_path || null,
      release_date: movie.release_date || '',
      vote_average: Number(movie.vote_average || 0),
      genre_ids: (movie.genres || []).map(genre => genre.id),
      added_at: new Date().toISOString()
    });
    else items.splice(index, 1);
    if (saveWatchlist(items)) {
      setWatchlistButton(watchlistButton, movie);
      document.dispatchEvent(new CustomEvent('cinepick:toast', { detail: {
        message: added ? `${title} was added to your watchlist.` : `${title} was removed from your watchlist.`,
        options: { type: 'success', title: added ? 'Added to watchlist' : 'Removed from watchlist', duration: 3000 }
      }}));
    } else {
      document.dispatchEvent(new CustomEvent('cinepick:toast', { detail: {
        message: 'Your browser did not allow the watchlist to be saved.',
        options: { type: 'error', title: 'Watchlist unavailable' }
      }}));
    }
  });
}

function createModal() {
  modal = document.createElement('div');
  modal.className = 'movie-modal';
  modal.hidden = true;
  modal.innerHTML = `<div class="movie-modal-backdrop" data-modal-close></div>
    <div class="movie-modal-dialog" role="dialog" aria-modal="true" aria-label="Movie details" tabindex="-1">
      <button class="movie-modal-close" type="button" data-modal-close aria-label="Close movie details">×</button>
      <div class="movie-modal-content"></div>
    </div>`;
  document.body.append(modal);
  content = modal.querySelector('.movie-modal-content');

  modal.addEventListener('click', event => {
    if (event.target.closest('[data-modal-close]')) return closeMovieModal();
    const carouselButton = event.target.closest('[data-carousel-direction]');
    if (carouselButton) {
      const carousel = content.querySelector('.modal-similar-carousel');
      carousel?.scrollBy({ left: Number(carouselButton.dataset.carouselDirection) * carousel.clientWidth * .8, behavior: 'smooth' });
    }
  });
  modal.addEventListener('keydown', event => {
    if (event.key === 'Escape') return closeMovieModal();
    if (event.key !== 'Tab') return;
    const focusable = [...modal.querySelectorAll(FOCUSABLE)].filter(element => !element.closest('[hidden]'));
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  });
}

export async function openMovieModal(movieId, trigger) {
  if (!movieId) return;
  const wasClosed = !modal || modal.hidden;
  if (!modal) createModal();
  if (wasClosed) lastTrigger = trigger || document.activeElement;
  activeMovieId = Number(movieId);
  requestController?.abort();
  requestController = new AbortController();
  modal.hidden = false;
  document.body.classList.add('modal-open');
  content.innerHTML = '<div class="modal-loading" role="status"><span class="spinner" aria-hidden="true"></span><strong>Loading movie details…</strong></div>';
  modal.querySelector('.movie-modal-dialog').scrollTop = 0;
  modal.querySelector('.movie-modal-close').focus();

  try {
    const movie = await fetchJSON(`/movie/${encodeURIComponent(movieId)}?language=en-US&append_to_response=videos,credits,similar`, { signal: requestController.signal });
    if (activeMovieId === Number(movieId)) renderDetails(movie);
  } catch (error) {
    if (error.name === 'AbortError' || activeMovieId !== Number(movieId)) return;
    content.innerHTML = `<div class="modal-error" role="alert"><strong>We couldn’t load these details.</strong><p>${escapeHTML(error.message || 'Please try again.')}</p><button class="button button-secondary" type="button" data-modal-retry>Try again</button></div>`;
    content.querySelector('[data-modal-retry]')?.addEventListener('click', () => openMovieModal(movieId, lastTrigger), { once: true });
  }
}

export function closeMovieModal() {
  if (!modal || modal.hidden) return;
  requestController?.abort();
  activeMovieId = undefined;
  modal.hidden = true;
  document.body.classList.remove('modal-open');
  content.replaceChildren();
  if (lastTrigger?.isConnected) lastTrigger.focus();
}

export function initMovieModal() {
  document.addEventListener('click', event => {
    const card = event.target.closest('[data-movie-id]');
    if (!card || event.target.closest('a, button')) return;
    event.preventDefault();
    openMovieModal(card.dataset.movieId, card);
  });
  document.addEventListener('keydown', event => {
    const card = event.target.closest('[data-movie-id]');
    if (!card || event.target.closest('a, button') || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    openMovieModal(card.dataset.movieId, card);
  });
}
