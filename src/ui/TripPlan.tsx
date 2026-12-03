import { useMemo, useState } from 'react';
import {
  addToBag,
  checkPlan,
  dayLabel,
  lookGaps,
  newDay,
  newLook,
  tripDays,
  updateDay,
  updateLook,
  withDays,
} from '../lib/tripPlan';
import { CONDITION_LABELS, LAUNDRY_LABELS, needsFixing, sortByLayer, type Bag, type BagDay, type Item } from '../lib/types';
import { unitsInBag } from '../lib/requirements';
import { ItemPicker } from './ItemPicker';
import { ItemImage } from './ItemThumb';
import { OutfitPicker } from './Luggage';
import { go } from './hooks';
import { Icon } from './Icon';

type Update = (fn: (b: Bag) => Bag) => void;
type Notify = (text: string, undo: () => void) => void;

/**
 * Day-by-day plan of a trip: what you'll wear each day (one or more looks
 * per day), checked against the bag so you know if something is missing.
 */
export function TripPlan(props: { bag: Bag; byId: Map<string, Item>; update: Update; notify: Notify }) {
  const { bag, byId, update, notify } = props;
  const [picking, setPicking] = useState<{ dayId: string; lookId: string; kind: 'items' | 'outfit' }>();
  const check = useMemo(() => checkPlan(bag, byId), [bag, byId]);
  const inBag = useMemo(() => unitsInBag(bag), [bag]);
  const fromDates = tripDays(bag);

  const removeDay = (d: BagDay, index: number) => {
    const before = bag.days;
    update((b) => ({ ...b, days: b.days.filter((x) => x.id !== d.id) }));
    notify(`Removed ${dayLabel(bag, index)}`, () => update((b) => ({ ...b, days: before })));
  };

  if (!bag.days.length)
    return (
      <section className="card plan-empty">
        <h2>Plan the trip day by day</h2>
        <p className="hint-block">
          Choose what you&rsquo;ll wear each day (and in the evening, if you change). Wardrove then checks the plan
          against the bag: clothes you&rsquo;ll wear but haven&rsquo;t packed, and days missing shoes or a top.
        </p>
        <button className="btn primary" onClick={() => update((b) => withDays(b, Math.max(1, fromDates)))}>
          <Icon name="plus" /> {fromDates > 1 ? `Plan ${fromDates} days` : 'Add the first day'}
        </button>
        {!fromDates && <p className="hint">Tip: set the trip dates above to get one day per date.</p>}
      </section>
    );

  const allGood = check.plannedDays > 0 && !check.notInBag.length && !check.gaps.length && !check.emptyDays.length;
  const picked = picking && bag.days.find((d) => d.id === picking.dayId);
  const pickedLook = picked?.looks.find((l) => l.id === picking?.lookId);
  const pickedIndex = picked ? bag.days.indexOf(picked) : -1;

  return (
    <div className="trip-plan">
      <section className={`card plan-check ${allGood ? 'ok' : ''}`} aria-label="Plan check">
        <p className="plan-summary">
          <strong>
            {check.plannedDays} of {bag.days.length} day{bag.days.length === 1 ? '' : 's'} planned
          </strong>{' '}
          · {check.worn.size} garment{check.worn.size === 1 ? '' : 's'}
        </p>
        {allGood && (
          <p className="plan-line ok">
            <Icon name="check" size={16} /> Every day is complete and everything you&rsquo;ll wear is in the bag.
          </p>
        )}
        {check.away.length > 0 && (
          <p className="plan-line warn">
            <Icon name="wash" size={16} /> {check.away.map((id) => byId.get(id)?.name).join(', ')}{' '}
            {check.away.length > 1 ? 'are' : 'is'} in the wash or away.
          </p>
        )}
        {check.notInBag.length > 0 && (
          <div className="plan-line warn">
            <span>
              <Icon name="alert" size={16} /> {check.notInBag.length} garment{check.notInBag.length > 1 ? 's' : ''}{' '}
              you&rsquo;ll wear {check.notInBag.length > 1 ? "aren't" : "isn't"} in the bag:
            </span>
            <div className="look-pieces small">
              {check.notInBag.map((id) => (
                <Piece key={id} item={byId.get(id)!} />
              ))}
            </div>
            <button
              className="btn small primary"
              onClick={() => {
                const before = bag;
                update((b) => addToBag(b, check.notInBag, byId));
                notify(`Added ${check.notInBag.length} to the bag`, () =>
                  update((b) => ({ ...b, entries: before.entries, requirements: before.requirements })),
                );
              }}
            >
              <Icon name="plus" size={16} /> Add {check.notInBag.length > 1 ? 'them' : 'it'} to the bag
            </button>
          </div>
        )}
        {check.gaps.map((g) => (
          <p key={`${g.day}-${g.look}`} className="plan-line warn">
            <Icon name="alert" size={16} /> Day {g.day}
            {g.look ? ` (${g.look})` : ''}: no {g.missing.join(', no ')}
          </p>
        ))}
        {check.emptyDays.length > 0 && (
          <p className="plan-line">Nothing planned yet for day {check.emptyDays.join(', ')}.</p>
        )}
        {check.unplanned.length > 0 && (
          <p className="plan-line muted">
            In the bag but not worn on any day: {check.unplanned.map((id) => byId.get(id)?.name).join(', ')}. Spares, or
            forgotten in the plan?
          </p>
        )}
        {fromDates > bag.days.length && (
          <button className="btn small" onClick={() => update((b) => withDays(b, fromDates))}>
            <Icon name="plus" size={16} /> Add days up to the trip dates ({fromDates})
          </button>
        )}
      </section>

      {bag.days.map((d, index) => (
        <section key={d.id} className="card day-card" aria-label={dayLabel(bag, index)}>
          <header className="day-head">
            <h2>{dayLabel(bag, index)}</h2>
            <button
              className="icon-btn"
              aria-label={`Remove ${dayLabel(bag, index)}`}
              onClick={() => removeDay(d, index)}
            >
              <Icon name="x" size={18} />
            </button>
          </header>
          <DayNote
            key={d.note}
            note={d.note}
            onSave={(note) => update((b) => updateDay(b, d.id, (x) => ({ ...x, note })))}
          />
          {d.looks.map((l, li) => {
            const items = sortByLayer(l.itemIds.map((id) => byId.get(id)).filter((x): x is Item => !!x));
            const missing = lookGaps(items);
            const prev =
              index > 0 ? bag.days[index - 1].looks[Math.min(li, bag.days[index - 1].looks.length - 1)] : undefined;
            return (
              <div key={l.id} className="look" role="group" aria-label={l.label || `Look ${li + 1}`}>
                {d.looks.length > 1 && (
                  <div className="look-head">
                    <input
                      className="input look-label"
                      aria-label="Look name"
                      placeholder={li === 0 ? 'Daytime' : 'Evening'}
                      defaultValue={l.label}
                      onBlur={(e) => {
                        const label = e.target.value.trim();
                        if (label !== l.label) update((b) => updateLook(b, d.id, l.id, (x) => ({ ...x, label })));
                      }}
                    />
                    <button
                      className="icon-btn"
                      aria-label={`Remove ${l.label || `look ${li + 1}`}`}
                      onClick={() =>
                        update((b) =>
                          updateDay(b, d.id, (x) => ({ ...x, looks: x.looks.filter((y) => y.id !== l.id) })),
                        )
                      }
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </div>
                )}
                {items.length > 0 ? (
                  <div className="look-pieces">
                    {items.map((it) => (
                      <Piece key={it.id} item={it} notInBag={!inBag.has(it.id)} />
                    ))}
                  </div>
                ) : (
                  <p className="hint">Nothing chosen yet.</p>
                )}
                {missing.length > 0 && <p className="look-gap">No {missing.join(', no ')}</p>}
                <div className="btn-row look-actions">
                  <button
                    className="btn small"
                    onClick={() => setPicking({ dayId: d.id, lookId: l.id, kind: 'items' })}
                  >
                    <Icon name="hanger" size={16} /> {items.length ? 'Change' : 'Choose clothes'}
                  </button>
                  <button
                    className="btn small"
                    onClick={() => setPicking({ dayId: d.id, lookId: l.id, kind: 'outfit' })}
                  >
                    <Icon name="layers" size={16} /> Outfit
                  </button>
                  {prev && prev.itemIds.length > 0 && (
                    <button
                      className="btn small"
                      onClick={() =>
                        update((b) => updateLook(b, d.id, l.id, (x) => ({ ...x, itemIds: [...prev.itemIds] })))
                      }
                    >
                      <Icon name="copy" size={16} /> Same as day {index}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          <button
            className="link add-look"
            onClick={() =>
              update((b) => updateDay(b, d.id, (x) => ({ ...x, looks: [...x.looks, newLook('Evening')] })))
            }
          >
            + Add a look (evening, gym…)
          </button>
        </section>
      ))}

      <button className="btn" onClick={() => update((b) => ({ ...b, days: [...b.days, newDay()] }))}>
        <Icon name="plus" /> Add a day
      </button>

      {picking?.kind === 'items' && pickedLook && (
        <ItemPicker
          title={`${dayLabel(bag, pickedIndex)}${pickedLook.label ? ` · ${pickedLook.label}` : ''}`}
          suggest
          selected={pickedLook.itemIds}
          note={(i) => (inBag.has(i.id) ? 'In the bag' : undefined)}
          onCancel={() => setPicking(undefined)}
          onDone={(ids) => {
            update((b) => updateLook(b, picking.dayId, picking.lookId, (x) => ({ ...x, itemIds: ids })));
            setPicking(undefined);
          }}
        />
      )}
      {picking?.kind === 'outfit' && pickedLook && (
        <OutfitPicker
          replace
          title="Wear an outfit"
          hint="Uses the outfit’s pieces for this look (replacing what’s chosen)."
          have={new Set(inBag.keys())}
          byId={byId}
          onCancel={() => setPicking(undefined)}
          onPick={(o) => {
            const ids = o.itemIds.filter((i) => byId.has(i));
            update((b) => updateLook(b, picking.dayId, picking.lookId, (x) => ({ ...x, itemIds: ids })));
            setPicking(undefined);
          }}
        />
      )}
    </div>
  );
}

function Piece({ item, notInBag }: { item: Item; notInBag?: boolean }) {
  const warn = needsFixing(item.condition)
    ? CONDITION_LABELS[item.condition]
    : item.laundry
      ? LAUNDRY_LABELS[item.laundry]
      : notInBag
        ? 'Not in the bag'
        : '';
  return (
    <button
      className={`look-piece ${notInBag ? 'not-in-bag' : ''}`}
      title={`${item.name}${warn ? ` · ${warn}` : ''}`}
      aria-label={`${item.name}${warn ? ` (${warn})` : ''}`}
      onClick={() => go(`/item/${encodeURIComponent(item.id)}`)}
    >
      <ItemImage item={item} />
      {warn && <span className="look-piece-flag">{notInBag ? '!' : <Icon name="wrench" size={12} />}</span>}
    </button>
  );
}

/** The day's plans ("Museum, dinner at 9"), saved when you leave the field. */
function DayNote({ note, onSave }: { note: string; onSave: (note: string) => void }) {
  const [text, setText] = useState(note);
  return (
    <input
      className="input day-note"
      aria-label="Plans for the day"
      placeholder="Plans: museum, dinner at 9…"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text.trim() !== note && onSave(text.trim())}
    />
  );
}
