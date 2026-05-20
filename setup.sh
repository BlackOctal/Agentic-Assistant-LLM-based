#!/bin/bash

# Jarvis AI OS - Setup Script
# Automates installation and configuration

echo "╔══════════════════════════════════════════════════════════════╗"
echo "║                                                              ║"
echo "║    AI OPERATING SYSTEM - SETUP                               ║"
echo "║        Local Personal AI Assistant                          ║"
echo "║                                                              ║"
echo "╚══════════════════════════════════════════════════════════════╝"
echo ""

# Check Python version
echo "🔍 Checking Python version..."
python_version=$(python3 --version 2>&1 | grep -oE '[0-9]+\.[0-9]+')
required_version="3.9"

if [ "$(printf '%s\n' "$required_version" "$python_version" | sort -V | head -n1)" != "$required_version" ]; then 
    echo "❌ Python 3.9+ is required. Current version: $python_version"
    exit 1
fi
echo "✅ Python $python_version detected"

# Check if Ollama is installed
echo ""
echo "🔍 Checking Ollama installation..."
if ! command -v ollama &> /dev/null; then
    echo "❌ Ollama not found"
    echo "📥 Please install Ollama from: https://ollama.ai"
    echo "   Or run: brew install ollama"
    exit 1
fi
echo "✅ Ollama is installed"

# Check if Ollama is running
echo ""
echo "🔍 Checking if Ollama is running..."
if curl -s http://localhost:11434/api/tags > /dev/null 2>&1; then
    echo "✅ Ollama is running"
else
    echo "⚠️  Ollama is not running"
    echo "🚀 Starting Ollama..."
    ollama serve &
    sleep 3
    if curl -s http://localhost:11434/api/tags > /dev/null 2>&1; then
        echo "✅ Ollama started successfully"
    else
        echo "❌ Failed to start Ollama"
        exit 1
    fi
fi

# Create virtual environment
echo ""
echo "🔧 Creating virtual environment..."
if [ ! -d "venv" ]; then
    python3 -m venv venv
    echo "✅ Virtual environment created"
else
    echo "✅ Virtual environment already exists"
fi

# Activate virtual environment
echo ""
echo "🔧 Activating virtual environment..."
source venv/bin/activate

# Upgrade pip
echo ""
echo "📦 Upgrading pip..."
pip install --upgrade pip > /dev/null 2>&1
echo "✅ Pip upgraded"

# Install Python dependencies
echo ""
echo "📦 Installing Python dependencies..."
pip install -r requirements.txt
if [ $? -eq 0 ]; then
    echo "✅ Dependencies installed successfully"
else
    echo "❌ Failed to install dependencies"
    exit 1
fi

# Create .env file if it doesn't exist
echo ""
if [ ! -f ".env" ]; then
    echo "📝 Creating .env file from template..."
    cp .env.example .env
    echo "✅ .env file created"
    echo "⚠️  Please review and customize .env before running the system"
else
    echo "✅ .env file already exists"
fi

# Create data directory
echo ""
echo "📁 Creating data directory..."
mkdir -p data
echo "✅ Data directory created"

# Check for recommended models
echo ""
echo "🤖 Checking for recommended models..."
models=$(ollama list 2>/dev/null)

if echo "$models" | grep -q "llama3.1:8b"; then
    echo "✅ llama3.1:8b found"
else
    echo "⚠️  llama3.1:8b not found"
    echo "📥 Would you like to download it now? (y/n)"
    read -r response
    if [[ "$response" == "y" ]]; then
        echo "⬇️  Downloading llama3.1:8b (this may take a while)..."
        ollama pull llama3.1:8b
    fi
fi

if echo "$models" | grep -q "deepseek-coder-v2"; then
    echo "✅ deepseek-coder-v2 found"
else
    echo "⚠️  deepseek-coder-v2 not found (recommended for coding mode)"
    echo "📥 Would you like to download it now? (y/n)"
    read -r response
    if [[ "$response" == "y" ]]; then
        echo "⬇️  Downloading deepseek-coder-v2:16b (this may take a while)..."
        ollama pull deepseek-coder-v2:16b
    fi
fi

# Final instructions
echo ""
echo "╔══════════════════════════════════════════════════════════════╗"
echo "║                                                              ║"
echo "║     ✅ SETUP COMPLETE!                                       ║"
echo "║                                                              ║"
echo "╚══════════════════════════════════════════════════════════════╝"
echo ""
echo "🚀 To start SYNC OS AI:"
echo ""
echo "   1. Activate virtual environment:"
echo "      source venv/bin/activate"
echo ""
echo "   2. Start the server:"
echo "      cd backend && python main.py"
echo ""
echo "   3. Open your browser:"
echo "      http://localhost:8000"
echo ""
echo "📚 For more information, see README.md"
echo ""
