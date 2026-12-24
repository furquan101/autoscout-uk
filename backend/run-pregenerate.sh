#!/bin/bash

# AutoScout - Pre-generate Car Reports Quick Start
# This script runs the pre-generation process with helpful output

set -e # Exit on error

echo "========================================"
echo "AutoScout - Pre-generate Car Reports"
echo "========================================"
echo ""

# Check if we're in the right directory
if [ ! -f "server.js" ]; then
    echo "❌ Error: Must run from backend directory"
    echo "   Usage: cd backend && ./run-pregenerate.sh"
    exit 1
fi

# Check if .env file exists
if [ ! -f ".env" ] && [ ! -f "../.env" ]; then
    echo "❌ Error: .env file not found"
    echo "   Create .env file with:"
    echo "   OPENROUTER_API_KEY=your_api_key"
    exit 1
fi

# Check if OPENROUTER_API_KEY is set
if [ -z "$OPENROUTER_API_KEY" ] && [ -z "$VITE_OPENROUTER_API_KEY" ]; then
    echo "⚠️  Warning: OPENROUTER_API_KEY not set in environment"
    echo "   Loading from .env file..."
fi

echo "Starting pre-generation process..."
echo ""
echo "This will:"
echo "  1. Fetch top 10 and worst 10 cars"
echo "  2. Generate reports using OpenRouter"
echo "  3. Cache reports for instant serving"
echo ""
echo "Estimated time: 2-3 minutes"
echo "========================================"
echo ""

# Run the script
node scripts/pregenerateReports.js

# Check exit code
if [ $? -eq 0 ]; then
    echo ""
    echo "========================================"
    echo "✅ Pre-generation completed successfully!"
    echo "========================================"
    echo ""
    echo "Next steps:"
    echo "  1. Check cache status:"
    echo "     curl http://localhost:3001/api/cache-status"
    echo ""
    echo "  2. Test a car page:"
    echo "     Open http://localhost:5173 and click a top car"
    echo ""
    echo "  3. Verify instant loading (should be <1s)"
    echo ""
else
    echo ""
    echo "========================================"
    echo "❌ Pre-generation failed"
    echo "========================================"
    echo ""
    echo "Check the errors above and try again"
    exit 1
fi
