#!/bin/bash

# AutoScout Server Stop Script

echo "🛑 Stopping AutoScout servers..."
echo ""

# Stop backend (port 3001)
if lsof -ti:3001 > /dev/null 2>&1; then
    echo "Stopping backend server (port 3001)..."
    kill $(lsof -ti:3001) 2>/dev/null
    echo "✓ Backend server stopped"
else
    echo "Backend server not running"
fi

# Stop frontend (port 5173)
if lsof -ti:5173 > /dev/null 2>&1; then
    echo "Stopping frontend server (port 5173)..."
    kill $(lsof -ti:5173) 2>/dev/null
    echo "✓ Frontend server stopped"
else
    echo "Frontend server not running"
fi

echo ""
echo "✅ All servers stopped"
