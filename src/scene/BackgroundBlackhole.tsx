import type { ThreeEvent } from '@react-three/fiber';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  DoubleSide,
  Vector3,
  type Group,
  type Mesh,
  type ShaderMaterial,
} from 'three';

import type { ArchivedStar, QualityLevel } from '../domain/models';
import { ArchivedEmberRing } from './BlackholeEmbers';
import {
  BLACKHOLE_SPIRAL_DURATION_SECONDS,
  getBlackholeMassScale,
  isValidBlackholeDragPayload,
  SKY_BLACKHOLE_CENTER,
} from './blackholeModel';
import {
  BLACKHOLE_FRAGMENT_SHADER,
  BLACKHOLE_INFLUENCE,
  BLACKHOLE_RADIUS_PER_SCALE,
  BLACKHOLE_VERTEX_SHADER,
} from './blackholeShaders';
import { createDiskBake } from './diskTexture';
import type { SkyUniforms } from './SkyDome';
import { isTap, readPress, type PointerPress } from './starPicking';
import type { StarDragPayload } from './starVisualModel';
import { useVisibleElapsedSeconds } from './VisibilityClock';

const CENTER = new Vector3(
  SKY_BLACKHOLE_CENTER.x,
  SKY_BLACKHOLE_CENTER.y,
  SKY_BLACKHOLE_CENTER.z,
);
/** How large the hole is in world units before anything has fallen in. */
const BASE_SCALE = 26;
/** Only a share of the archive's mass shows, or a full one would eat the sky. */
const MASS_SHARE = 0.4;
/** The disk leans, so it reads as an object in space rather than an emblem. */
const DISK_ROLL = -0.17;
const DISK_TILT = 0.12;
/** Extra lean as the viewer climbs over or drops under it. */
const DISK_TILT_BY_ELEVATION = 0.16;
/** The archived-ember ring orbits well outside the disk. */
const EMBER_SCALE = 1.85;
/** Hit radii in units of the hole's scale, measured from its centre. */
const DROP_RADIUS = 14;
/** Opening needs a touch on the hole itself: the lens around it is a vast and
 *  mostly empty billboard, and people drag across it to look around. */
const OPEN_RADIUS = 6.6;
const SWALLOW_SECONDS = 4;

/** After the backdrop it hides, before everything in front of it. */
const RENDER_ORDER = -10;

const STEPS_BY_QUALITY: Readonly<Record<QualityLevel, number>> = {
  full: 84,
  reducedBackground: 64,
  minimumParticles: 48,
  reducedBloom: 40,
};

export interface BackgroundBlackholeProps {
  reducedMotion?: boolean;
  qualityLevel?: QualityLevel;
  activeDragPayload?: StarDragPayload | null;
  archivedWorks?: readonly ArchivedStar[];
  /** The baked sky, so light can be bent around the hole. */
  sky: SkyUniforms;
  onDropStar(payload: StarDragPayload): void;
  onOpenArchive(): void;
}

/**
 * The one black hole in the sky, and the archive of everything let go. Drag a
 * star onto it to send the work in; every discarded work circles it as a small
 * comet and adds a little to its size; a tap on the hole opens the archive.
 */
export function BackgroundBlackhole({
  reducedMotion = false,
  qualityLevel = 'full',
  activeDragPayload = null,
  archivedWorks = [],
  sky,
  onDropStar,
  onOpenArchive,
}: BackgroundBlackholeProps) {
  const invalidate = useThree((state) => state.invalidate);
  const gl = useThree((state) => state.gl);
  const billboardRef = useRef<Group>(null);
  const lensRef = useRef<Mesh>(null);
  const materialRef = useRef<ShaderMaterial>(null);
  const arousalRef = useRef(0);
  const didDropRef = useRef(false);
  const pressRef = useRef<PointerPress | null>(null);
  const swallowedAtRef = useRef<number | null>(null);
  const knownWorksRef = useRef<ReadonlySet<string> | null>(null);
  const elapsed = useVisibleElapsedSeconds();

  const bake = useMemo(createDiskBake, []);
  useEffect(() => {
    const repaint = () => {
      bake.restart();
      // The frame loop only looks again when told the disk is not ready.
      if (materialRef.current !== null) materialRef.current.uniforms.uDiskReady!.value = 0;
      invalidate();
    };
    const canvas = gl.domElement;
    canvas.addEventListener?.('webglcontextrestored', repaint);
    return () => {
      canvas.removeEventListener?.('webglcontextrestored', repaint);
      bake.dispose();
    };
  }, [bake, gl, invalidate]);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uArousal: { value: 0 },
      uSwallow: { value: -1 },
      uCameraPos: { value: new Vector3() },
      uCenter: { value: CENTER.clone() },
      uScale: { value: BASE_SCALE },
      uSteps: { value: STEPS_BY_QUALITY.full },
      uDiskX: { value: new Vector3(1, 0, 0) },
      uDiskN: { value: new Vector3(0, 1, 0) },
      uDiskZ: { value: new Vector3(0, 0, 1) },
      uGain: { value: 0.95 },
      uDisk: { value: bake.texture },
      uDiskReady: { value: 0 },
      ...sky,
    }),
    [bake, sky],
  );
  const scratch = useMemo(
    () => ({ view: new Vector3(), right: new Vector3(), up: new Vector3() }),
    [],
  );

  const dragActive = isValidBlackholeDragPayload(activeDragPayload);
  const detailed = qualityLevel === 'full' || qualityLevel === 'reducedBackground';
  const defines = useMemo(
    (): Record<string, string> => (detailed ? { FINE_EDGE: '1' } : {} as Record<string, string>),
    [detailed],
  );
  const scale = BASE_SCALE
    * (1 + (getBlackholeMassScale(archivedWorks.length) - 1) * MASS_SHARE);

  // Something new in the archive means a star is on its way in; the disk
  // flares when it lands, not when the button was pressed.
  useLayoutEffect(() => {
    const ids = new Set(archivedWorks.map(({ id }) => id));
    const known = knownWorksRef.current;
    if (known !== null && archivedWorks.some(({ id }) => !known.has(id))) {
      swallowedAtRef.current = elapsed.current + BLACKHOLE_SPIRAL_DURATION_SECONDS * 0.92;
    }
    knownWorksRef.current = ids;
  }, [archivedWorks, elapsed]);

  useFrame((state, delta) => {
    const material = materialRef.current;
    const billboard = billboardRef.current;
    const lens = lensRef.current;
    if (material === null || billboard === null || lens === null) return;
    if (material.uniforms.uDiskReady!.value === 0) {
      bake.ensure(state.gl);
      material.uniforms.uDiskReady!.value = 1;
    }
    billboard.quaternion.copy(state.camera.quaternion);

    // Wake up — brighten — while a star is being brought over.
    arousalRef.current += ((dragActive ? 1 : 0) - arousalRef.current) * Math.min(1, delta * 3.5);
    material.uniforms.uTime!.value = reducedMotion ? 0 : elapsed.current;
    material.uniforms.uArousal!.value = arousalRef.current;
    material.uniforms.uSteps!.value = STEPS_BY_QUALITY[qualityLevel];
    material.uniforms.uScale!.value = scale;
    const cameraPosition = material.uniforms.uCameraPos!.value as Vector3;
    cameraPosition.setFromMatrixPosition(state.camera.matrixWorld);

    let since = -1;
    if (swallowedAtRef.current !== null && !reducedMotion) {
      since = elapsed.current - swallowedAtRef.current;
      if (since > SWALLOW_SECONDS) {
        swallowedAtRef.current = null;
        since = -1;
      }
    }
    material.uniforms.uSwallow!.value = Math.max(since, -1);

    const { view, right, up } = scratch;
    view.copy(CENTER).sub(cameraPosition);
    const distance = view.length();
    view.divideScalar(distance);

    // The lens is as wide as the sphere of bent light looks from here: any
    // wider only runs the shader over sky it will hand straight back.
    const influence = scale * BLACKHOLE_RADIUS_PER_SCALE * BLACKHOLE_INFLUENCE;
    const clear = Math.max(distance * distance - influence * influence, influence * influence * 0.12);
    lens.scale.setScalar((influence * distance) / Math.sqrt(clear) / scale);

    // A disk frame that keeps the cinematic angle from everywhere, but gives
    // a little as you move, which is what makes it sit in the space.
    right.set(0, 1, 0).cross(view);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    up.crossVectors(view, right).normalize();
    const tilt = DISK_TILT + DISK_TILT_BY_ELEVATION * Math.abs(view.y - 0.31);
    const diskX = material.uniforms.uDiskX!.value as Vector3;
    const diskN = material.uniforms.uDiskN!.value as Vector3;
    const diskZ = material.uniforms.uDiskZ!.value as Vector3;
    diskX.copy(right).multiplyScalar(Math.cos(DISK_ROLL)).addScaledVector(up, Math.sin(DISK_ROLL));
    up.multiplyScalar(Math.cos(DISK_ROLL)).addScaledVector(right, -Math.sin(DISK_ROLL));
    diskZ.copy(view).multiplyScalar(Math.cos(tilt)).addScaledVector(up, Math.sin(tilt)).normalize();
    diskN.crossVectors(diskX, diskZ).normalize();
  });

  /** Distance of a hit from the hole's centre, in units of its scale. */
  const reachOf = (event: ThreeEvent<PointerEvent | MouseEvent>): number => {
    const uv = event.uv;
    const half = lensRef.current?.scale.x ?? 0;
    return uv === undefined ? Infinity : Math.hypot(uv.x - 0.5, uv.y - 0.5) * 2 * half;
  };
  const handlePointerUp = (event: ThreeEvent<PointerEvent>) => {
    const tapped = isTap(pressRef.current, event);
    pressRef.current = null;
    if (isValidBlackholeDragPayload(activeDragPayload)) {
      event.stopPropagation();
      if (reachOf(event) <= DROP_RADIUS) {
        didDropRef.current = true;
        onDropStar(activeDragPayload);
      }
      return;
    }
    // A finger never gets as far as `click` here; see `isTap`.
    if (tapped && reachOf(event) <= OPEN_RADIUS) {
      event.stopPropagation();
      onOpenArchive();
    }
  };
  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (didDropRef.current) {
      didDropRef.current = false;
      return;
    }
    const { pointerType } = event.nativeEvent as PointerEvent;
    if (pointerType === 'touch' || pointerType === 'pen') return;
    if (reachOf(event) > OPEN_RADIUS) return;
    event.stopPropagation();
    onOpenArchive();
  };

  return (
    <group
      name="background-blackhole"
      position={[CENTER.x, CENTER.y, CENTER.z]}
      ref={billboardRef}
      scale={scale}
      userData={{ archiveObjectType: 'blackhole' }}
    >
      <mesh
        name="background-blackhole-disk"
        onClick={handleClick}
        onPointerDown={(event) => {
          pressRef.current = readPress(event);
        }}
        onPointerUp={handlePointerUp}
        ref={lensRef}
        renderOrder={RENDER_ORDER}
      >
        <planeGeometry args={[2, 2]} />
        <shaderMaterial
          defines={defines}
          depthWrite={false}
          fragmentShader={BLACKHOLE_FRAGMENT_SHADER}
          key={detailed ? 'fine' : 'plain'}
          ref={materialRef}
          side={DoubleSide}
          toneMapped={false}
          transparent
          uniforms={uniforms}
          vertexShader={BLACKHOLE_VERTEX_SHADER}
        />
      </mesh>
      <ArchivedEmberRing
        archivedWorks={archivedWorks}
        onOpenArchive={onOpenArchive}
        reducedMotion={reducedMotion}
        scale={EMBER_SCALE}
      />
    </group>
  );
}
