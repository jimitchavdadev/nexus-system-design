export interface AppConfig {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  accessTtlSeconds: number;
  refreshTtlSeconds: number;
}

export const DEV_JWT_FALLBACK = 'nexus-local-dev-jwt-secret-change-in-prod-256bit';
export const DEV_DB_FALLBACK = 'postgres://nexus_app:nexus_app_dev@127.0.0.1:5432/nexus_dev';

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const jwtSecret = env.JWT_SECRET ?? DEV_JWT_FALLBACK;
  const databaseUrl = env.DATABASE_URL ?? DEV_DB_FALLBACK;

  if (nodeEnv === 'production') {
    if (!env.JWT_SECRET || jwtSecret === DEV_JWT_FALLBACK || jwtSecret.length < 32) {
      throw new Error('FATAL: Production requires a strong explicit JWT_SECRET (>= 32 chars)');
    }
    if (!env.DATABASE_URL || databaseUrl.includes('nexus_app_dev')) {
      throw new Error('FATAL: Production requires an explicit non-default DATABASE_URL');
    }
  }

  return {
    nodeEnv,
    port: Number(env.CORE_COMMERCE_PORT ?? 8101),
    databaseUrl,
    jwtSecret,
    accessTtlSeconds: Number(env.JWT_ACCESS_TTL_SECONDS ?? 900),
    refreshTtlSeconds: Number(env.JWT_REFRESH_TTL_SECONDS ?? 604800),
  };
}
