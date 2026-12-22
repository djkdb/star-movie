import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, type MutableRefObject } from 'react';
import {
  AdditiveBlending,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
} from 'three';

import {
  CONSTELLATION_HOVER_OPACITY,
  CONSTELLATION_IDLE_OPACITY,
  type LinePoint,
} from './constellationRendererModel';

/** Half-width of the drawn ribbon, glow included, in CSS pixels. */
const RIBBON_HALF_WIDTH_PX = 9;
/** Seconds for one pulse to run the whole figure and rest before the next. */
const PULSE_PERIOD_SECONDS = 8.5;

const VERTEX = /* glsl */ `
  attribute vec3 aFrom;
  attribute vec3 aTo;
  // Distance already travelled at the start of this segment, and its length.
  attribute vec2 aSpan;
  uniform vec2 uViewport;
  uniform float uHalfWidth;
  varying float vAcross;
  varying float vAlong;
  varying vec2 vSpan;

  void main() {
    vec4 a = modelViewMatrix * vec4(aFrom, 1.0);
    vec4 b = modelViewMatrix * vec4(aTo, 1.0);
    // Cut the segment at the near plane, or an end behind the camera flips it.
    float near = -0.2;
    float from = 0.0;
    float to = 1.0;
    if (a.z > near && b.z <= near) from = (near - a.z) / (b.z - a.z);
    if (b.z > near && a.z <= near) to = (near - a.z) / (b.z - a.z);
    vec4 start = mix(a, b, from);
    vec4 end = mix(a, b, to);
    vec4 clipA = projectionMatrix * start;
    vec4 clipB = projectionMatrix * end;
    vec2 screen = (clipB.xy / clipB.w - clipA.xy / clipA.w) * uViewport;
    vec2 dir = screen / max(length(screen), 0.0001);
    vec2 normal = vec2(-dir.y, dir.x);

    float side = position.x + 0.5;
    vec4 clip = side < 0.5 ? clipA : clipB;
    clip.xy += normal * position.y * 2.0 * uHalfWidth * 2.0 / uViewport * clip.w;
    gl_Position = a.z > near && b.z > near ? vec4(0.0, 0.0, 2.0, 1.0) : clip;
    vAcross = position.y * 2.0;
    vAlong = aSpan.y * mix(from, to, side);
    vSpan = aSpan;
  }
`;

const FRAGMENT = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uTotal;
  uniform float uPhase;
  uniform float uLift;
  varying float vAcross;
  varying float vAlong;
  varying vec2 vSpan;

  void main() {
    // Lines on a star chart stop short of the stars they join.
    float gap = min(1.6, vSpan.y * 0.18);
    float ends = min(vAlong, vSpan.y - vAlong);
    float open = smoothstep(gap * 0.35, gap * 1.6, ends);

    float v = vAcross * vAcross;
    float core = exp(-v * 70.0);
    float glow = exp(-v * 7.0) * (1.0 - v);

    // A mote of light walks the figure from its first star to its last.
    float run = uTotal + 14.0;
    float head = fract(uTime / ${PULSE_PERIOD_SECONDS.toFixed(1)} + uPhase) * run;
    float behind = head - (vSpan.x + vAlong);
    float pulse = behind > 0.0 ? exp(-behind / 3.6) : exp(behind / 0.35);

    float idle = 0.72 * mix(${CONSTELLATION_IDLE_OPACITY.toFixed(2)}, ${CONSTELLATION_HOVER_OPACITY.toFixed(2)}, uLift);
    vec3 light = uColor * (core * idle * 1.5 + glow * idle * 0.24) * open;
    light += mix(uColor, vec3(1.0), 0.6) * pulse * (core * 1.7 + glow * 0.42) * open;
    if (max(light.r, max(light.g, light.b)) < 0.002) discard;
    gl_FragColor = vec4(light, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface ConstellationLightHandle {
  setPoints(points: readonly LinePoint[]): void;
}

/**
 * The light of one constellation: a fine thread between its stars with a pulse
 * travelling along it. Pure decoration; picking stays with the line beneath.
 */
export function ConstellationLight({
  color,
  segments,
  phase,
  hovered,
  elapsed,
  reducedMotion,
  handle,
}: {
  color: string;
  segments: number;
  /** 0..1, so several constellations never pulse in step. */
  phase: number;
  hovered: boolean;
  elapsed: MutableRefObject<number>;
  reducedMotion: boolean;
  handle: MutableRefObject<ConstellationLightHandle | null>;
}) {
  const size = useThree((state) => state.size);
  const ribbon = useMemo(() => {
    const quad = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    const from = new InstancedBufferAttribute(new Float32Array(segments * 3), 3);
    const to = new InstancedBufferAttribute(new Float32Array(segments * 3), 3);
    const span = new InstancedBufferAttribute(new Float32Array(segments * 2), 2);
    for (const attribute of [from, to, span]) attribute.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aFrom', from);
    geometry.setAttribute('aTo', to);
    geometry.setAttribute('aSpan', span);
    geometry.instanceCount = segments;

    const material = new ShaderMaterial({
      blending: AdditiveBlending,
      depthWrite: false,
      fragmentShader: FRAGMENT,
      toneMapped: false,
      transparent: true,
      uniforms: {
        uColor: { value: new Color() },
        uHalfWidth: { value: RIBBON_HALF_WIDTH_PX },
        uLift: { value: 0 },
        uPhase: { value: 0 },
        uTime: { value: 0 },
        uTotal: { value: 1 },
        uViewport: { value: new Vector2(1, 1) },
      },
      vertexShader: VERTEX,
    });
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.name = 'constellation-light';
    mesh.raycast = () => undefined;

    const setPoints = (points: readonly LinePoint[]) => {
      let travelled = 0;
      for (let index = 0; index < segments; index += 1) {
        const a = points[index];
        const b = points[index + 1];
        if (a === undefined || b === undefined) break;
        from.setXYZ(index, a[0], a[1], a[2]);
        to.setXYZ(index, b[0], b[1], b[2]);
        const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        span.setXY(index, travelled, length);
        travelled += length;
      }
      from.needsUpdate = true;
      to.needsUpdate = true;
      span.needsUpdate = true;
      material.uniforms.uTotal!.value = Math.max(travelled, 0.001);
    };
    return { geometry, material, mesh, setPoints };
  }, [segments]);

  useEffect(() => {
    handle.current = { setPoints: ribbon.setPoints };
    return () => {
      handle.current = null;
      ribbon.geometry.dispose();
      ribbon.material.dispose();
    };
  }, [handle, ribbon]);

  useFrame((_, delta) => {
    const { uniforms } = ribbon.material;
    (uniforms.uColor!.value as Color).set(color);
    uniforms.uPhase!.value = phase;
    // Held where no pulse is on the figure, so stillness still looks finished.
    uniforms.uTime!.value = reducedMotion ? -phase * PULSE_PERIOD_SECONDS - 0.001 : elapsed.current;
    (uniforms.uViewport!.value as Vector2).set(size.width, size.height);
    const target = hovered ? 1 : 0;
    const lift = uniforms.uLift!.value as number;
    uniforms.uLift!.value = reducedMotion
      ? target
      : lift + (target - lift) * (1 - Math.exp(-7 * delta));
  });

  return <primitive object={ribbon.mesh} />;
}
