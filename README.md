# social_media_utility_lizard

A collection of social-media automation utilities powered by
[Playwright](https://playwright.dev/).

---

## search_linkedin.py

Search LinkedIn **posts** for a query using an existing Chrome browser session
(remote-debugging / CDP mode), and print the text of the first result.

### Prerequisites

1. **Python 3.10+** with Playwright installed:

   ```bash
   pip install -r requirements.txt
   python -m playwright install chromium
   ```

2. **Chrome running in remote-debugging mode** and **logged into LinkedIn**:

   ```bash
   google-chrome --remote-debugging-port=9222
   # or
   chromium-browser --remote-debugging-port=9222
   ```

   Then open LinkedIn (<https://www.linkedin.com>) and log in normally.

### Usage

```bash
# Use defaults: port 9222, query "stem education"
python search_linkedin.py

# Custom CDP URL and/or query
python search_linkedin.py http://localhost:9222 "stem education"
```

The script will:

1. Auto-detect the Chrome debug endpoint (scanning ports 9222–9229) or use the
   URL you supply.
2. Reuse the existing LinkedIn tab (so the existing login session is preserved).
3. Navigate to the LinkedIn post-search results for the given query.
4. Print the full text of the first post to stdout.
