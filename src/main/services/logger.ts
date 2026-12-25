import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

export type LogLevel = 'INFO' | 'WARN' | 'ERROR';

let cachedLogFile: string | null = null;

function resolveLogFile(): string {
  if (cachedLogFile) return cachedLogFile;

  const candidates = [
    path.join(process.cwd(), 'logs', 'pgstudio.log'),
  ];
  try {
    candidates.push(path.join(app.getPath('userData'), 'logs', 'pgstudio.log'));
  } catch {
    // app may not be ready yet in edge cases
  }

  for (const filePath of candidates) {
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.appendFileSync(filePath, '');
      cachedLogFile = filePath;
      return filePath;
    } catch {
      // Try next candidate
    }
  }

  cachedLogFile = candidates[0];
  return cachedLogFile;
}

export function getLogFilePath(): string {
  return resolveLogFile();
}

function formatMeta(meta: unknown): string {
  if (meta === undefined) return '';
  if (meta instanceof Error) {
    const code = (meta as { code?: string }).code;
    const prefix = code ? `[code=${code}] ` : '';
    return ` ${prefix}${meta.stack ?? meta.message}`;
  }
  try {
    return ` ${JSON.stringify(meta)}`;
  } catch {
    return ` ${String(meta)}`;
  }
}

export function writeLog(level: LogLevel, scope: string, message: string, meta?: unknown): void {
  const line = `[${new Date().toISOString()}] [${level}] [${scope}] ${message}${formatMeta(meta)}\n`;
  try {
    fs.appendFileSync(resolveLogFile(), line, 'utf8');
  } catch {
    // Never crash the app due to logging failures
  }
  if (level === 'ERROR') {
    console.error(line.trimEnd());
  } else if (level === 'WARN') {
    console.warn(line.trimEnd());
  } else {
    console.log(line.trimEnd());
  }
}

export const logInfo = (scope: string, message: string, meta?: unknown): void =>
  writeLog('INFO', scope, message, meta);

export const logWarn = (scope: string, message: string, meta?: unknown): void =>
  writeLog('WARN', scope, message, meta);

export const logError = (scope: string, message: string, meta?: unknown): void =>
  writeLog('ERROR', scope, message, meta);
