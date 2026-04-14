"""
Search LinkedIn for posts about "stem education" using Playwright connected
to a Chrome instance running in remote debugging mode.

Usage:
    python search_linkedin.py [cdp_url] [search_query]

    cdp_url      - Chrome DevTools Protocol URL (default: http://localhost:9222)
    search_query - Search query for LinkedIn posts (default: "stem education")

Prerequisites:
    Start Chrome with remote debugging enabled:
        google-chrome --remote-debugging-port=9222
    Then log into LinkedIn in that Chrome window before running this script.
"""

import asyncio
import sys
import tempfile
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright


DEFAULT_CDP_URL = "http://localhost:9222"
DEFAULT_QUERY = "stem education"

# Common ports Chrome may use for remote debugging
COMMON_DEBUG_PORTS = [9222, 9223, 9224, 9225, 9229]

# Minimum characters a text block must have to be considered a real post
MIN_POST_TEXT_LENGTH = 20

# Milliseconds to wait for dynamic content after navigation
PAGE_LOAD_WAIT_MS = 4000


def _is_linkedin_url(url: str) -> bool:
    """Return True only when the URL's hostname is linkedin.com or a subdomain."""
    try:
        hostname = urlparse(url).hostname or ""
        return hostname == "linkedin.com" or hostname.endswith(".linkedin.com")
    except Exception:
        return False


async def find_chrome_cdp_url() -> str | None:
    """Try common Chrome debug ports and return the first one that responds."""
    import urllib.request
    for port in COMMON_DEBUG_PORTS:
        url = f"http://localhost:{port}/json/version"
        try:
            with urllib.request.urlopen(url, timeout=1) as resp:
                if resp.status == 200:
                    return f"http://localhost:{port}"
        except Exception:
            continue
    return None


async def search_linkedin_posts(cdp_url: str = DEFAULT_CDP_URL, query: str = DEFAULT_QUERY) -> str:
    """
    Connect to Chrome in debug mode, navigate to LinkedIn post search,
    and return the text of the first result.

    Args:
        cdp_url: Chrome DevTools Protocol endpoint URL.
        query:   Search terms to look up in LinkedIn posts.

    Returns:
        Text of the first post found, or an error/debug message.
    """
    async with async_playwright() as p:
        browser = await p.chromium.connect_over_cdp(cdp_url)

        # Use the first available browser context (the user's session)
        context = browser.contexts[0] if browser.contexts else await browser.new_context()

        # Prefer an already-open LinkedIn tab so we reuse the logged-in session
        linkedin_page = None
        for page in context.pages:
            if _is_linkedin_url(page.url):
                linkedin_page = page
                break

        if linkedin_page is None:
            linkedin_page = await context.new_page()

        await linkedin_page.bring_to_front()

        # Navigate to the LinkedIn post-search results page
        encoded_query = query.replace(" ", "%20")
        search_url = (
            f"https://www.linkedin.com/search/results/content/"
            f"?keywords={encoded_query}&origin=GLOBAL_SEARCH_HEADER"
        )
        await linkedin_page.goto(search_url, wait_until="domcontentloaded")

        # Allow dynamic content to finish rendering
        await linkedin_page.wait_for_timeout(PAGE_LOAD_WAIT_MS)

        # --- Selector strategy (most-specific → least-specific) ---
        # LinkedIn's markup changes frequently; we try several known selectors.
        selectors = [
            ".update-components-text span[dir='ltr']",
            ".feed-shared-update-v2__description span",
            ".update-components-text",
            ".feed-shared-update-v2__description",
            "[data-test-id='main-feed-activity-card__commentary']",
            ".feed-shared-text",
        ]

        first_post_text = None
        for selector in selectors:
            try:
                elements = await linkedin_page.query_selector_all(selector)
                for el in elements:
                    text = await el.inner_text()
                    if text and len(text.strip()) > MIN_POST_TEXT_LENGTH:
                        first_post_text = text.strip()
                        break
                if first_post_text:
                    break
            except Exception:
                continue

        if not first_post_text:
            # Save a screenshot to help diagnose the page state
            screenshot_path = Path(tempfile.gettempdir()) / "linkedin_search_debug.png"
            await linkedin_page.screenshot(path=str(screenshot_path), full_page=False)
            print(f"[debug] Screenshot saved to {screenshot_path}")

            # Last-resort: walk the DOM looking for sizeable text blocks
            try:
                first_post_text = await linkedin_page.evaluate(
                    f"""
                    () => {{
                        const candidates = document.querySelectorAll(
                            '.occludable-update, .feed-shared-update-v2, [data-urn]'
                        );
                        for (const node of candidates) {{
                            const text = (node.innerText || '').trim();
                            if (text.length > {MIN_POST_TEXT_LENGTH}) return text;
                        }}
                        return null;
                    }}
                    """
                )
            except Exception:
                pass

        await browser.close()

        if first_post_text:
            return first_post_text

        screenshot_path = Path(tempfile.gettempdir()) / "linkedin_search_debug.png"
        return (
            "Could not extract post text. "
            f"Check {screenshot_path} for a screenshot of the page."
        )


def main() -> None:
    raw_cdp_url = sys.argv[1] if len(sys.argv) > 1 else None
    query = sys.argv[2] if len(sys.argv) > 2 else DEFAULT_QUERY

    cdp_url = raw_cdp_url or DEFAULT_CDP_URL

    # If no explicit URL given, scan common ports automatically
    if raw_cdp_url is None:
        detected = asyncio.run(find_chrome_cdp_url())
        if detected:
            cdp_url = detected
            print(f"[info] Auto-detected Chrome debug endpoint: {cdp_url}")
        else:
            print(
                "[warn] No Chrome debug endpoint found on common ports. "
                f"Falling back to {cdp_url}."
            )

    print(f"Connecting to Chrome at {cdp_url} ...")
    print(f"Searching LinkedIn posts for: '{query}'")

    result = asyncio.run(search_linkedin_posts(cdp_url, query))

    print("\n=== First Post Text ===")
    print(result)
    print("=======================")


if __name__ == "__main__":
    main()
