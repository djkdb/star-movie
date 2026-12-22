import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  AdditiveBlending,
  Color,
  DoubleSide,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';

import { NOISE_GLSL } from './noiseGlsl';
import { useVisibleElapsedSeconds } from './VisibilityClock';

const VERTEX = /* glsl */ `
  varying vec2 vPlane;
  void main() {
    vPlane = position.xy;
    vec4 world = modelMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/**
 * A barred spiral seen as light: two dominant arms with ragged spurs, dust on
 * their inner edges, pink nurseries strung along them, and a warm old bulge.
 */
const DISC_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uSeed;
  uniform vec3 uArm;
  uniform float uGain;
  varying vec2 vPlane;
  ${NOISE_GLSL}

  // One star per cell at most, never drawn smaller than a pixel.
  float specks(vec2 p, float cells, float threshold) {
    vec2 q = p * cells;
    vec2 cell = floor(q);
    vec3 h = hash33(vec3(cell, uSeed * 40.0 + cells)) * 0.5 + 0.5;
    float size = max(0.12, length(fwidth(q)) * 0.7);
    float d = length(fract(q) - 0.2 - h.xy * 0.6);
    return step(threshold, h.z) * smoothstep(size, 0.0, d) * min(1.0, 0.0144 / (size * size) + 0.1);
  }

  void main() {
    float r = length(vPlane);
    if (r > 1.0) discard;
    float ang = atan(vPlane.y, vPlane.x);

    // The pattern turns as one body; the ground detail shears a little within
    // it, slow enough that it never winds the arms shut.
    float turn = uTime * 0.018;
    float wind = log(max(r, 0.03)) * 3.4;
    float a = ang + turn;
    vec2 rot = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * vPlane;
    vec3 grain = vec3(rot * 3.2, uSeed * 9.0);
    float rough = fbm(grain + vec3(gnoise(grain), gnoise(grain + 4.0), 0.0) * 0.8, 5.0);
    float phase = 2.0 * a + wind * 2.0 * 0.62 + rough * 1.5;
    float arm = pow(0.5 + 0.5 * cos(phase), 2.4);
    float spur = pow(0.5 + 0.5 * cos(phase * 2.0 + 1.9 + rough * 2.0), 4.0) * 0.32;
    float lane = pow(0.5 + 0.5 * cos(phase + 0.95), 5.0);

    float fade = exp(-r * 2.8) * smoothstep(1.0, 0.6, r + rough * 0.18);
    float disc = fade * (0.16 + 1.5 * (arm + spur)) * smoothstep(0.03, 0.2, r);
    float clump = clamp(0.62 + rough * 1.5, 0.12, 1.7);
    float dust = lane * smoothstep(0.06, 0.2, r) * (0.55 + 0.45 * ridged(grain * 1.9, 4.0));

    vec3 young = mix(uArm, vec3(0.72, 0.84, 1.0), 0.45);
    vec3 old = vec3(1.0, 0.78, 0.5);
    vec3 colour = mix(old, young, smoothstep(0.08, 0.42, r)) * disc * clump * 2.1;
    colour *= 1.0 - clamp(dust, 0.0, 1.0) * vec3(0.62, 0.74, 0.86);

    // Nurseries only light up inside the arms.
    float nursery = smoothstep(0.34, 0.62, gnoise(vec3(rot * 11.0, uSeed * 21.0))) * arm;
    colour += vec3(1.0, 0.32, 0.52) * nursery * fade * 1.5;

    float crowd = (arm * 0.8 + 0.2) * smoothstep(1.0, 0.7, r);
    colour += mix(young, vec3(1.0), 0.5) * specks(rot, 46.0, 0.72) * crowd * 0.42;
    colour += vec3(1.0, 0.95, 0.88) * specks(rot + 3.7, 23.0, 0.86) * crowd * 0.8;

    float bar = exp(-pow(length(vec2(dot(rot, vec2(0.8, 0.6)) * 0.55, dot(rot, vec2(-0.6, 0.8)))) / 0.075, 1.25));
    colour += old * bar * 0.8 + vec3(1.0, 0.94, 0.82) * exp(-r * r / 0.0009) * 0.9;

    gl_FragColor = vec4(colour * uGain, 1.0);
    #include <colorspace_fragment>
  }
`;

const BULGE_VERTEX = /* glsl */ `
  varying vec2 vPlane;
  void main() {
    vPlane = position.xy;
    // Always faces the viewer: a bulge is round from every side, which is what
    // keeps an edge-on galaxy from disappearing into a line.
    vec4 centre = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    float size = length(modelMatrix[0].xyz);
    centre.xy += position.xy * size;
    gl_Position = projectionMatrix * centre;
  }
`;

const BULGE_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform vec3 uArm;
  uniform float uGain;
  varying vec2 vPlane;
  void main() {
    float r = length(vPlane);
    float edge = smoothstep(1.0, 0.35, r);
    vec3 colour = vec3(1.0, 0.8, 0.54) * exp(-r * 9.0) * 0.85;
    colour += uArm * exp(-r * 3.6) * 0.11;
    gl_FragColor = vec4(colour * edge * uGain, 1.0);
    #include <colorspace_fragment>
  }
`;

let plane: PlaneGeometry | null = null;
function unitPlane(): PlaneGeometry {
  plane ??= new PlaneGeometry(2, 2);
  return plane;
}

export interface GalaxyDiscProps {
  color: string;
  position: readonly [number, number, number];
  /** Radius of the visible disc in world units. */
  radius: number;
  tilt: readonly [number, number, number];
  seed: number;
  gain?: number;
  /** Backdrop galaxies draw before the black hole so its shadow covers them. */
  renderOrder?: number;
  name?: string;
}

/** A spiral galaxy: two transparent draws, no simulation, any size. */
export function GalaxyDisc({
  color,
  position,
  radius,
  tilt,
  seed,
  gain = 1,
  renderOrder = 0,
  name = 'galaxy-disc',
}: GalaxyDiscProps) {
  const elapsed = useVisibleElapsedSeconds();
  const materials = useMemo(() => {
    const shared = {
      uArm: { value: new Color(color) },
      uGain: { value: gain },
      uSeed: { value: seed },
      uTime: { value: 0 },
    };
    const common = {
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
      transparent: true,
      uniforms: shared,
    };
    return {
      disc: new ShaderMaterial({ ...common, fragmentShader: DISC_FRAGMENT, vertexShader: VERTEX }),
      bulge: new ShaderMaterial({
        ...common,
        fragmentShader: BULGE_FRAGMENT,
        vertexShader: BULGE_VERTEX,
      }),
    };
  }, [color, gain, seed]);
  useEffect(() => () => {
    materials.disc.dispose();
    materials.bulge.dispose();
  }, [materials]);
  useFrame(() => {
    materials.disc.uniforms.uTime!.value = elapsed.current;
  });

  return (
    <group name={name} position={[...position]} rotation={[...tilt]}>
      <mesh
        geometry={unitPlane()}
        material={materials.disc}
        raycast={() => null}
        renderOrder={renderOrder}
        scale={radius}
      />
      <mesh
        geometry={unitPlane()}
        material={materials.bulge}
        raycast={() => null}
        renderOrder={renderOrder}
        scale={radius * 0.6}
      />
    </group>
  );
}
