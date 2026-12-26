import { NOISE_GLSL } from './noiseGlsl';

/**
 * Every work in the archive is drawn as an actual sun: a boiling photosphere
 * with limb darkening and spots, inside a corona that streams and flares.
 *
 * Both draws are instanced and read the same per-star attributes, so a sky of
 * five stars and a sky of five hundred look identical and cost two draw calls
 * either way. The previous version switched techniques at 51 works, which is
 * exactly how the two halves drifted apart until the larger one rendered black.
 *
 * Per-instance attributes:
 *   aTint   rgb identity colour (genre hue pulled toward the star's own tint)
 *   aTraits x: seed, y: rating energy 0..1, z: spike count, w: spike rotation
 *   aState  x: presence 0..1 (eased, so a genre filter breathes stars out), y: hover 0..1, z: seconds since birth (or <0),
 *           w: 1 when selected
 */

/** Corona quad half-size, in star radii. */
export const STAR_CORONA_REACH = 7;

/** How long the ignition plays, in seconds. */
export const STAR_BIRTH_SECONDS = 4.2;

/**
 * Birth in three beats: matter falls inward to a point, the point ignites, and
 * the new sun overshoots its size before settling. Kept in one place because
 * the body and the corona have to agree on when the flash happens.
 */
const BIRTH_GLSL = /* glsl */ `
  const float BIRTH_IGNITE = 1.15;

  float birthScale(float age) {
    if (age < 0.0) return 1.0;
    float gather = 0.05 + 0.1 * smoothstep(0.0, BIRTH_IGNITE, age);
    float t = max(age - BIRTH_IGNITE, 0.0);
    // An underdamped spring: swells past full size once, then rests.
    float spring = 1.0 - exp(-3.2 * t) * cos(5.2 * t);
    return mix(gather, max(spring, 0.05), step(BIRTH_IGNITE, age));
  }

  // How much of the light is still pouring off the surface. Shorter than the
  // flash around it: held as long, it hid the new sun behind a plain white disc
  // for the very half second everybody is looking at it.
  float birthGlare(float age) {
    if (age < 0.0) return 0.0;
    float t = age - BIRTH_IGNITE;
    return smoothstep(-0.1, 0.0, t) * exp(-max(t, 0.0) * 6.5);
  }

  float birthFlash(float age) {
    if (age < 0.0) return 0.0;
    float t = age - BIRTH_IGNITE;
    float rise = smoothstep(-0.12, 0.0, t);
    return rise * exp(-max(t, 0.0) * 2.1);
  }
`;

export const STAR_SURFACE_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aTint;
  attribute vec4 aTraits;
  attribute vec4 aState;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vTint;
  varying vec4 vTraits;
  varying vec4 vState;
  ${BIRTH_GLSL}

  void main() {
    vTint = aTint;
    vTraits = aTraits;
    vState = aState;
    float scale = birthScale(aState.z) * aState.x;
    vec4 world = modelMatrix * instanceMatrix * vec4(position * scale, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const STAR_SURFACE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform float uTime;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vTint;
  varying vec4 vTraits;
  varying vec4 vState;
  ${NOISE_GLSL}
  ${BIRTH_GLSL}

  void main() {
    vec3 n = normalize(vNormalW);
    float mu = clamp(dot(n, normalize(vViewDir)), 0.0, 1.0);
    float energy = vTraits.y;

    // A slow axial turn, offset per star so no two show the same face.
    float turn = uTime * 0.045 + vTraits.x * 6.2831;
    float c = cos(turn);
    float s = sin(turn);
    vec3 p = vec3(c * n.x + s * n.z, n.y, -s * n.x + c * n.z);
    vec3 q = p * 2.4 + vTraits.x * 19.0;

    // How much of the surface one pixel covers. Far away the granulation is
    // sub-pixel, so it is faded out instead of being left to shimmer.
    float footprint = length(fwidth(n));
    float close = 1.0 - smoothstep(0.02, 0.13, footprint);

    float heat = 0.62;
    float spot = 0.0;
    float filament = 0.0;
    if (close > 0.01) {
      float t = uTime * 0.07;
      // Large slow convection warps the fine cells, which is what makes it
      // boil rather than scroll.
      #if STAR_DETAIL > 1
      vec3 warp = vec3(
        gnoise(q * 0.9 + vec3(t, 0.0, 0.0)),
        gnoise(q * 0.9 + vec3(5.2, t, 1.3)),
        gnoise(q * 0.9 + vec3(2.8, 7.1, -t))
      );
      vec3 w = q + warp * 0.75;
      vec3 cell = worley(w * 5.2 + vec3(0.0, t * 2.4, 0.0));
      float granule = smoothstep(0.0, 0.42, cell.y - cell.x);
      float churn = fbm(w * 1.9 - vec3(0.0, t, 0.0), 4.0);
      filament = pow(ridged(w * 1.15 + vec3(t * 0.6), 3.0), 3.0);
      #else
      // The lighter surface keeps the same anatomy on a third of the samples:
      // a phone that has been stepped down still gets a sun, not a disc.
      vec3 w = q + gnoise(q * 0.9 + vec3(t)) * 0.7;
      float granule = smoothstep(0.1, 0.9, 1.0 - abs(gnoise(w * 4.4)));
      float churn = fbm(w * 1.7 - vec3(0.0, t, 0.0), 2.0);
      filament = pow(ridged(w * 1.15 + vec3(t * 0.6), 2.0) * 1.12, 3.0);
      #endif
      // Spots gather in loose mid-latitude bands, as they do on the real one.
      float belt = smoothstep(0.75, 0.3, abs(abs(p.y) - 0.38) * 1.6);
      spot = smoothstep(0.3, 0.56, gnoise(q * 0.72 + 4.7) + churn * 0.22) * belt;
      float detail = 0.42 + 0.22 * granule + 0.78 * churn + 0.42 * filament;
      // Kept well short of black: at full depth a large spot read as a hole.
      heat = mix(heat, detail - spot * 0.4, close);
    }

    // Blackbody-style ramp through the star's own hue: ember, body, white.
    vec3 ember = vTint * vTint * vTint * 0.16;
    vec3 body = vTint * vTint * 0.95;
    vec3 white = mix(vTint, vec3(1.0, 0.985, 0.95), 0.62) * (1.2 + 0.5 * energy);
    vec3 colour = mix(ember, body, smoothstep(0.08, 0.52, heat));
    colour = mix(colour, vTint * 1.05, smoothstep(0.42, 0.74, heat));
    colour = mix(colour, white, smoothstep(0.72, 1.22, heat));

    // Limb darkening: the edge of a sun is cooler gas seen at a slant.
    float limb = pow(mu, 0.55);
    colour *= 0.3 + 0.82 * limb;
    // ...ringed by the chromosphere, a thin saturated line right at the edge.
    float rim = pow(1.0 - mu, 4.0);
    colour += vTint * rim * (1.1 + 0.5 * energy);

    // From a distance the disc collapses to a hot point that falls off into its
    // own hue. The falloff is the point: a disc that is white to its edge reads
    // as a hole punched in the sky, and hides the genre colour it stands for.
    float core = pow(mu, 3.2);
    vec3 hue = mix(vTint, vTint * vTint, 0.45);
    vec3 distant = mix(hue * (0.62 + 0.5 * mu), mix(vTint, vec3(1.0), 0.6) * (1.25 + 0.7 * energy), core);
    colour = mix(distant, colour, close);

    colour *= 0.72 + 0.42 * energy + 0.28 * vState.y;
    float glare = birthGlare(vState.z);
    // Burning hotter for a while after, in its own colour rather than in white.
    colour *= 1.0 + 0.85 * birthFlash(vState.z);
    colour += (vTint * 0.55 + 0.45) * glare * 1.7;
    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;

export const STAR_CORONA_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aTint;
  attribute vec4 aTraits;
  attribute vec4 aState;
  varying vec2 vPlane;
  varying vec3 vTint;
  varying vec4 vTraits;
  varying vec4 vState;
  varying float vScale;
  ${BIRTH_GLSL}

  void main() {
    vTint = aTint;
    vTraits = aTraits;
    vState = aState;
    vScale = birthScale(aState.z);
    // Measured in final star radii, so the shockwave can outrun a sun that
    // has not finished growing.
    vPlane = position.xy * ${STAR_CORONA_REACH.toFixed(1)};
    float radius = length(instanceMatrix[0].xyz) * length(modelMatrix[0].xyz);
    vec4 view = viewMatrix * modelMatrix * vec4(instanceMatrix[3].xyz, 1.0);
    view.xy += vPlane * radius * step(0.004, aState.x);
    gl_Position = projectionMatrix * view;
  }
`;

export const STAR_CORONA_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform float uTime;
  // 1 with the sky to itself, less the more stars share it.
  uniform float uRoom;
  varying vec2 vPlane;
  varying vec3 vTint;
  varying vec4 vTraits;
  varying vec4 vState;
  varying float vScale;
  ${NOISE_GLSL}
  ${BIRTH_GLSL}

  void main() {
    const float REACH = ${STAR_CORONA_REACH.toFixed(1)};
    float dist = length(vPlane);
    if (dist > REACH) discard;
    float energy = vTraits.y;
    float seed = vTraits.x;
    // Fades to exactly zero at the quad edge so no square ever shows.
    float window = 1.0 - smoothstep(REACH * 0.35, REACH, dist);
    window *= window;

    float r = dist / max(vScale, 0.02);
    float edge = max(r - 0.94, 0.0);
    vec2 dir = vPlane / max(dist, 1e-4);

    // Inner corona hugs the limb; the wide glow is what tints the sky around.
    float inner = exp(-edge * 3.1) * 0.62;
    float wide = 0.17 / (1.0 + edge * edge * 1.9);

    float streams = 1.0;
    float loops = 0.0;
    // Pixel footprint in star radii: skip structure nobody could see.
    float near = 1.0 - smoothstep(0.03, 0.16, fwidth(dist));
    float textured = near * (1.0 - smoothstep(2.3, 3.2, r));
    if (textured > 0.01) {
      float t = uTime * 0.09;
      // Sampled on the direction circle and pulled outward with radius, so
      // streamers stay radial and drift away from the surface.
      vec3 ray = vec3(dir * 2.3, r * 0.5 - t * 1.5 + seed * 31.0);
      #if STAR_DETAIL > 1
      float n = fbm(ray, 4.0);
      float fine = ridged(vec3(dir * 5.0, r * 0.8 - t * 2.2 + seed * 11.0), 3.0);
      #else
      float n = fbm(ray, 2.0);
      float fine = 0.42;
      #endif
      streams = mix(1.0, clamp(0.55 + 1.9 * n + 0.7 * fine, 0.0, 2.4), textured);
      // Prominences: arcs of the ridged field that only survive near the limb.
      if (edge < 0.9) {
        float arc = pow(ridged(vec3(dir * 3.4, r * 2.6 - t + seed * 7.0), float(STAR_DETAIL + 1)), 4.0);
        loops = arc * exp(-edge * 6.5) * smoothstep(0.0, 0.05, edge) * 2.2 * near;
      }
    }

    float glow = (inner * streams + loops) * step(0.94, r + 0.02);
    // Seen from afar the glow carries the star's colour, so it is given more
    // room there; up close it would only fog the surface.
    glow += wide * mix(1.0, streams, 0.35) * mix(2.3, 0.75, near);

    // Diffraction spikes, the way a long exposure draws a bright star.
    float spikes = 0.0;
    if (vTraits.z > 0.5) {
      float pairs = vTraits.z * 0.5;
      float step_ = 3.14159265 / pairs;
      for (int i = 0; i < 3; i++) {
        if (float(i) >= pairs) break;
        float a = vTraits.w + float(i) * step_;
        vec2 axis = vec2(cos(a), sin(a));
        float along = abs(dot(vPlane, axis));
        float across = abs(vPlane.x * axis.y - vPlane.y * axis.x);
        float width = 0.075 / (1.0 + along * 0.35);
        spikes += exp(-(across * across) / (width * width)) / (1.0 + along * along * 0.55);
      }
      float shimmer = 0.88 + 0.12 * sin(uTime * 1.7 + seed * 40.0);
      spikes *= (0.35 + 0.95 * energy) * shimmer * smoothstep(0.4, 1.0, vScale);
      // A spike belongs to the lens, not to the star: beside the sun itself it
      // would read as a solid beam, so it dissolves on approach.
      spikes *= 1.0 - 0.86 * near;
    }

    float strength = 0.5 + 0.72 * energy + 0.75 * vState.y + 0.12 * vState.w;
    vec3 hot = mix(vTint, vec3(1.0, 0.98, 0.94), 0.55);
    vec3 colour = vTint * glow * strength + hot * (spikes * 0.62 + loops * 0.5);
    colour *= window;

    float age = vState.z;
    if (age >= 0.0) {
      float flash = birthFlash(age);
      colour += hot * flash * (0.5 / (0.16 + dist * dist * 0.6)) * window * 1.5;

      // Infall: dust drawn inward along spiralling threads before ignition.
      float before = smoothstep(0.0, 0.35, age) * (1.0 - smoothstep(BIRTH_IGNITE - 0.1, BIRTH_IGNITE + 0.05, age));
      if (before > 0.001) {
        float ang = atan(vPlane.y, vPlane.x) + 2.6 / (dist + 0.35) + age * 2.2;
        vec3 thread = vec3(cos(ang) * 3.2, sin(ang) * 3.2, dist * 0.9 + age * 4.2 + seed * 9.0);
        float dust = pow(ridged(thread, 3.0), 5.0);
        float front = smoothstep(REACH, 1.0, dist + age * 2.4);
        colour += vTint * dust * before * front * 2.6;
        colour += hot * before * exp(-dist * 5.5) * 1.4;
      }

      // Shockwave: one thin ring racing out, ragged where it meets the gas.
      float since = age - BIRTH_IGNITE;
      if (since > 0.0) {
        float front = REACH * (1.0 - exp(-since * 1.35));
        float gusts = gnoise(vec3(dir * 3.0, seed * 13.0));
        // Uneven in brightness more than in shape: bent far, it turns to jelly.
        float ragged = gusts * 0.035 * front;
        float gap = (dist - front - ragged) / (0.05 + since * 0.13);
        float ring = exp(-gap * gap) + 0.3 * exp(-abs(gap) * 0.55) * step(gap, 0.0);
        colour += mix(hot, vTint, 0.45) * ring * (1.0 + 0.9 * gusts) * exp(-since * 1.25) * 1.5
          * (1.0 - smoothstep(REACH * 0.82, REACH, dist));
      }
    }

    // In a crowd each star keeps to itself, or their light runs together.
    colour *= vState.x * mix(uRoom, 1.0, max(near, vState.w));
    if (max(colour.r, max(colour.g, colour.b)) < 0.0002) discard;
    gl_FragColor = vec4(colour, clamp(max(colour.r, max(colour.g, colour.b)), 0.0, 1.0));
    #include <colorspace_fragment>
  }
`;
