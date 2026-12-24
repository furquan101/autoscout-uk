# Scheduled Jobs Setup

This repo now supports two scheduler modes:

1. `Internal scheduler` — the existing `node-cron` jobs inside `backend/server.js`
2. `GitHub Actions hosted scheduler` — the production path for unattended scheduling

The shared job definitions live in:

- `backend/utils/scheduledJobs.js`
- `backend/scripts/runScheduledJobs.mjs`
- `.github/workflows/scheduled-data-jobs.yml`

## Recommended: GitHub Actions hosted scheduler

This is the production path. GitHub wakes the workflow up, runs due jobs on `ubuntu-latest`, and commits tracked data outputs back to the repo. It does not require your laptop, local backend process, or a self-hosted runner.

### What it does

- GitHub wakes the workflow every hour at `:17`
- The repo checks which jobs are due in `Europe/London`
- Due jobs run on a GitHub-hosted runner
- Tracked outputs are committed back to the repo automatically
- Job state is persisted in `.github/scheduled-jobs-state.json`

### Jobs covered

- `parkersStats`
- `parkersFaults`
- `priceAnchorRefresh`
- `geminiRecommendations`
- `geminiFullReports`
- `depreciation`
- `fuelPrices`
- `dvsaMotRefresh`

### 1. Add the secrets the jobs need

Set the same secrets in GitHub Actions that the local backend uses, including whichever subset your jobs need:

- `OPENROUTER_API_KEY`
- `VITE_OPENROUTER_API_KEY` if you rely on it
- `DVSA_CLIENT_ID`
- `DVSA_CLIENT_SECRET`
- `DVSA_API_KEY`
- `DVSA_TENANT_ID`
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

The workflow runs a preflight check before executing due jobs. If a due job is missing a required secret, it fails with the exact job id and missing secret names.

### 2. Keep production backend cron disabled

`render.yaml` sets this for production so the backend does not run duplicate jobs:

```bash
ENABLE_INTERNAL_SCHEDULER=false
```

### 3. Trigger jobs manually if needed

From the GitHub Actions UI, run `Scheduled Data Jobs` and optionally pass a `job_id`, for example:

- `dvsaMotRefresh`
- `depreciation`
- `geminiRecommendations`
- `fuelPrices`

Or locally:

```bash
node backend/scripts/runScheduledJobs.mjs --list
node backend/scripts/runScheduledJobs.mjs --job depreciation
node backend/scripts/runScheduledJobs.mjs --due --target github-actions --dry-run
node backend/scripts/refreshFuelPrices.mjs --dry-run
```

## Internal scheduler mode

If you do not want GitHub Actions involved, the backend can still schedule jobs itself.

### Enable

This is the default behavior:

```bash
ENABLE_INTERNAL_SCHEDULER=true
```

### Disable

```bash
ENABLE_INTERNAL_SCHEDULER=false
```

### Health endpoint

Check:

```bash
curl http://localhost:3001/health
```

The `/health` payload includes the internal scheduler state and next run information.

## Notes

- GitHub scheduled workflows can be delayed during high-load periods, especially at the top of the hour. This workflow intentionally runs at `:17` to reduce that risk.
- The hosted workflow only auto-catches jobs whose scheduled slot is within the last `24` hours by default. That keeps it from unexpectedly replaying stale monthly jobs after a long gap. You can override the catch-up window when running manually.
- Tracked outputs are committed back to the repo automatically. Redis-backed jobs still depend on the configured Redis instance being reachable from the runner.
