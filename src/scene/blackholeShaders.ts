import { NOISE_GLSL } from './noiseGlsl';
import { SKY_LOOKUP_GLSL } from './skyShaders';

/**
 * The black hole, traced the way light actually travels around one.
 *
 * Lengths are in Schwarzschild radii. Each ray follows the real null geodesic,
 * so the pieces of the picture are consequences rather than decoration: the
 * far side of the disk arches over the shadow because that light was bent over
 * it, and the thin bright line hugging the shadow is the disk again, seen by
 * light that went all the way around first.
 */

/** World units per Schwarzschild radius, as a fraction of the hole's scale. */
export const BLACKHOLE_RADIUS_PER_SCALE = 0.74;
/** Impact parameter below which light is captured: the edge of the shadow. */
export const BLACKHOLE_SHADOW_RADIUS = 1.5 * Math.sqrt(3);
export const BLACKHOLE_DISK_INNER = 2.25;
export const BLACKHOLE_DISK_OUTER = 12.5;
/** Rays are bent inside this radius and travel straight outside it. */
export const BLACKHOLE_INFLUENCE = 15.5;

const glsl = (value: number) => value.toFixed(4);

export const BLACKHOLE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Turbulence of the disk, unrolled: angle runs along x and repeats, radius
 * along y. Baked once and mip-mapped, so a hundred steps of marching cost a
 * handful of texture reads and the finest streaks blur instead of crawling.
 */
export const DISK_TEXTURE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  ${NOISE_GLSL}
  void main() {
    float angle = vUv.x * 6.28318530718;
    // Sampling on a circle is what makes the texture meet itself seamlessly.
    vec2 ring = vec2(cos(angle), sin(angle));
    float r = vUv.y;

    // Gas is drawn out along its orbit: many times finer across than along.
    vec3 broad = vec3(ring * 1.5, r * 7.0);
    float warp = gnoise(broad + 4.0);
    float streaks = fbm(vec3(ring * 2.3, r * 34.0 + warp * 1.7), 5.0);
    float threads = ridged(vec3(ring * 3.4, r * 62.0 + warp * 2.6 + 9.0), 4.0);
    float clouds = fbm(vec3(ring * 2.8, r * 9.0) + warp * 0.8 + 17.0, 5.0);
    float lanes = smoothstep(0.1, 0.62, 0.5 + fbm(vec3(ring * 1.1, r * 19.0 + 31.0), 4.0));

    gl_FragColor = vec4(
      clamp(0.5 + streaks * 0.95, 0.0, 1.0),
      clamp(threads * 1.05, 0.0, 1.0),
      clamp(0.5 + clouds * 0.95, 0.0, 1.0),
      lanes
    );
  }
`;

export const DISK_TEXTURE_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const DISK_TEXTURE_WIDTH = 1024;
export const DISK_TEXTURE_HEIGHT = 512;

export const BLACKHOLE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec3 vWorldPos;
  uniform float uTime;
  /** 0..1 while a star is being carried over; the hole notices. */
  uniform float uArousal;
  /** Seconds since something fell in, or -1. */
  uniform float uSwallow;
  uniform vec3 uCameraPos;
  uniform vec3 uCenter;
  uniform float uScale;
  uniform int uSteps;
  uniform vec3 uDiskX;
  uniform vec3 uDiskN;
  uniform vec3 uDiskZ;
  uniform float uGain;
  uniform sampler2D uDisk;
  uniform float uDiskReady;
  ${SKY_LOOKUP_GLSL}

  const float SHADOW = ${glsl(BLACKHOLE_SHADOW_RADIUS)};
  const float DIN = ${glsl(BLACKHOLE_DISK_INNER)};
  const float DOUT = ${glsl(BLACKHOLE_DISK_OUTER)};
  const float RINF = ${glsl(BLACKHOLE_INFLUENCE)};
  const float TAU = 6.28318530718;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }

  // The real background stars are points and cannot be bent, so the few seen
  // through the lens are drawn here, in the direction their light came from.
  vec3 starsAt(vec3 d) {
    vec3 a = abs(d);
    vec2 face = a.x > a.y && a.x > a.z ? d.yz / a.x : (a.y > a.z ? d.xz / a.y : d.xy / a.z);
    vec2 q = face * 46.0;
    vec2 cell = floor(q);
    float pick = hash(cell + 3.1);
    vec2 at = vec2(hash(cell + 7.3), hash(cell + 1.9)) * 0.6 + 0.2;
    float glow = smoothstep(0.17, 0.0, length(fract(q) - at));
    vec3 tint = mix(vec3(1.0, 0.86, 0.7), vec3(0.72, 0.82, 1.0), hash(cell + 5.5));
    return tint * glow * glow * step(0.7, pick) * (0.25 + hash(cell + 9.9));
  }

  // Ember, orange, gold, white and, only on the side rushing at you, a breath
  // of blue: how hot gas looks once its own speed has shifted its colour.
  vec3 heatColour(float t) {
    vec3 c = mix(vec3(0.16, 0.025, 0.004), vec3(0.78, 0.17, 0.018), smoothstep(0.12, 0.38, t));
    c = mix(c, vec3(1.04, 0.44, 0.06), smoothstep(0.34, 0.6, t));
    c = mix(c, vec3(1.1, 0.79, 0.36), smoothstep(0.56, 0.84, t));
    c = mix(c, vec3(1.12, 1.04, 0.88), smoothstep(0.8, 1.08, t));
    return mix(c, vec3(0.94, 1.02, 1.2), smoothstep(1.12, 1.5, t));
  }

  // Turbulence carried round by the orbit. The inside laps the outside, which
  // would wind any one pattern up into nothing, so two copies take turns: each
  // fades out before it has sheared too far and starts over unseen.
  vec4 gas(float r, float angle, float lod) {
    float omega = 2.3 * pow(r, -1.5);
    float v = (r - DIN) / (DOUT - DIN);
    float beat = uTime / 11.0;
    vec4 total = vec4(0.0);
    for (int i = 0; i < 2; i++) {
      float phase = fract(beat + 0.5 * float(i));
      float turn = angle - omega * 11.0 * (phase - 0.5) - uTime * 0.06;
      vec4 one = textureLod(uDisk, vec2(turn / TAU + 0.37 * float(i), v), lod);
      total += one * (1.0 - abs(2.0 * phase - 1.0));
    }
    return total;
  }

  // Follows one ray. Returns premultiplied light and coverage; 'away' is where
  // it was heading when it left, for looking up the sky behind.
  vec4 follow(vec3 eye, vec3 rd0, float grain, float pixel, out vec3 away, out float swing) {
    away = rd0;
    swing = 0.0;
    float along = dot(eye, rd0);
    float reach = along * along - dot(eye, eye) + RINF * RINF;
    if (reach < 0.0) return vec4(0.0);

    vec3 p = eye + rd0 * max(-along - sqrt(reach), 0.0);
    vec3 v = rd0;
    // Conserved along the whole path, which is why it needs working out once.
    vec3 momentum = cross(p, v);
    float h2 = dot(momentum, momentum);
    float impact = sqrt(h2);

    vec3 light = vec3(0.0);
    float open = 1.0;
    float stride = clamp(9.0 / float(uSteps), 0.085, 0.24);
    float y0 = dot(p, uDiskN);

    for (int i = 0; i < 160; i++) {
      if (i >= uSteps || open < 0.006) break;
      float r2 = dot(p, p);
      float r = sqrt(r2);
      if (r < 1.02) { open = 0.0; break; }
      if (r > RINF + 0.6) break;

      // Short steps where space is steep, long ones where it is nearly flat.
      float dt = stride * max(r - 0.55, 0.42);
      if (i == 0) dt *= 0.35 + 0.65 * grain;
      vec3 pull = -1.5 * h2 * p / (r2 * r2 * r);
      vec3 mid = v + pull * dt * 0.5;
      vec3 next = p + mid * dt;
      float n2 = dot(next, next);
      v = mid - 1.5 * h2 * next / (n2 * n2 * sqrt(n2)) * dt * 0.5;

      float y1 = dot(next, uDiskN);
      float slope = y1 - y0;
      // Where this step comes closest to the plane of the disk.
      float t = abs(slope) > 1e-4 ? clamp(-y0 / slope, 0.0, 1.0) : 0.5;
      vec3 at = mix(p, next, t);
      float radius = length(at - uDiskN * dot(at, uDiskN));
      if (radius > DIN * 0.86 && radius < DOUT) {
        float n = clamp((radius - DIN) / (DOUT - DIN), 0.0, 1.0);
        float thick = 0.04 + 0.013 * radius * smoothstep(0.0, 0.4, n);
        float nearest = abs(mix(y0, y1, t));
        if (nearest < thick * 2.4) {
          // The slab is integrated exactly across the step, so its softness
          // does not depend on how many steps happened to land inside it.
          vec2 e = vec2(y0, y1) / thick;
          vec2 erf = sign(e) * sqrt(1.0 - exp(-e * e * 1.2732));
          float travelled = length(next - p);
          float column = abs(slope) > thick * 0.02
            ? 0.886 * thick * abs(erf.y - erf.x) / abs(slope) * travelled
            : exp(-e.x * e.x) * travelled;
          column = min(column / thick, 4.0);

          float x = dot(at, uDiskX);
          float z = dot(at, uDiskZ);
          float angle = atan(z, x);
          float texel = TAU * radius / ${DISK_TEXTURE_WIDTH.toFixed(1)};
          float lod = clamp(log2(max(pixel / max(texel, 1e-4), 1.0)), 0.0, 6.0);
          vec4 g = gas(radius, angle, lod);

          float inner = smoothstep(DIN * 0.88, DIN * 1.2, radius);
          // The rim is torn, not cut: gas thins out in wisps over its last half.
          float outer = 1.0 - smoothstep(DOUT * 0.3, DOUT, radius + (g.b - 0.5) * 6.0);
          float weave = 0.03 + 1.9 * pow(g.r, 3.4) + 1.5 * g.g * g.g * g.b;
          float density = inner * outer * weave * mix(0.12, 1.0, g.a);

          // Gas moving toward you is brighter and hotter, gas climbing out of
          // the well is dimmer and cooler. Held back from the full physical
          // contrast, which would leave the far half of the disk black.
          vec3 orbit = normalize(cross(uDiskN, at));
          float beta = 0.62 * inversesqrt(max(radius, 1.6));
          float shift = 1.0 / (1.0 + beta * dot(orbit, normalize(v)));
          float climb = sqrt(max(1.0 - 1.0 / radius, 0.05));
          float g1 = shift * climb * 1.12;

          float heat = pow(DIN * 1.1 / radius, 0.68) * mix(0.56, 1.28, g.r) * pow(g1, 0.85);
          float power = (0.3 + 1.7 * pow(DIN / radius, 1.35)) * pow(g1, 1.45);

          // A knot of gas, brighter than the rest, that you can follow round.
          float lead = fract((angle - uTime * 0.46) / TAU + 0.5) - 0.5;
          float knot = exp(-pow((radius - 3.7 - 0.5 * g.b) / 0.55, 2.0))
            * (lead < 0.0 ? exp(lead * 9.0) : exp(-lead * 60.0));
          heat += knot * 0.22;
          power += knot * 2.1;

          power *= 1.0 + uArousal * 0.7;
          heat += uArousal * 0.08;
          if (uSwallow >= 0.0) {
            // What fell in lights the disk from the inside out.
            float front = 1.6 + uSwallow * 5.2;
            float wave = exp(-pow((radius - front) / (0.7 + uSwallow * 0.6), 2.0)) * exp(-uSwallow * 0.9);
            power += wave * 5.0;
            heat += wave * 0.45;
          }

          float opacity = 1.0 - exp(-density * column * 0.62);
          light += heatColour(heat) * power * opacity * open * 1.12;
          open *= 1.0 - opacity * 0.86;
        }
      }
      p = next;
      y0 = y1;
    }

    away = normalize(v);
    swing = length(away - rd0);
    // The edge of the shadow is one exact number, so it is drawn from that
    // number instead of from whichever pixels the march happened to swallow.
    float edge = smoothstep(SHADOW - pixel * 0.9, SHADOW + pixel * 0.9, impact);
    return vec4(light, 1.0 - open * edge);
  }

  void main() {
    float unit = max(uScale, 0.001) * ${glsl(BLACKHOLE_RADIUS_PER_SCALE)};
    vec3 eye = (uCameraPos - uCenter) / unit;
    vec3 ray = normalize(vWorldPos - uCameraPos);
    vec3 dx = dFdx(ray);
    vec3 dy = dFdy(ray);
    float pixel = length(dx) * length(eye);
    float impact = length(cross(eye, ray));
    if (impact > RINF) discard;

    float grain = hash(gl_FragCoord.xy);
    vec3 away;
    float swing;
    vec4 traced = follow(eye, ray, grain, pixel, away, swing);

    #ifdef FINE_EDGE
    // Everything thin lives right around the shadow. Only there is it worth
    // looking twice more.
    if (impact > SHADOW * 0.86 && impact < SHADOW * 1.24) {
      vec3 a2;
      float s2;
      traced += follow(eye, normalize(ray + dx * 0.34 - dy * 0.2), fract(grain + 0.25), pixel, a2, s2);
      traced += follow(eye, normalize(ray - dx * 0.34 + dy * 0.2), fract(grain + 0.5), pixel, a2, s2);
      traced /= 3.0;
    }
    #endif

    // Hue-preserving tone map: exposing each channel on its own pushes the
    // orange toward flat yellow, so luminance is mapped and colour rescaled.
    vec3 light = traced.rgb;
    float lum = max(dot(light, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
    vec3 kept = light * ((1.0 - exp(-lum * uGain)) / lum);
    vec3 clipped = vec3(1.0) - exp(-light * uGain);
    vec3 shown = mix(kept, clipped, 0.24) * (1.0 + 0.7 * smoothstep(1.4, 5.0, lum * uGain));

    // Light that got past shows the sky it was really headed for, smearing the
    // Milky Way into arcs. It takes over as the bending takes hold.
    float strong = smoothstep(0.02, 0.11, swing) * uSkyFade;
    float behind = 1.0 - traced.a;
    vec3 bent = (skyAt(away) + starsAt(away) * smoothstep(0.03, 0.12, swing)) * strong * behind;

    float cover = 1.0 - behind * (1.0 - strong);
    if (cover <= 0.003) discard;
    gl_FragColor = vec4((shown + bent) / cover, cover);
    gl_FragColor.rgb *= uDiskReady;
    #include <colorspace_fragment>
  }
`;
