import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import {
  AdditiveBlending,
  BackSide,
  Color,
  DoubleSide,
  Euler,
  IcosahedronGeometry,
  Matrix4,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Group,
  type Mesh,
  type Object3D,
} from 'three';

import type { PlanetSpecies } from '../domain/planetCatalog';
import { getPlanetRecipe, planetSurfaceSeed, type PlanetRecipe } from './planetRecipes';
import {
  ATMOSPHERE_FRAGMENT_SHADER,
  planetFragmentShader,
  PLANET_VERTEX_SHADER,
  RING_FRAGMENT_SHADER,
} from './planetShaders';
import { SoloSun } from './StarBodies';

/**
 * Where the light comes from. Low and to the right of the opening view, so a
 * world always shows a lit side, a night side, and the line between them.
 */
export const PLANET_SUN_DIRECTION = new Vector3(0.8, 0.36, 0.5).normalize();
/** Toward the accretion disk, whose glow rims anything in front of it. */
const RIM_DIRECTION = new Vector3(-140, 230, -640).normalize();

// Unit geometries are shared by every world and live as long as the page does.
let sphere: BufferGeometry | null = null;
let moonSphere: BufferGeometry | null = null;
let shell: BufferGeometry | null = null;
const crystals = new Map<number, BufferGeometry>();

function unitSphere(): BufferGeometry {
  // The ground is shaded per pixel, so only the outline needs the segments: at
  // sixty-four a world filling a phone is still within half a pixel of round.
  sphere ??= new SphereGeometry(1, 64, 40);
  return sphere;
}
function unitMoon(): BufferGeometry {
  moonSphere ??= new SphereGeometry(1, 28, 18);
  return moonSphere;
}
function unitShell(): BufferGeometry {
  // Its edge is transparent, so nobody can see how coarse it is.
  shell ??= new SphereGeometry(1, 28, 18);
  return shell;
}
function unitCrystal(detail: number): BufferGeometry {
  let geometry = crystals.get(detail);
  if (geometry === undefined) {
    geometry = new IcosahedronGeometry(1, detail);
    crystals.set(detail, geometry);
  }
  return geometry;
}

/** Archetypes with ground to stand on, and so with relief to light. */
const TERRAIN_ARCHETYPES: ReadonlySet<PlanetRecipe['archetype']> = new Set(['terra', 'rock', 'fissure']);

interface PlanetPalette {
  id: string;
  baseColor: string;
  accentColor: string;
  emissiveColor: string;
  emissiveIntensity: number;
  atmosphere?: string;
}

function createSurfaceMaterial(
  palette: PlanetPalette,
  recipe: PlanetRecipe,
  ringSpan: Vector2,
  ringNormal: Vector3,
  sun: Vector3,
  detailed: boolean,
): ShaderMaterial {
  return new ShaderMaterial({
    defines: {
      OCTAVES: detailed ? '5' : '3',
      ...(recipe.archetype === 'crystal' ? { FACETED: '1' } : {}),
      ...(TERRAIN_ARCHETYPES.has(recipe.archetype) ? { TERRAIN: '1' } : {}),
    },
    fragmentShader: planetFragmentShader(recipe.archetype),
    toneMapped: false,
    uniforms: {
      uAccent: { value: new Color(palette.accentColor) },
      uAir: { value: recipe.air },
      uAirColor: { value: new Color(palette.atmosphere ?? palette.accentColor) },
      uAurora: { value: recipe.aurora ?? 0 },
      uBase: { value: new Color(palette.baseColor) },
      uCenter: { value: new Vector3() },
      uCharacter: { value: recipe.character },
      uCover: { value: recipe.cover },
      uDetail: { value: new Color(recipe.detail) },
      uEmissive: { value: new Color(palette.emissiveColor) },
      uGlow: { value: palette.emissiveIntensity },
      uRadius: { value: 1 },
      uRelief: { value: recipe.relief },
      uRimDirection: { value: RIM_DIRECTION },
      uRingNormal: { value: ringNormal },
      uRingSpan: { value: ringSpan },
      uScale: { value: recipe.scale },
      uSeed: { value: planetSurfaceSeed(palette.id) },
      uSun: { value: sun },
      uTime: { value: 0 },
      uToObject: { value: new Matrix4() },
    },
    vertexShader: PLANET_VERTEX_SHADER,
  });
}

const scratch = new Vector3();

/**
 * Tells a body's shader where it is and how large it really is. Runs from
 * `onBeforeRender`, after every parent has moved: worlds orbit, and reading
 * the matrix from a frame callback would shade them where they were.
 */
function placeBeforeRender(this: Object3D, ...args: Parameters<Object3D['onBeforeRender']>): void {
  const { uniforms } = args[4] as ShaderMaterial;
  (uniforms.uCenter!.value as Vector3).setFromMatrixPosition(this.matrixWorld);
  uniforms.uRadius!.value = scratch.setFromMatrixColumn(this.matrixWorld, 0).length();
  if (uniforms.uToObject !== undefined) {
    (uniforms.uToObject.value as Matrix4).copy(this.matrixWorld).invert();
  }
}

const NO_RING = new Vector2(0, 0);
const UP = new Vector3(0, 1, 0);

interface GlobeProps {
  geometry: BufferGeometry;
  palette: PlanetPalette;
  recipe: PlanetRecipe;
  radius: number;
  position?: readonly [number, number, number];
  ringSpan?: Vector2;
  ringNormal?: Vector3;
  sun: Vector3;
  detailed: boolean;
  spinSpeed: number;
  elapsed: MutableRefObject<number>;
}

function Globe({
  geometry,
  palette,
  recipe,
  radius,
  position = [0, 0, 0],
  ringSpan = NO_RING,
  ringNormal = UP,
  sun,
  detailed,
  spinSpeed,
  elapsed,
}: GlobeProps) {
  const meshRef = useRef<Mesh>(null);
  const surface = useMemo(
    () => createSurfaceMaterial(palette, recipe, ringSpan, ringNormal, sun, detailed),
    [detailed, palette, recipe, ringNormal, ringSpan, sun],
  );
  const air = useMemo(
    () => (recipe.air === 0 ? null : new ShaderMaterial({
      blending: AdditiveBlending,
      depthWrite: false,
      fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
      premultipliedAlpha: true,
      side: BackSide,
      toneMapped: false,
      transparent: true,
      uniforms: {
        uAir: { value: recipe.air },
        uAirColor: { value: new Color(palette.atmosphere ?? palette.accentColor) },
        uCenter: { value: new Vector3() },
        uRadius: { value: 1 },
        uShell: { value: 1 + recipe.air * 5 },
        uSun: { value: sun },
      },
      vertexShader: PLANET_VERTEX_SHADER,
    })),
    [palette, recipe, sun],
  );
  useEffect(() => () => surface.dispose(), [surface]);
  useEffect(() => () => air?.dispose(), [air]);

  useFrame(() => {
    const mesh = meshRef.current;
    if (mesh === null) return;
    mesh.rotation.y = elapsed.current * spinSpeed;
    surface.uniforms.uTime!.value = elapsed.current;
  });

  return (
    <group position={[...position]}>
      <mesh
        geometry={geometry}
        material={surface}
        onBeforeRender={placeBeforeRender}
        ref={meshRef}
        scale={radius}
      />
      {air !== null && (
        <mesh
          geometry={unitShell()}
          material={air}
          onBeforeRender={placeBeforeRender}
          raycast={() => null}
          scale={radius * (1 + recipe.air * 5)}
        />
      )}
    </group>
  );
}

function Rings({
  color,
  id,
  radius,
  span,
  normal,
  sun,
}: {
  color: string;
  id: string;
  radius: number;
  span: Vector2;
  normal: Vector3;
  sun: Vector3;
}) {
  const geometry = useMemo(() => {
    const ring = new RingGeometry(span.x, span.y, 160, 1);
    ring.rotateX(-Math.PI / 2);
    return ring;
  }, [span]);
  const material = useMemo(() => new ShaderMaterial({
    depthWrite: false,
    fragmentShader: RING_FRAGMENT_SHADER,
    side: DoubleSide,
    toneMapped: false,
    transparent: true,
    uniforms: {
      uCenter: { value: new Vector3() },
      uColor: { value: new Color(color) },
      uRadius: { value: 1 },
      uRingNormal: { value: normal },
      uRingSpan: { value: span },
      uSeed: { value: planetSurfaceSeed(id) },
      uSun: { value: sun },
    },
    vertexShader: PLANET_VERTEX_SHADER,
  }), [color, id, normal, span, sun]);
  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  return (
    <mesh
      geometry={geometry}
      material={material}
      onBeforeRender={placeBeforeRender}
      raycast={() => null}
      scale={radius}
    />
  );
}

const MOON_PALETTE = (index: number): PlanetPalette => ({
  id: `moon-${index}`,
  baseColor: ['#9a9ca3', '#a8937c', '#8c98a8'][index % 3]!,
  accentColor: ['#d9dbe0', '#dcc7ac', '#cfdbea'][index % 3]!,
  emissiveColor: '#000000',
  emissiveIntensity: 0,
});
const MOON_RECIPE = getPlanetRecipe({ id: 'pale', pattern: 'blotches' });

function Moon({
  index,
  planetRadius,
  clearance,
  sun,
  detailed,
  elapsed,
}: {
  index: number;
  planetRadius: number;
  /** First free orbit, outside any rings. */
  clearance: number;
  sun: Vector3;
  detailed: boolean;
  elapsed: MutableRefObject<number>;
}) {
  const orbitRef = useRef<Group>(null);
  const palette = useMemo(() => MOON_PALETTE(index), [index]);
  const distance = planetRadius * (clearance + 0.45 + index * 0.55);
  const speed = 0.16 / (1 + index * 0.6);
  useFrame(() => {
    const angle = elapsed.current * speed + index * 2.4;
    orbitRef.current?.position.set(
      Math.cos(angle) * distance,
      Math.sin(angle * 1.0 + index) * distance * 0.09,
      Math.sin(angle) * distance,
    );
  });
  return (
    <group ref={orbitRef}>
      <Globe
        elapsed={elapsed}
        geometry={unitMoon()}
        palette={palette}
        radius={planetRadius * (0.15 - index * 0.025)}
        recipe={MOON_RECIPE}
        detailed={detailed}
        spinSpeed={0.1}
        sun={sun}
      />
    </group>
  );
}

export interface PlanetBodyProps {
  species: PlanetSpecies;
  /** Radius in world units. */
  size: number;
  spinSpeed?: number;
  /** Toward the light; the same vector may be moved every frame. */
  sun?: Vector3;
  /** False on a device that has been stepped down: the same worlds, plainer. */
  detailed?: boolean;
  /** Seconds; a ref so any clock can drive it without re-rendering. */
  elapsed: MutableRefObject<number>;
}

/** One collected world: ground, air, rings, and moons, tilted on its axis. */
export function PlanetBody({
  species,
  size,
  spinSpeed = 0.12,
  sun = PLANET_SUN_DIRECTION,
  detailed = true,
  elapsed,
}: PlanetBodyProps) {
  const recipe = useMemo(() => getPlanetRecipe(species), [species]);
  const { tilt, ringNormal, ringSpan } = useMemo(() => {
    const seed = planetSurfaceSeed(species.id);
    // Ringed worlds lean toward the viewer so the rings open instead of
    // vanishing edge-on; everything else takes whatever lean it was dealt.
    const euler = species.ring === undefined
      ? new Euler((seed - 0.5) * 0.7, 0, (((seed * 7.3) % 1) - 0.5) * 0.9)
      : new Euler(0.34 + seed * 0.16, 0, 0.3 - ((seed * 7.3) % 1) * 0.6);
    return {
      tilt: euler,
      ringNormal: new Vector3(0, 1, 0).applyEuler(euler).normalize(),
      ringSpan: species.ring === undefined
        ? NO_RING
        : new Vector2(species.ring.innerScale, species.ring.outerScale),
    };
  }, [species]);
  const pairRef = useRef<Group>(null);
  const sunLook = useMemo(() => ({
    bloom: 0.9,
    color: species.baseColor,
    phase: planetSurfaceSeed(species.id) * Math.PI * 2,
    radius: size * 0.8,
    spikeCount: 0 as const,
    spikeRotation: 0,
  }), [size, species]);
  useFrame(() => {
    if (pairRef.current !== null) pairRef.current.rotation.y = elapsed.current * 0.22 - 1;
  });

  const globe = {
    detailed,
    elapsed,
    geometry: recipe.archetype === 'crystal' ? unitCrystal(recipe.scale) : unitSphere(),
    palette: species,
    recipe,
    sun,
  };

  return (
    <group rotation={tilt}>
      {recipe.archetype === 'sun' && <SoloSun elapsed={elapsed} look={sunLook} />}
      {recipe.archetype !== 'sun' && species.geometry === 'twin' && (
        <group ref={pairRef}>
          <Globe {...globe} position={[size * 0.62, 0, 0]} radius={size * 0.62} spinSpeed={spinSpeed} />
          <Globe {...globe} position={[-size * 0.86, 0, 0]} radius={size * 0.46} spinSpeed={-spinSpeed} />
        </group>
      )}
      {recipe.archetype !== 'sun' && species.geometry !== 'twin' && (
        <Globe
          {...globe}
          radius={size}
          ringNormal={ringNormal}
          ringSpan={ringSpan}
          spinSpeed={spinSpeed}
        />
      )}
      {species.ring !== undefined && (
        <Rings
          color={species.ring.color}
          id={species.id}
          normal={ringNormal}
          radius={size}
          span={ringSpan}
          sun={sun}
        />
      )}
      {Array.from({ length: species.moons ?? 0 }, (_, index) => (
        <Moon
          detailed={detailed}
          clearance={species.ring?.outerScale ?? 1.3}
          elapsed={elapsed}
          index={index}
          key={`moon-${index}`}
          planetRadius={size}
          sun={sun}
        />
      ))}
    </group>
  );
}
