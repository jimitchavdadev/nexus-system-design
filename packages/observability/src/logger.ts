export type LogLevel = 'info' | 'warn' | 'error';

export function logJson(
  level: LogLevel,
  service: string,
  message: string,
  meta: Record<string, unknown> = {}
): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    service,
    message,
    ...meta,
  };
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else console.log(line);
}
