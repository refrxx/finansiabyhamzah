import { gsap } from 'gsap';

type ModalOptions = {
  card?: HTMLElement | null;
  sheet?: boolean;
};

const reduced = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function cardOf(overlay: HTMLElement | null, card?: HTMLElement | null): HTMLElement | null {
  return card ?? (overlay?.firstElementChild as HTMLElement | null);
}

function targets(overlay: HTMLElement | null, card?: HTMLElement | null): (HTMLElement | null)[] {
  return [overlay, cardOf(overlay, card)].filter(Boolean);
}

function reset(overlay: HTMLElement | null, card?: HTMLElement | null) {
  gsap.killTweensOf(targets(overlay, card));
  gsap.set(targets(overlay, card), { clearProps: 'all' });
}

/** Tampilkan overlay modal + kartunya dengan animasi masuk. */
export function openModal(overlay: HTMLElement | null, options: ModalOptions = {}) {
  if (!overlay) return;
  const card = cardOf(overlay, options.card);
  reset(overlay, card);
  overlay.classList.remove('hidden');
  if (options.sheet) overlay.classList.add('flex');
  overlay.setAttribute('aria-hidden', 'false');
  if (reduced()) return;

  const timeline = gsap.timeline();
  timeline.fromTo(overlay, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.18, ease: 'power1.out' }, 0);
  if (card) {
    timeline.fromTo(
      card,
      { autoAlpha: 0, y: options.sheet ? 24 : 12, scale: options.sheet ? 1 : 0.97 },
      {
        autoAlpha: 1,
        y: 0,
        scale: 1,
        duration: 0.26,
        ease: 'power2.out',
        clearProps: 'opacity,visibility,transform',
      },
      0,
    );
  }
}

/** Sembunyikan overlay modal + kartunya dengan animasi keluar, lalu jalankan onDone. */
export function closeModal(
  overlay: HTMLElement | null,
  options: ModalOptions = {},
  onDone?: () => void,
) {
  if (!overlay || overlay.classList.contains('hidden')) {
    onDone?.();
    return;
  }
  const card = cardOf(overlay, options.card);
  reset(overlay, card);

  const finish = () => {
    overlay.classList.add('hidden');
    if (options.sheet) overlay.classList.remove('flex');
    overlay.setAttribute('aria-hidden', 'true');
    gsap.set(targets(overlay, card), { clearProps: 'all' });
    onDone?.();
  };

  if (reduced()) {
    finish();
    return;
  }

  const timeline = gsap.timeline({ onComplete: finish });
  if (card) {
    timeline.to(
      card,
      {
        autoAlpha: 0,
        y: options.sheet ? 16 : 8,
        scale: options.sheet ? 1 : 0.98,
        duration: 0.16,
        ease: 'power2.in',
      },
      0,
    );
  }
  timeline.to(overlay, { autoAlpha: 0, duration: 0.16, ease: 'power1.in' }, 0);
}

/** Transisi panel wizard: fade + geser sesuai arah navigasi. */
export function animateStep(panel: HTMLElement | null, direction: number) {
  if (!panel || reduced()) return;
  gsap.killTweensOf(panel);
  gsap.fromTo(
    panel,
    { autoAlpha: 0, x: direction >= 0 ? 12 : -12 },
    {
      autoAlpha: 1,
      x: 0,
      duration: 0.24,
      ease: 'power2.out',
      clearProps: 'opacity,visibility,transform',
    },
  );
}

/** Munculkan floating action; count ikut "pop" singkat. */
export function showFloating(button: HTMLElement | null, count?: HTMLElement | null, animate = true) {
  if (!button) return;
  gsap.killTweensOf([button, count].filter(Boolean));
  button.classList.remove('hidden');
  if (!animate || reduced()) {
    gsap.set([button, count].filter(Boolean), { clearProps: 'all' });
    return;
  }
  const timeline = gsap.timeline();
  timeline.fromTo(
    button,
    { autoAlpha: 0, y: 10, scale: 0.94 },
    {
      autoAlpha: 1,
      y: 0,
      scale: 1,
      duration: 0.24,
      ease: 'back.out(1.6)',
      clearProps: 'opacity,visibility,transform',
    },
    0,
  );
  if (count) {
    timeline.fromTo(count, { scale: 0.6 }, { scale: 1, duration: 0.28, ease: 'back.out(2)', clearProps: 'transform' }, 0.04);
  }
}

/** Sembunyikan floating action, lalu kembalikan kelas hidden. */
export function hideFloating(button: HTMLElement | null, count?: HTMLElement | null, animate = true) {
  if (!button) return;
  if (button.classList.contains('hidden') || !animate || reduced()) {
    button.classList.add('hidden');
    gsap.set([button, count].filter(Boolean), { clearProps: 'all' });
    return;
  }
  gsap.killTweensOf([button, count].filter(Boolean));
  gsap.to(button, {
    autoAlpha: 0,
    y: 8,
    scale: 0.96,
    duration: 0.16,
    ease: 'power2.in',
    onComplete: () => {
      button.classList.add('hidden');
      gsap.set([button, count].filter(Boolean), { clearProps: 'all' });
    },
  });
}
