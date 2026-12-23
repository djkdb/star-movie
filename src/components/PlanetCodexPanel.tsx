import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useStore } from 'zustand';

import {
  RARITY_COLORS,
  RARITY_LABELS,
  getPlanetSpecies,
  type PlanetSpecies,
} from '../domain/planetCatalog';
import type { PlanetRarity } from '../domain/models';
import { exportGalaxyPoster } from '../scene/galaxyCapture';
import { requestPlanetPortrait } from '../scene/planetPortraits';
import { PlanetPullReveal } from '../scene/PlanetPullReveal';
import type { ArchiveStoreApi } from '../store/archiveStore';
import { selectPlanetCodexViewModel } from '../store/selectors';
import { ImageIcon, TicketIcon } from './icons';

export interface PlanetCodexPanelProps {
  store: ArchiveStoreApi;
}

/**
 * A world on its codex card: its real portrait, over a painted stand-in that
 * covers the moment before it develops and the devices that cannot draw it.
 */
function PlanetChip({
  species,
  size = 48,
  portraits,
}: {
  species: PlanetSpecies;
  size?: number;
  portraits: boolean;
}) {
  const chipRef = useRef<HTMLSpanElement>(null);
  const [portrait, setPortrait] = useState<string | null>(null);
  useEffect(() => {
    const chip = chipRef.current;
    // The panel stays mounted while it is closed, so wait until the card is
    // really on screen: shooting them all at launch would fight the sky for
    // the GPU during the opening flight.
    if (!portraits || chip === null || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    let current = true;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void requestPlanetPortrait(species).then((url) => {
        if (current) setPortrait(url);
      });
    });
    observer.observe(chip);
    return () => {
      current = false;
      observer.disconnect();
    };
  }, [portraits, species]);
  if (portrait !== null) {
    return (
      <span aria-hidden="true" className="planet-portrait" style={{ width: size, height: size }}>
        <img alt="" src={portrait} />
      </span>
    );
  }
  const glow =
    species.rarity === 'legendary'
      ? `0 0 16px ${species.emissiveColor}, inset 0 0 10px rgba(255,255,255,0.15)`
      : species.rarity === 'epic'
        ? `0 0 9px ${species.emissiveColor}`
        : 'inset 0 0 8px rgba(0,0,0,0.35)';
  return (
    <span
      aria-hidden="true"
      className="planet-chip"
      ref={chipRef}
      data-geometry={species.geometry}
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 32% 28%, ${species.accentColor} 0%, ${species.baseColor} 55%, #05060a 100%)`,
        boxShadow: glow,
      }}
    >
      {species.ring !== undefined && (
        <span className="planet-chip-ring" style={{ borderColor: species.ring.color }} />
      )}
    </span>
  );
}

interface RevealState {
  species: PlanetSpecies;
  rarity: PlanetRarity;
  isNewSpecies: boolean;
}

export function PlanetCodexPanel({ store }: PlanetCodexPanelProps) {
  const persisted = useStore(store, (state) => state.persisted);
  const runtime = useStore(store, (state) => state.runtime);
  const viewModel = useMemo(
    () => selectPlanetCodexViewModel({ persisted, runtime }),
    [persisted, runtime],
  );
  // Pulls are appended, so the last one is the newest arrival.
  const latest = getPlanetSpecies(persisted.planetCollection.planets.at(-1)?.speciesId ?? '');
  const [reveal, setReveal] = useState<RevealState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const exportImage = async () => {
    setExporting(true);
    setError(null);
    const ok = await exportGalaxyPoster({
      starCount: persisted.stars.length,
      planetCount: persisted.planetCollection.planets.length,
      collected: viewModel.collected,
      total: viewModel.total,
    });
    if (!ok) setError('우주 이미지를 저장하지 못했어요. 3D 화면이 켜져 있는지 확인해 주세요.');
    setExporting(false);
  };

  const pull = () => {
    const result = store.getState().commands.pullPlanet();
    if (result.ok) {
      const species = getPlanetSpecies(result.value.speciesId);
      if (species !== undefined) {
        setError(null);
        setReveal({
          species,
          rarity: result.value.rarity,
          isNewSpecies: result.value.isNewSpecies,
        });
      }
    } else {
      setError(result.error.message);
    }
  };

  return (
    <div className="planet-codex">
      <header className="planet-codex-header">
        <h2>행성 도감</h2>
        <p className="planet-codex-rate">
          수집 {viewModel.collected}/{viewModel.total}
        </p>
      </header>

      <section className="planet-gacha" aria-label="행성 뽑기">
        <div className="planet-gacha-stage">
          {latest === undefined ? (
            <span aria-hidden="true" className="planet-unmet" />
          ) : (
            <PlanetChip
              portraits={runtime.qualityLevel !== 'reducedBloom'}
              size={84}
              species={latest}
            />
          )}
        </div>
        <div className="planet-gacha-text">
          <p className="planet-gacha-lead">
            {latest === undefined ? '아직 만난 행성이 없어요' : `최근에 만난 ${latest.name}`}
          </p>
          <p className="planet-ticket-progress">
            다음 티켓까지 별 {viewModel.starsUntilNextTicket}개
          </p>
        </div>
        <button
          className="primary-action planet-pull-button"
          disabled={viewModel.tickets < 1}
          onClick={pull}
          type="button"
        >
          {viewModel.tickets < 1 ? '티켓이 없어요' : '행성 뽑기'}
        </button>
        <p className="planet-ticket-count">
          <span className="ticket-icon"><TicketIcon size={15} /></span>
          가챠 티켓 <strong>{viewModel.tickets}</strong>장
        </p>
        {error !== null && (
          <p className="planet-gacha-error" role="alert">
            {error}
          </p>
        )}
      </section>

      <ul className="planet-dex-grid">
        {viewModel.entries.map((entry, index) => (
          <li
            key={entry.species.id}
            className={`stagger-in planet-dex-cell${entry.owned ? ' is-owned' : ' is-locked'}`}
            style={{
              '--rarity': RARITY_COLORS[entry.species.rarity],
              '--stagger-i': Math.min(index, 12),
            } as CSSProperties}
          >
            {entry.owned ? (
              <>
                <PlanetChip
                  portraits={runtime.qualityLevel !== 'reducedBloom'}
                  species={entry.species}
                />
                <span className="planet-dex-name">{entry.species.name}</span>
                <span
                  className="planet-dex-rarity"
                  style={{ color: RARITY_COLORS[entry.species.rarity] }}
                >
                  {RARITY_LABELS[entry.species.rarity]}
                </span>
                {entry.count > 1 && <span className="planet-dex-count">×{entry.count}</span>}
              </>
            ) : (
              <>
                <span className="planet-chip planet-chip-locked" aria-hidden="true">
                  ?
                </span>
                <span className="planet-dex-name planet-dex-name-locked">미발견</span>
              </>
            )}
          </li>
        ))}
      </ul>

      <div className="galaxy-export">
        <button
          className="secondary-action galaxy-export-button"
          disabled={exporting}
          onClick={exportImage}
          type="button"
        >
          <ImageIcon size={15} />
          {exporting ? '저장 중…' : '내 우주 이미지 저장'}
        </button>
        <p className="galaxy-export-hint">
          지금 보이는 밤하늘을 “내가 본 영화들로 만든 우주” 이미지로 저장합니다.
        </p>
      </div>

      {reveal !== null && (
        <PlanetPullReveal
          isNewSpecies={reveal.isNewSpecies}
          onDismiss={() => setReveal(null)}
          rarity={reveal.rarity}
          species={reveal.species}
        />
      )}
    </div>
  );
}
