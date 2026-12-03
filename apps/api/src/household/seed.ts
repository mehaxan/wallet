import { randomUUID } from 'node:crypto';
import { DEFAULT_CATEGORIES, validateSchema } from '@wallet/shared';
import type { AuditService } from '../common/audit.service';
import type { Tx, WriteContext } from '../db/db.service';
import { categories, fieldSchemas, items } from '../db/schema';

/** Default categories, fields and items for a new household (FR-CAT-1, D22). */
export async function seedHousehold(tx: Tx, ctx: WriteContext, _audit?: AuditService): Promise<void> {
  const ids = new Map<string, string>();
  for (const c of DEFAULT_CATEGORIES) ids.set(c.key, randomUUID());
  let order = 0;
  for (const c of DEFAULT_CATEGORIES) {
    const id = ids.get(c.key)!;
    const hasFields = !!c.fields?.length;
    await tx.insert(categories).values({
      id, householdId: ctx.householdId, updatedBy: ctx.userId, name: c.name, kind: c.kind, icon: c.icon,
      parentId: c.parent ? ids.get(c.parent)! : null, sortOrder: order++, system: c.system ?? null,
      fieldVersion: hasFields ? 1 : 0,
    });
    if (hasFields) {
      const schema = { fields: c.fields!, totalRule: c.totalRule ?? { kind: 'amount' as const } };
      const errs = validateSchema(schema);
      if (errs.length) throw new Error(`Bad default schema for ${c.key}: ${errs.join(', ')}`);
      await tx.insert(fieldSchemas).values({ id: randomUUID(), householdId: ctx.householdId, updatedBy: ctx.userId, categoryId: id, version: 1, ...schema });
    }
    for (const it of c.items ?? []) {
      const item = typeof it === 'string' ? { name: it } : it;
      await tx.insert(items).values({ id: randomUUID(), householdId: ctx.householdId, updatedBy: ctx.userId, categoryId: id, name: item.name, unit: item.unit ?? null });
    }
  }
}
