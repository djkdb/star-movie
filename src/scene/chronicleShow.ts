import type { MutableRefObject } from 'react';

import type { Chronicle } from './chronicleModel';

/**
 * A chronicle being played. Its clock belongs to whoever flies the camera, not
 * to the wall: a phone still compiling shaders spends the opening in rendered
 * frames, and the stars have to wait for the view that is meant to show them.
 */
export interface ChronicleShow {
  chronicle: Chronicle;
  /** Seconds into the show, advanced once a frame. */
  clock: MutableRefObject<number>;
}
