#!/bin/bash

# Quick File Check for Jarvis AI OS

echo "🔍 Quick File Structure Check"
echo "=============================="
echo ""

# Function to check file
check_file() {
    if [ -f "$1" ]; then
        size=$(ls -lh "$1" | awk '{print $5}')
        echo "✅ $1 ($size)"
        return 0
    else
        echo "❌ $1 MISSING!"
        return 1
    fi
}

# Function to check directory
check_dir() {
    if [ -d "$1" ]; then
        count=$(find "$1" -type f | wc -l | tr -d ' ')
        echo "✅ $1/ ($count files)"
        return 0
    else
        echo "❌ $1/ MISSING!"
        return 1
    fi
}

MISSING=0

# Check main directories
check_dir "backend" || MISSING=$((MISSING+1))
check_dir "frontend" || MISSING=$((MISSING+1))

echo ""

# Check backend files
echo "Backend Files:"
check_file "backend/main.py" || MISSING=$((MISSING+1))
check_file "backend/config.py" || MISSING=$((MISSING+1))
check_file "backend/requirements.txt" || MISSING=$((MISSING+1))

echo ""

# Check frontend structure
echo "Frontend Files:"
check_file "frontend/index.html" || MISSING=$((MISSING+1))
check_dir "frontend/css" || MISSING=$((MISSING+1))
check_dir "frontend/js" || MISSING=$((MISSING+1))

echo ""

# Check CSS
echo "CSS Files:"
check_file "frontend/css/styles.css" || MISSING=$((MISSING+1))

echo ""

# Check JavaScript
echo "JavaScript Files:"
check_file "frontend/js/app.js" || MISSING=$((MISSING+1))
check_file "frontend/js/api.js" || MISSING=$((MISSING+1))
check_file "frontend/js/ui.js" || MISSING=$((MISSING+1))
check_file "frontend/js/voice.js" || MISSING=$((MISSING+1))

echo ""
echo "=============================="

if [ $MISSING -eq 0 ]; then
    echo "✅ ALL FILES PRESENT!"
    echo ""
    echo "If you're still getting 404 errors:"
    echo "1. Stop backend (Ctrl+C)"
    echo "2. Restart: cd backend && python main.py"
    echo "3. Clear browser cache"
    echo "4. Refresh browser"
else
    echo "❌ $MISSING FILE(S) MISSING!"
    echo ""
    echo "PROBLEM: Frontend files are not present."
    echo ""
    echo "SOLUTIONS:"
    echo "1. Re-download the complete project"
    echo "2. Make sure you extracted ALL files from zip"
    echo "3. Check if files are in a different location"
    echo ""
    echo "Expected structure:"
    echo "  jarvis-ai-os/"
    echo "  ├── backend/..."
    echo "  └── frontend/"
    echo "      ├── index.html"
    echo "      ├── css/styles.css"
    echo "      └── js/*.js"
    echo ""
fi

echo ""
echo "Current location: $(pwd)"
echo ""
