import { spawn } from "node:child_process";
import { appendFileSync, existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);
const repoRoot = path.resolve(__dirname, "..");
const gongPath = path.join(repoRoot, "gong.mp3");
const historyPath = path.join(repoRoot, "data", "comment-history.json");
const logPath = path.join(repoRoot, "data", "daily-phase2-comments.log");
const trainingPath = path.join(repoRoot, "post-training-examples.json");
const cdpUrl = process.argv.slice(2).find((arg) => !arg.startsWith("--")) || "http://localhost:9222";
const bundledPlaywrightPath = "C:\\Users\\rking\\.cache\\codex-runtimes\\codex-primary-runtime\\dependencies\\node\\node_modules\\playwright";
const countArg = process.argv.find((arg) => arg.startsWith("--count="));
const termArg = process.argv.find((arg) => arg.startsWith("--term="));
const targetCount = countArg ? Number.parseInt(countArg.split("=")[1], 10) : 5;
const defaultSearchTerms = [
  "edtech",
  "education technology",
  "stem education",
  "robotics education",
  "chemistry education",
  "critical thinking education",
  "logic education",
  "project based education",
];
const searchTerms = termArg
  ? termArg
      .split("=")
      .slice(1)
      .join("=")
      .split(",")
      .map((term) => term.trim())
      .filter(Boolean)
  : defaultSearchTerms;
const reminderMs = 90 * 1000;
const maxGongs = 3;

function nowIso() {
  return new Date().toISOString();
}

function log(message) {
  const line = `[${nowIso()}] ${message}`;
  appendFileSync(logPath, `${line}\n`, "utf8");
  console.log(`[phase2] ${message}`);
}

function loadChromium() {
  try {
    return require("playwright").chromium;
  } catch (localError) {
    try {
      return require(bundledPlaywrightPath).chromium;
    } catch {
      throw localError;
    }
  }
}

async function readHistory() {
  const raw = await readFile(historyPath, "utf8").catch(() => '{"version":1,"lastUpdated":null,"comments":[]}');
  const parsed = JSON.parse(raw);
  return {
    version: parsed.version ?? 1,
    lastUpdated: parsed.lastUpdated ?? null,
    comments: Array.isArray(parsed.comments) ? parsed.comments : [],
  };
}

async function writeHistory(history) {
  history.lastUpdated = nowIso();
  await writeFile(historyPath, `${JSON.stringify(history, null, 2)}\n`, "utf8");
}

async function readTrainingExamples() {
  const raw = await readFile(trainingPath, "utf8").catch(() => null);
  if (!raw) return { green: [], red: [] };

  const parsed = JSON.parse(raw);
  const examples = Array.isArray(parsed.examples) ? parsed.examples : [];
  return {
    green: examples.filter((example) => example.quality === "green").map((example) => example.text).filter(Boolean),
    red: examples.filter((example) => example.quality === "red").map((example) => example.text).filter(Boolean),
  };
}

function normalize(text) {
  return (text || "").replace(/\r/g, "").replace(/\s+/g, " ").trim();
}

function fingerprint(text) {
  return normalize(text).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 220);
}

async function playGong() {
  if (!existsSync(gongPath)) {
    console.warn(`Gong file not found at ${gongPath}`);
    return false;
  }

  const command = [
    "$ErrorActionPreference = 'Stop';",
    "Add-Type -AssemblyName PresentationCore;",
    "Add-Type -AssemblyName WindowsBase;",
    `$path = '${gongPath.replaceAll("'", "''")}';`,
    "$player = New-Object System.Windows.Media.MediaPlayer;",
    "$player.Open((New-Object System.Uri($path)));",
    "$player.Volume = 1;",
    "$player.Play();",
    "Start-Sleep -Milliseconds 4500;",
    "$player.Close();",
  ].join(" ");

  const child = spawn("powershell.exe", ["-NoProfile", "-Command", command], { stdio: "inherit" });
  return new Promise((resolve) => {
    child.on("exit", (code) => resolve(code === 0));
    child.on("error", () => resolve(false));
  });
}

function extractPostBody(postText) {
  const text = normalize(postText).replace(/^feed post\s+/i, "");
  const followMatch = text.match(/(?:now|\d+\s*(?:s|m|h|d|w|mo|yr)s?)\s*•\s*(?:edited\s*•\s*)?follow\s+(.+)$/i);
  const afterFollow = followMatch?.[1] ?? text.split(/\s+Follow\s+/i).pop() ?? text;
  return afterFollow
    .replace(/\b(?:\d+\s+)?comments?\b.*$/i, "")
    .replace(/\b(?:\d+\s+)?reposts?\b.*$/i, "")
    .replace(/\b(Like|Open reactions menu|Comment|Repost|Send|Follow|Connect)\b.*$/i, "")
    .replace(/\s+…\s*more\s+/i, " ")
    .trim();
}

function isProbablyEnglish(text) {
  const letters = text.match(/[A-Za-z]/g)?.length ?? 0;
  const nonAscii = text.match(/[^\x00-\x7F]/g)?.length ?? 0;
  return letters >= 80 && letters > nonAscii * 2;
}

function firstUsefulSentence(body) {
  const sentences = body.split(/(?<=[.!?])\s+/).map((sentence) => sentence.trim()).filter(Boolean);
  return sentences.find((sentence) => sentence.length >= 55 && sentence.length <= 260) ?? sentences[0] ?? "";
}

function hasAny(text, words) {
  const lower = text.toLowerCase();
  return words.some((word) => lower.includes(word));
}

function isHiringOrRolePost(text) {
  return hasAny(text, [
    "we're hiring",
    "we are hiring",
    "i'm hiring",
    "now hiring",
    "hiring ",
    "hiring:",
    "job opening",
    "job opportunity",
    "leadership opportunity",
    "open role",
    "open position",
    "we're expanding our team",
    "we are expanding our team",
    "join our team",
    "apply now",
    "candidate",
    "recruiter",
    "vacancy",
    "position:",
  ]);
}

function buildPrompt(body) {
  const lower = body.toLowerCase();
  if (hasAny(lower, ["screen time", "screens", "device", "technology is being used"])) {
    return "Where have you seen screen time help learning instead of just filling time?";
  }
  if (hasAny(lower, ["hiring", "job", "role", "candidate", "career", "leadership opportunity"])) {
    return "What skill tells you someone can turn access into real learning outcomes?";
  }
  if (hasAny(lower, ["robot", "robotics", "programming"])) {
    return "What robotics task have you seen turn curiosity into persistence?";
  }
  if (hasAny(lower, ["critical thinking", "logic", "reasoning"])) {
    return "What kind of question best reveals whether a student is reasoning or just repeating?";
  }
  if (hasAny(lower, ["chem", "stem", "science", "lab", "physics", "biology"])) {
    return "What everyday object has made a hard STEM idea click for you?";
  }
  if (hasAny(lower, ["ai", "artificial intelligence", "automation", "adaptive"])) {
    return "Where do you think AI should slow students down instead of speeding them up?";
  }
  if (hasAny(lower, ["teacher", "classroom", "student", "curriculum", "assessment"])) {
    return "What teacher instinct do you wish more tools were designed to support?";
  }
  if (hasAny(lower, ["platform", "product", "tool", "software", "edtech"])) {
    return "What learning behavior should the tool protect, even when growth metrics push the other way?";
  }
  return "What is the concrete learning moment you would want this to change?";
}

function buildComment(postText, training = { green: [], red: [] }) {
  const body = extractPostBody(postText);
  if (body.length < 120 || !isProbablyEnglish(body)) return null;

  const lower = body.toLowerCase();
  const focus = firstUsefulSentence(body);
  const prompt = buildPrompt(body);
  const greenBias = training.green.length > training.red.length ? "specific" : "plain";

  if (hasAny(lower, ["screen time", "screens", "device", "technology is being used"])) {
    return [
      "The screen-time question is strongest when it moves past minutes and asks what kind of attention the tool is creating.",
      "A tablet can be a worksheet with a battery, or it can make thinking visible in a way paper cannot.",
      prompt,
    ].join("\n");
  }

  if (hasAny(lower, ["ai", "artificial intelligence", "automation", "adaptive"])) {
    return [
      "AI in education gets much more useful when it is treated as a way to shape student attention, not just generate faster answers.",
      "The hard design question is whether the tool helps a learner wrestle with the idea long enough for it to stick.",
      prompt,
    ].join("\n");
  }

  if (hasAny(lower, ["robot", "robotics", "programming"])) {
    return [
      "Robotics works because the feedback is physical: the student can see whether their idea survives contact with the floor, the sensor, or the maze.",
      "That makes persistence feel less abstract than a grade and more like debugging a tiny piece of reality.",
      prompt,
    ].join("\n");
  }

  if (hasAny(lower, ["tool overload", "too many tools", "not enough impact", "implementation"])) {
    return [
      "The tool-overload problem is really an attention problem wearing an IT costume.",
      "Districts do not need more dashboards as much as they need fewer places where teacher intent gets diluted.",
      prompt,
    ].join("\n");
  }

  if (hasAny(lower, ["bad", "no edtech", "movement", "screen"])) {
    return [
      "The anti-edtech argument gets more useful when it stops being a verdict and becomes a design test.",
      "The question is not whether technology belongs in learning, but which parts of learning it protects or distorts.",
      prompt,
    ].join("\n");
  }

  if (hasAny(lower, ["losses", "lost their jobs", "failure", "meltdown", "financial"])) {
    return [
      "The uncomfortable lesson in edtech failures is that learning value and business momentum can drift apart for a long time before anyone admits it.",
      "A company can scale activity without scaling trust, outcomes, or good incentives.",
      prompt,
    ].join("\n");
  }

  if (hasAny(lower, ["chem", "stem", "science", "lab", "physics", "biology"])) {
    return [
      "The strongest STEM teaching usually starts with something concrete enough for a student to argue with.",
      "Once an everyday object carries the abstraction, the vocabulary has somewhere to land.",
      prompt,
    ].join("\n");
  }

  if (hasAny(lower, ["teacher", "classroom", "student", "curriculum", "assessment"])) {
    return [
      "This is where edtech gets interesting to me: not replacing the teacher's move, but making the right move easier to see in the moment.",
      "A good tool should preserve productive struggle instead of sanding it away.",
      prompt,
    ].join("\n");
  }

  return [
    greenBias === "specific"
      ? `The useful test is whether it changes the learning moment described here, not whether it sounds good as a product category. ${focus ? `The line I would anchor on is: "${focus}"` : ""}`.trim()
      : "The useful test for this is whether it changes a real learning moment, not just whether the idea sounds good in a product update.",
    "Students remember the object, argument, or moment that made the abstraction feel real.",
    prompt,
  ].join("\n");
}

async function getLinkedInPage(browser) {
  const pages = browser.contexts().flatMap((context) => context.pages());
  const page = pages.find((p) => p.url().includes("linkedin.com")) ?? pages[0];
  if (!page) throw new Error("No debuggable LinkedIn page found.");
  return page;
}

async function assertNoPostComposer(page) {
  const hasComposer = await page.evaluate(() => {
    const root = document.querySelector("#interop-outlet")?.shadowRoot;
    if (!root) return false;
    const buttons = Array.from(root.querySelectorAll("button"));
    const hasPostButton = buttons.some((button) => (button.innerText || "").trim() === "Post");
    const hasTextEditor = !!root.querySelector("[contenteditable='true'][role='textbox']");
    return hasPostButton && hasTextEditor;
  });

  if (hasComposer) {
    throw new Error("A LinkedIn post composer is open. Press Post or discard it before phase 2 so it is not lost.");
  }
}

async function openSearch(page, searchTerm) {
  const url = `https://www.linkedin.com/search/results/content/?keywords=${encodeURIComponent(searchTerm)}`;
  log(`Searching LinkedIn content for "${searchTerm}".`);
  await page.bringToFront();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(4000);
}

async function findCandidateCard(page, history) {
  const used = new Set(history.comments.map((entry) => entry.fingerprint).filter(Boolean));
  for (let scroll = 0; scroll < 18; scroll += 1) {
    const candidate = await page.evaluate((usedFingerprints) => {
      const normalizeText = (text) => (text || "").replace(/\r/g, "").replace(/\s+/g, " ").trim();
      const fingerprintText = (text) => normalizeText(text).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 220);
      const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
      const usedSet = new Set(usedFingerprints);

      document.querySelectorAll("[data-codex-comment-candidate]").forEach((el) => {
        el.removeAttribute("data-codex-comment-candidate");
      });

      const elements = Array.from(document.querySelectorAll("article, div"));
      const candidates = elements
        .map((el) => {
          if (!visible(el)) return null;
          const rect = el.getBoundingClientRect();
          if (rect.width < 320 || rect.width > 760 || rect.height < 160 || rect.height > 950) return null;

          const buttons = Array.from(el.querySelectorAll("button, [role='button']"));
          const hasComment = buttons.some((button) => /(^|\s)comment(\s|$)/i.test(normalizeText(button.innerText || button.getAttribute("aria-label"))));
          const hasLike = buttons.some((button) => /(^|\s)like(\s|$)/i.test(normalizeText(button.innerText || button.getAttribute("aria-label"))));
          if (!hasComment || !hasLike) return null;

          const text = normalizeText(el.innerText);
          if (text.length < 180 || !/^feed post/i.test(text)) return null;

          const childPostCount = Array.from(el.querySelectorAll("article, div")).filter((child) => {
            if (child === el || !visible(child)) return false;
            const childRect = child.getBoundingClientRect();
            const childText = normalizeText(child.innerText);
            return childRect.width >= 320 && childRect.height >= 160 && /^feed post/i.test(childText);
          }).length;
          if (childPostCount > 0) return null;

          const fp = fingerprintText(text);
          if (!fp || usedSet.has(fp)) return null;
          return { el, text, fp, y: rect.y };
        })
        .filter(Boolean)
        .sort((a, b) => a.y - b.y);

      const chosen = candidates[0];
      if (!chosen) return null;

      const marker = `candidate-${Date.now()}-${Math.round(Math.random() * 100000)}`;
      chosen.el.setAttribute("data-codex-comment-candidate", marker);
      return { marker, postText: chosen.text, fingerprint: chosen.fp };
    }, Array.from(used));

    if (candidate) {
      const card = page.locator(`[data-codex-comment-candidate="${candidate.marker}"]`).first();
      const commentButton = card.getByRole("button", { name: /comment/i }).first();
      if ((await commentButton.count()) > 0) {
        return { card, commentButton, postText: candidate.postText, fingerprint: candidate.fingerprint };
      }
    }

    await page.mouse.wheel(0, 1400);
    await page.waitForTimeout(1600);
  }

  return null;
}

async function draftComment(page, commentButton, comment) {
  await commentButton.click();
  await page.waitForTimeout(1200);

  const editor = page
    .locator("div[contenteditable='true'][role='textbox'][aria-label*='comment'], div[contenteditable='true'][role='textbox'], div[contenteditable='true']")
    .first();
  await editor.waitFor({ state: "visible", timeout: 15000 });
  await editor.click();
  const marker = `draft-editor-${Date.now()}-${Math.round(Math.random() * 100000)}`;
  await editor.evaluate((el, value) => {
    el.setAttribute("data-codex-draft-editor", value);
  }, marker);
  await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
  await page.keyboard.press("Backspace");

  const lines = comment.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    if (i > 0) await page.keyboard.press("Shift+Enter");
    if (lines[i]) await page.keyboard.type(lines[i], { delay: 8 });
  }

  return marker;
}

async function commentDraftState(page, comment, marker) {
  const probe = comment.slice(0, 40);
  return page.evaluate(({ needle, markerValue }) => {
    const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const textOf = (el) => (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    const editors = Array.from(document.querySelectorAll("div[contenteditable='true']")).filter(visible);
    const markedEditor = markerValue ? document.querySelector(`[data-codex-draft-editor="${markerValue}"]`) : null;
    if (markedEditor && visible(markedEditor)) {
      const markedText = textOf(markedEditor);
      if (markedText.includes(needle)) return "drafted";
      return markedText.length === 0 ? "erased" : "drafted";
    }

    if (editors.some((editor) => textOf(editor).includes(needle))) return "drafted";

    const commentEditors = editors.filter((editor) => {
      const aria = editor.getAttribute("aria-label") || "";
      const parentText = textOf(editor.closest("form, article, div") || editor);
      return /comment/i.test(aria) || /comment/i.test(parentText);
    });
    if (commentEditors.some((editor) => textOf(editor).length === 0)) return "erased";

    const active = document.activeElement;
    if (active?.matches?.("div[contenteditable='true']") && visible(active) && textOf(active).length === 0) {
      return "erased";
    }

    if (commentEditors.some((editor) => textOf(editor).length > 0)) return "drafted";
    return "posted";
  }, { needle: probe, markerValue: marker });
}

async function waitForManualCommentPost(page, comment, marker) {
  for (let gong = 1; gong <= maxGongs; gong += 1) {
    await playGong();
    log(`Comment draft ready. Waiting ${Math.round(reminderMs / 1000)} seconds for manual Post click (${gong}/${maxGongs}).`);
    const deadline = Date.now() + reminderMs;
    while (Date.now() < deadline) {
      const state = await commentDraftState(page, comment, marker);
      if (state === "posted" || state === "erased") return state;
      await page.waitForTimeout(3000);
    }
  }
  return await commentDraftState(page, comment, marker);
}

async function main() {
  const chromium = loadChromium();
  const browser = await chromium.connectOverCDP(cdpUrl);
  const history = await readHistory();
  const training = await readTrainingExamples();
  const page = await getLinkedInPage(browser);

  await assertNoPostComposer(page);

  let completed = 0;
  let skipped = 0;
  let termIndex = 0;
  while (completed < targetCount) {
    let candidate = null;
    let activeTerm = null;
    for (let attempts = 0; attempts < searchTerms.length; attempts += 1) {
      activeTerm = searchTerms[termIndex % searchTerms.length];
      termIndex += 1;
      await openSearch(page, activeTerm);
      candidate = await findCandidateCard(page, history);
      if (candidate) break;
    }
    if (!candidate) {
      log(`No unused commentable search result found across ${searchTerms.length} search terms.`);
      break;
    }

    if (isHiringOrRolePost(extractPostBody(candidate.postText))) {
      skipped += 1;
      history.comments.push({
        id: `comment-${Date.now()}`,
        term: activeTerm,
        status: "skipped-hiring-role",
        draftedAt: null,
        postedAt: null,
        fingerprint: candidate.fingerprint,
        postPreview: candidate.postText.slice(0, 400),
        comment: null,
      });
      await writeHistory(history);
      log("Skipped candidate because it is role/hiring related.");
      await page.waitForTimeout(1000);
      continue;
    }

    const comment = buildComment(candidate.postText, training);
    if (!comment) {
      skipped += 1;
      history.comments.push({
        id: `comment-${Date.now()}`,
        term: activeTerm,
        status: "skipped-low-relevance",
        draftedAt: null,
        postedAt: null,
        fingerprint: candidate.fingerprint,
        postPreview: candidate.postText.slice(0, 400),
        comment: null,
      });
      await writeHistory(history);
      log("Skipped candidate because the post body was not clean or relevant enough for a good comment.");
      await page.waitForTimeout(1000);
      continue;
    }

    log(`Drafting comment ${completed + 1}/${targetCount}.`);
    const editorMarker = await draftComment(page, candidate.commentButton, comment);

    const draftedAt = nowIso();
    const result = await waitForManualCommentPost(page, comment, editorMarker);
    const posted = result === "posted";
    const erased = result === "erased";
    const status = posted ? "posted" : erased ? "erased" : "drafted-timeout";
    history.comments.push({
      id: `comment-${Date.now()}`,
      term: activeTerm,
      status,
      draftedAt,
      postedAt: posted ? nowIso() : null,
      fingerprint: candidate.fingerprint,
      postPreview: candidate.postText.slice(0, 400),
      comment,
    });
    await writeHistory(history);

    if (erased) {
      skipped += 1;
      log("Comment was erased. Marking this result skipped and moving to the next one.");
      await page.waitForTimeout(1000);
      continue;
    }

    if (!posted) {
      log("Comment still appears drafted after 3 reminders. Leaving it open and stopping phase 2.");
      break;
    }

    completed += 1;
    await page.waitForTimeout(2500);
  }

  log(`Phase 2 complete: ${completed}/${targetCount} comments posted by user, ${skipped} skipped after erase.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => {
  setTimeout(() => process.exit(process.exitCode ?? 0), 50);
});
