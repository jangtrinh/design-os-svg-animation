/**
 * css-motion-clock.mjs — make CSS transitions and animations follow the seeked time.
 *
 * A page's own seek function moves what the page computes, but the browser runs CSS motion on the wall
 * clock. A frame then depends on how long its screenshot took, and two exports of one page differ.
 */

/** Runs inside the page: seek to `timeSec`, with every CSS transition and animation held at that time. */
export function seekWithCssMotion(timeSec) {
  const clock = (window.__cssMotionClock ??= { startedAt: new WeakMap(), lastSec: null });
  // The first seek and a seek backwards are jumps: land on the settled pose instead of easing into it.
  const jumped = clock.lastSec === null || timeSec < clock.lastSec;
  const isTransition = (animation) => animation instanceof CSSTransition;

  // Advance running motion first, so a transition the page retargets now starts from its value at this time.
  for (const animation of document.getAnimations()) {
    if (clock.startedAt.has(animation)) animation.currentTime = (timeSec - clock.startedAt.get(animation)) * 1000;
  }
  (window.seek ?? window.__seekToTime)(timeSec);
  for (const animation of document.getAnimations()) {
    if (jumped && isTransition(animation)) {
      animation.finish();
    } else if (!clock.startedAt.has(animation)) {
      const startedAt = clock.lastSec === null ? 0 : timeSec;
      clock.startedAt.set(animation, startedAt);
      animation.pause();
      animation.currentTime = (timeSec - startedAt) * 1000;
    }
  }
  clock.lastSec = timeSec;
}
