---
name: blackhole-tuning
description: >-
  Tune the raymarched Gargantua black hole and other GLSL scene visuals
  (fireworks, galaxies, nebula) in the Asteron archive. Use when changing
  the look of the black hole disk/horizon/lensing, adjusting shader
  constants in blackholeShaders.ts / BackgroundBlackhole.tsx, or when a
  visual change needs to be verified with a headless screenshot. Encodes
  the prototype-then-screenshot loop and the headless-Chromium gotchas that
  otherwise make WebGL scenes render black or frozen.
---

# Black hole & scene visual tuning

The signature visual is a **raymarched** black hole drawn in a GLSL fragment
shader on a camera-facing billboard — not geometry. Tuning it is an
iterative loop: change a constant, screenshot, compare to the reference,
repeat. This skill captures the exact knobs and the headless-render traps.

## Where the shader lives

- `src/scene/blackholeShaders.ts` — the **source of truth**. One fragment
  shader that follows real null geodesics, plus the shader that bakes the disk's
  turbulence.
- `src/scene/BackgroundBlackhole.tsx` — the one black hole in the sky: places
  the quad (sized each frame to the sphere of bent light), builds the disk frame,
  handles taps and drops, and times the flare when something falls in.
- `src/scene/diskTexture.ts` — the turbulence, baked once: angle along x
  (repeating), radius along y. Channels: streaks, threads, clouds, lanes.
- `src/scene/BlackholeEmbers.tsx` — works in the archive, as comets round it.
- `src/scene/InfallStreak.tsx` — the path a work takes in, and back out.

## The knobs

Lengths are in Schwarzschild radii (`BLACKHOLE_RADIUS_PER_SCALE` converts).

| Constant | Meaning | Current |
|----------|---------|---------|
| `BLACKHOLE_SHADOW_RADIUS` | Edge of the shadow. **Not a knob**: it is 1.5·√3 because light says so | `2.598` |
| `BLACKHOLE_DISK_INNER` / `OUTER` | Where the gas starts and ends | `2.25` / `12.5` |
| `BLACKHOLE_INFLUENCE` | Rays are straight outside this | `15.5` |
| `thick` | Half-thickness of the gas; thicker reads as fog | `0.04 + 0.013·r` |
| `weave` | Contrast of the filaments | high powers on purpose |
| `heat` | Colour, through `heatColour` | falls as `r^-0.68` |
| `power` | Brightness | falls as `r^-1.35` |
| `g1` | Doppler and gravity; exponents set how lopsided the disk is | `0.85` colour, `1.45` light |
| `DISK_TILT` / `DISK_ROLL` | How the disk leans toward the viewer | `0.12` / `-0.17` |
| `uGain` | Exposure before the hue-preserving tone map | `0.95` |

## Lessons already paid for (do not re-learn)

- **Nothing is painted.** The arch over the shadow, the ring under it and the
  hairline at its edge are all the same disk, bent. If one looks wrong, the
  ray is wrong; do not draw over it.
- **The shadow's edge is computed, not marched.** `smoothstep` on the impact
  parameter against `SHADOW`. Taking it from which pixels got swallowed gives
  stair-steps.
- **The gas column is integrated across each step** (the `erf` pair), so the
  slab does not band when the step count drops.
- **`textureLod`, not `texture`.** Derivatives are undefined inside the march and
  jump at the seam where the angle wraps.
- **Two copies of the turbulence take turns** (`gas`). The inside laps the
  outside, and any single pattern winds up into nothing within a minute.
- Doppler at full physical strength leaves the far half of the disk black.

## Verifying a change with a screenshot (headless)

The prototype harness (`_bh2/` standalone Vite page) is **not committed** —
recreate it ad hoc when needed, or screenshot the running dev server. Either
way, headless Chromium has two traps that make WebGL scenes look broken:

1. **SwiftShader GL.** Launch Chromium with:
   ```
   executablePath: '/opt/pw-browsers/chromium'   // or the pinned chromium-<n>/chrome-linux/chrome
   args: ['--use-gl=angle', '--use-angle=swiftshader',
          '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
   ```
   Without this the canvas renders black.
2. **Reduced-motion freezes animation.** Headless Chromium reports
   `prefers-reduced-motion: reduce`, which flips R3F to `frameloop='demand'`
   and freezes every animated shader at `t=0` (fireworks collapse to a
   point at the origin with alpha 0 → invisible). Force full motion before
   the app boots:
   ```js
   await page.addInitScript(() => {
     const mm = window.matchMedia;
     window.matchMedia = (q) =>
       /prefers-reduced-motion/.test(q)
         ? { ...mm(q), matches: false }
         : mm(q);
   });
   ```

Save screenshots to the scratchpad dir, not the repo.

## Related visual systems (same file neighborhood)

- **Fireworks / meteors:** `src/scene/ParticleManager.tsx` +
  `particleManagerModel.ts`. Fireworks burst far in the background
  (`FIREWORK_STAGE_DISTANCE`), enormous scale, made of many fine star-like
  sparks (sharpened fragment shader) — not fat glowing blobs. Meteor
  shimmer is deliberately calmed to avoid strobing the screen.
- **Sky:** `SkyDome.tsx` + `skyShaders.ts` — Milky Way, dust and nebulae baked
  once into a cube map (a face per frame), then one texture fetch per pixel. The
  black hole samples the same map along the bent ray (`LENSED_SKY`).
- **Spiral galaxies:** `GalaxyDisc.tsx` — one shaded disc plus a bulge billboard;
  used for the three backdrop galaxies and the hundred-film reward.
- **Suns:** `StarBodies.tsx` + `starShaders.ts` — surface and corona, two
  instanced draws for any archive size, including the birth sequence.
- **Planets:** `PlanetBody.tsx` + `planetShaders.ts`; what each species is made
  of lives in `planetRecipes.ts`. The codex shoots its portraits with these too.
- **Draw order:** backdrop −20 → black hole −10 → everything else 0. Without it
  background stars shine through the shadow, because layers centred on the
  viewer sort as nearest.
- **Background scatter:** `backgroundModel.ts` scatters stars on the full 360°
  sphere (`randomDirection`), plus a denser band along `BAND_NORMAL`.

## Workflow checklist

1. Identify the knob (table above) — change the shader in `blackholeShaders.ts`.
2. `npm run dev`, screenshot with the two overrides above, compare to the
   reference the user gave.
3. Iterate on ONE knob at a time; the interactions (lens × gain × ramp)
   are non-obvious.
4. `npm run typecheck && npm run build` before committing.
5. If `blackholeModel.ts` math changed, run its unit test.
