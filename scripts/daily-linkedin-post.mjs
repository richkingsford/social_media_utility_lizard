import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { appendFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);
const repoRoot = path.resolve(__dirname, "..");
const collectionPath = path.join(repoRoot, "data", "post-collection.json");
const hashtagsPath = path.join(repoRoot, "hashtags.txt");
const gongPath = path.join(repoRoot, "gong.mp3");
const defaultCdpUrl = process.argv.slice(2).find((arg) => !arg.startsWith("--")) || "http://localhost:9222";
const bundledPlaywrightPath = "C:\\Users\\rking\\.cache\\codex-runtimes\\codex-primary-runtime\\dependencies\\node\\node_modules\\playwright";
const externalRepoRoot = "C:\\dev\\imageUtility_panda\\imageUtility_panda";
const externalPostsPath = path.join(externalRepoRoot, "data", "posts.json");
const logPath = path.join(repoRoot, "data", "daily-linkedin-post.log");
const phase2ScriptPath = path.join(repoRoot, "scripts", "daily-phase2-comments.mjs");
const linkedInComposerUrl =
  "https://www.linkedin.com/company/2871694/admin/page-posts/published?share=true&shareActorType=ORGANIZATION&shareOrganizationActor=urn%3Ali%3Afsd_company%3A2871694";
const mode = process.argv.includes("--mark-posted") ? "mark-posted" : "draft";
const assumeComposerOpen = process.argv.includes("--assume-open");
const gongOnly = process.argv.includes("--gong-only");
const phase1Only = process.argv.includes("--phase1-only");
const composerWaitMs = 30 * 1000;
const postReminderMs = 90 * 1000;
const maxPostGongs = 3;
const hashtagCount = 3;
const hashtagRules = [
  ["#ChemistryEducation", ["chemistry", "chemical", "molecule", "functional group", "aldehyde", "alcohol", "vanillin", "bond", "ph", "reaction", "entropy", "solubility", "vapor pressure"]],
  ["#ChemistryTeaching", ["chemistry", "chemical", "molecule", "functional group", "aldehyde", "alcohol", "vanillin", "bond", "reaction", "teaching", "teacher", "teach"]],
  ["#ChemistryTeacher", ["chemistry", "teacher", "classroom", "students", "teaching", "teach"]],
  ["#ScienceEducation", ["science", "environmental", "air pollution", "evidence", "model", "invisible", "students", "teach", "learning"]],
  ["#ScienceTeaching", ["science", "teach", "teacher", "teaching", "classroom", "students", "visual"]],
  ["#STEMEducation", ["stem", "science", "technology", "engineering", "math", "chemistry", "students", "education", "learning"]],
  ["#STEMTeaching", ["stem", "science", "chemistry", "teach", "teaching", "teacher", "classroom", "students"]],
  ["#STEMTeachers", ["stem", "science", "chemistry", "teacher", "teachers", "classroom"]],
  ["#EdTech", ["edtech", "platform", "tool", "software", "technology", "digital", "online", "ai"]],
  ["#EducationTechnology", ["education technology", "edtech", "platform", "tool", "software", "technology", "digital", "online", "ai"]],
  ["#AIinEducation", ["ai", "artificial intelligence", "machine learning", "generate", "automation"]],
  ["#LearningDesign", ["learning", "design", "student", "students", "concept", "analogy", "visual", "object", "anchor", "sticky"]],
  ["#InstructionalDesign", ["instructional", "curriculum", "lesson", "learning", "teach", "teaching", "concept", "assessment"]],
  ["#TeachingStrategies", ["strategy", "strategies", "teach", "teaching", "teacher", "students", "question", "analogy", "example"]],
  ["#ActiveLearning", ["active", "argue", "wrestle", "question", "hands-on", "object", "students", "discussion"]],
  ["#ProjectBasedLearning", ["project", "project-based", "build", "make", "experiment", "hands-on"]],
  ["#InquiryBasedLearning", ["inquiry", "question", "why", "what", "ask", "argue", "wrestle", "curiosity"]],
  ["#CriticalThinking", ["critical thinking", "argue", "why", "question", "evidence", "model", "reason", "wrestle"]],
  ["#StudentEngagement", ["engagement", "engaging", "students", "hook", "sensory", "visual", "wonder", "curiosity"]],
  ["#K12Education", ["k12", "k-12", "school", "classroom", "teacher", "students"]],
  ["#HigherEducation", ["higher education", "college", "university", "ap chem", "course"]],
  ["#OnlineLearning", ["online", "remote", "digital", "platform", "course"]],
  ["#DigitalLearning", ["digital", "online", "platform", "technology", "tool", "software"]],
  ["#LearningScience", ["learning science", "learning", "retain", "memory", "concept", "sticky", "cognitive"]],
  ["#Assessment", ["assessment", "grade", "grading", "quiz", "test", "feedback", "homework"]],
  ["#FormativeAssessment", ["formative", "feedback", "assessment", "question", "practice", "misconception"]],
  ["#EducationalInnovation", ["innovation", "new", "platform", "tool", "technology", "design", "ai"]],
  ["#OpenEducation", ["open education", "openstax", "open", "oer"]],
  ["#ChemVantage", ["chemvantage", "chemistry", "stem", "learning", "students"]],
  ["#TeacherTools", ["tool", "tools", "teacher", "teachers", "classroom", "platform"]],
];
const defaultRelevantHashtags = ["#ChemVantage", "#STEMEducation", "#ScienceEducation"];

function composerEditor(page) {
  return page
    .locator(
      [
        "#interop-outlet div[contenteditable='true'][role='textbox']",
        "#interop-outlet div[contenteditable='true'][aria-label*='Text editor']",
        "div[contenteditable='true'][role='textbox']",
        "div[contenteditable='true'][aria-label*='text editor']",
        "div[contenteditable='true']",
      ].join(", ")
    )
    .first();
}

function nowIso() {
  return new Date().toISOString();
}

function log(message) {
  const line = `[${nowIso()}] ${message}`;
  appendFileSync(logPath, `${line}\n`, "utf8");
  console.log(`[daily] ${message}`);
}

function normalizeCollection(collection) {
  return {
    version: collection.version ?? 1,
    lastUpdated: collection.lastUpdated ?? null,
    posts: Array.isArray(collection.posts) ? collection.posts : [],
    history: Array.isArray(collection.history) ? collection.history : [],
  };
}

async function readCollection() {
  const raw = await readFile(collectionPath, "utf8");
  return normalizeCollection(JSON.parse(raw));
}

async function writeCollection(collection) {
  collection.lastUpdated = nowIso();
  await writeFile(collectionPath, `${JSON.stringify(collection, null, 2)}\n`, "utf8");
}

async function readHashtags() {
  if (!existsSync(hashtagsPath)) return defaultRelevantHashtags;
  const raw = await readFile(hashtagsPath, "utf8");
  const tags = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^#[A-Za-z0-9_]+$/.test(line));
  return tags.length > 0 ? tags : defaultRelevantHashtags;
}

function postText(post) {
  if (typeof post.text === "string") return post.text.trim();
  if (typeof post.post === "string") return post.post.trim();
  if (Array.isArray(post.lines)) return post.lines.join("\n").trim();
  return "";
}

function hashtagSourceText(post, text) {
  return [
    text,
    post.concept,
    post.selectedIdea,
    post.source,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function keywordScore(sourceText, keyword) {
  const normalized = keyword.toLowerCase();
  if (normalized.includes(" ")) return sourceText.includes(normalized) ? 3 : 0;
  const pattern = new RegExp(`\\b${normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\b`, "i");
  return pattern.test(sourceText) ? 2 : 0;
}

function selectRelevantHashtags(post, text, availableTags) {
  const allowed = new Set(availableTags);
  const sourceText = hashtagSourceText(post, text);
  const scored = hashtagRules
    .filter(([tag]) => allowed.has(tag))
    .map(([tag, keywords], index) => ({
      tag,
      index,
      score: keywords.reduce((total, keyword) => total + keywordScore(sourceText, keyword), 0),
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index);

  const selected = scored.map((item) => item.tag);
  for (const tag of defaultRelevantHashtags) {
    if (selected.length >= hashtagCount) break;
    if (allowed.has(tag) && !selected.includes(tag)) selected.push(tag);
  }

  for (const tag of availableTags) {
    if (selected.length >= hashtagCount) break;
    if (!selected.includes(tag)) selected.push(tag);
  }

  return selected.slice(0, hashtagCount);
}

function appendHashtags(text, hashtags) {
  const cleanText = text.trimEnd();
  return `${cleanText}\n\n${hashtags.join(" ")}`;
}

function postId(post) {
  if (post.id) return String(post.id);
  if (Number.isFinite(post.index)) return `panda-${post.index}`;
  if (post.concept && post.selectedIdea) {
    return `${post.concept}-${post.selectedIdea}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }
  return null;
}

function isPosted(collection, id) {
  return collection.posts.some((post) => String(post.id) === id && post.postedAt)
    || collection.history.some((event) => String(event.id) === id && event.action === "posted");
}

async function readExternalPosts() {
  if (!existsSync(externalPostsPath)) return [];
  const raw = await readFile(externalPostsPath, "utf8");
  const source = JSON.parse(raw);
  return Array.isArray(source.posts) ? source.posts : [];
}

async function loadCandidatePosts(collection) {
  const externalPosts = (await readExternalPosts()).map((post) => ({
    ...post,
    id: postId(post),
    status: "ready",
    source: "imageUtility_panda",
  }));
  const collectionIds = new Set(collection.posts.map((post) => postId(post)).filter(Boolean));
  const newExternalPosts = externalPosts.filter((post) => !collectionIds.has(postId(post)));

  return [...collection.posts, ...newExternalPosts];
}

function nextAvailablePost(collection, candidates) {
  const eligiblePosts = candidates.filter((post) => {
    const id = postId(post);
    const text = postText(post);
    if (!id || !text) return false;
    if (post.postedAt || post.draftedAt || isPosted(collection, id)) return false;
    return !post.status || ["ready", "queued", "new"].includes(String(post.status).toLowerCase());
  });

  if (eligiblePosts.length === 0) return null;
  const selectedIndex = Math.floor(Math.random() * eligiblePosts.length);
  log(`Randomly selected 1 of ${eligiblePosts.length} eligible unused posts.`);
  return eligiblePosts[selectedIndex];
}

function latestDraftedPost(collection) {
  return [...collection.posts].reverse().find((post) => post.draftedAt && !post.postedAt);
}

function imageFilePath(post) {
  if (typeof post.imageFile === "string" && post.imageFile.trim()) {
    return path.resolve(repoRoot, post.imageFile);
  }

  if (typeof post.imagePath !== "string" || !post.imagePath.trim()) {
    return null;
  }

  const imagePath = post.imagePath.trim();
  if (path.isAbsolute(imagePath) && existsSync(imagePath)) {
    return imagePath;
  }

  if (imagePath.startsWith("/generated/")) {
    return path.join(externalRepoRoot, "public", imagePath);
  }

  return path.resolve(externalRepoRoot, imagePath);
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

function playGong() {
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

  const child = spawn("powershell.exe", ["-NoProfile", "-Command", command], {
    stdio: "inherit",
  });
  return new Promise((resolve) => {
    child.on("exit", (code) => resolve(code === 0));
    child.on("error", () => resolve(false));
  });
}

async function findLinkedInPage(browser) {
  const pages = browser.contexts().flatMap((context) => context.pages());
  const linkedInPage = pages.find((page) => page.url().includes("linkedin.com")) ?? pages[0];
  if (!linkedInPage) throw new Error("No debuggable browser page found.");
  return linkedInPage;
}

async function openComposer(page) {
  log("Opening ChemVantage LinkedIn composer.");
  await page.bringToFront();
  await page.goto(linkedInComposerUrl, {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(2000);
  await waitForComposer(page);
}

async function fillComposer(page, text) {
  log("Typing post text.");
  const editor = composerEditor(page);

  await editor.waitFor({ state: "visible", timeout: 15000 });
  await editor.click();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+A" : "Control+A");
  await page.keyboard.press("Backspace");

  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    if (i > 0) await page.keyboard.press("Shift+Enter");
    if (lines[i]) await page.keyboard.type(lines[i], { delay: 8 });
  }

  const postButton = page.getByRole("button", { name: /^post$/i }).last();
  await postButton.waitFor({ state: "visible", timeout: 15000 });
}

async function postDraftState(page, text) {
  const probe = text.slice(0, 40);
  return page.evaluate((needle) => {
    const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const textOf = (el) => (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
    const editors = Array.from(document.querySelectorAll("div[contenteditable='true']")).filter(visible);
    if (editors.some((editor) => textOf(editor).includes(needle))) return "drafted";

    const postButtons = Array.from(document.querySelectorAll("button, [role='button']")).filter((el) => {
      const label = (el.innerText || el.textContent || el.getAttribute("aria-label") || "").trim();
      return visible(el) && /^post$/i.test(label);
    });
    if (postButtons.length > 0 && editors.some((editor) => textOf(editor).length === 0)) return "erased";
    return "posted";
  }, probe);
}

async function waitForManualLinkedInPost(page, text) {
  for (let gong = 1; gong <= maxPostGongs; gong += 1) {
    await playGong();
    log(`Post draft ready. Waiting ${Math.round(postReminderMs / 1000)} seconds for manual Post click (${gong}/${maxPostGongs}).`);
    const deadline = Date.now() + postReminderMs;
    while (Date.now() < deadline) {
      const state = await postDraftState(page, text);
      if (state === "posted" || state === "erased") return state;
      await page.waitForTimeout(3000);
    }
  }
  return await postDraftState(page, text);
}

async function runPhase2(cdpUrl) {
  log("Starting phase 2 comments.");
  const child = spawn(process.execPath, [phase2ScriptPath, cdpUrl, "--count=5"], {
    cwd: repoRoot,
    stdio: "inherit",
  });

  return new Promise((resolve, reject) => {
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Phase 2 exited with code ${code}.`));
    });
    child.on("error", reject);
  });
}

async function waitForComposer(page) {
  log("Waiting for an open LinkedIn composer.");
  await page.bringToFront();
  const editor = composerEditor(page);
  await editor.waitFor({ state: "visible", timeout: composerWaitMs });
}

async function addImageIfAvailable(page, post) {
  const filePath = imageFilePath(post);
  if (!filePath || !existsSync(filePath)) {
    log("No image file found for this post; drafting text only.");
    return null;
  }

  log(`Attaching image: ${filePath}`);
  let mediaButton = page.locator("#interop-outlet button[aria-label='Add media'], button[aria-label='Add media']").first();
  if ((await mediaButton.count()) === 0) {
    mediaButton = page
      .locator("button, div[role='button']")
      .filter({ hasText: /^(Add media|Media|Photo|Image)$/i })
      .first();
  }

  let fileChooser = null;
  if ((await mediaButton.count()) > 0) {
    const chooserPromise = page.waitForEvent("filechooser", { timeout: 5000 }).catch(() => null);
    await mediaButton.click();
    fileChooser = await chooserPromise;
    await page.waitForTimeout(700);
  }

  if (fileChooser) {
    await fileChooser.setFiles(filePath);
  } else {
    const fileInput = page.locator("input[type='file']").last();
    await fileInput.setInputFiles(filePath, { timeout: 7000 });
  }

  await page.waitForTimeout(7000);
  await confirmMediaIfNeeded(page);
  return filePath;
}

async function confirmMediaIfNeeded(page) {
  const labels = [/^Next$/i, /^Done$/i];
  for (const label of labels) {
    const clicked = await page.evaluate((patternSource) => {
      const pattern = new RegExp(patternSource, "i");
      const roots = [document, document.querySelector("#interop-outlet")?.shadowRoot].filter(Boolean);
      for (const root of roots) {
        const buttons = Array.from(root.querySelectorAll("button, [role='button']"));
        const button = buttons.find((el) => {
          const labelText = (el.innerText || el.textContent || el.getAttribute("aria-label") || "").trim();
          const disabled = el.disabled || el.getAttribute("aria-disabled") === "true";
          return !disabled && pattern.test(labelText);
        });
        if (button) {
          button.click();
          return true;
        }
      }
      return false;
    }, label.source);

    if (clicked) {
      log(`Clicked media confirmation button: ${label.source.replaceAll("^", "").replaceAll("$", "").replaceAll("\\", "")}`);
      await page.waitForTimeout(3000);
    }
  }
}

function upsertTrackedPost(collection, sourcePost) {
  const id = postId(sourcePost);
  let trackedPost = collection.posts.find((post) => String(post.id) === id);
  if (!trackedPost) {
    trackedPost = {
      id,
      source: sourcePost.source ?? "local",
      sourceIndex: sourcePost.index ?? null,
      concept: sourcePost.concept ?? null,
      selectedIdea: sourcePost.selectedIdea ?? null,
      imagePath: sourcePost.imagePath ?? null,
      text: postText(sourcePost),
      status: "ready",
    };
    collection.posts.push(trackedPost);
  }
  return trackedPost;
}

async function main() {
  if (gongOnly) {
    log("Playing gong test.");
    await playGong();
    return;
  }

  const collection = await readCollection();
  if (mode === "mark-posted") {
    const post = latestDraftedPost(collection);
    if (!post) {
      log("No drafted-but-unposted item found to mark posted.");
      return;
    }

    const postedAt = nowIso();
    post.status = "posted";
    post.postedAt = postedAt;
    collection.history.push({
      id: post.id,
      action: "posted",
      at: postedAt,
    });
    await writeCollection(collection);
    log(`Marked ${post.id} as posted.`);
    return;
  }

  const candidates = await loadCandidatePosts(collection);
  const sourcePost = nextAvailablePost(collection, candidates);

  if (!sourcePost) {
    console.log(`No unused posts found in ${collectionPath} or ${externalPostsPath}`);
    console.log("Add posts like: { \"id\": \"post-001\", \"text\": \"Your LinkedIn post...\", \"status\": \"ready\" }");
    return;
  }

  const trackedPost = upsertTrackedPost(collection, sourcePost);
  const text = postText(sourcePost);
  const hashtags = selectRelevantHashtags(sourcePost, text, await readHashtags());
  const draftText = appendHashtags(text, hashtags);
  log(`Selected hashtags: ${hashtags.join(" ")}`);
  const chromium = loadChromium();
  const browser = await chromium.connectOverCDP(defaultCdpUrl);

  const page = await findLinkedInPage(browser);
  if (assumeComposerOpen) {
    await waitForComposer(page);
  } else {
    await openComposer(page);
  }
  let attachedImage = null;
  try {
    attachedImage = await addImageIfAvailable(page, sourcePost);
  } catch (error) {
    log(`Image attach failed, leaving text draft in place: ${error.message}`);
  }
  await fillComposer(page, draftText);

  const at = nowIso();
  trackedPost.status = "drafted";
  trackedPost.draftedAt = at;
  trackedPost.attachedImage = attachedImage;
  trackedPost.hashtags = hashtags;
  collection.history.push({
    id: trackedPost.id,
    action: "drafted",
    at,
    attachedImage,
    hashtags,
    preview: draftText.slice(0, 120),
  });
  await writeCollection(collection);

  console.log(`Drafted ${trackedPost.id} in LinkedIn and marked it as drafted.`);
  const postResult = await waitForManualLinkedInPost(page, draftText);
  if (postResult === "erased") {
    log("Post draft was erased. Leaving it marked drafted so it can be reset deliberately.");
    return;
  }

  if (postResult !== "posted") {
    log("Post still appears drafted after 3 reminders. Leaving it open and stopping before phase 2.");
    return;
  }

  const postedAt = nowIso();
  trackedPost.status = "posted";
  trackedPost.postedAt = postedAt;
  collection.history.push({
    id: trackedPost.id,
    action: "posted",
    at: postedAt,
  });
  await writeCollection(collection);
  log(`Marked ${trackedPost.id} as posted.`);
  if (phase1Only) {
    log("Phase 1 complete; skipping phase 2 because --phase1-only was provided.");
    return;
  }
  await runPhase2(defaultCdpUrl);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => {
  setTimeout(() => process.exit(process.exitCode ?? 0), 50);
});
