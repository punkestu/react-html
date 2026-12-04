import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export interface LoadEnvOptions {
  /** Project root directory (default: process.cwd()) */
  root?: string;
  /** Custom .env file path (resolved relative to root), or false to disable auto-loading */
  envFile?: string | false;
  /** Overwrite existing keys in process.env (default: false) */
  override?: boolean;
}

export interface LoadEnvResult {
  /** Whether an env file was found and loaded */
  loaded: boolean;
  /** Absolute path to the loaded env file, or null if skipped */
  path: string | null;
  /** Parsed key-value pairs from the env file */
  vars: Record<string, string>;
}

/**
 * Unescape double-quoted .env value sequences.
 */
function unescapeDoubleQuoted(value: string): string {
  return value
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

/**
 * Parse .env file content into key-value pairs.
 * Supports comments, `export KEY=VAL`, single/double-quoted values, and unquoted values.
 */
export function parseEnvContent(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const line = trimmed.startsWith('export ') ? trimmed.slice(7).trim() : trimmed;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    if (!key || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }

    let rawValue = line.slice(eqIndex + 1).trim();
    if (!rawValue) {
      result[key] = '';
      continue;
    }

    const quote = rawValue[0];
    if (quote === '"' || quote === "'") {
      // Find closing quote (accounting for escaped quotes in double-quoted strings)
      let closingIndex = -1;
      for (let i = 1; i < rawValue.length; i++) {
        if (quote === '"' && rawValue[i] === '\\') {
          i++; // skip escaped char
          continue;
        }
        if (rawValue[i] === quote) {
          closingIndex = i;
          break;
        }
      }

      if (closingIndex !== -1) {
        const inner = rawValue.slice(1, closingIndex);
        result[key] = quote === '"' ? unescapeDoubleQuoted(inner) : inner;
        continue;
      }
    }

    // Unquoted value: strip inline comment preceded by whitespace
    const commentMatch = rawValue.match(/\s+#/);
    if (commentMatch && commentMatch.index !== undefined) {
      rawValue = rawValue.slice(0, commentMatch.index);
    }

    result[key] = rawValue.trim();
  }

  return result;
}

/**
 * Resolve the target .env file path without reading it.
 */
export function resolveEnvFilePath(
  root: string = process.cwd(),
  envFile?: string | false
): { path: string | null; isCustom: boolean } {
  if (envFile === false) {
    return { path: null, isCustom: false };
  }

  const resolvedRoot = path.resolve(root);
  if (typeof envFile === 'string') {
    const trimmed = envFile.trim();
    if (!trimmed) {
      throw new Error('Env file path cannot be empty.');
    }
    return { path: path.resolve(resolvedRoot, trimmed), isCustom: true };
  }

  return { path: path.join(resolvedRoot, '.env'), isCustom: false };
}

/**
 * Load environment variables from a .env file into process.env.
 * - When `envFile` is omitted, auto-loads `<root>/.env` if it exists (no-op if missing).
 * - When `envFile` is a string, resolves it relative to `root` and throws if missing.
 * - When `envFile` is `false`, skips loading.
 */
export function loadEnvFile(options: LoadEnvOptions = {}): LoadEnvResult {
  const { root = process.cwd(), envFile, override = false } = options;
  const resolved = resolveEnvFilePath(root, envFile);

  if (!resolved.path) {
    return { loaded: false, path: null, vars: {} };
  }

  if (!existsSync(resolved.path)) {
    if (resolved.isCustom) {
      throw new Error(`Env file not found: ${resolved.path}`);
    }
    return { loaded: false, path: null, vars: {} };
  }

  const stat = statSync(resolved.path);
  if (!stat.isFile()) {
    if (resolved.isCustom) {
      throw new Error(`Env path is not a file: ${resolved.path}`);
    }
    return { loaded: false, path: null, vars: {} };
  }

  const content = readFileSync(resolved.path, 'utf8');
  const vars = parseEnvContent(content);

  for (const [key, value] of Object.entries(vars)) {
    if (override || process.env[key] === undefined) {
      process.env[key] = value;
    }
  }

  return {
    loaded: true,
    path: resolved.path,
    vars
  };
}
