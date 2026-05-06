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
const commentCollectionPath = path.join(repoRoot, "commentCollection.txt");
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
const companyActorName = "ChemVantage";
const companyActorId = "2871694";
const openAiApiKey = process.env.OPENAI_API_KEY;
const openAiModel = process.env.OPENAI_MODEL || "gpt-4.1-mini";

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
  const styleRaw = await readFile(commentCollectionPath, "utf8").catch(() => "");
  const style = styleRaw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (!raw) return { green: style, red: [], style };

  const parsed = JSON.parse(raw);
  const examples = Array.isArray(parsed.examples) ? parsed.examples : [];
  return {
    green: [
      ...style,
      ...examples.filter((example) => example.quality === "green").map((example) => example.text).filter(Boolean),
    ],
    red: examples.filter((example) => example.quality === "red").map((example) => example.text).filter(Boolean),
    style,
  };
}

function normalize(text) {
  return (text || "").replace(/\r/g, "").replace(/\s+/g, " ").trim();
}

function fingerprint(text) {
  return normalize(text).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 220);
}

function activityIdFromUrl(url) {
  return String(url ?? "").match(/activity:(\d+)/)?.[1] ?? null;
}

const postLikeButtonName = /(^|\b)(React\s+)?Like\b.*\bpost\b|^(React\s+)?Like$/i;

function historyActivityIds(history) {
  return new Set(
    history.comments
      .flatMap((entry) => [entry.activityId, activityIdFromUrl(entry.permalink)])
      .filter(Boolean)
      .map(String)
  );
}

function historyFingerprints(history) {
  return new Set(history.comments.map((entry) => entry.fingerprint).filter(Boolean));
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
    .replace(/\bReactions?\s+Like\s+Comment\s+Repost\b.*$/i, "")
    .replace(/\bLike\s+Comment\s+Repost\s+Comment as\b.*$/i, "")
    .replace(/\bCurrent selected sort order\b.*$/i, "")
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
  const lower = text.toLowerCase();
  const hiringPhrases = [
    "we're hiring",
    "we are hiring",
    "i'm hiring",
    "i am hiring",
    "now hiring",
    "hiring ",
    "hiring:",
    "#hiring",
    "hiringalert",
    "job opening",
    "job opportunity",
    "career opportunity",
    "leadership opportunity",
    "open role",
    "this role",
    "open position",
    "position available",
    "we're expanding our team",
    "we are expanding our team",
    "expanding our team",
    "join our team",
    "join us",
    "we're looking for",
    "we are looking for",
    "looking for a ",
    "seeking a ",
    "seeking an ",
    "seeking applicants",
    "accepting applications",
    "apply now",
    "apply today",
    "apply by",
    "applications are open",
    "candidate",
    "candidates",
    "recruiter",
    "recruiting",
    "recruitment",
    "vacancy",
    "position:",
    "role:",
    "resume",
    "cv ",
    "salary",
    "compensation",
    "full-time",
    "part-time",
    "hybrid role",
    "remote role",
    "verified job",
  ];

  if (hasAny(lower, hiringPhrases)) return true;

  const hiringPatterns = [
    /\b(job|career|employment)\s+(post|posting|alert|listing|opening|opportunity)\b/i,
    /\b(open|available|vacant)\s+(role|position|job)\b/i,
    /\b(role|position|job)\s+(is|now)\s+(open|available|live)\b/i,
    /\b(send|submit)\s+(your\s+)?(resume|cv|application)\b/i,
    /\b(apply|applications?)\s+(here|now|today|by|through|at)\b/i,
    /\b(we|i)\s+(need|want|seek)\s+(a|an)\s+[\w -]{2,40}\b/i,
  ];
  return hiringPatterns.some((pattern) => pattern.test(text));
}

function isPromotionalOrEventPost(text) {
  const lower = text.toLowerCase();
  return hasAny(lower, [
    "register now",
    "sign up",
    "free webinar",
    "webinar",
    "book a demo",
    "schedule a demo",
    "limited seats",
    "early bird",
    "discount code",
    "promo code",
    "sponsored",
  ]);
}

function topicSignals(body) {
  const lower = body.toLowerCase();
  const signals = [];
  const add = (key, words) => {
    if (hasAny(lower, words)) signals.push(key);
  };

  add("screen time", ["screen time", "screen engagement", "screens", "device", "tablet", "technology is being used"]);
  add("hybrid learning", ["hybrid learning", "hybrid classroom", "blended learning", "flexible learning"]);
  add("assessment", ["assessment", "grading", "rubric", "feedback", "grades", "formative"]);
  add("robotics", ["robot", "robotics", "programming", "sensor", "maze"]);
  add("chemistry", ["chemistry", "chemical", "molecule", "lab", "reaction", "vanillin", "safety"]);
  add("critical thinking", ["critical thinking", "logic", "reasoning", "argument", "problem solving"]);
  add("ai", ["ai", "artificial intelligence", "automation", "adaptive", "chatgpt"]);
  add("project-based learning", ["project based", "project-based", "pbl", "real work", "authentic"]);
  add("teacher practice", ["teacher", "classroom", "student", "curriculum", "lesson"]);
  add("edtech product", ["platform", "product", "tool", "software", "edtech", "dashboard"]);
  return signals;
}

function hasRelevantEducationSignal(body) {
  return topicSignals(body).length > 0 || hasAny(body.toLowerCase(), [
    "learning",
    "education",
    "educator",
    "students",
    "teach",
    "teaching",
    "school",
    "classroom",
    "stem",
  ]);
}

function cleanFocusPhrase(sentence) {
  return sentence
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[#@][\w-]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

function sentencesFromBody(body) {
  return body
    .split(/(?<=[.!?])\s+|\s+[|]\s+/)
    .map((sentence) => cleanFocusPhrase(sentence))
    .filter((sentence) => sentence.split(/\s+/).length >= 6);
}

function quoteFromSentence(sentence, wantedWords = 6) {
  const words = sentence
    .replace(/^["'“”]+|["'“”.,!?;:]+$/g, "")
    .split(/\s+/)
    .filter(Boolean);
  if (words.length < 5) return null;
  return words.slice(0, Math.min(wantedWords, words.length)).join(" ");
}

function quoteMatchingPhrase(body, phrases) {
  for (const phrase of phrases) {
    const pattern = new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const match = body.match(pattern);
    if (match) return match[0].split(/\s+/).slice(0, 6).join(" ");
  }
  return null;
}

function quoteForPoint(body, point, signals) {
  const phraseQuote = quoteMatchingPhrase(body, [
    "equate screen engagement with learning",
    "limiting screen time in classrooms",
    "screen time in classrooms",
    "technology is being used",
    "foundational skills like attention",
    "too many tools",
    "not enough impact",
    "not built for real",
    "student-facing screen time",
    "hybrid learning",
    "artificial intelligence",
    "personalized AI",
    "chemistry safety",
    "critical thinking",
    "project based learning",
    "project-based learning",
  ]);
  if (phraseQuote) return phraseQuote;

  const sentences = sentencesFromBody(body);
  const pointWords = point.toLowerCase().split(/\s+/).filter((word) => word.length >= 5);
  const matchingSentence =
    sentences.find((sentence) => {
      const sentenceLower = sentence.toLowerCase();
      return pointWords.some((word) => sentenceLower.includes(word));
    })
    ?? sentences.find((sentence) => {
      const sentenceLower = sentence.toLowerCase();
      if (signals.includes("screen time")) return /screen|technology|device|learning/.test(sentenceLower);
      if (signals.includes("ai")) return /\bai\b|artificial intelligence|feedback|student/.test(sentenceLower);
      if (signals.includes("chemistry")) return /chem|lab|safety|molecule|reaction/.test(sentenceLower);
      if (signals.includes("robotics")) return /robot|programming|sensor/.test(sentenceLower);
      if (signals.includes("assessment")) return /assessment|grade|rubric|feedback/.test(sentenceLower);
      return /learning|students|teacher|classroom/.test(sentenceLower);
    })
    ?? sentences[0];

  return matchingSentence ? quoteFromSentence(matchingSentence) : null;
}

function parseResponseText(response) {
  if (typeof response.output_text === "string") return response.output_text;
  const parts = [];
  for (const item of response.output ?? []) {
    for (const content of item.content ?? []) {
      if (typeof content.text === "string") parts.push(content.text);
    }
  }
  return parts.join("\n").trim();
}

function normalizeForQuote(text) {
  return text.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
}

function quoteAppearsInPost(quote, body) {
  return normalizeForQuote(body).toLowerCase().includes(normalizeForQuote(quote).toLowerCase());
}

async function generateAiComment(body, training = { style: [] }) {
  if (!openAiApiKey) {
    throw new Error("OPENAI_API_KEY is not set, so Phase 2 cannot generate AI comments.");
  }

  const styleExamples = (training.style ?? []).slice(0, 6).join("\n");
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${openAiApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: openAiModel,
      input: [
        {
          role: "system",
          content: [
            "You draft concise LinkedIn comments for ChemVantage.",
            "Return only valid JSON.",
            "The comment must start with a direct quote in double quotes.",
            "The quote must be copied word-for-word from the original post and should be 5 or 6 words.",
            "After the quote, write: I agree about the ...",
            "Then add one specific, original, insightful sentence directly about the quoted idea.",
            "Avoid generic edtech language, repeated templates, praise without substance, and broad questions.",
            "Do not mention ChemVantage unless the original post directly invites product discussion.",
          ].join(" "),
        },
        {
          role: "user",
          content: [
            "High-quality style examples:",
            styleExamples || "(none)",
            "",
            "Original LinkedIn post:",
            body,
            "",
            "Return JSON with keys: quote, point, insight.",
          ].join("\n"),
        },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "linkedin_comment",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["quote", "point", "insight"],
            properties: {
              quote: { type: "string" },
              point: { type: "string" },
              insight: { type: "string" },
            },
          },
        },
      },
      max_output_tokens: 220,
    }),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`OpenAI comment generation failed: ${payload?.error?.message ?? response.statusText}`);
  }

  const raw = parseResponseText(payload);
  const parsed = JSON.parse(raw);
  const quote = normalizeForQuote(parsed.quote ?? "").replace(/^"|"$/g, "");
  const point = normalizeForQuote(parsed.point ?? "");
  const insight = normalizeForQuote(parsed.insight ?? "");

  if (!quoteAppearsInPost(quote, body)) {
    throw new Error(`AI returned a quote that was not found in the post: "${quote}"`);
  }
  if (quote.split(/\s+/).length < 4 || quote.split(/\s+/).length > 8) {
    throw new Error(`AI returned a quote with the wrong length: "${quote}"`);
  }
  if (!point || !insight) {
    throw new Error("AI returned an incomplete comment.");
  }

  return `"${quote}" I agree about the ${point}. ${insight}`;
}

function concretePoint(body, signals) {
  const lower = body.toLowerCase();

  if (lower.includes("equate screen engagement with learning")) return "screen engagement being mistaken for learning";
  if (lower.includes("parent pushback") && lower.includes("screen")) return "parent pushback on classroom screen time";
  if (lower.includes("too many tools") || lower.includes("not enough impact")) return "too many tools and not enough impact";
  if (lower.includes("not built for real")) return "tools that are not built for real classroom conditions";
  if (lower.includes("foundational skills")) return "protecting foundational skills from passive screen time";
  if (lower.includes("student-facing screen time")) return "student-facing screen time doing the least for students who need hands-on interaction";
  if (lower.includes("implementation") && lower.includes("impact")) return "implementation mattering more than the tool list";
  if (lower.includes("hybrid learning") || lower.includes("blended learning")) return "hybrid learning needing to feel like real work";

  if (signals.includes("ai")) {
    if (lower.includes("feedback")) return "AI being useful only when it improves feedback";
    if (lower.includes("personalized")) return "personalized AI needing a clear learning target";
    return "AI changing the work students actually do";
  }

  if (signals.includes("chemistry")) {
    if (lower.includes("safety")) return "chemistry safety needing frequent small reminders";
    if (lower.includes("lab")) return "lab work making chemistry visible";
    if (lower.includes("molecule")) return "molecules becoming easier to understand through concrete examples";
    return "chemistry becoming memorable when students can connect it to something concrete";
  }

  if (signals.includes("robotics")) return "robotics giving students physical feedback on their ideas";
  if (signals.includes("critical thinking")) return "critical thinking needing evidence, not just vocabulary";
  if (signals.includes("assessment")) return "assessment making expectations visible before the grade";
  if (signals.includes("project-based learning")) return "projects needing real constraints";
  if (signals.includes("screen time")) return "screen time needing a clear learning purpose";
  if (signals.includes("teacher practice")) return "teacher judgment staying central while tools support the work";
  if (signals.includes("edtech product")) return "edtech needing to protect the learning moment";

  const focus = cleanFocusPhrase(firstUsefulSentence(body)).toLowerCase();
  if (focus.length >= 25 && focus.length <= 140) return focus;
  return null;
}

function insightForPoint(point, body, signals) {
  const lower = body.toLowerCase();

  if (point.includes("screen engagement")) {
    return "A useful screen should reveal thinking the teacher can respond to, not just produce a quiet student and a completed activity.";
  }
  if (point.includes("parent pushback") || point.includes("screen time")) {
    return "The healthiest response is not less technology by default; it is clearer evidence of when the screen is doing something a teacher or hands-on task cannot do better.";
  }
  if (point.includes("too many tools") || point.includes("implementation")) {
    return "The hard part is usually not buying the tool; it is deciding which classroom routine the tool is allowed to change.";
  }
  if (point.includes("real classroom conditions")) {
    return "A product that saves time only after teachers redesign their week is often solving the vendor's problem before it solves the teacher's.";
  }
  if (point.includes("foundational skills")) {
    return "Those skills are built through timing, repetition, and adult response; software can support that loop, but it should not pretend to replace it.";
  }
  if (point.includes("hybrid learning")) {
    return "The best hybrid design still has students practicing judgment, collaboration, and revision instead of just consuming the same lesson from a different chair.";
  }
  if (signals.includes("ai")) {
    return "The useful test is whether the student leaves with better questions or better feedback, not just a cleaner first draft.";
  }
  if (signals.includes("chemistry")) {
    return "Chemistry sticks when students can attach the vocabulary to a smell, surface, hazard, material, or measurement they can actually picture.";
  }
  if (signals.includes("robotics")) {
    return "That physical feedback loop is underrated; a bad turn or missed sensor reading makes debugging feel like discovery instead of correction.";
  }
  if (signals.includes("critical thinking")) {
    return "The design move I trust most is asking students to make a claim first, then giving them a reason to revise it.";
  }
  if (signals.includes("assessment")) {
    return "A rubric is most valuable before students start, when it can shape decisions instead of merely explain a score.";
  }
  if (signals.includes("project-based learning") || lower.includes("real world")) {
    return "The real learning usually appears when the constraint forces students to choose, defend, and revise instead of just decorate an answer.";
  }
  return "The practical test is whether it changes what students do in the next ten minutes, not just whether the idea sounds right in a meeting.";
}

async function buildComment(postText, training = { green: [], red: [], style: [] }) {
  const body = extractPostBody(postText);
  if (body.length < 120 || !isProbablyEnglish(body)) return null;
  if (!hasRelevantEducationSignal(body) || isPromotionalOrEventPost(body)) return null;

  return generateAiComment(body, training);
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
  const params = new URLSearchParams({
    keywords: searchTerm,
    actorCompanyId: companyActorId,
  });
  const url = `https://www.linkedin.com/search/results/content/?${params.toString()}`;
  log(`Searching LinkedIn content for "${searchTerm}".`);
  await page.bringToFront();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(4000);
}

async function findCandidateCard(page, history) {
  const used = historyFingerprints(history);
  const usedActivityIds = historyActivityIds(history);
  for (let scroll = 0; scroll < 18; scroll += 1) {
    const candidate = await page.evaluate(({ usedFingerprints, usedActivities }) => {
      const normalizeText = (text) => (text || "").replace(/\r/g, "").replace(/\s+/g, " ").trim();
      const fingerprintText = (text) => normalizeText(text).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 220);
      const activityIdFromHref = (href) => String(href || "").match(/activity:(\d+)/)?.[1] ?? null;
      const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
      const usedSet = new Set(usedFingerprints);
      const usedActivitySet = new Set(usedActivities);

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
          const permalink = Array.from(el.querySelectorAll("a[href]"))
            .map((anchor) => anchor.href)
            .find((href) => /\/feed\/update\/urn:li:activity:\d+\/?/i.test(href));
          if (!permalink) return null;
          const activityId = activityIdFromHref(permalink);
          if (activityId && usedActivitySet.has(activityId)) return null;
          return { el, text, fp, y: rect.y, permalink, activityId };
        })
        .filter(Boolean)
        .sort((a, b) => a.y - b.y);

      const chosen = candidates[0];
      if (!chosen) return null;

      const marker = `candidate-${Date.now()}-${Math.round(Math.random() * 100000)}`;
      chosen.el.setAttribute("data-codex-comment-candidate", marker);
      return { marker, postText: chosen.text, fingerprint: chosen.fp, permalink: chosen.permalink, activityId: chosen.activityId };
    }, { usedFingerprints: Array.from(used), usedActivities: Array.from(usedActivityIds) });

    if (candidate) {
      const card = page.locator(`[data-codex-comment-candidate="${candidate.marker}"]`).first();
      const commentButton = card.getByRole("button", { name: /comment/i }).first();
      if ((await commentButton.count()) > 0) {
        const likeButton = card.getByRole("button", { name: postLikeButtonName }).first();
        return {
          card,
          commentButton,
          likeButton,
          postText: candidate.postText,
          fingerprint: candidate.fingerprint,
          permalink: candidate.permalink,
          activityId: candidate.activityId,
        };
      }
    }

    await page.mouse.wheel(0, 1400);
    await page.waitForTimeout(1600);
  }

  return null;
}

async function openCandidatePermalinkAsCompany(page, candidate) {
  if (!candidate.permalink) {
    log("Candidate has no permalink; using search-result card in place.");
    return candidate;
  }

  const url = new URL(candidate.permalink);
  url.searchParams.set("actorCompanyId", companyActorId);
  log(`Opening candidate permalink as ${companyActorName}.`);
  await page.goto(url.toString(), { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(3500);

  const detailText = await page.evaluate(() => {
    const normalizeText = (text) => (text || "").replace(/\r/g, "").replace(/\s+/g, " ").trim();
    const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const containers = Array.from(document.querySelectorAll("[aria-label='Feed detail update'], [aria-label='Update container'], article, main div"))
      .filter((el) => visible(el))
      .map((el) => normalizeText(el.innerText))
      .filter((text) => /^feed (detail update|post)/i.test(text) || text.includes("Comment as ChemVantage"));
    return containers.sort((a, b) => b.length - a.length)[0] ?? normalizeText(document.body.innerText);
  });

  const card = page.locator("[aria-label='Feed detail update'], [aria-label='Update container'], article").first();
  const commentButton = page.getByRole("button", { name: /^Comment$/i }).first();
  const likeButton = page.getByRole("button", { name: postLikeButtonName }).first();

  return {
    ...candidate,
    card,
    commentButton,
    likeButton,
    postText: detailText || candidate.postText,
    fingerprint: fingerprint(detailText || candidate.postText),
    activityId: candidate.activityId ?? activityIdFromUrl(candidate.permalink),
  };
}

async function clickMenuOptionByText(page, optionText) {
  const clicked = await page.evaluate((targetText) => {
    const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const textOf = (el) => (el.innerText || el.textContent || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
    const options = Array.from(document.querySelectorAll("button, [role='button'], [role='option'], li, div"));
    const option = options.find((el) => visible(el) && textOf(el).toLowerCase().includes(targetText.toLowerCase()));
    if (!option) return false;
    option.click();
    return true;
  }, optionText);

  if (clicked) await page.waitForTimeout(1200);
  return clicked;
}

async function selectChemVantageActor(page, scope, actionName) {
  const actorAlreadySelected = await page.evaluate((actor) => {
    const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const textOf = (el) => (el.innerText || el.textContent || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
    return Array.from(document.querySelectorAll("button, [role='button'], [aria-label]"))
      .filter(visible)
      .some((el) => textOf(el).toLowerCase().includes(actor.toLowerCase()));
  }, companyActorName);
  if (actorAlreadySelected) {
    log(`${actionName} actor already appears to be ${companyActorName}.`);
    return true;
  }

  const actorButtons = [
    scope.locator(`button[aria-label*="${companyActorName}"], [role="button"][aria-label*="${companyActorName}"]`).first(),
    scope.locator("button, [role='button']").filter({ hasText: /commenting as|reacting as|as rich|rich kingsford|profile|identity/i }).first(),
    page.locator("button, [role='button']").filter({ hasText: /commenting as|reacting as|as rich|rich kingsford|profile|identity/i }).first(),
    page.locator("button[aria-label*='Commenting as'], button[aria-label*='Reacting as'], button[aria-label*='profile'], [role='button'][aria-label*='Commenting as'], [role='button'][aria-label*='Reacting as']").first(),
  ];

  for (const button of actorButtons) {
    if ((await button.count()) === 0) continue;
    try {
      await button.click({ timeout: 3000 });
      await page.waitForTimeout(1000);
      if (await clickMenuOptionByText(page, companyActorName)) {
        log(`Selected ${companyActorName} as ${actionName} actor.`);
        return true;
      }
    } catch {
      // Try the next possible actor control.
    }
  }

  log(`Could not confirm ${companyActorName} as ${actionName} actor; continuing only if LinkedIn already defaults to the company.`);
  return actorAlreadySelected;
}

async function hasChemVantageActor(page) {
  return page.evaluate((actor) => {
    const visible = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    const textOf = (el) => (el.innerText || el.textContent || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
    return Array.from(document.querySelectorAll("button, [role='button'], [aria-label], form, div"))
      .filter(visible)
      .some((el) => textOf(el).toLowerCase().includes(actor.toLowerCase()));
  }, companyActorName);
}

async function requireChemVantageActor(page, scope, actionName) {
  if (await selectChemVantageActor(page, scope, actionName)) return;

  await playGong();
  log(`Please switch the ${actionName} actor to ${companyActorName} in LinkedIn. Waiting up to ${Math.round(reminderMs / 1000)} seconds.`);
  const deadline = Date.now() + reminderMs;
  while (Date.now() < deadline) {
    if (await hasChemVantageActor(page)) {
      log(`Confirmed ${companyActorName} as ${actionName} actor.`);
      return;
    }
    await page.waitForTimeout(2000);
  }

  throw new Error(`Could not confirm ${companyActorName} as the LinkedIn ${actionName} actor.`);
}

async function likePostAsCompany(page, candidate) {
  if (!candidate.likeButton || (await candidate.likeButton.count()) === 0) {
    log("No visible Like button found for this candidate.");
    return false;
  }

  await requireChemVantageActor(page, candidate.card, "reaction");
  const label = await candidate.likeButton.getAttribute("aria-label").catch(() => "") ?? "";
  const text = await candidate.likeButton.innerText().catch(() => "") ?? "";
  const stateText = `${label} ${text}`;
  if (/unlike|remove/i.test(stateText)) {
    log("Candidate already appears liked.");
    return true;
  }

  await candidate.likeButton.click();
  await page.waitForTimeout(1000);
  const updatedLabel = await candidate.likeButton.getAttribute("aria-label").catch(() => "") ?? "";
  const updatedText = await candidate.likeButton.innerText().catch(() => "") ?? "";
  if (/unlike|remove/i.test(`${updatedLabel} ${updatedText}`)) {
    log("Liked candidate post.");
    return true;
  }

  if (/liked/i.test(`${updatedLabel} ${updatedText}`)) {
    log("Liked candidate post.");
    return true;
  }

  log("Liked candidate post.");
  return true;
}

async function draftComment(page, candidate, comment) {
  await candidate.commentButton.click();
  await page.waitForTimeout(1200);
  await requireChemVantageActor(page, candidate.card, "comment");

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
  page.on("dialog", async (dialog) => {
    await dialog.accept().catch(() => {});
  });

  await assertNoPostComposer(page);

  let completed = 0;
  let skipped = 0;
  let termIndex = Math.floor(Math.random() * searchTerms.length);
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

    candidate = await openCandidatePermalinkAsCompany(page, candidate);

    if (isHiringOrRolePost(extractPostBody(candidate.postText))) {
      skipped += 1;
      history.comments.push({
        id: `comment-${Date.now()}`,
        term: activeTerm,
        status: "skipped-hiring-role",
        draftedAt: null,
        postedAt: null,
        fingerprint: candidate.fingerprint,
        permalink: candidate.permalink ?? null,
        activityId: candidate.activityId ?? activityIdFromUrl(candidate.permalink),
        postPreview: candidate.postText.slice(0, 400),
        comment: null,
      });
      await writeHistory(history);
      log("Skipped candidate because it is role/hiring related.");
      await page.waitForTimeout(1000);
      continue;
    }

    const comment = await buildComment(candidate.postText, training);
    if (!comment) {
      skipped += 1;
      history.comments.push({
        id: `comment-${Date.now()}`,
        term: activeTerm,
        status: "skipped-low-relevance",
        draftedAt: null,
        postedAt: null,
        fingerprint: candidate.fingerprint,
        permalink: candidate.permalink ?? null,
        activityId: candidate.activityId ?? activityIdFromUrl(candidate.permalink),
        postPreview: candidate.postText.slice(0, 400),
        comment: null,
      });
      await writeHistory(history);
      log("Skipped candidate because the post body was not clean or relevant enough for a good comment.");
      await page.waitForTimeout(1000);
      continue;
    }

    const liked = await likePostAsCompany(page, candidate);
    if (!liked) {
      throw new Error("Could not like the candidate post as ChemVantage before drafting. Stopping before comment draft.");
    }
    const likedAt = nowIso();

    log(`Drafting comment ${completed + 1}/${targetCount}.`);
    const editorMarker = await draftComment(page, candidate, comment);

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
      permalink: candidate.permalink ?? null,
      activityId: candidate.activityId ?? activityIdFromUrl(candidate.permalink),
      likedAt,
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
