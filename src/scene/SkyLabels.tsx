import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { PerspectiveCamera, Vector3, type Object3D } from 'three';

import type { Genre, Star } from '../domain/models';
import type { ChronicleShow } from './chronicleShow';
import {
  chooseLabels,
  estimateLabelWidth,
  labelText,
  labelTop,
  NEAR_RADIUS,
  type LabelArea,
  type LabelCandidate,
  type StarOnScreen,
} from './skyLabelModel';
import { getStarInstancePhase } from './starRendererModel';
import { getRatingVisual, sampleStarRenderTransform } from './starVisualModel';
import { useVisibleElapsedSeconds } from './VisibilityClock';

const FONT_PX = 12;
const PHONE_WIDTH = 768;
/** Pulled back past this, the stars are a cluster and names would be litter. */
const FARTHEST = 210;
/** How often the choice is made again; following the stars is every frame. */
const CHOOSE_EVERY_SECONDS = 0.35;
/** A name being read is not taken away for a slightly better one. */
const LOYALTY = 1.6;
/** During a chronicle, how long a star that just caught light is named. */
const ANNOUNCE_SECONDS = 1.9;

export interface VisibleSkyLabel {
  text: string;
  /** Where the name sits, as a share of the canvas, and how solid it is. */
  x: number;
  y: number;
  opacity: number;
}

let shown: VisibleSkyLabel[] = [];

/** The names in view this frame, for the clip that has to draw them itself. */
export function getVisibleSkyLabels(): readonly VisibleSkyLabel[] {
  return shown;
}

export interface SkyLabelsProps {
  stars: readonly Star[];
  selectedGenres: ReadonlySet<Genre>;
  /** Nothing is named while one work is being read, or a constellation drawn. */
  quiet: boolean;
  /** Already carrying its own name, because the pointer is on it. */
  hoveredRef: RefObject<string | null>;
  hostRef: RefObject<HTMLElement | null>;
  /** Something that drifts with the sky, to follow the pointer's parallax. */
  originRef: RefObject<Object3D | null>;
  show: ChronicleShow | null;
  reducedMotion: boolean;
}

interface Name {
  element: HTMLSpanElement;
  text: string;
  width: number;
  opacity: number;
  wanted: boolean;
}

const point = new Vector3();
const origin = new Vector3();

/** The work whose name is written where a finger came down, if any. */
export function labelledStarAt(host: HTMLElement | null, x: number, y: number): string | null {
  const slop = 8;
  for (const element of host?.querySelectorAll<HTMLElement>('[data-star]') ?? []) {
    if (Number(element.style.opacity) < 0.5) continue;
    const box = element.getBoundingClientRect();
    if (x >= box.left - slop && x <= box.right + slop && y >= box.top - slop && y <= box.bottom + slop) {
      return element.dataset.star ?? null;
    }
  }
  return null;
}

/** Writes a few film titles beside their stars, in the page above the canvas. */
export function SkyLabels({
  stars,
  selectedGenres,
  quiet,
  hoveredRef,
  hostRef,
  originRef,
  show,
  reducedMotion,
}: SkyLabelsProps) {
  const size = useThree((state) => state.size);
  const elapsed = useVisibleElapsedSeconds();
  const names = useRef(new Map<string, Name>());
  const chosenAt = useRef(-1);
  const byId = useMemo(() => new Map(stars.map((star) => [star.id, star])), [stars]);

  useEffect(() => {
    const live = names.current;
    return () => {
      live.forEach(({ element }) => element.remove());
      live.clear();
      shown = [];
    };
  }, []);

  useFrame(({ camera }, delta) => {
    const host = hostRef.current;
    if (host === null || !(camera instanceof PerspectiveCamera)) return;
    camera.updateMatrixWorld();
    originRef.current?.getWorldPosition(origin);
    const pixels = (size.height / 2) / Math.tan((camera.fov * Math.PI) / 360);

    const place = (star: Star) => {
      const { position } = sampleStarRenderTransform(
        star, elapsed.current, getStarInstancePhase(star.id), false, reducedMotion,
      );
      point.set(position.x, position.y, position.z).add(origin);
      const distance = point.distanceTo(camera.position);
      point.project(camera);
      return {
        x: (point.x * 0.5 + 0.5) * size.width,
        y: (0.5 - point.y * 0.5) * size.height,
        radius: (getRatingVisual(star.rating).radius * pixels) / Math.max(distance, 1),
        distance,
        ahead: point.z > -1 && point.z < 1,
      };
    };

    const seconds = show?.clock.current ?? 0;
    const now = elapsed.current;
    if (show !== null || now - chosenAt.current > CHOOSE_EVERY_SECONDS || now < chosenAt.current) {
      chosenAt.current = now;
      const phone = size.width < PHONE_WIDTH;
      const area: LabelArea = phone
        ? { left: 10, right: size.width - 10, top: 64, bottom: size.height - 96 }
        : { left: 24, right: size.width - 116, top: 72, bottom: size.height - 40 };
      const candidates: LabelCandidate[] = [];
      const inView: StarOnScreen[] = [];
      if (!quiet) {
        for (const star of stars) {
          if (star.id === hoveredRef.current) continue;
          if (selectedGenres.size > 0 && !selectedGenres.has(star.genre)) continue;
          const at = place(star);
          if (at.ahead && show === null) inView.push({ id: star.id, x: at.x, y: at.y, radius: at.radius });
          let weight: number;
          if (show !== null) {
            const since = seconds - (show.chronicle.atById.get(star.id) ?? Infinity);
            if (since < 0 || since > ANNOUNCE_SECONDS) continue;
            weight = (names.current.get(star.id)?.wanted === true ? 10 : 0) + since;
          } else {
            weight = star.rating * 0.8
              + Math.min(3, at.radius / 18)
              + Math.sin(now * 0.11 + getStarInstancePhase(star.id) * 7) * 2.2
              + (names.current.get(star.id)?.wanted === true ? LOYALTY : 0);
          }
          if (!at.ahead || (show === null && at.distance > FARTHEST)) continue;
          const text = labelText(star.title);
          candidates.push({
            id: star.id, x: at.x, y: at.y, radius: at.radius, weight,
            width: estimateLabelWidth(text, FONT_PX),
          });
        }
      }
      const chosen = new Set(chooseLabels(
        candidates, area, show !== null || phone ? 5 : 8, inView,
      ));
      names.current.forEach((name, id) => { name.wanted = chosen.has(id); });
      for (const id of chosen) {
        if (names.current.has(id)) continue;
        const element = document.createElement('span');
        const text = labelText(byId.get(id)!.title);
        element.textContent = text;
        element.dataset.star = id;
        host.append(element);
        names.current.set(id, {
          element, text, width: estimateLabelWidth(text, FONT_PX), opacity: 0, wanted: true,
        });
      }
    }

    shown = [];
    names.current.forEach((name, id) => {
      const star = byId.get(id);
      const target = name.wanted && star !== undefined ? 1 : 0;
      const pace = show !== null ? 8 : target === 1 ? 2.6 : 3.4;
      name.opacity += (target - name.opacity) * (reducedMotion ? 1 : 1 - Math.exp(-pace * delta));
      if (star === undefined || (target === 0 && name.opacity < 0.02)) {
        name.element.remove();
        names.current.delete(id);
        return;
      }
      const at = place(star);
      const top = labelTop(at);
      const opacity = at.ahead ? name.opacity : 0;
      name.element.dataset.near = String(at.radius > NEAR_RADIUS);
      name.element.style.opacity = opacity.toFixed(3);
      name.element.style.transform = `translate3d(${at.x.toFixed(1)}px, ${top.toFixed(1)}px, 0) translateX(-50%)`;
      shown.push({ text: name.text, x: at.x / size.width, y: top / size.height, opacity });
    });
  });

  return null;
}
