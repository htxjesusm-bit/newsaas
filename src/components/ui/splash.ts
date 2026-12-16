/**
 * The branded loading screen. One element (#splash, already in index.html so it shows before any script arrives)
 * is shared by every stage of loading, so moving from "loading the app" to "checking the session" never restarts the
 * animation. Loading components hold it open and let go when they unmount:
 *  - a hold shorter than SHOW_AFTER never shows it, so quick interactions do not flash;
 *  - once shown it stays at least MIN_SHOWN, then fades out;
 *  - a hand-over between two stages (release, then a new hold in the next render) keeps it up;
 *  - a hold that lasts GIVE_UP reveals a message with a Reload button (pure CSS, see index.html), so nobody is stuck.
 */
const SHOW_AFTER = 220;
const MIN_SHOWN = 500;
const HAND_OVER = 60;

let holds = 0;
let shownAt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

const el = () => document.getElementById('splash');
const visible = (e: HTMLElement) => !e.hidden && !e.classList.contains('is-leaving');

function show() {
  const e = el();
  if (!e || !holds) return;
  e.classList.remove('is-leaving');
  if (e.hidden) { e.hidden = false; shownAt = performance.now(); }
}
function hide() {
  const e = el();
  if (!e || holds || !visible(e)) return;
  const left = MIN_SHOWN - (performance.now() - shownAt);
  if (left > 0) { clearTimeout(timer); timer = setTimeout(hide, left); return; }
  e.classList.add('is-leaving');
  timer = setTimeout(() => { if (!holds) { e.hidden = true; e.classList.remove('is-leaving'); } }, 240);
}

/** Keeps the loading screen up until the returned function is called. */
export function holdSplash(): () => void {
  holds++;
  clearTimeout(timer);
  const e = el();
  if (e && !e.hidden) show(); else timer = setTimeout(show, SHOW_AFTER);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    holds--;
    if (!holds) { clearTimeout(timer); timer = setTimeout(hide, HAND_OVER); }
  };
}

/** The first page has rendered: takes down the screen index.html started with, unless something still loads. */
export function firstRenderDone() {
  if (!holds) { clearTimeout(timer); timer = setTimeout(hide, HAND_OVER); }
}
