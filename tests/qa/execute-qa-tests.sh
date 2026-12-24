#!/bin/bash

###############################################################################
# AutoScout QA Test Executor Script
# Automated test execution for desktop and mobile viewports
###############################################################################

set -e

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;36m'
NC='\033[0m' # No Color

# Configuration
BASE_URL="${VITE_APP_URL:-http://localhost:5173}"
RESULTS_DIR="./qa-results"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

echo -e "${BLUE}╔════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║    AutoScout QA Test Execution            ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════════╝${NC}"
echo ""

# Create results directory
mkdir -p "$RESULTS_DIR"

# Check if server is running
echo -e "${YELLOW}→${NC} Checking if server is running..."
if curl -s --head --request GET "$BASE_URL" | grep "200" > /dev/null; then
    echo -e "${GREEN}✓${NC} Server is running at $BASE_URL"
else
    echo -e "${RED}✗${NC} Server is not running at $BASE_URL"
    echo -e "${YELLOW}  Please start the server with: npm run dev${NC}"
    exit 1
fi

# Function to test a page and extract results
test_page() {
    local page_url=$1
    local page_name=$2
    local viewport=$3
    
    echo ""
    echo -e "${YELLOW}→${NC} Testing $page_name ($viewport)..."
    
    # Use curl to check if page loads
    local status_code=$(curl -s -o /dev/null -w "%{http_code}" "$page_url")
    
    if [ "$status_code" = "200" ]; then
        echo -e "${GREEN}✓${NC} Page loads successfully"
        
        # Download the page content
        local content=$(curl -s "$page_url")
        
        # Count images in the HTML
        local img_count=$(echo "$content" | grep -o '<img' | wc -l | tr -d ' ')
        echo -e "${BLUE}ℹ${NC} Found $img_count image tags"
        
        # Check for image src attributes
        local has_images=$(echo "$content" | grep -o 'src="[^"]*"' | wc -l | tr -d ' ')
        echo -e "${BLUE}ℹ${NC} Found $has_images src attributes"
        
        if [ "$has_images" -gt 0 ]; then
            echo -e "${GREEN}✓${NC} Images are present in HTML"
        else
            echo -e "${YELLOW}⚠${NC} No image sources found (may be dynamically loaded)"
        fi
        
        # Check for key components
        if echo "$content" | grep -q "AutoScout"; then
            echo -e "${GREEN}✓${NC} AutoScout branding found"
        fi
        
        if echo "$content" | grep -q "Featured" || echo "$content" | grep -q "Recommended"; then
            echo -e "${GREEN}✓${NC} Featured content section found"
        fi
        
    else
        echo -e "${RED}✗${NC} Page failed to load (HTTP $status_code)"
    fi
}

# Test Homepage
echo ""
echo -e "${BLUE}═══════════════════════════════════════════${NC}"
echo -e "${BLUE}   Testing Homepage${NC}"
echo -e "${BLUE}═══════════════════════════════════════════${NC}"
test_page "$BASE_URL" "Homepage" "Desktop"

# Test Car Page Example
echo ""
echo -e "${BLUE}═══════════════════════════════════════════${NC}"
echo -e "${BLUE}   Testing Car Page${NC}"
echo -e "${BLUE}═══════════════════════════════════════════${NC}"
test_page "$BASE_URL/cars/toyota-yaris" "Toyota Yaris Page" "Desktop"

# Test QA Runner
echo ""
echo -e "${BLUE}═══════════════════════════════════════════${NC}"
echo -e "${BLUE}   Testing QA Test Runner${NC}"
echo -e "${BLUE}═══════════════════════════════════════════${NC}"
test_page "$BASE_URL/qa-test-runner.html" "QA Test Runner" "Desktop"

# Generate summary
echo ""
echo -e "${BLUE}╔════════════════════════════════════════════╗${NC}"
echo -e "${BLUE}║           Test Execution Summary           ║${NC}"
echo -e "${BLUE}╚════════════════════════════════════════════╝${NC}"
echo ""
echo -e "${GREEN}✓${NC} Basic connectivity tests completed"
echo -e "${BLUE}ℹ${NC} For comprehensive image testing, please:"
echo ""
echo -e "  1. Open: ${YELLOW}$BASE_URL/qa-test-runner.html${NC}"
echo -e "  2. Run tests for both Desktop and Mobile viewports"
echo -e "  3. Review the detailed results in the UI"
echo ""
echo -e "${BLUE}═══════════════════════════════════════════${NC}"
echo ""

# Open test runner in browser
if command -v open &> /dev/null; then
    echo -e "${YELLOW}→${NC} Opening QA Test Runner in browser..."
    open "$BASE_URL/qa-test-runner.html"
elif command -v xdg-open &> /dev/null; then
    echo -e "${YELLOW}→${NC} Opening QA Test Runner in browser..."
    xdg-open "$BASE_URL/qa-test-runner.html"
else
    echo -e "${YELLOW}⚠${NC} Please manually open: $BASE_URL/qa-test-runner.html"
fi

echo ""
echo -e "${GREEN}✓${NC} Test execution complete!"
echo ""
