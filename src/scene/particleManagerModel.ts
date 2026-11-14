import type { PlanetRarity, RuntimeEvent, Vec3 } from '../domain/models';
import { RARITY_COLORS } from '../domain/planetCatalog';

export const FIREWORK_PARTICLE_RANGE = [1000, 1500] as const;
/** Full show: rocket ascent, burst, figure formation, hover, and dissolve. */
export const FIREWORK_DURATION_SECONDS = 6.5;

/** Default spark color when a firework carries no genre tint. */
export const DEFAULT_FIREWORK_COLOR = '#ffe27a';

/** Warm-gold celebration color for achievement fireworks. */
export const ACHIEVEMENT_FIREWORK_COLOR = '#ffd27a';

/**
 * The figure a celebration firework forms once its sparks settle, drone-show
 * style: a giant star for new works, a ringed planet for gacha pulls, and a
 * crown for achievements.
 */
export type FireworkShape = 'star' | 'planet' | 'crown' | 'peony' | 'ring';

/**
 * The sky-wide fireworks festival: classic round shells (peony) and rings,
 * staggered across the view so they bloom one after another among the planets
 * instead of as a single figure. Offsets are in stage units (camera right / up)
 * at the backdrop distance; delays are seconds after the button is pressed.
 */
export const FIREWORKS_FESTIVAL: readonly {
  delay: number;
  x: number;
  y: number;
  shape: 'peony' | 'ring';
  color: string;
}[] = [
  { delay: 0.0, x: -60, y: -15, shape: 'peony', color: '#ffd27a' },
  { delay: 0.7, x: 70, y: 15, shape: 'peony', color: '#f472b6' },
  { delay: 1.5, x: 0, y: 40, shape: 'ring', color: '#5eead4' },
  { delay: 2.4, x: -95, y: 30, shape: 'peony', color: '#a78bfa' },
  { delay: 3.1, x: 100, y: -30, shape: 'peony', color: '#60a5fa' },
  { delay: 3.9, x: 20, y: -20, shape: 'peony', color: '#fb923c' },
  { delay: 4.8, x: -40, y: 55, shape: 'ring', color: '#fde047' },
  { delay: 5.6, x: 85, y: 50, shape: 'peony', color: '#f87171' },
  { delay: 6.4, x: -100, y: -25, shape: 'peony', color: '#34d399' },
  { delay: 7.1, x: 40, y: 25, shape: 'ring', color: '#f9a8d4' },
  // The finale: a quick volley across the whole sky.
  { delay: 8.2, x: -80, y: 5, shape: 'peony', color: '#ffd27a' },
  { delay: 8.5, x: 80, y: 5, shape: 'peony', color: '#93c5fd' },
  { delay: 8.8, x: 0, y: 60, shape: 'peony', color: '#f472b6' },
  { delay: 9.1, x: -35, y: -25, shape: 'ring', color: '#c4b5fd' },
  { delay: 9.4, x: 45, y: -30, shape: 'ring', color: '#fdba74' },
  { delay: 9.8, x: 0, y: 10, shape: 'peony', color: '#ffffff' },
];

/**
 * Genre → firework tint, mirroring each genre galaxy's primary color so a burst
 * instantly reads as "another SF work", "another romance", and so on.
 */
export const GENRE_FIREWORK_COLORS: Readonly<Record<string, string>> = {
  SF: '#3B82F6',
  로맨스: '#F472B6',
  스릴러: '#DC2626',
  드라마: '#F59E0B',
  애니: '#A855F7',
  코미디: '#FDE047',
  액션: '#F97316',
  기타: '#14B8A6',
};

export const METEOR_SHOWER_TRAIL_RANGE = [2, 3] as const;
export const METEOR_SHOWER_DURATION_SECONDS = 1.5;
export const ASTEROID_DEBRIS_RANGE = [20, 40] as const;
export const ASTEROID_IMPACT_DURATION_SECONDS = 0.8;
export const BLACKHOLE_SPIRAL_DURATION_SECONDS = 1.2;
export const BLACKHOLE_SPIRAL_ROTATIONS = 2;
export const BACKGROUND_METEOR_INTERVAL_SECONDS = [15, 40] as const;
export const BACKGROUND_METEOR_DURATION_SECONDS = [1.1, 1.9] as const;

export type ParticleEffectKind =
  | 'fireworks'
  | 'meteor-shower'
  | 'asteroid-impact'
  | 'blackhole-spiral'
  | 'restore-pulse'
  | 'milestone-celebration'
  | 'achievement-celebration'
  | 'background-meteor';

export interface ParticleEffectDescriptor {
  id: string;
  sourceEventId: string;
  kind: ParticleEffectKind;
  origin: Vec3;
  particleCount: number;
  trailCount: number;
  durationSeconds: number;
  rotations: number;
  seed: number;
  scaleFrom: number;
  scaleTo: number;
  /** Hex tint for genre-colored fireworks; renderers fall back when absent. */
  color?: string;
  /** The figure this firework's sparks form; renderers default to 'star'. */
  shape?: FireworkShape;
  /**
   * 'archive' marks a whole-sky celebration: renderers stage it as a giant
   * backdrop figure instead of a burst at the work's own position.
   */
  celebrationScope?: 'single' | 'archive';
  /** Seconds to wait before this effect starts (festival shells go up in turn). */
  delaySeconds?: number;
  /** Stage-space offset (camera right / up) from the straight-ahead backdrop spot. */
  stageOffset?: { x: number; y: number };
}

export interface ParticleTimer {
  setTimeout(callback: () => void, delayMs: number): number;
  clearTimeout(timerId: number): void;
}

export interface DisposableEffectResource {
  dispose(): void;
}

export type EffectResourceKind = 'geometry' | 'material' | 'texture';

export interface DisposalDiagnostic {
  effectId: string;
  resourceKind: EffectResourceKind;
  attempts: 2;
  message: string;
  resource: DisposableEffectResource;
}

interface EffectRegistryEntry {
  resources: Array<{
    kind: EffectResourceKind;
    resource: DisposableEffectResource;
  }>;
  timers: Set<number>;
  animations: Set<() => void>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Owns every imperative reference created for a running effect. */
export class EffectLifecycleRegistry {
  private readonly entries = new Map<string, EffectRegistryEntry>();
  private readonly quarantinedResources = new WeakSet<DisposableEffectResource>();
  private readonly diagnostics: DisposalDiagnostic[] = [];

  constructor(
    private readonly timer: ParticleTimer,
    private readonly reportDiagnostic: (diagnostic: DisposalDiagnostic) => void = () => undefined,
  ) {}

  open(effectId: string): void {
    if (!this.entries.has(effectId)) {
      this.entries.set(effectId, {
        resources: [],
        timers: new Set(),
        animations: new Set(),
      });
    }
  }

  addResource(
    effectId: string,
    resourceKind: EffectResourceKind,
    resource: DisposableEffectResource,
  ): boolean {
    if (this.quarantinedResources.has(resource)) return false;
    const entry = this.entries.get(effectId);
    if (entry === undefined) {
      this.disposeWithRetry(effectId, resourceKind, resource);
      return false;
    }
    if (entry.resources.some(({ resource: current }) => current === resource)) {
      return true;
    }
    entry.resources.push({ kind: resourceKind, resource });
    return true;
  }

  addTimer(effectId: string, timerId: number): void {
    this.entries.get(effectId)?.timers.add(timerId);
  }

  addAnimation(effectId: string, cancel: () => void): void {
    this.entries.get(effectId)?.animations.add(cancel);
  }

  cleanup(effectId: string): void {
    const entry = this.entries.get(effectId);
    if (entry === undefined) return;
    this.entries.delete(effectId);

    for (const timerId of entry.timers) this.timer.clearTimeout(timerId);
    entry.timers.clear();
    for (const cancel of entry.animations) {
      try {
        cancel();
      } catch {
        // A failed cancellation must not prevent owned GPU resources from being released.
      }
    }
    entry.animations.clear();
    for (const { kind, resource } of entry.resources) {
      this.disposeWithRetry(effectId, kind, resource);
    }
    entry.resources.length = 0;
  }

  cleanupAll(): void {
    for (const effectId of [...this.entries.keys()]) this.cleanup(effectId);
  }

  isQuarantined(resource: DisposableEffectResource): boolean {
    return this.quarantinedResources.has(resource);
  }

  getDisposalDiagnostics(): readonly DisposalDiagnostic[] {
    return this.diagnostics;
  }

  snapshot(): {
    effectCount: number;
    resourceCount: number;
    timerCount: number;
    animationCount: number;
    quarantineCount: number;
  } {
    let resourceCount = 0;
    let timerCount = 0;
    let animationCount = 0;
    for (const entry of this.entries.values()) {
      resourceCount += entry.resources.length;
      timerCount += entry.timers.size;
      animationCount += entry.animations.size;
    }
    return {
      effectCount: this.entries.size,
      resourceCount,
      timerCount,
      animationCount,
      quarantineCount: this.diagnostics.length,
    };
  }

  private disposeWithRetry(
    effectId: string,
    resourceKind: EffectResourceKind,
    resource: DisposableEffectResource,
  ): void {
    try {
      resource.dispose();
      return;
    } catch {
      // Requirement 11.10: retry immediately once before isolating the resource.
    }

    try {
      resource.dispose();
    } catch (error) {
      this.quarantinedResources.add(resource);
      const diagnostic: DisposalDiagnostic = {
        effectId,
        resourceKind,
        attempts: 2,
        message: errorMessage(error),
        resource,
      };
      this.diagnostics.push(diagnostic);
      this.reportDiagnostic(diagnostic);
    }
  }
}

function finiteUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(0.999999999999, Math.max(0, value));
}

function randomBetween(random: () => number, minimum: number, maximum: number): number {
  return minimum + finiteUnit(random()) * (maximum - minimum);
}

function randomInteger(random: () => number, minimum: number, maximum: number): number {
  return Math.floor(randomBetween(random, minimum, maximum + 1));
}

function positionFromPayload(payload: Readonly<Record<string, unknown>>): Vec3 {
  const candidate = payload.position;
  if (
    typeof candidate === 'object' &&
    candidate !== null &&
    'x' in candidate &&
    'y' in candidate &&
    'z' in candidate &&
    typeof candidate.x === 'number' &&
    typeof candidate.y === 'number' &&
    typeof candidate.z === 'number' &&
    Number.isFinite(candidate.x) &&
    Number.isFinite(candidate.y) &&
    Number.isFinite(candidate.z)
  ) {
    return { x: candidate.x, y: candidate.y, z: candidate.z };
  }
  return { x: 0, y: 0, z: 0 };
}

function descriptor(
  event: RuntimeEvent,
  kind: ParticleEffectKind,
  index: number,
  random: () => number,
  values: Partial<Omit<ParticleEffectDescriptor, 'id' | 'sourceEventId' | 'kind' | 'origin' | 'seed'>>,
): ParticleEffectDescriptor {
  return {
    id: `${event.id}:${kind}:${index}`,
    sourceEventId: event.id,
    kind,
    origin: positionFromPayload(event.payload),
    particleCount: values.particleCount ?? 0,
    trailCount: values.trailCount ?? 0,
    durationSeconds: values.durationSeconds ?? 1,
    rotations: values.rotations ?? 0,
    seed: Math.floor(finiteUnit(random()) * 0x1_0000_0000) >>> 0,
    scaleFrom: values.scaleFrom ?? 1,
    scaleTo: values.scaleTo ?? 1,
    ...(values.color === undefined ? {} : { color: values.color }),
    ...(values.shape === undefined ? {} : { shape: values.shape }),
    ...(values.celebrationScope === undefined
      ? {}
      : { celebrationScope: values.celebrationScope }),
  };
}

function readGenreColor(payload: Readonly<Record<string, unknown>>): string {
  const genre = payload.genre;
  if (typeof genre === 'string' && genre in GENRE_FIREWORK_COLORS) {
    return GENRE_FIREWORK_COLORS[genre] ?? DEFAULT_FIREWORK_COLOR;
  }
  return DEFAULT_FIREWORK_COLOR;
}

/** Quality overrides are cumulative and apply only to newly created effects. */
export interface ParticleEffectQualityOptions {
  minimumCounts?: boolean;
}

function boundedEffectCount(
  random: () => number,
  range: readonly [number, number],
  minimumCounts: boolean,
): number {
  return minimumCounts ? range[0] : randomInteger(random, ...range);
}

/** Maps only committed domain events to visual effects. */
export function createParticleEffectsForEvent(
  event: RuntimeEvent,
  random: () => number,
  quality: ParticleEffectQualityOptions = {},
): ParticleEffectDescriptor[] {
  const minimumCounts = quality.minimumCounts ?? false;
  switch (event.type) {
    case 'work-added': {
      // One giant genre-colored star figure blooms across the backdrop sky,
      // drone-show style, for every newly registered work.
      const effects: ParticleEffectDescriptor[] = [
        descriptor(event, 'fireworks', 0, random, {
          particleCount: boundedEffectCount(
            random,
            FIREWORK_PARTICLE_RANGE,
            minimumCounts,
          ),
          durationSeconds: FIREWORK_DURATION_SECONDS,
          color: readGenreColor(event.payload),
          shape: 'star',
          celebrationScope: 'archive',
        }),
      ];

      if (event.payload.rating === 5) {
        effects.push(
          descriptor(event, 'meteor-shower', effects.length, random, {
            trailCount: boundedEffectCount(
              random,
              METEOR_SHOWER_TRAIL_RANGE,
              minimumCounts,
            ),
            durationSeconds: METEOR_SHOWER_DURATION_SECONDS,
          }),
        );
      }
      return effects;
    }
    case 'work-hard-deleted':
      return [
        descriptor(event, 'asteroid-impact', 0, random, {
          particleCount: boundedEffectCount(
            random,
            ASTEROID_DEBRIS_RANGE,
            minimumCounts,
          ),
          durationSeconds: ASTEROID_IMPACT_DURATION_SECONDS,
          scaleFrom: 1,
          scaleTo: 0,
        }),
      ];
    case 'work-soft-deleted':
      return [
        descriptor(event, 'blackhole-spiral', 0, random, {
          particleCount: 24,
          durationSeconds: BLACKHOLE_SPIRAL_DURATION_SECONDS,
          rotations: BLACKHOLE_SPIRAL_ROTATIONS,
          scaleFrom: 1,
          scaleTo: 0,
        }),
      ];
    case 'work-restored':
      return [
        descriptor(event, 'restore-pulse', 0, random, {
          particleCount: 18,
          durationSeconds: 0.65,
          scaleFrom: 0.35,
          scaleTo: 2.15,
        }),
      ];
    case 'planet-pulled': {
      // A giant ringed-planet figure in the pulled planet's rarity color;
      // epic and legendary pulls draw the figure at full spark density.
      const rarity =
        typeof event.payload.rarity === 'string'
          ? (event.payload.rarity as PlanetRarity)
          : 'common';
      const grand = rarity === 'legendary' || rarity === 'epic';
      return [
        descriptor(event, 'fireworks', 0, random, {
          particleCount: grand && !minimumCounts
            ? FIREWORK_PARTICLE_RANGE[1]
            : boundedEffectCount(random, FIREWORK_PARTICLE_RANGE, minimumCounts),
          durationSeconds: FIREWORK_DURATION_SECONDS,
          color: RARITY_COLORS[rarity] ?? DEFAULT_FIREWORK_COLOR,
          shape: 'planet',
          celebrationScope: 'archive',
        }),
      ];
    }
    case 'milestone-unlocked':
      return [
        descriptor(event, 'milestone-celebration', 0, random, {
          particleCount: 48,
          durationSeconds: 1.5,
        }),
      ];
    case 'fireworks-festival':
      return FIREWORKS_FESTIVAL.map((shell, index) => ({
        ...descriptor(event, 'fireworks', index, random, {
          particleCount: minimumCounts ? 700 : 1100,
          durationSeconds: FIREWORK_DURATION_SECONDS,
          color: shell.color,
          shape: shell.shape,
          celebrationScope: 'archive',
        }),
        delaySeconds: shell.delay,
        stageOffset: { x: shell.x, y: shell.y },
      }));
    case 'achievement-unlocked':
      // A giant warm-gold crown figure across the backdrop sky.
      return [
        descriptor(event, 'fireworks', 0, random, {
          particleCount: boundedEffectCount(random, FIREWORK_PARTICLE_RANGE, minimumCounts),
          durationSeconds: FIREWORK_DURATION_SECONDS,
          color: ACHIEVEMENT_FIREWORK_COLOR,
          shape: 'crown',
          celebrationScope: 'archive',
        }),
      ];
    default:
      return [];
  }
}

export class ParticleEffectController {
  private readonly effects = new Map<string, ParticleEffectDescriptor>();
  private readonly listeners = new Set<(effects: readonly ParticleEffectDescriptor[]) => void>();
  /** Timers for festival shells that have not gone up yet. */
  private readonly pendingStarts = new Set<number>();

  constructor(
    private readonly timer: ParticleTimer,
    readonly registry: EffectLifecycleRegistry,
    private readonly random: () => number,
  ) {}

  startEvent(
    event: RuntimeEvent,
    quality: ParticleEffectQualityOptions = {},
  ): readonly ParticleEffectDescriptor[] {
    const effects = createParticleEffectsForEvent(event, this.random, quality);
    for (const effect of effects) {
      const delay = effect.delaySeconds ?? 0;
      if (delay <= 0) {
        this.start(effect);
        continue;
      }
      // Festival shells go up one after another, not all at once.
      const timerId = this.timer.setTimeout(() => {
        this.pendingStarts.delete(timerId);
        this.start(effect);
      }, delay * 1_000);
      this.pendingStarts.add(timerId);
    }
    return effects;
  }

  start(effect: ParticleEffectDescriptor, onExpired?: () => void): boolean {
    if (this.effects.has(effect.id)) return false;
    this.effects.set(effect.id, effect);
    this.registry.open(effect.id);
    const timerId = this.timer.setTimeout(() => {
      if (!this.effects.delete(effect.id)) return;
      this.registry.cleanup(effect.id);
      this.emit();
      onExpired?.();
    }, effect.durationSeconds * 1_000);
    this.registry.addTimer(effect.id, timerId);
    this.emit();
    return true;
  }

  cancel(effectId: string): void {
    if (!this.effects.delete(effectId)) return;
    this.registry.cleanup(effectId);
    this.emit();
  }

  addResource(
    effectId: string,
    kind: EffectResourceKind,
    resource: DisposableEffectResource,
  ): boolean {
    return this.registry.addResource(effectId, kind, resource);
  }

  addAnimation(effectId: string, cancel: () => void): void {
    this.registry.addAnimation(effectId, cancel);
  }

  getActiveEffects(): readonly ParticleEffectDescriptor[] {
    return [...this.effects.values()];
  }

  subscribe(listener: (effects: readonly ParticleEffectDescriptor[]) => void): () => void {
    this.listeners.add(listener);
    listener(this.getActiveEffects());
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    for (const timerId of this.pendingStarts) this.timer.clearTimeout(timerId);
    this.pendingStarts.clear();
    this.effects.clear();
    this.registry.cleanupAll();
    this.emit();
    this.listeners.clear();
  }

  private emit(): void {
    const snapshot = this.getActiveEffects();
    for (const listener of this.listeners) listener(snapshot);
  }
}

export interface BackgroundMeteorSchedulerSnapshot {
  visible: boolean;
  pending: boolean;
  activeMeteorId: string | null;
  lastScheduledDelaySeconds: number | null;
}

export interface BackgroundMeteorSchedulerOptions {
  timer: ParticleTimer;
  random: () => number;
  spawn(
    effect: ParticleEffectDescriptor,
    onExpired: () => void,
  ): boolean;
  cancel(effectId: string): void;
  /** Scales the idle interval; meteor-shower nights use ~0.25. */
  intervalScale?: number;
}

/** Visibility-aware one-at-a-time background meteor scheduler. */
export class BackgroundMeteorScheduler {
  private visible = false;
  private pendingTimerId: number | null = null;
  private activeMeteorId: string | null = null;
  private sequence = 0;
  private lastScheduledDelaySeconds: number | null = null;

  constructor(private readonly options: BackgroundMeteorSchedulerOptions) {}

  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    if (!visible) {
      this.clearPending();
      if (this.activeMeteorId !== null) {
        const activeId = this.activeMeteorId;
        this.activeMeteorId = null;
        this.options.cancel(activeId);
      }
      return;
    }
    this.scheduleFreshInterval();
  }

  dispose(): void {
    this.visible = false;
    this.clearPending();
    if (this.activeMeteorId !== null) {
      const activeId = this.activeMeteorId;
      this.activeMeteorId = null;
      this.options.cancel(activeId);
    }
  }

  snapshot(): BackgroundMeteorSchedulerSnapshot {
    return {
      visible: this.visible,
      pending: this.pendingTimerId !== null,
      activeMeteorId: this.activeMeteorId,
      lastScheduledDelaySeconds: this.lastScheduledDelaySeconds,
    };
  }

  private scheduleFreshInterval(): void {
    if (!this.visible || this.pendingTimerId !== null) return;
    const delaySeconds = randomBetween(
      this.options.random,
      BACKGROUND_METEOR_INTERVAL_SECONDS[0],
      BACKGROUND_METEOR_INTERVAL_SECONDS[1],
    ) * (this.options.intervalScale ?? 1);
    this.lastScheduledDelaySeconds = delaySeconds;
    this.pendingTimerId = this.options.timer.setTimeout(() => {
      this.pendingTimerId = null;
      if (!this.visible || this.activeMeteorId !== null) return;
      const durationSeconds = randomBetween(
        this.options.random,
        BACKGROUND_METEOR_DURATION_SECONDS[0],
        BACKGROUND_METEOR_DURATION_SECONDS[1],
      );
      const id = `background-meteor:${++this.sequence}`;
      const effect: ParticleEffectDescriptor = {
        id,
        sourceEventId: id,
        kind: 'background-meteor',
        origin: {
          x: randomBetween(this.options.random, -35, -20),
          y: randomBetween(this.options.random, 10, 28),
          z: randomBetween(this.options.random, -20, 10),
        },
        particleCount: 0,
        trailCount: 1,
        durationSeconds,
        rotations: 0,
        seed: Math.floor(finiteUnit(this.options.random()) * 0x1_0000_0000) >>> 0,
        scaleFrom: 1,
        scaleTo: 1,
      };
      this.activeMeteorId = id;
      const started = this.options.spawn(effect, () => {
        if (this.activeMeteorId === id) this.activeMeteorId = null;
        this.scheduleFreshInterval();
      });
      if (!started) {
        this.activeMeteorId = null;
        this.scheduleFreshInterval();
      } else {
        // The next delay is measured start-to-start; the 0.5-1.0s lifetime is
        // well below the minimum 15s interval, so concurrency remains capped at one.
        this.scheduleFreshInterval();
      }
    }, delaySeconds * 1_000);
  }

  private clearPending(): void {
    if (this.pendingTimerId === null) return;
    this.options.timer.clearTimeout(this.pendingTimerId);
    this.pendingTimerId = null;
  }
}

export const browserParticleTimer: ParticleTimer = {
  setTimeout: (callback, delayMs) => window.setTimeout(callback, delayMs),
  clearTimeout: (timerId) => window.clearTimeout(timerId),
};
