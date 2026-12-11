// Shared uniforms for every star layer. Mutate `.value` from anywhere
// (e.g. the black-hole effect sets uStretch 0 → 1 to streak the stars).
export const starUniforms = {
  uTime: { value: 0 },
  uStretch: { value: 0 },
  uPixelRatio: { value: 1 },
};
