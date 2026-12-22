import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  BackSide,
  BoxGeometry,
  Color,
  CubeCamera,
  LinearFilter,
  Mesh,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector3,
  WebGLCubeRenderTarget,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from 'three';

import { BAND_NORMAL, SPACE_BACKGROUND_COLOR } from './backgroundModel';
import {
  SKY_BAKE_FRAGMENT_SHADER,
  SKY_BAKE_VERTEX_SHADER,
  SKY_DOME_FRAGMENT_SHADER,
  SKY_DOME_VERTEX_SHADER,
} from './skyShaders';

const FACE_COUNT = 6;
const FADE_SECONDS = 1.6;
/** Edge of a cube face; the clouds are soft, so phones lose nothing at 512. */
const FACE_SIZE_FINE = 1024;
const FACE_SIZE_COARSE = 512;

/** The galactic centre: on the band, low and to the right of the opening view. */
const CORE_DIRECTION = new Vector3(0.36, -0.28, -0.89)
  .projectOnPlane(new Vector3(BAND_NORMAL.x, BAND_NORMAL.y, BAND_NORMAL.z))
  .normalize();

/** Uniform objects handed to every shader that samples the sky. */
export interface SkyUniforms {
  uSky: { value: Texture | null };
  uSkyFade: { value: number };
}

export function createSkyUniforms(): SkyUniforms {
  return { uSky: { value: null }, uSkyFade: { value: 0 } };
}

interface SkyBake {
  target: WebGLCubeRenderTarget;
  /** Paints one face; returns false once the whole sky is done. */
  step(gl: WebGLRenderer): boolean;
  restart(): void;
  dispose(): void;
}

function createSkyBake(size: number): SkyBake {
  const target = new WebGLCubeRenderTarget(size, {
    depthBuffer: false,
    format: RGBAFormat,
    generateMipmaps: false,
    magFilter: LinearFilter,
    minFilter: LinearFilter,
    type: UnsignedByteType,
  });
  const geometry = new BoxGeometry(10, 10, 10);
  const material = new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    fragmentShader: SKY_BAKE_FRAGMENT_SHADER,
    side: BackSide,
    toneMapped: false,
    uniforms: {
      uBandNormal: { value: new Vector3(BAND_NORMAL.x, BAND_NORMAL.y, BAND_NORMAL.z) },
      uCore: { value: CORE_DIRECTION },
    },
    vertexShader: SKY_BAKE_VERTEX_SHADER,
  });
  const scene = new Scene();
  scene.add(new Mesh(geometry, material));
  const rig = new CubeCamera(0.1, 100, target);
  let face = 0;

  return {
    target,
    step(gl) {
      if (face >= FACE_COUNT) return false;
      if (rig.coordinateSystem !== gl.coordinateSystem) {
        rig.coordinateSystem = gl.coordinateSystem;
        rig.updateCoordinateSystem();
        rig.updateMatrixWorld();
      }
      const previous = gl.getRenderTarget();
      const previousFace = gl.getActiveCubeFace();
      gl.setRenderTarget(target, face);
      gl.render(scene, rig.children[face] as PerspectiveCamera);
      gl.setRenderTarget(previous, previousFace);
      face += 1;
      return true;
    },
    restart() {
      face = 0;
    },
    dispose() {
      target.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * The sky behind everything. Painted a face per frame during the opening
 * flight so no single frame pays for it, then faded in as one.
 */
export function SkyDome({
  coarsePointer,
  sky,
}: {
  coarsePointer: boolean;
  sky: SkyUniforms;
}) {
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  const bake = useMemo(
    () => createSkyBake(coarsePointer ? FACE_SIZE_COARSE : FACE_SIZE_FINE),
    [coarsePointer],
  );
  const { geometry, material } = useMemo(() => ({
    geometry: new BoxGeometry(2, 2, 2),
    material: new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      fragmentShader: SKY_DOME_FRAGMENT_SHADER,
      side: BackSide,
      toneMapped: false,
      uniforms: { ...sky, uFloor: { value: new Color(SPACE_BACKGROUND_COLOR) } },
      vertexShader: SKY_DOME_VERTEX_SHADER,
    }),
  }), [sky]);

  useEffect(() => {
    sky.uSky.value = bake.target.texture;
    sky.uSkyFade.value = 0;
    // A lost context comes back with empty render targets, so paint it again.
    const repaint = () => {
      bake.restart();
      sky.uSkyFade.value = 0;
      invalidate();
    };
    const canvas = gl.domElement;
    canvas.addEventListener('webglcontextrestored', repaint);
    return () => {
      canvas.removeEventListener('webglcontextrestored', repaint);
      sky.uSky.value = null;
      bake.dispose();
    };
  }, [bake, gl, invalidate, sky]);
  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);

  useFrame((_, delta) => {
    if (bake.step(gl)) {
      invalidate();
      return;
    }
    if (sky.uSkyFade.value < 1) {
      sky.uSkyFade.value = Math.min(1, sky.uSkyFade.value + Math.min(delta, 0.1) / FADE_SECONDS);
      invalidate();
    }
  });

  return (
    <mesh
      frustumCulled={false}
      geometry={geometry}
      material={material}
      name="sky-dome"
      raycast={() => null}
      renderOrder={-1000}
    />
  );
}
