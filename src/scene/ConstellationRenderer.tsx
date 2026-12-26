import { Html, Line } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useCallback, useMemo, useRef, type ComponentRef } from 'react';
import type { Group, Object3D } from 'three';

import type { Constellation, ConstellationDraft, Star } from '../domain/models';
import {
  calculateConstellationLabelPosition,
  CONSTELLATION_NAME_FADE_SECONDS,
  createConstellationLineViewModels,
  sampleConstellationLinePoints,
  type ConstellationLineViewModel,
} from './constellationRendererModel';
import type { ChronicleShow } from './chronicleShow';
import { ConstellationLight, type ConstellationLightHandle } from './ConstellationLight';
import { getStarInstancePhase } from './starRendererModel';
import { getStarAppearance } from './starVisualModel';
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
  /** When it was joined, if that was while we were watching. */
  litSince: number | null;
  show: ChronicleShow | null;
}

/** In a chronicle a figure draws itself once its last star is alight. */
const FIGURE_AFTER_STAR_SECONDS = 0.7;

function ActiveConstellationLine({
  line,
  activeStars,
  reducedMotion,
  litSince,
  show,
}: ActiveConstellationLineProps) {
  const pick = useTapReveal();
  const hovered = pick.revealedId !== null;
  const trackLineResources = useThreeResourceTracking<Object3D>();
  const lightRef = useRef<ConstellationLightHandle | null>(null);
  const mainLineRef = useRef<LineHandle | null>(null);
  const labelGroupRef = useRef<Group>(null);
  const elapsedVisibleSeconds = useVisibleElapsedSeconds();
  const starColors = useMemo(() => activeStars.map(streamColor), [activeStars]);
  const cue = useMemo(() => (show === null ? null : {
    clock: show.clock,
    at: Math.max(...activeStars.map(({ id }) => show.chronicle.atById.get(id) ?? 0))
      + FIGURE_AFTER_STAR_SECONDS,
  }), [activeStars, show]);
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
        cue={cue}
        litSince={litSince}
        reducedMotion={reducedMotion}
        starColors={starColors}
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

/** The stream takes its colour from the stars it runs between. */
function streamColor(star: Star): string {
  return getStarAppearance(star.id, star.rating, star.genre, star.rewatchCount ?? 0).color;
}

/** The figure being joined: each star picked sends light on to the next. */
function DraftStream({ stars, reducedMotion }: { stars: readonly Star[]; reducedMotion: boolean }) {
  const elapsedVisibleSeconds = useVisibleElapsedSeconds();
  const lightRef = useRef<ConstellationLightHandle | null>(null);
  const starColors = useMemo(() => stars.map(streamColor), [stars]);
  // Only the stretch to the star just picked is new.
  const litSince = useMemo(
    () => (stars.length === 0 ? null : elapsedVisibleSeconds.current),
    [elapsedVisibleSeconds, stars.length],
  );
  useFrame(() => {
    lightRef.current?.setPoints(
      sampleConstellationLinePoints(stars, elapsedVisibleSeconds.current, reducedMotion),
    );
  });
  return (
    <group
      name="constellation-draft-preview"
      userData={{ archiveObjectType: 'constellation-draft-preview' }}
    >
      <ConstellationLight
        color="#cfe0ff"
        elapsed={elapsedVisibleSeconds}
        handle={lightRef}
        hovered
        litSegments={stars.length - 2}
        litSince={litSince}
        phase={0.5}
        reducedMotion={reducedMotion}
        starColors={starColors}
      />
    </group>
  );
}

export interface ConstellationRendererProps {
  stars: readonly Star[];
  constellations: readonly Constellation[];
  draft: Readonly<ConstellationDraft>;
  reducedMotion: boolean;
  show?: ChronicleShow | null;
}

export function ConstellationRenderer({
  stars,
  constellations,
  draft,
  reducedMotion,
  show = null,
}: ConstellationRendererProps) {
  const lines = useMemo(
    () => createConstellationLineViewModels(constellations, stars),
    [constellations, stars],
  );
  const starsById = useMemo(
    () => new Map(stars.map((star) => [star.id, star] as const)),
    [stars],
  );
  const draftStars = useMemo(
    () => (draft.active ? draft.starIds.flatMap((id) => starsById.get(id) ?? []) : []),
    [draft.active, draft.starIds, starsById],
  );
  // Whatever is here on the first look has always been here. Joined after
  // that, light has to run its length before it is a constellation.
  const elapsedVisibleSeconds = useVisibleElapsedSeconds();
  const joinedAt = useRef<Map<string, number | null> | null>(null);
  const litSince = useMemo(() => {
    const before = joinedAt.current;
    const now = new Map(lines.map(({ id }) => [
      id,
      before === null ? null : before.has(id) ? before.get(id)! : elapsedVisibleSeconds.current,
    ] as const));
    joinedAt.current = now;
    return now;
  }, [elapsedVisibleSeconds, lines]);

  return (
    <group
      name="constellations"
      userData={{
        activeLineCount: lines.length,
        draftPreviewVisible: draftStars.length >= 2,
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
          litSince={litSince.get(line.id) ?? null}
          reducedMotion={reducedMotion}
          show={show}
        />
      ))}
      {draftStars.length >= 2 && (
        <DraftStream key={draftStars[0]!.id} reducedMotion={reducedMotion} stars={draftStars} />
      )}
    </group>
  );
}
