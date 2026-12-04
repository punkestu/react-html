import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseEnvContent,
  loadEnvFile,
  createEngine
} from '../dist/index.js';

const execFileAsync = promisify(execFile);
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TEST_KEYS = [
  'TEST_ENV_AUTO',
  'TEST_ENV_CUSTOM',
  'TEST_ENV_EXISTING',
  'TEST_ENV_QUOTED',
  'TEST_ENV_SINGLE',
  'TEST_ENV_URL',
  'TEST_ENV_EMPTY',
  'TEST_ENV_PAGE_VAR',
  'TEST_ENV_CLI_VAR',
  'NODE_ENV'
];

describe('env loader Unit & Integration Tests', () => {
  let tempRoot;
  const savedEnv = {};

  beforeEach(async () => {
    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'react-html-env-'));
    for (const key of TEST_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(async () => {
    for (const key of TEST_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
    if (tempRoot) {
      await fs.rm(tempRoot, { recursive: true, force: true });
    }
  });

  describe('parseEnvContent', () => {
    test('parses comments, export prefix, quotes, escapes, and inline comments', () => {
      const content = [
        '# Full line comment',
        '',
        'TEST_ENV_AUTO=hello',
        'export TEST_ENV_CUSTOM=world # inline comment',
        'TEST_ENV_QUOTED="line1\\nline2\\t\\"quoted\\"" # trailing',
        "TEST_ENV_SINGLE='raw\\nvalue # not a comment'",
        'TEST_ENV_URL=postgres://user:pass@localhost:5432/db?sslmode=require',
        'TEST_ENV_EMPTY='
      ].join('\n');

      const parsed = parseEnvContent(content);
      assert.equal(parsed.TEST_ENV_AUTO, 'hello');
      assert.equal(parsed.TEST_ENV_CUSTOM, 'world');
      assert.equal(parsed.TEST_ENV_QUOTED, 'line1\nline2\t"quoted"');
      assert.equal(parsed.TEST_ENV_SINGLE, 'raw\\nvalue # not a comment');
      assert.equal(parsed.TEST_ENV_URL, 'postgres://user:pass@localhost:5432/db?sslmode=require');
      assert.equal(parsed.TEST_ENV_EMPTY, '');
    });
  });

  describe('loadEnvFile', () => {
    test('auto-loads .env when present in root', async () => {
      await fs.writeFile(path.join(tempRoot, '.env'), 'TEST_ENV_AUTO=from_default_env\n', 'utf8');
      const result = loadEnvFile({ root: tempRoot });

      assert.equal(result.loaded, true);
      assert.equal(result.path, path.join(tempRoot, '.env'));
      assert.equal(process.env.TEST_ENV_AUTO, 'from_default_env');
    });

    test('silently skips when default .env does not exist', () => {
      const result = loadEnvFile({ root: tempRoot });
      assert.equal(result.loaded, false);
      assert.equal(result.path, null);
      assert.deepEqual(result.vars, {});
    });

    test('loads custom envFile when specified', async () => {
      await fs.writeFile(path.join(tempRoot, '.env.staging'), 'TEST_ENV_CUSTOM=staging_val\n', 'utf8');
      const result = loadEnvFile({ root: tempRoot, envFile: '.env.staging' });

      assert.equal(result.loaded, true);
      assert.equal(result.path, path.join(tempRoot, '.env.staging'));
      assert.equal(process.env.TEST_ENV_CUSTOM, 'staging_val');
    });

    test('throws error when custom envFile does not exist', () => {
      assert.throws(
        () => loadEnvFile({ root: tempRoot, envFile: '.env.missing' }),
        /Env file not found/
      );
    });

    test('skips loading when envFile is false', async () => {
      await fs.writeFile(path.join(tempRoot, '.env'), 'TEST_ENV_AUTO=should_not_load\n', 'utf8');
      const result = loadEnvFile({ root: tempRoot, envFile: false });

      assert.equal(result.loaded, false);
      assert.equal(process.env.TEST_ENV_AUTO, undefined);
    });

    test('does not overwrite existing process.env values unless override is true', async () => {
      process.env.TEST_ENV_EXISTING = 'from_os';
      await fs.writeFile(path.join(tempRoot, '.env'), 'TEST_ENV_EXISTING=from_file\n', 'utf8');

      loadEnvFile({ root: tempRoot });
      assert.equal(process.env.TEST_ENV_EXISTING, 'from_os');

      loadEnvFile({ root: tempRoot, override: true });
      assert.equal(process.env.TEST_ENV_EXISTING, 'from_file');
    });
  });

  describe('Integration with build(), createEngine(), and CLI', () => {
    test('build() auto-loads .env and exposes values during SSR rendering', async () => {
      await fs.symlink(path.join(REPO_ROOT, 'node_modules'), path.join(tempRoot, 'node_modules'));
      const pagesDir = path.join(tempRoot, 'src/pages');
      await fs.mkdir(pagesDir, { recursive: true });
      await fs.writeFile(path.join(tempRoot, '.env'), 'TEST_ENV_PAGE_VAR=RenderedFromEnv\n', 'utf8');
      await fs.writeFile(
        path.join(pagesDir, 'index.tsx'),
        `import React from 'react';\nexport default function Home() { return <div>{process.env.TEST_ENV_PAGE_VAR}</div>; }\n`,
        'utf8'
      );

      const indexModuleUrl = new URL('../dist/index.js', import.meta.url).href;
      await execFileAsync(
        process.execPath,
        [
          '--input-type=module',
          '-e',
          `import { build } from ${JSON.stringify(indexModuleUrl)}; await build({ root: ${JSON.stringify(tempRoot)}, webp: false });`
        ],
        { cwd: tempRoot }
      );

      const html = await fs.readFile(path.join(tempRoot, 'dist/index.html'), 'utf8');
      assert.ok(html.includes('RenderedFromEnv'));
    });

    test('createEngine() loads .env before checking NODE_ENV', async () => {
      await fs.writeFile(path.join(tempRoot, '.env.prod'), 'NODE_ENV=production\n', 'utf8');
      const engine = createEngine({ root: tempRoot, envFile: '.env.prod' });
      assert.equal(engine.isProduction, true);
    });

    test('CLI build supports --env <file> parameter', async () => {
      await fs.symlink(path.join(REPO_ROOT, 'node_modules'), path.join(tempRoot, 'node_modules'));
      const pagesDir = path.join(tempRoot, 'src/pages');
      await fs.mkdir(pagesDir, { recursive: true });
      await fs.writeFile(path.join(tempRoot, '.env.cli'), 'TEST_ENV_CLI_VAR=CliCustomEnvValue\n', 'utf8');
      await fs.writeFile(
        path.join(pagesDir, 'index.tsx'),
        `import React from 'react';\nexport default function Home() { return <main>{process.env.TEST_ENV_CLI_VAR}</main>; }\n`,
        'utf8'
      );

      const cliBin = path.join(REPO_ROOT, 'bin/react-html.js');
      await execFileAsync(
        process.execPath,
        [cliBin, 'build', '--root', tempRoot, '--env', '.env.cli', '--no-webp'],
        { cwd: tempRoot }
      );
      const html = await fs.readFile(path.join(tempRoot, 'dist/index.html'), 'utf8');
      assert.ok(html.includes('CliCustomEnvValue'));
    });
  });
});
