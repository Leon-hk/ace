#!/bin/bash

set -e

# 1. Check if python3 is installed
if ! command -v python3 &> /dev/null; then
    echo "Error: python3 is not installed. Please install Python 3 first."
    exit 1
fi

# 2. Check if the venv module is available (common issue on Ubuntu/Debian)
if ! python3 -c "import venv" &> /dev/null; then
    echo "Error: Python 'venv' module is not installed."
    echo "Try running: sudo apt install python3-venv"
    exit 1
fi

# 3. Create virtual environment only if it doesn't already exist
if [ ! -d "venv" ]; then
    echo "Creating virtual environment..."
    python3 -m venv venv
else
    echo "Virtual environment 'venv' already exists. Skipping creation."
fi

# 4. Activate and install dependencies
source venv/bin/activate

echo "Upgrading pip and installing dependencies..."
pip install --upgrade pip
pip install -r requirements.txt

echo "Setup complete! Run 'source venv/bin/activate' to use the environment."
