/**
 * Category fields and total rules (SRS D22, D33, FR-ITM-9).
 *
 * Each category has a versioned list of field definitions. A line's total is
 * worked out by one fixed rule per category. An entry with only a category and
 * an amount is always valid: fields are never required to save.
 */
import { multiplyQuantity, parseTaka, type Poisha } from './money';
import { isLocalDate } from './dates';

export const FIELD_TYPES = ['text', 'number', 'money', 'place', 'person', 'count', 'date', 'choice'] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export interface FieldDef {
  /** Stable key used in stored values, e.g. "from", "fare". */
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** Default as stored (money in poisha, count as integer, others as text). */
  default?: string | number | null;
  options?: string[];
  /** Unit label shown next to number fields, e.g. "kg". */
  unit?: string;
}

export const TOTAL_RULES = ['amount', 'quantity_x_unit_price', 'fare_x_people'] as const;
export type TotalRuleKind = (typeof TOTAL_RULES)[number];

export interface TotalRule {
  kind: TotalRuleKind;
  /** Field key holding the quantity (number) for quantity_x_unit_price. */
  quantity?: string;
  /** Field key holding the unit price (money) for quantity_x_unit_price. */
  unitPrice?: string;
  /** Field key holding the fare per person (money) for fare_x_people. */
  fare?: string;
  /** Field key holding the number of people (count) for fare_x_people. */
  people?: string;
}

export interface FieldSchema {
  version: number;
  fields: FieldDef[];
  totalRule: TotalRule;
}

export type FieldValue = string | number | null;
export type FieldValues = Record<string, FieldValue>;

export const EMPTY_SCHEMA: FieldSchema = { version: 0, fields: [], totalRule: { kind: 'amount' } };

export interface FieldError {
  key: string;
  message: string;
}

function isBlank(v: FieldValue | undefined): boolean {
  return v === null || v === undefined || v === '';
}

/**
 * Validate stored values against a schema. Unknown keys are rejected so old
 * clients cannot write junk; required fields only bind when the rule needs
 * them to compute the total (an entry with just an amount stays valid).
 */
export function validateFieldValues(schema: FieldSchema, values: FieldValues): FieldError[] {
  const errors: FieldError[] = [];
  const byKey = new Map(schema.fields.map((f) => [f.key, f]));
  for (const key of Object.keys(values)) {
    if (!byKey.has(key)) errors.push({ key, message: 'Unknown field' });
  }
  for (const f of schema.fields) {
    const v = values[f.key];
    if (isBlank(v)) continue;
    switch (f.type) {
      case 'money':
      case 'count':
        if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) errors.push({ key: f.key, message: 'Must be a whole positive number' });
        break;
      case 'number':
        if (!(typeof v === 'number' || typeof v === 'string') || !/^\d+(\.\d{1,3})?$/.test(String(v))) errors.push({ key: f.key, message: 'Must be a number with up to 3 decimals' });
        break;
      case 'date':
        if (!isLocalDate(v)) errors.push({ key: f.key, message: 'Must be a date' });
        break;
      case 'choice':
        if (typeof v !== 'string' || !(f.options ?? []).includes(v)) errors.push({ key: f.key, message: 'Not one of the choices' });
        break;
      default:
        if (typeof v !== 'string' || v.length > 200) errors.push({ key: f.key, message: 'Must be text up to 200 characters' });
    }
  }
  return errors;
}

/**
 * Work out a line total from the rule. Returns null when the rule cannot
 * compute (missing inputs); the caller then uses the typed amount.
 */
export function computeTotal(schema: FieldSchema, values: FieldValues): Poisha | null {
  const r = schema.totalRule;
  if (r.kind === 'quantity_x_unit_price' && r.quantity && r.unitPrice) {
    const q = values[r.quantity];
    const p = values[r.unitPrice];
    if (isBlank(q) || typeof p !== 'number') return null;
    try {
      return multiplyQuantity(String(q), p);
    } catch {
      return null;
    }
  }
  if (r.kind === 'fare_x_people' && r.fare && r.people) {
    const fare = values[r.fare];
    const people = values[r.people];
    if (typeof fare !== 'number' || typeof people !== 'number') return null;
    return fare * people;
  }
  return null;
}

/** The fields whose values the rule reads (shown before the others). */
export function ruleInputs(rule: TotalRule): string[] {
  if (rule.kind === 'quantity_x_unit_price') return [rule.quantity, rule.unitPrice].filter((x): x is string => !!x);
  if (rule.kind === 'fare_x_people') return [rule.fare, rule.people].filter((x): x is string => !!x);
  return [];
}

/** Validate a schema the Owner edits in Settings. */
export function validateSchema(schema: Omit<FieldSchema, 'version'>): string[] {
  const errors: string[] = [];
  const keys = new Set<string>();
  for (const f of schema.fields) {
    if (!/^[a-z][a-z0-9_]{0,31}$/.test(f.key)) errors.push(`Bad field key "${f.key}"`);
    if (keys.has(f.key)) errors.push(`Duplicate field "${f.key}"`);
    keys.add(f.key);
    if (!FIELD_TYPES.includes(f.type)) errors.push(`Bad type for "${f.key}"`);
    if (!f.label.trim()) errors.push(`Field "${f.key}" needs a label`);
    if (f.type === 'choice' && !(f.options && f.options.length)) errors.push(`Choice field "${f.key}" needs options`);
  }
  const type = (k?: string) => schema.fields.find((f) => f.key === k)?.type;
  const r = schema.totalRule;
  if (!TOTAL_RULES.includes(r.kind)) errors.push('Bad total rule');
  if (r.kind === 'quantity_x_unit_price' && (type(r.quantity) !== 'number' || type(r.unitPrice) !== 'money')) {
    errors.push('Quantity × unit price needs a number field and a money field');
  }
  if (r.kind === 'fare_x_people' && (type(r.fare) !== 'money' || type(r.people) !== 'count')) {
    errors.push('Fare × people needs a money field and a count field');
  }
  return errors;
}

/** Turn what a person typed into a stored value for a field. */
export function parseFieldInput(f: FieldDef, input: string): FieldValue {
  const s = input.trim();
  if (!s) return null;
  if (f.type === 'money') return parseTaka(s);
  if (f.type === 'count') return /^\d+$/.test(s) ? Number(s) : null;
  return s;
}

/** Short text for a line, e.g. "Mirpur → Farmgate · 2 people". */
export function describeValues(schema: FieldSchema, values: FieldValues, formatMoney: (p: Poisha) => string): string {
  const out: string[] = [];
  const get = (k: string) => values[k];
  const from = schema.fields.find((f) => f.type === 'place' && /from/i.test(f.key));
  const to = schema.fields.find((f) => f.type === 'place' && /to/i.test(f.key));
  const used = new Set<string>();
  if (from && to && !isBlank(get(from.key)) && !isBlank(get(to.key))) {
    out.push(`${get(from.key)} → ${get(to.key)}`);
    used.add(from.key).add(to.key);
  }
  const r = schema.totalRule;
  if (r.kind === 'quantity_x_unit_price' && r.quantity && r.unitPrice && !isBlank(get(r.quantity)) && typeof get(r.unitPrice) === 'number') {
    const qf = schema.fields.find((f) => f.key === r.quantity);
    const unitKey = schema.fields.find((f) => f.key === 'unit');
    const unit = (unitKey && (get(unitKey.key) as string)) || qf?.unit || '';
    out.push(`${get(r.quantity)}${unit ? ' ' + unit : ''} × ${formatMoney(get(r.unitPrice) as number)}`);
    used.add(r.quantity).add(r.unitPrice);
    if (unitKey) used.add(unitKey.key);
  }
  if (r.kind === 'fare_x_people' && r.fare && r.people && typeof get(r.people) === 'number') {
    const n = get(r.people) as number;
    out.push(`${n} ${n === 1 ? 'person' : 'people'}`);
    used.add(r.fare).add(r.people);
  }
  for (const f of schema.fields) {
    if (used.has(f.key) || isBlank(get(f.key))) continue;
    const v = get(f.key);
    if (f.type === 'money' && typeof v === 'number') out.push(formatMoney(v));
    else if (f.type === 'count' && typeof v === 'number') out.push(f.key === 'people' ? `${v} ${v === 1 ? 'person' : 'people'}` : `${v} ${f.label.toLowerCase()}`);
    else out.push(String(v));
  }
  return out.join(' · ');
}
