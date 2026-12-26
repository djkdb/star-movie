import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, type MutableRefObject } from 'react';
import {
  AdditiveBlending,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
} from 'three';

import {
  CONSTELLATION_HOVER_OPACITY,
  CONSTELLATION_IDLE_OPACITY,
  type LinePoint,
} from './constellationRendererModel';
import { NOISE_GLSL } from './noiseGlsl';

/** Half-width of the stream in world units; the strands wander inside it. */
const STREAM_HALF_WIDTH = 2.3;
/** Bounds in CSS pixels, so it neither thins to a hair nor floods the screen. */
const STREAM_MIN_PX = 13;
const STREAM_MAX_PX = 74;
/** Seconds for one surge to run the whole figure and rest before the next. */
const SURGE_PERIOD_SECONDS = 7.5;
/** How fast light covers a new constellation, in world units a second. */
const IGNITION_SPEED = 26;
const IGNITION_MIN_SECONDS = 1.6;
const IGNITION_MAX_SECONDS = 4.2;

const VERTEX = /* glsl */ `
  attribute vec3 aFrom;
  attribute vec3 aTo;
  attribute vec3 aFromHue;
  attribute vec3 aToHue;
  // Distance already travelled at the start of this segment, and its length.
  attribute vec2 aSpan;
  uniform vec2 uViewport;
  uniform float uPixelsPerUnit;
  varying float vAcross;
  varying float vAlong;
  varying float vHalfWidth;
  varying vec2 vSpan;
  varying vec3 vFromHue;
  varying vec3 vToHue;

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
    float depth = -(side < 0.5 ? start.z : end.z);
    float pixels = clamp(${STREAM_HALF_WIDTH.toFixed(2)} * uPixelsPerUnit / max(depth, 0.2), ${STREAM_MIN_PX.toFixed(1)}, ${STREAM_MAX_PX.toFixed(1)});
    clip.xy += normal * position.y * 2.0 * pixels * 2.0 / uViewport * clip.w;
    gl_Position = a.z > near && b.z > near ? vec4(0.0, 0.0, 2.0, 1.0) : clip;
    vAcross = position.y * 2.0;
    vAlong = aSpan.y * mix(from, to, side);
    vHalfWidth = pixels;
    vSpan = aSpan;
    vFromHue = aFromHue;
    vToHue = aToHue;
  }
`;

const FRAGMENT = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uTotal;
  uniform float uPhase;
  uniform float uLift;
  /** How much of the figure has been lit so far, in world units. */
  uniform float uLit;
  varying float vAcross;
  varying float vAlong;
  varying float vHalfWidth;
  varying vec2 vSpan;
  varying vec3 vFromHue;
  varying vec3 vToHue;
  ${NOISE_GLSL}

  void main() {
    float t = clamp(vAlong / max(vSpan.y, 0.001), 0.0, 1.0);
    float at = vSpan.x + vAlong;
    if (at > uLit) discard;
    // Everything gathers to a point at each star and has room between them.
    float room = pow(max(4.0 * t * (1.0 - t), 0.0), 0.62);
    float seed = uPhase * 31.0 + vSpan.x * 0.37;
    float v = vAcross;

    // Out of one star in its colour, into the next in that one's, and the
    // figure's own colour where they meet.
    vec3 hue = mix(mix(vFromHue, uColor, smoothstep(0.0, 0.5, t)), vToHue, smoothstep(0.5, 1.0, t));

    // Strands of light, winding round each other as they drift.
    float bow = gnoise(vec3(t * 1.4, seed, uTime * 0.05)) * 0.42;
    vec3 light = vec3(0.0);
    float pixel = 1.0 / max(vHalfWidth, 1.0);
    for (int i = 0; i < 4; i++) {
      float n = float(i);
      float swing = sin(at * (0.42 + n * 0.085) - uTime * (0.5 + n * 0.13) + n * 1.9 + seed);
      float fray = gnoise(vec3(at * 0.32 - uTime * 0.22, n * 7.3 + seed, uTime * 0.09));
      float path = (bow + swing * (0.17 + n * 0.055) + fray * 0.34) * room;
      float away = abs(v - path);
      float thin = max(0.018 + 0.012 * n, pixel * 0.85);
      float strand = exp(-pow(away / thin, 2.0)) * min(1.0, 0.03 / thin + 0.45);
      float halo = exp(-away * 9.0) * 0.11;
      // Each brightens and fades along its length, never all at once.
      float beat = 0.42 + 0.58 * smoothstep(-0.35, 0.6, gnoise(vec3(at * 0.23 - uTime * 0.55, n * 3.1, seed)));
      light += mix(hue, vec3(1.0), 0.42 - n * 0.09) * (strand * (1.0 - n * 0.17) + halo) * beat;
    }

    // The gas they run through.
    float mist = exp(-pow((v - bow * room) / (0.12 + 0.34 * room), 2.0));
    mist *= 0.5 + 0.85 * fbm(vec3(at * 0.21 - uTime * 0.12, v * 1.5, seed), 3.0);
    light += hue * max(mist, 0.0) * 0.24 * (0.35 + 0.65 * room);

    // Stardust carried along, each mote at its own pace.
    for (int i = 0; i < 2; i++) {
      float n = float(i);
      float lanes = 7.0 + n * 5.0;
      float lane = floor((v * 0.5 + 0.5) * lanes);
      float pace = 1.1 + 1.6 * fract(sin(lane * 12.9 + n * 78.2) * 43758.5);
      float x = at * (0.55 + n * 0.45) - uTime * pace * 0.42 + lane * 3.7;
      vec3 pick = hash33(vec3(floor(x), lane, n * 5.0 + 1.0)) * 0.5 + 0.5;
      float cell = 1.0 / (0.55 + n * 0.45);
      vec2 d = vec2((fract(x) - 0.2 - pick.x * 0.6) * cell * vHalfWidth / ${STREAM_HALF_WIDTH.toFixed(2)},
        (fract((v * 0.5 + 0.5) * lanes) - 0.2 - pick.y * 0.6) / lanes * 2.0 * vHalfWidth);
      float size = 0.42 + 0.75 * pow(pick.z, 4.0);
      float mote = exp(-dot(d, d) / (size * size));
      float lit = step(0.42, pick.z) * (1.0 - smoothstep(0.55, 1.0, abs(v) / max(room, 0.05)));
      light += mix(hue, vec3(1.0), 0.45) * mote * lit * (0.62 + 0.38 * sin(uTime * 2.4 + pick.x * 40.0)) * 1.7;
    }

    // A surge runs the figure from its first star to its last.
    float head = fract(uTime / ${SURGE_PERIOD_SECONDS.toFixed(1)} + uPhase) * (uTotal + 16.0);
    float behind = head - at;
    float surge = behind > 0.0 ? exp(-behind / 4.6) : exp(behind / 0.5);
    // The one that lights it for the first time is brighter still.
    float frontier = uLit - at;
    float ignition = exp(-max(frontier, 0.0) / 3.2) * 2.6 * (1.0 - smoothstep(uTotal, uTotal + 12.0, uLit));
    float spine = exp(-pow((v - bow * room) / max(0.07 + 0.1 * room, pixel * 1.6), 2.0));
    float power = mix(${CONSTELLATION_IDLE_OPACITY.toFixed(2)}, ${CONSTELLATION_HOVER_OPACITY.toFixed(2)}, uLift);
    light *= power * (1.45 + 2.0 * surge + 1.6 * ignition);
    light += mix(hue, vec3(1.0), 0.72) * spine * (surge * 1.05 + ignition);

    // Where it leaves and meets a star it flares, as if drawn from it.
    float ends = min(vAlong, vSpan.y - vAlong);
    light += hue * exp(-ends * 0.95) * exp(-v * v * 9.0) * 0.6 * power;

    light *= 1.0 - smoothstep(0.62, 1.0, abs(v));
    if (max(light.r, max(light.g, light.b)) < 0.002) discard;
    gl_FragColor = vec4(light, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface ConstellationLightHandle {
  setPoints(points: readonly LinePoint[]): void;
}

export interface ConstellationLightProps {
  color: string;
  /** One colour per star, in order: what the stream is made of at each end. */
  starColors: readonly string[];
  /** 0..1, so several constellations never surge in step. */
  phase: number;
  hovered: boolean;
  elapsed: MutableRefObject<number>;
  reducedMotion: boolean;
  handle: MutableRefObject<ConstellationLightHandle | null>;
  /**
   * When the light set out, on the same clock as `elapsed`; null for a figure
   * that has been up there all along.
   */
  litSince: number | null;
  /** Segments that were lit before that; the light picks up where they end. */
  litSegments?: number;
  /** In a chronicle, its clock and the moment the figure is complete. */
  cue?: { clock: MutableRefObject<number>; at: number } | null;
}

/**
 * What holds a constellation together: not a line ruled between dots but a
 * river of light, a few strands winding around each other with stardust in the
 * current. Pure decoration; picking stays with the line beneath.
 */
export function ConstellationLight({
  color,
  starColors,
  phase,
  hovered,
  elapsed,
  reducedMotion,
  handle,
  litSince,
  litSegments = 0,
  cue = null,
}: ConstellationLightProps) {
  const size = useThree((state) => state.size);
  const segments = Math.max(starColors.length - 1, 0);
  const hues = starColors.join();
  const stream = useMemo(() => {
    const quad = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.getAttribute('position'));
    const from = new InstancedBufferAttribute(new Float32Array(segments * 3), 3);
    const to = new InstancedBufferAttribute(new Float32Array(segments * 3), 3);
    const span = new InstancedBufferAttribute(new Float32Array(segments * 2), 2);
    for (const attribute of [from, to, span]) attribute.setUsage(DynamicDrawUsage);
    const fromHue = new Float32Array(segments * 3);
    const toHue = new Float32Array(segments * 3);
    const palette = hues.split(',').map((hue) => new Color(hue));
    for (let index = 0; index < segments; index += 1) {
      palette[index]!.toArray(fromHue, index * 3);
      palette[index + 1]!.toArray(toHue, index * 3);
    }
    geometry.setAttribute('aFrom', from);
    geometry.setAttribute('aTo', to);
    geometry.setAttribute('aSpan', span);
    geometry.setAttribute('aFromHue', new InstancedBufferAttribute(fromHue, 3));
    geometry.setAttribute('aToHue', new InstancedBufferAttribute(toHue, 3));
    geometry.instanceCount = segments;

    const material = new ShaderMaterial({
      blending: AdditiveBlending,
      depthWrite: false,
      fragmentShader: FRAGMENT,
      toneMapped: false,
      transparent: true,
      uniforms: {
        uColor: { value: new Color() },
        uLift: { value: 0 },
        uLit: { value: 1e6 },
        uPhase: { value: 0 },
        uPixelsPerUnit: { value: 1 },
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

    const reachOf = (count: number) => (count <= 0
      ? 0
      : span.getX(Math.min(count, segments) - 1) + span.getY(Math.min(count, segments) - 1));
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
    return { geometry, material, mesh, reachOf, setPoints };
  }, [hues, segments]);

  useEffect(() => {
    handle.current = { setPoints: stream.setPoints };
    return () => {
      handle.current = null;
      stream.geometry.dispose();
      stream.material.dispose();
    };
  }, [handle, stream]);

  useFrame(({ camera }, delta) => {
    const { uniforms } = stream.material;
    (uniforms.uColor!.value as Color).set(color);
    uniforms.uPhase!.value = phase;
    // Held where no surge is on the figure, so stillness still looks finished.
    uniforms.uTime!.value = reducedMotion ? -phase * SURGE_PERIOD_SECONDS - 0.001 : elapsed.current;
    (uniforms.uViewport!.value as Vector2).set(size.width, size.height);
    uniforms.uPixelsPerUnit!.value = camera instanceof PerspectiveCamera
      ? size.height / (2 * Math.tan((camera.fov * Math.PI) / 360))
      : size.height;

    const total = uniforms.uTotal!.value as number;
    const already = segments === 0 ? 0 : stream.reachOf(litSegments);
    const seconds = Math.min(
      IGNITION_MAX_SECONDS,
      Math.max(IGNITION_MIN_SECONDS, (total - already) / IGNITION_SPEED),
    );
    // Runs on past the last star, so the brightness of arriving drains away.
    const since = cue !== null ? cue.clock.current - cue.at
      : litSince === null ? null : elapsed.current - litSince;
    uniforms.uLit!.value = since === null || reducedMotion
      ? 1e6
      : already + (since / seconds) * (total - already + 4);

    const target = hovered ? 1 : 0;
    const lift = uniforms.uLift!.value as number;
    uniforms.uLift!.value = reducedMotion
      ? target
      : lift + (target - lift) * (1 - Math.exp(-7 * delta));
  });

  return <primitive object={stream.mesh} />;
}
