export const BASE_URL = 'https://api.themoviedb.org/3';
export const API_KEY = 'b77b23b193e5b6469b8830650197396f';
export const IMAGE_BASE_URL = 'https://image.tmdb.org/t/p/';

export class APIError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'APIError';
    this.status = status;
    this.isRateLimit = status === 429;
  }
}

/** Fetch a TMDB endpoint and automatically attach the v3 API key. */
export async function fetchJSON(endpoint, options = {}) {
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = new URL(`${BASE_URL}${path}`);
  url.searchParams.set('api_key', API_KEY);

  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: options.signal
  });

  if (!response.ok) {
    let message = `TMDB request failed (${response.status})`;
    try {
      const error = await response.json();
      if (error.status_message) message = error.status_message;
    } catch { /* Keep the useful HTTP fallback message. */ }
    throw new APIError(message, response.status);
  }

  return response.json();
}

export function imageURL(path, size = 'w500') {
  return path ? `${IMAGE_BASE_URL}${size}${path}` : '';
}

export function buildEndpoint(path, params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) search.set(key, value);
  });
  const query = search.toString();
  return `${path}${query ? `?${query}` : ''}`;
}

export async function getGenres() {
  const data = await fetchJSON('/genre/movie/list?language=en');
  return data.genres || [];
}
