import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  ShaderMaterial,
  Vector2,
} from 'three';

import type { Vec3 } from '../domain/models';
import { SKY_BLACKHOLE_CENTER } from './blackholeModel';

const SEGMENTS = 160;

/**
 * The way in: a straight fall at first, then round and round as the pull wins,
 * flattening onto the disk. `along` runs 0 at the star to 1 at the horizon.
 */
export function infallPoint(origin: Vec3, along: number, turns: number): Vec3 {
  const dx = origin.x - SKY_BLACKHOLE_CENTER.x;
  const dy = origin.y - SKY_BLACKHOLE_CENTER.y;
  const dz = origin.z - SKY_BLACKHOLE_CENTER.z;
  const left = 1 - along;
  const angle = Math.atan2(dz, dx) + turns * 2 * Math.PI * along ** 5;
  const radius = Math.hypot(dx, dz) * left;
  return {
    x: SKY_BLACKHOLE_CENTER.x + Math.cos(angle) * radius,
    y: SKY_BLACKHOLE_CENTER.y + dy * left ** 1.6,
    z: SKY_BLACKHOLE_CENTER.z + Math.sin(angle) * radius,
  };
}

const VERTEX = /* glsl */ `
  attribute vec3 aAhead;
  attribute vec2 aRibbon;
  uniform vec2 uViewport;
  uniform float uHead;
  uniform float uTail;
  varying float vBehind;
  varying float vAcross;
  void main() {
    vec4 here = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vec4 ahead = projectionMatrix * modelViewMatrix * vec4(aAhead, 1.0);
    vec2 run = (ahead.xy / ahead.w - here.xy / here.w) * uViewport;
    vec2 dir = run / max(length(run), 0.0001);
    vBehind = (uHead - aRibbon.x) / uTail;
    vAcross = aRibbon.y;
    // Pulled thin: widest just behind the head, gone at the end of the wake.
    float width = mix(9.0, 2.5, clamp(vBehind, 0.0, 1.0));
    here.xy += vec2(-dir.y, dir.x) * aRibbon.y * width * 2.0 / uViewport * here.w;
    gl_Position = here;
  }
`;

const FRAGMENT = /* glsl */ `
  precision highp float;
  uniform float uFade;
  varying float vBehind;
  varying float vAcross;
  void main() {
    if (vBehind < 0.0 || vBehind > 1.0) discard;
    float core = exp(-vAcross * vAcross * 9.0);
    float wake = pow(1.0 - vBehind, 1.8) * smoothstep(0.0, 0.03, vBehind);
    // The same shift the light itself suffers on the way down: white, amber, red.
    vec3 colour = mix(vec3(1.5, 1.42, 1.3), vec3(1.2, 0.52, 0.12), smoothstep(0.0, 0.3, vBehind));
    colour = mix(colour, vec3(0.6, 0.1, 0.03), smoothstep(0.3, 1.0, vBehind));
    gl_FragColor = vec4(colour * core * wake * uFade * 1.5, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface InfallStreakProps {
  origin: Vec3;
  durationSeconds: number;
  turns: number;
  /** Restoring runs the same path backwards, out of the hole and home. */
  returning: boolean;
}

/** A star drawn out into a thread of light on its way into, or out of, the hole. */
export function InfallStreak({ origin, durationSeconds, turns, returning }: InfallStreakProps) {
  const size = useThree((state) => state.size);
  const elapsed = useRef(0);

  const { geometry, material } = useMemo(() => {
    const positions: number[] = [];
    const ahead: number[] = [];
    const ribbon: number[] = [];
    const index: number[] = [];
    for (let step = 0; step <= SEGMENTS; step += 1) {
      const travelled = step / SEGMENTS;
      const pathAt = (value: number) =>
        infallPoint(origin, returning ? 1 - value : value, turns);
      const here = pathAt(travelled);
      const next = pathAt(Math.min(1, travelled + 0.002));
      const before = pathAt(Math.max(0, travelled - 0.002));
      const forward = travelled < 1
        ? next
        : { x: 2 * here.x - before.x, y: 2 * here.y - before.y, z: 2 * here.z - before.z };
      for (const side of [-1, 1]) {
        positions.push(here.x, here.y, here.z);
        ahead.push(forward.x, forward.y, forward.z);
        ribbon.push(travelled, side);
      }
      if (step < SEGMENTS) {
        const at = step * 2;
        index.push(at, at + 1, at + 2, at + 1, at + 3, at + 2);
      }
    }
    const built = new BufferGeometry();
    built.setAttribute('position', new Float32BufferAttribute(positions, 3));
    built.setAttribute('aAhead', new Float32BufferAttribute(ahead, 3));
    built.setAttribute('aRibbon', new Float32BufferAttribute(ribbon, 2));
    built.setIndex(index);
    return {
      geometry: built,
      material: new ShaderMaterial({
        blending: AdditiveBlending,
        depthTest: false,
        depthWrite: false,
        fragmentShader: FRAGMENT,
        side: DoubleSide,
        toneMapped: false,
        transparent: true,
        uniforms: {
          uFade: { value: 1 },
          uHead: { value: 0 },
          uTail: { value: 0.3 },
          uViewport: { value: new Vector2(1, 1) },
        },
        vertexShader: VERTEX,
      }),
    };
  }, [origin, returning, turns]);
  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  useFrame((_, delta) => {
    elapsed.current += delta;
    const progress = Math.min(1, elapsed.current / durationSeconds);
    // Falling speeds up the whole way down; coming back it leaves fast.
    const head = returning ? 1 - (1 - progress) ** 2.2 : progress ** 1.7;
    material.uniforms.uHead!.value = head * 1.02;
    material.uniforms.uTail!.value = 0.16 + 0.24 * Math.sin(progress * Math.PI);
    material.uniforms.uFade!.value = 1 - Math.max(0, progress - 0.9) / 0.1;
    (material.uniforms.uViewport!.value as Vector2).set(size.width, size.height);
  });

  return (
    <mesh
      frustumCulled={false}
      geometry={geometry}
      material={material}
      name={returning ? 'restore-streak' : 'infall-streak'}
      raycast={() => null}
    />
  );
}
