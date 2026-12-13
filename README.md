# Duel on Huarong Road

[Play the live demo](https://heros-gpt.pages.dev/) in a desktop browser with a keyboard.

This is an experimental project developed by **DeepSeek superAgent** with the **GPT 6.3 Astra** model.

A single-player desktop duel in a fixed woodland clearing. You control the **Jade Warden** in green. Defeat the **Crimson Marshal** in red. The performers are original fictional designs, not portrayals of the two historical people in the brief.

Press **Enter** to begin. Try stepping right until the fighters are just within reach, pressing **J**, then holding **W** as the Marshal crouches to rush. The rush stays in its original lane. Step back into that lane during recovery to start a chain.

| Keys | Effect |
| --- | --- |
| WASD / arrows | Move horizontally and into/out of the clearing; horizontal movement turns you. |
| Double-tap left or right | Dash. Press J during the dash for a shoulder rush. |
| J | Tap again after each confirmed hit to chain up to four strikes. A miss or block breaks the chain. |
| K, then J | Jump, then kick. Hold a direction at takeoff for a moving jump. |
| J + K | Dragon Burst: brief protection, 5 HP cost on hit only, never below 1 HP. Keys within three ticks count as simultaneous. |
| P / Esc | Pause or resume. Focus loss pauses automatically. R restarts while paused. |
| Enter | Start, resume or immediately retry after a win, loss or draw. |
| M | Toggle sound. |

The Marshal initially approaches, guards, swings and rushes. At **60%** HP he can also grab and throw a grounded opponent. At **30%** he adds a spin with a long recovery. His stance and music change without pausing the duel. Move in depth to avoid the windup, then return to his lane to counter. The clock measures fighting time; there is no time limit. Best combo, fastest victory and sound preference persist in this browser when storage is allowed.

## Play and verify locally

Use Node 24.2+ and npm. The development server is `npm run dev`. To test the static site:

```sh
npm ci
npm test
npm run build
npm run preview
```

Open `http://127.0.0.1:4173/` (or the URL printed by Vite). Serve the contents of `dist/` at the web root over HTTP, not `file:`. The same applies to the unpacked [tested build](delivery/huarong-game.zip). No model, external font host, cloud API or application server is needed to play. The build includes a manifest of SHA-256 checksums; its `id` hashes the key-sorted JSON file map, excluding the manifest itself.

With Chrome and Edge installed, run in a second terminal:

```sh
npm run test:browser
npm run test:replay
```

Both commands accept a different root URL after `--`. The first uses the installed Chrome and Edge channels, real-time input and two viewport sizes. The second feeds a practiced keyboard sequence through Chrome at one simulation frame per browser refresh and checks that the result, time and persisted records agree with the model. Neither needs a debug endpoint or modifies combat state. Set `CAPTURE=1` to keep stills and silent Playwright recordings in `evidence/` (install Playwright's FFmpeg component with `npx playwright install ffmpeg` if needed). See the [pre-release verification report](VERIFICATION.md) for test coverage and known limitations.

## Implementation and production

- `src/duel.ts` and `src/moves.ts`: deterministic 60 Hz movement, contacts, command windows and decisions, independent of rendering. Ages and marker ticks start at zero.
- `src/main.ts`, `src/actor.ts`: Phaser scene, fixed-step accumulator, projected ground shadows, dust, pose playback and depth sorting. Each JSON pose is `[x, y, width, height, pivotX, pivotY]` in its transparent WebP atlas. Action keys select poses by tick; pivots are relative to the trimmed frame. Contact, release and landing markers share the combat clock.
- `src/audio.ts`: an original Web Audio score, instrument synthesis, ambience, warnings and impacts. No sampled soundtrack. `src/hud.ts` and the HTML/CSS provide overlays, tracking and storage fallback.
- [Separate production archive](delivery/huarong-production.zip): masters, scale check, original moving plates, numbered sheets, generation credits, frame selections and Python processing scripts. The opening strike and broad swing are sourced from video. Several other actions use retimed frames and additional keyed poses rather than distinct videos. Runtime license notices for Cinzel, Source Sans 3 and Phaser ship in `public/licenses/`.

## Previews and live releases

The `heros-gpt` Cloudflare Pages project uses direct uploads with no Git integration. Previews never go live automatically. Publish to the `live` production branch only with explicit owner authorization and a checksum match to the reviewed build.

For an authorized revision use `npm run verify:preview` with an authenticated Wrangler account, Chrome, Edge and port 4173 available. It tests, builds, serves and exercises the game locally before uploading the validated snapshot to `huarong-preview`. It checks project settings, requires the deployment to be a preview, compares production state, checks every remote file against the snapshot, and runs the browser exchange and retry suite at the version-specific URL. It does not enable auto-promotion. A failure leaves `dist/` available for diagnosis. Inspect existing deployments before retrying an interrupted upload. To check only the local manifest and project settings without uploading:

```sh
npm run preview:upload -- --project-name heros-gpt --check-only
```
