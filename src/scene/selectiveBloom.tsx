import {
  Bloom,
  EffectComposer,
  Noise,
  Vignette,
} from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';

import type { Constellation, Star } from '../domain/models';
import { createConstellationLineViewModels } from './constellationRendererModel';

export const BLOOM_TARGET_USER_DATA_KEY = 'selectiveBloomTarget';

export type BloomTargetKey = `star:${string}` | `constellation:${string}`;

export interface SelectiveBloomViewModel {
  enabled: boolean;
  targetKeys: BloomTargetKey[];
}

/**
 * Derives the conceptual Bloom selection without depending on Three.js objects.
 * A constellation enters the set only when it currently has at least two active stars.
 */
export function createSelectiveBloomViewModel(
  stars: readonly Star[],
  constellations: readonly Constellation[],
): SelectiveBloomViewModel {
  const targetKeys: BloomTargetKey[] = [
    ...stars.map(({ id }) => `star:${id}` as const),
    ...createConstellationLineViewModels(constellations, stars)
      .map(({ id }) => `constellation:${id}` as const),
  ];

  return {
    enabled: targetKeys.length > 0,
    targetKeys,
  };
}

/**
 * The scene's post-processing stack. Bloom makes bright things glow; a subtle
 * cinematic grade on top — a vignette that frames the sky and a whisper of film
 * grain — makes the whole thing read like a long-exposure astrophotograph
 * rather than a flat WebGL render. (Chromatic aberration was tried here but
 * dropped: applied screen-wide it fringes every star and reads as an out-of-
 * focus blur across the dense starfield.) All of these are pure screen-space
 * passes (no depth re-render), so none reintroduce the SelectiveBloom
 * depth-blit flicker that a threshold Bloom was chosen to avoid.
 */
export function SelectiveBloomPass({
  enabled = true,
  reducedQuality = false,
  reducedMotion = false,
}: {
  enabled?: boolean;
  reducedQuality?: boolean;
  reducedMotion?: boolean;
}) {
  if (!enabled) return null;

  return (
    <EffectComposer multisampling={reducedQuality ? 0 : 4}>
      <Bloom
        intensity={0.85}
        luminanceThreshold={0.55}
        luminanceSmoothing={0.3}
        mipmapBlur={!reducedQuality}
        // Tight enough that light hugs its source. Wider, it settles over the
        // whole sky as a grey veil and the black hole's shadow stops being black.
        radius={0.62}
      />
      {/* Cinematic grade. The vignette frames the sky; the grain is the heavier
          animated touch, so it steps aside under reduced quality or motion. */}
      <Vignette eskil={false} offset={0.32} darkness={0.62} />
      {!reducedQuality && !reducedMotion ? (
        <Noise blendFunction={BlendFunction.OVERLAY} opacity={0.04} premultiply />
      ) : (
        <></>
      )}
    </EffectComposer>
  );
}
