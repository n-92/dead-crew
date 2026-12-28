import type { Faces } from '../view/stage';
import type { Draw, Picture } from './guides';

/** Whoever made it, then everybody in the game. */
const CAST = [['maker', 'Aung Naing Oo'], ['juno', 'Juno'], ['mika', 'Mika'], ['ghost', 'The Ghosts'], ['boss', 'The Landlord'], ['roller', 'Roller'], ['popper', 'Popper'], ['guard', 'Night Guard'], ['swan', 'Swan']] as const;
const DRAWN: Picture[] = ['ghost', 'roller', 'popper', 'guard', 'swan'];
const MADE_WITH = [['Voices', 'Qwen3-TTS'], ['Live lines', 'Gemma 4'], ['Models', 'Blender'], ['Graphics', 'three.js']] as const;

/** The credits, behind a small button in the corner of the main menu. A click anywhere or Escape goes back. */
export function setUpCredits(faces: Faces, draw: Draw, onOpen: () => void): void {
  const box = document.getElementById('credits')!;
  const opener = document.getElementById('credits-open')!;
  const cast = box.querySelector('ul')!;
  const tools = box.querySelector('dl')!;
  const pictures = new Map<string, HTMLImageElement>();
  for (const [id, name] of CAST) {
    const row = document.createElement('li');
    const face = document.createElement('img');
    face.alt = '';
    if (id === 'maker') face.src = `${import.meta.env.BASE_URL}maker.jpg`;
    else if (id in faces) face.src = faces[id as keyof Faces];
    else pictures.set(id, face);
    row.dataset.who = id;
    const who = document.createElement('b');
    who.textContent = name;
    row.append(face, who);
    cast.append(row);
  }
  for (const [job, tool] of MADE_WITH) {
    const row = document.createElement('div');
    row.append(Object.assign(document.createElement('dt'), { textContent: job }), Object.assign(document.createElement('dd'), { textContent: tool }));
    tools.append(row);
  }
  const close = () => { box.hidden = true; opener.focus({ preventScroll: true }); };
  opener.addEventListener('click', () => {
    onOpen();
    // Photographed from the real models the first time somebody looks.
    if (pictures.size > 0) for (const [id, url] of Object.entries(draw('mika', DRAWN))) pictures.get(id)!.src = url;
    pictures.clear();
    box.hidden = false;
    box.querySelector('button')!.focus({ preventScroll: true });
  });
  box.addEventListener('click', close);
  addEventListener('keydown', (e) => {
    if (box.hidden) return;
    // The menu's own keys rest while this is open.
    e.stopImmediatePropagation();
    if (e.key !== 'Escape') return;
    e.preventDefault();
    close();
  }, { capture: true });
}
