#!/bin/bash
set -e

echo "📦 Installiere Frontend-Pakete..."
cd frontend
npm install
cd ..

echo "🐍 Richte Python-Backend ein..."
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
touch .env
cd ..

echo "✅ Alles fertig!"
echo "👉 Vergiss nicht, den OPENROUTER_API_KEY in backend/.env einzutragen."
