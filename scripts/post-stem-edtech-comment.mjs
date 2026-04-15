import { chromium } from "playwright";

const COMMENT = [
  "Love this practical model for connecting local science to real classroom impact.",
  "Making STEAM hands-on and standards-aligned is exactly how we widen access and inspire future innovators."
].join("\n");

const TARGET_AUTHORS = [
  "Bronwyn Mayo",
  "Edwin Moossaian",
  "Harshit Chaturvedy"
];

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

  // Anchor to one known STEM/EdTech author card to avoid typing in other posts.
  let targetCard = null;
  let targetAuthor = "";

  for (const author of TARGET_AUTHORS) {
    const anchor = page.getByText(author, { exact: false }).first();
    if ((await anchor.count()) === 0) {
      continue;
    }

    const card = anchor.locator(
      "xpath=ancestor::div[.//button[contains(normalize-space(.), 'Like')] and .//button[contains(normalize-space(.), 'Comment')] and .//button[contains(normalize-space(.), 'Repost')]][1]"
    );

    if ((await card.count()) > 0) {
      targetCard = card.first();
      targetAuthor = author;
      break;
    }
  }

  let posted = false;
  let reason = "No targeted STEM/EdTech author card found with comment controls.";
  let postPreview = "";

  if (targetCard) {
    const text = (await targetCard.innerText()).replace(/\r/g, "").trim();
    postPreview = text.slice(0, 350);

    const commentButton = targetCard.getByRole("button", { name: /comment/i }).first();
    if ((await commentButton.count()) === 0) {
      reason = `Targeted card found (${targetAuthor}) but Comment button is missing.`;
    } else {
      await commentButton.click();
      await page.waitForTimeout(1200);

      // LinkedIn currently renders a floating ProseMirror comment editor.
      const editor = page
        .locator("div[contenteditable='true'][role='textbox'][aria-label*='comment'], div[contenteditable='true'][role='textbox']")
        .first();

      if ((await editor.count()) === 0) {
        reason = `Targeted ${targetAuthor} card opened, but comment editor was not found.`;
      } else {
        await editor.click();
        await editor.fill("");
        await editor.type(
          "Love this practical model for connecting local science to real classroom impact.",
          { delay: 10 }
        );
        await editor.press("Shift+Enter");
        await editor.type(
          "Making STEAM hands-on and standards-aligned is exactly how we widen access and inspire future innovators.",
          { delay: 10 }
        );

        // Submit using the user-confirmed focus path: Tab x3, then Enter.
        await page.keyboard.press("Tab");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Tab");
        await page.keyboard.press("Enter");
        await page.waitForTimeout(1800);

        posted = true;
        reason = `Comment submitted via Tab x3 + Enter on ${targetAuthor}.`;
      }
    }
  }

  console.log(
    JSON.stringify(
      {
        posted,
        targetAuthor,
        reason,
        postPreview,
        comment: COMMENT,
      },
      null,
      2
    )
  );
} finally {
  await browser.close();
}
