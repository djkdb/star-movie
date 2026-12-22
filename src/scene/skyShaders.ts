import { NOISE_GLSL } from './noiseGlsl';

/**
 * The deep sky, painted once into a cube map and then only looked up.
 *
 * It used to be ninety-eight large additive sprites — the most overdraw in the
 * scene, for clouds that read as grey smudges. Baking lets every texel afford
 * domain-warped gas, dust lanes and a galactic core, and leaves one texture
 * fetch per pixel afterwards.
 */

/** Brightest value the baked map can hold; the store is square-root encoded. */
const SKY_RANGE = '0.5';

export const SKY_BAKE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const SKY_BAKE_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform vec3 uBandNormal;
  uniform vec3 uCore;
  varying vec3 vDirection;
  ${NOISE_GLSL}

  void main() {
    vec3 d = normalize(vDirection);

    // Two rounds of warping: the first bends the clouds, the second frays them.
    vec3 q = d * 1.55 + 13.7;
    vec3 warp = vec3(fbm(q + 1.7, 4.0), fbm(q + 9.2, 4.0), fbm(q + 5.4, 4.0));
    vec3 q2 = q * 1.25 + warp * 1.7;
    vec3 fray = vec3(fbm(q2 + 3.1, 5.0), fbm(q2 + 7.9, 5.0), fbm(q2 + 6.6, 5.0));
    vec3 cloud = q2 + fray * 0.85;

    // --- The band: a galaxy seen from inside it. Far less warped than the gas:
    // it is a crowd of stars, and it has to look grained rather than poured.
    vec3 grainAt = d * 4.2 + warp * 0.75 + 21.0;
    float lat = dot(d, uBandNormal) + warp.x * 0.1 + fray.y * 0.03;
    float toCore = dot(d, uCore);
    float bulge = exp(-(1.0 - toCore) * 11.0);
    float width = 0.12 + 0.1 * bulge;
    float glow = exp(-pow(lat / width, 2.0));
    float wide = exp(-pow(lat / (width * 2.5), 2.0));
    float mottled = 0.5 + 1.35 * fbm(grainAt, 6.0) + 0.5 * fbm(grainAt * 4.3, 5.0);
    float along = 0.4 + 0.6 * smoothstep(-0.9, 0.8, toCore);
    float light = (glow * 0.9 + wide * 0.2) * clamp(mottled, 0.06, 1.8) * along;

    // Dust sits closest to the plane and is cut into it, never painted over.
    float rift = ridged(d * 2.5 + warp * 0.95 + fray * 0.22 + 31.0, 6.0);
    float lane = smoothstep(0.46, 0.8, rift) * exp(-pow((lat + 0.01) / (width * 0.7), 2.0));
    float veil = smoothstep(0.05, 0.5, fbm(grainAt * 0.8 + 47.0, 6.0)) * wide * 0.55;
    float dust = clamp(lane + veil, 0.0, 0.95);

    vec3 starlight = mix(vec3(0.42, 0.52, 0.95), vec3(1.0, 0.63, 0.74), clamp(bulge * bulge * 0.9, 0.0, 1.0));
    vec3 colour = starlight * light * (0.072 + 0.115 * bulge);
    colour *= 1.0 - dust * vec3(0.88, 0.92, 0.94);

    // The stars it is made of, just past the point of being told apart.
    vec3 field = NOISE_ROT * (NOISE_ROT * d) * 210.0 + warp * 6.0;
    vec3 pick = hash33(floor(field)) * 0.5 + 0.5;
    float point = smoothstep(0.42, 0.0, length(fract(field) - 0.3 - pick * 0.4));
    colour += mix(vec3(0.75, 0.84, 1.0), vec3(1.0, 0.86, 0.74), pick.y)
      * point * pow(pick.x, 7.0) * light * (1.0 - dust) * 0.42;

    // --- Emission nebulae: a few places, not everywhere.
    float where = smoothstep(0.02, 0.42, gnoise(d * 1.35 + 4.3) + 0.22 * warp.y + wide * 0.16);
    float gas = smoothstep(-0.06, 0.52, fbm(cloud * 1.45 + 61.0, 6.0));
    float threads = pow(ridged(cloud * 2.3 + 71.0, 6.0), 3.2);
    float body = where * (gas * 0.62 + gas * threads * 1.5);
    float hue = 0.5 + 0.85 * gnoise(d * 1.1 + 8.9) + warp.z * 0.5;
    vec3 indigo = vec3(0.11, 0.15, 0.56);
    vec3 violet = vec3(0.34, 0.13, 0.52);
    vec3 teal = vec3(0.05, 0.33, 0.42);
    vec3 gasColour = mix(teal, indigo, smoothstep(0.08, 0.42, hue));
    gasColour = mix(gasColour, violet, smoothstep(0.5, 0.86, hue));
    colour += gasColour * body * 0.17;
    // Hydrogen glows rose where the gas is thickest and folded on itself.
    float hearth = smoothstep(0.4, 0.95, gas * where) * threads;
    colour += vec3(0.86, 0.2, 0.34) * hearth * (0.09 + 0.12 * wide);

    // Between everything, a navy that is never quite black.
    float air = 0.5 + 0.5 * warp.x + 0.25 * fray.z;
    colour += vec3(0.0030, 0.0046, 0.0140) * clamp(0.55 + air, 0.2, 1.4);

    // Eight bits per channel hold this once it is square-rooted and dithered.
    vec3 encoded = sqrt(clamp(colour / ${SKY_RANGE}, 0.0, 1.0));
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    gl_FragColor = vec4(encoded + grain / 255.0, 1.0);
  }
`;

/** Shared by everything that looks at the baked sky, including bent light. */
export const SKY_LOOKUP_GLSL = /* glsl */ `
  uniform samplerCube uSky;
  uniform float uSkyFade;
  vec3 skyAt(vec3 direction) {
    vec3 stored = textureCube(uSky, direction).rgb;
    return stored * stored * ${SKY_RANGE} * uSkyFade;
  }
`;

export const SKY_DOME_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = position;
    // Rotation only: the sky is as far away from everywhere.
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position = vec4(clip.xy, clip.w * 0.999999, clip.w);
  }
`;

export const SKY_DOME_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  uniform vec3 uFloor;
  varying vec3 vDirection;
  ${SKY_LOOKUP_GLSL}
  void main() {
    vec3 colour = uFloor + skyAt(normalize(vDirection));
    // A dark gradient this wide bands without a little noise under it.
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    colour += grain * (0.0004 + colour * 0.02);
    gl_FragColor = vec4(max(colour, 0.0), 1.0);
    #include <colorspace_fragment>
  }
`;
