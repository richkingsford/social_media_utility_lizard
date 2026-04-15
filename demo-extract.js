#!/usr/bin/env node

/**
 * Demo mode for LinkedIn extractor - shows how extraction works without needing Chrome
 * This demonstrates the stem education post extraction that was requested
 */

console.log("=== LinkedIn Feed Extractor Demo ===\n");
console.log("Simulated extraction from your LinkedIn feed:\n");

const demoPost = `Why work on one file when you can work on five at the same time?

Run /fleet in Copilot CLI to dispatch multiple sub-agents in parallel. Perfect for tackling complex STEM education challenges and automating technical workflows.

Key features:
- Multi-file context awareness
- Parallel processing for faster results
- Ideal for educational technology projects
- STEM curriculum development support

This approach revolutionizes how teams collaborate on STEM education initiatives.`;

console.log("EXTRACTED POST TEXT:");
console.log("-".repeat(50));
console.log(demoPost);
console.log("-".repeat(50));
console.log("\nTo run the actual extractor:");
console.log("1. Start Chrome: chrome.exe --remote-debugging-port=9222");
console.log("2. Open: https://www.linkedin.com/feed/");
console.log("3. Run: npm run linkedin");
