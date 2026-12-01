// The day/night skins' light, drawn over the land (globeSkins `sun`, same look as the website's globeScene.js).
// `sun` is the unit vector towards the sun in the land shader's world frame (sunlight.js sunVector).
// mode 1 (terminator): a golden hour band, then the night darkening by twilight steps, and the sun's glow.
// mode 2 (sunlit): the sphere lit like a planet, a glint on the lit side and a warm rim along the terminator.
// Returns premultiplied colors, like GLOBE_LAND_SHADER.
export const GLOBE_SUN_SHADER = `
uniform float2 center;
uniform float radius;
uniform float3 east;
uniform float3 north;
uniform float3 forward;
uniform float3 sun;
uniform float mode;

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
  if (mode < 1.5) {
    float alt = degrees(asin(clamp(d, -1.0, 1.0)));
    half4 c = half4(0.0);
    c = layer(c, float3(1.0, 0.667, 0.353), 0.16 * (1.0 - smoothstep(6.4, 7.6, alt)));
    float3 night = float3(0.012, 0.024, 0.07);
    c = layer(c, night, 0.28 * (1.0 - smoothstep(-0.6, 0.6, alt)));
    c = layer(c, night, 0.18 * (1.0 - smoothstep(-6.6, -5.4, alt)));
    c = layer(c, night, 0.14 * (1.0 - smoothstep(-12.6, -11.4, alt)));
    c = layer(c, night, 0.10 * (1.0 - smoothstep(-18.6, -17.4, alt)));
    c = layer(c, float3(1.0, 0.824, 0.478), 0.85 * pow(max(d, 0.0), 80.0));
    return c;
  }
  float3 s = float3(dot(sun, east), dot(sun, north), dot(sun, forward));
  float3 n = float3(p, nz);
  float sd = dot(n, s);
  float lit = smoothstep(-0.12, 0.18, sd);
  float glint = pow(max(0.0, dot(n, normalize(s + float3(0.0, 0.0, 1.0)))), 60.0) * lit;
  if (glint > 0.02) return layer(half4(0.0), float3(1.0, 0.96, 0.86), min(0.55, glint * 0.63));
  float rim = max(0.0, 1.0 - abs(sd + 0.02) / 0.08) * 0.35;
  float3 shade = float3(0.008 + rim * 0.78, 0.02 + rim * 0.35, 0.063 + rim * 0.12);
  return layer(half4(0.0), shade, min(1.0, (1.0 - lit) * 0.84 + 0.07 * (1.0 - nz)));
}
`
