import { useEffect, useMemo, useState } from 'react';
import { dressMe, seasonFor, swapPiece, type DressOptions, type Suggestion } from '../lib/dressMe';
import {
  OCCASIONS,
  autoOutfitName,
  blankOutfit,
  newOutfitId,
  sortByLayer,
  suggestFromItems,
  type Item,
  type Occasion,
} from '../lib/types';
import {
  describeWeather,
  getWeather,
  loadPlace,
  locate,
  savePlace,
  searchPlaces,
  type Place,
  type Weather,
} from '../lib/weather';
import { ago, localDate, wearStats } from '../lib/wears';
import { app } from '../state/app';
import { ItemImage } from './ItemThumb';
import { Collage } from './Outfits';
import { TopBar } from './TopBar';
import { WornDiary } from './Worn';
import { LaundryCard } from './Laundry';
import { AskClaude } from './AskClaude';
import { go, useApp } from './hooks';
import { Icon } from './Icon';
import { useUndo } from './useUndo';

const OCCASION_KEY = 'wardrove.todayOccasion';
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function loadOccasion(): Occasion {
  try {
    const o = localStorage.getItem(OCCASION_KEY);
    return (OCCASIONS as readonly string[]).includes(o ?? '') ? (o as Occasion) : 'casual';
  } catch {
    return 'casual';
  }
}

/** Today: what to wear (weather + occasion + what you wore lately), then the wear diary. */
export function TodayPage() {
  const { wears, status } = useApp();
  return (
    <div className="page today-page">
      <TopBar
        section="today"
        subtitle={status === 'ready' ? `${new Set(wears.map((w) => w.date)).size} days logged` : 'Loading…'}
      />
      <DressMe />
      <AskClaude />
      <LaundryCard />
      <WornDiary />
    </div>
  );
}

function DressMe() {
  const { items, outfits, wears } = useApp();
  const today = localDate();
  const [place, setPlace] = useState<Place | undefined>(loadPlace);
  const [weather, setWeather] = useState<Weather>();
  const [weatherError, setWeatherError] = useState<string>();
  const [occasion, setOccasion] = useState<Occasion>(loadOccasion);
  const [seed, setSeed] = useState(1);
  const [shown, setShown] = useState<string[]>([]);
  const [locked, setLocked] = useState<string[]>([]);
  /** The main suggestion after swaps (null = the computed one). */
  const [edited, setEdited] = useState<Item[] | null>(null);
  const [pick, setPick] = useState(0);
  const [worn, setWorn] = useState(false);
  const { notify, bar } = useUndo();

  useEffect(() => {
    if (!place) return;
    let alive = true;
    getWeather(place).then(
      (w) => alive && (setWeather(w), setWeatherError(undefined)),
      (e) => alive && setWeatherError((e as Error).message),
    );
    return () => {
      alive = false;
    };
  }, [place]);

  const wear = useMemo(() => wearStats(wears), [wears]);
  const options: DressOptions = {
    items,
    outfits,
    wear,
    climate: weather,
    season: seasonFor(today, (place?.lat ?? 1) < 0),
    occasion,
    today,
    locked,
    seed,
    shown,
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const suggestions = useMemo(() => dressMe(options), [items, outfits, wear, weather, occasion, seed, locked, shown]);
  const main: Suggestion | undefined = suggestions[pick] ?? suggestions[0];
  const pieces = edited ?? main?.pieces ?? [];
  const others = suggestions.filter((s) => s !== main);

  const reset = () => {
    setEdited(null);
    setPick(0);
    setWorn(false);
  };
  const shuffle = () => {
    setShown((s) => [...new Set([...s, ...pieces.map((p) => p.id).filter((id) => !locked.includes(id))])].slice(-20));
    setSeed((n) => n + 1);
    reset();
  };
  const toggleLock = (id: string) => {
    // Locking keeps the current pieces on screen while the next shuffle works around them.
    setEdited(pieces);
    setLocked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  };
  const swap = (p: Item) => {
    const next = swapPiece(pieces, p, { ...options, shown: [...shown, p.id] });
    if (!next.length) {
      notify(`No other ${p.category === 'outerwear' ? 'layer' : p.category} goes with the rest`, () => undefined);
      return;
    }
    setEdited(sortByLayer([...pieces.filter((x) => x.id !== p.id), ...next]));
    setWorn(false);
  };
  const wearIt = async () => {
    const w = await app.logWear(pieces.map((p) => p.id));
    setWorn(true);
    if (w) notify('Logged as worn today', () => (void app.deleteWear(w.id), setWorn(false)));
  };
  const saveOutfit = async () => {
    const outfit = {
      ...blankOutfit(newOutfitId()),
      name: autoOutfitName(pieces),
      itemIds: pieces.map((p) => p.id),
      ...suggestFromItems(pieces),
    };
    await app.saveOutfit(outfit);
    notify('Saved to your outfits', () => void app.deleteOutfit(outfit));
  };

  const activeCount = items.filter((i) => i.status === 'active').length;
  const awayCount = items.filter((i) => i.status === 'active' && i.laundry).length;

  return (
    <section className="card dress-me" aria-label="What to wear today">
      <WeatherBar
        place={place}
        weather={weather}
        error={weatherError}
        onPlace={(p) => {
          savePlace(p);
          setPlace(p);
          setWeather(undefined);
          reset();
        }}
      />

      <div className="chip-scroll occasion-chips" role="radiogroup" aria-label="Occasion">
        {OCCASIONS.map((o) => (
          <button
            key={o}
            role="radio"
            aria-checked={occasion === o}
            className={`chip ${occasion === o ? 'on' : ''}`}
            onClick={() => {
              setOccasion(o);
              try {
                localStorage.setItem(OCCASION_KEY, o);
              } catch {
                /* ignore */
              }
              reset();
            }}
          >
            {cap(o)}
          </button>
        ))}
      </div>

      {!pieces.length ? (
        <p className="hint-block">
          {activeCount < 3
            ? 'Add a few more clothes (a top, bottoms and shoes) to get suggestions.'
            : `Nothing in your wardrobe fits “${occasion}” for this weather. Try another occasion.`}
        </p>
      ) : (
        <>
          <ul className="dress-pieces" aria-label="Suggested outfit">
            {pieces.map((p) => {
              const isLocked = locked.includes(p.id);
              const last = wear.get(p.id)?.last;
              return (
                <li key={p.id} className={`dress-piece ${isLocked ? 'locked' : ''}`}>
                  <button
                    className="dress-thumb"
                    aria-label={`Open ${p.name}`}
                    onClick={() => go(`/item/${encodeURIComponent(p.id)}`)}
                  >
                    <ItemImage item={p} />
                  </button>
                  <span className="dress-text">
                    <span className="dress-name">{p.name}</span>
                    <span className="sub">{last ? `Worn ${ago(last)}` : p.subcategory || p.category}</span>
                  </span>
                  <button
                    className={`icon-btn ${isLocked ? 'on' : ''}`}
                    aria-label={isLocked ? `Unlock ${p.name}` : `Keep ${p.name}`}
                    aria-pressed={isLocked}
                    onClick={() => toggleLock(p.id)}
                  >
                    <Icon name={isLocked ? 'lock' : 'unlock'} size={18} />
                  </button>
                  <button
                    className="icon-btn"
                    aria-label={`Swap ${p.name}`}
                    onClick={() => swap(p)}
                    disabled={isLocked}
                  >
                    <Icon name="refresh" size={18} />
                  </button>
                </li>
              );
            })}
          </ul>
          {main && !edited && main.why.length > 0 && <p className="dress-why">{main.why.join(' · ')}</p>}
          <div className="dress-actions">
            <button className="btn" onClick={shuffle}>
              <Icon name="shuffle" /> Shuffle
            </button>
            <button className="btn" onClick={() => void saveOutfit()}>
              <Icon name="layers" /> Save
            </button>
            <button className={`btn ${worn ? '' : 'primary'}`} onClick={() => void wearIt()} disabled={worn}>
              <Icon name="check" /> {worn ? 'Logged' : 'Wear this'}
            </button>
          </div>
          {others.length > 0 && !edited && (
            <div className="dress-others">
              <span className="field-label">Other ideas</span>
              <div className="dress-others-row">
                {others.map((s) => (
                  <button
                    key={s.pieces.map((p) => p.id).join()}
                    className="dress-other"
                    aria-label={`Use: ${autoOutfitName(s.pieces)}`}
                    onClick={() => {
                      setPick(suggestions.indexOf(s));
                      setWorn(false);
                    }}
                  >
                    <Collage pieces={sortByLayer(s.pieces)} />
                  </button>
                ))}
              </div>
            </div>
          )}
          {awayCount > 0 && (
            <p className="hint">
              {awayCount} piece{awayCount > 1 ? 's' : ''} in the wash, at the cleaner&rsquo;s or lent {awayCount > 1 ? 'are' : 'is'}{' '}
              left out.
            </p>
          )}
          {locked.length > 0 && (
            <p className="hint">
              {locked.length} piece{locked.length > 1 ? 's' : ''} kept: Shuffle works around{' '}
              {locked.length > 1 ? 'them' : 'it'}.{' '}
              <button className="link small-link" onClick={() => (setLocked([]), reset())}>
                Clear
              </button>
            </p>
          )}
        </>
      )}
      {bar}
    </section>
  );
}

/** Today's weather and where it's for, or a way to set the place. */
function WeatherBar(props: {
  place?: Place;
  weather?: Weather;
  error?: string;
  onPlace: (p: Place | undefined) => void;
}) {
  const [editing, setEditing] = useState(!props.place);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Place[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const w = props.weather;

  if (!editing && props.place)
    return (
      <div className="weather-bar">
        {w ? (
          <span className="weather-now">
            <span className="weather-icon" aria-hidden>
              {describeWeather(w.code).icon}
            </span>
            <strong>
              {Math.round(w.high)}° / {Math.round(w.low)}°
            </strong>
            <span className="sub">
              {describeWeather(w.code).label}
              {w.rain >= 20 ? ` · ${Math.round(w.rain)}% rain` : ''} · {props.place.name.split(',')[0]}
            </span>
          </span>
        ) : props.error ? (
          <span className="sub text-warn">{props.error}</span>
        ) : (
          <span className="sub">
            <span className="spinner" /> Weather for {props.place.name.split(',')[0]}…
          </span>
        )}
        <button className="link small-link" onClick={() => setEditing(true)}>
          Change
        </button>
      </div>
    );

  const choose = (p: Place) => {
    props.onPlace(p);
    setEditing(false);
    setResults(undefined);
    setQ('');
  };

  return (
    <div className="weather-setup">
      <p className="hint-block">
        Add where you are for suggestions that suit today&rsquo;s weather (from Open-Meteo, free; only the rounded
        location is sent). Without it, Wardrove goes by the season.
      </p>
      <div className="btn-row">
        <button
          className="btn small"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(undefined);
            try {
              choose(await locate());
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Icon name="target" size={16} /> Use my location
        </button>
        {props.place && (
          <button className="btn small" onClick={() => setEditing(false)}>
            Cancel
          </button>
        )}
        {props.place && (
          <button className="link small-link" onClick={() => (props.onPlace(undefined), setEditing(true))}>
            No weather
          </button>
        )}
      </div>
      <form
        className="tag-entry"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!q.trim()) return;
          setBusy(true);
          setError(undefined);
          try {
            const r = await searchPlaces(q.trim());
            setResults(r);
            if (!r.length) setError('No city found with that name.');
          } catch (err) {
            setError((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <input
          className="input"
          aria-label="City"
          placeholder="Or type your city"
          value={q}
          enterKeyHint="search"
          onChange={(e) => setQ(e.target.value)}
        />
        <button className="btn" disabled={!q.trim() || busy}>
          Find
        </button>
      </form>
      {results && results.length > 0 && (
        <div className="chips">
          {results.map((r) => (
            <button key={`${r.lat},${r.lon}`} className="chip" onClick={() => choose(r)}>
              {r.name}
            </button>
          ))}
        </div>
      )}
      {error && <p className="hint-block text-warn">{error}</p>}
    </div>
  );
}
