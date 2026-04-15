# social_media_utility_lizard

V1 is a Playwright-powered CLI for inspecting public social media pages and extracting LinkedIn feed posts via remote Chrome debugging.

## What it does

### Generic Page Inspector (`npm run start`)
- Opens any URL in headless Chromium or connects to existing Chrome debug sessions
- Extracts metadata: title, description, site name, rendered text preview
- Optionally saves full-page screenshots
- Supports human-readable or JSON output

### LinkedIn Feed Extractor (`npm run linkedin`)
- Connects to your Chrome debug session via CDP
- Reuses your existing logged-in LinkedIn session
- Extracts the first visible post text from your feed
- No headless mode needed—works with your real browser session

## Getting started

```bash
npm install
npx playwright install chromium
npm run build
```

## Usage

### Extract metadata from any public URL:
```bash
npm run start -- https://example.com --json
npm run start -- https://example.com --screenshot
npm run dev -- https://example.com --screenshot
```

### Extract first post from your LinkedIn feed:

1. Start Chrome with remote debugging enabled:
   ```bash
   # macOS/Linux
   google-chrome --remote-debugging-port=9222
   
   # Windows
   chrome.exe --remote-debugging-port=9222
   ```

2. Open LinkedIn feed in that Chrome window: https://www.linkedin.com/feed/

3. Run the extractor:
   ```bash
   npm run linkedin
   # Or with explicit CDP URL:
   npm run linkedin -- http://localhost:9222
   ```

## Options

### Generic page inspector (`npm run start`)
- `--screenshot` saves a full-page screenshot in `artifacts/`.
- `--json` prints JSON instead of formatted text.
- `--output-dir <dir>` changes the artifact directory.
- `--timeout <ms>` overrides the page navigation timeout (default 30000).
- `--settle <ms>` adds extra render time before extraction for client-rendered pages (default 5000).

### LinkedIn extractor (`npm run linkedin`)
- `[CDP_URL]` (optional) Chrome DevTools Protocol endpoint. Auto-detects common ports (9222-9229) if omitted.
