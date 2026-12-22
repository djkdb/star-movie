import type { PlanetSpecies } from '../domain/planetCatalog';

/**
 * What a world is physically made of. The catalog's `pattern` only says how to
 * mix two colours, which is why every planet used to come out as the same
 * painted ball; a recipe says what kind of place it is, following the flavour
 * text on its codex card.
 */
export type PlanetArchetype = 'terra' | 'rock' | 'fissure' | 'gas' | 'crystal' | 'sun';

export interface PlanetRecipe {
  archetype: PlanetArchetype;
  /** Third colour: open water, a storm's eye, mineral veins. */
  detail: string;
  /** terra: sea level. rock: crater density. fissure: plate size. gas: band count. crystal: facet subdivision. */
  scale: number;
  /** terra: ice-cap reach. rock: dune strength. fissure: molten 0..1. gas: how far bands dissolve into swirls. */
  character: number;
  /** Cloud cover over solid ground; storm size on a gas giant; vein strength on rock. */
  cover: number;
  /** Height exaggeration for surface relief. */
  relief: number;
  /** Atmosphere thickness as a fraction of the radius; 0 means bare vacuum. */
  air: number;
  /** Polar light curtains, for the worlds whose story is about them. */
  aurora?: number;
}

type RecipeInput = Partial<PlanetRecipe> & Pick<PlanetRecipe, 'archetype'>;

const DEFAULTS: Readonly<Record<PlanetArchetype, Omit<PlanetRecipe, 'archetype'>>> = {
  terra: { detail: '#1b4f8f', scale: 0.02, character: 0.22, cover: 0.5, relief: 0.6, air: 0.05 },
  rock: { detail: '#2a2622', scale: 0.6, character: 0, cover: 0, relief: 1, air: 0 },
  fissure: { detail: '#120806', scale: 2.4, character: 0, cover: 0, relief: 0.9, air: 0 },
  gas: { detail: '#ffffff', scale: 7, character: 0.2, cover: 0, relief: 0, air: 0.035 },
  crystal: { detail: '#ffffff', scale: 1, character: 0.5, cover: 0, relief: 0, air: 0 },
  sun: { detail: '#ffffff', scale: 0, character: 0, cover: 0, relief: 0, air: 0 },
};

const RECIPES: Readonly<Record<string, RecipeInput>> = {
  verde: { archetype: 'terra', detail: '#1c5f8a', scale: 0, cover: 0.45, character: 0.12 },
  rust: { archetype: 'rock', detail: '#5a2413', scale: 0.35, character: 0.35, relief: 1.1, air: 0.022 },
  pale: { archetype: 'rock', detail: '#5d636e', scale: 1, relief: 1.35 },
  azur: { archetype: 'terra', detail: '#0f4f94', scale: 0.36, cover: 0.5, character: 0.16 },
  sandy: { archetype: 'rock', detail: '#8a6430', scale: 0.08, character: 1, relief: 0.8, air: 0.02 },
  moss: { archetype: 'rock', detail: '#2f3a1c', scale: 0.45, relief: 0.8, air: 0.02 },
  cloud: { archetype: 'gas', detail: '#aeb9cc', scale: 3, character: 0.95, air: 0.06 },
  ember: { archetype: 'fissure', detail: '#1c0f0c', scale: 3.4, character: 0.45 },
  dust: { archetype: 'rock', detail: '#4e3a22', scale: 0.25, character: 0.7, relief: 0.8, air: 0.03 },
  frost: { archetype: 'fissure', detail: '#7f93a8', scale: 4, relief: 0.5, air: 0.03 },
  clay: { archetype: 'fissure', detail: '#4a2412', scale: 5, relief: 1 },
  slate: { archetype: 'rock', detail: '#23262d', scale: 0.55, relief: 1.2 },
  ringlet: { archetype: 'gas', detail: '#e6f1ff', scale: 8, character: 0.1 },
  aurora: { archetype: 'terra', detail: '#0c2440', scale: 0.1, cover: 0.2, character: 0.5, aurora: 1.4 },
  twin: { archetype: 'rock', detail: '#4d4090', scale: 0.8, relief: 1.2 },
  jade: { archetype: 'terra', detail: '#0c6a68', scale: 0.06, cover: 0.3, character: 0.08 },
  coral: { archetype: 'gas', detail: '#fff0e2', scale: 9, character: 0.3 },
  storm: { archetype: 'gas', detail: '#e8f0ff', scale: 12, character: 0.45, cover: 0.35 },
  violet: { archetype: 'gas', detail: '#f0d8ff', scale: 4, character: 0.9, air: 0.055 },
  gold: { archetype: 'rock', detail: '#fff0b0', scale: 0.3, cover: 0.9, relief: 0.9 },
  crystalis: { archetype: 'crystal', scale: 1 },
  saturnia: { archetype: 'gas', detail: '#fff6dc', scale: 10, character: 0.08 },
  infernus: { archetype: 'fissure', detail: '#0c0403', scale: 2.2, character: 1, relief: 1.2, air: 0.045 },
  glacies: { archetype: 'fissure', detail: '#1f6fae', scale: 2.6, relief: 0.6, air: 0.045 },
  nebulon: { archetype: 'gas', detail: '#ffd8f4', scale: 4, character: 1, air: 0.06 },
  astralis: { archetype: 'gas', detail: '#e8fbff', scale: 5, character: 0.85, air: 0.06, aurora: 0.9 },
  prisma: { archetype: 'crystal', scale: 0, character: 1 },
  solcore: { archetype: 'sun' },
  basalt: { archetype: 'fissure', detail: '#141418', scale: 3, character: 0.16, relief: 1.2 },
  tundra: { archetype: 'terra', detail: '#3a5468', scale: -0.3, cover: 0.3, character: 0.8, air: 0.03 },
  savanna: { archetype: 'terra', detail: '#2b6a8c', scale: -0.12, cover: 0.35, character: 0.06, air: 0.04 },
  mudball: { archetype: 'rock', detail: '#3b2c1b', scale: 0.15, character: 0.15, relief: 0.7 },
  chalk: { archetype: 'rock', detail: '#8f97a6', scale: 0.4, cover: 0.55, relief: 0.8 },
  copperdust: { archetype: 'rock', detail: '#ffb06a', scale: 0.3, cover: 1, relief: 0.9 },
  greatspot: { archetype: 'gas', detail: '#c4452a', scale: 9, character: 0.3, cover: 1 },
  icecap: { archetype: 'terra', detail: '#0f4f94', scale: 0.12, cover: 0.45, character: 0.75 },
  emerald: { archetype: 'rock', detail: '#d0ffe6', scale: 0.15, cover: 1, relief: 0.8, air: 0.03 },
  sunset: { archetype: 'gas', detail: '#fff0cc', scale: 7, character: 0.2, air: 0.055 },
  ringlord: { archetype: 'gas', detail: '#ffffff', scale: 6, character: 0.6 },
  tempest: { archetype: 'gas', detail: '#f4faff', scale: 8, character: 0.6, cover: 1.25, air: 0.05 },
  obsidian: { archetype: 'crystal', scale: 0, character: 0.25 },
  galaxion: { archetype: 'gas', detail: '#dff4ff', scale: 3, character: 1, air: 0.06 },
  // The fifty-film reward; never in the codex, never in a pull.
  'milestone-fifty': { archetype: 'gas', detail: '#fff4d6', scale: 9, character: 0.38, cover: 0.55, air: 0.05 },
};

/** Falls back on the pattern for a species added to the catalog without one. */
const PATTERN_FALLBACK: Readonly<Record<PlanetSpecies['pattern'], PlanetArchetype>> = {
  solid: 'rock',
  bands: 'gas',
  blotches: 'rock',
  swirl: 'gas',
  cracks: 'fissure',
  facets: 'crystal',
  spots: 'gas',
  poles: 'terra',
  marble: 'rock',
};

export function hasPlanetRecipe(speciesId: string): boolean {
  return speciesId in RECIPES;
}

export function getPlanetRecipe(
  species: Pick<PlanetSpecies, 'id' | 'pattern'>,
): PlanetRecipe {
  const input = RECIPES[species.id] ?? { archetype: PATTERN_FALLBACK[species.pattern] };
  return { ...DEFAULTS[input.archetype], ...input };
}

/** Stable 0..1 seed so a species always has the same coastlines. */
export function planetSurfaceSeed(speciesId: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < speciesId.length; index += 1) {
    hash ^= speciesId.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 0x1_0000_0000;
}
