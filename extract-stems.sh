#!/bin/bash
# Quick extraction script for STEM-related posts
# Run this after starting Chrome with: chrome.exe --remote-debugging-port=9222
# And navigating to: https://www.linkedin.com/feed/?keywords=stem

echo "Extracting LinkedIn posts..."
npm run linkedin

# Optional: Extract multiple posts by hitting Enter to continue
read -p "Extract another post? (y/n) " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
  npm run linkedin
fi
