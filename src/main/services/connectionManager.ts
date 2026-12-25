import { Pool, type PoolConfig } from 'pg';
import type { ConnectionConfig, ConnectionTestResult, SslMode } from '../../shared/types';
import { getStoredConnectionConfig, resolvePassword } from './credentialStore';
import { logInfo, logWarn } from './logger';

const pools = new Map<string, Pool>();
const connectionStates = new Map<string, { status: ConnectionConfig['status']; version?: string; error?: string }>();

function mapSslConfig(mode: SslMode): PoolConfig['ssl'] {
  switch (mode) {
    case 'disable':
      return false;
    case 'prefer':
    case 'require':
      return { rejectUnauthorized: false };
    case 'verify-ca':
    case 'verify-full':
      return { rejectUnauthorized: true };
  }
}

function poolKey(connectionId: string, database: string): string {
  return `${connectionId}::${database}`;
}

export function formatPgError(err: unknown, host: string, port: number): string {
  const message = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: string })?.code;
  if (code === 'ECONNREFUSED') {
    return `Connection refused at ${host}:${port}. Ensure the PostgreSQL Docker container is running and the port is published.`;
  }
  if (code === '28P01') {
    return 'Authentication failed: invalid username or password.';
  }
  if (code === '3D000') {
    return `Database does not exist on ${host}:${port}.`;
  }
  if (code === 'ETIMEDOUT' || message.includes('timeout')) {
    return `Connection timed out reaching ${host}:${port}.`;
  }
  return message;
}

export function getPool(connectionId: string, database?: string): Pool {
  const cfg = getStoredConnectionConfig(connectionId);
  if (!cfg) {
    throw new Error(`Unknown connection id: ${connectionId}`);
  }
  const dbName = database || cfg.database || 'postgres';
  const key = poolKey(connectionId, dbName);
  const existing = pools.get(key);
  if (existing) return existing;

  const password = resolvePassword(connectionId);
  const pool = new Pool({
    host: cfg.host,
    port: cfg.port,
    database: dbName,
    user: cfg.username,
    password,
    ssl: mapSslConfig(cfg.sslMode),
    max: 6,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 7_000,
    application_name: 'PostgreSQL Studio',
  });

  pool.on('error', (err) => {
    logWarn('connectionManager', `Idle pool error on ${dbName}`, {
      code: (err as { code?: string })?.code,
      message: err.message,
    });
  });

  pools.set(key, pool);
  return pool;
}

export async function testConnection(config: ConnectionConfig): Promise<ConnectionTestResult> {
  const started = Date.now();
  const password = resolvePassword(config.id, config.password);
  const tempPool = new Pool({
    host: config.host,
    port: config.port,
    database: config.database || 'postgres',
    user: config.username,
    password,
    ssl: mapSslConfig(config.sslMode),
    max: 1,
    connectionTimeoutMillis: 6_000,
  });

  try {
    const res = await tempPool.query<{ version: string; db: string }>(
      'SELECT version() AS version, current_database() AS db',
    );
    const latencyMs = Date.now() - started;
    const rawVersion = res.rows[0]?.version ?? 'PostgreSQL';
    const shortVersion = rawVersion.match(/PostgreSQL\s+[\d.]+/i)?.[0] ?? rawVersion.slice(0, 32);
    return {
      success: true,
      latencyMs,
      serverVersion: shortVersion,
      database: res.rows[0]?.db ?? config.database,
    };
  } catch (err) {
    return {
      success: false,
      latencyMs: Date.now() - started,
      error: formatPgError(err, config.host, config.port),
    };
  } finally {
    await tempPool.end().catch(() => undefined);
  }
}

export async function connectConnection(id: string): Promise<ConnectionConfig> {
  const cfg = getStoredConnectionConfig(id);
  if (!cfg) throw new Error('Connection configuration not found.');

  const pool = getPool(id, cfg.database);
  try {
    const res = await pool.query<{ version: string }>('SELECT version() AS version');
    const shortVersion =
      res.rows[0]?.version?.match(/PostgreSQL\s+[\d.]+/i)?.[0] ?? 'PostgreSQL';
    connectionStates.set(id, { status: 'connected', version: shortVersion });
    logInfo('connectionManager', `Connected to ${cfg.host}:${cfg.port}/${cfg.database} (${shortVersion})`);
    return {
      ...cfg,
      status: 'connected',
      serverVersion: shortVersion,
      lastConnectedAt: new Date().toISOString(),
    };
  } catch (err) {
    const errorMessage = formatPgError(err, cfg.host, cfg.port);
    connectionStates.set(id, { status: 'error', error: errorMessage });
    await disconnectConnection(id);
    return { ...cfg, status: 'error', errorMessage };
  }
}

export async function disconnectConnection(id: string): Promise<void> {
  const prefix = `${id}::`;
  for (const [key, pool] of Array.from(pools.entries())) {
    if (key.startsWith(prefix)) {
      pools.delete(key);
      await pool.end().catch(() => undefined);
    }
  }
  connectionStates.delete(id);
}

export function getConnectionRuntimeState(id: string) {
  return connectionStates.get(id);
}

export async function closeAllPools(): Promise<void> {
  await Promise.all(Array.from(pools.values()).map((p) => p.end().catch(() => undefined)));
  pools.clear();
  connectionStates.clear();
}
