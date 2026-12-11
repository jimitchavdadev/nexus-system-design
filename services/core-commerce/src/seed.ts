import { createPool, withTenantTx, withTx } from '@nexus/db';
import { loadConfig } from './config.js';
import { hashPassword } from './modules/identity/index.js';

export function assertSeedAllowed(nodeEnv = process.env.NODE_ENV ?? 'development'): void {
  if (nodeEnv === 'production') {
    throw new Error('FATAL: Refusing to seed demo credentials when NODE_ENV=production');
  }
}

async function seed() {
  assertSeedAllowed();
  const cfg = loadConfig();
  const pool = createPool(cfg.databaseUrl, 3);
  try {
    const tenant = await withTx(pool, async (c) => {
    const res = await c.query<{ id: string }>(
      `INSERT INTO tenants (slug, name) VALUES ('acme-local', 'Acme Local Commerce')
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name RETURNING id`
    );
    return res.rows[0]!.id;
  });

  await withTenantTx(pool, tenant, async (c) => {
    const pass = hashPassword('NexusPass123!');
    const roles: Array<[string, string, string]> = [
      ['admin@acme.local', 'ADMIN', 'Acme Platform Admin'],
      ['retailer@acme.local', 'RETAILER', 'Acme Store Owner'],
      ['customer@acme.local', 'CUSTOMER', 'Alice Customer'],
    ];
    const userIds: Record<string, string> = {};
    for (const [email, role, name] of roles) {
      const r = await c.query<{ id: string }>(
        `INSERT INTO users (tenant_id, email, password_hash, role, full_name)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (tenant_id, email) DO UPDATE SET full_name = EXCLUDED.full_name RETURNING id`,
        [tenant, email, pass, role, name]
      );
      userIds[role] = r.rows[0]!.id;
    }

    const existingStore = await c.query<{ id: string }>('SELECT id FROM stores LIMIT 1');
    const storeId = existingStore.rows[0]?.id ?? (
      await c.query<{ id: string }>(
        'INSERT INTO stores (tenant_id, owner_user_id, name) VALUES ($1, $2, $3) RETURNING id',
        [tenant, userIds.RETAILER, 'Acme Downtown Depot']
      )
    ).rows[0]!.id;

    const existingProducts = await c.query('SELECT id FROM products LIMIT 1');
    if (existingProducts.rows.length === 0) {
      const demo = [
        ['Industrial Thermal Printer', 'Electronics', 14900, 'SKU-PRN-01', 12],
        ['Barcode Laser Scanner', 'Electronics', 6500, 'SKU-SCN-02', 25],
        ['Heavy-Duty Packing Tape (12x)', 'Supplies', 2400, 'SKU-TAP-03', 60],
        ['Limited Reserve Pallet Jack', 'Warehouse', 39900, 'SKU-PLT-04', 1],
      ] as const;
      for (const [title, cat, price, sku, stock] of demo) {
        const p = await c.query<{ id: string }>(
          `INSERT INTO products (tenant_id, store_id, title, description, category, price_cents)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          [tenant, storeId, title, `${title} — local verified stock`, cat, price]
        );
        await c.query(
          `INSERT INTO inventory_items (tenant_id, product_id, sku_code, on_hand)
           VALUES ($1, $2, $3, $4)`,
          [tenant, p.rows[0]!.id, sku, stock]
        );
      }
    }
    });
    console.log('Seeded tenant acme-local with admin, retailer, customer, store, and 4 SKUs.');
  } finally {
    await pool.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await seed();
}
