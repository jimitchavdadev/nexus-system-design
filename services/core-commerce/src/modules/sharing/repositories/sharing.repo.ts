import type { PoolClient } from 'pg';

export async function insertShortLink(
  client: PoolClient,
  tenantId: string,
  code: string,
  targetPath: string,
  createdBy: string
) {
  const res = await client.query(
    `INSERT INTO short_links (code, tenant_id, target_path, created_by)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [code, tenantId, targetPath, createdBy]
  );
  return res.rows[0];
}

export async function resolveAndIncrementLink(client: PoolClient, code: string) {
  const res = await client.query(
    'UPDATE short_links SET clicks = clicks + 1 WHERE code = $1 RETURNING *',
    [code]
  );
  return res.rows[0] ?? null;
}

export async function insertSharedDoc(
  client: PoolClient,
  input: {
    tenantId: string;
    title: string;
    docType: 'INVOICE' | 'REPORT' | 'NOTE';
    content: string;
    ttlMinutes: number;
    createdBy: string;
  }
) {
  const res = await client.query(
    `INSERT INTO shared_documents (tenant_id, title, doc_type, content, expires_at, created_by)
     VALUES ($1, $2, $3, $4, now() + ($5 || ' minutes')::interval, $6) RETURNING *`,
    [input.tenantId, input.title, input.docType, input.content, String(input.ttlMinutes), input.createdBy]
  );
  return res.rows[0];
}

export async function findActiveSharedDoc(client: PoolClient, id: string) {
  const res = await client.query(
    'SELECT * FROM shared_documents WHERE id = $1 AND expires_at > now()',
    [id]
  );
  return res.rows[0] ?? null;
}

export async function insertContact(
  client: PoolClient,
  input: {
    tenantId: string;
    ownerId: string;
    name: string;
    phone: string;
    addressLine: string;
    contactType: 'CUSTOMER_ADDRESS' | 'SUPPLIER' | 'PARTNER';
  }
) {
  const res = await client.query(
    `INSERT INTO contacts (tenant_id, owner_id, name, phone, address_line, contact_type)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [input.tenantId, input.ownerId, input.name, input.phone, input.addressLine, input.contactType]
  );
  return res.rows[0];
}

export async function listContacts(client: PoolClient, ownerId: string) {
  const res = await client.query(
    'SELECT * FROM contacts WHERE owner_id = $1 ORDER BY created_at DESC',
    [ownerId]
  );
  return res.rows;
}
