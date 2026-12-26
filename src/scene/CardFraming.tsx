import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { PerspectiveCamera } from 'three';

const EASE_PER_SECOND = 6;
/** Reading layout is not free, and a card does not move between frames. */
const MEASURE_EVERY_FRAMES = 8;

/** How far, in pixels, to slide the picture so its middle clears the card. */
export function cardOffset(
  view: { width: number; height: number },
  card: { left: number; top: number; right: number; width: number } | null,
): { x: number; y: number } {
  if (card === null || card.width === 0) return { x: 0, y: 0 };
  if (card.width > view.width * 0.6) {
    // A sheet from below, as on a phone: centre on what is left above it.
    const middle = Math.max(card.top, view.height * 0.24) / 2;
    return { x: 0, y: Math.max(0, view.height / 2 - middle) };
  }
  const roomBefore = card.left;
  const roomAfter = view.width - card.right;
  return roomBefore >= roomAfter
    ? { x: Math.max(0, view.width / 2 - roomBefore / 2), y: 0 }
    : { x: Math.min(0, view.width / 2 - (card.right + roomAfter / 2)), y: 0 };
}

/**
 * Keeps the star being read in the part of the sky its card leaves free. The
 * camera still looks straight at it; only the window onto the picture slides,
 * so nothing about orbiting or picking changes.
 */
export function CardFraming({ reading }: { reading: boolean }) {
  const camera = useThree((state) => state.camera);
  const size = useThree((state) => state.size);
  const offset = useRef({ x: 0, y: 0 });
  const wanted = useRef({ x: 0, y: 0 });
  const frame = useRef(0);

  useEffect(() => () => {
    if (camera instanceof PerspectiveCamera) camera.clearViewOffset();
  }, [camera]);

  useFrame((_, delta) => {
    if (!(camera instanceof PerspectiveCamera)) return;
    if (!reading) wanted.current = { x: 0, y: 0 };
    else if (frame.current % MEASURE_EVERY_FRAMES === 0) {
      wanted.current = cardOffset(
        size,
        document.querySelector('.work-card')?.getBoundingClientRect() ?? null,
      );
    }
    frame.current += 1;

    const now = offset.current;
    const ease = 1 - Math.exp(-EASE_PER_SECOND * delta);
    now.x += (wanted.current.x - now.x) * ease;
    now.y += (wanted.current.y - now.y) * ease;
    const still = Math.abs(now.x) + Math.abs(now.y) < 0.4;
    if (still && !reading) {
      if (camera.view?.enabled === true) camera.clearViewOffset();
      now.x = 0;
      now.y = 0;
      return;
    }
    camera.setViewOffset(size.width, size.height, now.x, now.y, size.width, size.height);
  });

  return null;
}
