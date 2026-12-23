import {
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three';

import {
  DISK_TEXTURE_FRAGMENT_SHADER,
  DISK_TEXTURE_HEIGHT,
  DISK_TEXTURE_VERTEX_SHADER,
  DISK_TEXTURE_WIDTH,
} from './blackholeShaders';

export interface DiskBake {
  texture: Texture;
  /** Paints the gas on the first call; free after that. */
  ensure(gl: WebGLRenderer): void;
  restart(): void;
  dispose(): void;
}

/** The accretion disk's turbulence, painted once on the GPU and kept. */
export function createDiskBake(): DiskBake {
  const target = new WebGLRenderTarget(DISK_TEXTURE_WIDTH, DISK_TEXTURE_HEIGHT, {
    depthBuffer: false,
    format: RGBAFormat,
    generateMipmaps: true,
    magFilter: LinearFilter,
    minFilter: LinearMipmapLinearFilter,
    type: UnsignedByteType,
    wrapS: RepeatWrapping,
  });
  let painted = false;
  return {
    texture: target.texture,
    ensure(gl) {
      if (painted) return;
      painted = true;
      const geometry = new PlaneGeometry(2, 2);
      const material = new ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        fragmentShader: DISK_TEXTURE_FRAGMENT_SHADER,
        toneMapped: false,
        vertexShader: DISK_TEXTURE_VERTEX_SHADER,
      });
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      const scene = new Scene();
      scene.add(mesh);
      const previous = gl.getRenderTarget();
      const previousFace = gl.getActiveCubeFace();
      gl.setRenderTarget(target);
      gl.render(scene, new OrthographicCamera(-1, 1, 1, -1, 0, 1));
      gl.setRenderTarget(previous, previousFace);
      geometry.dispose();
      material.dispose();
    },
    restart() {
      painted = false;
    },
    dispose() {
      target.dispose();
    },
  };
}
