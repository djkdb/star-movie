import { Html, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useCallback, useMemo, useRef, type ComponentRef } from 'react';
import type { Group, Object3D } from 'three';

import type { Constellation, ConstellationDraft, Star } from '../domain/models';
import {
  calculateConstellationLabelPosition,
  CONSTELLATION_NAME_FADE_SECONDS,
  createConstellationDraftPreviewPoints,
  createConstellationLineViewModels,
  sampleConstellationLinePoints,
  type ConstellationLineViewModel,
} from './constellationRendererModel';
import { ConstellationLight, type ConstellationLightHandle } from './ConstellationLight';
import { getStarInstancePhase } from './starRendererModel';
import { useThreeResourceTracking } from './threeResourceRegistry';
import { useTapReveal } from './useTapReveal';
import { useVisibleElapsedSeconds } from './VisibilityClock';

/** A finger needs far more to aim at than a two-pixel line. */
const CONSTELLATION_HIT_WIDTH_PX = 18;

type LineHandle = ComponentRef<typeof Line>;

interface ActiveConstellationLineProps {
  line: ConstellationLineViewModel;
  activeStars: readonly Star[];
  reducedMotion: boolean;
}

function ActiveConstellationLine({
  line,
  activeStars,
  reducedMotion,
}: ActiveConstellationLineProps) {
  const pick = useTapReveal();
  const hovered = pick.revealedId !== null;
  const trackLineResources = useThreeResourceTracking<Object3D>();
  const lightRef = useRef<ConstellationLightHandle | null>(null);
  const mainLineRef = useRef<LineHandle | null>(null);
  const labelGroupRef = useRef<Group>(null);
  const elapsedVisibleSeconds = useVisibleElapsedSeconds();
  const phase = (getStarInstancePhase(line.id) / (Math.PI * 2)) % 1;

  const setMainRef = useCallback((node: LineHandle | null) => {
    mainLineRef.current = node;
    trackLineResources(node);
  }, [trackLineResources]);

  useFrame(() => {
    const points = sampleConstellationLinePoints(
      activeStars,
      elapsedVisibleSeconds.current,
      reducedMotion,
    );
    if (points.length < 2) return;
    const flat = points.flat();
    lightRef.current?.setPoints(points);
    mainLineRef.current?.geometry.setPositions(flat);
    const label = calculateConstellationLabelPosition(points);
    labelGroupRef.current?.position.set(label[0], label[1], label[2]);
  });

  return (
    <group
      name={`constellation-${line.id}`}
      userData={{
        activeStarIds: line.activeStarIds,
        archiveObjectType: 'constellation',
        constellationId: line.id,
      }}
    >
      <ConstellationLight
        color={line.color}
        elapsed={elapsedVisibleSeconds}
        handle={lightRef}
        hovered={hovered}
        phase={phase}
        reducedMotion={reducedMotion}
        segments={line.points.length - 1}
      />
      {/* Picking only: wider than anything drawn, and never drawn itself. */}
      <Line
        {...pick.handlersFor(line.id)}
        color={line.color}
        lineWidth={CONSTELLATION_HIT_WIDTH_PX}
        points={line.points}
        ref={setMainRef}
        toneMapped={false}
        userData={{
          archiveObjectType: 'active-constellation-line',
          constellationId: line.id,
        }}
        visible={false}
      />
      <group ref={labelGroupRef} position={line.labelPosition}>
      <Html
        center
        style={{
          opacity: hovered ? 1 : 0,
          pointerEvents: 'none',
          transition: `opacity ${CONSTELLATION_NAME_FADE_SECONDS}s ease`,
          visibility: hovered ? 'visible' : 'hidden',
          transitionProperty: 'opacity, visibility',
          transitionDuration: `${CONSTELLATION_NAME_FADE_SECONDS}s, 0s`,
          transitionDelay: hovered
            ? '0s, 0s'
            : `0s, ${CONSTELLATION_NAME_FADE_SECONDS}s`,
        }}
        wrapperClass="constellation-name-label-anchor"
      >
        <span className="constellation-name-label" role="tooltip">
          {line.name}
        </span>
      </Html>
      </group>
    </group>
  );
}

export interface ConstellationRendererProps {
  stars: readonly Star[];
  constellations: readonly Constellation[];
  draft: Readonly<ConstellationDraft>;
  reducedMotion: boolean;
}

export function ConstellationRenderer({
  stars,
  constellations,
  draft,
  reducedMotion,
}: ConstellationRendererProps) {
  const lines = useMemo(
    () => createConstellationLineViewModels(constellations, stars),
    [constellations, stars],
  );
  const starsById = useMemo(
    () => new Map(stars.map((star) => [star.id, star] as const)),
    [stars],
  );
  const previewPoints = useMemo(
    () => draft.active
      ? createConstellationDraftPreviewPoints(draft.starIds, stars)
      : [],
    [draft.active, draft.starIds, stars],
  );

  return (
    <group
      name="constellations"
      userData={{
        activeLineCount: lines.length,
        draftPreviewVisible: previewPoints.length >= 2,
      }}
    >
      {lines.map((line) => (
        <ActiveConstellationLine
          activeStars={line.activeStarIds.flatMap((id) => {
            const star = starsById.get(id);
            return star === undefined ? [] : [star];
          })}
          key={line.id}
          line={line}
          reducedMotion={reducedMotion}
        />
      ))}
      {previewPoints.length >= 2 && (
        <Line
          color="#ffffff"
          dashed
          dashScale={1.5}
          gapSize={0.45}
          lineWidth={2}
          name="constellation-draft-preview"
          opacity={0.8}
          points={previewPoints}
          transparent
          toneMapped={false}
          userData={{ archiveObjectType: 'constellation-draft-preview' }}
        />
      )}
    </group>
  );
}
