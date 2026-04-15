import { mkdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { chromium } from "playwright";

type CliOptions = {
  url: string;
  screenshot: boolean;
  outputDir: string;
  json: boolean;
  timeoutMs: number;
  settleMs: number;
};

type PageSummary = {
  url: string;
  finalUrl: string;
  title: string;
  description: string;
  siteName: string;
  textPreview: string;
  screenshotPath?: string;
};

function printUsage(): void {
  console.log(`
social_media_utility_lizard v1

Usage:
  npm run dev -- <url> [--screenshot] [--json] [--output-dir <dir>] [--timeout <ms>] [--settle <ms>]
  npm run build
  npm run start -- <url> [--screenshot] [--json] [--output-dir <dir>] [--timeout <ms>] [--settle <ms>]

Options:
  --screenshot        Save a full-page screenshot in the output directory.
  --json              Print machine-readable JSON.
  --output-dir <dir>  Directory for generated artifacts. Defaults to artifacts.
  --timeout <ms>      Navigation timeout in milliseconds. Defaults to 30000.
  --settle <ms>       Extra render wait after navigation. Defaults to 5000.
  --help              Show this message.
`);
}

function parseArgs(argv: string[]): CliOptions {
  if (argv.includes("--help") || argv.length === 0) {
    printUsage();
    process.exit(argv.length === 0 ? 1 : 0);
  }

  let url = "";
  let screenshot = false;
  let json = false;
  let outputDir = "artifacts";
  let timeoutMs = 30_000;
  let settleMs = 5_000;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (!argument.startsWith("--") && url === "") {
      url = argument;
      continue;
    }

    switch (argument) {
      case "--screenshot":
        screenshot = true;
        break;
      case "--json":
        json = true;
        break;
      case "--output-dir": {
        const nextValue = argv[index + 1];
        if (!nextValue || nextValue.startsWith("--")) {
          throw new Error("Expected a directory after --output-dir.");
        }
        outputDir = nextValue;
        index += 1;
        break;
      }
      case "--timeout": {
        const nextValue = argv[index + 1];
        if (!nextValue || nextValue.startsWith("--")) {
          throw new Error("Expected a number after --timeout.");
        }
        const parsedTimeout = Number(nextValue);
        if (!Number.isFinite(parsedTimeout) || parsedTimeout <= 0) {
          throw new Error("--timeout must be a positive number.");
        }
        timeoutMs = parsedTimeout;
        index += 1;
        break;
      }
      case "--settle": {
        const nextValue = argv[index + 1];
        if (!nextValue || nextValue.startsWith("--")) {
          throw new Error("Expected a number after --settle.");
        }
        const parsedSettle = Number(nextValue);
        if (!Number.isFinite(parsedSettle) || parsedSettle < 0) {
          throw new Error("--settle must be zero or a positive number.");
        }
        settleMs = parsedSettle;
        index += 1;
        break;
      }
      default:
        throw new Error(`Unknown argument: ${argument}`);
    }
  }

  if (!url) {
    throw new Error("A target URL is required.");
  }

  return {
    url,
    screenshot,
    outputDir,
    json,
    timeoutMs,
    settleMs
  };
}

function sanitizeFileName(value: string): string {
  return value.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "page";
}

async function inspectPage(options: CliOptions): Promise<PageSummary> {
  const browser = await chromium.launch({ headless: true });

  try {
    const page = await browser.newPage({
      viewport: {
        width: 1440,
        height: 1080
      }
    });

    await page.goto(options.url, {
      waitUntil: "domcontentloaded",
      timeout: options.timeoutMs
    });

    if (options.settleMs > 0) {
      await page.waitForTimeout(options.settleMs);
    }

    const metadata = await page.evaluate(() => {
      const getMeta = (name: string) =>
        document.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.getAttribute("content")?.trim() ?? "";

      const textPreview = document.body?.innerText?.replace(/\s+/g, " ").trim() ?? "";

      return {
        title: document.title.trim(),
        description: getMeta("description") || getMeta("og:description") || getMeta("twitter:description"),
        siteName: getMeta("og:site_name") || getMeta("twitter:site"),
        textPreview: textPreview.slice(0, 280)
      };
    });

    let screenshotPath: string | undefined;

    if (options.screenshot) {
      await mkdir(options.outputDir, { recursive: true });
      const targetFile = `${sanitizeFileName(new URL(page.url()).hostname)}.png`;
      screenshotPath = path.join(options.outputDir, targetFile);
      await page.screenshot({
        path: screenshotPath,
        fullPage: true
      });
    }

    return {
      url: options.url,
      finalUrl: page.url(),
      title: metadata.title,
      description: metadata.description,
      siteName: metadata.siteName,
      textPreview: metadata.textPreview,
      screenshotPath
    };
  } finally {
    await browser.close();
  }
}

function printHuman(summary: PageSummary): void {
  console.log(`Requested URL: ${summary.url}`);
  console.log(`Final URL:     ${summary.finalUrl}`);
  console.log(`Title:         ${summary.title || "(none)"}`);
  console.log(`Description:   ${summary.description || "(none)"}`);
  console.log(`Site Name:     ${summary.siteName || "(none)"}`);
  console.log(`Text Preview:  ${summary.textPreview || "(none)"}`);
  if (summary.screenshotPath) {
    console.log(`Screenshot:    ${summary.screenshotPath}`);
  }
}

async function main(): Promise<void> {
  try {
    const options = parseArgs(process.argv.slice(2));
    const summary = await inspectPage(options);

    if (options.json) {
      console.log(JSON.stringify(summary, null, 2));
      return;
    }

    printHuman(summary);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Error: ${message}`);
    printUsage();
    process.exit(1);
  }
}

void main();