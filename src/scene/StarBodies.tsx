import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject } from 'react';
import {
  AdditiveBlending,
  Color,
  DynamicDrawUsage,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';

import type { Genre, QualityLevel, Star } from '../domain/models';
import type { ChronicleShow } from './chronicleShow';
import { resolveGenreOpacity } from './genreSpotlight';
import { STAR_AGE_SETTLED, StarLifeTracker } from './starLifeModel';
import { getStarInstancePhase } from './starRendererModel';
import {
  STAR_BIRTH_SECONDS,
  STAR_CORONA_FRAGMENT_SHADER,
  STAR_CORONA_VERTEX_SHADER,
  STAR_SURFACE_FRAGMENT_SHADER,
  STAR_SURFACE_VERTEX_SHADER,
} from './starShaders';
import { useVisibleElapsedSeconds } from './VisibilityClock';
import {
  getStarAppearance,
  sampleStarRenderTransform,
  STAR_HOVER_SCALE,
  STAR_IDLE_SCALE,
  type StarAppearance,
} from './starVisualModel';

const NO_RAYCAST = () => null;

/** Up to this many, every star shines as brightly as it likes. */
const ROOMY_COUNT = 70;
const LEAST_ROOM = 0.4;

/** Within this reach a star is its full self; past it, one of many. */
const NEAR_REACH = 11;
const FAR_REACH = 30;

/**
 * How much of its size and glow each star keeps when seen from afar. Their
 * light adds up, and three hundred at full strength were one white cloud
 * instead of a sky.
 */
export function roomForEach(count: number): number {
  return Math.max(LEAST_ROOM, Math.min(1, Math.sqrt(ROOMY_COUNT / Math.max(count, 1))));
}

/** Hover and genre-filter transitions settle in roughly a third of a second. */
const STATE_EASE_PER_SECOND = 9;

export interface StarBodiesProps {
  stars: readonly Star[];
  selectedStarId: string | null;
  selectedGenres: ReadonlySet<Genre>;
  hoveredStarId: string | null;
  reducedMotion: boolean;
  qualityLevel: QualityLevel;
  /** A chronicle in progress decides when each star catches light. */
  show?: ChronicleShow | null;
}

/** Light gathers for this long before a star ignites. */
const GATHER_SECONDS = 1.15;

/** Where a star is in its birth, on the chronicle's clock; see `ageOf`. */
function ageInShow(show: ChronicleShow, id: string): number | null {
  const at = show.chronicle.atById.get(id);
  if (at === undefined) return STAR_AGE_SETTLED;
  const age = show.clock.current - (at - GATHER_SECONDS);
  if (age < 0) return null;
  return age >= STAR_BIRTH_SECONDS ? STAR_AGE_SETTLED : age;
}

interface StarMaterials {
  surface: ShaderMaterial;
  corona: ShaderMaterial;
}

function createStarMaterials(detailed: boolean): StarMaterials {
  const time = { value: 0 };
  const defines = (): Record<string, string> => ({ STAR_DETAIL: detailed ? '2' : '1' });
  return {
    surface: new ShaderMaterial({
      defines: defines(),
      fragmentShader: STAR_SURFACE_FRAGMENT_SHADER,
      toneMapped: false,
      uniforms: { uTime: time },
      vertexShader: STAR_SURFACE_VERTEX_SHADER,
    }),
    corona: new ShaderMaterial({
      blending: AdditiveBlending,
      defines: defines(),
      depthWrite: false,
      fragmentShader: STAR_CORONA_FRAGMENT_SHADER,
      toneMapped: false,
      transparent: true,
      uniforms: { uTime: time, uRoom: { value: 1 } },
      vertexShader: STAR_CORONA_VERTEX_SHADER,
    }),
  };
}

interface StarBuffers {
  surface: InstancedMesh;
  corona: InstancedMesh;
  state: InstancedBufferAttribute;
  dispose(): void;
}

type SunLook = Pick<StarAppearance, 'color' | 'bloom' | 'radius' | 'spikeCount' | 'spikeRotation'> & {
  /** Radians; where in its own drift and churn this sun starts. */
  phase: number;
};

/**
 * Sphere subdivision by how many suns share the draw. Few enough and a close-up
 * stays perfectly round; hundreds of them are never close-ups all at once.
 */
function surfaceDetail(count: number): number {
  if (count <= 60) return 12;
  return count <= 200 ? 8 : 5;
}

function createStarBuffers(looks: readonly SunLook[], materials: StarMaterials): StarBuffers {
  const count = looks.length;
  const tint = new Float32Array(count * 3);
  const traits = new Float32Array(count * 4);
  const colour = new Color();

  looks.forEach((look, index) => {
    colour.set(look.color).toArray(tint, index * 3);
    traits.set(
      [look.phase / (Math.PI * 2), look.bloom, look.spikeCount, look.spikeRotation],
      index * 4,
    );
  });

  const tintAttribute = new InstancedBufferAttribute(tint, 3);
  const traitsAttribute = new InstancedBufferAttribute(traits, 4);
  const state = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  state.setUsage(DynamicDrawUsage);

  const surfaceGeometry = new IcosahedronGeometry(1, surfaceDetail(count));
  const coronaGeometry = new PlaneGeometry(2, 2);
  for (const geometry of [surfaceGeometry, coronaGeometry]) {
    geometry.setAttribute('aTint', tintAttribute);
    geometry.setAttribute('aTraits', traitsAttribute);
    geometry.setAttribute('aState', state);
  }

  const surface = new InstancedMesh(surfaceGeometry, materials.surface, count);
  const corona = new InstancedMesh(coronaGeometry, materials.corona, count);
  // One set of transforms drives both draws, so a corona can never lag its sun.
  corona.instanceMatrix = surface.instanceMatrix;
  surface.instanceMatrix.setUsage(DynamicDrawUsage);
  surface.name = 'star-surfaces';
  corona.name = 'star-coronas';
  for (const mesh of [surface, corona]) {
    mesh.frustumCulled = false;
    mesh.raycast = NO_RAYCAST;
  }

  return {
    surface,
    corona,
    state,
    dispose: () => {
      surface.dispose();
      corona.dispose();
      surfaceGeometry.dispose();
      coronaGeometry.dispose();
    },
  };
}

/**
 * Draws every active work as a living sun, whichever interaction layer is in
 * charge of picking. Purely visual: it never receives pointer events.
 */
export function StarBodies({
  stars,
  selectedStarId,
  selectedGenres,
  hoveredStarId,
  reducedMotion,
  qualityLevel,
  show = null,
}: StarBodiesProps) {
  const elapsedVisibleSeconds = useVisibleElapsedSeconds();
  const life = useRef(new StarLifeTracker());
  const hoverBlend = useRef(new Map<string, number>());
  const presence = useRef(new Map<string, number>());
  const matrix = useMemo(() => new Matrix4(), []);
  const detailed = qualityLevel === 'full' || qualityLevel === 'reducedBackground';

  const materials = useMemo(() => createStarMaterials(detailed), [detailed]);
  const looks = useMemo<readonly SunLook[]>(
    () => stars.map((star) => ({
      ...getStarAppearance(star.id, star.rating, star.genre, star.rewatchCount ?? 0),
      phase: getStarInstancePhase(star.id),
    })),
    [stars],
  );
  const buffers = useMemo(() => createStarBuffers(looks, materials), [looks, materials]);
  useEffect(() => () => {
    materials.surface.dispose();
    materials.corona.dispose();
  }, [materials]);
  useEffect(() => () => buffers.dispose(), [buffers]);

  useLayoutEffect(() => {
    life.current.observe(stars, elapsedVisibleSeconds.current);
  }, [elapsedVisibleSeconds, stars]);

  useFrame(({ camera }, delta) => {
    const now = elapsedVisibleSeconds.current;
    const room = roomForEach(stars.length);
    const ease = reducedMotion ? 1 : 1 - Math.exp(-STATE_EASE_PER_SECOND * delta);
    const state = buffers.state.array as Float32Array;

    stars.forEach((star, index) => {
      const hoverTarget = star.id === hoveredStarId ? 1 : 0;
      const hoverBefore = hoverBlend.current.get(star.id) ?? 0;
      const hover = hoverBefore + (hoverTarget - hoverBefore) * ease;
      hoverBlend.current.set(star.id, hover);

      const lit = resolveGenreOpacity(star.genre, selectedGenres) > 0.5 ? 1 : 0;
      const presenceBefore = presence.current.get(star.id) ?? lit;
      let present = presenceBefore + (lit - presenceBefore) * ease;
      if (Math.abs(present - lit) < 0.003) present = lit;
      presence.current.set(star.id, present);

      const age = reducedMotion ? STAR_AGE_SETTLED
        : show !== null ? ageInShow(show, star.id)
          : life.current.ageOf(star.id, now);
      const transform = sampleStarRenderTransform(
        star,
        now,
        looks[index]!.phase,
        false,
        reducedMotion,
      );
      const { x, y, z } = transform.position;
      const distance = Math.hypot(camera.position.x - x, camera.position.y - y, camera.position.z - z);
      const afar = Math.min(1, Math.max(0, (distance - NEAR_REACH) / (FAR_REACH - NEAR_REACH)));
      const radius = looks[index]!.radius
        * (1 + (room - 1) * afar)
        * (STAR_IDLE_SCALE + (STAR_HOVER_SCALE - STAR_IDLE_SCALE) * hover);
      matrix.makeScale(radius, radius, radius);
      matrix.setPosition(x, y, z);
      buffers.surface.setMatrixAt(index, matrix);

      state[index * 4] = age === null ? 0 : present;
      state[index * 4 + 1] = hover;
      state[index * 4 + 2] = age ?? STAR_AGE_SETTLED;
      state[index * 4 + 3] = star.id === selectedStarId ? 1 : 0;
    });

    buffers.surface.instanceMatrix.needsUpdate = true;
    buffers.state.needsUpdate = true;
    // Both materials share this one uniform object.
    materials.surface.uniforms.uTime!.value = now;
    materials.corona.uniforms.uRoom!.value = room;
  });

  if (stars.length === 0) return null;
  return (
    <group name="star-bodies">
      <primitive object={buffers.surface} />
      <primitive object={buffers.corona} />
    </group>
  );
}

export interface SoloSunProps {
  look: SunLook;
  /** Seconds; read every frame so any clock can drive it. */
  elapsed: MutableRefObject<number>;
}

/** A single sun outside the archive field, e.g. the living star in the codex. */
export function SoloSun({ look, elapsed }: SoloSunProps) {
  const sun = useMemo(() => {
    const materials = createStarMaterials(true);
    const buffers = createStarBuffers([look], materials);
    buffers.surface.setMatrixAt(0, new Matrix4().makeScale(look.radius, look.radius, look.radius));
    buffers.state.setXYZW(0, 1, 0, STAR_AGE_SETTLED, 0);
    return { buffers, materials };
  }, [look]);
  useEffect(() => () => {
    sun.buffers.dispose();
    sun.materials.surface.dispose();
    sun.materials.corona.dispose();
  }, [sun]);
  useFrame(() => {
    sun.materials.surface.uniforms.uTime!.value = elapsed.current;
  });
  return (
    <>
      <primitive object={sun.buffers.surface} />
      <primitive object={sun.buffers.corona} />
    </>
  );
}
