import {
  accountBalance, addDays, budgetState, computeTotal, daysLeft, describeValues, formatPeriod, formatShort, formatTaka,
  limitFor, monthPeriod, multiplyQuantity, netWorth, parseTaka, poishaToInput, shiftMonth, summarize, toLocalDate,
  validateFieldValues, validateSchema, weekPeriod, loanDirection, loanOpening, loanTotals, type Account, type Budget, type FieldSchema, type Transaction,
} from '../index';

describe('parseTaka', () => {
  it.each([
    ['1,25,000.50', 12_500_050],
    ['125000.5', 12_500_050],
    ['৳\u2009320', 32_000],
    ['0.05', 5],
    ['−50', -5_000],
    ['  7  ', 700],
    ['0', 0],
  ])('%s → %d poisha', (input, expected) => {
    expect(parseTaka(input)).toBe(expected);
  });

  it.each(['', 'abc', '1.234', '1..2', '--1', '1e3', null])('rejects %s', (input) => {
    expect(parseTaka(input as string)).toBeNull();
  });

  it('round-trips through poishaToInput', () => {
    for (const v of [0, 5, 50, 12_500_050, -320_00, 99]) expect(parseTaka(poishaToInput(v))).toBe(v);
    expect(poishaToInput(125050)).toBe('1250.5');
  });
});

describe('formatTaka', () => {
  it('groups the South Asian way with a thin space', () => {
    expect(formatTaka(12_500_000)).toBe('৳\u20091,25,000');
    expect(formatTaka(4_825_000)).toBe('৳\u200948,250');
  });
  it('shows decimals only when not .00, unless asked', () => {
    expect(formatTaka(32_050)).toBe('৳\u2009320.50');
    expect(formatTaka(32_000)).toBe('৳\u2009320');
    expect(formatTaka(32_000, { decimals: true })).toBe('৳\u2009320.00');
  });
  it('uses + for income, a true minus for expense, no sign for transfer', () => {
    expect(formatTaka(50_000, { kind: 'income' })).toBe('+\u2009৳\u2009500');
    expect(formatTaka(32_000, { kind: 'expense' })).toBe('−\u2009৳\u2009320');
    expect(formatTaka(32_000, { kind: 'transfer' })).toBe('৳\u2009320');
    expect(formatTaka(-5_000_00)).toBe('−\u2009৳\u20095,000');
  });
  it('short labels', () => {
    expect(formatShort(12_500_000)).toBe('1.3L');
    expect(formatShort(1_200_000)).toBe('12k');
    expect(formatShort(45_000)).toBe('450');
  });
});

describe('multiplyQuantity', () => {
  it('multiplies decimal quantities without float error', () => {
    expect(multiplyQuantity('1.5', 6_000)).toBe(9_000); // 1.5 kg × ৳\u200960
    expect(multiplyQuantity('0.25', 33_333)).toBe(8_333); // rounds 8333.25 down
    expect(multiplyQuantity('0.5', 33_333)).toBe(16_667); // rounds 16666.5 up
    expect(multiplyQuantity(3, 1_250)).toBe(3_750);
    expect(multiplyQuantity('0.1', 30)).toBe(3);
  });
  it('rejects bad quantities', () => {
    expect(() => multiplyQuantity('-1', 100)).toThrow();
    expect(() => multiplyQuantity('1.2345', 100)).toThrow();
  });
});

describe('dates', () => {
  it('computes the Dhaka local date', () => {
    expect(toLocalDate('2026-12-03T17:59:59Z')).toBe('2026-12-03');
    expect(toLocalDate('2026-12-03T18:00:00Z')).toBe('2026-12-04');
  });

  it('calendar months by default', () => {
    expect(monthPeriod('2026-12-03')).toEqual({ start: '2026-12-01', end: '2027-01-01' });
    expect(monthPeriod('2027-02-28')).toEqual({ start: '2027-02-01', end: '2027-03-01' });
  });

  it('month start day 25', () => {
    expect(monthPeriod('2027-02-10', 25)).toEqual({ start: '2027-01-25', end: '2027-02-25' });
    expect(monthPeriod('2027-02-25', 25)).toEqual({ start: '2027-02-25', end: '2027-03-25' });
    expect(monthPeriod('2027-01-05', 25)).toEqual({ start: '2026-12-25', end: '2027-01-25' });
  });

  it('start days 29 to 31 clamp to short months', () => {
    expect(monthPeriod('2027-02-15', 31)).toEqual({ start: '2027-01-31', end: '2027-02-28' });
    expect(monthPeriod('2027-02-28', 31)).toEqual({ start: '2027-02-28', end: '2027-03-31' });
    expect(monthPeriod('2028-02-29', 30)).toEqual({ start: '2028-02-29', end: '2028-03-30' });
    expect(monthPeriod('2027-03-30', 30)).toEqual({ start: '2027-03-30', end: '2027-04-30' });
  });

  it('shifts months', () => {
    const p = monthPeriod('2026-12-03');
    expect(shiftMonth(p, -1)).toEqual({ start: '2026-11-01', end: '2026-12-01' });
    expect(shiftMonth(p, 2)).toEqual({ start: '2027-02-01', end: '2027-03-01' });
    expect(shiftMonth(monthPeriod('2027-01-05', 25), -1, 25)).toEqual({ start: '2026-11-25', end: '2026-12-25' });
  });

  it('weeks start on Saturday', () => {
    // 2026-12-03 is a Thursday
    expect(weekPeriod('2026-12-03')).toEqual({ start: '2026-11-28', end: '2026-12-05' });
    expect(weekPeriod('2026-12-05')).toEqual({ start: '2026-12-05', end: '2026-12-12' });
    expect(weekPeriod('2026-12-04')).toEqual({ start: '2026-11-28', end: '2026-12-05' });
  });

  it('days left counts today', () => {
    const p = monthPeriod('2026-12-31');
    expect(daysLeft('2026-12-31', p)).toBe(1);
    expect(daysLeft('2026-12-23', p)).toBe(9);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('formats periods', () => {
    expect(formatPeriod(monthPeriod('2026-12-03'))).toBe('December 2026');
    expect(formatPeriod(monthPeriod('2026-12-03', 25))).toBe('25 Nov – 24 Dec');
  });
});

describe('fields', () => {
  const groceries: FieldSchema = {
    version: 1,
    fields: [
      { key: 'quantity', label: 'Quantity', type: 'number' },
      { key: 'unit', label: 'Unit', type: 'choice', options: ['kg', 'litre'] },
      { key: 'unit_price', label: 'Price per unit', type: 'money' },
      { key: 'shop', label: 'Shop', type: 'place' },
    ],
    totalRule: { kind: 'quantity_x_unit_price', quantity: 'quantity', unitPrice: 'unit_price' },
  };
  const transport: FieldSchema = {
    version: 1,
    fields: [
      { key: 'from', label: 'From', type: 'place' },
      { key: 'to', label: 'To', type: 'place' },
      { key: 'fare', label: 'Fare per person', type: 'money' },
      { key: 'people', label: 'People', type: 'count' },
    ],
    totalRule: { kind: 'fare_x_people', fare: 'fare', people: 'people' },
  };

  it('quantity × unit price', () => {
    expect(computeTotal(groceries, { quantity: '1.5', unit_price: 6_000 })).toBe(9_000);
    expect(computeTotal(groceries, { quantity: '2' })).toBeNull();
  });

  it('fare × people', () => {
    expect(computeTotal(transport, { fare: 3_000, people: 2 })).toBe(6_000);
    expect(computeTotal(transport, { fare: 3_000 })).toBeNull();
  });

  it('an entry with no field values is always valid', () => {
    expect(validateFieldValues(groceries, {})).toEqual([]);
  });

  it('rejects unknown keys and bad values', () => {
    const errs = validateFieldValues(groceries, { quantity: 'x', unit: 'tonne', unit_price: 1.5, colour: 'red' });
    expect(errs.map((e) => e.key).sort()).toEqual(['colour', 'quantity', 'unit', 'unit_price']);
  });

  it('validates schemas the owner edits', () => {
    expect(validateSchema(groceries)).toEqual([]);
    expect(validateSchema({ fields: [{ key: 'Bad Key', label: '', type: 'text' }], totalRule: { kind: 'fare_x_people', fare: 'x', people: 'y' } })).toHaveLength(3);
  });

  it('describes a line', () => {
    const fmt = (p: number) => formatTaka(p);
    expect(describeValues(transport, { from: 'Mirpur', to: 'Farmgate', fare: 3_000, people: 2 }, fmt)).toBe('Mirpur → Farmgate · 2 people');
    expect(describeValues(groceries, { quantity: '2', unit: 'kg', unit_price: 6_000, shop: 'Shwapno' }, fmt)).toBe('2 kg × ৳\u200960 · Shwapno');
  });
});

describe('ledger', () => {
  const base = { rev: 1, createdAt: '', updatedAt: '', updatedBy: null, deletedAt: null };
  const cash: Account = { ...base, id: 'cash', name: 'Cash', type: 'cash', openingBalance: 100_000, openingDate: '2026-12-01', archived: false, sortOrder: 0 };
  const card: Account = { ...base, id: 'card', name: 'Card', type: 'credit_card', openingBalance: 0, openingDate: '2026-12-01', archived: false, sortOrder: 1 };
  const bkash: Account = { ...base, id: 'bkash', name: 'bKash', type: 'mobile_wallet', openingBalance: 0, openingDate: '2026-12-01', archived: false, sortOrder: 2 };
  const t = (o: Partial<Transaction>) => ({ type: 'expense', amount: 0, accountId: 'cash', toAccountId: null, localDate: '2026-12-03', deletedAt: null, categoryId: 'c1', ...o }) as Transaction;
  const txns = [
    t({ type: 'income', amount: 50_000 }),
    t({ type: 'expense', amount: 20_000 }),
    t({ type: 'transfer', amount: 30_000, toAccountId: 'bkash' }),
    t({ type: 'expense', amount: 1_850, accountId: 'bkash', categoryId: 'fees' }),
    t({ type: 'expense', amount: 500_000, accountId: 'card' }),
    t({ type: 'expense', amount: 99_999, deletedAt: '2026-12-03' }),
    t({ type: 'expense', amount: 7_000, localDate: '2026-11-30' }), // before opening date
  ];

  it('derives balances from the opening balance and the ledger', () => {
    expect(accountBalance(cash, txns)).toBe(100_000 + 50_000 - 20_000 - 30_000);
    expect(accountBalance(bkash, txns)).toBe(30_000 - 1_850);
    expect(accountBalance(card, txns)).toBe(-500_000);
  });

  it('net worth counts the credit card as owed', () => {
    expect(netWorth([cash, card, bkash], txns)).toBe(100_000 + 50_000 - 20_000 - 1_850 - 500_000);
  });

  it('summarises a month without counting transfers', () => {
    const s = summarize(txns, monthPeriod('2026-12-03'));
    expect(s.income).toBe(50_000);
    expect(s.expense).toBe(20_000 + 1_850 + 500_000);
    expect(s.net).toBe(50_000 - 521_850);
  });

  describe('loans and dues', () => {
    const friend: Account = { ...base, id: 'friend', name: 'Friend', type: 'loan', openingBalance: 0, openingDate: '2026-12-01', archived: false, sortOrder: 3 };
    const shop: Account = { ...base, id: 'shop', name: 'Corner shop', type: 'loan', openingBalance: loanOpening(40_000, 'you_owe'), openingDate: '2026-12-01', archived: false, sortOrder: 4 };
    const loanTxns = [
      t({ type: 'transfer', amount: 200_000, toAccountId: 'friend' }), // lent from cash
      t({ type: 'transfer', amount: 50_000, accountId: 'friend', toAccountId: 'cash' }), // part repaid
      t({ type: 'expense', amount: 12_000, accountId: 'shop' }), // groceries on credit
      t({ type: 'transfer', amount: 30_000, toAccountId: 'shop' }), // paid the shop
    ];

    it('lending, repayments and credit purchases move the signed balance', () => {
      expect(accountBalance(friend, loanTxns)).toBe(150_000);
      expect(accountBalance(shop, loanTxns)).toBe(-40_000 - 12_000 + 30_000);
      expect(loanDirection(150_000)).toBe('owes_you');
      expect(loanDirection(-1)).toBe('you_owe');
      expect(loanDirection(0)).toBe('settled');
    });

    it('lending moves money without changing net worth; only the credit purchase is spending', () => {
      const before = netWorth([cash, friend, shop], []);
      expect(before).toBe(100_000 - 40_000);
      expect(netWorth([cash, friend, shop], loanTxns)).toBe(before - 12_000);
      expect(summarize(loanTxns, monthPeriod('2026-12-03')).expense).toBe(12_000);
    });

    it('totals what is owed each way', () => {
      expect(loanTotals([150_000, -22_000, 0, 5_000])).toEqual({ owedToYou: 155_000, youOwe: 22_000, net: 133_000, open: 3 });
      expect(loanOpening(-500, 'owes_you')).toBe(500);
    });
  });

  it('budget states', () => {
    expect(budgetState(7_900, 10_000)).toBe('ok');
    expect(budgetState(8_000, 10_000)).toBe('warning');
    expect(budgetState(10_000, 10_000)).toBe('warning');
    expect(budgetState(10_001, 10_000)).toBe('over');
  });

  it('finds the limit in effect for a month', () => {
    const b = (fromMonth: string, limit: number): Budget => ({ ...base, id: fromMonth, categoryId: 'c1', fromMonth, limit });
    const list = [b('2026-10-01', 500_000), b('2026-12-01', 600_000), b('2027-02-01', 0)];
    expect(limitFor(list, 'c1', '2026-11-01')?.limit).toBe(500_000);
    expect(limitFor(list, 'c1', '2027-01-01')?.limit).toBe(600_000);
    expect(limitFor(list, 'c1', '2027-02-01')).toBeNull();
    expect(limitFor(list, 'c1', '2026-09-01')).toBeNull();
  });
});

import { dueDates, nextOccurrence, occurrences, describeSchedule } from '../index';

describe('schedules', () => {
  it('monthly on the 31st falls on the last day of short months', () => {
    const s = { freq: 'monthly' as const, day: 31, startDate: '2027-01-01' };
    expect(occurrences(s, '2027-01-01', '2027-04-30')).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
    expect(describeSchedule(s)).toBe('Last day of every month');
  });
  it('weekly on a weekday', () => {
    const s = { freq: 'weekly' as const, weekday: 6, startDate: '2026-12-01' };
    expect(occurrences(s, '2026-12-01', '2026-12-15')).toEqual(['2026-12-05', '2026-12-12']);
    expect(nextOccurrence(s, '2026-12-05')).toBe('2026-12-12');
  });
  it('every N days from the start', () => {
    const s = { freq: 'every_n_days' as const, everyDays: 10, startDate: '2026-12-01' };
    expect(occurrences(s, '2026-11-01', '2026-12-31')).toEqual(['2026-12-01', '2026-12-11', '2026-12-21', '2026-12-31']);
  });
  it('due dates start after the last handled date', () => {
    const s = { freq: 'monthly' as const, day: 5, startDate: '2026-10-01' };
    expect(dueDates(s, null, '2026-12-10')).toEqual(['2026-11-05', '2026-12-05']); // looks back 60 days at most
    expect(dueDates(s, '2026-11-05', '2026-12-10')).toEqual(['2026-12-05']);
    expect(dueDates(s, '2026-12-05', '2026-12-10')).toEqual([]);
  });
});
