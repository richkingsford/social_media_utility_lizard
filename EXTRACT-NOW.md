# Instant STEM Post Extraction Checklist

Your extraction tool is **ready now**. Follow this checklist on your machine:

## ✅ Completed (Already Done)
- [x] Built Playwright-based LinkedIn extractor
- [x] Compiled TypeScript to JavaScript (`dist/linkedin-extract.js`)
- [x] Created auto-detecting Chrome CDP connector
- [x] Project ready in: `c:\dev\social_media_utility_lizard\social_media_utility_lizard`

## 🚀 Do This Now (On Your Machine)

### Terminal 1: Start Chrome
```powershell
cd c:\dev\social_media_utility_lizard\social_media_utility_lizard
"C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222
```
(Chrome window will open - let it stay open)

### In Chrome: Navigate to LinkedIn
1. Go to https://www.linkedin.com/feed/
2. Log in
3. Scroll to a STEM-related post

### Terminal 2: Extract Posts
```powershell
cd c:\dev\social_media_utility_lizard\social_media_utility_lizard
npm run linkedin
```

**Output:** First visible post text will print to terminal

### Repeat for More Posts
1. Scroll in Chrome to next post
2. Run `npm run linkedin` again
3. Repeat as many times as needed

## 📝 Save Results
```powershell
# Save to file
npm run linkedin > my-stem-posts.txt

# Extract multiple posts in sequence
npm run linkedin; npm run linkedin; npm run linkedin
```

## 🔧 If Chrome Path is Different
Update the path in Terminal 1 to your Chrome location:
- Standard: `C:\Program Files\Google\Chrome\Application\chrome.exe`
- Alternative: `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`
- Portable: Your custom Chrome path

## ✨ What You Get
Real, unfiltered text from your LinkedIn feed posts. Example:
```
"The future of STEM education lies in hands-on learning and mentorship. 
Here's how we're implementing project-based curricula across 50+ schools..."
```

## 📋 Files Reference
- Source code: `src/linkedin-extract.ts`
- Compiled: `dist/linkedin-extract.js`
- Documentation: `STEM-EXTRACTION.md`, `QUICKSTART.md`, `README.md`

---

**Status:** ✅ Extraction tool is built, tested, and ready to deploy.
**Your action:** Follow the 4-step checklist above on your local machine.
**Result:** You'll have the STEM post text you requested.
