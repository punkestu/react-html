import fs from 'node:fs/promises';
import path from 'node:path';
import { build } from '../index.js';
import { createDevServer } from '../server/dev-server.js';
import { launchDocsTui } from './tui-docs.js';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export async function runCli(args: string[] = process.argv.slice(2)): Promise<void> {
  const command = args[0] || 'help';

  function getArgValue(flag: string): string | undefined {
    const idx = args.indexOf(flag);
    return idx !== -1 && args[idx + 1] ? args[idx + 1] : undefined;
  }

  const hasFlag = (flag: string) => args.includes(flag);

  if (hasFlag('--help') || hasFlag('-h') || command === 'help') {
    console.log(`
react-html - Engine to convert React to pure HTML with reactive islands

Usage:
  react-html <command> [options]

Commands:
  build         Compile pages into pure HTML & bundle reactive islands
  dev           Start live preview development server with auto-rebuild
  docs          Browse interactive documentation in Terminal UI (TUI)
  help          Show this help message

Options:
  --pages <dir>             Pages directory (default: src/pages or pages)
  --out <dir>               Output directory (default: dist)
  --port <number>           Dev server port (default: 3000)
  --host <string>           Dev server host (default: localhost)
  --client-runtime <type>   Island hydration runtime ('react' | 'preact', default: 'react')
  --preact                  Shortcut for '--client-runtime preact' (ultra-light ~4 KB runtime)
  --no-minify               Disable minification for island bundles
  --no-webp                 Disable automatic WebP image conversion on build
  --webp-quality <number>   WebP quality from 1 to 100 (default: 80)
  --env <file>              Custom .env file path (default: .env if present)
  --root <path>             Project root directory (default: cwd)

Docs Options:
  react-html docs              Launch interactive Terminal UI
  react-html docs --all        Print complete manual to terminal
  react-html docs <section>    Print a specific section (e.g. islands, api, cli)
`);
    return;
  }

  if (hasFlag('--version') || hasFlag('-v')) {
    console.log(`react-html v0.1.1`);
    return;
  }

  const root = getArgValue('--root') || process.cwd();
  const pagesDir = getArgValue('--pages');
  const outDir = getArgValue('--out') || 'dist';
  const minify = !hasFlag('--no-minify');
  const clientRuntime = (hasFlag('--preact') || getArgValue('--client-runtime') === 'preact')
    ? 'preact'
    : 'react';
  const disableWebp = hasFlag('--no-webp') || getArgValue('--webp') === 'false';
  const webpQualityStr = getArgValue('--webp-quality');
  const webpQuality = webpQualityStr ? parseInt(webpQualityStr, 10) : undefined;
  const webp = disableWebp ? false : (webpQuality ? { quality: webpQuality } : true);

  let envFile: string | undefined;
  for (const flag of ['--env', '--env-file']) {
    const eqPrefix = `${flag}=`;
    const eqArg = args.find(a => a.startsWith(eqPrefix));
    if (eqArg !== undefined) {
      const val = eqArg.slice(eqPrefix.length);
      if (!val) {
        console.error(`❌ [react-html] Missing file path for ${flag}.`);
        process.exit(1);
      }
      envFile = val;
      break;
    }
    if (hasFlag(flag)) {
      const val = getArgValue(flag);
      if (!val || val.startsWith('-')) {
        console.error(`❌ [react-html] Missing file path for ${flag}.`);
        process.exit(1);
      }
      envFile = val;
      break;
    }
  }

  if (command === 'build') {
    console.log(`\n🚀 [react-html] Building static site (${clientRuntime === 'preact' ? '⚡ Preact Ultra-Light' : 'React 19'})...`);
    const startTime = Date.now();
    try {
      const result = await build({
        root,
        pagesDir,
        outDir,
        minify,
        clientRuntime,
        webp,
        envFile
      });
      console.log(`✅ [react-html] Build successful in ${Date.now() - startTime}ms`);
      console.log(`📄 Pages compiled (${result.pages.length}):`);
      result.pages.forEach(p => {
        console.log(`   - ${path.relative(root, p.output)}`);
      });

      if (result.images && result.images.length > 0) {
        const totalOrig = result.images.reduce((sum, img) => sum + img.originalSize, 0);
        const totalWebp = result.images.reduce((sum, img) => sum + img.webpSize, 0);
        const totalSaved = Math.max(0, totalOrig - totalWebp);
        const totalPct = totalOrig > 0 ? ((totalSaved / totalOrig) * 100).toFixed(0) : '0';

        console.log(`🖼️  WebP images optimized (${result.images.length}) - saved ${formatBytes(totalSaved)} (${totalPct}%):`);
        for (const img of result.images) {
          const relOut = path.relative(root, img.outputPath);
          console.log(`   - ${relOut} (${formatBytes(img.webpSize)}, saved ${img.savedPercentage.toFixed(0)}%)`);
        }
      }

      if (result.islands.length > 0) {
        console.log(`🏝️  Reactive islands bundled (${result.islands.length}):`);
        for (const isl of result.islands) {
          let sizeStr = '';
          try {
            const st = await fs.stat(isl);
            sizeStr = ` (${formatBytes(st.size)})`;
          } catch {
            // ignore
          }
          const isChunk = isl.includes('/chunks/') || isl.includes('\\chunks\\');
          const chunkLabel = isChunk ? ' [shared chunk]' : '';
          console.log(`   - ${path.relative(root, isl)}${sizeStr}${chunkLabel}`);
        }
      } else {
        console.log(`✨ Pure 100% HTML generated (0 KB JavaScript overhead)`);
      }
    } catch (err: any) {
      console.error(`❌ [react-html] Build failed:`, err?.message || err);
      process.exit(1);
    }
  } else if (command === 'dev') {
    const port = parseInt(getArgValue('--port') || '3000', 10);
    const host = getArgValue('--host') || 'localhost';
    try {
      await createDevServer({
        root,
        pagesDir,
        outDir,
        port,
        host,
        envFile
      });
    } catch (err: any) {
      console.error(`❌ [react-html] Dev server failed:`, err?.message || err);
      process.exit(1);
    }
  } else if (command === 'docs') {
    try {
      await launchDocsTui(args[1]);
    } catch (err: any) {
      console.error(`❌ [react-html] Docs error:`, err?.message || err);
      process.exit(1);
    }
  } else {
    console.error(`Unknown command "${command}". Run "react-html --help" for available commands.`);
    process.exit(1);
  }
}

// Direct invocation check
if (import.meta.url === `file://${process.argv[1]}`) {
  runCli();
}
