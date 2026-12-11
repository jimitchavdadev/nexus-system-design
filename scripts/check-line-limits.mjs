import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';

const ROOT = process.cwd();
const MAX_LINES = 200;
const EXCEPTION_MAX = 350;
const CODE_EXTS = new Set(['.ts', '.tsx', '.go', '.py']);
const IGNORE_DIRS = new Set([
  'node_modules', '.git', 'dist', 'build', 'coverage',
  'test-results', 'playwright-report', 'fixtures', 'snapshots',
]);
const IGNORE_SUFFIXES = ['.generated.ts', '.pb.go', '.d.ts'];

const violations = [];
const exceptions = [];

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (IGNORE_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full);
      continue;
    }
    if (!CODE_EXTS.has(extname(entry))) continue;
    if (IGNORE_SUFFIXES.some((s) => entry.endsWith(s))) continue;

    const text = readFileSync(full, 'utf8');
    const lines = text.split('\n').length;
    const rel = full.slice(ROOT.length + 1);
    const hasException = /@line-limit-exception:\s*.+/.test(text);

    if (lines > MAX_LINES) {
      if (hasException && lines <= EXCEPTION_MAX) {
        exceptions.push({ rel, lines });
      } else {
        violations.push({ rel, lines, hasException });
      }
    }
  }
}

walk(ROOT);

if (exceptions.length > 0) {
  console.log('Documented line-limit exceptions:');
  for (const e of exceptions) console.log(`  - ${e.rel} (${e.lines} lines)`);
}

if (violations.length > 0) {
  console.error(`Line-limit violations (> ${MAX_LINES} lines without valid exception):`);
  for (const v of violations) {
    console.error(`  - ${v.rel}: ${v.lines} lines`);
  }
  process.exit(1);
}

console.log(`Line-limit check passed (all ordinary source files <= ${MAX_LINES} lines).`);
