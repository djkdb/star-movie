import { Html } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import {
  AdditiveBlending,
  Color,
  DoubleSide,
  Vector3,
  type Group,
  type ShaderMaterial,
} from 'three';

import type { ArchivedStar, QualityLevel } from '../domain/models';
import type { StarDragPayload } from './starVisualModel';
import {
  BLACKHOLE_DISTORTION_MAX_STRENGTH,
  BLACKHOLE_DISTORTION_RADIUS,
  BLACKHOLE_POSITION,
  EMBER_ORBIT_MAX_RADIUS,
  getArchivedEmberOrbit,
  getBlackholeMassScale,
  isBlackholeDropHit,
  isValidBlackholeDragPayload,
} from './blackholeModel';
import { GENRE_FIREWORK_COLORS } from './particleManagerModel';
import { SKY_LOOKUP_GLSL } from './skyShaders';
import { getStarHaloTexture } from './starSpriteTextures';
import { useVisibleElapsedSeconds } from './VisibilityClock';

/**
 * Half-size of the billboarded quad the black hole is raymarched through. The
 * quad only needs to cover the lensed footprint; it is scaled with the hole's
 * mass so a heavier hole still fits.
 */
const BLACKHOLE_RAYMARCH_HALF = 14;

/** Raymarch step budget per quality tier; degrades with the FPS controller. */
const RAYMARCH_STEPS_BY_QUALITY: Readonly<Record<QualityLevel, number>> = {
  full: 120,
  reducedBackground: 88,
  minimumParticles: 60,
  reducedBloom: 48,
};

export const BLACKHOLE_VERTEX_SHADER = `
  varying vec3 vWorldPos;
  void main() {
    vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * A true raymarched "Gargantua" black hole. For every fragment a view ray is
 * bent by the hole's gravity as it steps through the influence sphere: rays
 * that fall past the horizon are the pure-black shadow (opaque, so it occludes
 * the sky), rays that graze it draw the bright photon ring, and rays that cross
 * the equatorial accretion plane pick up its Doppler-beamed, blackbody-colored,
 * turbulent light — including the far side of the disk lensed up and over the
 * shadow. Everything else stays transparent so the hole composites into the
 * existing star sky. The disk lives in the world horizontal plane, so orbiting
 * the camera reveals its real 3D structure rather than a fixed billboard.
 */
export const BLACKHOLE_RAYMARCH_FRAGMENT_SHADER = `
  precision highp float;
  varying vec3 vWorldPos;
  uniform float uTime;
  uniform float uArousal;
  uniform vec3 uCameraPos;
  uniform vec3 uCenter;
  uniform float uScale;
  uniform int uSteps;
  uniform vec3 uDiskX;
  uniform vec3 uDiskN;
  uniform vec3 uDiskZ;
  uniform float uGain;

  float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p); vec2 f = fract(p);
    float a = hash(i), b = hash(i + vec2(1.0, 0.0)),
          c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float fbm(vec2 p){
    float v = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++){ v += a * noise(p); p *= 2.02; a *= 0.5; }
    return v;
  }

  // Fiery accretion ramp: white-hot inner rim -> gold -> orange -> deep ember.
  vec3 diskRamp(float x){
    vec3 white  = vec3(1.2, 1.08, 0.78);
    vec3 gold   = vec3(1.05, 0.55, 0.05);
    vec3 orange = vec3(0.92, 0.27, 0.015);
    vec3 deep   = vec3(0.42, 0.1, 0.012);
    vec3 c = mix(white, gold, smoothstep(0.0, 0.14, x));
    c = mix(c, orange, smoothstep(0.12, 0.42, x));
    return mix(c, deep, smoothstep(0.5, 0.95, x));
  }

  #ifdef LENSED_SKY
  ${SKY_LOOKUP_GLSL}
  // The real background stars are points and cannot be bent, so the few seen
  // through the lens are drawn here instead, in the direction light came from.
  vec3 starsAt(vec3 d){
    vec3 a = abs(d);
    vec2 face = a.x > a.y && a.x > a.z ? d.yz / a.x : (a.y > a.z ? d.xz / a.y : d.xy / a.z);
    vec2 q = face * 46.0;
    vec2 cell = floor(q);
    float pick = hash(cell + 3.1);
    vec2 at = vec2(hash(cell + 7.3), hash(cell + 1.9)) * 0.6 + 0.2;
    float d2 = length(fract(q) - at);
    float glow = smoothstep(0.17, 0.0, d2);
    vec3 tint = mix(vec3(1.0, 0.86, 0.7), vec3(0.72, 0.82, 1.0), hash(cell + 5.5));
    return tint * glow * glow * step(0.7, pick) * (0.25 + 1.0 * hash(cell + 9.9));
  }
  #endif

  // Express a point in the disk's frame: x/z span the disk plane, y is the
  // distance along its normal.
  vec3 toDisk(vec3 p){
    return vec3(dot(p, uDiskX), dot(p, uDiskN), dot(p, uDiskZ));
  }

  void main(){
    float sc = max(uScale, 0.001);
    float RS    = 1.15 * sc;
    float DIN   = 1.6 * sc;
    float DOUT  = 9.6 * sc;
    float RINF  = 11.0 * sc;
    float LENS  = 0.34 / sc;
    float RINGB = 1.9 * sc;
    float RINGW = 0.1 * sc;
    float STEP  = 2.3 * RINF / float(max(uSteps, 24));

    vec3 ro = uCameraPos - uCenter;
    vec3 rd0 = normalize(vWorldPos - uCameraPos);
    vec3 rd = rd0;

    float b = dot(ro, rd);
    float c = dot(ro, ro) - RINF * RINF;
    float disc = b * b - c;
    if (disc < 0.0) discard;
    vec3 posv = ro + rd * max(-b - sqrt(disc), 0.0);
    // Per-pixel start jitter dithers away the step-quantization banding.
    posv += rd * STEP * (hash(vWorldPos.xy * 13.7) - 0.5);
    float bImpact = length(ro - dot(ro, rd0) * rd0);

    vec3 col = vec3(0.0);
    float alpha = 0.0;
    float captured = 0.0;
    float hits = 0.0;
    vec3 tPos = toDisk(posv);

    for (int i = 0; i < 240; i++){
      // Once the disk is opaque nothing behind it can show.
      if (i >= uSteps || alpha > 0.995) break;
      float r = length(posv);
      if (r < RS){ captured = 1.0; break; }
      if (r > RINF + STEP) break;

      vec3 toC = -posv / r;
      // Weak-field 1/r^2 bending plus a strong-field 1/r^3 boost near the
      // photon sphere, which pulls the lensed far-disk arch in tight against
      // the ring instead of leaving a dark gap.
      float bend = (RS * RS) / (r * r) * (1.0 + 1.15 * RS / r) * STEP * LENS;
      rd = normalize(rd + toC * bend);
      posv += rd * STEP;

      vec3 tPrev = tPos;
      tPos = toDisk(posv);

      // Volumetric glowing gas around the disk plane: thin hot slab flaring
      // outward, integrated every step so the disk reads as thick fire, and
      // edge-on paths glow the brightest like the reference.
      {
        float hr2 = length(tPos.xz);
        float nR2 = clamp((hr2 - DIN) / (DOUT - DIN), 0.0, 1.0);
        float thick = (0.11 + 0.62 * nR2) * sc;
        // Most steps are nowhere near the slab, and its falloff is the costly
        // part of the march; 2.6 thicknesses out it is already below one part
        // in eight hundred.
        if (hr2 > DIN * 0.92 && hr2 < DOUT && abs(tPos.y) < thick * 2.6){
          float dens = exp(-pow(tPos.y / thick, 2.0));
          float prof = (1.0 - smoothstep(0.5, 1.0, nR2)) * smoothstep(0.0, 0.05, nR2);
          float em = dens * prof * (2.4 - 1.5 * nR2) * 0.055 * (STEP / sc);
          // Keep the shadow pitch-black: no gas glow on rays bound for it.
          em *= smoothstep(RINGB * 0.9, RINGB * 1.5, bImpact);
          float rem2 = 1.0 - alpha;
          col += diskRamp(pow(nR2, 0.5)) * em * rem2 * (1.0 + uArousal * 0.4);
          alpha += rem2 * em * 0.55;
        }
      }

      if (tPrev.y * tPos.y < 0.0 && hits < 3.0){
        float t = -tPrev.y / (tPos.y - tPrev.y);
        vec3 hit = mix(tPrev, tPos, t);
        float hr = length(hit.xz);
        if (hr > DIN && hr < DOUT){
          hits += 1.0;
          float ang = atan(hit.z, hit.x);
          float nR = (hr - DIN) / (DOUT - DIN);

          // Fine concentric streaks smeared by differential rotation.
          float phase = uTime * -0.9 / pow(hr / sc, 1.5);
          float streak = fbm(vec2(ang * 2.4 + phase * 6.2831, (hr / sc) * 5.0));
          float tex = 0.22 + 1.35 * streak;

          vec3 vel = normalize(vec3(-sin(ang), 0.0, cos(ang)));
          float beta = 0.4 * inversesqrt(hr / DIN);
          float dopp = pow(1.0 / (1.0 - beta * dot(vel, toDisk(rd))), 3.0);

          float inEdge = smoothstep(-0.04, 0.16, nR);
          float outEdge = 1.0 - smoothstep(0.62, 1.0, nR);
          float rim = 1.0 + 3.2 * smoothstep(0.2, 0.0, nR);
          float bright = tex * rim * inEdge * outEdge * clamp(dopp, 0.3, 3.6);
          bright *= (1.45 - 0.85 * nR) + uArousal * 0.9;

          float rem = 1.0 - alpha;
          col += diskRamp(pow(nR, 0.62)) * bright * rem;
          alpha += rem * clamp(bright * 0.6, 0.0, 1.0) * inEdge * outEdge;
        }
      }
    }

    // No painted photon ring: the blazing rim around the shadow is simply the
    // lensed image of the disk's inner edge, so it can never detach.

    // Soft warm halo just outside the ring so the structure blooms.
    float halo = exp(-pow(max(bImpact - RINGB, 0.0) / (3.2 * sc), 1.5));
    halo *= smoothstep(RINGB - 0.5 * sc, RINGB + 0.6 * sc, bImpact);
    // Nothing glows in front of the horizon; without this the shadow greys.
    halo *= 1.0 - captured;
    col += vec3(1.0, 0.6, 0.22) * halo * 0.07;
    alpha = max(alpha, halo * 0.12);

    float outA = captured > 0.5 ? 1.0 : clamp(alpha, 0.0, 1.0);
    // Hue-preserving tone map: plain per-channel exposure pushed the saturated
    // orange toward flat yellow-white. Map luminance and rescale the color so
    // the gradient survives, blending in a little per-channel clip so the
    // white-hot inner rim can still bleach.
    float lum = max(dot(col, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
    vec3 hueKept = col * ((1.0 - exp(-lum * 1.5 * uGain)) / lum);
    vec3 clipped = vec3(1.0) - exp(-col * 1.5 * uGain);
    vec3 mapped = mix(hueKept, clipped, 0.18);
    vec3 shown = pow(mapped, vec3(1.0 / 1.75));
    #ifdef LENSED_SKY
    // Light that got past carries the sky from where it was really headed, so
    // the Milky Way and its stars smear into arcs around the shadow. It stands
    // in for the straight-through sky behind it as the bending takes hold.
    if (captured < 0.5) {
      float swing = length(rd - rd0);
      float strong = smoothstep(0.02, 0.11, swing) * uSkyFade;
      vec3 bent = skyAt(rd) + starsAt(rd) * smoothstep(0.03, 0.12, swing);
      float cover = 1.0 - (1.0 - outA) * (1.0 - strong);
      shown = (shown * outA + bent * (1.0 - outA) * strong) / max(cover, 0.001);
      outA = cover;
    }
    #endif
    if (outA <= 0.003) discard;
    gl_FragColor = vec4(shown, outA);
  }
`;

/** Ember tint per genre: the genre color dimmed toward a warm ember glow. */
function emberColor(genre: string): string {
  const base = new Color(GENRE_FIREWORK_COLORS[genre] ?? '#ffb37a');
  return `#${base.lerp(new Color('#ff8a4a'), 0.35).multiplyScalar(0.85).getHexString()}`;
}

interface ArchivedEmberRingProps {
  archivedWorks: readonly ArchivedStar[];
  reducedMotion: boolean;
  onOpenArchive(): void;
  /** Multiplies orbit radius and ember size — the grand hole needs a wider ring. */
  scale?: number;
}

/**
 * Every archived work is visible as a dim genre-tinted ember circling the
 * accretion disk — the black hole holds your discarded works rather than
 * deleting them. Hovering names the work; clicking opens the archive.
 */
export function ArchivedEmberRing({
  archivedWorks,
  reducedMotion,
  onOpenArchive,
  scale = 1,
}: ArchivedEmberRingProps) {
  const ringRef = useRef<Group>(null);
  const elapsedVisibleSeconds = useVisibleElapsedSeconds();
  const [hoveredWorkId, setHoveredWorkId] = useState<string | null>(null);
  const embers = useMemo(
    () => archivedWorks.map((work) => ({
      work,
      orbit: getArchivedEmberOrbit(work.id),
      color: emberColor(work.genre),
    })),
    [archivedWorks],
  );

  useFrame(() => {
    const ring = ringRef.current;
    if (ring === null) return;
    embers.forEach((ember, index) => {
      const child = ring.children[index];
      if (child === undefined) return;
      const angle = ember.orbit.phaseRadians
        + (reducedMotion ? 0 : elapsedVisibleSeconds.current * ember.orbit.angularSpeedRadiansPerSecond);
      child.position.set(
        Math.cos(angle) * ember.orbit.radius * scale,
        Math.sin(angle) * ember.orbit.radius * 0.36 * scale,
        0.2,
      );
    });
  });

  const hovered = embers.find(({ work }) => work.id === hoveredWorkId);

  return (
    <group name="blackhole-embers" ref={ringRef}>
      {embers.map((ember) => (
        <sprite
          key={ember.work.id}
          name="blackhole-ember"
          scale={[ember.orbit.size * scale, ember.orbit.size * scale, 1]}
          onClick={(event) => {
            event.stopPropagation();
            onOpenArchive();
          }}
          onPointerOut={(event) => {
            event.stopPropagation();
            setHoveredWorkId((current) =>
              current === ember.work.id ? null : current);
          }}
          onPointerOver={(event) => {
            event.stopPropagation();
            setHoveredWorkId(ember.work.id);
          }}
          userData={{ archiveObjectType: 'blackhole-ember', workId: ember.work.id }}
        >
          <spriteMaterial
            blending={AdditiveBlending}
            color={ember.color}
            depthWrite={false}
            map={getStarHaloTexture()}
            opacity={0.85}
            transparent
            toneMapped={false}
          />
        </sprite>
      ))}
      {hovered !== undefined && (
        <Html
          center
          position={[0, (EMBER_ORBIT_MAX_RADIUS * 0.55 + 1.6) * scale, 0.4]}
          style={{ pointerEvents: 'none' }}
          wrapperClass="star-title-label-anchor"
        >
          <span className="star-title-label" role="tooltip">
            {hovered.work.title}
          </span>
        </Html>
      )}
    </group>
  );
}

export interface BlackholeRendererProps {
  activeDragPayload?: StarDragPayload | null;
  archivedWorks?: readonly ArchivedStar[];
  reducedMotion?: boolean;
  qualityLevel?: QualityLevel;
  onDropStar(payload: StarDragPayload): void;
  onOpenArchive(): void;
}

export function BlackholeRenderer({
  activeDragPayload = null,
  archivedWorks = [],
  reducedMotion = false,
  qualityLevel = 'full',
  onDropStar,
  onOpenArchive,
}: BlackholeRendererProps) {
  const billboardRef = useRef<Group>(null);
  const materialRef = useRef<ShaderMaterial>(null);
  const arousalRef = useRef(0);
  const didDropRef = useRef(false);
  const elapsedVisibleSeconds = useVisibleElapsedSeconds();
  const position = useMemo(
    () => [BLACKHOLE_POSITION.x, BLACKHOLE_POSITION.y, BLACKHOLE_POSITION.z] as const,
    [],
  );
  const raymarchUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uArousal: { value: 0 },
      uCameraPos: { value: new Vector3() },
      uCenter: {
        value: new Vector3(
          BLACKHOLE_POSITION.x,
          BLACKHOLE_POSITION.y,
          BLACKHOLE_POSITION.z,
        ),
      },
      uScale: { value: 1 },
      uSteps: { value: RAYMARCH_STEPS_BY_QUALITY.full },
      uDiskX: { value: new Vector3(1, 0, 0) },
      uDiskN: { value: new Vector3(0, 1, 0) },
      uDiskZ: { value: new Vector3(0, 0, 1) },
      uGain: { value: 1 },
    }),
    [],
  );
  // Everything the hole has swallowed adds visible mass.
  const massScale = getBlackholeMassScale(archivedWorks.length);
  const baseSteps = RAYMARCH_STEPS_BY_QUALITY[qualityLevel];
  // Reduced motion signals a device that wants less GPU work; cap the march.
  const raymarchSteps = reducedMotion ? Math.min(baseSteps, 72) : baseSteps;

  const dragActive = isValidBlackholeDragPayload(activeDragPayload);

  useFrame((state, delta) => {
    // Face the camera so the raymarch quad always covers the hole's footprint.
    const billboard = billboardRef.current;
    if (billboard !== null) {
      billboard.quaternion.copy(state.camera.quaternion);
    }
    // The black hole "wakes up" — brightening and pulsing — when a star is
    // brought close, giving it presence beyond a plain delete target.
    const target = dragActive ? 1 : 0;
    const rate = Math.min(1, delta * 3.5);
    arousalRef.current += (target - arousalRef.current) * rate;
    const breathe = reducedMotion ? 0 : 0.04 * Math.sin(elapsedVisibleSeconds.current * 1.3);
    const arousal = arousalRef.current + breathe + (massScale - 1) * 0.5;
    const scale = (1 + arousalRef.current * 0.08 + breathe * 0.5) * massScale;
    if (billboard !== null) billboard.scale.setScalar(scale);
    const material = materialRef.current;
    if (material !== null) {
      // Freezing time under reduced motion stills the disk turbulence.
      material.uniforms.uTime!.value = reducedMotion ? 0 : elapsedVisibleSeconds.current;
      material.uniforms.uArousal!.value = arousal;
      material.uniforms.uScale!.value = scale;
      material.uniforms.uSteps!.value = raymarchSteps;
      (material.uniforms.uCameraPos!.value as Vector3).copy(state.camera.position);
    }
  });

  const handleDrop = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    if (
      isValidBlackholeDragPayload(activeDragPayload)
      && isBlackholeDropHit(event.point)
    ) {
      didDropRef.current = true;
      onDropStar(activeDragPayload);
    }
  };
  const handleOpenArchive = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (didDropRef.current) {
      didDropRef.current = false;
      return;
    }
    onOpenArchive();
  };

  return (
    <group
      name="blackhole"
      position={position}
      userData={{
        archiveObjectType: 'blackhole',
        fixedPosition: BLACKHOLE_POSITION,
        dropRadius: BLACKHOLE_DISTORTION_RADIUS,
        maxDistortion: BLACKHOLE_DISTORTION_MAX_STRENGTH,
      }}
    >
      {/* Axis-aligned, invisible interaction disc. Kept separate from the
          billboard so world-space drop hit-testing stays stable while orbiting. */}
      <mesh
        name="blackhole-core"
        onClick={handleOpenArchive}
        onPointerUp={handleDrop}
      >
        <circleGeometry args={[BLACKHOLE_DISTORTION_RADIUS, 48]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} transparent opacity={0} />
      </mesh>
      <group ref={billboardRef}>
        {/* The raymarched hole: shadow, photon ring and lensed accretion disk
            all resolved per-fragment on this camera-facing quad, transparent
            everywhere else so it composites into the star sky. */}
        <mesh
          name="blackhole-accretion-disk"
          renderOrder={2}
          onClick={handleOpenArchive}
          onPointerUp={handleDrop}
        >
          <planeGeometry args={[BLACKHOLE_RAYMARCH_HALF * 2, BLACKHOLE_RAYMARCH_HALF * 2]} />
          <shaderMaterial
            depthWrite={false}
            fragmentShader={BLACKHOLE_RAYMARCH_FRAGMENT_SHADER}
            ref={materialRef}
            side={DoubleSide}
            transparent
            toneMapped={false}
            uniforms={raymarchUniforms}
            vertexShader={BLACKHOLE_VERTEX_SHADER}
          />
        </mesh>
        <ArchivedEmberRing
          archivedWorks={archivedWorks}
          onOpenArchive={onOpenArchive}
          reducedMotion={reducedMotion}
        />
      </group>
    </group>
  );
}
