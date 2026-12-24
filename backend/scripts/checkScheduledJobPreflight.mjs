#!/usr/bin/env node

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ROOT_DIR,
  TIMEZONE,
  getMissingRequiredEnv,
  getMostRecentRunForSchedule,
  getScheduledJobDefinition,
  getScheduledJobDefinitions,
} from '../utils/scheduledJobs.js';

const DEFAULT_STATE_FILE = join(ROOT_DIR, '.github', 'scheduled-jobs-state.json');
const DEFAULT_TARGET = 'github-actions';
const DEFAULT_CATCH_UP_HOURS = Number(process.env.SCHEDULED_JOB_CATCH_UP_HOURS || 24);

function usage() {
  console.log(`Usage:
  node backend/scripts/checkScheduledJobPreflight.mjs --job <job-id>
  node backend/scripts/checkScheduledJobPreflight.mjs --due [--target github-actions] [--catch-up-hours 24]

Options:
  --job <job-id>       Check a single job's required environment.
  --due                Check all jobs due for the target.
  --target <name>      Filter due jobs by execution target (default: github-actions).
  --catch-up-hours <n> Consider overdue jobs only if their scheduled slot is at most n hours old.
  --state-file <path>  Override the persisted schedule state file.
  --help               Show this help message.`);
}

function parseArgs(argv) {
  const parsed = {
    due: false,
    help: false,
    jobId: null,
    target: DEFAULT_TARGET,
    catchUpHours: DEFAULT_CATCH_UP_HOURS,
    stateFile: DEFAULT_STATE_FILE,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--due':
        parsed.due = true;
        break;
      case '--help':
      case '-h':
        parsed.help = true;
        break;
      case '--job':
        parsed.jobId = argv[++i] || null;
        break;
      case '--target':
        parsed.target = argv[++i] || DEFAULT_TARGET;
        break;
      case '--catch-up-hours':
        parsed.catchUpHours = Number(argv[++i] || DEFAULT_CATCH_UP_HOURS);
        break;
      case '--state-file':
        parsed.stateFile = argv[++i] || DEFAULT_STATE_FILE;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return parsed;
}

function loadState(path) {
  if (!existsSync(path)) return { updatedAt: null, jobs: {} };
  const parsed = JSON.parse(readFileSync(path, 'utf8'));
  return {
    updatedAt: parsed.updatedAt || null,
    jobs: parsed.jobs || {},
  };
}

function isRecentEnough(scheduledFor, now, catchUpHours) {
  const ageMs = now.getTime() - new Date(scheduledFor).getTime();
  return ageMs >= 0 && ageMs <= catchUpHours * 60 * 60 * 1000;
}

function getDueJobs(state, now, target, catchUpHours) {
  return getScheduledJobDefinitions()
    .filter(job => job.targets.includes(target))
    .map(job => {
      const scheduledFor = getMostRecentRunForSchedule(job.schedule, now, job.timezone || TIMEZONE);
      const lastHandledScheduledAt = state.jobs?.[job.id]?.lastHandledScheduledAt || null;
      const due =
        Boolean(scheduledFor) &&
        isRecentEnough(scheduledFor, now, catchUpHours) &&
        (!lastHandledScheduledAt || new Date(lastHandledScheduledAt).getTime() < new Date(scheduledFor).getTime());

      return { ...job, scheduledFor, lastHandledScheduledAt, due };
    })
    .filter(job => job.due)
    .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
}

function printMissing(missingByJob) {
  console.error('[scheduled-jobs:preflight] Missing required secrets/environment variables:');
  for (const item of missingByJob) {
    console.error(`  - ${item.id}: ${item.missing.join(', ')}`);
  }
  console.error('');
  console.error('Add these in GitHub repository Settings -> Secrets and variables -> Actions.');
}

function checkJobs(jobs) {
  const missingByJob = jobs
    .map(job => ({ id: job.id, missing: getMissingRequiredEnv(job) }))
    .filter(item => item.missing.length > 0);

  if (missingByJob.length > 0) {
    printMissing(missingByJob);
    process.exit(1);
  }

  if (jobs.length === 0) {
    console.log('[scheduled-jobs:preflight] No due jobs; no required secret checks needed.');
    return;
  }

  console.log(`[scheduled-jobs:preflight] Required environment present for: ${jobs.map(job => job.id).join(', ')}`);
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help || (!args.due && !args.jobId)) {
    usage();
    return;
  }

  if (!Number.isFinite(args.catchUpHours) || args.catchUpHours <= 0) {
    throw new Error(`Invalid --catch-up-hours value: ${args.catchUpHours}`);
  }

  if (args.jobId) {
    checkJobs([getScheduledJobDefinition(args.jobId)]);
    return;
  }

  const state = loadState(args.stateFile);
  checkJobs(getDueJobs(state, new Date(), args.target, args.catchUpHours));
}

try {
  main();
} catch (error) {
  console.error(`[scheduled-jobs:preflight] ${error.message}`);
  process.exit(1);
}
