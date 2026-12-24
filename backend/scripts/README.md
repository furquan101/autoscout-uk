# Backend Scripts

## Pre-generate Car Reports

### Overview

The `pregenerateReports.js` script pre-generates car reports for the most and least recommended cars, ensuring they're always instantly available without requiring fresh OpenRouter LLM calls.

### Why Pre-generate Reports?

**Problem:** When users click on top or worst recommended cars from the homepage, the system has to make a fresh OpenRouter LLM call which can take 5-10 seconds, creating a poor user experience.

**Solution:** Pre-generate reports for these high-traffic cars during off-peak hours and serve them instantly from cache.

### Benefits

- **Instant Loading**: Top/worst recommended car reports load instantly
- **Better UX**: No waiting for OpenRouter responses
- **Cost Savings**: Reduces API calls for frequently accessed cars
- **Reliability**: Reports are always available even if API has issues

### How It Works

1. **Fetches Lists**: Gets current top 10 and worst 10 cars from ranking service
2. **Generates Reports**: Calls OpenRouter for each car to generate full report
3. **Caches Data**: Stores reports in backend cache with 7-day expiry
4. **Serves Fast**: Backend API serves pre-cached reports instantly

### Usage

#### Run Manually

```bash
cd backend
npm run pregenerate-reports
```

#### Schedule with Cron (Recommended)

Add to your crontab to run weekly:

```bash
# Run every Sunday at 2 AM
0 2 * * 0 cd /path/to/AutoScout/backend && npm run pregenerate-reports >> logs/pregenerate.log 2>&1
```

Or use a scheduling service like PM2:

```bash
pm2 start scripts/pregenerateReports.js --cron "0 2 * * 0" --name "pregenerate-reports"
```

### Expected Runtime

- **Per Car**: ~5 seconds (OpenRouter LLM call)
- **20 Cars**: ~2-3 minutes total (with 2-second delays between calls)

### Requirements

- `OPENROUTER_API_KEY` environment variable must be set
- Backend server cache directory must be writable
- OpenRouter credits/quota available

### Output

```
======================================================================
PRE-GENERATING CAR REPORTS FOR TOP & WORST CARS
======================================================================

[Step 1/3] Fetching top recommended cars...
  Found 10 top cars

[Step 2/3] Fetching least recommended cars...
  Found 10 worst cars

[Step 3/3] Pre-generating reports...
  Total unique cars: 20
  Estimated time: 1.7 minutes

[1/20] Suzuki Swift
  Calling OpenRouter API for: Suzuki Swift
  Report generated in 4.8s
  ✅ Cached as: car_report_suzuki swift

[2/20] Toyota Yaris
  Calling OpenRouter API for: Toyota Yaris
  Report generated in 5.2s
  ✅ Cached as: car_report_toyota yaris

...

======================================================================
PRE-GENERATION COMPLETE
======================================================================
✅ Success: 20 reports
❌ Failed: 0 reports
📊 Total: 20 cars
⏰ Cache expiry: 7 days
======================================================================

✅ All done! Reports are now cached and ready to serve.
```

### Troubleshooting

#### Error: "OPENROUTER_API_KEY not found"

**Solution:** Ensure your `.env` file has the OpenRouter API key:

```bash
OPENROUTER_API_KEY=your_api_key_here
OPENROUTER_MODEL=google/gemini-3.1-flash-lite-preview
```

#### Error: "Request timeout"

**Cause:** OpenRouter/model provider is slow or rate limiting

**Solution:** The script has built-in 2-second delays. If issues persist, increase the delay in the script.

#### Error: "Some reports failed to generate"

**Cause:** API errors for specific cars

**Solution:** Check the logs for which cars failed. Run the script again - it will skip cached cars and retry failed ones.

### Monitoring

After running, check:

1. **Cache Hit Rate**: Monitor `X-Cache-Hit` header in `/api/car-report/:carName` responses
2. **User Experience**: Top/worst car pages should load instantly
3. **Logs**: Check for any generation errors

### Best Practices

1. **Run Weekly**: Car recommendations change slowly, weekly updates are sufficient
2. **Off-Peak Hours**: Run during low-traffic periods (e.g., 2-4 AM)
3. **Monitor API Quota**: Each run uses ~20 OpenRouter LLM calls
4. **Keep Logs**: Redirect output to log files for debugging

### Integration

The pre-generated reports are automatically used by:

- **Frontend**: `geminiService.ts` checks backend cache before calling OpenRouter
- **Backend**: `/api/car-report/:carName` endpoint serves cached reports
- **Cache**: 7-day expiry ensures reports stay fresh

### Future Improvements

- [ ] Add incremental updates (only regenerate changed cars)
- [ ] Add Slack/email notifications on completion
- [ ] Implement graceful degradation if cache expires
- [ ] Add metrics dashboard for cache hit rates
