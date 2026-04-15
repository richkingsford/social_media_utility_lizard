import { chromium } from "playwright";

const browser = await chromium.connectOverCDP("http://localhost:9222");
const contexts = browser.contexts();
const pages = contexts.flatMap((c) => c.pages());
const page = pages.find((p) => p.url().includes("linkedin.com/feed")) ?? pages[0];

if (!page) {
  console.error("No page found.");
  await browser.close();
  process.exit(1);
}

await page.bringToFront();
await page.waitForTimeout(2500);

const info = await page.evaluate(() => {
  const selectors = [
    "main",
    "main *",
    "div[role='main']",
    "[data-id]",
    "[data-urn]",
    "article",
    "[role='article']",
    ".scaffold-finite-scroll__content",
    ".feed-shared-update-v2",
    ".fie-impression-container",
    ".update-components-text",
    "div.feed-shared-update-v2__description-wrapper",
    "div[data-view-name*='feed']"
  ];

  const counts = {};
  for (const s of selectors) {
    counts[s] = document.querySelectorAll(s).length;
  }

  const blocks = Array.from(document.querySelectorAll("main div, main span, main p"))
    .map((n) => (n).innerText?.trim() || "")
    .filter((t) => t.length > 120)
    .slice(0, 12);

  return { counts, blocks };
});

console.log(JSON.stringify(info, null, 2));
await browser.close();
