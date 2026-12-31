# Changelog (`design-os-svg-animation`)

All notable changes to `design-os-svg-animation` are documented in this file.

## [Unreleased]

### Fixed
- **`npm run export:video:60fps` fills the whole frame.** The codex, claude and v0 samples were exported as a 1120×630 box on black. The command now also stops with a reason when ffmpeg fails, keeps the old MP4, lists the known names when a sample name is wrong, and no longer needs a dev server.
- **Two exports of one sample are the same.** CSS transitions follow the virtual clock instead of real time. On a one-second codex export, 12 of 60 frames used to differ between two runs; now none do.
- **The Python exporters no longer film an error page.** Four scripts used an old address and could replace a real video with a 404 page. They now check that the page, its scripts and its styles match this checkout, and replace a video or GIF only when the new one is finished.
- **The pointer gate checks its own checkout.** With another checkout on port 4323 it read that one instead. It also fails when there is no click to measure.
- **A gate with nothing to check now fails**: `audit-dir` on a missing or empty folder, `npm run guard` without the promo pages, and `compile:deliverable --spec` with a missing file.
- `knowledge/motion-prompts`, a link into a folder of the author's machine, is removed: it pointed outside the repository and was dangling on every other machine.

### Added
- `scripts/self_check.py` fails when a link is absolute or leaves the repository.

## [1.0.0] - 2026-10-14

### Added
- Standardized **AI-Ready Repository Delivery Package** (`.claude-plugin`, `.codex-plugin`, `.agents/plugins`, `.factory-plugin`).
- Added `/doctor` diagnostic command (`commands/doctor.md`, `prompts/doctor.md`) and offline `scripts/self_check.py`.
- Added 12-Section Editorial `README.md`, `PRIVACY.md`, `docs/cookbook.md`, and 13-engine `DESIGN:OS` ecosystem cross-links.
