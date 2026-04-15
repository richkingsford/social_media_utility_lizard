import { chromium } from "playwright";

const KEYWORDS = ["stem", "edtech"];

function clean(text) {
  return text.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
}

function isMatch(text) {
  const lower = text.toLowerCase();
  return KEYWORDS.every((k) => lower.includes(k));
}

const browser = await chromium.connectOverCDP("http://localhost:9222");
try {
  const pages = browser.contexts().flatMap((c) => c.pages());
  const page = pages.find((p) => p.url().includes("linkedin.com")) ?? pages[0];

  if (!page) {
    throw new Error("No debuggable pages found.");
  }

  await page.bringToFront();
  await page.goto("https://www.linkedin.com/search/results/content/?keywords=stem%20edtech", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });

  await page.waitForTimeout(5000);
  await page.mouse.wheel(0, 1600);
  await page.waitForTimeout(2500);

  const result = await page.evaluate(() => {
    const normalize = (s) => s.replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();

    const main = document.querySelector("main");
    const text = normalize(main?.innerText || "");
    const blocks = text
      .split(/\b(Feed post|Sort by:|Past week|Past month)\b/i)
      .map((b) => normalize(b))
      .filter((b) => b.length > 180)
      .filter((b) => /like\s+comment\s+repost|reactions?|comments?/i.test(b));

    return { url: location.href, blocks };
  });

  const matches = result.blocks.filter((b) => {
    const lower = b.toLowerCase();
    return lower.includes("stem") && lower.includes("edtech");
  });

  const output = {
    url: result.url,
    totalBlocks: result.blocks.length,
    matched: matches.length,
    posts: matches.slice(0, 3),
  };

  console.log(JSON.stringify(output, null, 2));
} finally {
  await browser.close();
}
