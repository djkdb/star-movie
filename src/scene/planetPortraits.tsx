import { advance, createRoot, useThree, type ReconcilerRoot } from '@react-three/fiber';
import { useEffect } from 'react';

import type { PlanetSpecies } from '../domain/planetCatalog';
import { PlanetBody } from './PlanetBody';

/** Drawn at twice the largest size the codex shows them. */
const PORTRAIT_PX = 192;
/** Half-width of the frame in planet radii: room for air, rings, and a moon. */
export const PORTRAIT_REACH = 1.7;
/** Releases the second WebGL context once nobody is asking for portraits. */
const IDLE_RELEASE_MS = 4_000;
/** A device that cannot answer in this long keeps its painted chip. */
const PORTRAIT_TIMEOUT_MS = 8_000;

const portraits = new Map<string, Promise<string | null>>();
let studio: {
  root: ReconcilerRoot<HTMLCanvasElement>;
  /**
   * Everyone already shot stays mounted, unseen. Unmounting frees a shader the
   * next world of the same kind would only have to compile again.
   */
  sitters: PlanetSpecies[];
} | null = null;
let queue: Promise<unknown> = Promise.resolve();
let releaseTimer: number | null = null;

const ELAPSED = { current: 6 };

function Sitter({ species }: { species: PlanetSpecies }) {
  const reach = species.ring?.outerScale ?? (species.geometry === 'twin' ? 1.4 : 1);
  return (
    <PlanetBody
      elapsed={ELAPSED}
      size={Math.min(1, (PORTRAIT_REACH * 0.98) / reach)}
      species={species}
    />
  );
}

function Studio({
  sitters,
  subject,
  onDone,
}: {
  sitters: readonly PlanetSpecies[];
  subject: PlanetSpecies;
  onDone: (url: string | null) => void;
}) {
  const get = useThree((state) => state.get);
  useEffect(() => {
    let current = true;
    const { gl, scene, camera } = get();
    void gl.compileAsync(scene, camera).then(() => {
      if (!current) return;
      advance(0, false, get());
      onDone(gl.domElement.toDataURL('image/png'));
    }).catch(() => onDone(null));
    return () => {
      current = false;
    };
  }, [get, onDone]);
  return (
    <>
      {sitters.map((species) => (
        <group key={species.id} visible={species === subject}>
          <Sitter species={species} />
        </group>
      ))}
    </>
  );
}

function openStudio() {
  if (studio !== null) return studio;
  const canvas = document.createElement('canvas');
  const root = createRoot(canvas);
  root.configure({
    camera: { position: [0, 0, 24], fov: (2 * Math.atan(PORTRAIT_REACH / 24) * 180) / Math.PI },
    dpr: 1,
    flat: true,
    frameloop: 'never',
    gl: { alpha: true, antialias: true, preserveDrawingBuffer: true },
    size: { width: PORTRAIT_PX, height: PORTRAIT_PX, top: 0, left: 0 },
  });
  studio = { root, sitters: [] };
  return studio;
}

function takePortrait(species: PlanetSpecies): Promise<string | null> {
  if (releaseTimer !== null) window.clearTimeout(releaseTimer);
  return new Promise<string | null>((resolve) => {
    const timeout = window.setTimeout(() => resolve(null), PORTRAIT_TIMEOUT_MS);
    const done = (url: string | null) => {
      window.clearTimeout(timeout);
      resolve(url);
    };
    const room = openStudio();
    room.sitters = [...room.sitters, species];
    room.root.render(<Studio onDone={done} sitters={room.sitters} subject={species} />);
  }).finally(() => {
    releaseTimer = window.setTimeout(() => {
      studio?.root.unmount();
      studio = null;
      releaseTimer = null;
    }, IDLE_RELEASE_MS);
  });
}

function hasWebGl2(): boolean {
  return typeof WebGL2RenderingContext !== 'undefined';
}

/**
 * A still of a world, shot with the same shaders that draw it in the sky. One
 * at a time, one context for all of them, and each species only ever once.
 * Resolves to null where it cannot be drawn; callers keep their fallback.
 */
export function requestPlanetPortrait(species: PlanetSpecies): Promise<string | null> {
  const known = portraits.get(species.id);
  if (known !== undefined) return known;
  if (!hasWebGl2()) return Promise.resolve(null);
  const portrait = queue.then(() => takePortrait(species)).catch(() => null);
  queue = portrait;
  portraits.set(species.id, portrait);
  return portrait;
}
