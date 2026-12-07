#!/usr/bin/env node

/**
 * Mechanical Enforcement Gate: Repository Hygiene & Artifact Lifecycle
 *
 * Delegates to the single canonical boundary specification in ./check-artifacts.js
 * so root, scripts, docs, and source-tree allowlists stay in lockstep.
 */

import { runArtifactChecks } from './check-artifacts.js';

process.exit(runArtifactChecks('Repo Hygiene') ? 0 : 1);
