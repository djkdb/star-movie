import { describe, expect, it } from 'vitest';

import { PLANET_SPECIES } from '../domain/planetCatalog';
import { getPlanetRecipe, hasPlanetRecipe, planetSurfaceSeed } from './planetRecipes';
import { planetFragmentShader } from './planetShaders';

describe('planet recipes', () => {
  it('says what every world in the codex is made of', () => {
    expect(PLANET_SPECIES.filter(({ id }) => !hasPlanetRecipe(id)).map(({ id }) => id)).toEqual([]);
  });

  it('gives a species added without a recipe something sensible anyway', () => {
    expect(getPlanetRecipe({ id: 'not-yet', pattern: 'bands' }).archetype).toBe('gas');
    expect(getPlanetRecipe({ id: 'not-yet', pattern: 'cracks' }).archetype).toBe('fissure');
  });

  it('gives every species its own coastlines, the same ones each time', () => {
    const seeds = PLANET_SPECIES.map(({ id }) => planetSurfaceSeed(id));
    expect(new Set(seeds).size).toBe(PLANET_SPECIES.length);
    expect(planetSurfaceSeed('verde')).toBe(planetSurfaceSeed('verde'));
    for (const seed of seeds) {
      expect(seed).toBeGreaterThanOrEqual(0);
      expect(seed).toBeLessThan(1);
    }
  });

  it('builds a shader with ground in it for each archetype that uses one', () => {
    for (const species of PLANET_SPECIES) {
      const { archetype } = getPlanetRecipe(species);
      if (archetype === 'sun') continue;
      const shader = planetFragmentShader(archetype);
      expect(shader).toContain('void ground(');
      // The relief path is compiled in for these three and must find terrain().
      if (['terra', 'rock', 'fissure'].includes(archetype)) expect(shader).toContain('float terrain(');
    }
  });
});
