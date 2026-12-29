#!/bin/zsh
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"
[[ -d FaceEnhanced.app ]] || ./build.sh
ditto -c -k --sequesterRsrc --keepParent FaceEnhanced.app FaceEnhanced-macOS.zip
echo "==> Created $PROJECT_DIR/FaceEnhanced-macOS.zip"
