import { NOISE_GLSL } from './noiseGlsl';

/**
 * The collected worlds, shaded per pixel instead of painted onto a 128x64 map.
 *
 * Every archetype shares one lighting model — a low sun that leaves a real
 * night side, a warm rim from the accretion disk behind the scene, air that
 * scatters at the limb — and differs only in the ground it computes.
 */

export const PLANET_VERTEX_SHADER = /* glsl */ `
  varying vec3 vObject;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vObject = normalize(position);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

/** Banded ring density at a radius in planet radii; shared by ring and shadow. */
const RING_GLSL = /* glsl */ `
  // 'blur' is one pixel in planet radii: strands thinner than that would crawl.
  float ringDensity(float radius, vec2 span, float seed, float blur) {
    float t = (radius - span.x) / (span.y - span.x);
    if (t <= 0.0 || t >= 1.0) return 0.0;
    float coarse = gnoise(vec3(t * 9.0, seed * 17.0, 0.5));
    float fine = gnoise(vec3(t * 46.0, seed * 29.0, 3.5));
    float hair = gnoise(vec3(t * 150.0, seed * 41.0, 7.5));
    float pixel = blur / (span.y - span.x);
    fine *= 1.0 - smoothstep(0.006, 0.02, pixel);
    hair *= 1.0 - smoothstep(0.002, 0.006, pixel);
    float d = 0.62 + 0.5 * coarse + 0.3 * fine + 0.16 * hair;
    // One clean division, the way Cassini's splits Saturn's rings.
    d *= 1.0 - 0.94 * exp(-pow((t - 0.62) / 0.022, 2.0));
    d *= 1.0 - 0.7 * exp(-pow((t - 0.86) / 0.009, 2.0));
    return clamp(d, 0.0, 1.0) * smoothstep(0.0, 0.05, t) * smoothstep(1.0, 0.94, t);
  }
`;

const ARCHETYPE_GLSL: Readonly<Record<string, string>> = {
  terra: /* glsl */ `
    // aux: land height above the sea, mountain ranges, shore mask, altitude
    float terrain(vec3 p, out vec4 aux) {
      vec3 q = p * 1.5 + uSeed * 23.0;
      vec3 bend = vec3(gnoise(q + 3.1), gnoise(q + 7.7), gnoise(q + 1.9));
      float above = fbm(q + bend * 0.55, octaves(1.5)) * 1.5 - uScale;
      float ranges = ridged(q * 2.1 + bend, octaves(3.2));
      float shore = smoothstep(-0.012, 0.016, above);
      float altitude = clamp(above * 1.7, 0.0, 1.0) + (ranges - 0.45) * 0.55 * shore;
      aux = vec4(above, ranges, shore, altitude);
      return max(altitude, 0.0) * 0.5;
    }

    void ground(vec3 p, vec4 aux, inout Ground g) {
      vec3 q = p * 1.5 + uSeed * 23.0;
      float above = aux.x;
      float shore = aux.z;
      float altitude = aux.w;

      vec3 deep = uDetail * uDetail * 0.75;
      vec3 shallow = mix(uDetail, uAccent, 0.35);
      vec3 water = mix(deep, shallow, smoothstep(-0.34, 0.0, above));
      float moisture = 0.5 + 0.9 * gnoise(q * 1.3 + 11.0);
      vec3 soil = mix(uBase * vec3(1.05, 0.92, 0.72), uBase * 0.75, clamp(moisture, 0.0, 1.0));
      soil = mix(soil, uAccent * 0.85, smoothstep(0.16, 0.5, altitude));
      soil = mix(soil, vec3(0.42, 0.38, 0.34), smoothstep(0.42, 0.72, altitude) * 0.65);
      g.albedo = mix(water, soil, shore);

      float cold = abs(p.y) + gnoise(q * 3.2) * 0.07 + altitude * 0.16;
      float ice = smoothstep(1.02 - uCharacter * 0.62, 1.07 - uCharacter * 0.62, cold);
      g.albedo = mix(g.albedo, vec3(0.9, 0.95, 1.0), ice);
      g.gloss = (1.0 - shore) * (1.0 - ice);

      // Cloud decks shear with latitude, so they stream rather than speckle.
      vec3 c = p * 2.1 + vec3(uTime * 0.012, p.y * 0.8, uSeed * 9.0);
      vec3 cb = vec3(gnoise(c + 4.2), gnoise(c * 1.3 + 8.8), gnoise(c + 2.4));
      float deck = fbm(c * vec3(1.0, 1.9, 1.0) + cb * 0.9, octaves(3.0));
      g.cloud = smoothstep(0.34 - uCover * 0.5, 0.62 - uCover * 0.42, deck + 0.12) * 0.94;
    }
  `,
  rock: /* glsl */ `
    float crater(vec3 p, float size, out float mark) {
      vec3 w = worley(p);
      float r = size * (0.45 + 0.55 * w.z);
      float d = w.x / r;
      mark = 1.0 - smoothstep(0.55, 1.0, d);
      float bowl = (smoothstep(0.0, 1.0, d) - 1.0) * step(d, 1.0);
      float rim = exp(-pow((d - 1.0) / 0.16, 2.0));
      return bowl * 0.8 + rim * 0.24;
    }

    // aux: tone, crater floor mask, mineral seam
    float terrain(vec3 p, out vec4 aux) {
      vec3 q = p * 1.7 + uSeed * 31.0;
      float plains = fbm(q, octaves(1.7));
      float rough = fbm(q * 4.3 + 2.0, octaves(7.3));
      float height = plains * 0.55 + rough * 0.2;
      float tone = 0.5 + plains * 0.95 + rough * 0.4;

      float mark = 0.0;
      if (uScale > 0.05) {
        float m1, m2;
        float big = crater(q * 1.15 + 5.0, 0.46, m1);
        float mid = crater(q * 2.7 + 1.0, 0.4, m2);
        height += (big * 0.5 + mid * 0.26) * uScale;
        mark = max(m1 * 0.75, m2 * 0.45) * uScale;
        // Pinprick impacts only once the ground is close enough to hold them.
        float near = smoothstep(4.6, 6.2, gLod);
        if (near > 0.0) {
          float m3;
          height += crater(q * 6.5, 0.36, m3) * 0.1 * uScale * near;
          mark = max(mark, m3 * 0.3 * uScale * near);
        }
      }

      if (uCharacter > 0.02) {
        // Dune seas: long crests bent by the prevailing wind.
        vec3 wind = p * vec3(7.0, 20.0, 7.0) + vec3(gnoise(q * 1.6), gnoise(q * 1.6 + 4.0), 0.0) * 4.5;
        float crest = 1.0 - abs(sin(wind.y + gnoise(q * 3.0) * 2.4));
        float sea = smoothstep(-0.15, 0.3, gnoise(q * 0.9 + 9.0) + uCharacter * 0.35);
        height += crest * crest * 0.1 * uCharacter * sea;
        tone += (crest - 0.5) * 0.3 * uCharacter * sea;
      }

      float seam = 0.0;
      if (uCover > 0.02) {
        // Mineral seams: thin, bright, and the only polished thing here.
        vec3 fold = q * 1.5 + vec3(gnoise(q * 1.1), gnoise(q * 1.1 + 6.0), gnoise(q * 1.1 + 12.0)) * 1.6;
        seam = pow(1.0 - abs(gnoise(fold)), 9.0) + 0.6 * pow(1.0 - abs(gnoise(fold * 2.3 + 3.0)), 14.0);
        seam = clamp(seam, 0.0, 1.0) * uCover;
        height += seam * 0.05;
      }
      aux = vec4(tone, mark, seam, 0.0);
      return height;
    }

    void ground(vec3 p, vec4 aux, inout Ground g) {
      g.albedo = mix(uDetail, uBase, smoothstep(0.05, 0.55, aux.x));
      if (uCover > 0.02) g.albedo = mix(uBase * 0.42, uBase, smoothstep(0.05, 0.55, aux.x));
      g.albedo = mix(g.albedo, uAccent, smoothstep(0.55, 1.12, aux.x));
      g.albedo *= 1.0 - aux.y * 0.42;
      g.albedo = mix(g.albedo, uDetail, aux.z);
      g.gloss = aux.z * 0.8;
    }
  `,
  fissure: /* glsl */ `
    // aux: crack, plate id, grain
    float terrain(vec3 p, out vec4 aux) {
      vec3 q = p * uScale + uSeed * 17.0;
      vec3 jag = vec3(gnoise(q * 2.2), gnoise(q * 2.2 + 5.0), gnoise(q * 2.2 + 9.0)) * 0.24;
      vec3 plate = worley(q + jag);
      vec3 shard = worley(q * 2.7 + jag * 2.0 + 4.0);
      // A crack is never drawn thinner than a pixel or two, only fainter.
      float w1 = max(0.11, gPixel * uScale * 2.0);
      float w2 = max(0.08, gPixel * uScale * 5.4);
      float major = (1.0 - smoothstep(0.0, w1, plate.y - plate.x)) * min(1.0, 0.16 / w1);
      float minor = (1.0 - smoothstep(0.0, w2, shard.y - shard.x)) * min(1.0, 0.11 / w2);
      float grain = fbm(q * 1.6 + 7.0, octaves(uScale * 1.6));
      float crack = max(major, minor * 0.55);
      aux = vec4(crack, plate.z, grain, 0.0);
      return 0.2 * plate.z * (1.0 - major) + grain * 0.3 - crack * 0.16;
    }

    void ground(vec3 p, vec4 aux, inout Ground g) {
      float crack = aux.x;
      float plate = aux.y;
      float grain = aux.z;
      vec3 crust = mix(uBase * 0.7, uAccent, clamp(0.32 + plate * 0.35 + grain * 0.8, 0.0, 1.0));
      // Molten worlds keep a dark crust; the accent colour belongs to the lava.
      crust = mix(crust, uBase * (0.55 + 0.7 * plate + grain * 0.6), smoothstep(0.0, 0.4, uCharacter));
      g.albedo = mix(crust, uDetail, crack * 0.85);
      g.gloss = (1.0 - crack) * (1.0 - uCharacter) * 0.35;

      if (uCharacter > 0.01) {
        vec3 q = p * uScale + uSeed * 17.0;
        float basin = smoothstep(0.16, 0.5, gnoise(q * 0.42 + 21.0) + grain * 0.25);
        float pulse = 0.82 + 0.18 * sin(uTime * 0.7 + gnoise(q) * 6.0);
        float core = pow(crack, 1.8) + basin * 0.6 * smoothstep(0.25, 0.8, 0.5 + grain);
        float heat = clamp(core * pulse * (0.35 + uCharacter), 0.0, 1.3);
        vec3 lava = mix(uEmissive * 0.55, uAccent * 1.25, smoothstep(0.2, 0.75, heat));
        lava = mix(lava, vec3(1.0, 0.86, 0.5) * 1.7, smoothstep(0.75, 1.25, heat));
        g.emit += lava * heat * (0.6 + 1.5 * uCharacter);
      }
    }
  `,
  gas: /* glsl */ `
    void ground(vec3 p, vec4 aux, inout Ground g) {
      float seed = uSeed * 37.0;
      vec3 s = p * vec3(1.0, 2.6, 1.0) + seed;
      vec3 roll = vec3(gnoise(s * 1.6 + vec3(uTime * 0.02, 0.0, 0.0)), gnoise(s * 1.6 + 5.0), gnoise(s * 1.6 + 11.0));
      // Two rounds of warping turn clean stripes into the curled edges a real
      // jet stream has; swirl-type worlds are pushed until bands dissolve.
      vec3 w = s + roll * (0.24 + 1.15 * uCharacter);
      vec3 curl = vec3(gnoise(w * 2.4 + 3.0), gnoise(w * 2.4 + 8.0), gnoise(w * 2.4 + 1.0));
      vec3 v = w + curl * (0.12 + 0.55 * uCharacter);

      float lat = p.y + roll.y * 0.045 + curl.x * 0.022;
      float broad = gnoise(vec3(seed, lat * uScale, 1.0));
      float thin = gnoise(vec3(seed + 4.0, lat * uScale * 3.2, 2.0));
      float stripe = 0.5 + broad * 0.95 + thin * 0.34;
      float marble = 0.5 + 1.15 * fbm(v * 1.25, octaves(2.0));
      float tone = mix(stripe, marble, clamp(uCharacter * 0.9, 0.0, 0.92));
      tone += fbm(v * vec3(3.0, 6.5, 3.0), octaves(8.0)) * 0.24;

      g.albedo = mix(uBase * 0.5, uBase, smoothstep(0.02, 0.42, tone));
      g.albedo = mix(g.albedo, uAccent, smoothstep(0.4, 0.82, tone));
      g.albedo = mix(g.albedo, mix(uAccent, uDetail, uCover > 0.6 ? 0.0 : 0.75), smoothstep(0.84, 1.16, tone));

      if (uCover > 0.02) {
        vec3 eye = normalize(vec3(0.62, -0.34, 0.71));
        vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), eye));
        vec2 local = vec2(dot(p, east), dot(p, cross(eye, east)) * 1.75) / (0.34 * uCover);
        float d = length(local);
        if (dot(p, eye) > 0.0 && d < 1.7) {
          float twist = 3.4 * exp(-d * 1.4) + uTime * 0.05;
          float cs = cos(twist);
          float sn = sin(twist);
          vec2 spun = mat2(cs, -sn, sn, cs) * local;
          float arms = fbm(vec3(spun * 2.6, seed), octaves(6.0)) + 0.5 * gnoise(vec3(d * 7.0 - twist, seed, 4.0));
          float body = smoothstep(1.08, 0.72, d + arms * 0.1);
          vec3 storm = mix(uDetail * 0.72, mix(uDetail, uAccent, 0.45), clamp(0.5 + arms, 0.0, 1.0));
          storm = mix(storm, uDetail * 0.5, smoothstep(0.28, 0.0, d) * 0.6);
          g.albedo = mix(g.albedo, storm, body);
          float collar = exp(-pow((d - 1.12) / 0.13, 2.0));
          g.albedo = mix(g.albedo, mix(uAccent, vec3(1.0), 0.45), collar * 0.5);
        }
      }
      g.albedo *= 1.0 - 0.34 * smoothstep(0.62, 1.0, abs(p.y));
      g.gloss = 0.0;
    }
  `,
  crystal: /* glsl */ `
    void ground(vec3 p, vec4 aux, inout Ground g) {
      vec3 q = p * 2.2 + uSeed * 13.0;
      // Looked into rather than at: the same shard field sampled at three
      // depths along the view, so facets appear to hold something.
      vec3 into = -normalize(mat3(uToObject) * normalize(cameraPosition - vWorld));
      float inner = 0.0;
      for (int i = 0; i < 3; i++) {
        float depth = 0.16 * float(i + 1);
        vec3 shard = worley(q + into * depth * 3.0);
        inner += (1.0 - smoothstep(0.0, 0.07, shard.y - shard.x)) * (0.65 - 0.17 * float(i));
        inner += pow(shard.z, 5.0) * 0.28;
      }
      g.albedo = mix(uBase, uAccent, 0.22 + 0.4 * gnoise(q * 0.8));
      g.emit += mix(uEmissive, uAccent, 0.5) * inner * 0.42;
      g.gloss = 1.0;
    }
  `,
};

export function planetFragmentShader(archetype: string): string {
  return /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform float uSeed;
  uniform vec3 uBase;
  uniform vec3 uAccent;
  uniform vec3 uDetail;
  uniform vec3 uEmissive;
  uniform float uGlow;
  uniform float uScale;
  uniform float uCharacter;
  uniform float uCover;
  uniform float uRelief;
  uniform float uAir;
  uniform vec3 uAirColor;
  uniform float uAurora;
  uniform vec3 uSun;
  uniform vec3 uRimDirection;
  uniform vec3 uRingNormal;
  uniform vec2 uRingSpan;
  uniform vec3 uCenter;
  uniform float uRadius;
  uniform mat4 uToObject;
  varying vec3 vObject;
  varying vec3 vNormalW;
  varying vec3 vWorld;

  struct Ground {
    vec3 albedo;
    float gloss;
    float cloud;
    vec3 emit;
  };

  ${NOISE_GLSL}
  ${RING_GLSL}

  // How much of the ground one pixel covers, and how many octaves of a unit
  // noise fit before they alias. A world across the sky computes two; the same
  // world filling the screen computes them all.
  float gPixel;
  float gLod;
  float octaves(float frequency) {
    return clamp(gLod - log2(frequency), 1.0, float(OCTAVES));
  }

  ${ARCHETYPE_GLSL[archetype] ?? ARCHETYPE_GLSL.rock}

  void main() {
    vec3 p = normalize(vObject);
    vec3 view = normalize(cameraPosition - vWorld);
    #ifdef FACETED
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    if (dot(n, view) < 0.0) n = -n;
    #else
    vec3 n = normalize(vNormalW);
    #endif

    vec3 across = fwidth(p);
    gPixel = max(length(across), 0.0006);
    gLod = log2(0.55 / gPixel);

    Ground g;
    g.albedo = uBase;
    g.gloss = 0.0;
    g.cloud = 0.0;
    g.emit = vec3(0.0);
    vec4 aux = vec4(0.0);
    vec3 bump = n;
    #ifdef TERRAIN
    float here = terrain(p, aux);
    // Relief below a pixel is noise, not terrain, so it fades with distance —
    // and with it the two extra samples of the ground it takes to light.
    float relief = uRelief * (1.0 - smoothstep(0.028, 0.06, gPixel));
    if (relief > 0.001) {
      // Slope from two real neighbours rather than screen derivatives, which
      // only exist once per 2x2 block and leave the ground looking pixelated.
      float reach = gPixel * 0.8;
      vec3 east = normalize(cross(abs(p.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), p));
      vec3 north = cross(p, east);
      vec4 unused;
      float de = (terrain(normalize(p + east * reach), unused) - here) / reach;
      float dn = (terrain(normalize(p + north * reach), unused) - here) / reach;
      vec3 tilted = normalize(p - (east * de + north * dn) * relief * 0.2);
      bump = normalize(tilted * mat3(uToObject));
    }
    #endif
    ground(p, aux, g);

    float facing = dot(n, uSun);
    float lit = max(dot(bump, uSun), 0.0) * smoothstep(-0.06, 0.12, facing);
    #if !defined(TERRAIN) && !defined(FACETED)
    // Cloud tops scatter, so a gas giant's day fades out instead of ending.
    lit = pow(clamp(facing * 0.86 + 0.14, 0.0, 1.0), 1.35);
    #endif
    float cloudLit = max(facing * 0.85 + 0.15, 0.0) * smoothstep(-0.12, 0.1, facing);
    // Air carries light a little way past the terminator.
    float dusk = smoothstep(-0.28, 0.32, facing);

    float shade = 1.0;
    if (uRingSpan.y > 0.0) {
      // Where the line to the sun crosses the ring plane, the rings eclipse it.
      vec3 rel = (vWorld - uCenter) / uRadius;
      float along = -dot(rel, uRingNormal) / dot(uSun, uRingNormal);
      if (along > 0.0) {
        shade = 1.0 - 0.78 * ringDensity(length(rel + uSun * along), uRingSpan, uSeed, 0.02);
      }
    }

    vec3 sunlight = vec3(1.0, 0.955, 0.88) * 1.72 * shade;
    vec3 ambient = vec3(0.028, 0.034, 0.052);
    vec3 colour = g.albedo * (sunlight * lit + ambient);

    vec3 halfway = normalize(uSun + view);
    float sharp = pow(max(dot(bump, halfway), 0.0), mix(24.0, 150.0, g.gloss));
    colour += sunlight * sharp * g.gloss * 0.85 * step(0.0, facing);

    float mu = clamp(dot(n, view), 0.0, 1.0);
    float graze = 1.0 - mu;

    #ifdef FACETED
    // Dispersion: each facet picks its own slice of the spectrum, and the
    // slice slides as the viewer moves.
    float phase = dot(n, vec3(0.7, 1.3, 0.9)) * 1.6 + mu * 1.9 + uTime * 0.03;
    vec3 spectrum = 0.5 + 0.5 * cos(6.2831 * (phase + vec3(0.0, 0.33, 0.67)));
    vec3 sheen = mix(uAccent, spectrum, 0.25 + 0.65 * uCharacter);
    colour += sheen * pow(graze, 1.6) * 0.85;
    float glint = pow(max(dot(reflect(-view, n), uSun), 0.0), 26.0);
    colour += mix(vec3(1.0), spectrum, 0.35) * glint * 2.2;
    colour += uAccent * pow(max(dot(-view, uSun) * 0.5 + 0.5, 0.0), 3.0) * 0.12;
    #endif

    if (g.cloud > 0.001) {
      vec3 deck = vec3(1.0, 0.99, 0.97) * (sunlight * cloudLit * 0.78 + ambient * 1.6);
      colour = mix(colour, deck, g.cloud);
      g.emit *= 1.0 - g.cloud * 0.8;
    }

    // Self-light: molten rock, minerals, a legendary world's own glow.
    colour += g.emit;
    colour += uEmissive * uGlow * (0.1 + 0.42 * pow(graze, 2.2));

    if (uAurora > 0.001) {
      float ang = atan(p.z, p.x);
      float wander = gnoise(vec3(cos(ang) * 1.6, sin(ang) * 1.6, uTime * 0.05 + uSeed * 5.0)) * 0.1;
      float oval = exp(-pow((abs(p.y) - 0.8 - wander) / 0.075, 2.0));
      float curtain = pow(ridged(vec3(cos(ang) * 7.0, p.y * 3.0, sin(ang) * 7.0 + uTime * 0.12), 3.0), 2.2);
      float dark = 1.0 - smoothstep(-0.15, 0.55, facing) * 0.82;
      colour += mix(uAccent, vec3(0.75, 0.55, 1.0), smoothstep(0.78, 0.98, abs(p.y))) * oval * curtain * dark * uAurora * 2.4;
    }

    if (uAir > 0.001) {
      float haze = pow(graze, 2.4);
      vec3 sky = mix(uAirColor * vec3(1.3, 0.62, 0.36), uAirColor, smoothstep(-0.05, 0.42, facing));
      colour = mix(colour, sky * (0.12 + 1.15 * dusk) * shade, clamp(haze * (0.35 + uAir * 11.0), 0.0, 0.92) * (0.15 + 0.85 * dusk));
    }

    // The accretion disk hangs behind this whole sky; its glow catches edges.
    float rim = pow(graze, 3.2) * max(dot(n, uRimDirection), 0.0);
    colour += vec3(1.0, 0.62, 0.26) * rim * 0.5;

    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;
}

export const ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform vec3 uAirColor;
  uniform float uAir;
  uniform vec3 uSun;
  uniform vec3 uCenter;
  uniform float uRadius;
  // How much larger the shell is drawn than the planet it wraps.
  uniform float uShell;
  varying vec3 vWorld;

  void main() {
    // Closest approach of this line of sight to the planet, in radii. Working
    // from that instead of the shell's own normal is what lets the air fade
    // out into space rather than ending at the edge of a second sphere.
    vec3 dir = normalize(vWorld - cameraPosition);
    vec3 rel = (cameraPosition - uCenter) * uShell / uRadius;
    vec3 nearest = rel - dir * dot(rel, dir);
    float b = length(nearest);
    float height = b - 1.0;
    float density = exp(-max(height, 0.0) / uAir) * smoothstep(-0.03, 0.0, height);
    density *= 1.0 - smoothstep(uAir * 3.4, uAir * 5.0, height);
    float facing = dot(nearest / b, uSun);
    float day = smoothstep(-0.42, 0.5, facing);
    vec3 colour = mix(uAirColor * vec3(1.35, 0.6, 0.34), uAirColor, smoothstep(-0.2, 0.3, facing));
    // Looking toward the sun through the limb, the air lights up from behind.
    float forward = pow(max(dot(dir, uSun), 0.0), 6.0);
    vec3 glow = colour * density * (0.05 + 0.95 * day + forward * 1.4);
    // Premultiplied, so on a transparent canvas the air only covers what it lights.
    gl_FragColor = vec4(glow, max(glow.r, max(glow.g, glow.b)));
    #include <colorspace_fragment>
  }
`;

export const RING_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uSeed;
  uniform vec2 uRingSpan;
  uniform vec3 uRingNormal;
  uniform vec3 uSun;
  uniform vec3 uCenter;
  uniform float uRadius;
  varying vec3 vWorld;
  ${NOISE_GLSL}
  ${RING_GLSL}

  void main() {
    vec3 rel = (vWorld - uCenter) / uRadius;
    float radius = length(rel);
    float density = ringDensity(radius, uRingSpan, uSeed, fwidth(radius));
    if (density < 0.004) discard;

    // The planet's shadow, cast across the far side of its own rings.
    float along = dot(rel, uSun);
    float miss = length(rel - uSun * along);
    float shadow = along < 0.0 ? smoothstep(0.96, 1.04, miss) : 1.0;

    vec3 view = normalize(cameraPosition - vWorld);
    float sunSide = dot(uSun, uRingNormal);
    float viewSide = dot(view, uRingNormal);
    // Lit face reflects; the unlit face only passes what gets through.
    float reflected = 0.38 + 0.75 * abs(sunSide);
    float through = 0.55 * (1.0 - density * 0.6);
    float light = sunSide * viewSide > 0.0 ? reflected : through;
    light += pow(max(dot(-view, uSun), 0.0), 8.0) * 1.1;

    float t = (radius - uRingSpan.x) / (uRingSpan.y - uRingSpan.x);
    float tint = 0.5 + 0.6 * gnoise(vec3(t * 13.0, uSeed * 51.0, 9.0));
    vec3 colour = mix(uColor * vec3(0.72, 0.64, 0.58), uColor * 1.12, clamp(tint, 0.0, 1.0));
    colour *= (0.05 + light * shadow) * 1.15;
    gl_FragColor = vec4(colour, density * 0.92);
    #include <colorspace_fragment>
  }
`;
