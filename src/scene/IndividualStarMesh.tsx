import type { ThreeEvent } from '@react-three/fiber';
import { useFrame, useThree } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import type { Group } from 'three';

import type { Star } from '../domain/models';
import { isTap, readPress, starHitRadius, type PointerPress } from './starPicking';
import { getStarInstancePhase } from './starRendererModel';
import { useVisibleElapsedSeconds } from './VisibilityClock';
import {
  createStarDragPayload,
  getRatingVisual,
  sampleStarRenderTransform,
  STAR_HOVER_SCALE,
  STAR_IDLE_SCALE,
  type StarDragPayload,
} from './starVisualModel';

export interface IndividualStarMeshProps {
  star: Star;
  selected?: boolean;
  hovered?: boolean;
  opacity?: number;
  reducedMotion?: boolean;
  onHoverChange: (starId: string | null) => void;
  onSelect: (starId: string) => void;
  onDragStart?: (payload: StarDragPayload) => void;
  onDragEnd?: (payload: StarDragPayload) => void;
}

/**
 * The touchable half of a star, used for archives of at most 50 active works.
 * `StarBodies` draws the sun itself; this is the invisible sphere around it
 * that takes hovers, clicks, taps, and drags.
 */
export function IndividualStarMesh({
  star,
  selected = false,
  hovered = false,
  opacity = 1,
  reducedMotion = false,
  onHoverChange,
  onSelect,
  onDragStart,
  onDragEnd,
}: IndividualStarMeshProps) {
  const groupRef = useRef<Group>(null);
  const pressRef = useRef<PointerPress | null>(null);
  const elapsedVisibleSeconds = useVisibleElapsedSeconds();
  const gl = useThree((state) => state.gl);
  const phaseSeed = useMemo(() => getStarInstancePhase(star.id), [star.id]);
  const dragPayload = useMemo(
    () => createStarDragPayload(star.id, star.position),
    [star.id, star.position],
  );

  useFrame(() => {
    const group = groupRef.current;
    if (group === null) return;
    const { position } = sampleStarRenderTransform(
      star,
      elapsedVisibleSeconds.current,
      phaseSeed,
      hovered,
      reducedMotion,
    );
    group.position.set(position.x, position.y, position.z);
  });

  const stop = (event: ThreeEvent<PointerEvent>) => event.stopPropagation();

  return (
    <group
      ref={groupRef}
      position={[star.position.x, star.position.y, star.position.z]}
      scale={hovered ? STAR_HOVER_SCALE : STAR_IDLE_SCALE}
      userData={{ archiveObjectType: 'star', starId: star.id, dragPayload }}
    >
      {/* Unmounted rather than hidden: three.js raycasts straight through
          `visible={false}`, so a star the genre filter had taken out of the
          sky could still be hovered and opened by clicking empty space. */}
      {opacity > 0.5 && <mesh
        name={`star-hit-${star.id}`}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(star.id);
        }}
        onPointerCancel={(event) => {
          stop(event);
          pressRef.current = null;
          onDragEnd?.(dragPayload);
        }}
        onPointerDown={(event) => {
          stop(event);
          pressRef.current = readPress(event);
          onDragStart?.(dragPayload);
        }}
        onPointerOut={(event) => {
          stop(event);
          onHoverChange(null);
          gl.domElement.style.cursor = '';
        }}
        onPointerOver={(event) => {
          stop(event);
          onHoverChange(star.id);
          gl.domElement.style.cursor = 'pointer';
        }}
        onPointerUp={(event) => {
          stop(event);
          onDragEnd?.(dragPayload);
          const press = pressRef.current;
          pressRef.current = null;
          if (isTap(press, event)) onSelect(star.id);
        }}
        userData={{
          archiveObjectType: 'star-hit',
          rating: star.rating,
          selected,
          starId: star.id,
        }}
      >
        <sphereGeometry args={[starHitRadius(getRatingVisual(star.rating).radius), 12, 8]} />
        <meshBasicMaterial colorWrite={false} depthWrite={false} opacity={0} transparent />
      </mesh>}
    </group>
  );
}
