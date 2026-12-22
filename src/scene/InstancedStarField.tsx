import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { DynamicDrawUsage, InstancedMesh, Object3D } from 'three';

import type { Genre, Star } from '../domain/models';
import { resolveGenreOpacity } from './genreSpotlight';
import { isTap, readPress, starHitRadius, type PointerPress } from './starPicking';
import { useThreeResourceTracking } from './threeResourceRegistry';
import { useVisibleElapsedSeconds } from './VisibilityClock';
import {
  createStarDragPayload,
  getRatingVisual,
  type StarDragPayload,
} from './starVisualModel';
import {
  createInstancedStarBuckets,
  resolveStarIdFromInstance,
  updateInstancedStarMatrices,
  type InstancedStarBucket,
} from './starRendererModel';

export interface InstancedStarFieldProps {
  stars: readonly Star[];
  hoveredStarId: string | null;
  selectedStarId: string | null;
  selectedGenres: ReadonlySet<Genre>;
  reducedMotion: boolean;
  onHoverChange: (starId: string | null) => void;
  onSelect: (starId: string) => void;
  onDragStart?: (payload: StarDragPayload) => void;
  onDragEnd?: (payload: StarDragPayload) => void;
}

type RatingInstancedMeshProps = Omit<InstancedStarFieldProps, 'stars'> & {
  bucket: InstancedStarBucket;
};

function RatingInstancedMesh({
  bucket,
  hoveredStarId,
  selectedStarId,
  selectedGenres,
  reducedMotion,
  onHoverChange,
  onSelect,
  onDragStart,
  onDragEnd,
}: RatingInstancedMeshProps) {
  const meshRef = useRef<InstancedMesh | null>(null);
  const trackMeshResources = useThreeResourceTracking<InstancedMesh>();
  const gl = useThree((state) => state.gl);
  const activeDragStarId = useRef<string | null>(null);
  const pressRef = useRef<PointerPress | null>(null);
  const elapsedVisibleSeconds = useVisibleElapsedSeconds();
  const temporaryObject = useMemo(() => new Object3D(), []);
  const starsById = useMemo(
    () => new Map(bucket.stars.map((star) => [star.id, star])),
    [bucket.stars],
  );
  const setMeshRef = useCallback((mesh: InstancedMesh | null) => {
    meshRef.current = mesh;
    trackMeshResources(mesh);
  }, [trackMeshResources]);

  const updateMatrices = useCallback((elapsedSeconds: number) => {
    const mesh = meshRef.current;
    if (mesh === null) return;
    updateInstancedStarMatrices(
      mesh,
      bucket,
      elapsedSeconds,
      hoveredStarId,
      temporaryObject,
      reducedMotion,
      (star) => (resolveGenreOpacity(star.genre, selectedGenres) > 0.5 ? 1 : 0),
    );
  }, [bucket, hoveredStarId, reducedMotion, selectedGenres, temporaryObject]);

  useLayoutEffect(() => {
    meshRef.current?.instanceMatrix.setUsage(DynamicDrawUsage);
    updateMatrices(elapsedVisibleSeconds.current);
  }, [elapsedVisibleSeconds, updateMatrices]);

  useFrame(() => updateMatrices(elapsedVisibleSeconds.current));

  const stopAndResolve = <TEvent extends Event,>(event: ThreeEvent<TEvent>) => {
    event.stopPropagation();
    return resolveStarIdFromInstance(bucket.instanceIdToStarId, event.instanceId);
  };
  const payloadOf = (starId: string) => {
    const star = starsById.get(starId);
    return star === undefined ? null : createStarDragPayload(star.id, star.position);
  };
  const setHover = (starId: string | null) => {
    onHoverChange(starId);
    gl.domElement.style.cursor = starId === null ? '' : 'pointer';
  };
  const endDrag = (event: ThreeEvent<PointerEvent>) => {
    const starId = stopAndResolve(event) ?? activeDragStarId.current;
    activeDragStarId.current = null;
    const payload = starId === null ? null : payloadOf(starId);
    if (payload !== null) onDragEnd?.(payload);
  };

  return (
    <instancedMesh
      args={[undefined, undefined, bucket.stars.length]}
      dispose={null}
      frustumCulled={false}
      name={`stars-instanced-rating-${bucket.rating}`}
      onClick={(event) => {
        const starId = stopAndResolve(event);
        if (starId !== null) onSelect(starId);
      }}
      onPointerCancel={(event) => {
        pressRef.current = null;
        endDrag(event);
      }}
      onPointerDown={(event) => {
        const starId = stopAndResolve(event);
        if (starId === null) return;
        pressRef.current = readPress(event);
        activeDragStarId.current = starId;
        const payload = payloadOf(starId);
        if (payload !== null) onDragStart?.(payload);
      }}
      onPointerMove={(event) => {
        const starId = stopAndResolve(event);
        if (starId !== null && starId !== hoveredStarId) setHover(starId);
      }}
      onPointerOut={(event) => {
        const starId = stopAndResolve(event);
        if (starId === null || hoveredStarId === starId) setHover(null);
      }}
      onPointerOver={(event) => {
        const starId = stopAndResolve(event);
        if (starId !== null) setHover(starId);
      }}
      onPointerUp={(event) => {
        const starId = stopAndResolve(event);
        const press = pressRef.current;
        pressRef.current = null;
        endDrag(event);
        if (starId !== null && isTap(press, event)) onSelect(starId);
      }}
      ref={setMeshRef}
      userData={{
        archiveObjectType: 'star-field',
        instanceIdToStarId: bucket.instanceIdToStarId,
        rating: bucket.rating,
        selectedStarId,
      }}
    >
      <sphereGeometry args={[starHitRadius(getRatingVisual(bucket.rating).radius), 12, 8]} />
      <meshBasicMaterial colorWrite={false} depthWrite={false} opacity={0} transparent />
    </instancedMesh>
  );
}

/**
 * The touchable half of a large archive (51 active works and up): one instanced
 * draw per rating instead of a mesh per star. `StarBodies` draws the suns, so
 * crossing the threshold changes how picking works and nothing you can see.
 */
export function InstancedStarField({
  stars,
  selectedStarId,
  ...interaction
}: InstancedStarFieldProps) {
  const buckets = useMemo(() => createInstancedStarBuckets(stars), [stars]);

  return (
    <group name="stars-instanced" userData={{ renderMode: 'instanced', selectedStarId }}>
      {buckets.map((bucket) => (
        <RatingInstancedMesh
          bucket={bucket}
          key={`${bucket.rating}:${bucket.stars.length}`}
          selectedStarId={selectedStarId}
          {...interaction}
        />
      ))}
    </group>
  );
}
