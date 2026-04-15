import { chromium } from "playwright";

const browser = await chromium.connectOverCDP("http://localhost:9222");

try {
  const pages = browser.contexts().flatMap((c) => c.pages());
  const page = pages.find((p) => p.url().includes("linkedin.com")) ?? pages[0];

  if (!page) {
    throw new Error("No debuggable page found.");
  }

  await page.bringToFront();
  await page.goto("https://www.linkedin.com/search/results/content/?keywords=stem%20edtech", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });

  await page.waitForTimeout(5000);
  await page.mouse.wheel(0, 1200);
  await page.waitForTimeout(2000);

  const result = await page.evaluate(() => {
    const normalize = (s) => (s || "").replace(/\r/g, "").replace(/\s+/g, " ").trim();

    const candidateRoots = Array.from(document.querySelectorAll("main div"))
      .filter((el) => {
        const t = normalize(el.innerText);
        return t.length > 250 && t.toLowerCase().includes("stem") && t.toLowerCase().includes("edtech");
      })
      .slice(0, 30);

    const uniqueRoots = [];
    for (const el of candidateRoots) {
      if (!uniqueRoots.some((u) => u.contains(el) || el.contains(u))) {
        uniqueRoots.push(el);
      }
    }

    for (const root of uniqueRoots) {
      const rootText = normalize(root.innerText);
      const likeButtons = Array.from(root.querySelectorAll("button"));
      const btn = likeButtons.find((b) => {
        const label = normalize(b.getAttribute("aria-label") || "").toLowerCase();
        const txt = normalize(b.textContent || "").toLowerCase();
        const pressed = (b.getAttribute("aria-pressed") || "").toLowerCase();
        const looksLike = label.includes("like") || txt === "like" || txt.startsWith("like ");
        const notPressed = pressed === "false" || pressed === "";
        return looksLike && notPressed;
      });

      if (btn) {
        btn.click();
        return {
          liked: true,
          postPreview: rootText.slice(0, 400),
        };
      }
    }

    return { liked: false, reason: "No unpressed Like button found on STEM/EdTech posts." };
  });

  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
