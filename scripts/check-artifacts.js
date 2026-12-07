#!/usr/bin/env node

/**
 * Mechanical Enforcement Gate: Repository Artifact Compliance & Lifecycle Checker
 *
 * Scans the repository for orphaned, loose, or non-compliant files based on the
 * four lifecycle states defined in docs/operations/ARTIFACT_LIFECYCLE.md:
 *   1. Active (Production code, live documentation, approved configs)
 *   2. Ephemeral / Scratchpad (Debug scripts, local test outputs - must be gitignored)
 *   3. Archived (Historical patches, past personas - quarantined in maintenance/ or history/)
 *   4. Deprecated (Stale/abandoned experiments - must be deleted)
 *
 * Exits with status code 1 if any non-compliant artifact is discovered, failing CI
 * and pre-commit checks.
 */

import { readdirSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = join(__dirname, '..');

export const ALLOWED_ROOT_DIRECTORIES = new Set([
  '.agents',
  '.aistudio',
  '.git',
  '.github',
  '.jules',
  '.pnpm-store',
  '.vercel',
  'agent',
  'api',
  'android-tv',
  'apps',
  'assets',
  'dist',
  'docs',
  'e2e-tests',
  'lib',
  'node_modules',
  'public',
  'scripts',
  'src',
]);

export const ALLOWED_ROOT_FILES = new Set([
  '.editorconfig',
  '.env.example',
  '.env.development.local',
  '.env.local',
  '.gitignore',
  '.npmrc',
  '.pnpmrc',
  '.vercelignore',
  'AGENTS.md',
  'CHANGELOG.md',
  'GEMINI.md',
  'LICENSE',
  'README.md',
  'bun.lock',
  'bun.lockb',
  'eslint.config.js',
  'eslint.config.mjs',
  'metadata.json',
  'package-lock.json',
  'package.json',
  'playwright-dyad.config.ts',
  'playwright.config.ts',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'skills-lock.json',
  'tsconfig.base.json',
  'tsconfig.json',
  'vercel.json',
  'yarn.lock',
]);

const FORBIDDEN_ROOT_PATTERNS = [
  /\.py$/i,
  /\.patch$/i,
  /\.sh$/i,
  /\.tmp$/i,
  /\.bak$/i,
  /\.log$/i,
  /^test-.*\.(js|ts|mjs)$/i,
  /^patch_.*$/i,
  /^scratch.*$/i,
  /^body\.html$/i,
  /^screenshot\.js$/i,
];

const ALLOWED_SCRIPTS_ROOT_ENTRIES = new Set([
  'check-artifacts.js',
  'maintenance',
  'package.json',
  'post-merge.sh',
  'pre-commit.sh',
  'prepare-dist.mjs',
  'run-node-tests.mjs',
  'smoke-test-deployment.mjs',
  'verify-repo-hygiene.mjs',
  'verify-api-runtime.mjs',
  'verify-vercel-output.mjs',
]);

const ALLOWED_DOCS_ROOT_DIRS = new Set([
  'api',
  'architecture',
  'decisions',
  'history',
  'operations',
  'plans',
]);

const ALLOWED_DOCS_ROOT_FILES = new Set(['README.md', 'PARETO_GUIDELINES.md']);

const FORBIDDEN_SOURCE_EXTENSIONS = [
  /\.py$/i,
  /\.patch$/i,
  /\.bak$/i,
  /\.tmp$/i,
  /\.orig$/i,
  /\.swp$/i,
];

const FORBIDDEN_SOURCE_NAMES = [
  /^scratch\./i,
  /^test-import\./i,
  /^test_leak\./i,
];

export function runArtifactChecks(label = 'Artifact Checker') {
  const violations = [];

  console.log(`🔍 [${label}] Scanning root boundary and orphaned root artifacts...`);
  for (const entry of readdirSync(rootDir)) {
    if (entry === '.DS_Store') continue;
    const fullPath = join(rootDir, entry);
    const isDirectory = statSync(fullPath).isDirectory();

    if (isDirectory) {
      if (!ALLOWED_ROOT_DIRECTORIES.has(entry)) {
        violations.push({
          category: 'ROOT_UNAUTHORIZED_DIRECTORY',
          target: `${entry}/`,
          lifecycle: 'Non-Compliant / Orphaned Directory',
          remediation: 'Remove directory or register in ALLOWED_ROOT_DIRECTORIES if legitimate. See docs/operations/ARTIFACT_LIFECYCLE.md.',
        });
      }
    } else {
      if (FORBIDDEN_ROOT_PATTERNS.some((pattern) => pattern.test(entry))) {
        violations.push({
          category: 'ROOT_FORBIDDEN_FILE_PATTERN',
          target: entry,
          lifecycle: 'Ephemeral / Orphaned Patch Artifact',
          remediation: 'Move historical patches to "scripts/maintenance/applied_patches/" or delete ephemeral scratchpads.',
        });
        continue;
      }
      if (!ALLOWED_ROOT_FILES.has(entry)) {
        violations.push({
          category: 'ROOT_ORPHANED_FILE',
          target: entry,
          lifecycle: 'Orphaned / Unapproved Root File',
          remediation: 'File is not in approved root whitelist. Move to appropriate subdirectory or delete.',
        });
      }
    }
  }

  console.log(`🔍 [${label}] Validating scripts directory compliance...`);
  const scriptsDir = join(rootDir, 'scripts');
  if (existsSync(scriptsDir)) {
    for (const entry of readdirSync(scriptsDir)) {
      if (entry === '.DS_Store') continue;
      if (!ALLOWED_SCRIPTS_ROOT_ENTRIES.has(entry)) {
        violations.push({
          category: 'SCRIPTS_UNAUTHORIZED_ENTRY',
          target: `scripts/${entry}`,
          lifecycle: 'Orphaned Script / Unapproved Runner',
          remediation: 'Only active runners are permitted at scripts/ root. Move one-off scripts to "scripts/maintenance/applied_patches/".',
        });
      }
    }
  }

  console.log(`🔍 [${label}] Validating documentation topology and asset curation...`);
  const docsDir = join(rootDir, 'docs');
  if (existsSync(docsDir)) {
    for (const entry of readdirSync(docsDir)) {
      if (entry === '.DS_Store') continue;
      const fullPath = join(docsDir, entry);
      const isDir = statSync(fullPath).isDirectory();
      if (isDir && !ALLOWED_DOCS_ROOT_DIRS.has(entry)) {
        violations.push({
          category: 'DOCS_TOPOLOGY_VIOLATION',
          target: `docs/${entry}`,
          lifecycle: 'Uncurated / Non-compliant Documentation Directory',
          remediation: 'Docs must conform to docs/README.md topology. Archive historical personas under docs/history/personas/.',
        });
      } else if (!isDir && !ALLOWED_DOCS_ROOT_FILES.has(entry)) {
        violations.push({
          category: 'DOCS_UNAUTHORIZED_FILE',
          target: `docs/${entry}`,
          lifecycle: 'Misplaced Documentation Artifact',
          remediation: 'Top-level docs are restricted to README.md and PARETO_GUIDELINES.md. File should be moved into category subdirectory.',
        });
      }
    }
  }

  console.log(`🔍 [${label}] Validating source tree purity across active codebases...`);
  const scanSourceTree = (dir) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      if (entry === 'node_modules' || entry === 'dist' || entry === '.DS_Store') continue;
      const fullPath = join(dir, entry);
      if (statSync(fullPath).isDirectory()) {
        scanSourceTree(fullPath);
      } else if (
        FORBIDDEN_SOURCE_EXTENSIONS.some((ext) => ext.test(entry)) ||
        FORBIDDEN_SOURCE_NAMES.some((namePattern) => namePattern.test(entry))
      ) {
        violations.push({
          category: 'SOURCE_PURITY_VIOLATION',
          target: relative(rootDir, fullPath),
          lifecycle: 'Ephemeral / Scratchpad Leaked into Source Tree',
          remediation: 'Remove temporary or scratchpad file from active source tree.',
        });
      }
    }
  };

  for (const folder of [
    join(rootDir, 'apps', 'web', 'src'),
    join(rootDir, 'api'),
    join(rootDir, 'lib'),
  ]) {
    scanSourceTree(folder);
  }

  if (violations.length > 0) {
    console.error(`\n❌ [${label}] Artifact lifecycle non-compliance detected!`);
    console.error('─────────────────────────────────────────────────────────────────────────────');
    for (const v of violations) {
      console.error(`  [${v.category}] ${v.target}`);
      console.error(`    State:       ${v.lifecycle}`);
      console.error(`    Remediation: ${v.remediation}\n`);
    }
    console.error('─────────────────────────────────────────────────────────────────────────────');
    console.error('📖 Refer to docs/operations/ARTIFACT_LIFECYCLE.md for full structural policies.\n');
    return false;
  }

  console.log(`✅ [${label}] All artifacts comply with repository lifecycle specifications.`);
  return true;
}

if (process.argv[1] && resolve(process.argv[1]) === __filename) {
  process.exit(runArtifactChecks('Artifact Checker') ? 0 : 1);
}
