/**
 * Shared GLSL noise for the procedural bodies in the sky.
 *
 * Everything is sampled in 3D on the surface itself rather than on a UV map,
 * so spheres have no seam, no pinched poles, and stay sharp however close the
 * camera gets — which matters here because opening a star flies the camera to
 * within a few radii of it.
 *
 * The hash is sin-free: `fract(sin(x) * big)` falls apart on mobile GPUs whose
 * trig precision is lower than desktop's, and shows up as banding.
 */
export const NOISE_GLSL = /* glsl */ `
  vec3 hash33(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0;
  }

  // Gradient noise, roughly [-1, 1].
  float gnoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float n000 = dot(hash33(i), f);
    float n100 = dot(hash33(i + vec3(1.0, 0.0, 0.0)), f - vec3(1.0, 0.0, 0.0));
    float n010 = dot(hash33(i + vec3(0.0, 1.0, 0.0)), f - vec3(0.0, 1.0, 0.0));
    float n110 = dot(hash33(i + vec3(1.0, 1.0, 0.0)), f - vec3(1.0, 1.0, 0.0));
    float n001 = dot(hash33(i + vec3(0.0, 0.0, 1.0)), f - vec3(0.0, 0.0, 1.0));
    float n101 = dot(hash33(i + vec3(1.0, 0.0, 1.0)), f - vec3(1.0, 0.0, 1.0));
    float n011 = dot(hash33(i + vec3(0.0, 1.0, 1.0)), f - vec3(0.0, 1.0, 1.0));
    float n111 = dot(hash33(i + vec3(1.0, 1.0, 1.0)), f - vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
      mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
      u.z
    ) * 1.25;
  }

  // Octaves are rotated so lattice artefacts never line up between them.
  const mat3 NOISE_ROT = mat3(
    0.00, 0.80, 0.60,
    -0.80, 0.36, -0.48,
    -0.60, -0.48, 0.64
  );

  // The octave count is fractional so detail can fade in with distance instead
  // of snapping on along a visible contour.
  float fbm(vec3 p, float octaves) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 6; i++) {
      float weight = min(octaves - float(i), 1.0);
      if (weight <= 0.0) break;
      sum += amp * weight * gnoise(p);
      p = NOISE_ROT * p * 2.03;
      amp *= 0.5;
    }
    return sum;
  }

  // Sharp bright crests instead of rolling hills: filaments, ranges, lava.
  float ridged(vec3 p, float octaves) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 6; i++) {
      float weight = min(octaves - float(i), 1.0);
      if (weight <= 0.0) break;
      float n = 1.0 - abs(gnoise(p));
      sum += amp * weight * n * n;
      p = NOISE_ROT * p * 2.07;
      amp *= 0.5;
    }
    return sum;
  }

  // Distance to the nearest and second-nearest feature point, plus that
  // cell's own random value. Craters, convection cells, cracked plates.
  vec3 worley(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    float d1 = 8.0;
    float d2 = 8.0;
    float id = 0.0;
    for (int z = -1; z <= 1; z++) {
      for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
          vec3 cell = vec3(float(x), float(y), float(z));
          vec3 h = hash33(i + cell);
          vec3 r = cell + h * 0.45 + 0.5 - f;
          float d = dot(r, r);
          if (d < d1) { d2 = d1; d1 = d; id = h.x; }
          else if (d < d2) { d2 = d; }
        }
      }
    }
    return vec3(sqrt(d1), sqrt(d2), id * 0.5 + 0.5);
  }
`;
