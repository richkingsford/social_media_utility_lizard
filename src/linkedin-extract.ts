import { chromium } from "playwright";
import process from "node:process";

type CDPOptions = {
  cdpUrl: string;
};

const COMMON_DEBUG_PORTS = [9222, 9223, 9224, 9225, 9229];

async function findChromeCDPUrl(): Promise<string | null> {
  for (const port of COMMON_DEBUG_PORTS) {
    const url = `http://localhost:${port}/json/version`;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1000);
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);
      if (response.ok) {
        return `http://localhost:${port}`;
      }
    } catch {
      // Port not responding, continue
    }
  }
  return null;
}

async function extractLinkedInPost(options: CDPOptions): Promise<string> {
  let browser;
  try {
    console.error(`Connecting to Chrome debug endpoint: ${options.cdpUrl}`);
    browser = await chromium.connectOverCDP(options.cdpUrl);

    const contexts = browser.contexts();
    if (contexts.length === 0) {
      throw new Error("No browser contexts found in debug session.");
    }

    // Gather pages from all contexts because LinkedIn can be opened in any profile/context.
    const allPages = contexts.flatMap((context) => context.pages());
    console.error(`Found ${allPages.length} page(s) across ${contexts.length} context(s):`);

    for (const page of allPages) {
      console.error(`  - ${page.url()}`);
    }

    const scorePage = (url: string): number => {
      if (!url) return 0;
      try {
        const parsed = new URL(url);
        const hostname = parsed.hostname.toLowerCase();
        const pathname = parsed.pathname.toLowerCase();

        const isLinkedInHost = hostname === "linkedin.com" || hostname.endsWith(".linkedin.com");
        if (!isLinkedInHost) return 1;
        if (pathname.includes("/feed") || pathname.includes("/search/results/content")) return 5;
        if (pathname.includes("/uas/login")) return 2;
        return 4;
      } catch {
        return 0;
      }
    };

    let targetPage = allPages
      .slice()
      .sort((a, b) => scorePage(b.url()) - scorePage(a.url()))[0] ?? null;

    if (targetPage) {
      console.error(`Selected best candidate tab: ${targetPage.url()}`);
    }

    // Fall back to first page if no scored candidate is available.
    if (!targetPage && allPages.length > 0) {
      targetPage = allPages[0];
      console.error(`Using first available page: ${targetPage.url()}`);
    }

    if (!targetPage) {
      throw new Error("No pages found in debug session.");
    }

    await targetPage.bringToFront();

    // Wait for dynamic content to render
    await targetPage.waitForTimeout(3000);
    await targetPage.mouse.wheel(0, 1400);
    await targetPage.waitForTimeout(1500);

    console.error(`Extracting content from: ${targetPage.url()}`);

    let isLinkedInLogin = false;
    try {
      const parsed = new URL(targetPage.url());
      const hostname = parsed.hostname.toLowerCase();
      const pathname = parsed.pathname.toLowerCase();
      isLinkedInLogin =
        (hostname === "linkedin.com" || hostname.endsWith(".linkedin.com")) &&
        pathname.includes("/uas/login");
    } catch {
      isLinkedInLogin = targetPage.url().toLowerCase().includes("/uas/login");
    }

    if (isLinkedInLogin) {
      throw new Error(
        "Connected to LinkedIn login page. Please sign in in the debug browser and keep https://www.linkedin.com/feed/ open."
      );
    }

    // Multi-selector fallback strategy for post text
    const selectors = [
      ".update-components-text span[dir='ltr']",
      ".feed-shared-update-v2__description span",
      ".update-components-text",
      ".feed-shared-update-v2__description",
      "[data-test-id='main-feed-activity-card__commentary']",
      ".feed-shared-text",
      ".occludable-update",
      ".feed-shared-update-v2",
      "article",
      "[role='article']"
    ];

    let firstPostText: string | null = null;

    for (const selector of selectors) {
      try {
        const elements = await targetPage.locator(selector).all();
        console.error(`Trying selector: ${selector} (found ${elements.length} elements)`);
        for (const el of elements) {
          const text = await el.innerText();
          if (text && text.trim().length > 20) {
            firstPostText = text.trim();
            console.error(`Found text with selector: ${selector}`);
            break;
          }
        }
        if (firstPostText) {
          break;
        }
      } catch {
        // Selector didn't match, try next
      }
    }

    // Fallback: evaluate DOM to find post text
    if (!firstPostText) {
      console.error("Falling back to DOM evaluation");
      firstPostText = await targetPage.evaluate(() => {
        const normalize = (value: string): string =>
          value
            .replace(/\r/g, "")
            .replace(/\n{3,}/g, "\n\n")
            .trim();

        const splitFeedBlocks = (text: string): string[] => {
          if (!text) return [];
          return text
            .split(/\bFeed post\b/i)
            .map((chunk) => normalize(chunk))
            .filter((chunk) => chunk.length > 120)
            .filter((chunk) => !/profile viewers|my pages|saved items|newsletters|events/i.test(chunk));
        };

        const stemRegex = /\b(stem|science|technology|engineering|math|education|edtech|ai|machine learning)\b/i;
        const postSignalRegex = /\b(like\s+comment\s+repost|reactions?|comments?)\b/i;

        // Prefer parsing text from main feed as LinkedIn classes frequently change.
        const mainText = normalize((document.querySelector("main") as HTMLElement | null)?.innerText || "");
        const feedBlocks = splitFeedBlocks(mainText);

        const stemBlock = feedBlocks.find((block) => stemRegex.test(block) && postSignalRegex.test(block));
        if (stemBlock) {
          return stemBlock.slice(0, 1200);
        }

        const likelyPostBlock = feedBlocks.find((block) => postSignalRegex.test(block));
        if (likelyPostBlock) {
          return likelyPostBlock.slice(0, 1200);
        }

        if (feedBlocks.length > 0) {
          return feedBlocks[0].slice(0, 1200);
        }

        const candidates = document.querySelectorAll(
          ".occludable-update, .feed-shared-update-v2, [data-urn], article, p, div[data-testid]"
        );
        for (const node of candidates) {
          const text = (node as HTMLElement).innerText?.trim() || "";
          if (text.length > 20 && !text.toLowerCase().includes("follow")) {
            return text.substring(0, 500);
          }
        }
        return null;
      });
    }

    if (!firstPostText) {
      throw new Error("Could not extract text from the page.");
    }

    return firstPostText;
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

async function main(): Promise<void> {
  try {
    let cdpUrl = process.argv[2];

    // Auto-detect if not provided
    if (!cdpUrl) {
      console.error("Auto-detecting Chrome debug endpoint...");
      const detectedUrl = await findChromeCDPUrl();
      if (!detectedUrl) {
        throw new Error(
          "Chrome debug endpoint not found on common ports. " +
          "Start Chrome with: google-chrome --remote-debugging-port=9222"
        );
      }
      cdpUrl = detectedUrl;
      console.error(`Auto-detected: ${cdpUrl}`);
    }

    const result = await extractLinkedInPost({ cdpUrl });
    console.log(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error: ${message}`);
    process.exit(1);
  }
}

void main();
