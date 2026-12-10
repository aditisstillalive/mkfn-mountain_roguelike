// Input: keyboard and mouse to game commands. Arrows, numpad and vi keys move; S then a
// direction (or Shift+arrow) shoves; 1-5 take a tactics option; letters use gear. A click on a
// tactics row takes it, and a click on the map steps toward that tile.

const CODE_DIRS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  Numpad8: [0, -1], Numpad2: [0, 1], Numpad4: [-1, 0], Numpad6: [1, 0],
  Numpad7: [-1, -1], Numpad9: [1, -1], Numpad1: [-1, 1], Numpad3: [1, 1],
  Home: [-1, -1], PageUp: [1, -1], End: [-1, 1], PageDown: [1, 1],
};
const VI_DIRS = { k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0], y: [-1, -1], u: [1, -1], b: [-1, 1], n: [1, 1] };

/** Shift+letter commands (vi keys take the lower case). */
const SHIFTED = { B: 'brace', N: 'newseed' };
const LETTERS = { a: 'auto', f: 'flare', t: 'throw', e: 'eat', m: 'atlas', r: 'restart', x: 'brace', '.': 'wait', ' ': 'wait', '?': 'help', '/': 'help' };

export function createInput(onCommand) {
  // A pending verb waiting for its direction: S shoves, Shift+J jabs with the spear.
  let next = null;
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    let cmd = null;
    const d = CODE_DIRS[e.code] || CODE_DIRS[e.key] || (!e.shiftKey ? VI_DIRS[e.key] : null);
    if (d) {
      cmd = { type: next || (e.shiftKey ? 'shove' : 'move'), dx: d[0], dy: d[1] };
      next = null;
    } else if (e.key === 's' || e.key === 'S') {
      next = 'shove';
      cmd = { type: 'hint', text: 'Shove: which direction?' };
    } else if (e.key === 'J') {
      next = 'jab';
      cmd = { type: 'hint', text: 'Spear jab (reach 2): which direction?' };
    } else if (e.key >= '1' && e.key <= '5') cmd = { type: 'option', n: Number(e.key) - 1 };
    else if (e.code === 'Numpad5') cmd = { type: 'wait' };
    else if (SHIFTED[e.key]) cmd = { type: SHIFTED[e.key] };
    else if (LETTERS[e.key]) cmd = { type: LETTERS[e.key] };
    else if (e.key === 'Enter') cmd = { type: 'start' };
    else if (e.key === 'Escape') { next = null; cmd = { type: 'close' }; }
    if (cmd) {
      e.preventDefault();
      onCommand(cmd);
    }
  });
  return {
    attachCanvas(canvas, toLogical) {
      canvas.addEventListener('click', (e) => {
        const r = canvas.getBoundingClientRect();
        const [x, y] = toLogical(e.clientX - r.left, e.clientY - r.top);
        onCommand({ type: 'click', x, y });
      });
    },
  };
}
