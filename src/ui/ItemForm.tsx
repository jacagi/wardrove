import { useMemo, useState } from 'react';
import { TagInput } from './TagInput';
import { TypeInput } from './TypeInput';
import { loadCurrency, parsePrice } from '../lib/money';
import { localDate } from '../lib/wears';
import { typesInUse } from '../lib/vocab';
import { tagsByUse } from '../lib/tags';
import { useApp } from './hooks';
import { Icon } from './Icon';
import {
  CATEGORIES,
  CONDITIONS,
  CONDITION_LABELS,
  LET_GO,
  LET_GO_LABELS,
  COLOR_NAMES,
  COLORS,
  FITS,
  OCCASIONS,
  PATTERNS,
  SEASONS,
  type Item,
} from '../lib/types';

type Change = (item: Item, field: keyof Item) => void;

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function Chips<T extends string>(props: {
  options: readonly T[];
  value: T[];
  onChange: (v: T[]) => void;
  label?: (v: T) => string;
  single?: boolean;
}) {
  const { options, value, onChange, label = cap, single } = props;
  return (
    <div className="chips">
      {options.map((o) => (
        <button
          type="button"
          key={o}
          className={`chip ${value.includes(o) ? 'on' : ''}`}
          aria-pressed={value.includes(o)}
          onClick={() => onChange(single ? [o] : toggle(value, o))}
        >
          {label(o)}
        </button>
      ))}
    </div>
  );
}

export function Swatch({ color, size = 18 }: { color: keyof typeof COLORS; size?: number }) {
  return (
    <span
      className="swatch"
      style={{ background: COLORS[color], width: size, height: size }}
      title={color}
    />
  );
}

function Scale(props: {
  value: number;
  onChange: (v: number) => void;
  low: string;
  high: string;
}) {
  return (
    <div className="scale">
      <span className="scale-end">{props.low}</span>
      <div className="seg">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            type="button"
            key={n}
            className={props.value === n ? 'on' : ''}
            aria-pressed={props.value === n}
            onClick={() => props.onChange(n)}
          >
            {n}
          </button>
        ))}
      </div>
      <span className="scale-end">{props.high}</span>
    </div>
  );
}

function Field(props: { label: string; children: React.ReactNode; hint?: string; input?: boolean }) {
  // Text inputs get a real <label>; chip groups get a labelled group.
  const head = (
    <span className="field-label">
      {props.label}
      {props.hint && <span className="hint"> · {props.hint}</span>}
    </span>
  );
  return props.input ? (
    <label className="field">
      {head}
      {props.children}
    </label>
  ) : (
    <div className="field" role="group" aria-label={props.label}>
      {head}
      {props.children}
    </div>
  );
}

export function ItemForm({ item, onChange }: { item: Item; onChange: Change }) {
  const set = <K extends keyof Item>(k: K, v: Item[K]) => onChange({ ...item, [k]: v }, k);
  const { items } = useApp();
  const knownTags = useMemo(() => tagsByUse(items), [items]);
  const knownTypes = useMemo(
    () => typesInUse(items.filter((i) => i.category === item.category)).map((t) => t.type),
    [items, item.category],
  );

  return (
    <div className="form">
      <Field label="Name" input>
        <input
          className="input"
          value={item.name}
          placeholder="e.g. Navy oxford shirt"
          onChange={(e) => set('name', e.target.value)}
        />
      </Field>

      <Field label="Category">
        <Chips
          options={CATEGORIES}
          value={[item.category]}
          single
          onChange={([c]) => set('category', c)}
        />
      </Field>

      <Field label="Type">
        <TypeInput
          value={item.subcategory}
          category={item.category}
          known={knownTypes}
          onChange={(type, tags) =>
            tags?.length
              ? onChange({ ...item, subcategory: type, tags: [...new Set([...item.tags, ...tags])] }, 'subcategory')
              : set('subcategory', type)
          }
        />
      </Field>

      <div className="field" role="group" aria-label="How many">
        <span className="field-label">
          How many? <span className="hint">· identical ones you own, e.g. a pack of socks</span>
        </span>
        <span className="qty qty-lg">
          <button
            type="button"
            aria-label="One fewer"
            disabled={item.quantity <= 1}
            onClick={() => set('quantity', Math.max(1, item.quantity - 1))}
          >
            <Icon name="minus" size={18} />
          </button>
          <span aria-label="Quantity">{item.quantity}</span>
          <button
            type="button"
            aria-label="One more"
            onClick={() => set('quantity', Math.min(99, item.quantity + 1))}
          >
            <Icon name="plus" size={18} />
          </button>
        </span>
      </div>

      <Field label="Colours" hint="tap in order, main colour first">
        <div className="chips">
          {COLOR_NAMES.map((c) => {
            const idx = item.colors.indexOf(c);
            return (
              <button
                type="button"
                key={c}
                className={`chip color-chip ${idx >= 0 ? 'on' : ''}`}
                aria-pressed={idx >= 0}
                onClick={() => set('colors', toggle(item.colors, c))}
              >
                <Swatch color={c} size={14} />
                {c}
                {idx >= 0 && item.colors.length > 1 && <sup>{idx + 1}</sup>}
              </button>
            );
          })}
        </div>
      </Field>

      <Field label="Pattern">
        <Chips options={PATTERNS} value={[item.pattern]} single onChange={([p]) => set('pattern', p)} />
      </Field>

      <Field label="Seasons">
        <Chips options={SEASONS} value={item.seasons} onChange={(v) => set('seasons', v)} />
      </Field>

      <Field label="Occasions">
        <Chips options={OCCASIONS} value={item.occasions} onChange={(v) => set('occasions', v)} />
      </Field>

      <Field label="Formality">
        <Scale value={item.formality} low="Casual" high="Formal" onChange={(v) => set('formality', v)} />
      </Field>

      <Field label="Warmth">
        <Scale value={item.warmth} low="Light" high="Warm" onChange={(v) => set('warmth', v)} />
      </Field>

      <Field label="Fit">
        <Chips
          options={FITS.filter(Boolean)}
          value={item.fit ? [item.fit] : []}
          onChange={(v) => set('fit', v.filter((f) => f !== item.fit)[0] ?? '')}
        />
      </Field>

      <div className="row3">
        <Field label="Material" input>
          <input className="input" value={item.material} onChange={(e) => set('material', e.target.value)} />
        </Field>
        <Field label="Brand" input>
          <input className="input" value={item.brand} onChange={(e) => set('brand', e.target.value)} />
        </Field>
        <Field label="Size" input>
          <input className="input" value={item.size} onChange={(e) => set('size', e.target.value)} />
        </Field>
      </div>

      <div className="row2">
        <Field label={`Price (${loadCurrency()})`} input>
          <PriceInput value={item.price} onChange={(price) => set('price', price)} />
        </Field>
        <Field label="Bought" input>
          <input
            className="input"
            type="month"
            value={item.bought}
            max={localDate().slice(0, 7)}
            onChange={(e) => set('bought', e.target.value)}
          />
        </Field>
      </div>

      <Field label="Tags">
        <TagInput
          vocabulary
          value={item.tags}
          known={knownTags}
          onChange={(tags, move) =>
            onChange(
              {
                ...item,
                tags,
                occasions: [...new Set([...item.occasions, ...(move?.occasions ?? [])])],
                seasons: [...new Set([...item.seasons, ...(move?.seasons ?? [])])],
              },
              'tags',
            )
          }
        />
      </Field>

      <Field label="Condition">
        <Chips
          options={CONDITIONS}
          value={[item.condition]}
          single
          label={(c) => CONDITION_LABELS[c]}
          onChange={([c]) => onChange({ ...item, condition: c, damage: c === 'good' ? '' : item.damage }, 'condition')}
        />
        {item.condition !== 'good' && (
          <input
            className="input"
            aria-label="What needs fixing"
            value={item.damage}
            placeholder={
              item.condition === 'worn' ? 'e.g. faded, pilling, a bit stretched' : 'What needs fixing? e.g. missing button, torn seam'
            }
            onChange={(e) => set('damage', e.target.value)}
          />
        )}
      </Field>

      <Field label="Keep or let go?">
        <Chips
          options={LET_GO}
          value={[item.letGo]}
          single
          label={(v) => LET_GO_LABELS[v]}
          onChange={([v]) => set('letGo', v)}
        />
      </Field>

      <Field label="Notes" input>
        <textarea
          className="input"
          rows={2}
          value={item.notes}
          placeholder="Fits a bit small, needs ironing…"
          onChange={(e) => set('notes', e.target.value)}
        />
      </Field>

      <Field label="Product link" input>
        <span className="link-row">
          <input
            className="input"
            type="url"
            inputMode="url"
            autoCapitalize="off"
            placeholder="https://… (where you bought it)"
            value={item.link}
            onChange={(e) => set('link', e.target.value.trim())}
          />
          {/^https?:\/\//i.test(item.link) && (
            <a className="icon-btn" href={item.link} target="_blank" rel="noreferrer" aria-label="Open product page">
              <Icon name="external" />
            </a>
          )}
        </span>
      </Field>

      <label className="toggle">
        <input type="checkbox" checked={item.favorite} onChange={(e) => set('favorite', e.target.checked)} />
        <span>Favourite</span>
      </label>
    </div>
  );
}

/**
 * A price you can type the way you write it ("39,95"). Saved as you type (so
 * moving straight to another field never loses it), tidied when you leave.
 */
function PriceInput({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(value ? String(value) : '');
  return (
    <input
      className="input"
      inputMode="decimal"
      placeholder="optional"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = parsePrice(e.target.value);
        if (n !== value) onChange(n);
      }}
      onBlur={() => setText(value ? String(value) : '')}
    />
  );
}
