#!/bin/bash

# Monthly car recommendations generation script
# This script can be run manually or via system cron
# Add to crontab: 0 2 1 * * /path/to/generate-monthly-cars.sh

# Get the directory where this script is located
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"

# Log file
LOG_FILE="$PROJECT_ROOT/.cursor/monthly-generation.log"

# Ensure log directory exists
mkdir -p "$(dirname "$LOG_FILE")"

# Function to log with timestamp
log() {
    echo "[$(date '+%Y-%m-%d %H:%M:%S')] $1" | tee -a "$LOG_FILE"
}

log "========================================="
log "Starting monthly car recommendations generation"
log "Project root: $PROJECT_ROOT"

# Change to project root
cd "$PROJECT_ROOT" || {
    log "ERROR: Failed to change to project root"
    exit 1
}

# Load environment variables if .env exists
if [ -f "$PROJECT_ROOT/backend/.env" ]; then
    log "Loading environment from backend/.env"
    export $(grep -v '^#' "$PROJECT_ROOT/backend/.env" | xargs)
elif [ -f "$PROJECT_ROOT/.env" ]; then
    log "Loading environment from .env"
    export $(grep -v '^#' "$PROJECT_ROOT/.env" | xargs)
else
    log "WARNING: No .env file found"
fi

# Run the generation script
log "Running pregeneration script..."
node "$PROJECT_ROOT/backend/scripts/pregenerateReports.js" 2>&1 | tee -a "$LOG_FILE"

# Check exit code
EXIT_CODE=${PIPESTATUS[0]}

if [ $EXIT_CODE -eq 0 ]; then
    log "✅ Monthly generation completed successfully"
else
    log "❌ Monthly generation failed with exit code $EXIT_CODE"
fi

log "========================================="
log ""

exit $EXIT_CODE
