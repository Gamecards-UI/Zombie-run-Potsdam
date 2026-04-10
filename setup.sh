#!/usr/bin/env bash
# One-shot setup script for Zombie Survival Game
# Run from the root of zombie-survival/

set -e

echo ""
echo "🧟  Zombie Survival – Setup"
echo "======================================="

# ── Server ──────────────────────────────────────────────────────────────────
echo ""
echo "▶ Installing server dependencies…"
cd server
npm install
cd ..

# ── App ─────────────────────────────────────────────────────────────────────
echo ""
echo "▶ Installing app dependencies…"
cd app
npm install

echo ""
echo "▶ Running Expo prebuild (generates ios/ native project)…"
npx expo prebuild --platform ios --clean
cd ..

echo ""
echo "======================================="
echo "✅  Setup complete!"
echo ""
echo "Next steps:"
echo ""
echo "  1. Start the server:"
echo "     cd server && npm run dev"
echo ""
echo "  2. Update app/app.json → extra.serverUrl to your server's LAN IP"
echo "     e.g. http://192.168.1.100:4000"
echo ""
echo "  3. Build & run on iPhone 14 (requires Xcode + Apple Developer account):"
echo "     cd app && npx expo run:ios --device"
echo ""
echo "  4. Add sound files to app/assets/sounds/:"
echo "     warning_beep.mp3  damage_hit.mp3  loot_pickup.mp3"
echo "     escape_zone.mp3   countdown_low.mp3"
echo ""
echo "  5. Replace app/assets/icon.png and app/assets/splash.png with your artwork."
echo ""
