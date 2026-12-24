#!/bin/bash

# AutoScout Server Startup Script
# This script installs dependencies and starts both backend and frontend servers

set -e  # Exit on error

echo "🚀 AutoScout Server Startup"
echo "============================"
echo ""

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Check if node is installed
if ! command -v node &> /dev/null; then
    echo -e "${RED}❌ Node.js is not installed or not in PATH${NC}"
    echo ""
    echo "Please install Node.js:"
    echo "  - Visit: https://nodejs.org/"
    echo "  - Or use Homebrew: brew install node"
    echo "  - Or use nvm: https://github.com/nvm-sh/nvm"
    exit 1
fi

echo -e "${GREEN}✓ Node.js found:${NC} $(node --version)"
echo -e "${GREEN}✓ npm found:${NC} $(npm --version)"
echo ""

# Check if node_modules exists
if [ ! -d "node_modules" ]; then
    echo -e "${YELLOW}📦 Installing frontend dependencies...${NC}"
    npm install
    echo -e "${GREEN}✓ Frontend dependencies installed${NC}"
    echo ""
else
    echo -e "${GREEN}✓ Frontend dependencies already installed${NC}"
    echo ""
fi

# Check if backend node_modules exists
if [ ! -d "backend/node_modules" ]; then
    echo -e "${YELLOW}📦 Installing backend dependencies...${NC}"
    cd backend
    npm install
    cd ..
    echo -e "${GREEN}✓ Backend dependencies installed${NC}"
    echo ""
else
    echo -e "${GREEN}✓ Backend dependencies already installed${NC}"
    echo ""
fi

# Check if servers are already running
if lsof -ti:3001 > /dev/null 2>&1; then
    echo -e "${YELLOW}⚠️  Backend server already running on port 3001${NC}"
    read -p "Kill existing server and restart? (y/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        kill $(lsof -ti:3001) 2>/dev/null || true
        sleep 2
    else
        echo "Keeping existing backend server"
    fi
fi

if lsof -ti:5173 > /dev/null 2>&1; then
    echo -e "${YELLOW}⚠️  Frontend server already running on port 5173${NC}"
    read -p "Kill existing server and restart? (y/n) " -n 1 -r
    echo
    if [[ $REPLY =~ ^[Yy]$ ]]; then
        kill $(lsof -ti:5173) 2>/dev/null || true
        sleep 2
    else
        echo "Keeping existing frontend server"
    fi
fi

echo ""
echo -e "${GREEN}🚀 Starting servers...${NC}"
echo ""

# Start backend server in background
echo "Starting backend server on http://localhost:3001"
cd backend
node server.js > ../backend.log 2>&1 &
BACKEND_PID=$!
cd ..

# Wait a bit for backend to start
sleep 3

# Check if backend started successfully
if lsof -ti:3001 > /dev/null 2>&1; then
    echo -e "${GREEN}✓ Backend server running (PID: $BACKEND_PID)${NC}"
else
    echo -e "${RED}❌ Backend server failed to start${NC}"
    echo "Check backend.log for errors"
    exit 1
fi

# Start frontend server in background
echo "Starting frontend server on http://localhost:5173"
npm run dev > frontend.log 2>&1 &
FRONTEND_PID=$!

# Wait a bit for frontend to start
sleep 5

# Check if frontend started successfully
if lsof -ti:5173 > /dev/null 2>&1; then
    echo -e "${GREEN}✓ Frontend server running (PID: $FRONTEND_PID)${NC}"
else
    echo -e "${RED}❌ Frontend server failed to start${NC}"
    echo "Check frontend.log for errors"
    kill $BACKEND_PID 2>/dev/null || true
    exit 1
fi

echo ""
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}✅ All servers running successfully!${NC}"
echo -e "${GREEN}========================================${NC}"
echo ""
echo "📍 Backend API:  http://localhost:3001"
echo "📍 Frontend App: http://localhost:5173"
echo ""
echo "📝 Logs:"
echo "   Backend:  tail -f backend.log"
echo "   Frontend: tail -f frontend.log"
echo ""
echo "🛑 To stop servers:"
echo "   kill $BACKEND_PID $FRONTEND_PID"
echo "   Or run: ./stop-servers.sh"
echo ""
echo "🧪 To run tests:"
echo "   npm test -- budget-filtering-debug.spec.ts"
echo ""
echo "🌐 Open in browser:"
echo "   http://localhost:5173"
echo ""
echo "📊 Test the fix:"
echo "   1. Select a budget range (e.g., £10,000 - £12,500)"
echo "   2. Cars should now display correctly!"
echo ""
echo "💡 Note: Only cars priced between £11,000-£25,000 are in the dataset"
echo ""
