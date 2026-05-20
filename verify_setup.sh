#!/bin/bash

# Jarvis AI OS - Setup Verification Script

echo "🔍 Verifying Jarvis AI OS Setup..."
echo ""

# Check project root
if [ ! -f "START_HERE.md" ]; then
    echo "❌ Not in project root directory!"
    echo "   Please run this from the jarvis-ai-os folder"
    exit 1
fi

echo "✅ Project root directory found"
echo ""

# Check backend folder
echo "📁 Checking backend folder..."
if [ ! -d "backend" ]; then
    echo "❌ backend folder not found!"
    exit 1
fi
echo "✅ backend folder exists"

# Check backend files
cd backend || exit 1

if [ ! -f "main.py" ]; then
    echo "❌ main.py not found in backend!"
    exit 1
fi
echo "✅ main.py exists"

if [ ! -f "requirements.txt" ]; then
    echo "❌ requirements.txt not found in backend!"
    exit 1
fi
echo "✅ requirements.txt exists"

# Check if .env exists
if [ ! -f ".env" ]; then
    echo "⚠️  .env file not found"
    if [ -f ".env.example" ]; then
        echo "   Creating .env from .env.example..."
        cp .env.example .env
        echo "✅ .env created"
    else
        echo "❌ .env.example also not found!"
    fi
else
    echo "✅ .env exists"
fi

# Check virtual environment
if [ ! -d "venv" ]; then
    echo "⚠️  Virtual environment not found"
    echo "   Run: python3 -m venv venv"
else
    echo "✅ Virtual environment exists"
fi

cd .. || exit 1

# Check frontend folder structure
echo ""
echo "📁 Checking frontend folder..."
if [ ! -d "frontend" ]; then
    echo "❌ frontend folder not found!"
    echo "   Creating frontend structure..."
    mkdir -p frontend/css
    mkdir -p frontend/js
    echo "✅ frontend folders created"
fi

# Check frontend files
if [ ! -f "frontend/index.html" ]; then
    echo "❌ frontend/index.html not found!"
else
    echo "✅ frontend/index.html exists"
fi

if [ ! -f "frontend/css/styles.css" ]; then
    echo "❌ frontend/css/styles.css not found!"
else
    echo "✅ frontend/css/styles.css exists"
fi

frontend_js_files=("app.js" "api.js" "ui.js" "voice.js")
for file in "${frontend_js_files[@]}"; do
    if [ ! -f "frontend/js/$file" ]; then
        echo "❌ frontend/js/$file not found!"
    else
        echo "✅ frontend/js/$file exists"
    fi
done

# Check data folder
echo ""
echo "📁 Checking data folder..."
if [ ! -d "data" ]; then
    echo "⚠️  data folder not found (will be created on first run)"
    mkdir -p data
    echo "✅ data folder created"
else
    echo "✅ data folder exists"
fi

# Summary
echo ""
echo "══════════════════════════════════════════════════════════════"
echo "                    VERIFICATION COMPLETE                     "
echo "══════════════════════════════════════════════════════════════"
echo ""

# Check Ollama
echo "🔍 Checking Ollama..."
if command -v ollama &> /dev/null; then
    echo "✅ Ollama is installed"
    
    # Check if Ollama is running
    if curl -s http://localhost:11434/api/tags > /dev/null 2>&1; then
        echo "✅ Ollama is running"
        
        # List models
        echo ""
        echo "📦 Installed models:"
        ollama list
    else
        echo "⚠️  Ollama is not running"
        echo "   Start with: ollama serve"
    fi
else
    echo "❌ Ollama is not installed"
    echo "   Install with: brew install ollama"
fi

echo ""
echo "══════════════════════════════════════════════════════════════"
echo ""
echo "Next steps:"
echo "1. Start Ollama: ollama serve (in separate terminal)"
echo "2. Install model: ollama pull llama3.1:8b"
echo "3. Go to backend: cd backend"
echo "4. Activate venv: source venv/bin/activate"
echo "5. Install packages: pip install -r requirements.txt"
echo "6. Start server: python main.py"
echo "7. Open browser: http://localhost:8000"
echo ""
