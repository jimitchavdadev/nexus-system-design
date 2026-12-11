export interface UpstreamClients {
  fetchCore(path: string, init?: RequestInit): Promise<unknown>;
}

export async function executeBffGraphql(
  query: string,
  variables: Record<string, unknown>,
  authHeader: string | undefined,
  clients: UpstreamClients
): Promise<{ data?: unknown; errors?: Array<{ message: string }> }> {
  const headers: Record<string, string> = authHeader ? { authorization: authHeader } : {};

  if (query.includes('storefront')) {
    const cat = typeof variables.category === 'string' ? `?category=${encodeURIComponent(variables.category)}` : '';
    const [productsRes, storesRes] = await Promise.all([
      clients.fetchCore(`/api/v1/products${cat}`, { headers }) as Promise<{ items: unknown[] }>,
      clients.fetchCore('/api/v1/stores', { headers }) as Promise<{ items: unknown[] }>,
    ]);
    return {
      data: {
        storefront: {
          products: productsRes.items,
          stores: storesRes.items,
        },
      },
    };
  }

  if (query.includes('orders')) {
    const ordersRes = (await clients.fetchCore('/api/v1/orders', { headers })) as { items: unknown[] };
    return { data: { orders: ordersRes.items } };
  }

  return { errors: [{ message: 'Unsupported GraphQL operation in BFF' }] };
}
