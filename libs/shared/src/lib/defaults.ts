/**
 * Default categories, items and fields for a Bangladeshi household
 * (SRS FR-CAT-1, D22, design/system README "Items and category fields").
 * Seeded once when a household is created; everything is editable afterwards.
 */
import type { FieldDef, TotalRule } from './fields';
import type { CategoryKind, SystemCategory } from './types';

export interface DefaultCategory {
  key: string;
  name: string;
  kind: CategoryKind;
  icon: string;
  parent?: string;
  system?: SystemCategory;
  fields?: FieldDef[];
  totalRule?: TotalRule;
  items?: Array<string | { name: string; unit?: string }>;
}

const forWhom: FieldDef = { key: 'for_whom', label: 'For whom', type: 'person' };

export const DEFAULT_CATEGORIES: DefaultCategory[] = [
  { key: 'food', name: 'Food', kind: 'expense', icon: 'food' },
  {
    key: 'groceries', name: 'Groceries', kind: 'expense', icon: 'groceries', parent: 'food',
    fields: [
      { key: 'quantity', label: 'Quantity', type: 'number' },
      { key: 'unit', label: 'Unit', type: 'choice', options: ['kg', 'g', 'litre', 'ml', 'piece', 'dozen', 'pack'] },
      { key: 'unit_price', label: 'Price per unit', type: 'money' },
      { key: 'shop', label: 'Shop', type: 'place' },
    ],
    totalRule: { kind: 'quantity_x_unit_price', quantity: 'quantity', unitPrice: 'unit_price' },
    items: [
      { name: 'Rice', unit: 'kg' }, { name: 'Lentils', unit: 'kg' }, { name: 'Soybean oil', unit: 'litre' },
      { name: 'Onion', unit: 'kg' }, { name: 'Potato', unit: 'kg' }, { name: 'Eggs', unit: 'dozen' },
      { name: 'Fish', unit: 'kg' }, { name: 'Chicken', unit: 'kg' }, { name: 'Milk', unit: 'litre' },
      { name: 'Vegetables', unit: 'kg' }, { name: 'Fruit', unit: 'kg' },
    ],
  },
  {
    key: 'eating_out', name: 'Eating out', kind: 'expense', icon: 'coffee', parent: 'food',
    fields: [
      { key: 'place', label: 'Place', type: 'place' },
      { key: 'people', label: 'People', type: 'count', default: 1 },
    ],
    totalRule: { kind: 'amount' },
    items: ['Restaurant', 'Tea and snacks', 'Food delivery'],
  },
  {
    key: 'transport', name: 'Transport', kind: 'expense', icon: 'transport',
    fields: [
      { key: 'from', label: 'From', type: 'place' },
      { key: 'to', label: 'To', type: 'place' },
      { key: 'fare', label: 'Fare per person', type: 'money' },
      { key: 'people', label: 'People paid for', type: 'count', default: 1 },
    ],
    totalRule: { kind: 'fare_x_people', fare: 'fare', people: 'people' },
    items: ['Rickshaw', 'CNG', 'Bus', 'Ride share', 'Train', 'Launch', 'Aeroplane', 'Fuel'],
  },
  { key: 'home', name: 'Home', kind: 'expense', icon: 'home' },
  { key: 'rent', name: 'Rent', kind: 'expense', icon: 'home', parent: 'home' },
  {
    key: 'bills', name: 'Bills', kind: 'expense', icon: 'bills', parent: 'home',
    fields: [
      { key: 'billing_month', label: 'Billing month', type: 'text' },
      { key: 'account_no', label: 'Meter or account number', type: 'text' },
    ],
    totalRule: { kind: 'amount' },
    items: ['Electricity', 'Gas', 'Water', 'Internet', 'Mobile recharge', 'Service charge'],
  },
  { key: 'household', name: 'Household', kind: 'expense', icon: 'sparkles', parent: 'home', items: ['Cleaning', 'Repairs', 'Furniture', 'Helper'] },
  { key: 'family', name: 'Family', kind: 'expense', icon: 'users' },
  {
    key: 'school', name: 'School fees', kind: 'expense', icon: 'education', parent: 'family',
    fields: [forWhom], totalRule: { kind: 'amount' },
    items: ['Tuition', 'Books', 'Exam fees', 'Coaching', 'Uniform'],
  },
  {
    key: 'medical', name: 'Medical', kind: 'expense', icon: 'health', parent: 'family',
    fields: [forWhom, { key: 'provider', label: 'Doctor or shop', type: 'place' }], totalRule: { kind: 'amount' },
    items: ['Doctor', 'Medicine', 'Tests', 'Hospital'],
  },
  { key: 'family_support', name: 'Family support', kind: 'expense', icon: 'handshake', parent: 'family', fields: [forWhom], totalRule: { kind: 'amount' } },
  { key: 'gifts', name: 'Gifts', kind: 'expense', icon: 'gift', parent: 'family', fields: [forWhom], totalRule: { kind: 'amount' } },
  { key: 'personal', name: 'Personal', kind: 'expense', icon: 'tag' },
  { key: 'clothing', name: 'Clothing', kind: 'expense', icon: 'shirt', parent: 'personal', fields: [forWhom], totalRule: { kind: 'amount' } },
  { key: 'personal_care', name: 'Personal care', kind: 'expense', icon: 'sparkles', parent: 'personal' },
  { key: 'other', name: 'Other', kind: 'expense', icon: 'more' },
  { key: 'savings', name: 'Savings', kind: 'expense', icon: 'piggy', parent: 'other', system: 'savings' },
  { key: 'fees', name: 'Fees', kind: 'expense', icon: 'receipt', parent: 'other', system: 'fees', items: ['Cash-out fee', 'Bank charge', 'Card fee'] },
  { key: 'untracked', name: 'Untracked', kind: 'expense', icon: 'scale', parent: 'other', system: 'untracked' },
  { key: 'income_group', name: 'Income', kind: 'income', icon: 'salary' },
  { key: 'salary', name: 'Salary', kind: 'income', icon: 'salary', parent: 'income_group' },
  { key: 'business', name: 'Business', kind: 'income', icon: 'briefcase', parent: 'income_group' },
  { key: 'gift_received', name: 'Gift received', kind: 'income', icon: 'gift', parent: 'income_group' },
  { key: 'profit', name: 'Interest and profit', kind: 'income', icon: 'percent', parent: 'income_group' },
  { key: 'other_income', name: 'Other income', kind: 'income', icon: 'cash', parent: 'income_group' },
];
