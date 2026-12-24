#!/usr/bin/env node

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import {
  ROOT_DIR,
  TIMEZONE,
  getMostRecentRunForSchedule,
  getNextRunForSchedule,
  getScheduledJobDefinition,
  getScheduledJobDefinitions,
  runScheduledJobById,
} from '../utils/scheduledJobs.js';

const DEFAULT_STATE_FILE = join(ROOT_DIR, '.github', 'scheduled-jobs-state.json');
const DEFAULT_TARGET = 'github-actions';
const DEFAULT_CATCH_UP_HOURS = Number(process.env.SCHEDULED_JOB_CATCH_UP_HOURS || 24);

function usage() {
  console.log(`Usage:
  node backend/scripts/runScheduledJobs.mjs --list
  node backend/scripts/runScheduledJobs.mjs --job <job-id>
  node backend/scripts/runScheduledJobs.mjs --due [--target github-actions] [--catch-up-hours 24] [--dry-run]

Options:
  --list               Print known scheduled jobs.
  --job <job-id>       Run a single job immediately.
  --due                Run all jobs due for the target.
  --target <name>      Filter due jobs by execution target (default: github-actions).
  --catch-up-hours <n> Consider overdue jobs only if their scheduled slot is at most n hours old.
  --state-file <path>  Override the persisted schedule state file.
  --dry-run            Show what would run without executing jobs.
  --help               Show this help message.`);
}

function parseArgs(argv) {
  const parsed = {
    list: false,
    due: false,
    dryRun: false,
    help: false,
    jobId: null,
    target: DEFAULT_TARGET,
    catchUpHours: DEFAULT_CATCH_UP_HOURS,
    stateFile: DEFAULT_STATE_FILE,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--list':
        parsed.list = true;
        break;
      case '--due':
        parsed.due = true;
        break;
      case '--dry-run':
        parsed.dryRun = true;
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
  if (!existsSync(path)) {
    return { updatedAt: null, jobs: {} };
  }

  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8'));
    return {
      updatedAt: parsed.updatedAt || null,
      jobs: parsed.jobs || {},
    };
  } catch (error) {
    throw new Error(`Failed to parse state file ${path}: ${error.message}`);
  }
}

function saveState(path, state) {
  mkdirSync(dirname(path), { recursive: true });
  state.updatedAt = new Date().toISOString();
  writeFileSync(path, `${JSON.stringify(state, null, 2)}\n`);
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

      return {
        ...job,
        scheduledFor,
        lastHandledScheduledAt,
        due,
      };
    })
    .filter(job => job.due)
    .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor));
}

function printJobs() {
  const jobs = getScheduledJobDefinitions().map(job => ({
    id: job.id,
    schedule: job.schedule,
    targets: job.targets.join(', '),
    nextRun: getNextRunForSchedule(job.schedule, job.timezone || TIMEZONE),
    trackedPaths: job.trackedPaths,
  }));

  for (const job of jobs) {
    console.log(`${job.id}`);
    console.log(`  schedule: ${job.schedule} (${TIMEZONE})`);
    console.log(`  targets: ${job.targets}`);
    console.log(`  next run: ${job.nextRun || 'unknown'}`);
    if (job.trackedPaths.length) {
      console.log(`  tracked paths: ${job.trackedPaths.join(', ')}`);
    }
  }
}

async function runSingleJob(jobId, stateFile, dryRun) {
  const definition = getScheduledJobDefinition(jobId);
  console.log(`[scheduled-jobs] Manual run requested for ${definition.id}`);

  if (dryRun) {
    console.log(`[scheduled-jobs] Dry run: would execute ${definition.id}`);
    return;
  }

  const state = loadState(stateFile);
  const startedAt = new Date().toISOString();

  try {
    await runScheduledJobById(definition.id, { target: 'manual' });
    state.jobs[definition.id] = {
      ...(state.jobs[definition.id] || {}),
      lastManualRunAt: startedAt,
      lastManualFinishedAt: new Date().toISOString(),
      lastManualStatus: 'success',
      lastManualError: null,
    };
    console.log(`[scheduled-jobs] Manual run complete for ${definition.id}`);
  } catch (error) {
    state.jobs[definition.id] = {
      ...(state.jobs[definition.id] || {}),
      lastManualRunAt: startedAt,
      lastManualFinishedAt: new Date().toISOString(),
      lastManualStatus: 'failure',
      lastManualError: error.message,
    };
    saveState(stateFile, state);
    throw error;
  }

  saveState(stateFile, state);
}

async function runDueJobs(stateFile, target, catchUpHours, dryRun) {
  const now = new Date();
  const state = loadState(stateFile);
  const dueJobs = getDueJobs(state, now, target, catchUpHours);

  if (dueJobs.length === 0) {
    console.log(
      `[scheduled-jobs] No ${target} jobs due within the last ${catchUpHours}h.`
    );
    return;
  }

  console.log(
    `[scheduled-jobs] ${dueJobs.length} ${target} job(s) due: ${dueJobs.map(job => job.id).join(', ')}`
  );

  if (dryRun) {
    for (const job of dueJobs) {
      console.log(
        `  - ${job.id}: scheduledFor=${job.scheduledFor} lastHandled=${job.lastHandledScheduledAt || 'never'}`
      );
    }
    return;
  }

  let hadFailure = false;

  for (const job of dueJobs) {
    const startedAt = new Date().toISOString();
    console.log(`\n[scheduled-jobs] Running ${job.id} for scheduled slot ${job.scheduledFor}`);

    try {
      await runScheduledJobById(job.id, { target });
      state.jobs[job.id] = {
        ...(state.jobs[job.id] || {}),
        lastHandledScheduledAt: job.scheduledFor,
        lastRunStartedAt: startedAt,
        lastRunFinishedAt: new Date().toISOString(),
        lastStatus: 'success',
        lastError: null,
      };
      console.log(`[scheduled-jobs] ${job.id} completed successfully`);
    } catch (error) {
      hadFailure = true;
      state.jobs[job.id] = {
        ...(state.jobs[job.id] || {}),
        lastHandledScheduledAt: job.scheduledFor,
        lastRunStartedAt: startedAt,
        lastRunFinishedAt: new Date().toISOString(),
        lastStatus: 'failure',
        lastError: error.message,
      };
      console.error(`[scheduled-jobs] ${job.id} failed: ${error.message}`);
    }

    saveState(stateFile, state);
  }

  if (hadFailure) {
    process.exitCode = 1;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help || (!args.list && !args.due && !args.jobId)) {
    usage();
    return;
  }

  if (!Number.isFinite(args.catchUpHours) || args.catchUpHours <= 0) {
    throw new Error(`Invalid --catch-up-hours value: ${args.catchUpHours}`);
  }

  if (args.list) {
    printJobs();
    return;
  }

  if (args.jobId) {
    await runSingleJob(args.jobId, args.stateFile, args.dryRun);
    return;
  }

  await runDueJobs(args.stateFile, args.target, args.catchUpHours, args.dryRun);
}

main().catch(error => {
  console.error(`[scheduled-jobs] ${error.message}`);
  process.exit(1);
});
