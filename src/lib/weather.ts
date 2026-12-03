// Today's weather from Open-Meteo (free, no key, no account). Only rounded
// coordinates are sent. Results are cached on the phone for an hour.
import type { Climate } from './dressMe';
import { seasonFor } from './dressMe';
import { localDate } from './wears';

export interface Place {
  name: string;
  lat: number;
  lon: number;
}

export interface Weather extends Climate {
  /** WMO weather code for the day. */
  code: number;
  /** Temperature now, °C. */
  now?: number;
  date: string;
}

const PLACE_KEY = 'wardrove.place';
const CACHE_KEY = 'wardrove.weather';
const HOUR = 3600_000;

export function loadPlace(): Place | undefined {
  try {
    const p = JSON.parse(localStorage.getItem(PLACE_KEY) ?? 'null') as Place | null;
    return p && typeof p.lat === 'number' && typeof p.lon === 'number' ? p : undefined;
  } catch {
    return undefined;
  }
}

export function savePlace(p: Place | undefined) {
  try {
    if (p) localStorage.setItem(PLACE_KEY, JSON.stringify(p));
    else localStorage.removeItem(PLACE_KEY);
    localStorage.removeItem(CACHE_KEY);
  } catch {
    /* private mode: asked again next time */
  }
}

const round = (n: number) => Math.round(n * 100) / 100; // ~1 km: enough for weather, not an address

/** The phone's location (asks for permission). */
export function locate(): Promise<Place> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not available on this device.'));
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ name: 'Current location', lat: round(pos.coords.latitude), lon: round(pos.coords.longitude) }),
      (e) =>
        reject(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? 'Location was blocked. Type your city instead.'
              : 'Could not find your location. Type your city instead.',
          ),
        ),
      { maximumAge: 6 * HOUR, timeout: 15000 },
    );
  });
}

/** Cities matching a name. */
export async function searchPlaces(name: string): Promise<Place[]> {
  const r = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&format=json&name=${encodeURIComponent(name)}`,
  );
  if (!r.ok) throw new Error('Could not search for the city.');
  const data = (await r.json()) as {
    results?: { name: string; latitude: number; longitude: number; admin1?: string; country?: string }[];
  };
  return (data.results ?? []).map((x) => ({
    name: [x.name, x.admin1 && x.admin1 !== x.name ? x.admin1 : '', x.country].filter(Boolean).join(', '),
    lat: round(x.latitude),
    lon: round(x.longitude),
  }));
}

/** Today's forecast for a place (cached for an hour). */
export async function getWeather(p: Place): Promise<Weather> {
  const today = localDate();
  const key = `${p.lat},${p.lon}`;
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as { key: string; at: number; w: Weather } | null;
    if (c && c.key === key && c.w.date === today && Date.now() - c.at < HOUR) return c.w;
  } catch {
    /* ignore */
  }
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}` +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code' +
    '&current=temperature_2m&timezone=auto&forecast_days=1';
  const r = await fetch(url);
  if (!r.ok) throw new Error('Could not load the weather.');
  const d = (await r.json()) as {
    daily: {
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max: (number | null)[];
      weather_code: number[];
    };
    current?: { temperature_2m: number };
  };
  const w: Weather = {
    date: today,
    high: d.daily.temperature_2m_max[0],
    low: d.daily.temperature_2m_min[0],
    rain: d.daily.precipitation_probability_max[0] ?? 0,
    code: d.daily.weather_code[0],
    now: d.current?.temperature_2m,
    season: seasonFor(today, p.lat < 0),
  };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ key, at: Date.now(), w }));
  } catch {
    /* ignore */
  }
  return w;
}

/** A word and an emoji for a WMO weather code. */
export function describeWeather(code: number): { label: string; icon: string } {
  if (code === 0) return { label: 'Clear', icon: '☀️' };
  if (code <= 2) return { label: 'Partly cloudy', icon: '⛅' };
  if (code === 3) return { label: 'Cloudy', icon: '☁️' };
  if (code === 45 || code === 48) return { label: 'Fog', icon: '🌫️' };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', icon: '🌦️' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: 'Rain', icon: '🌧️' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: 'Snow', icon: '❄️' };
  if (code >= 95) return { label: 'Thunderstorms', icon: '⛈️' };
  return { label: 'Mixed', icon: '🌤️' };
}
