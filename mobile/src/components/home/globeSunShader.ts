// The day/night skins' light, drawn over the land (globeSkins `sun`, same look as the website's globeScene.js).
// `sun` is the unit vector towards the sun in the land shader's world frame (sunlight.js sunVector).
// The sunlit skin: the sphere lit like a planet, a glint on the lit side, a warm rim along the terminator and a deep
// blue night light enough that the land stays readable under the city lights.
// Returns premultiplied colors, like GLOBE_LAND_SHADER.
export const GLOBE_SUN_SHADER = `
uniform float2 center;
uniform float radius;
uniform float3 east;
uniform float3 north;
uniform float3 forward;
uniform float3 sun;

half4 layer(half4 under, float3 rgb, float a) {
  return half4(half3(rgb * a) + under.rgb * half(1.0 - a), half(a) + under.a * half(1.0 - a));
}

half4 main(float2 xy) {
  float2 p = (xy - center) / radius;
  p.y = -p.y;
  float z2 = 1.0 - dot(p, p);
  if (z2 < 0.0) return half4(0.0);
  float nz = sqrt(z2);
  float3 world = p.x * east + p.y * north + nz * forward;
  float d = dot(world, sun);
  float3 s = float3(dot(sun, east), dot(sun, north), dot(sun, forward));
  float3 n = float3(p, nz);
  float sd = dot(n, s);
  float lit = smoothstep(-0.12, 0.18, sd);
  float glint = pow(max(0.0, dot(n, normalize(s + float3(0.0, 0.0, 1.0)))), 60.0) * lit;
  if (glint > 0.02) return layer(half4(0.0), float3(1.0, 0.96, 0.86), min(0.55, glint * 0.63));
  float rim = max(0.0, 1.0 - abs(sd + 0.02) / 0.08) * 0.35;
  float3 shade = float3(0.024 + rim * 0.78, 0.055 + rim * 0.35, 0.165 + rim * 0.12);
  return layer(half4(0.0), shade, min(1.0, (1.0 - lit) * 0.53 + 0.07 * (1.0 - nz)));
}
`
