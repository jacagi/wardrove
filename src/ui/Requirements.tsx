import { useEffect, useRef, useState } from 'react';
import {
  REQUIREMENT_PRESETS,
  fillSlots,
  fitsRequirement,
  newRequirement,
  resizeSlots,
  setSoft,
  unitsInBag,
  type RequirementPreset,
} from '../lib/requirements';
import type { Bag, BagRequirement, Item } from '../lib/types';
import { ItemPicker } from './ItemPicker';
import { ItemImage } from './ItemThumb';
import { go } from './hooks';
import { Icon } from './Icon';

type Update = (fn: (b: Bag) => Bag) => void;

type Picking = { kind: 'slot'; reqId: string; index: number } | { kind: 'fill'; reqId: string };

/** "What to pack": requirements like "5 × T-shirts", one button per unit. */
export function Requirements({ bag, byId, update }: { bag: Bag; byId: Map<string, Item>; update: Update }) {
  const [adding, setAdding] = useState(false);
  const [picking, setPicking] = useState<Picking | null>(null);
  const [sheet, setSheet] = useState<{ reqId: string; index: number } | null>(null);
  // Last removed requirement, so it can be put back ("Undo").
  const [removed, setRemoved] = useState<{ req: BagRequirement; index: number } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(undoTimer.current), []);

  const removeReq = (q: BagRequirement) => {
    const index = bag.requirements.findIndex((r) => r.id === q.id);
    update((b) => ({ ...b, requirements: b.requirements.filter((r) => r.id !== q.id) }));
    setRemoved({ req: q, index });
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setRemoved(null), 6000);
  };
  const undoRemove = () => {
    if (!removed) return;
    const { req, index } = removed;
    update((b) => {
      if (b.requirements.some((r) => r.id === req.id)) return b;
      const requirements = [...b.requirements];
      requirements.splice(Math.min(index, requirements.length), 0, req);
      return { ...b, requirements };
    });
    setRemoved(null);
    clearTimeout(undoTimer.current);
  };

  const updateReq = (reqId: string, fn: (q: BagRequirement) => BagRequirement | null) =>
    update((b) => ({
      ...b,
      requirements: b.requirements.flatMap((q) => {
        if (q.id !== reqId) return [q];
        const next = fn(q);
        return next ? [next] : [];
      }),
    }));
  const setSlot = (reqId: string, index: number, itemId: string | null, packed = false) =>
    updateReq(reqId, (q) => ({ ...q, slots: q.slots.map((sl, i) => (i === index ? { itemId, packed } : sl)) }));

  const units = unitsInBag(bag);
  const note = (i: Item) => {
    const used = units.get(i.id) ?? 0;
    return used ? `${used} of ${i.quantity} in this bag` : i.quantity > 1 ? `You have ${i.quantity}` : undefined;
  };

  const pickReq = picking ? bag.requirements.find((q) => q.id === picking.reqId) : undefined;
  const sheetReq = sheet ? bag.requirements.find((q) => q.id === sheet.reqId) : undefined;
  const sheetSlot = sheetReq && sheet ? sheetReq.slots[sheet.index] : undefined;
  const sheetItem = sheetSlot?.itemId ? byId.get(sheetSlot.itemId) : undefined;

  return (
    <section className="requirements" aria-label="What to pack">
      <h2 className="section">What to pack</h2>
      {bag.requirements.length === 0 && !adding && (
        <p className="hint-block">Set what you need, like 5 t-shirts or 2 trousers, then pick one garment for each.</p>
      )}

      {bag.requirements.map((q) => {
        const chosen = q.slots.filter((sl) => sl.itemId).length;
        const empty = q.slots.length - chosen;
        const stepper = (
          <span className="qty">
            <button
              aria-label={q.slots.length > 1 ? `Fewer ${q.label}` : `Remove ${q.label}`}
              onClick={() => {
                if (q.slots.length > 1) updateReq(q.id, (r) => resizeSlots(r, r.slots.length - 1));
                else removeReq(q);
              }}
            >
              <Icon name={q.slots.length > 1 ? 'minus' : 'x'} size={16} />
            </button>
            <span aria-label={`How many ${q.label}`}>{q.slots.length}</span>
            <button aria-label={`More ${q.label}`} onClick={() => updateReq(q.id, (r) => resizeSlots(r, r.slots.length + 1))}>
              <Icon name="plus" size={16} />
            </button>
          </span>
        );
        if (q.soft)
          return (
            <div key={q.id} className={`req card soft ${q.packed ? 'packed' : ''}`}>
              <div className="req-head">
                <button
                  className="pack-check"
                  aria-pressed={q.packed === true}
                  aria-label={`Packed: ${q.slots.length} ${q.label}`}
                  onClick={() => updateReq(q.id, (r) => ({ ...r, packed: !r.packed }))}
                >
                  {q.packed && <Icon name="check" size={18} />}
                </button>
                <div className="req-title">
                  <b className="req-soft-label">
                    {q.slots.length} × {q.label}
                  </b>
                  <button className="link small-link" onClick={() => updateReq(q.id, (r) => setSoft(r, false))}>
                    Pick each one instead
                  </button>
                </div>
                {stepper}
              </div>
            </div>
          );
        return (
          <div key={q.id} className="req card">
            <div className="req-head">
              <div className="req-title">
                <b>{q.label}</b>
                <span className="sub">
                  {chosen}/{q.slots.length} chosen
                </span>
              </div>
              {stepper}
            </div>
            <div className="slots">
              {q.slots.map((sl, index) => {
                const item = sl.itemId ? byId.get(sl.itemId) : undefined;
                const over = item && (units.get(item.id) ?? 0) > item.quantity;
                return item ? (
                  <button
                    key={index}
                    className={`slot filled ${sl.packed ? 'packed' : ''}`}
                    aria-label={`${q.label} ${index + 1}: ${item.name}${sl.packed ? ' (packed)' : ''}`}
                    onClick={() => setSheet({ reqId: q.id, index })}
                  >
                    <ItemImage item={item} />
                    {sl.packed && (
                      <span className="slot-packed">
                        <Icon name="check" size={16} />
                      </span>
                    )}
                    {over && <span className="slot-warn" title={`You have ${item.quantity}`}>!</span>}
                  </button>
                ) : (
                  <button
                    key={index}
                    className="slot empty"
                    aria-label={`Choose ${q.label} ${index + 1}`}
                    onClick={() => setPicking({ kind: 'slot', reqId: q.id, index })}
                  >
                    <Icon name="plus" size={20} />
                  </button>
                );
              })}
            </div>
            <div className="req-links">
              {empty > 1 && (
                <button className="link" onClick={() => setPicking({ kind: 'fill', reqId: q.id })}>
                  Choose {empty} at once
                </button>
              )}
              {chosen === 0 && (
                <button className="link small-link" onClick={() => updateReq(q.id, (r) => setSoft(r, true))}>
                  Just a reminder
                </button>
              )}
            </div>
          </div>
        );
      })}

      {adding ? (
        <AddRequirement
          existing={bag.requirements.map((q) => q.label)}
          onCancel={() => setAdding(false)}
          onAdd={(preset, count, soft) => {
            update((b) => ({ ...b, requirements: [...b.requirements, newRequirement(preset, count, soft)] }));
            setAdding(false);
          }}
        />
      ) : (
        <button className="btn add-req" onClick={() => setAdding(true)}>
          <Icon name="plus" /> Add a requirement
        </button>
      )}

      {removed && (
        <div className="snackbar" role="status">
          <span>{removed.req.label} removed</span>
          <button className="link" onClick={undoRemove}>
            Undo
          </button>
        </div>
      )}

      {picking && pickReq && (
        <ItemPicker
          title={pickReq.label}
          filter={(i) => fitsRequirement(i, pickReq)}
          filterLabel={pickReq.label}
          single={picking.kind === 'slot'}
          max={picking.kind === 'fill' ? pickReq.slots.filter((sl) => !sl.itemId).length : undefined}
          note={note}
          selected={[]}
          onCancel={() => setPicking(null)}
          onDone={(ids) => {
            if (picking.kind === 'slot') setSlot(pickReq.id, picking.index, ids[0] ?? null);
            else updateReq(pickReq.id, (q) => fillSlots(q, ids));
            setPicking(null);
          }}
        />
      )}

      {sheet && sheetReq && sheetSlot && sheetItem && (
        <>
          <button className="scrim sheet-scrim" aria-label="Close" onClick={() => setSheet(null)} />
          <div className="sheet" role="dialog" aria-label={sheetItem.name}>
            <div className="sheet-head">
              <span className="bag-thumb">
                <ItemImage item={sheetItem} />
              </span>
              <div>
                <b>{sheetItem.name}</b>
                <div className="sub">
                  {sheetReq.label} {sheet.index + 1} of {sheetReq.slots.length}
                </div>
              </div>
            </div>
            <button
              className={`btn ${sheetSlot.packed ? '' : 'primary'}`}
              onClick={() => {
                setSlot(sheetReq.id, sheet.index, sheetSlot.itemId, !sheetSlot.packed);
                setSheet(null);
              }}
            >
              <Icon name="check" /> {sheetSlot.packed ? 'Mark as not packed' : 'Packed'}
            </button>
            <button
              className="btn"
              onClick={() => {
                setPicking({ kind: 'slot', reqId: sheetReq.id, index: sheet.index });
                setSheet(null);
              }}
            >
              <Icon name="refresh" /> Change
            </button>
            <button
              className="btn"
              onClick={() => {
                setSlot(sheetReq.id, sheet.index, null);
                setSheet(null);
              }}
            >
              <Icon name="x" /> Empty this slot
            </button>
            <button className="link" onClick={() => go(`/item/${encodeURIComponent(sheetItem.id)}`)}>
              Open garment
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function AddRequirement(props: {
  existing: string[];
  onAdd: (preset: RequirementPreset, count: number, soft: boolean) => void;
  onCancel: () => void;
}) {
  const [soft, setSoftMode] = useState(false);
  const [preset, setPreset] = useState<RequirementPreset | null>(null);
  const [custom, setCustom] = useState('');
  const [count, setCount] = useState(3);
  const choice: RequirementPreset | null = custom.trim()
    ? { label: custom.trim(), category: '', match: '' }
    : preset;

  return (
    <div className="card req-add">
      <div className="field-label">What do you need?</div>
      <div className="chips">
        {REQUIREMENT_PRESETS.filter((p) => !props.existing.includes(p.label)).map((p) => (
          <button
            key={p.label}
            className={`chip ${preset?.label === p.label && !custom.trim() ? 'on' : ''}`}
            onClick={() => {
              setPreset(p);
              setCustom('');
            }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <input
        className="input"
        aria-label="Something else"
        placeholder="Or type something else, e.g. Smart outfits"
        value={custom}
        onChange={(e) => setCustom(e.target.value)}
      />
      <div className="seg mode" role="group" aria-label="How to pack them">
        <button className={!soft ? 'on' : ''} aria-pressed={!soft} onClick={() => setSoftMode(false)}>
          Pick each one
        </button>
        <button className={soft ? 'on' : ''} aria-pressed={soft} onClick={() => setSoftMode(true)}>
          Just a reminder
        </button>
      </div>
      <p className="hint-block">
        {soft
          ? 'One line to tick, e.g. “7 × Socks”, without choosing each pair.'
          : 'One button per garment, so you choose exactly which ones to take.'}
      </p>
      <div className="req-add-row">
        <span className="field-label">How many?</span>
        <span className="qty qty-lg">
          <button aria-label="One fewer" disabled={count <= 1} onClick={() => setCount(count - 1)}>
            <Icon name="minus" size={18} />
          </button>
          <span aria-label="Count">{count}</span>
          <button aria-label="One more" onClick={() => setCount(Math.min(50, count + 1))}>
            <Icon name="plus" size={18} />
          </button>
        </span>
      </div>
      <div className="btn-row">
        <button className="btn" onClick={props.onCancel}>
          Cancel
        </button>
        <button className="btn primary" disabled={!choice} onClick={() => choice && props.onAdd(choice, count, soft)}>
          Add {count} {choice ? choice.label.toLowerCase() : ''}
        </button>
      </div>
    </div>
  );
}
