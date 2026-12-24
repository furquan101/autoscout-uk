import cron from 'node-cron';
import {
  JobSkippedError,
  TIMEZONE,
  getNextRunForSchedule,
  getScheduledJobDefinitions,
  runNodeScript,
  shortDuration,
} from './scheduledJobs.js';

const jobs = new Map();
let schedulerStarted = false;

function isInternalSchedulerEnabled() {
  return process.env.ENABLE_INTERNAL_SCHEDULER === 'true';
}

function getNextRun(task) {
  try {
    const next = task?.getNextRun?.();
    return next ? next.toISOString() : null;
  } catch {
    return null;
  }
}

function getTaskStatus(task) {
  try {
    return task?.getStatus?.() || null;
  } catch {
    return null;
  }
}

async function executeTrackedJob(job, run) {
  if (job.running) {
    job.skippedRuns++;
    job.lastStatus = 'skipped';
    job.lastSkippedAt = new Date().toISOString();
    job.lastError = 'Previous run still in progress';
    console.warn(`[scheduler] Skipping ${job.id}; previous run is still active.`);
    return;
  }

  job.running = true;
  job.runs++;
  job.lastStatus = 'running';
  job.lastError = null;
  job.lastStartedAt = new Date().toISOString();

  console.log(`\n[scheduler] Starting ${job.label}: ${job.lastStartedAt}`);
  const started = Date.now();
  try {
    await run();
    job.successes++;
    job.lastStatus = 'success';
    job.lastSuccessAt = new Date().toISOString();
    console.log(`[scheduler] ${job.label} complete in ${shortDuration(Date.now() - started)}`);
  } catch (error) {
    if (error instanceof JobSkippedError) {
      job.skippedRuns++;
      job.lastStatus = 'skipped';
      job.lastSkippedAt = new Date().toISOString();
      job.lastError = error.message;
      console.warn(`[scheduler] ${job.label} skipped: ${error.message}`);
    } else {
      job.failures++;
      job.lastStatus = 'failure';
      job.lastFailureAt = new Date().toISOString();
      job.lastError = error?.message || String(error);
      console.error(`[scheduler] ${job.label} failed:`, job.lastError);
      if (error?.stack) console.error(error.stack);
    }
  } finally {
    job.running = false;
    job.lastFinishedAt = new Date().toISOString();
  }
}

function registerJob(definition) {
  if (jobs.has(definition.id)) return jobs.get(definition.id);

  const job = {
    id: definition.id,
    label: definition.label,
    schedule: definition.schedule,
    timezone: definition.timezone || TIMEZONE,
    description: definition.description,
    running: false,
    runs: 0,
    successes: 0,
    failures: 0,
    skippedRuns: 0,
    lastStatus: 'idle',
    lastStartedAt: null,
    lastFinishedAt: null,
    lastSuccessAt: null,
    lastFailureAt: null,
    lastSkippedAt: null,
    lastError: null,
    task: null,
  };

  job.task = cron.schedule(
    definition.schedule,
    () => executeTrackedJob(job, () => definition.run({ target: 'internal' })),
    {
      scheduled: true,
      timezone: job.timezone,
    }
  );

  jobs.set(definition.id, job);
  return job;
}

function jobSnapshot(job) {
  return {
    id: job.id,
    label: job.label,
    schedule: job.schedule,
    timezone: job.timezone,
    description: job.description,
    running: job.running,
    status: job.lastStatus,
    taskStatus: getTaskStatus(job.task),
    nextRun: getNextRunForSchedule(job.schedule, job.timezone) || getNextRun(job.task),
    lastStartedAt: job.lastStartedAt,
    lastFinishedAt: job.lastFinishedAt,
    lastSuccessAt: job.lastSuccessAt,
    lastFailureAt: job.lastFailureAt,
    lastSkippedAt: job.lastSkippedAt,
    lastError: job.lastError,
    runs: job.runs,
    successes: job.successes,
    failures: job.failures,
    skippedRuns: job.skippedRuns,
  };
}

function registerSchedulerJobs() {
  for (const definition of getScheduledJobDefinitions()) {
    if (!definition.targets.includes('internal')) continue;
    registerJob(definition);
  }
}

/**
 * Start the scheduled data refresh jobs.
 */
export const startScheduler = () => {
  if (!isInternalSchedulerEnabled()) {
    console.log('[scheduler] Internal scheduler off. Set ENABLE_INTERNAL_SCHEDULER=true to run the scheduled scrapers.');
    return;
  }

  if (schedulerStarted) {
    console.log('[scheduler] Scheduler already running');
    return;
  }

  registerSchedulerJobs();
  schedulerStarted = true;

  console.log('[scheduler] Started jobs:');
  for (const job of jobs.values()) {
    console.log(
      `   ${job.id}: ${job.description} next=${getNextRunForSchedule(job.schedule, job.timezone) || getNextRun(job.task) || 'unknown'}`
    );
  }
};

/**
 * Stop all scheduled jobs.
 */
export const stopScheduler = () => {
  for (const job of jobs.values()) {
    try {
      job.task?.stop?.();
    } catch {}
  }
  jobs.clear();
  schedulerStarted = false;
  console.log('[scheduler] Scheduler stopped');
};

/**
 * Get scheduler status for /health.
 */
export const getSchedulerStatus = () => {
  const snapshots = Object.fromEntries(
    [...jobs.entries()].map(([id, job]) => [id, jobSnapshot(job)])
  );

  const nextRun = Object.values(snapshots)
    .map(job => job.nextRun)
    .filter(Boolean)
    .sort()[0] || null;

  return {
    running: schedulerStarted,
    disabled: !isInternalSchedulerEnabled(),
    nextRun,
    jobs: snapshots,
  };
};

/**
 * Manually trigger the recommendation regeneration script.
 */
export const triggerManualRegeneration = async () => {
  console.log('[scheduler] Manual recommendation regeneration triggered...');
  const { stdout } = await runNodeScript('backend/scripts/pregenerateReports.js', [], {
    timeout: 2 * 60 * 60 * 1000,
    capture: true,
  });
  console.log('[scheduler] Manual recommendation regeneration completed');
  return { success: true, output: stdout };
};

export { getNextRunForSchedule };
