#!/bin/bash
# JARVIS AI OS - Setup & Start Script
# Run this once to install, then use 'start.sh' to run

echo "╔══════════════════════════════════════════════╗"
echo "║      JARVIS AI OS - Setup Script v3.0       ║"
echo "╚══════════════════════════════════════════════╝"

# Navigate to backend directory
cd "$(dirname "$0")"

# Check Python
if ! command -v python3 &>/dev/null; then
    echo "❌ Python 3 not found. Install it from https://python.org"
    exit 1
fi

# Create venv if not exists
if [ ! -d "venv" ]; then
    echo "📦 Creating virtual environment..."
    python3 -m venv venv
fi

# Activate venv
source venv/bin/activate

# Upgrade pip
pip install --upgrade pip -q

# Install dependencies
echo "📦 Installing Python packages..."
pip install -r requirements.txt --break-system-packages 2>/dev/null || pip install -r requirements.txt

# Install Playwright browser
echo "🌐 Installing Playwright browser..."
playwright install chromium 2>/dev/null || echo "⚠️  Playwright install optional — skipping"

# Create .env if missing
if [ ! -f ".env" ]; then
    echo "📝 Creating .env file..."
    cat > .env << 'EOF'
# JARVIS AI OS Configuration
USER_NAME=Janidu
USER_EMAIL=blackawaoctal@gmail.com

# API Keys (add yours here)
GROQ_API_KEY=
GROQ_ENABLED=false
ANTHROPIC_API_KEY=
ANTHROPIC_ENABLED=false
OPENAI_API_KEY=
OPENAI_ENABLED=false

# Models (auto-detected, but you can set preferences)
DEFAULT_LOCAL_MODEL=qwen3:14b
CODING_MODEL_LOCAL=qwen3:14b
GENERAL_MODEL_LOCAL=qwen3:14b

# Voice
TTS_VOICE=en-US-GuyNeural

# Server
API_PORT=8000
API_RELOAD=False
LOG_LEVEL=INFO
EOF
    echo "✅ .env created — edit it to add your API keys"
fi

echo ""
echo "✅ Setup complete!"
echo ""
echo "🚀 Starting JARVIS..."
echo "📍 Open http://localhost:8000 in Chrome"
echo "🎤 Say 'Hey AWA' or 'Hey JARVIS' to wake the assistant"
echo ""

# Start the server
python main.py
