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
- No headless mode needed; works with your real browser session

### Daily LinkedIn Post Drafter (`npm run daily`)
- Picks the next unused post from `data/post-collection.json`
- Opens LinkedIn's post composer in your debug Chrome session
- Drafts the post, marks it as drafted, plays `gong.mp3`, and waits for you to press Post
- Marks the post as posted only after you confirm in the terminal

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

### Draft the next daily LinkedIn post:

1. Add posts to `data/post-collection.json`:
   ```json
   {
     "id": "post-001",
     "text": "Your LinkedIn post text...",
     "status": "ready"
   }
   ```

2. Keep Chrome open with remote debugging and LinkedIn logged in.

3. Draft the next unused post:
   ```bash
   npm run daily
   # Or with explicit CDP URL:
   npm run daily -- http://localhost:9222
   ```

4. Review the draft in LinkedIn, press Post yourself, then press Enter in the terminal to mark it posted.

## Options

### Generic page inspector (`npm run start`)
- `--screenshot` saves a full-page screenshot in `artifacts/`.
- `--json` prints JSON instead of formatted text.
- `--output-dir <dir>` changes the artifact directory.
- `--timeout <ms>` overrides the page navigation timeout (default 30000).
- `--settle <ms>` adds extra render time before extraction for client-rendered pages (default 5000).

### LinkedIn extractor (`npm run linkedin`)
- `[CDP_URL]` (optional) Chrome DevTools Protocol endpoint. Auto-detects common ports (9222-9229) if omitted.

### Daily post drafter (`npm run daily`)
- `[CDP_URL]` (optional) Chrome DevTools Protocol endpoint. Defaults to `http://localhost:9222`.
- Posts with `draftedAt` or `postedAt` are skipped so the same draft is not reused.
- Type `skip` at the final prompt to leave the post marked as drafted without marking it posted.
