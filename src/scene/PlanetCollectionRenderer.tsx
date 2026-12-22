import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, useState } from 'react';
import type { Group } from 'three';

import type { OwnedPlanet } from '../domain/models';
import { RARITY_COLORS, RARITY_LABELS, type PlanetSpecies } from '../domain/planetCatalog';
import { PlanetBody } from './PlanetBody';
import {
  planetOrbitPosition,
  resolvePlanetVisual,
  type PlanetOrbit,
} from './planetVisualModel';
import { useVisibleElapsedSeconds } from './VisibilityClock';

interface PlanetInstanceProps {
  planet: OwnedPlanet;
  species: PlanetSpecies;
  orbit: PlanetOrbit;
  reducedMotion: boolean;
  detailed: boolean;
}

function PlanetInstance({ planet, species, orbit, reducedMotion, detailed }: PlanetInstanceProps) {
  const orbitRef = useRef<Group>(null);
  const elapsedVisibleSeconds = useVisibleElapsedSeconds();
  const [hovered, setHovered] = useState(false);

  useFrame(() => {
    const time = reducedMotion ? 0 : elapsedVisibleSeconds.current;
    const [x, y, z] = planetOrbitPosition(orbit, time);
    orbitRef.current?.position.set(x, y, z);
  });

  return (
    <group
      name={`collected-planet-${species.id}`}
      ref={orbitRef}
      userData={{
        archiveObjectType: 'collected-planet',
        planetId: planet.id,
        speciesId: species.id,
      }}
    >
      <group
        onPointerOver={(event) => {
          event.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={(event) => {
          event.stopPropagation();
          setHovered(false);
        }}
      >
        <PlanetBody
          detailed={detailed}
          elapsed={elapsedVisibleSeconds}
          size={orbit.size}
          species={species}
          spinSpeed={orbit.spinSpeed * 0.45}
        />
      </group>
      {hovered && (
        <Html center position={[0, orbit.size + 1.4, 0]} style={{ pointerEvents: 'none' }}>
          <span className="planet-hover-label" style={{ borderColor: RARITY_COLORS[species.rarity] }}>
            <b>{species.name}</b>
            <em>{RARITY_LABELS[species.rarity]}</em>
          </span>
        </Html>
      )}
    </group>
  );
}

export interface PlanetCollectionRendererProps {
  planets: readonly OwnedPlanet[];
  reducedMotion?: boolean;
  detailed?: boolean;
}

/** Renders every owned planet drifting on its own inclined orbit in the sky. */
export function PlanetCollectionRenderer({
  planets,
  reducedMotion = false,
  detailed = true,
}: PlanetCollectionRendererProps) {
  const visuals = useMemo(
    () =>
      planets.flatMap((planet) => {
        const visual = resolvePlanetVisual(planet);
        return visual === null ? [] : [{ planet, ...visual }];
      }),
    [planets],
  );

  if (visuals.length === 0) return null;

  return (
    <group name="collected-planets">
      {visuals.map(({ planet, species, orbit }) => (
        <PlanetInstance
          detailed={detailed}
          key={planet.id}
          orbit={orbit}
          planet={planet}
          reducedMotion={reducedMotion}
          species={species}
        />
      ))}
    </group>
  );
}
