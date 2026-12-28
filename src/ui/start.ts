/**
 * The very first screen: the title, the crew and one thing to press. Browsers keep a page silent until it is
 * clicked or a key is pressed, so without this the menu would sit there without its music. Returns a way to close it.
 */
export function showStart(touch: boolean, then: () => void): () => void {
  const box = document.getElementById('start')!;
  const button = box.querySelector('button')!;
  button.textContent = touch ? 'Tap to start' : 'Click to start';
  box.hidden = false;
  button.focus({ preventScroll: true });
  const close = () => {
    if (box.hidden) return;
    box.hidden = true;
    removeEventListener('click', go, true);
    removeEventListener('keydown', go, true);
    then();
  };
  const go = (e: Event) => {
    if (e instanceof KeyboardEvent && (e.metaKey || e.ctrlKey || e.altKey || e.key === 'Tab')) return;
    // This press only opens the menu. It must not choose anything on it.
    e.preventDefault();
    e.stopImmediatePropagation();
    close();
  };
  addEventListener('click', go, true);
  addEventListener('keydown', go, true);
  return close;
}
