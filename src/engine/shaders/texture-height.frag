// The height of the glaze of the texture, which repeats every uSide pixels.

layout(location = 0) out vec4 outSurface;

void main() {
  float x = floor(gl_FragCoord.x);
  float y = floor(gl_FragCoord.y);
  outSurface = vec4(glazeHeight(x / uCell, y / uCell, 0.0, 0.0), 0.0, 0.0, 0.0);
}
