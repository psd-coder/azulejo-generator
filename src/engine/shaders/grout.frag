// The grout of the whole image, after the tiles are drawn: the shadow that the tiles cast into
// the joints, the shade near every tile edge and the grime where joints meet. The alpha of
// `uImage` is the share of each pixel that a tile covers, so all of it follows the real tile
// edges, and since it is one pass over the whole image, it has no seam between tiles. The glaze
// is left as it is, so the tile edges stay sharp.

uniform sampler2D uImage;
uniform vec2 uSize;
uniform uint uWorldSeed;
uniform float uGroutHalf;
uniform float uShadow;
uniform float uShadowLength;
uniform float uShadowSoftness;
uniform float uEdgeShade;
uniform float uEdgeReach;
uniform float uJoint;
// Each junction is 13 floats in a row: x, y, reach around it, amount, the farthest reach, then
// the length and amount of the joints that leave it to the right, left, down and up.
uniform sampler2D uJunctions;
uniform int uJunctionCount;
uniform float uGrime;
uniform vec3 uGrimeColor;

out vec4 outColor;

float coverAt(vec2 q) {
  vec2 f = q - 0.5;
  vec2 base = floor(f);
  vec2 t = f - base;
  ivec2 hi = ivec2(uSize) - 1;
  ivec2 a = clamp(ivec2(base), ivec2(0), hi);
  ivec2 b = clamp(ivec2(base) + 1, ivec2(0), hi);
  float c00 = texelFetch(uImage, a, 0).a;
  float c10 = texelFetch(uImage, ivec2(b.x, a.y), 0).a;
  float c01 = texelFetch(uImage, ivec2(a.x, b.y), 0).a;
  float c11 = texelFetch(uImage, b, 0).a;
  return mix(mix(c00, c10, t.x), mix(c01, c11, t.x), t.y);
}

// How much of the light from the top left the tiles hold back at `p`: the tile cover along a
// fan of rays towards the light, up to `uShadowLength`. The shadow is darkest at the edge that
// casts it, grows lighter evenly with the distance from it, and fades out smoothly at the end.
float shadowAt(vec2 p) {
  if (uShadowLength <= 0.0) return 0.0;
  int steps = int(clamp(ceil(uShadowLength), 2.0, 32.0));
  float spread = radians(40.0) * uShadowSoftness;
  float total = 0.0;
  float weights = 0.0;
  for (int k = -2; k <= 2; k++) {
    float angle = radians(225.0) + spread * float(k) / 2.0;
    vec2 toLight = vec2(cos(angle), sin(angle));
    float rayWeight = 1.0 - 0.5 * abs(float(k)) / 2.0;
    for (int i = 1; i <= 32; i++) {
      if (i > steps) break;
      float t = uShadowLength * (float(i) - 0.5) / float(steps);
      float w = rayWeight * (1.0 - sstep(0.5 * uShadowLength, uShadowLength, t));
      total += w * coverAt(p + toLight * t);
      weights += w;
    }
  }
  return total / weights;
}

// How much tile lies around `p` within `uEdgeReach`: half at a straight tile edge, so the shade
// is strongest there and fades out into the joint, on every side of a tile.
float edgeShadeAt(vec2 p) {
  if (uEdgeReach <= 0.0) return 0.0;
  float total = 0.0;
  float weights = 0.0;
  for (int r = 1; r <= 3; r++) {
    float radius = uEdgeReach * float(r) / 3.0;
    float w = 4.0 - float(r);
    for (int i = 0; i < 12; i++) {
      float angle = radians(30.0) * (float(i) + 0.5 * float(r));
      total += w * coverAt(p + radius * vec2(cos(angle), sin(angle)));
      weights += w;
    }
  }
  return clamp(2.0 * total / weights, 0.0, 1.0);
}

float junctionValue(int n, int k) {
  return texelFetch(uJunctions, ivec2(n * 13 + k, 0), 0).r;
}

// The grime where joints meet: a patch around each junction, and from it a stain along each
// joint that leaves it, strongest at the junction and fading out with the distance. Each
// junction and each joint has its own amount. The parts add up and saturate softly, so where
// they overlap there is no crease.
float grimeAt(vec2 p) {
  if (uGrime <= 0.0) return 0.0;
  float g = uGroutHalf;
  float total = 0.0;
  for (int n = 0; n < 4096; n++) {
    if (n >= uJunctionCount) break;
    vec2 d = p - vec2(junctionValue(n, 0), junctionValue(n, 1));
    float farthest = junctionValue(n, 4);
    if (abs(d.x) > farthest || abs(d.y) > farthest) continue;
    float reach = max(junctionValue(n, 2), 6.0 * g);
    float amount = junctionValue(n, 3);
    total += amount * (1.0 - sstep(0.0, reach, length(d)));
    vec2 alongs[4] = vec2[4](vec2(d.x, d.y), vec2(-d.x, d.y), vec2(d.y, d.x), vec2(-d.y, d.x));
    for (int a = 0; a < 4; a++) {
      float armLength = junctionValue(n, 5 + a * 2);
      if (armLength <= 0.0) continue;
      float along = max(alongs[a].x, 0.0);
      float across = abs(alongs[a].y);
      float fade = 1.0 - sstep(0.0, armLength, along);
      float behind = 1.0 - sstep(0.0, 5.0 * g, -alongs[a].x);
      float arm = fade * behind * (1.0 - sstep(g, 5.0 * g, across));
      total += arm * junctionValue(n, 6 + a * 2) * 1.5;
    }
  }
  // Turned off the pixel grid, so the noise shows no square features.
  vec2 q = mat2(0.8, -0.6, 0.6, 0.8) * p / (uCell * 0.06);
  float breakup = 0.6 + 0.4 * fbm(q.x, q.y, uWorldSeed + 105u);
  return (1.0 - exp(-1.5 * total)) * breakup;
}

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  vec4 color = texelFetch(uImage, pixel, 0);
  if (color.a >= 0.999) {
    outColor = color;
    return;
  }
  vec2 p = vec2(pixel) + 0.5;
  float grime = clamp(uGrime * grimeAt(p), 0.0, 0.95);
  vec3 stain = uGrimeColor * (1.0 - grime * 0.25);
  vec3 grout = mix(color.rgb, stain, grime * (1.0 - color.a));
  float shade = (1.0 - uShadow * shadowAt(p)) * (1.0 - uEdgeShade * edgeShadeAt(p)) *
    (1.0 - uJoint * 0.12);
  outColor = vec4(grout * mix(shade, 1.0, color.a), color.a);
}
