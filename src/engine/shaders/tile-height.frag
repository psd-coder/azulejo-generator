// The first pass of a tile, over the tile and a border of one pixel: the height of the glaze,
// the distance to the tile edge, the nearest side, the wear of that side and how much light
// the paint lets through. Pixel (X, Y) of this pass is pixel (X - 1, Y - 1) of the tile.

uniform vec2 uSize;
uniform vec2 uOrigin;
uniform vec2 uShift;
uniform vec2 uTurn;
uniform float uCorner;
uniform float uBevel;
uniform float uBevelWidth;
uniform bool uRound;
uniform float uDomeHeight;
// Rows 0-3: the inset of each side along the tile, rows 4-7: the wear of each side.
uniform sampler2D uEdges;
uniform vec3 uChips[8];
uniform int uChipCount;

// 0: no paint, 1: the paint in uInk, 2: the frame paint in uBand.
uniform int uPaintMode;
uniform sampler2D uInk;
uniform sampler2D uBand;
uniform vec4 uPanel;
uniform float uFrameScale;
uniform float uFrameTop;
uniform float uFrameSide;
uniform float uSideStretch;
uniform float uTopStretch;
uniform float uTopMid;
uniform float uTopCorner;
uniform vec4 uFrameSource;
uniform uint uPaintSeed;
uniform float uInkWobble;
uniform vec2 uJitter;
uniform float uInkOpacity;
uniform float uInkDensity;
uniform float uDensityShare;
uniform float uWornSpecks;
uniform float uGrain;
uniform float uPaintRelief;
uniform vec3 uCream;

layout(location = 0) out vec4 outSurface;
layout(location = 1) out vec4 outPaint;

float edgeAt(int side, int index) {
  return texelFetch(uEdges, ivec2(index, side), 0).r;
}

float dome(float t) {
  return 1.0 - pow(abs(2.0 * clamp(t, 0.0, 1.0) - 1.0), 2.5);
}

vec3 samplePaint(sampler2D paint, vec2 size, float sx, float sy) {
  if (sx < 0.0 || sy < 0.0 || sx >= size.x - 1.0 || sy >= size.y - 1.0) return vec3(255.0);
  float x0 = floor(sx);
  float y0 = floor(sy);
  float tx = sx - x0;
  float ty = sy - y0;
  ivec2 p = ivec2(int(x0), int(y0));
  vec3 a = texelFetch(paint, p, 0).rgb;
  vec3 b = texelFetch(paint, p + ivec2(1, 0), 0).rgb;
  vec3 c = texelFetch(paint, p + ivec2(0, 1), 0).rgb;
  vec3 d = texelFetch(paint, p + ivec2(1, 1), 0).rgb;
  vec3 top = a * (1.0 - tx) + b * tx;
  vec3 bottom = c * (1.0 - tx) + d * tx;
  return (top * (1.0 - ty) + bottom * ty) * 255.0;
}

// A side shows the side strip of the source with its flower in the middle. A side close to the
// source length stretches and joins its corner. A shorter or longer side runs out from the
// flower at the source scale and folds back where the strip ends, and it meets the corner at
// the seam below the corner tile.
// uFrameSource: the source top strip height, the source side strip width, the middle of the
// source side and the shift of a side that does not join its corner.
// Runs back and forth over 0..span.
float fold(float t, float span) {
  t = mod(t, 2.0 * span);
  return t <= span ? t : 2.0 * span - t;
}

float sideMap(float qy) {
  float span = uFrameSource.z - uFrameSource.x;
  float fromMiddle = (uPanel.w / 2.0 - qy) / uFrameScale;
  if (uSideStretch > 0.0) return uFrameSource.z - fromMiddle * uSideStretch;
  return uFrameSource.z - fold(fromMiddle, span);
}

// The top strip in the same way: the corner stays at the source scale, and the strip from the
// corner to the middle flower stretches, or runs out from the flower and folds back. A folded
// strip shows the source from the corner up to the first column seam, folded at the flower when
// the seam lies past it.
float topMap(float qx) {
  float sx = qx / uFrameScale;
  float side = uFrameSource.y;
  if (sx <= side) return sx;
  float span = uTopMid - side;
  if (uTopStretch > 0.0) return sx * uTopStretch + side * (1.0 - uTopStretch);
  if (qx < uTopCorner) return side + fold(sx - side, span);
  return uTopMid - fold((uPanel.z / 2.0 - qx) / uFrameScale, span);
}

// The paint of the frame at a point of the panel. The panel is mirrored around both of its
// middle lines.
vec3 bandPaint(float x, float y) {
  vec2 size = vec2(textureSize(uBand, 0));
  float qx = min(x, uPanel.z - x);
  float qy = min(y, uPanel.w - y);
  if (qy < uFrameTop) return samplePaint(uBand, size, topMap(qx), qy / uFrameScale);
  if (qx < uFrameSide) {
    float shift = uSideStretch > 0.0 ? 0.0 : uFrameSource.w;
    return samplePaint(uBand, size, qx / uFrameScale - shift, sideMap(qy));
  }
  return vec3(255.0);
}

void main() {
  int X = int(gl_FragCoord.x);
  int Y = int(gl_FragCoord.y);
  float w = uSize.x;
  float h = uSize.y;
  float cx = float(X) - 0.5 - w / 2.0 - uShift.x;
  float cy = float(Y) - 0.5 - h / 2.0 - uShift.y;
  float lx = cx * uTurn.x + cy * uTurn.y + w / 2.0;
  float ly = -cx * uTurn.y + cy * uTurn.x + h / 2.0;
  int ex = clamp(roundInt(ly), 0, int(h) - 1);
  int ey = clamp(roundInt(lx), 0, int(w) - 1);
  float ds[4];
  ds[0] = lx - edgeAt(0, ex);
  ds[1] = w - lx - edgeAt(1, ex);
  ds[2] = ly - edgeAt(2, ey);
  ds[3] = h - ly - edgeAt(3, ey);
  int near = 0;
  for (int n = 1; n < 4; n++) if (ds[n] < ds[near]) near = n;
  float dx = min(ds[0], ds[1]);
  float dy = min(ds[2], ds[3]);
  float d = dx < uCorner && dy < uCorner
    ? uCorner - length(vec2(uCorner - dx, uCorner - dy))
    : min(dx, dy);
  for (int i = 0; i < 8; i++) {
    if (i >= uChipCount) break;
    vec3 chip = uChips[i];
    d = min(d, length(vec2(lx - chip.x, ly - chip.y)) - chip.z);
  }
  float u = lx / uCell;
  float v = ly / uCell;
  float rise = clamp(d / uBevelWidth, 0.0, 1.0);
  float profile = uRound ? sqrt(1.0 - (1.0 - rise) * (1.0 - rise)) * 1.6 : rise;
  float domed = uDomeHeight * dome(lx / w) * dome(ly / h);
  float h0 = glazeHeight(u, v, (profile * uBevel * 0.35) / uPx, domed);

  // The glaze over a stroke stands a little higher, so stroke edges catch the light.
  vec3 through = vec3(1.0);
  if (uPaintMode != 0) {
    float pxl = clamp(float(X - 1), 0.0, w - 1.0);
    float pyl = clamp(float(Y - 1), 0.0, h - 1.0);
    float nu = (uOrigin.x + pxl) / (9.0 * uPx);
    float nv = (uOrigin.y + pyl) / (9.0 * uPx);
    float wx = pxl + (noise2(nu, nv, uPaintSeed + 61u) - 0.5) * 2.0 * uInkWobble;
    float wy = pyl + (noise2(nu, nv, uPaintSeed + 67u) - 0.5) * 2.0 * uInkWobble;
    vec3 color = uPaintMode == 1
      ? samplePaint(uInk, uSize, clamp(wx, 0.0, w - 1.001), clamp(wy, 0.0, h - 1.001))
      : bandPaint(uOrigin.x - uPanel.x + wx + uJitter.x, uOrigin.y - uPanel.y + wy + uJitter.y);
    float fade = sstep(uBevelWidth, uBevelWidth + 1.5 * uPx, d);
    float pu = pxl / uCell;
    float pv = pyl / uCell;
    float density = (1.0 + (fbm(pu * 3.0, pv * 3.0, uPaintSeed + 29u) - 0.5) * uInkDensity) * uDensityShare;
    float su = (uOrigin.x + pxl) / uPx;
    float sv = (uOrigin.y + pyl) / uPx;
    float opacity = uInkOpacity * fade;
    if (uWornSpecks > 0.0) {
      float speck = noise2(su / 4.5, sv / 4.5, uPaintSeed + 91u);
      float edge = 1.0 - uWornSpecks * 0.5;
      opacity *= 1.0 - sstep(edge, edge + 0.07, speck) * 0.8;
    }
    if (uGrain > 0.0) opacity *= 1.0 - uGrain * noise2(su, sv, uPaintSeed + 5u);
    vec3 share = clamp(color / uCream, 0.02, 1.0);
    through = 1.0 - (1.0 - pow(share, vec3(density))) * opacity;
    float cover = dot(1.0 - through, vec3(1.0 / 3.0));
    h0 += uPaintRelief * sstep(0.05, 0.5, cover) * 1.6;
  }
  float wear = edgeAt(4 + near, near < 2 ? ex : ey);
  outSurface = vec4(h0, d, float(near), wear);
  outPaint = vec4(through, 1.0);
}
