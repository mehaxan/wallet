import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import * as OTPAuth from 'otpauth';
import { addDays, instantFor, multiplyQuantity, todayLocal, monthPeriod } from '@wallet/shared';
import { encryptSecret, hashPassword } from '../common/crypto';
import { seedHousehold } from '../household/seed';
import type { DbService } from './db.service';
import * as s from './schema';

/** Small deterministic PRNG so sample data is the same on every run. */
function rng(seed: number) {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13; x >>>= 0;
    x ^= x >> 17;
    x ^= x << 5; x >>>= 0;
    return x / 4294967296;
  };
}

/**
 * A fictional household with realistic entries, for local testing and the
 * performance gate (NFR-PRF-2): about 20 entries a day across two members
 * and every account type. Never real data.
 */
export async function seedSample(dbs: DbService, opts: { years: number; email: string; password: string }) {
  const db = dbs.db;
  const ownerId = randomUUID();
  const memberId = randomUUID();
  const householdId = randomUUID();
  const secret = new OTPAuth.Secret({ size: 20 }).base32;
  const hash = await hashPassword(opts.password);
  const today = todayLocal();
  const start = addDays(today, -Math.round(opts.years * 365));
  await dbs.write({ householdId, userId: ownerId }, async (tx) => {
    await tx.insert(s.users).values([
      { id: ownerId, email: opts.email, name: 'Owner', passwordHash: hash, totpSecretEnc: encryptSecret(secret), totpEnrolledAt: new Date().toISOString() },
      { id: memberId, email: opts.email.replace('@', '+member@'), name: 'Member', passwordHash: hash, totpSecretEnc: encryptSecret(secret), totpEnrolledAt: new Date().toISOString() },
    ]);
    await tx.insert(s.households).values({ id: householdId, name: 'Sample household', setupCompletedAt: new Date().toISOString(), updatedBy: ownerId });
    await tx.insert(s.memberships).values([
      { id: randomUUID(), householdId, userId: ownerId, role: 'owner' },
      { id: randomUUID(), householdId, userId: memberId, role: 'member' },
    ]);
    await seedHousehold(tx, { householdId, userId: ownerId });
  });
  const acc = {
    cashO: randomUUID(), cashM: randomUUID(), bank: randomUUID(), bkash: randomUUID(), card: randomUUID(), dps: randomUUID(),
  };
  await db.insert(s.accounts).values([
    { id: acc.cashO, householdId, name: 'Cash (Owner)', type: 'cash', openingBalance: 500_000, openingDate: start, sortOrder: 0 },
    { id: acc.cashM, householdId, name: 'Cash (Member)', type: 'cash', openingBalance: 300_000, openingDate: start, sortOrder: 1 },
    { id: acc.bank, householdId, name: 'Bank', type: 'bank', openingBalance: 15_000_000, openingDate: start, sortOrder: 2 },
    { id: acc.bkash, householdId, name: 'bKash', type: 'mobile_wallet', openingBalance: 200_000, openingDate: start, sortOrder: 3 },
    { id: acc.card, householdId, name: 'Credit card', type: 'credit_card', openingBalance: 0, openingDate: start, sortOrder: 4 },
    { id: acc.dps, householdId, name: 'DPS', type: 'savings', openingBalance: 5_000_000, openingDate: start, sortOrder: 5 },
  ]);
  const cats = await db.select().from(s.categories).where(eq(s.categories.householdId, householdId));
  const its = await db.select().from(s.items).where(eq(s.items.householdId, householdId));
  const cat = (name: string) => cats.find((c) => c.name === name)!;
  const itemsOf = (name: string) => its.filter((i) => i.categoryId === cat(name).id);
  const r = rng(42);
  const pick = <T>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const rows: (typeof s.transactions.$inferInsert)[] = [];
  const places = ['Mirpur', 'Farmgate', 'Dhanmondi', 'Motijheel', 'Uttara', 'Gulshan', 'Mohammadpur', 'Banani'];
  const add = (date: string, o: Partial<typeof s.transactions.$inferInsert> & { type: 'expense' | 'income' | 'transfer'; amount: number; accountId: string }) => {
    const by = r() < 0.65 ? ownerId : memberId;
    rows.push({ id: randomUUID(), householdId, occurredAt: instantFor(date, new Date(Date.parse(date + 'T12:00:00Z') - 6 * 3_600_000 + Math.floor(r() * 10 * 3_600_000))).toISOString(), localDate: date, createdBy: by, updatedBy: by, fields: {}, fieldVersion: 0, ...o });
  };
  for (let d = start; d <= today; d = addDays(d, 1)) {
    const cash = r() < 0.6 ? acc.cashO : acc.cashM;
    // Transport: several rides a day.
    for (let i = 0, n = 2 + Math.floor(r() * 5); i < n; i++) {
      const item = pick(itemsOf('Transport').filter((x) => ['Rickshaw', 'CNG', 'Bus', 'Ride share'].includes(x.name)));
      const fare = ({ Rickshaw: 3_000 + Math.floor(r() * 6) * 1_000, CNG: 15_000 + Math.floor(r() * 10) * 1_000, Bus: 2_000 + Math.floor(r() * 3) * 500, 'Ride share': 20_000 + Math.floor(r() * 20) * 1_000 } as Record<string, number>)[item.name];
      const people = r() < 0.2 ? 2 : 1;
      add(d, { type: 'expense', amount: fare * people, accountId: item.name === 'Ride share' ? acc.bkash : cash, categoryId: cat('Transport').id, itemId: item.id, fields: { from: pick(places), to: pick(places), fare, people }, fieldVersion: 1, why: 'need' });
    }
    // Groceries.
    for (let i = 0, n = Math.floor(r() * 6); i < n; i++) {
      const item = pick(itemsOf('Groceries'));
      const q = ['0.5', '1', '1.5', '2', '3'][Math.floor(r() * 5)];
      const price = 4_000 + Math.floor(r() * 60) * 1_000;
      add(d, { type: 'expense', amount: multiplyQuantity(q, price), accountId: cash, categoryId: cat('Groceries').id, itemId: item.id, fields: { quantity: q, unit: item.unit ?? 'kg', unit_price: price, shop: pick(['Shwapno', 'Agora', 'Local market', 'Meena Bazar']) }, fieldVersion: 1, why: r() < 0.85 ? 'need' : 'want' });
    }
    if (r() < 0.5) add(d, { type: 'expense', amount: 5_000 + Math.floor(r() * 40) * 1_000, accountId: cash, categoryId: cat('Eating out').id, itemId: pick(itemsOf('Eating out')).id, why: r() < 0.6 ? 'want' : 'need', fields: { people: 1 + Math.floor(r() * 3) }, fieldVersion: 1 });
    if (r() < 0.15) add(d, { type: 'expense', amount: 50_000 + Math.floor(r() * 300) * 1_000, accountId: acc.card, categoryId: cat(pick(['Clothing', 'Household', 'Personal care', 'Gifts'])).id, why: pick(['want', 'need', 'gift']) });
    if (r() < 0.08) add(d, { type: 'expense', amount: 30_000 + Math.floor(r() * 200) * 1_000, accountId: acc.bkash, categoryId: cat('Medical').id, itemId: pick(itemsOf('Medical')).id, why: r() < 0.3 ? 'emergency' : 'need' });
    const day = Number(d.slice(8, 10));
    if (day === 1) {
      add(d, { type: 'income', amount: 12_000_000, accountId: acc.bank, categoryId: cat('Salary').id, note: 'Salary' });
      add(d, { type: 'expense', amount: 3_500_000, accountId: acc.bank, categoryId: cat('Rent').id, note: 'Rent' });
      add(d, { type: 'transfer', amount: 1_000_000, accountId: acc.bank, toAccountId: acc.dps, note: 'DPS installment' });
      add(d, { type: 'transfer', amount: 2_000_000, accountId: acc.bank, toAccountId: acc.cashO, note: 'Cash withdrawal' });
      add(d, { type: 'transfer', amount: 1_000_000, accountId: acc.bank, toAccountId: acc.cashM });
      add(d, { type: 'expense', amount: 800_000, accountId: acc.bank, categoryId: cat('School fees').id, itemId: itemsOf('School fees')[0].id });
    }
    if (day === 10) for (const b of itemsOf('Bills').slice(0, 4)) add(d, { type: 'expense', amount: 80_000 + Math.floor(r() * 250) * 1_000, accountId: acc.bkash, categoryId: cat('Bills').id, itemId: b.id, fields: { billing_month: d.slice(0, 7) }, fieldVersion: 1 });
    if (day === 12) add(d, { type: 'transfer', amount: 1_000_000, accountId: acc.bank, toAccountId: acc.bkash });
    if (day === 20) add(d, { type: 'transfer', amount: 1_500_000, accountId: acc.bank, toAccountId: acc.card, note: 'Card bill' });
  }
  for (let i = 0; i < rows.length; i += 1000) await db.insert(s.transactions).values(rows.slice(i, i + 1000));
  const period = monthPeriod(start);
  for (const [name, limit] of [['Groceries', 1_800_000], ['Transport', 900_000], ['Eating out', 500_000], ['Bills', 600_000], ['Clothing', 400_000]] as const) {
    await db.insert(s.budgets).values({ id: randomUUID(), householdId, categoryId: cat(name).id, fromMonth: period.start, limit });
  }
  const [owner] = await db.select().from(s.users).where(and(eq(s.users.id, ownerId)));
  return { transactions: rows.length, email: owner.email, password: opts.password, totpSecret: secret };
}
