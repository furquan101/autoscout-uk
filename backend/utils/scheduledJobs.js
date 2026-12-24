import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { existsSync, unlinkSync } from 'node:fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const ROOT_DIR = join(__dirname, '..', '..');
export const TIMEZONE = 'Europe/London';

let scheduledJobDefinitions = null;

const OPENROUTER_ENV = ['OPENROUTER_API_KEY', 'VITE_OPENROUTER_API_KEY'];
const UPSTASH_ENV = ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'];
const DVSA_ENV = ['DVSA_CLIENT_ID', 'DVSA_CLIENT_SECRET', 'DVSA_API_KEY', 'DVSA_TENANT_ID'];

export class JobSkippedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'JobSkippedError';
  }
}

function hasOpenRouterKey() {
  return OPENROUTER_ENV.some(key => Boolean(process.env[key]?.trim()));
}

function envRequirementMet(requirement, env = process.env) {
  if (Array.isArray(requirement)) {
    return requirement.some(key => Boolean(env[key]?.trim()));
  }
  return Boolean(env[requirement]?.trim());
}

export function describeRequiredEnv(requirement) {
  return Array.isArray(requirement) ? requirement.join(' or ') : requirement;
}

export function getMissingRequiredEnv(definition, env = process.env) {
  return (definition.requiredEnv || [])
    .filter(requirement => !envRequirementMet(requirement, env))
    .map(describeRequiredEnv);
}

export function shortDuration(ms) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 60) return `${minutes}m`;
  return `${(minutes / 60).toFixed(1)}h`;
}

function appendLimited(current, chunk, limit = 30000) {
  const next = current + chunk.toString();
  return next.length > limit ? next.slice(next.length - limit) : next;
}

/**
 * Spawn a command as a child process.
 * Child jobs inherit the already-loaded server or workflow environment, so
 * scheduled jobs do not depend on a local backend/.env file existing.
 */
export function runCommand(command, args = [], opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: opts.cwd || ROOT_DIR,
      env: { ...process.env, ...(opts.env || {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const label = [command, ...args].join(' ');
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timeoutKillTimer = null;

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      if (timeoutKillTimer) clearTimeout(timeoutKillTimer);
      fn(value);
    };

    child.stdout.on('data', data => {
      process.stdout.write(data);
      if (opts.capture) stdout = appendLimited(stdout, data, opts.captureLimit);
    });
    child.stderr.on('data', data => {
      process.stderr.write(data);
      stderr = appendLimited(stderr, data, opts.captureLimit);
    });

    const timeout = opts.timeout || 0;
    const timer = timeout
      ? setTimeout(() => {
          const error = new Error(`${label} timed out after ${shortDuration(timeout)}`);
          child.kill('SIGTERM');
          timeoutKillTimer = setTimeout(() => child.kill('SIGKILL'), 15000);
          finish(reject, error);
        }, timeout)
      : null;

    child.on('error', error => {
      if (timer) clearTimeout(timer);
      finish(reject, error);
    });

    child.on('close', code => {
      if (timer) clearTimeout(timer);
      if (code === 0) {
        finish(resolve, { stdout, stderr });
        return;
      }
      const tail = stderr ? `: ${stderr.trim().slice(-500)}` : '';
      finish(reject, new Error(`${label} exited with code ${code}${tail}`));
    });
  });
}

export function runNodeScript(scriptPath, args = [], opts = {}) {
  return runCommand(process.execPath, [scriptPath, ...args], opts);
}

export function runNpx(args = [], opts = {}) {
  const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  return runCommand(command, args, opts);
}

/** Delete a progress file before a fresh monthly run. */
export function clearProgress(file) {
  const path = join(ROOT_DIR, file);
  if (!existsSync(path)) return;
  try {
    unlinkSync(path);
  } catch {}
}

export function getLocalParts(date, timeZone = TIMEZONE) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  }).formatToParts(date);

  const get = type => parts.find(part => part.type === type)?.value;
  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')),
    minute: Number(get('minute')),
    second: Number(get('second')),
    weekday: weekdayMap[get('weekday')],
  };
}

export function getTimeZoneOffsetMinutes(date, timeZone = TIMEZONE) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'shortOffset',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date);
  const tzName = parts.find(part => part.type === 'timeZoneName')?.value || 'GMT+0';
  const match = tzName.match(/^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/);
  if (!match) return 0;
  const sign = match[1] === '-' ? -1 : 1;
  const hours = Number(match[2] || 0);
  const minutes = Number(match[3] || 0);
  return sign * (hours * 60 + minutes);
}

export function zonedDateTimeToUtc(year, month, day, hour, minute, timeZone = TIMEZONE) {
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  const offsetMinutes = getTimeZoneOffsetMinutes(utcGuess, timeZone);
  return new Date(utcGuess.getTime() - offsetMinutes * 60000);
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseSchedule(schedule) {
  const [minuteField, hourField, dayOfMonthField, monthField, dayOfWeekField] = schedule.split(/\s+/);
  return {
    minuteField,
    hourField,
    dayOfMonthField,
    monthField,
    dayOfWeekField,
    minute: Number(minuteField),
    hour: Number(hourField),
  };
}

export function getNextRunForSchedule(schedule, timeZone = TIMEZONE) {
  const { minute, hour, dayOfMonthField, monthField, dayOfWeekField } = parseSchedule(schedule);
  if (monthField !== '*') return null;

  const now = new Date();
  const localNow = getLocalParts(now, timeZone);
  const nowMinutes = localNow.hour * 60 + localNow.minute;
  const targetMinutes = hour * 60 + minute;

  if (dayOfMonthField !== '*' && dayOfWeekField === '*') {
    let year = localNow.year;
    let month = localNow.month;

    for (let i = 0; i < 24; i++) {
      const day = Number(dayOfMonthField);
      if (day <= daysInMonth(year, month)) {
        const isFutureMonth = month > localNow.month || year > localNow.year;
        const isFutureDay = !isFutureMonth && day > localNow.day;
        const isFutureTime = !isFutureMonth && day === localNow.day && targetMinutes > nowMinutes;
        if (isFutureMonth || isFutureDay || isFutureTime) {
          return zonedDateTimeToUtc(year, month, day, hour, minute, timeZone).toISOString();
        }
      }
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
    return null;
  }

  if (dayOfMonthField === '*' && dayOfWeekField !== '*') {
    const targetWeekday = Number(dayOfWeekField);
    let daysAhead = (targetWeekday - localNow.weekday + 7) % 7;
    if (daysAhead === 0 && targetMinutes <= nowMinutes) daysAhead = 7;
    const candidateUtc = new Date(Date.UTC(localNow.year, localNow.month - 1, localNow.day + daysAhead, 12, 0, 0));
    const candidateLocal = getLocalParts(candidateUtc, timeZone);
    return zonedDateTimeToUtc(candidateLocal.year, candidateLocal.month, candidateLocal.day, hour, minute, timeZone).toISOString();
  }

  return null;
}

export function getMostRecentRunForSchedule(schedule, now = new Date(), timeZone = TIMEZONE) {
  const { minute, hour, dayOfMonthField, monthField, dayOfWeekField } = parseSchedule(schedule);
  if (monthField !== '*') return null;

  const localNow = getLocalParts(now, timeZone);

  if (dayOfMonthField !== '*' && dayOfWeekField === '*') {
    let year = localNow.year;
    let month = localNow.month;

    for (let i = 0; i < 24; i++) {
      const day = Number(dayOfMonthField);
      if (day <= daysInMonth(year, month)) {
        const candidate = zonedDateTimeToUtc(year, month, day, hour, minute, timeZone);
        if (candidate.getTime() <= now.getTime()) {
          return candidate.toISOString();
        }
      }
      month -= 1;
      if (month < 1) {
        month = 12;
        year -= 1;
      }
    }
    return null;
  }

  if (dayOfMonthField === '*' && dayOfWeekField !== '*') {
    const targetWeekday = Number(dayOfWeekField);
    let daysBehind = (localNow.weekday - targetWeekday + 7) % 7;
    let candidateUtc = new Date(Date.UTC(localNow.year, localNow.month - 1, localNow.day - daysBehind, 12, 0, 0));
    let candidateLocal = getLocalParts(candidateUtc, timeZone);
    let candidate = zonedDateTimeToUtc(
      candidateLocal.year,
      candidateLocal.month,
      candidateLocal.day,
      hour,
      minute,
      timeZone
    );

    if (candidate.getTime() > now.getTime()) {
      candidateUtc = new Date(Date.UTC(localNow.year, localNow.month - 1, localNow.day - daysBehind - 7, 12, 0, 0));
      candidateLocal = getLocalParts(candidateUtc, timeZone);
      candidate = zonedDateTimeToUtc(
        candidateLocal.year,
        candidateLocal.month,
        candidateLocal.day,
        hour,
        minute,
        timeZone
      );
    }

    return candidate.toISOString();
  }

  return null;
}

export function getScheduledJobDefinitions() {
  if (scheduledJobDefinitions) return scheduledJobDefinitions;

  scheduledJobDefinitions = [
    {
      id: 'parkersStats',
      label: 'Monthly Parkers stats scrape',
      schedule: '0 10 25 * *',
      timezone: TIMEZONE,
      description: '25th of month 10:00 UK; refreshes insurance, tax, rating and MPG data in Redis.',
      targets: ['internal', 'github-actions'],
      requiredEnv: UPSTASH_ENV,
      trackedPaths: [],
      run: async () => {
        clearProgress('backend/data/parkersProgress.json');
        await runNodeScript('backend/scripts/scrapeParkers.mjs', [], {
          timeout: 4 * 60 * 60 * 1000,
        });
      },
    },
    {
      id: 'parkersFaults',
      label: 'Monthly Parkers faults scrape',
      schedule: '0 10 26 * *',
      timezone: TIMEZONE,
      description: '26th of month 10:00 UK; refreshes known faults and weaknesses in Redis.',
      targets: ['internal', 'github-actions'],
      requiredEnv: UPSTASH_ENV,
      trackedPaths: [],
      run: async () => {
        clearProgress('backend/data/parkersFaultsProgress.json');
        await runNodeScript('backend/scripts/scrapeParkersFaults.mjs', [], {
          timeout: 9 * 60 * 60 * 1000,
        });
      },
    },
    {
      id: 'priceAnchorRefresh',
      label: 'Monthly price anchor refresh',
      schedule: '0 0 1 * *',
      timezone: TIMEZONE,
      description: '1st of month 00:00 UK; scrapes AutoTrader prices and refreshes price anchors before recommendations.',
      targets: ['internal', 'github-actions'],
      trackedPaths: [
        'data/priceAnchors.ts',
        'data/evData.ts',
        'data/priceHistory.json',
      ],
      run: async ({ target } = {}) => {
        await runNodeScript('backend/benchmark/scrapeAllPrices.mjs', [], {
          timeout: 3 * 60 * 60 * 1000,
        });
        await runNodeScript('scripts/updatePriceAnchors.mjs', [], {
          timeout: 10 * 60 * 1000,
        });

        const comparison = await runCommand(process.execPath, ['backend/benchmark/comparePrices.cjs'], {
          capture: true,
          timeout: 10 * 60 * 1000,
        });
        const mapeMatch = comparison.stdout.match(/MAPE.*?:\s*([\d.]+)%/);
        if (!mapeMatch) {
          throw new Error('Could not read MAPE from price benchmark output');
        }
        const mape = Number(mapeMatch[1]);
        if (!Number.isFinite(mape) || mape > 15) {
          throw new Error(`Price benchmark MAPE ${mapeMatch[1]}% exceeds 15% safety threshold`);
        }

        if (target === 'internal') {
          const { reloadPriceData } = await import('../services/priceJudge.js');
          reloadPriceData();
        }
      },
    },
    {
      id: 'geminiRecommendations',
      label: 'Monthly recommendations regeneration',
      schedule: '0 2 1 * *',
      timezone: TIMEZONE,
      description: '1st of month 02:00 UK; refreshes top and worst recommendation JSON.',
      targets: ['internal', 'github-actions'],
      requiredEnv: [OPENROUTER_ENV],
      trackedPaths: [
        'backend/data/precomputed/monthly-recommendations.json',
        'data/monthly-recommendations.json',
      ],
      run: async () => {
        await runNodeScript('backend/scripts/pregenerateReports.js', [], {
          timeout: 2 * 60 * 60 * 1000,
        });
      },
    },
    {
      id: 'geminiFullReports',
      label: 'Monthly full report pregeneration',
      schedule: '0 3 1 * *',
      timezone: TIMEZONE,
      description: '1st of month 03:00 UK; refreshes static car report cache.',
      targets: ['internal', 'github-actions'],
      requiredEnv: [OPENROUTER_ENV],
      trackedPaths: ['public/cache/manifest.json', 'public/cache/reports'],
      run: async () => {
        if (!hasOpenRouterKey()) {
          throw new JobSkippedError('OPENROUTER_API_KEY or VITE_OPENROUTER_API_KEY is not configured');
        }
        await runNpx(['tsx', 'scripts/pregenerateReports.ts'], {
          timeout: 4 * 60 * 60 * 1000,
          env: { LLM_REASONING_BUDGET: '8000' },
        });
      },
    },
    {
      id: 'depreciation',
      label: 'Monthly depreciation refresh',
      schedule: '0 5 1 * *',
      timezone: TIMEZONE,
      description: '1st of month 05:00 UK; scrapes AutoTrader medians and recomputes depreciation ranking.',
      targets: ['internal', 'github-actions'],
      trackedPaths: ['data/depreciationData.json'],
      run: async () => {
        await runNodeScript('backend/benchmark/scrapeDepreciation.mjs', [], {
          timeout: 4 * 60 * 60 * 1000,
        });
        await runNodeScript('backend/benchmark/computeDepreciation.mjs', [], {
          timeout: 10 * 60 * 1000,
        });
      },
    },
    {
      id: 'fuelPrices',
      label: 'Weekly fuel price refresh',
      schedule: '0 11 * * 2',
      timezone: TIMEZONE,
      description: 'Every Tuesday 11:00 UK; persists latest GOV.UK DESNZ pump prices after publication.',
      targets: ['internal', 'github-actions'],
      trackedPaths: ['backend/data/fuelPrices.json'],
      run: async () => {
        await runNodeScript('backend/scripts/refreshFuelPrices.mjs', [], {
          timeout: 10 * 60 * 1000,
        });
      },
    },
    {
      id: 'dvsaMotRefresh',
      label: 'Weekly DVSA MOT delta refresh',
      schedule: '0 9 * * 0',
      timezone: TIMEZONE,
      description: 'Every Sunday 09:00 UK; downloads DVSA delta files and merges MOT pass-rate data.',
      targets: ['internal', 'github-actions'],
      requiredEnv: DVSA_ENV,
      trackedPaths: [
        'backend/data/motPassRates.json',
        'backend/data/dvsa-processed.json',
      ],
      run: async () => {
        await runNodeScript('backend/scripts/refreshDVSAWeekly.mjs', [], {
          timeout: 4 * 60 * 60 * 1000,
        });
      },
    },
  ];

  return scheduledJobDefinitions;
}

export function getScheduledJobDefinition(id) {
  const definition = getScheduledJobDefinitions().find(job => job.id === id);
  if (!definition) {
    throw new Error(`Unknown scheduled job: ${id}`);
  }
  return definition;
}

export async function runScheduledJobById(id, context = {}) {
  const definition = getScheduledJobDefinition(id);
  await definition.run(context);
  return definition;
}
