import { chromium } from "playwright";

const TARGET_AUTHOR = "Bronwyn Mayo";

const browser = await chromium.connectOverCDP("http://localhost:9222");

try {
  const pages = browser.contexts().flatMap((c) => c.pages());
  const page = pages.find((p) => p.url().includes("linkedin.com")) ?? pages[0];
  if (!page) throw new Error("No debuggable page found.");

  await page.bringToFront();
  await page.goto("https://www.linkedin.com/search/results/content/?keywords=stem%20edtech", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForTimeout(5000);
  await page.mouse.wheel(0, 1200);
  await page.waitForTimeout(2000);

  const anchor = page.getByText(TARGET_AUTHOR, { exact: false }).first();
  const card = anchor.locator(
    "xpath=ancestor::div[.//button[contains(normalize-space(.), 'Like')] and .//button[contains(normalize-space(.), 'Comment')] and .//button[contains(normalize-space(.), 'Repost')]][1]"
  ).first();

  await card.getByRole("button", { name: /comment/i }).first().click();
  await page.waitForTimeout(1500);

  const diagnostics = await page.evaluate((author) => {
    const normalize = (s) => (s || "").replace(/\s+/g, " ").trim();
    const editors = Array.from(document.querySelectorAll("div[contenteditable='true']"));

    const editorInfo = editors.map((ed, idx) => {
      let p = ed;
      const chain = [];
      for (let i = 0; i < 8 && p; i++) {
        chain.push((p.className || "").toString());
        p = p.parentElement;
      }
      const nearest = ed.closest("div, li, section");
      const nearText = normalize(nearest?.innerText || "").slice(0, 400);
      const hasAuthorNearby = nearText.toLowerCase().includes(author.toLowerCase());
      return {
        idx,
        classes: (ed.className || "").toString(),
        role: ed.getAttribute("role"),
        ariaLabel: ed.getAttribute("aria-label"),
        hasAuthorNearby,
        nearText,
        chain,
      };
    });

    const postButtons = Array.from(document.querySelectorAll("button"))
      .filter((b) => normalize(b.textContent || "").toLowerCase() === "post")
      .map((b, idx) => {
        const wrap = b.closest("div, li, section");
        const wrapText = normalize(wrap?.innerText || "").slice(0, 400);
        return {
          idx,
          disabled: (b).disabled,
          ariaLabel: b.getAttribute("aria-label"),
          hasAuthorNearby: wrapText.toLowerCase().includes(author.toLowerCase()),
          wrapText,
        };
      });

    return { editorCount: editors.length, editorInfo, postButtons };
  }, TARGET_AUTHOR);

  console.log(JSON.stringify(diagnostics, null, 2));
} finally {
  await browser.close();
}
