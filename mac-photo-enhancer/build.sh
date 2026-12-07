#!/bin/zsh
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"
APP_NAME="FaceEnhanced"
APP_BUNDLE="$PROJECT_DIR/${APP_NAME}.app"
CONTENTS="$APP_BUNDLE/Contents"

echo "==> Building $APP_NAME for macOS..."
swift build -c release
BIN_DIR="$(swift build -c release --show-bin-path)"
echo "==> Assembling ${APP_NAME}.app..."
rm -rf "$APP_BUNDLE"
mkdir -p "$CONTENTS/MacOS" "$CONTENTS/Resources"
cp "$BIN_DIR/$APP_NAME" "$CONTENTS/MacOS/$APP_NAME"
for resource_bundle in "$BIN_DIR"/*.bundle; do
  [[ -e "$resource_bundle" ]] && cp -R "$resource_bundle" "$CONTENTS/Resources/"
done
cat > "$CONTENTS/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleDevelopmentRegion</key><string>en</string>
<key>CFBundleDisplayName</key><string>Face Enhanced</string>
<key>CFBundleExecutable</key><string>FaceEnhanced</string>
<key>CFBundleIdentifier</key><string>com.aiphotoenhanced.face</string>
<key>CFBundleInfoDictionaryVersion</key><string>6.0</string>
<key>CFBundleName</key><string>Face Enhanced</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>0.1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST
chmod +x "$CONTENTS/MacOS/$APP_NAME"
codesign --force --deep --sign - "$APP_BUNDLE"
echo "==> Built $APP_BUNDLE"
