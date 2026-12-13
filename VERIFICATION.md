# Duel on Huarong Road — preview verification

[Play the version-specific preview](https://fd574f30.heros-gpt.pages.dev/) · [Remote manifest](https://fd574f30.heros-gpt.pages.dev/build.json) · [Tested static build](delivery/huarong-game.zip) · [Production material](delivery/huarong-production.zip)

**Status: playable draft, not Live.** The requested historical leads are not animated here. The Jade Warden and Crimson Marshal are original fictional substitutes. Animation consistency and the missing baseline comparison remain open.

## Revision and delivery

- Game source: `cb454cd3723e904e39e48889307c71d435420162`.
- Build ID: `0f70f0b5321f6944748806f8d08552dd0a58de75447f958e2bcd635ac6ca0367`.
- Cloudflare Pages: project `heros-gpt`, branch `huarong-preview`, deployment `fd574f30-9441-4af4-9620-d7d7baffc24a`, environment **Preview**. Direct upload, no Git integration, automatic production deploy or promotion. Production branch `live` had no deployment before or after. The reserved `https://heros-gpt.pages.dev/` address is not a playable release.
- All 18 responses at the deployment URL, including the manifest and `/`, matched the packaged bytes by SHA-256. Independently rebuilding the 17 site files produced the same checksums. Both ZIPs passed CRC checks.
- Static ZIP SHA-256: `6a13c2c91dc67d151ea3694b5c39bf34778412d5ac3168878917d06ed961e394` (18 files). Production ZIP SHA-256: `de99beda6382ea9d14b46c602e69d681cb3ae26bdb5715af1b9bcd5e6111c791` (24 files).

## Checks

- Windows, Node 26.13.1: type check and Vite production build passed. Vite warns about one 1.22 MB minified JavaScript chunk (329 kB gzip).
- All 22 automated model and atlas tests passed. Coverage includes both opening directions, simultaneous key priority, hit-only chaining and costs, guards, height vs. depth, one damage event per window, synchronized throw release and landing, wake-up protection, all four corner escapes for each of four warnings, phase transitions, trades, terminal states and resets.
- Playwright drove installed Windows Chrome and Edge locally and on the preview. Both passed at 1280 × 720 with storage and at 1920 × 1080 with storage denied. Preview versions: Chrome 158.0.8127.108 and Edge 159.0.4402.55. Exercised first hit (954/960), sidestep (100/100), pause, mute, simulated blur and explicit resume, restart, idle defeat, retry and dash follow-up (949/960). No page, request, HTTP or cross-origin errors in the browser suite.
- Automated keyboard replay in Chrome on both sites: Phase II at tick 2485, Phase III at 4279, victory at 6225 (01:43.75), best combo 4. Retry and record persistence after reload passed. The input sequence comes from the deterministic model, not a human difficulty study. The clock was stepped at 60 Hz without modifying game state.
- Additional deployment exercises: Chrome confirmed a hit on each jump-kick variant, shoulder rush, Burst (95 vs. 946 HP), and a Phase II throw. In Edge, followed the victory sequence through tick 6080, then waited except for right taps on ticks 7112 and 7116, with J on the second tap. At 7122 the fighters had 3 and 8 HP; on tick 7123 both hit zero. Draw showed 01:58.71, saved no victory and allowed three more full-health retries.
- Audio was tested separately with Web Audio rendering and browser signal checks, not a subjective listening test. A 126-second offline render across all phases peaked at 0.624 with no clipped samples. Pause and mute silenced the score.

## Before and After

**Before — `ae6dd75418614096b88492943d07b3eec9a6e109`: unavailable.** The tree contains only the brief and Git attributes, with no runnable application. There is no earlier UI to capture in the opening state. No mock or blank browser page was substituted.

**After — `cb454cd3723e904e39e48889307c71d435420162`:** actual game, default presentation. [Chrome opening, 1280 × 720](delivery/chrome-1280-opening.jpg) · [Edge opening, 1920 × 1080](delivery/msedge-1920-opening.jpg) · [Strike](delivery/chrome-1280-strike.jpg) · [Sidestep](delivery/chrome-1280-dodge.jpg) · [Pause](delivery/chrome-1280-pause.jpg) · [Phase II](delivery/Phase-II.jpg) · [Phase III](delivery/Phase-III.jpg) · [Victory](delivery/victory.jpg) · [Defeat](delivery/chrome-1280-defeat.jpg) · [Draw](delivery/draw.jpg).

Silent Chrome gameplay recordings at 1280 × 720:

- [Full victory](delivery/duel.mp4) — deployed game, one frame per two ticks at 30 fps, normal game speed. See the first broad swing around 00:08, the Phase II transition around 00:42 and the first Phase III spin around 01:14.
- [Special moves and throw](delivery/actions.mp4) — separate deployed runs, in order: shoulder, stationary kick, moving kick, Burst, and a grab through recovery starting in Phase II. Same timing as the victory capture.
- [Opening, pause, defeat and retry](delivery/retry.mp4) — local production build, real-time browser capture. The initial load and storage-test reload were cut for brevity.

## What remains incomplete

Both normal-play atlases include a video-derived action (the Warden's strike and Marshal's swing). The remaining moves combine retimed footage, additional keyed poses and transforms, not a separate successful shoot or articulated rig per action. The Marshal's armor, cape and prop change during the swing; the Warden's prop tips are sometimes cropped. Feet can slide, and close overlaps, grabs and pose changes can jump. These are visible in the recordings. Sampled frames and timing tests are not a full human animation review. The tests check event markers and simulation ticks, not pixel-perfect contact within one tick at every spacing.
