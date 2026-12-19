/**
 * Accessible "take me there" helpers.
 *
 * jumpTo() scrolls a section into view, moves keyboard / screen-reader focus to it and briefly
 * highlights it, so that after pressing a button like "See what scores I need" the user lands on
 * the feature instead of having to find it further down the page.
 *
 * It waits for React to finish drawing the section (it may only appear after a state change),
 * and respects the "reduce motion" setting on the user's device.
 */

function prefersReducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

const NATURALLY_FOCUSABLE = /^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/;

/**
 * @param {string} targetId  id of the element to scroll to
 * @param {object} [options]
 * @param {string} [options.focusId]  id of the element to focus (defaults to the target itself)
 * @param {'start'|'center'} [options.block]  where the target should sit on screen
 * @param {boolean} [options.highlight]  briefly outline the target (default true)
 */
export function jumpTo(targetId, { focusId, block = 'start', highlight = true } = {}) {
  if (typeof window === 'undefined') return;
  let tries = 0;

  const attempt = () => {
    const target = document.getElementById(targetId);
    if (!target) {
      // The section may not be on screen yet (e.g. a tab that is just opening); try again shortly.
      if (tries < 30) {
        tries += 1;
        window.requestAnimationFrame(attempt);
      }
      return;
    }

    target.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block });

    const focusEl = (focusId && document.getElementById(focusId)) || target;
    if (!NATURALLY_FOCUSABLE.test(focusEl.tagName) && !focusEl.hasAttribute('tabindex')) {
      focusEl.setAttribute('tabindex', '-1');
    }
    focusEl.focus({ preventScroll: true });

    if (highlight && !prefersReducedMotion()) {
      target.classList.remove('jump-highlight');
      // Restart the animation if the same section is jumped to twice
      void target.offsetWidth;
      target.classList.add('jump-highlight');
      window.setTimeout(() => target.classList.remove('jump-highlight'), 1800);
    }
  };

  window.requestAnimationFrame(attempt);
}

/**
 * Keyboard support for a row of tabs (WAI-ARIA tabs pattern):
 * Left/Right arrows move between tabs, Home/End jump to the first/last tab.
 *
 * @param {KeyboardEvent} event
 * @param {string[]} tabKeys      the tab keys in display order, e.g. ['assessments', 'planner']
 * @param {string} currentKey     the tab that has focus
 * @param {(key: string) => void} selectTab  opens a tab
 * @param {(key: string) => string} tabIdFor  returns the DOM id of a tab button
 */
export function handleTabKeyDown(event, tabKeys, currentKey, selectTab, tabIdFor) {
  const index = tabKeys.indexOf(currentKey);
  let next = null;
  if (event.key === 'ArrowRight') next = tabKeys[(index + 1) % tabKeys.length];
  else if (event.key === 'ArrowLeft') next = tabKeys[(index - 1 + tabKeys.length) % tabKeys.length];
  else if (event.key === 'Home') next = tabKeys[0];
  else if (event.key === 'End') next = tabKeys[tabKeys.length - 1];
  if (!next) return;
  event.preventDefault();
  selectTab(next);
  document.getElementById(tabIdFor(next))?.focus();
}

/** Formats a YYYY-MM-DD date as e.g. "Nov 7, 2026" without time-zone shifts. */
export function formatDate(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = String(isoDate).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return String(isoDate);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}
