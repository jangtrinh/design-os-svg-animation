---
name: motion-video-recreation
description: "Recreate reference motion videos through HyperFrames v2, Motion IR, deterministic export, and source-to-output visual review."
user-invocable: true
when_to_use: "Use for analyzing and recreating a UI/product promo from a reference video, from source frames through reviewed final export."
category: frontend
keywords: [video-recreation, motion-design, promo-video, hyperframes, motion-ir, virtual-clock, ffmpeg]
license: PolyForm Shield 1.0.0 (see LICENSE)
metadata:
  author: design-os
  version: "2.2.0"
---

# Motion Video Recreation (v2)

Installing this skill copies only this folder. Recreation runs in the `design-os-svg-animation` engine, so clone that repository before any implementation command. This folder carries the contract, workflow guide, Product Designer brief, repository agent rules, Motion IR schema, HyperFrames runtime sources, and the two FFmpeg ingestion helpers.

**Read [the normative pipeline contract](motion-video-recreation-pipeline.md) before work.** It defines intake, scene/transition ledger, stage exits, hard fails, verification, acceptance, and cross-session handoff. [Lessons from Astra](motion-video-recreation-workflow-guide.md) explain the failure modes. After the clone, the canonical files are `docs/pipelines/motion-video-recreation-pipeline.md` and `docs/pipelines/motion-video-recreation-workflow-guide.md`. Do not use a numeric parity promise or treat technical gates as visual acceptance.

## Setup (required)

1. Clone the engine if this session is not already inside a checkout:
   ```bash
   git clone https://github.com/jangtrinh/design-os-svg-animation.git
   cd design-os-svg-animation
   npm ci
   ```
2. Stay in that checkout and confirm it:
   ```bash
   node scripts/locate-design-os-repo.mjs
   ```
   From the installed skill folder, `node locate-repo.mjs` does the same check after you `cd` into the clone. Set `DESIGN_OS_SVG_ANIMATION_ROOT` when the checkout is elsewhere.
3. Run implementation, export, and gate commands from the repository root printed by that locator. `ffmpeg` and `ffprobe` must be on `PATH`.

## Mandatory preconditions

1. Read [AGENTS.md](AGENTS.md), the active case plan, and [product-designer.md](product-designer.md). In the clone those files are `AGENTS.md` and `skills/product-designer/SKILL.md`. Activate/consult Product Designer before creating, modifying, or auditing scenes, UI or animation. Check the current worktree and preserve existing changes.
2. Identify the source video, native metadata, frame-index evidence, deliverable format, rights boundary, and current encoded artifact. If the source is unavailable, mark visual comparison unverified.
3. Record the owner's decisions on asset substitutions, scope, review and publication. Do not silently override them.

## Execute the contract

1. **Deconstruct:** use `scripts/detect-scene-cuts.mjs` and `scripts/extract-audio-waveform.mjs` as aids, then manually map every state and soft transition. The same helpers are bundled in this folder as `scripts/detect-scene-cuts.mjs` and `scripts/extract-audio-waveform.mjs`. Create source-indexed scene and boundary records per the contract.
2. **Stage:** map states to supported HyperFrames beats in `src/runtime/hyperframes-engine.mjs` (bundled snapshot: `runtime/hyperframes-engine.mjs`), build a finite paused draft, and sample `src/runtime/hyperframes-motion-presets.mjs` (bundled: `runtime/hyperframes-motion-presets.mjs`) for each declared timing track. Record reference-specific exceptions.
3. **Implement:** specify vector intent through `schemas/motion-ir.schema.json` (bundled copy in this folder) and deterministic geometry. Use one seekable virtual clock. Keep scene/world camera separate from overlays and preserve reduced-motion content.
4. **Review:** compare the reference and current browser proof at exact frames, including dense boundary strips and continuous playback. Use an independent reviewer for material visual gaps and verify every finding against source.
5. **Export and close:** export after the last edit, inspect the encoded MP4 at full size and in motion, run relevant technical gates, and report one acceptance state from the contract. Leave a complete case handoff.

## Non-negotiable boundaries

- HyperFrames v2 is a required staging and timing system, not a decorative import. Source-specific choreography may refine its presets.
- No LLM-generated raw SVG path animation; Motion IR plus deterministic geometry tooling own paths and morphs.
- Prefer composited transforms/opacity; document and verify any layout-animation exception needed for sharp source fidelity.
- Official icon libraries, sourced SVGL marks, reduced-motion fallback, finite timelines and the repository anti-flop gates remain mandatory.
- A passing export, test suite, pixel score or worker report cannot establish visual similarity. The final encoded artifact and owner acceptance decide that claim.

## Files in this skill
- `motion-video-recreation-pipeline.md`, `motion-video-recreation-workflow-guide.md`: bundled contract and lessons.
- `AGENTS.md`, `product-designer.md`: repository rules and Product Designer brief.
- `locate-repo.mjs`: prints the engine checkout, or clone instructions.
- `schemas/motion-ir.schema.json`: Motion IR schema snapshot.
- `runtime/hyperframes-engine.mjs`, `runtime/hyperframes-extra-beats.mjs`, `runtime/hyperframes-motion-presets.mjs`: HyperFrames sources for beat and preset reading.
- `scripts/detect-scene-cuts.mjs`, `scripts/extract-audio-waveform.mjs`: self-contained FFmpeg ingestion helpers.
- `LICENSE`: PolyForm Shield 1.0.0.
