# Quick Start: LinkedIn Feed Extractor

## Setup (one-time)

1. **Install dependencies:**
   ```bash
   npm install
   npx playwright install chromium
   npm run build
   ```

2. **Start Chrome with remote debugging:**
   
   Open a new terminal and run:
   ```bash
   # Windows
   chrome.exe --remote-debugging-port=9222
   
   # macOS
   /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --remote-debugging-port=9222
   
   # Linux
   google-chrome --remote-debugging-port=9222
   ```

3. **Navigate to LinkedIn feed:**
   
   In the Chrome window that opens, visit:
   ```
   https://www.linkedin.com/feed/
   ```

## Usage

Once Chrome is running with your LinkedIn feed open, extract the first post:

```bash
npm run linkedin
```

The tool will:
- Auto-detect your Chrome debug session on port 9222 (or scan 9223-9229)
- Connect to your existing LinkedIn tab
- Extract and print the first visible post text

## Output

The first post text will be printed to stdout. Example:
```
Why work on one file when you can work on five at the same time?
Run /fleet in Copilot CLI to dispatch multiple sub-agents in parallel...
```

## Troubleshooting

**"Chrome debug endpoint not found":**
- Make sure Chrome is still running with `--remote-debugging-port=9222`
- Verify the LinkedIn feed tab is open in that Chrome window

**"Could not extract text from the page":**
- The page may still be loading. Wait a moment and try again.
- Make sure you're on https://www.linkedin.com/feed/ and logged in

**Want to specify a custom CDP URL?**
```bash
npm run linkedin -- http://localhost:9222
```
