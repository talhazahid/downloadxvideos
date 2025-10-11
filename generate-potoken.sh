#!/bin/bash
# Generate YouTube PO Token for yt-dlp
# This bypasses bot detection

echo "Generating PO Token..."
python3 -m yt_dlp --extractor-args "youtube:player_client=ios" \
  --print-to-file "youtube:player_skip=webpage" po_token.txt \
  "https://www.youtube.com/watch?v=dQw4w9WgXcQ"

echo "PO Token generated and saved to po_token.txt"
