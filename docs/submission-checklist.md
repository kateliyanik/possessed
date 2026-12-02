# Submission checklist

Submission closes **Fri 4 Dec 2026, 2:00 pm PT (Sat 5 Dec, 3:30 am IST)**. No extensions. Aim to submit on **Thu 3 Dec**.
Kiro credit requests close **Tue 1 Dec, 12:00 pm PT (Wed 2 Dec, 1:30 am IST)**; unredeemed credit codes expire Fri 4 Dec.

Legend: **[you]** only you can do it. **[done]** already in the repository.

## 1. The project (all required)
- [done] Built with Kiro, newly created in the Submission Period (first commit 26 Nov 2026).
- [done] Category Skeleton Crew: skeleton in `kit/`, two applications in separate folders `apps/spirit-board/` and `apps/possessed-talk/`.
- [done] Public GitHub repository https://github.com/kateliyanik/possessed with an MIT licence file that GitHub detects (shown in the About section).
- [done] `.kiro/` at the repository root (specs, steering, hooks) and not in `.gitignore`.
- [done] All source, assets and instructions are in the repository (`README.md`, `docs/deploy.md`).
- [done] No third-party trademarks, logos, fonts, images or audio files (`docs/third-party.md`).
- [done] **Live URL:** https://d3ffw8vtppnzj9.cloudfront.net/ (AWS, ap-south-1, stack `possessed-kiroween`, CloudFront in front of one EC2 instance). Health, landing page, try-it page, apps and the WebSocket were checked on 30 Nov. It must stay up, free to use, until 29 Jan 2027: do not delete the stack before then, and keep an eye on the account's billing.

## 2. The video (required)
- [you] Under 3 minutes. Judges need not watch more.
- [you] Shows the project working on the device it was built for: real phones and a real screen.
- [you] Uploaded to **YouTube** and set to **public**.
- [you] No copyrighted music or third-party trademarks. Use silence, the apps' own generated sound, or music you have the rights to.
- [you] Everyone filmed has agreed.
- Suggested running order (from the plan): the problem in one sentence; Spirit Board with a real group; Possessed Talk with a poll, ghosts and an approved question; the Kiro part (specs, hooks, property test finding the reconnect bug, the power and MCP tools); how to try it.

## 3. The text (drafts are written)
- [done, you check the facts] Project description: `docs/devpost-submission.md`.
- [done, you check the facts] How Kiro was used: `docs/kiro-writeup.md`. Read the note at its top first; it lists three facts only you know.
- [done] Testing instructions for judges: `docs/judge-instructions.md` (replace the address placeholder).
- [done] Images for the gallery: `docs/screenshots/` (regenerate with `npm run screenshots`).

## 4. Bonus prizes (optional; tick only the true ones)
- [you] **Bonus Blog Prize:** write and publish a public blog post about Kiro and the project during the Submission Period, on a third-party blog platform. It must say it is written as part of the Kiroween 2026 hackathon. Give the URL.
- [done, tick it] **Social Blitz:** https://x.com/kateliyanik/status/2128107540626239872 (X, starts with `#KiroweenHackathon26`, posted 2 Dec 2026). Paste this link in the form.
- [done, tick it] **Best Kiro Crew App:** https://github.com/kateliyanik/possessed-poltergeist (public, MIT, newly created 30 Nov 2026, same GitHub account as the main repo). The description to paste is in `docs/devpost-submission.md`. Done: it is enabled in your Crew and ran a haunting from the dashboard (screenshot in `docs/screenshots/crew-dashboard.png`). Still to see: the 10:30 morning report from the `poltergeist` agent.
- [you] **Ghost of Kiroween Past:** only if you registered for Kiroween 2025.
- [you] **Startup / Student:** only if they apply, with the details the rules ask for.

## 5. On the Devpost form
Fill the fields from `docs/devpost-submission.md`: name, tagline, description, built-with, category (Skeleton Crew), bonus categories, GitHub URL, live URL, YouTube URL, testing instructions, the Kiro write-up, images.

## 6. Last check before pressing Submit
```bash
git status -sb                                  # clean, level with origin/main
npm test                                        # all pass
npm run test:browser && npm run test:browser:spirit && npm run test:browser:talk && npm run test:browser:landing
```
Then, in a private browser window on a different network (a phone on mobile data is ideal):
1. Open the live URL: the landing page loads.
2. Click **Try it on this computer**: a room code appears and a phone joins.
3. Scan a QR code with a real phone: it shows controls, and tilt works on an iPhone.
4. Open the GitHub repository while logged out: the repository, the licence and `.kiro/` are visible.
5. Open the YouTube link while logged out: the video plays.
