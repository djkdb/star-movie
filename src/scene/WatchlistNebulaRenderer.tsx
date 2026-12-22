import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  AdditiveBlending,
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
} from 'three';

import type { WatchlistEntry } from '../domain/models';
import { NOISE_GLSL } from './noiseGlsl';
import { GENRE_FIREWORK_COLORS } from './particleManagerModel';
import { getStarInstancePhase } from './starRendererModel';
import { useTapReveal } from './useTapReveal';
import { useVisibleElapsedSeconds } from './VisibilityClock';

/** Half-width of one cloud, torn edges included. */
const CLOUD_RADIUS = 4.4;
/** The part worth aiming at; the wisps around it should not catch the pointer. */
const CLOUD_HIT_RADIUS = 2.3;

const VERTEX = /* glsl */ `
  attribute vec3 aTint;
  attribute float aSeed;
  varying vec2 vPlane;
  varying vec3 vTint;
  varying float vSeed;
  void main() {
    vPlane = position.xy;
    vTint = aTint;
    vSeed = aSeed;
    vec4 centre = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    centre.xy += position.xy * ${CLOUD_RADIUS.toFixed(1)};
    gl_Position = projectionMatrix * centre;
  }
`;

/**
 * A stellar nursery: gas drawn slowly inward around something that has not lit
 * yet. Recording the work is what finally ignites it.
 */
const FRAGMENT = /* glsl */ `
  precision highp float;
  uniform float uTime;
  varying vec2 vPlane;
  varying vec3 vTint;
  varying float vSeed;
  ${NOISE_GLSL}

  void main() {
    float r = length(vPlane);
    if (r > 1.0) discard;
    float t = uTime * 0.045 + vSeed * 40.0;

    // Turn with depth so the gas winds toward the middle as it falls.
    float wind = 1.5 * exp(-r * 2.2) + uTime * 0.02;
    float cs = cos(wind);
    float sn = sin(wind);
    vec2 p = mat2(cs, -sn, sn, cs) * vPlane;
    vec3 q = vec3(p * 1.75, t) + vSeed * 17.0;
    vec3 warp = vec3(gnoise(q), gnoise(q + 5.2), gnoise(q + 9.4));
    float gas = 0.5 + fbm(q * 1.15 + warp * 0.95, 4.0);
    float threads = pow(ridged(q * 1.5 + warp * 1.1, 4.0), 2.6);

    float edge = smoothstep(1.0, 0.1, r + warp.x * 0.42);
    float body = edge * edge * (gas * 0.55 + threads * 1.05);
    // A dark lane crosses most real nurseries; it gives the cloud a front.
    float lane = smoothstep(0.5, 0.86, ridged(q * 0.85 + warp * 0.6 + 3.0, 3.0));
    body *= 1.0 - 0.62 * lane * smoothstep(0.7, 0.1, r);

    vec3 cool = mix(vTint, vec3(0.32, 0.42, 1.0), 0.45);
    vec3 warm = mix(vTint, vec3(1.0, 0.86, 0.78), 0.42);
    vec3 colour = mix(cool, warm, smoothstep(0.55, 0.05, r + warp.y * 0.2)) * body * 0.62;

    // The ember at the heart, breathing.
    float breath = 0.72 + 0.28 * sin(uTime * 0.8 + vSeed * 60.0);
    colour += mix(vTint, vec3(1.0), 0.45) * (exp(-r * r * 95.0) * 0.75 + exp(-r * 9.0) * 0.26) * breath;

    colour *= smoothstep(1.0, 0.72, r);
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;

const NO_RAYCAST = () => undefined;

export interface WatchlistNebulaRendererProps {
  entries: readonly WatchlistEntry[];
  reducedMotion: boolean;
}

/**
 * Every want-to-watch work gathers as a genre-tinted cloud at the spot its star
 * would be born, slowly winding inward until the log condenses it.
 */
export function WatchlistNebulaRenderer({
  entries,
  reducedMotion,
}: WatchlistNebulaRendererProps) {
  const elapsedVisibleSeconds = useVisibleElapsedSeconds();
  const { handlersFor, revealedId } = useTapReveal();

  const clouds = useMemo(() => {
    if (entries.length === 0) return null;
    const geometry = new PlaneGeometry(2, 2);
    const tint = new Float32Array(entries.length * 3);
    const seed = new Float32Array(entries.length);
    const colour = new Color();
    const material = new ShaderMaterial({
      blending: AdditiveBlending,
      depthWrite: false,
      fragmentShader: FRAGMENT,
      toneMapped: false,
      transparent: true,
      uniforms: { uTime: { value: 0 } },
      vertexShader: VERTEX,
    });
    const mesh = new InstancedMesh(geometry, material, entries.length);
    const matrix = new Matrix4();
    entries.forEach((entry, index) => {
      colour.set(GENRE_FIREWORK_COLORS[entry.genre] ?? '#9fb8ff').toArray(tint, index * 3);
      seed[index] = getStarInstancePhase(entry.id) / (Math.PI * 2);
      matrix.makeTranslation(entry.position.x, entry.position.y, entry.position.z);
      mesh.setMatrixAt(index, matrix);
    });
    geometry.setAttribute('aTint', new InstancedBufferAttribute(tint, 3));
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(seed, 1));
    mesh.frustumCulled = false;
    mesh.name = 'watchlist-clouds';
    mesh.raycast = NO_RAYCAST;
    return { geometry, material, mesh };
  }, [entries]);
  useEffect(() => () => {
    clouds?.mesh.dispose();
    clouds?.geometry.dispose();
    clouds?.material.dispose();
  }, [clouds]);

  const hitGeometry = useMemo(() => new SphereGeometry(CLOUD_HIT_RADIUS, 12, 8), []);
  useEffect(() => () => hitGeometry.dispose(), [hitGeometry]);

  useFrame(() => {
    if (clouds === null) return;
    clouds.material.uniforms.uTime!.value = reducedMotion ? 0 : elapsedVisibleSeconds.current;
  });

  const revealed = entries.find((entry) => entry.id === revealedId);

  return (
    <group name="watchlist-nebulae">
      {clouds !== null && <primitive object={clouds.mesh} />}
      {entries.map((entry) => (
        <mesh
          {...handlersFor(entry.id)}
          geometry={hitGeometry}
          key={entry.id}
          name="watchlist-nebula"
          position={[entry.position.x, entry.position.y, entry.position.z]}
          userData={{ archiveObjectType: 'watchlist-nebula', entryId: entry.id }}
          visible={false}
        />
      ))}
      {revealed !== undefined && (
        <Html
          center
          position={[revealed.position.x, revealed.position.y + 3.4, revealed.position.z]}
          style={{ pointerEvents: 'none' }}
          wrapperClass="star-title-label-anchor"
        >
          <span className="star-title-label" role="tooltip">
            {revealed.title} · 보고 싶어요
          </span>
        </Html>
      )}
    </group>
  );
}
