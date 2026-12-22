import type { Galaxy, PersistedStore, Vec3 } from '../domain/models';
import type { PlanetSpecies } from '../domain/planetCatalog';
import { GalaxyDisc } from './GalaxyDisc';
import { PlanetBody } from './PlanetBody';
import { useVisibleElapsedSeconds } from './VisibilityClock';

/** Below the black hole rather than in front of it, and inside a phone's frame. */
const FIFTY_REWARD_POSITION: Vec3 = { x: -25, y: -21, z: -14 };
/**
 * Where the hundred-film galaxy is drawn. Its stored centre (z = 90) is ten
 * units behind the opening camera, so drawing it there put the viewer inside
 * it; the record stays as saved and only the staging moves, behind the stars.
 */
const HUNDRED_REWARD_POSITION: readonly [number, number, number] = [34, -40, -64];
/** Leans back from the opening view, so the arms open instead of stacking. */
const HUNDRED_REWARD_TILT: readonly [number, number, number] = [-1.02, 0.28, 0.3];

export type MilestoneRewardViewModel =
  | {
      kind: 'planet';
      rewardId: string;
      position: Vec3;
    }
  | {
      kind: 'galaxy';
      rewardId: string;
      galaxy: Galaxy;
    };

/**
 * Selects only milestone-authoritative rewards and de-duplicates across object
 * types, so malformed or concurrently restored records cannot double-render a
 * rewardId.
 */
export function selectMilestoneRewardViewModels(
  persisted: Readonly<PersistedStore>,
): MilestoneRewardViewModel[] {
  const rewards: MilestoneRewardViewModel[] = [];
  const seenRewardIds = new Set<string>();
  const fifty = persisted.milestoneUnlocks.fifty;

  if (fifty.unlocked && fifty.rewardId !== null) {
    seenRewardIds.add(fifty.rewardId);
    rewards.push({
      kind: 'planet',
      rewardId: fifty.rewardId,
      position: FIFTY_REWARD_POSITION,
    });
  }

  const hundred = persisted.milestoneUnlocks.hundred;
  if (
    hundred.unlocked &&
    hundred.rewardId !== null &&
    !seenRewardIds.has(hundred.rewardId)
  ) {
    const galaxy = persisted.galaxies.find(
      (candidate) =>
        candidate.id === hundred.rewardId &&
        candidate.kind.type === 'reward' &&
        candidate.unlocked,
    );
    if (galaxy !== undefined) {
      seenRewardIds.add(hundred.rewardId);
      rewards.push({
        kind: 'galaxy',
        rewardId: hundred.rewardId,
        galaxy,
      });
    }
  }

  return rewards;
}

/**
 * The world that fifty films earn. It is not in the codex and cannot be pulled:
 * a gilded giant with the widest rings in the sky.
 */
const FIFTY_REWARD_SPECIES: PlanetSpecies = {
  id: 'milestone-fifty',
  name: '쉰 번째 별의 행성',
  rarity: 'legendary',
  flavor: '',
  geometry: 'sphere',
  pattern: 'swirl',
  baseColor: '#c98a2b',
  accentColor: '#ffe3a1',
  emissiveColor: '#92400e',
  emissiveIntensity: 0.3,
  ring: { color: '#fde2a0', innerScale: 1.45, outerScale: 2.5 },
  atmosphere: '#ffd27a',
  moons: 2,
};

function MilestonePlanet({
  reward,
  detailed,
}: {
  reward: Extract<MilestoneRewardViewModel, { kind: 'planet' }>;
  detailed: boolean;
}) {
  const elapsed = useVisibleElapsedSeconds();
  return (
    <group
      name={`milestone-planet-${reward.rewardId}`}
      position={[reward.position.x, reward.position.y, reward.position.z]}
    >
      <PlanetBody
        detailed={detailed}
        elapsed={elapsed}
        size={4.4}
        species={FIFTY_REWARD_SPECIES}
        spinSpeed={0.08}
      />
    </group>
  );
}

function MilestoneGalaxy({ reward }: { reward: Extract<MilestoneRewardViewModel, { kind: 'galaxy' }> }) {
  const { galaxy } = reward;
  return (
    <GalaxyDisc
      color={galaxy.primaryColor}
      name={`milestone-galaxy-${reward.rewardId}`}
      position={HUNDRED_REWARD_POSITION}
      radius={galaxy.placementRadius * 1.9}
      seed={0.37}
      tilt={HUNDRED_REWARD_TILT}
    />
  );
}

export function MilestoneRewardRenderer({
  rewards,
  detailed = true,
}: {
  rewards: readonly MilestoneRewardViewModel[];
  detailed?: boolean;
}) {
  return (
    <group name="milestone-rewards">
      {rewards.map((reward) =>
        reward.kind === 'planet' ? (
          <MilestonePlanet detailed={detailed} key={reward.rewardId} reward={reward} />
        ) : (
          <MilestoneGalaxy key={reward.rewardId} reward={reward} />
        ),
      )}
    </group>
  );
}
