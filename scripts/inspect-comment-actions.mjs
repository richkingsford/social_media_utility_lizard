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

  const data = await page.evaluate(() => {
    const normalize = (s) => (s || "").replace(/\s+/g, " ").trim();
    const editor = document.querySelector("div[contenteditable='true'][role='textbox'], div[contenteditable='true']");
    if (!editor) return { found: false };

    let scope = editor.parentElement;
    for (let i = 0; i < 10 && scope; i++) {
      const btns = Array.from(scope.querySelectorAll("button"));
      if (btns.length > 0) {
        return {
          found: true,
          level: i,
          buttons: btns.map((b) => ({
            text: normalize(b.textContent || ""),
            ariaLabel: b.getAttribute("aria-label"),
            ariaPressed: b.getAttribute("aria-pressed"),
            disabled: b.hasAttribute("disabled"),
          })),
          scopePreview: normalize(scope.innerText || "").slice(0, 500),
        };
      }
      scope = scope.parentElement;
    }

    return { found: true, level: -1, buttons: [] };
  });

  console.log(JSON.stringify(data, null, 2));
} finally {
  await browser.close();
}
