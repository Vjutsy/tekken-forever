/** Anything that produces one frame of InputBits: local keys, touch, CPU, later a network peer. */
export interface InputSource {
  read(): number;
}
