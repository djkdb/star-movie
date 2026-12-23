import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  CircleGeometry,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  type Group,
} from 'three';

import type { ArchivedStar } from '../domain/models';
import { EMBER_ORBIT_MAX_RADIUS, getArchivedEmberOrbit } from './blackholeModel';
import { BLACKHOLE_RADIUS_PER_SCALE, BLACKHOLE_SHADOW_RADIUS } from './blackholeShaders';
import { GENRE_FIREWORK_COLORS } from './particleManagerModel';
import { useTapReveal } from './useTapReveal';
import { useVisibleElapsedSeconds } from './VisibilityClock';

/** How far the orbits are laid over: the ring is seen almost from its edge. */
export const EMBER_ORBIT_FLATTENING = 0.36;
const COMET_LENGTH = 3.4;
const COMET_WIDTH = 0.62;

const VERTEX = /* glsl */ `
  attribute vec3 aTint;
  attribute float aSeed;
  varying vec2 vPlane;
  varying vec3 vTint;
  varying float vSeed;
  varying float vShown;
  varying float vAspect;
  void main() {
    vPlane = position.xy;
    vAspect = length(instanceMatrix[0].xyz) / max(length(instanceMatrix[1].xyz), 0.001);
    vTint = aTint;
    vSeed = aSeed;
    // The upper half of the ring passes behind the hole, and nothing behind
    // the hole is seen through it.
    vec2 centre = instanceMatrix[3].xy;
    float shadow = ${(BLACKHOLE_SHADOW_RADIUS * BLACKHOLE_RADIUS_PER_SCALE).toFixed(3)};
    float far = smoothstep(-0.2, 0.6, centre.y);
    vShown = mix(1.0, 0.62 * smoothstep(shadow, shadow * 1.6, length(centre)), far);
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

/** A coal falling round and round: a hot head and the light it sheds behind. */
const FRAGMENT = /* glsl */ `
  precision highp float;
  uniform float uTime;
  varying vec2 vPlane;
  varying vec3 vTint;
  varying float vSeed;
  varying float vShown;
  varying float vAspect;
  void main() {
    // The head sits forward in the quad; the rest of it is wake.
    vec2 p = vec2((vPlane.x - 0.62) / 1.62, vPlane.y);
    float along = -p.x;
    float width = 0.2 + 0.55 * smoothstep(0.0, 0.9, along);
    float wake = along > 0.0
      ? exp(-pow(p.y / width, 2.0) * 3.2) * exp(-along * 3.4) * (1.0 - smoothstep(0.8, 0.98, along))
      : 0.0;
    vec2 q = vec2((vPlane.x - 0.62) * vAspect, vPlane.y);
    float head = exp(-dot(q, q) * 7.0) * (1.0 - smoothstep(0.7, 1.0, length(q)));
    float flicker = 0.86 + 0.14 * sin(uTime * (2.1 + vSeed) + vSeed * 40.0);
    vec3 colour = vTint * (wake * 0.75 + head * 1.1) + vec3(1.0, 0.88, 0.72) * exp(-dot(q, q) * 30.0) * 1.4;
    colour *= flicker * vShown;
    if (max(colour.r, max(colour.g, colour.b)) < 0.002) discard;
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Genre colour, cooled toward the orange that everything near the hole turns. */
function emberColor(genre: string): Color {
  return new Color(GENRE_FIREWORK_COLORS[genre] ?? '#ffb37a').lerp(new Color('#ff8a4a'), 0.35);
}

const NO_RAYCAST = () => undefined;

export interface ArchivedEmberRingProps {
  archivedWorks: readonly ArchivedStar[];
  reducedMotion: boolean;
  onOpenArchive(): void;
  /** Multiplies orbit radius and ember size — the grand hole needs a wider ring. */
  scale?: number;
}

/**
 * Every work that was let go still circles the hole as a small comet: the
 * archive keeps things rather than deleting them. Pointing at one names it;
 * opening it opens the archive.
 */
export function ArchivedEmberRing({
  archivedWorks,
  reducedMotion,
  onOpenArchive,
  scale = 1,
}: ArchivedEmberRingProps) {
  const targetsRef = useRef<Group>(null);
  const elapsed = useVisibleElapsedSeconds();
  const { handlersFor, revealedId } = useTapReveal();
  const orbits = useMemo(
    () => archivedWorks.map((work) => getArchivedEmberOrbit(work.id)),
    [archivedWorks],
  );

  const comets = useMemo(() => {
    if (archivedWorks.length === 0) return null;
    const geometry = new PlaneGeometry(2, 2);
    const tint = new Float32Array(archivedWorks.length * 3);
    const seed = new Float32Array(archivedWorks.length);
    archivedWorks.forEach((work, index) => {
      emberColor(work.genre).toArray(tint, index * 3);
      seed[index] = orbits[index]!.phaseRadians / (Math.PI * 2);
    });
    geometry.setAttribute('aTint', new InstancedBufferAttribute(tint, 3));
    geometry.setAttribute('aSeed', new InstancedBufferAttribute(seed, 1));
    const material = new ShaderMaterial({
      blending: AdditiveBlending,
      depthWrite: false,
      fragmentShader: FRAGMENT,
      toneMapped: false,
      transparent: true,
      uniforms: { uTime: { value: 0 } },
      vertexShader: VERTEX,
    });
    const mesh = new InstancedMesh(geometry, material, archivedWorks.length);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.name = 'blackhole-comets';
    mesh.raycast = NO_RAYCAST;
    return { geometry, material, mesh };
  }, [archivedWorks, orbits]);
  useEffect(() => () => {
    comets?.mesh.dispose();
    comets?.geometry.dispose();
    comets?.material.dispose();
  }, [comets]);
  const hitGeometry = useMemo(() => new CircleGeometry(0.9, 16), []);
  useEffect(() => () => hitGeometry.dispose(), [hitGeometry]);
  const scratch = useMemo(() => new Object3D(), []);

  useFrame(() => {
    const targets = targetsRef.current;
    if (targets === null || comets === null) return;
    const now = reducedMotion ? 0 : elapsed.current;
    comets.material.uniforms.uTime!.value = now;
    orbits.forEach((orbit, index) => {
      const angle = orbit.phaseRadians + now * orbit.angularSpeedRadiansPerSecond;
      const x = Math.cos(angle) * orbit.radius * scale;
      const y = Math.sin(angle) * orbit.radius * EMBER_ORBIT_FLATTENING * scale;
      const vx = -Math.sin(angle);
      const vy = Math.cos(angle) * EMBER_ORBIT_FLATTENING;
      // Seen near-end-on where it swings round, so its wake shortens there.
      const foreshortening = Math.hypot(vx, vy);
      const size = orbit.size * scale * 0.55;
      scratch.position.set(x, y, 0.2);
      scratch.rotation.set(0, 0, Math.atan2(vy, vx));
      scratch.scale.set(size * COMET_LENGTH * 0.5 * foreshortening, size * COMET_WIDTH * 0.9, 1);
      scratch.updateMatrix();
      comets.mesh.setMatrixAt(index, scratch.matrix);
      targets.children[index]?.position.set(x, y, 0.2);
    });
    comets.mesh.instanceMatrix.needsUpdate = true;
  });

  const revealed = archivedWorks.find((work) => work.id === revealedId);

  return (
    <group name="blackhole-embers">
      {comets !== null && <primitive object={comets.mesh} />}
      <group ref={targetsRef}>
        {archivedWorks.map((work, index) => (
          <mesh
            {...handlersFor(work.id)}
            geometry={hitGeometry}
            key={work.id}
            name="blackhole-ember"
            onClick={(event) => {
              event.stopPropagation();
              onOpenArchive();
            }}
            scale={orbits[index]!.size * scale}
            userData={{ archiveObjectType: 'blackhole-ember', workId: work.id }}
            visible={false}
          />
        ))}
      </group>
      {revealed !== undefined && (
        <Html
          center
          position={[0, (EMBER_ORBIT_MAX_RADIUS * 0.55 + 1.6) * scale, 0.4]}
          style={{ pointerEvents: 'none' }}
          wrapperClass="star-title-label-anchor"
        >
          <span className="star-title-label" role="tooltip">
            {revealed.title}
          </span>
        </Html>
      )}
    </group>
  );
}
