import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, resolve, extname } from 'node:path';

const ROOT = process.cwd();
const MODULES_DIR = join(ROOT, 'services/core-commerce/src/modules');
const INTERNAL_LAYERS = new Set(['repositories', 'domain', 'services', 'routes']);
const violations = [];

function collectTsFiles(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) collectTsFiles(full, out);
    else if (extname(entry) === '.ts' || extname(entry) === '.tsx') out.push(full);
  }
  return out;
}

function getModuleInfo(filePath) {
  if (!filePath.startsWith(MODULES_DIR + '/')) return null;
  const parts = filePath.slice(MODULES_DIR.length + 1).split('/');
  return { moduleName: parts[0], layer: parts[1] ?? '' };
}

try {
  statSync(MODULES_DIR);
} catch {
  console.log('Architecture fitness: modules directory not yet created; skipping.');
  process.exit(0);
}

const files = collectTsFiles(MODULES_DIR);
const importRegex = /(?:from\s+['"](\.[^'"]+)['"]|import\s*\(\s*['"](\.[^'"]+)['"]\s*\))/g;

for (const file of files) {
  const srcInfo = getModuleInfo(file);
  if (!srcInfo) continue;
  const content = readFileSync(file, 'utf8');
  for (const match of content.matchAll(importRegex)) {
    const relImport = match[1] ?? match[2];
    const target = resolve(dirname(file), relImport);
    const dstInfo = getModuleInfo(target);
    if (!dstInfo || dstInfo.moduleName === srcInfo.moduleName) continue;
    if (INTERNAL_LAYERS.has(dstInfo.layer)) {
      violations.push(
        `${srcInfo.moduleName} illegally imports internal ${dstInfo.moduleName}/${dstInfo.layer} from ${file.slice(ROOT.length + 1)}`
      );
    }
  }
}

if (violations.length > 0) {
  console.error('Architecture fitness violations:');
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}
console.log(`Architecture fitness check passed (${files.length} module files verified).`);
