import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { Group } from 'three';

import type { Genre, QualityLevel, Star } from '../domain/models';
import type { ChronicleShow } from './chronicleShow';
import { resolveGenreOpacity } from './genreSpotlight';
import { IndividualStarMesh } from './IndividualStarMesh';
import { InstancedStarField } from './InstancedStarField';
import { StarBodies } from './StarBodies';
import { getStarInstancePhase, getStarRenderMode } from './starRendererModel';
import { useVisibleElapsedSeconds } from './VisibilityClock';
import {
  getRatingVisual,
  sampleStarRenderTransform,
  STAR_HOVER_SCALE,
  STAR_LABEL_FADE_SECONDS,
  type StarDragPayload,
} from './starVisualModel';

export interface StarRendererProps {
  stars: readonly Star[];
  selectedStarId: string | null;
  selectedGenres: ReadonlySet<Genre>;
  reducedMotion: boolean;
  qualityLevel?: QualityLevel;
  onSelect: (starId: string) => void;
  onDragStart?: (payload: StarDragPayload) => void;
  onDragEnd?: (payload: StarDragPayload) => void;
  show?: ChronicleShow | null;
  /** Kept up to date with the star under the pointer, without a re-render. */
  hoveredRef?: MutableRefObject<string | null>;
}

/** One title label for the whole sky, carried to whichever star is hovered. */
function StarLabel({
  star,
  visible,
  reducedMotion,
}: {
  star: Star;
  visible: boolean;
  reducedMotion: boolean;
}) {
  const groupRef = useRef<Group>(null);
  const elapsedVisibleSeconds = useVisibleElapsedSeconds();
  useFrame(() => {
    const { position } = sampleStarRenderTransform(
      star,
      elapsedVisibleSeconds.current,
      getStarInstancePhase(star.id),
      true,
      reducedMotion,
    );
    groupRef.current?.position.set(
      position.x,
      position.y + getRatingVisual(star.rating).radius * STAR_HOVER_SCALE + 0.65,
      position.z,
    );
  });

  return (
    <group ref={groupRef}>
      <Html
        center
        style={{
          opacity: visible ? 1 : 0,
          pointerEvents: 'none',
          transition: `opacity ${STAR_LABEL_FADE_SECONDS}s ease`,
          visibility: visible ? 'visible' : 'hidden',
          transitionProperty: 'opacity, visibility',
          transitionDuration: `${STAR_LABEL_FADE_SECONDS}s, 0s`,
          transitionDelay: visible ? '0s, 0s' : `0s, ${STAR_LABEL_FADE_SECONDS}s`,
        }}
        wrapperClass="star-title-label-anchor"
      >
        <span className="star-title-label" role="tooltip">{star.title}</span>
      </Html>
    </group>
  );
}

/**
 * Draws the suns once for every archive size and swaps only the picking layer
 * underneath. Selection and camera requests stay ID-based in the parent runtime
 * store, so a 50↔51 transition cannot reset either state.
 */
export function StarRenderer({
  stars,
  selectedStarId,
  selectedGenres,
  reducedMotion,
  qualityLevel = 'full',
  onSelect,
  onDragStart,
  onDragEnd,
  show = null,
  hoveredRef,
}: StarRendererProps) {
  const [hoveredStarId, setHoveredStarId] = useState<string | null>(null);
  const [labelStarId, setLabelStarId] = useState<string | null>(null);
  const changeHover = useCallback((starId: string | null) => {
    setHoveredStarId(starId);
    if (hoveredRef !== undefined) hoveredRef.current = starId;
    // The label keeps its last star while it fades, instead of blanking.
    if (starId !== null) setLabelStarId(starId);
  }, [hoveredRef]);

  useEffect(() => {
    if (hoveredStarId !== null && !stars.some(({ id }) => id === hoveredStarId)) {
      setHoveredStarId(null);
    }
  }, [hoveredStarId, stars]);

  const labelStar = labelStarId === null
    ? undefined
    : stars.find(({ id }) => id === labelStarId);

  return (
    <>
      <StarBodies
        hoveredStarId={hoveredStarId}
        qualityLevel={qualityLevel}
        reducedMotion={reducedMotion}
        selectedGenres={selectedGenres}
        selectedStarId={selectedStarId}
        show={show}
        stars={stars}
      />
      {getStarRenderMode(stars.length) === 'instanced' ? (
        <InstancedStarField
          hoveredStarId={hoveredStarId}
          onDragEnd={onDragEnd}
          onDragStart={onDragStart}
          onHoverChange={changeHover}
          onSelect={onSelect}
          reducedMotion={reducedMotion}
          selectedGenres={selectedGenres}
          selectedStarId={selectedStarId}
          stars={stars}
        />
      ) : (
        <group name="stars-individual" userData={{ renderMode: 'individual', selectedStarId }}>
          {stars.map((star) => (
            <IndividualStarMesh
              hovered={hoveredStarId === star.id}
              key={star.id}
              onDragEnd={onDragEnd}
              onDragStart={onDragStart}
              onHoverChange={changeHover}
              onSelect={onSelect}
              opacity={resolveGenreOpacity(star.genre, selectedGenres)}
              reducedMotion={reducedMotion}
              selected={selectedStarId === star.id}
              star={star}
            />
          ))}
        </group>
      )}
      {labelStar !== undefined && (
        <StarLabel
          reducedMotion={reducedMotion}
          star={labelStar}
          visible={hoveredStarId === labelStar.id}
        />
      )}
    </>
  );
}
