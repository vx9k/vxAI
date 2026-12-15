import type { LogLevel } from "./config.js";

const LEVELS: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

export interface Logger {
  debug(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export function createLogger(level: LogLevel = "info"): Logger {
  const threshold = LEVELS[level];

  const write = (method: "debug" | "info" | "warn" | "error", message: string, meta?: Record<string, unknown>) => {
    if (LEVELS[method] < threshold) return;
    const line = `${new Date().toISOString()} [${method.toUpperCase()}] ${message}`;
    const args: unknown[] = [line];
    if (meta && Object.keys(meta).length > 0) args.push(meta);
    if (method === "error") console.error(...args);
    else if (method === "warn") console.warn(...args);
    else console.log(...args);
  };

  return {
    debug: (message, meta) => write("debug", message, meta),
    info: (message, meta) => write("info", message, meta),
    warn: (message, meta) => write("warn", message, meta),
    error: (message, meta) => write("error", message, meta),
  };
}
