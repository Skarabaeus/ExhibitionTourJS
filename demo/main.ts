import {
  ExhibitionTour,
  type ExhibitionInput,
  type ModeChangeDetail,
  type StopChangeDetail,
} from '../src';

const $ = (id: string) => document.getElementById(id)!;
const el = $('tour');
const prevBtn = $('prev') as HTMLButtonElement;
const nextBtn = $('next') as HTMLButtonElement;
const modeBtn = $('mode') as HTMLButtonElement;

const HELP = {
  guided: 'Arrow keys, wheel or swipe to walk · drag to look around · click a picture to go to it, click again or <kbd>Enter</kbd> for details',
  free: '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / arrows to walk · drag to look · click a picture to go to it, click again for details',
};

const tour = new ExhibitionTour(el);

el.addEventListener('stop-change', (e) => {
  const { index, total, artwork, level, levels } = (e as CustomEvent<StopChangeDetail>).detail;
  const start = levels > 1 ? `Level ${tour.levels[level].label}` : 'Entrance';
  $('count').textContent = index === 0 ? start : `${index} / ${total - 1}`;
  prevBtn.disabled = index === 0 && level === 0;
  nextBtn.disabled = index === total - 1 && level === levels - 1;
  $('label').classList.add('hidden');
  if (artwork) {
    $('label-title').textContent = artwork.title ?? artwork.id;
    $('label-meta').textContent = [artwork.artist, artwork.year].filter(Boolean).join(', ');
  }
});

el.addEventListener('stop-arrive', (e) => {
  const { artwork } = (e as CustomEvent<StopChangeDetail>).detail;
  $('label').classList.toggle('hidden', !artwork);
});

el.addEventListener('mode-change', (e) => {
  const { mode } = (e as CustomEvent<ModeChangeDetail>).detail;
  modeBtn.setAttribute('aria-pressed', String(mode === 'free'));
  modeBtn.textContent = mode === 'free' ? 'Guided tour' : 'Free walk';
  $('help').innerHTML = HELP[mode];
  if (mode === 'free') $('label').classList.add('hidden');
});

el.addEventListener('lightbox-open', () => document.body.classList.add('lightbox-open'));
el.addEventListener('lightbox-close', () => document.body.classList.remove('lightbox-open'));

prevBtn.addEventListener('click', () => tour.prev());
nextBtn.addEventListener('click', () => tour.next());
modeBtn.addEventListener('click', () => tour.setMode(tour.mode === 'free' ? 'guided' : 'free'));

$('help').innerHTML = HELP[tour.mode];

// ?room=l | circle | ring loads another room shape.
const ROOMS: Record<string, string> = { l: '/exhibition-l.json', circle: '/exhibition-circle.json', ring: '/exhibition-ring.json' };
const file = ROOMS[new URLSearchParams(location.search).get('room')?.toLowerCase() ?? ''] ?? '/exhibition.json';
const data: ExhibitionInput = await fetch(file).then((r) => r.json());
await tour.load(data);
tour.renderer.domElement.focus({ preventScroll: true });

if (import.meta.hot) import.meta.hot.dispose(() => tour.dispose());
