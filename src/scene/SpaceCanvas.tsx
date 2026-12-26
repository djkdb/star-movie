import { PerspectiveCamera, TrackballControls } from '@react-three/drei';
import { Canvas, useFrame, useThree, type RootState } from '@react-three/fiber';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { useStore } from 'zustand';
import {
  AdditiveBlending,
  BufferGeometry,
  type Group,
  Float32BufferAttribute,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three';

import { ConfirmDialog } from '../components/ConfirmDialog';
import { SOFT_DELETE_DESCRIPTION } from '../components/copy';
import type {
  ArchivedStar,
  WatchlistEntry,
  CameraPose,
  CameraRequest,
  Constellation,
  Galaxy,
  Genre,
  OwnedPlanet,
  PersistedStore,
  QualityLevel,
  Star,
} from '../domain/models';
import { getSceneQualitySettings } from '../domain/qualityLevel';
import type { ArchiveStoreApi } from '../store/archiveStore';
import {
  BACKGROUND_LAYER_DEFINITIONS,
  calculateParallaxOffset,
  createBackgroundStars,
  SPACE_BACKGROUND_COLOR,
  SPACE_CAMERA_FOV,
  SPACE_CAMERA_MAX_DISTANCE,
  TWINKLE_AMPLITUDE,
  type BackgroundLayerDefinition,
} from './backgroundModel';
import { ArrivalFlight } from './ArrivalFlight';
import { CameraRig } from './CameraRig';
import { CardFraming } from './CardFraming';
import {
  buildChronicle,
  CHRONICLE_FIRST_LIGHT,
  CHRONICLE_LAST_LIGHT,
  OPENING_FIRST_LIGHT,
  OPENING_LAST_LIGHT,
} from './chronicleModel';
import type { ChronicleShow } from './chronicleShow';
import { homePoseFor } from './homeFraming';
import { labelledStarAt, SkyLabels } from './SkyLabels';
import type { PointerPress } from './starPicking';
import { CinematicTour } from './CinematicTour';
import { registerGalaxyCanvas } from './galaxyCapture';
import { SceneErrorBoundary } from './SceneErrorBoundary';
import { usePrefersReducedMotion, getSceneFrameLoop } from './usePrefersReducedMotion';
import { ConstellationRenderer } from './ConstellationRenderer';
import { FpsDegradationMonitor } from './FpsDegradationController';
import { MilestoneRewardRenderer, selectMilestoneRewardViewModels, type MilestoneRewardViewModel } from './MilestoneRewardRenderer';
import {
  ORBIT_TOUCH_GESTURES,
  clampTargetLength,
  getTrackballSpeeds,
} from './orbitControlsConfig';
import { useCoarsePointer } from './useCoarsePointer';
import { ParticleManager } from './ParticleManager';
import { PlanetCollectionRenderer } from './PlanetCollectionRenderer';
import {
  collectSceneResources,
  type FpsWindowMeasurement,
  type SceneBenchmarkSource,
} from './performanceBenchmark';
import { SmoothWheelZoom } from './SmoothWheelZoom';
import { BackgroundBlackhole } from './BackgroundBlackhole';
import { GalaxyDisc } from './GalaxyDisc';
import { createSkyUniforms, SkyDome } from './SkyDome';
import { sceneResourceRegistry } from './threeResourceRegistry';
import { SelectiveBloomPass } from './selectiveBloom';
import { StarRenderer } from './StarRenderer';
import { WatchlistNebulaRenderer } from './WatchlistNebulaRenderer';
import { VisibilityClock, useVisibleElapsedSeconds } from './VisibilityClock';
import type { StarDragPayload } from './starVisualModel';

const BACKGROUND_VERTEX_SHADER = `
  attribute float aPeriod;
  attribute float aPhase;
  attribute float aBaseOpacity;
  attribute float aSize;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec2 uParallax;
  varying float vOpacity;
  varying vec3 vColor;

  void main() {
    float pulse = 1.0 + ${TWINKLE_AMPLITUDE.toFixed(1)} * sin((uTime / aPeriod) * 6.28318530718 + aPhase);
    vOpacity = aBaseOpacity * pulse;
    vColor = aColor;
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    viewPosition.xy += uParallax * max(1.0, -viewPosition.z);
    gl_Position = projectionMatrix * viewPosition;
    gl_PointSize = aSize * uPixelRatio;
  }
`;

const BACKGROUND_FRAGMENT_SHADER = `
  precision highp float;
  varying float vOpacity;
  varying vec3 vColor;

  void main() {
    float distanceFromCenter = distance(gl_PointCoord, vec2(0.5));
    // Sharp core with a faint halo so bright stars bloom slightly while dim
    // ones stay pinpoint, echoing long-exposure sky photography.
    float core = 1.0 - smoothstep(0.0, 0.3, distanceFromCenter);
    float halo = 1.0 - smoothstep(0.12, 0.5, distanceFromCenter);
    float alpha = clamp(core * 1.25 + halo * 0.4, 0.0, 1.0);
    if (alpha <= 0.003) discard;
    gl_FragColor = vec4(vColor, alpha * vOpacity);
  }
`;

/**
 * Backdrop draws before the black hole, which draws before everything else.
 * Transparent objects otherwise sort by their origin, and layers centred on
 * the viewer sort as nearest — so stars used to shine through the shadow.
 */
const BACKDROP_RENDER_ORDER = -20;

/**
 * Three spiral galaxies far out in the backdrop, kept well away from the black
 * hole and from one another so turning around is rewarded in every direction.
 */
const BACKGROUND_GALAXIES: readonly {
  color: string;
  origin: readonly [number, number, number];
  radius: number;
  seed: number;
  tilt: readonly [number, number, number];
}[] = [
  { color: '#7ea2ff', origin: [504, 380, 423], radius: 92, seed: 0.13, tilt: [1.0, 0.6, 0.2] },
  { color: '#b48cff', origin: [-547, -260, 459], radius: 78, seed: 0.71, tilt: [0.9, -0.4, 0.5] },
  { color: '#6fd3e8', origin: [539, -436, -311], radius: 86, seed: 0.44, tilt: [0.7, 0.9, -0.3] },
];

/**
 * Where to look while going through what fell in: the hole beside the panel on
 * a wide screen, above it on a phone. Only the direction changes, so home is a
 * glance away.
 */
const BLACKHOLE_POSE_WIDE: CameraPose = {
  position: { x: 0, y: 0, z: 80 },
  target: { x: 4.5, y: 9, z: 24 },
};
const BLACKHOLE_POSE_NARROW: CameraPose = {
  position: { x: 0, y: 0, z: 80 },
  target: { x: -11, y: -2.4, z: 24 },
};

export interface SceneArchiveContent {
  stars: readonly Star[];
  constellations: readonly Constellation[];
  archivedWorks: readonly ArchivedStar[];
}

export interface SpaceSceneViewModel {
  galaxies: readonly Galaxy[];
  milestoneRewards: readonly MilestoneRewardViewModel[];
  archiveContent: SceneArchiveContent;
  planets: readonly OwnedPlanet[];
  watchlist: readonly WatchlistEntry[];
}

export function createSpaceSceneViewModel(
  persisted: PersistedStore,
  hasPersistedRegistration: boolean,
): SpaceSceneViewModel {
  return {
    galaxies: persisted.galaxies,
    milestoneRewards: selectMilestoneRewardViewModels(persisted),
    archiveContent: hasPersistedRegistration
      ? {
          stars: persisted.stars,
          constellations: persisted.constellations,
          archivedWorks: persisted.blackholeArchive,
        }
      : { stars: [], constellations: [], archivedWorks: [] },
    planets: hasPersistedRegistration ? persisted.planetCollection.planets : [],
    watchlist: hasPersistedRegistration ? persisted.watchlist : [],
  };
}

function createBackgroundGeometry(
  definition: BackgroundLayerDefinition,
): BufferGeometry {
  const stars = createBackgroundStars(definition);
  const positions = new Float32Array(stars.length * 3);
  const colors = new Float32Array(stars.length * 3);
  const periods = new Float32Array(stars.length);
  const phases = new Float32Array(stars.length);
  const opacities = new Float32Array(stars.length);
  const sizes = new Float32Array(stars.length);

  stars.forEach((star, index) => {
    positions.set(star.position, index * 3);
    colors.set(star.color, index * 3);
    periods[index] = star.twinklePeriodSeconds;
    phases[index] = star.twinklePhaseRadians;
    opacities[index] = star.baseOpacity;
    sizes[index] = star.size;
  });

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aPeriod', new Float32BufferAttribute(periods, 1));
  geometry.setAttribute('aPhase', new Float32BufferAttribute(phases, 1));
  geometry.setAttribute('aBaseOpacity', new Float32BufferAttribute(opacities, 1));
  geometry.setAttribute('aSize', new Float32BufferAttribute(sizes, 1));
  return geometry;
}

function createBackgroundMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexColors: false,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uParallax: { value: new Vector2() },
    },
    vertexShader: BACKGROUND_VERTEX_SHADER,
    fragmentShader: BACKGROUND_FRAGMENT_SHADER,
  });
}

/**
 * Fires once when the scene renders its first real frame — the honest signal
 * that the raymarched black hole and GPGPU shaders have compiled — so the CSS
 * starfield placeholder can crossfade out instead of a black flash.
 */
function FirstFrameSignal({ onReady }: { onReady: () => void }) {
  const firedRef = useRef(false);
  useFrame(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    onReady();
  });
  return null;
}

/**
 * A small idle-liveliness move borrowed from Spline: the whole sky drifts a
 * little as the pointer moves and eases back when it leaves. The damped pointer
 * offset is written to a shared ref that ParallaxGroup reads to nudge the scene.
 * Disabled under reduced motion — where the frameloop is 'demand' and pointer
 * motion must not invalidate frames — and on coarse pointers, where it would
 * fight one-finger trackball rotation.
 */
const POINTER_PARALLAX_WORLD = 1.3;

function PointerParallaxDriver({
  enabled,
  offsetRef,
}: {
  enabled: boolean;
  offsetRef: { current: { x: number; y: number } };
}) {
  const gl = useThree((state) => state.gl);
  const targetRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    if (!enabled) {
      offsetRef.current = { x: 0, y: 0 };
      targetRef.current = { x: 0, y: 0 };
      return undefined;
    }
    const element = gl.domElement;
    const handleMove = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      targetRef.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      targetRef.current.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    };
    const reset = () => {
      targetRef.current.x = 0;
      targetRef.current.y = 0;
    };
    element.addEventListener('pointermove', handleMove);
    element.addEventListener('pointerleave', reset);
    return () => {
      element.removeEventListener('pointermove', handleMove);
      element.removeEventListener('pointerleave', reset);
    };
  }, [enabled, gl, offsetRef]);

  useFrame((_, delta) => {
    if (!enabled) return;
    const k = 1 - Math.exp(-4 * delta);
    offsetRef.current.x += (targetRef.current.x - offsetRef.current.x) * k;
    offsetRef.current.y += (targetRef.current.y - offsetRef.current.y) * k;
  });

  return null;
}

/**
 * Wraps the whole scene and shifts it in camera space by the damped pointer
 * offset, so the black hole, stars, nebula and background all parallax together
 * instead of only the far starfield drifting. Because everything shifts by the
 * same world vector, near elements move more on screen than the distant
 * backdrop — the natural look-around feel. Star positions and raycasting are
 * unaffected: only the group's render transform moves.
 */
function ParallaxGroup({
  enabled,
  offsetRef,
  children,
}: {
  enabled: boolean;
  offsetRef: { current: { x: number; y: number } };
  children: ReactNode;
}) {
  const groupRef = useRef<Group>(null);
  const camera = useThree((state) => state.camera);
  const right = useRef(new Vector3());
  const up = useRef(new Vector3());
  const forward = useRef(new Vector3());

  useFrame(() => {
    const group = groupRef.current;
    if (group === null) return;
    if (!enabled) {
      if (group.position.lengthSq() !== 0) group.position.set(0, 0, 0);
      return;
    }
    const offset = offsetRef.current;
    camera.matrixWorld.extractBasis(right.current, up.current, forward.current);
    const s = POINTER_PARALLAX_WORLD;
    // Shift opposite the pointer, in the camera's own right/up plane, so the
    // drift reads the same whichever way the sky has been rotated.
    group.position.set(
      (right.current.x * -offset.x + up.current.x * offset.y) * s,
      (right.current.y * -offset.x + up.current.y * offset.y) * s,
      (right.current.z * -offset.x + up.current.z * offset.y) * s,
    );
  });

  return <group ref={groupRef}>{children}</group>;
}

function BackgroundLayer({ definition }: { definition: BackgroundLayerDefinition }) {
  const elapsedVisibleSeconds = useVisibleElapsedSeconds();
  const camera = useThree((state) => state.camera);
  const pixelRatio = useThree((state) => state.viewport.dpr);
  const geometry = useMemo(() => createBackgroundGeometry(definition), [definition]);
  const material = useMemo(createBackgroundMaterial, []);
  const cameraDirection = useRef(new Vector3());

  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  useFrame(() => {
    camera.getWorldDirection(cameraDirection.current);
    const offset = calculateParallaxOffset(
      cameraDirection.current,
      definition.parallaxFactor,
    );
    material.uniforms.uTime!.value = elapsedVisibleSeconds.current;
    material.uniforms.uPixelRatio!.value = pixelRatio;
    (material.uniforms.uParallax!.value as Vector2).set(offset[0], offset[1]);
  });

  return (
    <points
      geometry={geometry}
      material={material}
      frustumCulled={false}
      name={`background-${definition.kind}`}
      renderOrder={BACKDROP_RENDER_ORDER}
    />
  );
}

/**
 * Keeps the camera's focus point inside the archive: panning past the bound
 * eases the target back, so no gesture can wander out of the starry universe.
 */
function CameraTargetBounds({
  controlsRef,
}: {
  controlsRef: RefObject<ComponentRef<typeof TrackballControls> | null>;
}) {
  useFrame(() => {
    const controls = controlsRef.current;
    if (controls === null) return;
    const target = controls.target;
    const length = Math.hypot(target.x, target.y, target.z);
    const clamped = clampTargetLength(length);
    if (clamped < length) target.multiplyScalar(clamped / length);
  });
  return null;
}

interface SpaceSceneProps {
  store: ArchiveStoreApi;
  viewModel: SpaceSceneViewModel;
  constellationDraft: ReturnType<ArchiveStoreApi['getState']>['runtime']['constellationDraft'];
  pendingCameraRequest: ReturnType<ArchiveStoreApi['getState']>['runtime']['pendingCameraRequest'];
  selectedStarId: string | null;
  selectedGenres: ReadonlySet<Genre>;
  qualityLevel: QualityLevel;
  reducedMotion: boolean;
  /** Clock origin of the running clip flight, or null when idle. */
  cinematicTourStartedAtMs: number | null;
  /** The archive catching light in order: at the opening, or on request. */
  show: ChronicleShow | null;
  openingClock: MutableRefObject<number>;
  tourClock: MutableRefObject<number>;
  /** True until the opening has played, or been cut short. */
  opening: boolean;
  onOpened: () => void;
  labelHostRef: RefObject<HTMLElement | null>;
  activeDragPayload: StarDragPayload | null;
  onBlackholeDrop: (payload: StarDragPayload) => void;
  onBlackholeOpen: () => void;
  onStarDragStart?: (payload: StarDragPayload) => void;
  onStarDragEnd?: (payload: StarDragPayload) => void;
}

function SpaceScene({
  store,
  viewModel,
  constellationDraft,
  pendingCameraRequest,
  selectedStarId,
  selectedGenres,
  qualityLevel,
  reducedMotion,
  activeDragPayload,
  cinematicTourStartedAtMs,
  show,
  openingClock,
  tourClock,
  opening,
  onOpened,
  labelHostRef,
  onBlackholeDrop,
  onBlackholeOpen,
  onStarDragStart,
  onStarDragEnd,
}: SpaceSceneProps) {
  const controlsRef = useRef<ComponentRef<typeof TrackballControls>>(null);
  const coarsePointer = useCoarsePointer();
  const speeds = getTrackballSpeeds(coarsePointer);
  const pointerParallaxEnabled = !reducedMotion && !coarsePointer;
  const pointerOffsetRef = useRef({ x: 0, y: 0 });
  const hoveredRef = useRef<string | null>(null);
  const skyOriginRef = useRef<Group>(null);
  const aspect = useThree(({ size }) => size.width / Math.max(size.height, 1));
  const homePose = useMemo(() => homePoseFor(aspect), [aspect]);
  const selectStar = useCallback((starId: string) => {
    const state = store.getState();
    // While a constellation is being named, stars are out of reach.
    if (state.runtime.constellationDraft.active) state.commands.selectConstellationStar(starId);
    else state.commands.openStar(starId);
  }, [store]);
  const onCameraRequestSettled = useCallback((settledRequest: CameraRequest) => {
    if (settledRequest.type === 'free') {
      store.getState().commands.completeCameraReturn();
    } else {
      store.getState().commands.clearCameraRequest();
    }
  }, [store]);
  const capturePreFocusPose = useCallback((pose: CameraPose) => {
    store.getState().commands.capturePreFocusPose(pose);
  }, [store]);
  const quality = getSceneQualitySettings(qualityLevel);
  const sky = useMemo(createSkyUniforms, []);
  // The far galaxies are decoration and the first thing to go once frames run
  // late; the worlds stay, with less ground worked out for each of them.
  const detailed =
    qualityLevel === 'full' || qualityLevel === 'reducedBackground';
  const backgroundLayers = useMemo(
    () => BACKGROUND_LAYER_DEFINITIONS.map((definition) => ({
      ...definition,
      starCount: Math.max(
        1,
        Math.floor(definition.starCount * quality.backgroundStarScale),
      ),
    })),
    [quality.backgroundStarScale],
  );

  return (
    <>
      <color attach="background" args={[SPACE_BACKGROUND_COLOR]} />
      <PerspectiveCamera
        // The far side of the star sphere sits at max distance plus its own
        // radius, so the plane has to clear ~3200 or the sky is cut in half
        // exactly when you pull back to look at all of it.
        far={3_600}
        fov={SPACE_CAMERA_FOV}
        makeDefault
        near={0.1}
        position={[0, 0, 80]}
      />
      <ambientLight intensity={0.35} />
      <PointerParallaxDriver enabled={pointerParallaxEnabled} offsetRef={pointerOffsetRef} />
      <VisibilityClock paused={reducedMotion}>
        <SkyDome coarsePointer={coarsePointer} sky={sky} />
        <ParallaxGroup enabled={pointerParallaxEnabled} offsetRef={pointerOffsetRef}>
        <group ref={skyOriginRef} />
        {backgroundLayers.map((definition) => (
          <BackgroundLayer definition={definition} key={definition.kind} />
        ))}
        {/* The grand background hole is now the sky's one archive, so it hangs
            at every quality tier (its step budget still drops with the tier).
            The decorative galaxies remain gated to the top two tiers. */}
        <BackgroundBlackhole
          activeDragPayload={activeDragPayload}
          archivedWorks={viewModel.archiveContent.archivedWorks}
          onDropStar={onBlackholeDrop}
          onOpenArchive={onBlackholeOpen}
          qualityLevel={qualityLevel}
          reducedMotion={reducedMotion}
          sky={sky}
        />
        {detailed && BACKGROUND_GALAXIES.map((galaxy, index) => (
          <GalaxyDisc
            color={galaxy.color}
            gain={0.62}
            key={`bg-galaxy-${index}`}
            name={`background-galaxy-${index}`}
            position={galaxy.origin}
            radius={galaxy.radius}
            renderOrder={BACKDROP_RENDER_ORDER}
            seed={galaxy.seed}
            tilt={galaxy.tilt}
          />
        ))}
        <MilestoneRewardRenderer detailed={detailed} rewards={viewModel.milestoneRewards} />
        <ConstellationRenderer
          constellations={viewModel.archiveContent.constellations}
          draft={constellationDraft}
          reducedMotion={reducedMotion}
          show={show}
          stars={viewModel.archiveContent.stars}
        />
        <StarRenderer
          hoveredRef={hoveredRef}
          onDragEnd={onStarDragEnd}
          onDragStart={onStarDragStart}
          onSelect={selectStar}
          qualityLevel={qualityLevel}
          reducedMotion={reducedMotion}
          selectedGenres={selectedGenres}
          selectedStarId={selectedStarId}
          show={show}
          stars={viewModel.archiveContent.stars}
        />
        {/* Mounted for an empty archive too. It used to wait for the first
            star, so a newcomer's very first sky was the one without its glow. */}
        <SelectiveBloomPass
          reducedMotion={reducedMotion}
          reducedQuality={quality.reducedBloom}
        />
        <PlanetCollectionRenderer
          detailed={detailed}
          planets={viewModel.planets}
          reducedMotion={reducedMotion}
        />
        <WatchlistNebulaRenderer
          entries={viewModel.watchlist}
          reducedMotion={reducedMotion}
        />
        <ParticleManager
          minimumParticleCounts={quality.minimumParticleCounts}
          store={store}
        />
        </ParallaxGroup>
      {/* Trackball (arcball) instead of Orbit: the camera tumbles freely in
          every axis with no pole gimbal-lock, so the sky spins a full 360°
          in any direction. staticMoving under reduced motion drops inertia. */}
      <TrackballControls
        dynamicDampingFactor={0.12}
        maxDistance={SPACE_CAMERA_MAX_DISTANCE}
        panSpeed={speeds.pan}
        ref={controlsRef}
        rotateSpeed={speeds.rotate}
        staticMoving={reducedMotion}
        zoomSpeed={speeds.zoom}
      />
      <CameraTargetBounds controlsRef={controlsRef} />
      {/* Wheel dolly is intercepted and eased toward its target distance so
          zooming glides like a rubber band instead of stepping per tick.
          Touch pinch keeps OrbitControls' native dolly above. */}
      <SmoothWheelZoom
        controlsRef={controlsRef}
        enabled={!reducedMotion}
        maxDistance={SPACE_CAMERA_MAX_DISTANCE}
      />
      <CameraRig
        constellations={viewModel.archiveContent.constellations}
        controlsRef={controlsRef}
        onCapturePreFocusPose={capturePreFocusPose}
        onRequestCompleted={onCameraRequestSettled}
        onRequestRejected={(_, rejectedRequest) => onCameraRequestSettled(rejectedRequest)}
        reducedMotion={reducedMotion}
        request={pendingCameraRequest}
        selectedStarId={selectedStarId}
        stars={viewModel.archiveContent.stars}
      />
      {/* The chronicle at full length. It writes the camera directly, so it is
          mounted after the rig that would otherwise tween against it. */}
      <CinematicTour
        clock={tourClock}
        controlsRef={controlsRef}
        homePose={homePose}
        onFinished={() => store.getState().commands.stopCinematicTour()}
        startedAtMs={cinematicTourStartedAtMs}
      />
      {/* The same story in one breath, as the app opens. Skipped entirely
          under reduced motion, and any input drops the viewer straight into
          the home view. */}
      {opening && cinematicTourStartedAtMs === null && (
        <ArrivalFlight
          clock={openingClock}
          controlsRef={controlsRef}
          enabled={!reducedMotion}
          homePose={homePose}
          onCompleted={onOpened}
        />
      )}
      <CardFraming reading={selectedStarId !== null} />
      {/* Last, so the names are placed by the camera this frame is drawn with. */}
      <SkyLabels
        hostRef={labelHostRef}
        hoveredRef={hoveredRef}
        originRef={skyOriginRef}
        quiet={selectedStarId !== null}
        reducedMotion={reducedMotion}
        selectedGenres={selectedGenres}
        show={show}
        stars={viewModel.archiveContent.stars}
      />
      </VisibilityClock>
    </>
  );
}

export interface SpaceCanvasProps {
  store: ArchiveStoreApi;
  className?: string;
  sceneContentMounted?: boolean;
  onBenchmarkSource?: (source: SceneBenchmarkSource) => void;
  onFpsWindowMeasured?: (measurement: FpsWindowMeasurement) => void;
  onSceneReady?: () => void;
  onStarDragStart?: (payload: StarDragPayload) => void;
  onStarDragEnd?: (payload: StarDragPayload) => void;
}

interface PendingBlackholeMove {
  payload: StarDragPayload;
  affectedConstellationNames: string[];
}

export function SpaceCanvas({
  store,
  className,
  sceneContentMounted = true,
  onBenchmarkSource,
  onFpsWindowMeasured,
  onSceneReady,
  onStarDragStart,
  onStarDragEnd,
}: SpaceCanvasProps) {
  const persisted = useStore(store, (state) => state.persisted);
  const hasPersistedRegistration = useStore(
    store,
    (state) => state.runtime.hasPersistedRegistration,
  );
  const constellationDraft = useStore(
    store,
    (state) => state.runtime.constellationDraft,
  );
  const pendingCameraRequest = useStore(
    store,
    (state) => state.runtime.pendingCameraRequest,
  );
  const selectedStarId = useStore(store, (state) => state.runtime.selectedStarId);
  const selectedGenres = useStore(store, (state) => state.runtime.selectedGenres);
  const qualityLevel = useStore(store, (state) => state.runtime.qualityLevel);
  const cinematicTour = useStore(store, (state) => state.runtime.cinematicTour);
  const reducedMotion = usePrefersReducedMotion();
  const canvasRegionRef = useRef<HTMLElement>(null);
  const [activeDragPayload, setActiveDragPayload] = useState<StarDragPayload | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingBlackholeMove | null>(null);
  const [sceneReady, setSceneReady] = useState(false);
  const labelHostRef = useRef<HTMLDivElement>(null);
  const openingClock = useRef(0);
  const tourClock = useRef(0);
  const [opening, setOpening] = useState(!reducedMotion);
  const pressRef = useRef<PointerPress | null>(null);
  // The names are drawn over the canvas but must not get between a finger and
  // the sky it is turning, so a touch on one is worked out here, afterwards,
  // and only when it did not land on a star.
  const openNamedStar = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const press = pressRef.current;
    pressRef.current = null;
    if (press === null || performance.now() - press.at > 400
      || Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) return;
    const starId = labelledStarAt(labelHostRef.current, event.clientX, event.clientY);
    const { runtime, commands } = store.getState();
    if (starId !== null && runtime.selectedStarId === null) commands.openStar(starId);
  }, [store]);
  const endOpening = useCallback(() => setOpening(false), []);
  useLayoutEffect(() => {
    if (cinematicTour === null) return;
    tourClock.current = 0;
    setOpening(false);
  }, [cinematicTour]);
  // The archive is one place. Opening it from the hole turns to its shelf in
  // the panel rather than raising a second, separate copy of the same list.
  const openBlackholeShelf = useCallback(() => {
    const { commands } = store.getState();
    commands.showArchive({ shelf: 'blackhole' }, { open: true });
    commands.requestCameraHome(
      window.innerWidth < 768 ? BLACKHOLE_POSE_NARROW : BLACKHOLE_POSE_WIDE,
    );
  }, [store]);
  const viewModel = useMemo(
    () => createSpaceSceneViewModel(persisted, hasPersistedRegistration),
    [hasPersistedRegistration, persisted],
  );
  const shownStars = viewModel.archiveContent.stars;
  const touring = cinematicTour !== null;
  const show = useMemo<ChronicleShow | null>(() => {
    if (reducedMotion || shownStars.length === 0) return null;
    if (touring) {
      return {
        chronicle: buildChronicle(shownStars, CHRONICLE_FIRST_LIGHT, CHRONICLE_LAST_LIGHT),
        clock: tourClock,
      };
    }
    return opening
      ? {
          chronicle: buildChronicle(shownStars, OPENING_FIRST_LIGHT, OPENING_LAST_LIGHT),
          clock: openingClock,
        }
      : null;
  }, [opening, reducedMotion, shownStars, touring]);

  // Central free-viewpoint return: any non-null→null transition of the selected
  // star (close button, ESC, outside click, soft/hard delete, DOM navigation)
  // triggers the same return, since selectedStarId is the single source. Lives
  // at the SpaceCanvas top level so it runs regardless of Canvas mount state.
  const previousSelectedStarId = useRef<string | null>(selectedStarId);
  useEffect(() => {
    if (previousSelectedStarId.current !== null && selectedStarId === null) {
      store.getState().commands.requestCameraReturn();
    }
    previousSelectedStarId.current = selectedStarId;
  }, [selectedStarId, store]);

  const startStarDrag = useCallback((payload: StarDragPayload) => {
    setActiveDragPayload(payload);
    onStarDragStart?.(payload);
  }, [onStarDragStart]);
  const endStarDrag = useCallback((payload: StarDragPayload) => {
    setActiveDragPayload(null);
    onStarDragEnd?.(payload);
  }, [onStarDragEnd]);
  const requestBlackholeMove = useCallback((payload: StarDragPayload) => {
    setActiveDragPayload(null);
    onStarDragEnd?.(payload);
    setPendingMove({
      payload,
      affectedConstellationNames:
        store.getState().commands.getAffectedConstellationNames(payload.starId),
    });
  }, [onStarDragEnd, store]);
  const confirmBlackholeMove = () => {
    if (pendingMove === null) return;
    const result = store.getState().commands.softDelete(pendingMove.payload.starId);
    if (result.ok) setPendingMove(null);
  };
  const createBenchmarkSource = useCallback(({
    gl,
    scene,
  }: RootState) => {
    // Register the live canvas so the galaxy image export can snapshot it.
    registerGalaxyCanvas(gl.domElement);
    if (onBenchmarkSource === undefined) return;
    onBenchmarkSource({
      snapshotResources: () => collectSceneResources(
        scene,
        gl.info.memory,
        sceneResourceRegistry.snapshot(),
      ),
      renderer: () => {
        const context = gl.getContext();
        const extension = context.getExtension('WEBGL_debug_renderer_info');
        if (extension === null) return String(context.getParameter(context.RENDERER));
        return String(context.getParameter(extension.UNMASKED_RENDERER_WEBGL));
      },
    });
  }, [onBenchmarkSource]);

  return (
    <>
      <section
        aria-describedby="space-canvas-description"
        aria-labelledby="space-canvas-heading"
        className={className === undefined ? 'space-canvas-shell' : `space-canvas-shell ${className}`}
        data-motion={reducedMotion ? 'reduced' : 'full'}
        data-orbit-one-touch={ORBIT_TOUCH_GESTURES.ONE}
        data-orbit-two-touch={ORBIT_TOUCH_GESTURES.TWO}
        data-scene-ready={sceneReady ? 'true' : 'false'}
        onPointerDown={(event) => {
          pressRef.current = { x: event.clientX, y: event.clientY, at: performance.now() };
        }}
        onPointerUp={openNamedStar}
        ref={canvasRegionRef}
        tabIndex={-1}
      >
        <h2 className="visually-hidden" id="space-canvas-heading">3D 우주 아카이브</h2>
        <p className="visually-hidden" id="space-canvas-description">
          작품 별, 장르 은하, 별자리와 블랙홀을 시각화한 3D 영역입니다.
          모든 기능은 글자로 작품 찾기에서도 사용할 수 있습니다.
        </p>
        <a className="canvas-dom-link" href="#archive-dom-navigation">글자로 작품 찾기로 건너뛰기</a>
        <p aria-live="polite" className="visually-hidden">
          {reducedMotion ? '모션 감소 설정에 따라 3D 장면을 정적으로 표시합니다.' : '3D 장면 애니메이션이 활성화되었습니다.'}
        </p>
        <SceneErrorBoundary
          navigationTargetId="archive-dom-navigation"
          onFailure={onSceneReady}
        >
          <Canvas
            aria-hidden="true"
            dpr={[1, 1.5]}
            frameloop={cinematicTour === null ? getSceneFrameLoop(reducedMotion) : 'always'}
            // Anti-aliasing is owned by the post-processing composer; enabling it
            // on the Canvas too makes both resolve MSAA and alias the shared
            // depth-stencil buffer, which flickers/blacks out the scene.
            // preserveDrawingBuffer lets the galaxy image export read the frame.
            gl={{ antialias: false, preserveDrawingBuffer: true }}
            onCreated={createBenchmarkSource}
          >
            {sceneContentMounted ? (
              <>
                <FirstFrameSignal
                  onReady={() => {
                    setSceneReady(true);
                    onSceneReady?.();
                  }}
                />
                {/* The opening fills the frame with the hole while shaders are
                    still compiling, and the chronicle starts there too. Judging
                    a device by that would strip the sky of detail it can draw
                    perfectly well a moment later. */}
                {!opening && !touring && (
                  <FpsDegradationMonitor
                    onWindowMeasured={onFpsWindowMeasured}
                    store={store}
                  />
                )}
                <SpaceScene
                  activeDragPayload={activeDragPayload}
                  cinematicTourStartedAtMs={cinematicTour?.startedAtMs ?? null}
                  constellationDraft={constellationDraft}
                  labelHostRef={labelHostRef}
                  onBlackholeDrop={requestBlackholeMove}
                  onBlackholeOpen={openBlackholeShelf}
                  onStarDragEnd={endStarDrag}
                  onStarDragStart={startStarDrag}
                  onOpened={endOpening}
                  opening={opening}
                  openingClock={openingClock}
                  pendingCameraRequest={pendingCameraRequest}
                  qualityLevel={qualityLevel}
                  reducedMotion={reducedMotion}
                  selectedGenres={selectedGenres}
                  selectedStarId={selectedStarId}
                  show={show}
                  store={store}
                  tourClock={tourClock}
                  viewModel={viewModel}
                />
              </>
            ) : null}
          </Canvas>
        </SceneErrorBoundary>
        {/* Every work here is already listed for assistive tech elsewhere. */}
        <div aria-hidden="true" className="sky-labels" ref={labelHostRef} />
      </section>

      {pendingMove !== null && (
        <ConfirmDialog
          affectedConstellationNames={pendingMove.affectedConstellationNames}
          confirmLabel="블랙홀 이동 실행"
          description={SOFT_DELETE_DESCRIPTION}
          onCancel={() => setPendingMove(null)}
          onConfirm={confirmBlackholeMove}
          title="블랙홀 이동 확인"
        />
      )}
    </>
  );
}
