import { v3, quat, mat4 } from './math3d.js';

// ============================================================================
// GLSL 300 ES Shaders
// ============================================================================

const SKY_VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0,-1.0), vec2(3.0,-1.0), vec2(-1.0,3.0));
out vec2 vNdc;
void main() {
  vNdc = POS[gl_VertexID];
  gl_Position = vec4(vNdc, 0.999, 1.0);
}
`;

const SKY_FRAG = `#version 300 es
precision highp float;
in vec2 vNdc;
out vec4 fragColor;

uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamForward;
uniform float uTanHalfFov;
uniform float uAspect;
uniform float uTheme; // 0 = dark observatory, 1 = archival light

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

vec3 starsOnSphere(vec3 dir, float scale, float thresh) {
  vec3 g = dir * scale;
  vec3 id = floor(g);
  vec3 f = fract(g) - 0.5;
  float h = hash31(id);
  if (h < thresh) return vec3(0.0);
  vec3 jitter = vec3(hash31(id + 11.3), hash31(id + 27.1), hash31(id + 53.7)) - 0.5;
  float d = length(f - jitter * 0.55);
  float br = smoothstep(0.11, 0.015, d) * pow((h - thresh) / (1.0 - thresh), 1.35);
  float tint = hash31(id + 7.4);
  vec3 col = mix(vec3(0.98, 0.86, 0.72), vec3(0.78, 0.89, 1.0), tint);
  return col * br;
}

void main() {
  vec3 dir = normalize(
    uCamForward +
    uCamRight * (vNdc.x * uAspect * uTanHalfFov) +
    uCamUp * (vNdc.y * uTanHalfFov)
  );

  // Dark observatory warm deep sky + subtle equatorial galactic band
  float band = exp(-pow(dir.y * 2.6 + dir.z * 0.35, 2.0));
  vec3 darkSky = mix(vec3(0.036, 0.041, 0.054), vec3(0.088, 0.072, 0.062), band * 0.58);
  vec3 sunDir = normalize(vec3(0.58, 0.55, 0.60));
  float sunGlow = pow(max(0.0, dot(dir, sunDir)), 12.0);
  darkSky += vec3(0.95, 0.78, 0.52) * sunGlow * 0.22;

  darkSky += starsOnSphere(dir, 36.0, 0.965) * 0.95;
  darkSky += starsOnSphere(dir, 78.0, 0.955) * 0.48;

  // Archival light atmospheric sky dome
  vec3 lightZenith = vec3(0.875, 0.865, 0.838);
  vec3 lightHorizon = vec3(0.955, 0.938, 0.902);
  vec3 lightNadir = vec3(0.895, 0.872, 0.832);
  vec3 lightSky = dir.y >= 0.0
    ? mix(lightHorizon, lightZenith, pow(dir.y, 0.7))
    : mix(lightHorizon, lightNadir, pow(-dir.y, 0.7));
  lightSky += vec3(0.10, 0.07, 0.03) * sunGlow * 0.35;

  fragColor = vec4(mix(darkSky, lightSky, uTheme), 1.0);
}
`;

// 3D Procedural Planet Surface + Rayleigh Rim Shader
const PLANET_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
uniform mat4 uModel;
uniform mat4 uViewProj;
out vec3 vLocalPos;
out vec3 vWorldPos;
out vec3 vWorldNormal;
void main() {
  vLocalPos = aPos;
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(uModel) * aNormal);
  gl_Position = uViewProj * wp;
}
`;

const PLANET_FRAG = `#version 300 es
precision highp float;
in vec3 vLocalPos;
in vec3 vWorldPos;
in vec3 vWorldNormal;
out vec4 fragColor;

uniform vec3 uCamPos;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uAtmoRgb;
uniform float uSeed;
uniform float uTheme;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i + vec3(0,0,0));
  float n100 = hash31(i + vec3(1,0,0));
  float n010 = hash31(i + vec3(0,1,0));
  float n110 = hash31(i + vec3(1,1,0));
  float n001 = hash31(i + vec3(0,0,1));
  float n101 = hash31(i + vec3(1,0,1));
  float n011 = hash31(i + vec3(0,1,1));
  float n111 = hash31(i + vec3(1,1,1));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}

float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise3(p);
    p = p * 2.08 + vec3(3.1, 1.7, 2.3);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 n = normalize(vWorldNormal);
  vec3 vDir = normalize(uCamPos - vWorldPos);
  vec3 sunDir = normalize(vec3(0.58, 0.55, 0.60));

  vec3 q = normalize(vLocalPos) * 2.8 + vec3(uSeed * 5.0);
  float bands = sin(vLocalPos.y * 10.0 + fbm(q) * 3.2) * 0.5 + 0.5;
  float detail = fbm(q * 1.65 + vec3(bands * 0.8));
  float land = smoothstep(0.32, 0.72, detail * 0.68 + bands * 0.32);

  vec3 albedo = mix(uColorB, uColorA, land);
  // Subtle polar ice / cloud caps
  float clouds = smoothstep(0.56, 0.82, fbm(q * 2.4 + vec3(7.2)));
  albedo = mix(albedo, mix(uAtmoRgb, vec3(1.0), 0.55), clouds * 0.32);

  float ndl = max(0.0, dot(n, sunDir));
  float wrap = max(0.0, (dot(n, sunDir) + 0.25) / 1.25);
  float spec = pow(max(0.0, dot(reflect(-sunDir, n), vDir)), 24.0) * (1.0 - land) * 0.32;
  float fresnel = pow(1.0 - max(0.0, dot(n, vDir)), 2.8);

  float ambient = mix(0.14, 0.32, uTheme);
  vec3 col = albedo * (ambient + wrap * 0.88) + vec3(1.0, 0.96, 0.88) * spec;
  col += uAtmoRgb * fresnel * (0.62 + 0.38 * ndl);

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

// Planet Translucent Atmospheric Graze Shell Shader
const ATMO_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vWorldNormal;
out vec4 fragColor;
uniform vec3 uCamPos;
uniform vec3 uAtmoRgb;
uniform float uAlpha;
void main() {
  vec3 n = normalize(vWorldNormal);
  vec3 vDir = normalize(uCamPos - vWorldPos);
  float rim = pow(1.0 - abs(dot(n, vDir)), 2.4);
  float inner = smoothstep(0.0, 0.85, rim);
  fragColor = vec4(uAtmoRgb, inner * uAlpha);
}
`;

// Lit 3D Mesh Shader (Aircraft, Chrono-Gates, Anchor Rings)
const LIT_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec3 aColor;
uniform mat4 uModel;
uniform mat4 uViewProj;
out vec3 vWorldPos;
out vec3 vWorldNormal;
out vec3 vColor;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(uModel) * aNormal);
  vColor = aColor;
  gl_Position = uViewProj * wp;
}
`;

const LIT_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vWorldNormal;
in vec3 vColor;
out vec4 fragColor;

uniform vec3 uCamPos;
uniform vec3 uTint;
uniform float uEmissive;
uniform float uAlpha;
uniform float uTheme;

void main() {
  vec3 n = normalize(vWorldNormal);
  vec3 vDir = normalize(uCamPos - vWorldPos);
  vec3 keyDir = normalize(vec3(0.58, 0.55, 0.60));
  vec3 rimDir = normalize(vec3(-0.6, 0.3, -0.7));

  float diff = max(0.0, dot(n, keyDir));
  float rim = max(0.0, dot(n, rimDir)) * 0.28;
  float spec = pow(max(0.0, dot(reflect(-keyDir, n), vDir)), 32.0) * 0.45;
  float amb = mix(0.28, 0.45, uTheme);

  vec3 base = vColor * uTint;
  vec3 lit = base * (amb + diff * 0.78 + rim) + vec3(1.0, 0.96, 0.88) * spec;
  vec3 col = mix(lit, base, uEmissive);
  fragColor = vec4(clamp(col, 0.0, 1.0), uAlpha);
}
`;

// 3D Deformed Gravitational Potential Well Funnel Shader (Suspended below the orbital plane!)
const WELL_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 aXZ;
uniform mat4 uViewProj;
uniform vec4 uPlanets[3]; // xyz = pos, w = mass
uniform float uBaseY;
out float vPhi;
out vec2 vXZ;
void main() {
  float phi = 0.0;
  for (int i = 0; i < 3; i++) {
    vec3 p = uPlanets[i].xyz;
    vec2 d = aXZ - p.xz;
    float r = sqrt(dot(d, d) + p.y * p.y * 0.35 + 0.16);
    phi += uPlanets[i].w / r;
  }
  float dip = min(1.35, phi * 0.32);
  vec3 wp = vec3(aXZ.x, uBaseY - dip, aXZ.y);
  vPhi = phi;
  vXZ = aXZ;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

const WELL_FRAG = `#version 300 es
precision highp float;
in float vPhi;
in vec2 vXZ;
out vec4 fragColor;
uniform float uTheme;

void main() {
  float rOut = length(vXZ);
  float edgeFade = 1.0 - smoothstep(2.9, 4.1, rOut);
  if (edgeFade < 0.01) discard;

  // Analytical screen-space iso-potential contour lines right on the 3D funnel mesh!
  float cf = log(1.0 + vPhi * 1.15) * 6.0;
  float fw = max(fwidth(cf), 1e-4);
  float line = 1.0 - smoothstep(0.65, 1.55, abs(fract(cf - 0.5) - 0.5) / fw);

  float majorF = cf * 0.25;
  float majorLine = 1.0 - smoothstep(0.7, 1.6, abs(fract(majorF - 0.5) - 0.5) / max(fwidth(majorF), 1e-4));

  // Delicate radial polar hairlines for spatial orientation
  vec2 grid = abs(fract(vXZ * 1.0 - 0.5) - 0.5) / max(fwidth(vXZ), vec2(1e-4));
  float gLine = 1.0 - smoothstep(0.6, 1.5, min(grid.x, grid.y));

  float wellGlow = clamp(vPhi * 0.28, 0.0, 1.0);

  vec3 darkBase = mix(vec3(0.08, 0.09, 0.11), vec3(0.32, 0.22, 0.14), wellGlow);
  vec3 darkContour = mix(vec3(0.45, 0.39, 0.32), vec3(0.92, 0.72, 0.44), wellGlow);
  vec3 darkCol = mix(darkBase, darkContour, max(line * 0.65, majorLine * 0.95));
  darkCol += vec3(0.32, 0.30, 0.28) * gLine * 0.18;

  vec3 lightBase = mix(vec3(0.86, 0.83, 0.78), vec3(0.75, 0.66, 0.56), wellGlow);
  vec3 lightContour = mix(vec3(0.46, 0.36, 0.28), vec3(0.58, 0.30, 0.16), wellGlow);
  vec3 lightCol = mix(lightBase, lightContour, max(line * 0.7, majorLine * 0.95));

  vec3 col = mix(darkCol, lightCol, uTheme);
  float alpha = (0.14 + wellGlow * 0.18 + line * 0.38 + majorLine * 0.28 + gLine * 0.08) * edgeFade;
  fragColor = vec4(col, clamp(alpha, 0.0, 0.76));
}
`;

// 3D Colored Lines & Point Particles Shader
const LINE_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aColor;
uniform mat4 uViewProj;
out vec4 vColor;
void main() {
  vColor = aColor;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

const LINE_FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 fragColor;
void main() {
  fragColor = vColor;
}
`;

const POINT_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aColor;
layout(location=2) in float aSize;
uniform mat4 uViewProj;
uniform float uPixelScale;
out vec4 vColor;
void main() {
  vColor = aColor;
  vec4 clip = uViewProj * vec4(aPos, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp((aSize * uPixelScale) / max(0.35, clip.w), 1.5, 22.0);
}
`;

const POINT_FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 fragColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float soft = smoothstep(1.0, 0.15, d);
  fragColor = vec4(vColor.rgb, vColor.a * soft);
}
`;

// ============================================================================
// Procedural 3D Geometry Builders
// ============================================================================

function buildSphereMesh(latBands = 28, lonBands = 40) {
  const positions = [];
  const normals = [];
  const indices = [];

  for (let lat = 0; lat <= latBands; lat++) {
    const theta = (lat * Math.PI) / latBands;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let lon = 0; lon <= lonBands; lon++) {
      const phi = (lon * 2 * Math.PI) / lonBands;
      const x = Math.cos(phi) * sinT;
      const y = cosT;
      const z = Math.sin(phi) * sinT;
      positions.push(x, y, z);
      normals.push(x, y, z);
    }
  }
  for (let lat = 0; lat < latBands; lat++) {
    for (let lon = 0; lon < lonBands; lon++) {
      const first = lat * (lonBands + 1) + lon;
      const second = first + lonBands + 1;
      indices.push(first, second, first + 1);
      indices.push(second, second + 1, first + 1);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

function buildTorusMesh(majorR = 1.0, minorR = 0.065, segMajor = 40, segMinor = 12, color = [0.5, 0.78, 0.72]) {
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];

  for (let i = 0; i <= segMajor; i++) {
    const u = (i / segMajor) * Math.PI * 2;
    const cu = Math.cos(u), su = Math.sin(u);
    for (let j = 0; j <= segMinor; j++) {
      const v = (j / segMinor) * Math.PI * 2;
      const cv = Math.cos(v), sv = Math.sin(v);
      // Torus aperture lies in local X-Y plane so body -Z flies cleanly straight through the ring!
      const r = majorR + minorR * cv;
      const x = r * cu;
      const y = r * su;
      const z = minorR * sv;
      const nx = cv * cu;
      const ny = cv * su;
      const nz = sv;
      positions.push(x, y, z);
      normals.push(nx, ny, nz);
      colors.push(color[0], color[1], color[2]);
    }
  }

  for (let i = 0; i < segMajor; i++) {
    for (let j = 0; j < segMinor; j++) {
      const a = i * (segMinor + 1) + j;
      const b = (i + 1) * (segMinor + 1) + j;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    indices: new Uint16Array(indices),
  };
}

function buildWellGridMesh(size = 4.2, steps = 68) {
  const xz = [];
  const indices = [];
  for (let j = 0; j <= steps; j++) {
    const z = -size + (2 * size * j) / steps;
    for (let i = 0; i <= steps; i++) {
      const x = -size + (2 * size * i) / steps;
      xz.push(x, z);
    }
  }
  const stride = steps + 1;
  for (let j = 0; j < steps; j++) {
    for (let i = 0; i < steps; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return { xz: new Float32Array(xz), indices: new Uint16Array(indices) };
}

/**
 * Helper to accumulate flat-shaded 3D triangles with automatic outward normals.
 */
class MeshBuilder {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.col = [];
  }
  tri(a, b, c, color) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx, ny, nz);
      this.col.push(color[0], color[1], color[2]);
    }
  }
  quad(a, b, c, d, color) {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }
  build() {
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.nor),
      colors: new Float32Array(this.col),
      count: this.pos.length / 3,
    };
  }
}

/**
 * Sculpted 3D swept-wing acrobatic jet mesh facing body -Z (nose at z = -0.105, tail at z = +0.08).
 */
function buildAircraftMesh() {
  const mb = new MeshBuilder();
  const ivory = [0.95, 0.93, 0.89];
  const slate = [0.76, 0.74, 0.70];
  const bronze = [0.89, 0.69, 0.40];
  const glass = [0.22, 0.36, 0.46];

  // Fuselage nose pyramid -> cockpit -> tail cone (body -Z is forward!)
  const nose = [0, 0, -0.105];
  const fTop = [0, 0.017, -0.025], fBot = [0, -0.012, -0.025];
  const fL = [-0.017, 0, -0.020], fR = [0.017, 0, -0.020];
  const tTop = [0, 0.011, 0.072], tBot = [0, -0.009, 0.072];
  const tL = [-0.011, 0, 0.072], tR = [0.011, 0, 0.072];
  const nozzle = [0, 0, 0.082];

  // Nose facets
  mb.tri(nose, fR, fTop, ivory);
  mb.tri(nose, fTop, fL, ivory);
  mb.tri(nose, fL, fBot, slate);
  mb.tri(nose, fBot, fR, slate);

  // Mid fuselage
  mb.quad(fTop, fR, tR, tTop, ivory);
  mb.quad(fL, fTop, tTop, tL, ivory);
  mb.quad(fBot, fL, tL, tBot, slate);
  mb.quad(fR, fBot, tBot, tR, slate);

  // Tail cap
  mb.tri(nozzle, tTop, tR, bronze);
  mb.tri(nozzle, tL, tTop, bronze);
  mb.tri(nozzle, tBot, tL, bronze);
  mb.tri(nozzle, tR, tBot, bronze);

  // Raised cockpit canopy
  const cF = [0, 0.014, -0.048], cPeak = [0, 0.028, -0.014], cB = [0, 0.014, 0.022];
  const cL = [-0.011, 0.011, -0.012], cR = [0.011, 0.011, -0.012];
  mb.tri(cF, cR, cPeak, glass);
  mb.tri(cF, cPeak, cL, glass);
  mb.tri(cPeak, cR, cB, glass);
  mb.tri(cPeak, cB, cL, glass);

  // Swept 3D Main Wings (with thickness & bronze leading edge!)
  for (const s of [-1, 1]) {
    const rF = [s * 0.014, 0.002, -0.036];
    const rB = [s * 0.014, 0.001, 0.036];
    const tipF = [s * 0.095, -0.003, 0.028];
    const tipB = [s * 0.092, -0.003, 0.052];
    const rFBot = [s * 0.014, -0.005, -0.036];
    const rBBot = [s * 0.014, -0.004, 0.036];

    if (s > 0) {
      mb.quad(rF, tipF, tipB, rB, ivory);       // upper wing
      mb.quad(rFBot, rBBot, tipB, tipF, slate); // lower wing
      mb.tri(rF, rFBot, tipF, bronze);          // leading edge trim
    } else {
      mb.quad(rF, rB, tipB, tipF, ivory);
      mb.quad(rFBot, tipF, tipB, rBBot, slate);
      mb.tri(rF, tipF, rFBot, bronze);
    }

    // Horizontal tail stabilizers
    const hF = [s * 0.009, 0.003, 0.046];
    const hB = [s * 0.009, 0.002, 0.074];
    const hTipF = [s * 0.044, 0.003, 0.068];
    const hTipB = [s * 0.042, 0.002, 0.080];
    if (s > 0) {
      mb.quad(hF, hTipF, hTipB, hB, bronze);
      mb.quad(hF, hB, hTipB, hTipF, slate);
    } else {
      mb.quad(hF, hB, hTipB, hTipF, bronze);
      mb.quad(hF, hTipF, hTipB, hB, slate);
    }

    // Twin canted vertical tailfins
    const vF = [s * 0.010, 0.007, 0.036];
    const vB = [s * 0.009, 0.007, 0.074];
    const vTopF = [s * 0.020, 0.038, 0.064];
    const vTopB = [s * 0.020, 0.036, 0.078];
    mb.quad(vF, vTopF, vTopB, vB, ivory);
    mb.quad(vF, vB, vTopB, vTopF, slate);
  }

  return mb.build();
}

function buildFlapMesh(width = 0.028, depth = 0.014, color = [0.90, 0.68, 0.36]) {
  const mb = new MeshBuilder();
  const a = [-width * 0.5, 0, 0], b = [width * 0.5, 0, 0];
  const c = [width * 0.5, 0, depth], d = [-width * 0.5, 0, depth];
  mb.quad(a, b, c, d, color);
  mb.quad(a, d, c, b, color);
  return mb.build();
}

function buildFlameConeMesh() {
  const mb = new MeshBuilder();
  const cHot = [1.0, 0.94, 0.78];
  const segs = 10;
  const r = 0.012;
  const tip = [0, 0, 0.12];
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const p0 = [Math.cos(a0) * r, Math.sin(a0) * r, 0];
    const p1 = [Math.cos(a1) * r, Math.sin(a1) * r, 0];
    mb.tri(p0, p1, tip, cHot);
  }
  return mb.build();
}

// ============================================================================
// WebGL2 3D Renderer Class
// ============================================================================

export class Aero3DRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = null;
    this.isWebGL = false;
    this.width = 1;
    this.height = 1;
    this._init();
  }

  _compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error(`WebGL2 Shader error: ${msg}`);
    }
    return s;
  }

  _link(gl, vsSrc, fsSrc, uniformNames) {
    const vs = this._compile(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = this._compile(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || 'Program link failed');
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    const u = {};
    for (const n of uniformNames) u[n] = gl.getUniformLocation(prog, n);
    return { prog, u };
  }

  _uploadIndexedPosNorm(gl, mesh) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const pb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const nb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    if (mesh.colors) {
      const cb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, cb);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.colors, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);
    }

    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);

    gl.bindVertexArray(null);
    return { vao, count: mesh.indices.length, indexed: true };
  }

  _uploadNonIndexedLit(gl, mesh) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const pb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const nb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);

    const cb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cb);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.colors, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 0, 0);

    gl.bindVertexArray(null);
    return { vao, count: mesh.count, indexed: false };
  }

  _init() {
    const gl = this.canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      depth: true,
      powerPreference: 'high-performance',
    });
    if (!gl) return;

    this.gl = gl;
    this.isWebGL = true;

    this.skyProg = this._link(gl, SKY_VERT, SKY_FRAG, [
      'uCamRight', 'uCamUp', 'uCamForward', 'uTanHalfFov', 'uAspect', 'uTheme',
    ]);
    this.planetProg = this._link(gl, PLANET_VERT, PLANET_FRAG, [
      'uModel', 'uViewProj', 'uCamPos', 'uColorA', 'uColorB', 'uAtmoRgb', 'uSeed', 'uTheme',
    ]);
    this.atmoProg = this._link(gl, PLANET_VERT, ATMO_FRAG, [
      'uModel', 'uViewProj', 'uCamPos', 'uAtmoRgb', 'uAlpha',
    ]);
    this.litProg = this._link(gl, LIT_VERT, LIT_FRAG, [
      'uModel', 'uViewProj', 'uCamPos', 'uTint', 'uEmissive', 'uAlpha', 'uTheme',
    ]);
    this.wellProg = this._link(gl, WELL_VERT, WELL_FRAG, [
      'uViewProj', 'uPlanets', 'uBaseY', 'uTheme',
    ]);
    this.lineProg = this._link(gl, LINE_VERT, LINE_FRAG, ['uViewProj']);
    this.pointProg = this._link(gl, POINT_VERT, POINT_FRAG, ['uViewProj', 'uPixelScale']);

    // Static procedural meshes
    this.sphereMesh = this._uploadIndexedPosNorm(gl, buildSphereMesh(28, 40));
    this.gateTorus = this._uploadIndexedPosNorm(gl, buildTorusMesh(1.0, 0.068, 40, 12, [1, 1, 1]));
    this.anchorRing = this._uploadIndexedPosNorm(gl, buildTorusMesh(1.0, 0.015, 48, 8, [1, 1, 1]));
    this.planeMesh = this._uploadNonIndexedLit(gl, buildAircraftMesh());
    this.aileronMesh = this._uploadNonIndexedLit(gl, buildFlapMesh(0.032, 0.015, [0.90, 0.68, 0.36]));
    this.brakeMesh = this._uploadNonIndexedLit(gl, buildFlapMesh(0.022, 0.016, [0.89, 0.42, 0.36]));
    this.flameMesh = this._uploadNonIndexedLit(gl, buildFlameConeMesh());

    // 3D Gravitational Potential Funnel Grid VAO
    const well = buildWellGridMesh(4.2, 66);
    this.wellVao = gl.createVertexArray();
    gl.bindVertexArray(this.wellVao);
    const wb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, wb);
    gl.bufferData(gl.ARRAY_BUFFER, well.xz, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const wib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, well.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.wellIndexCount = well.indices.length;

    // Dynamic line batch buffers (preallocated for 0 GC at 60fps)
    this.lineMaxVerts = 6000;
    this.lineData = new Float32Array(this.lineMaxVerts * 7);
    this.lineCount = 0;
    this.lineVao = gl.createVertexArray();
    gl.bindVertexArray(this.lineVao);
    this.lineBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.lineData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
    gl.bindVertexArray(null);

    // Dynamic point batch buffers (air motes + sparks)
    this.pointMaxVerts = 1200;
    this.pointData = new Float32Array(this.pointMaxVerts * 8);
    this.pointCount = 0;
    this.pointVao = gl.createVertexArray();
    gl.bindVertexArray(this.pointVao);
    this.pointBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.pointData.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 28);
    gl.bindVertexArray(null);

    this.emptyVao = gl.createVertexArray();
    this.planetUniformBuf = new Float32Array(12);
  }

  resize(width, height, dpr) {
    const scale = Math.min(dpr, 1.75);
    this.width = Math.max(1, Math.floor(width * scale));
    this.height = Math.max(1, Math.floor(height * scale));
    if (this.canvas.width !== this.width || this.canvas.height !== this.height) {
      this.canvas.width = this.width;
      this.canvas.height = this.height;
    }
    if (this.gl) this.gl.viewport(0, 0, this.width, this.height);
  }

  _pushLine(a, b, r, g, bl, alpha) {
    if (this.lineCount + 2 > this.lineMaxVerts) return;
    let o = this.lineCount * 7;
    this.lineData[o++] = a.x; this.lineData[o++] = a.y; this.lineData[o++] = a.z;
    this.lineData[o++] = r;   this.lineData[o++] = g;   this.lineData[o++] = bl; this.lineData[o++] = alpha;
    this.lineData[o++] = b.x; this.lineData[o++] = b.y; this.lineData[o++] = b.z;
    this.lineData[o++] = r;   this.lineData[o++] = g;   this.lineData[o++] = bl; this.lineData[o++] = alpha;
    this.lineCount += 2;
  }

  _pushPoint(pos, r, g, b, a, size) {
    if (this.pointCount + 1 > this.pointMaxVerts) return;
    let o = this.pointCount * 8;
    this.pointData[o++] = pos.x; this.pointData[o++] = pos.y; this.pointData[o++] = pos.z;
    this.pointData[o++] = r;     this.pointData[o++] = g;     this.pointData[o++] = b;
    this.pointData[o++] = a;     this.pointData[o++] = size;
    this.pointCount += 1;
  }

  _drawLitMesh(mesh, modelMat, vp, camPos, tint, emissive, alpha, isLight) {
    const gl = this.gl;
    const { prog, u } = this.litProg;
    gl.useProgram(prog);
    gl.uniformMatrix4fv(u.uModel, false, modelMat);
    gl.uniformMatrix4fv(u.uViewProj, false, vp);
    gl.uniform3f(u.uCamPos, camPos.x, camPos.y, camPos.z);
    gl.uniform3f(u.uTint, tint[0], tint[1], tint[2]);
    gl.uniform1f(u.uEmissive, emissive);
    gl.uniform1f(u.uAlpha, alpha);
    gl.uniform1f(u.uTheme, isLight ? 1 : 0);
    gl.bindVertexArray(mesh.vao);
    if (mesh.indexed) {
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    } else {
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    }
  }

  render(game, cam, isLight, hideAircraft = false) {
    if (!this.isWebGL) return null;
    const gl = this.gl;

    const aspect = this.width / Math.max(1, this.height);
    const proj = mat4.perspective(cam.fovRad, aspect, 0.04, 80.0);
    const view = mat4.lookAt(cam.eye, cam.target, cam.up);
    const vp = mat4.mul(proj, view);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    // 1. 3D Starfield / Sky Dome
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    const camForward = v3.norm(v3.sub(cam.target, cam.eye));
    const camRight = v3.norm(v3.cross(camForward, cam.up));
    const camUpOrtho = v3.cross(camRight, camForward);

    gl.useProgram(this.skyProg.prog);
    gl.uniform3f(this.skyProg.u.uCamRight, camRight.x, camRight.y, camRight.z);
    gl.uniform3f(this.skyProg.u.uCamUp, camUpOrtho.x, camUpOrtho.y, camUpOrtho.z);
    gl.uniform3f(this.skyProg.u.uCamForward, camForward.x, camForward.y, camForward.z);
    gl.uniform1f(this.skyProg.u.uTanHalfFov, Math.tan(cam.fovRad * 0.5));
    gl.uniform1f(this.skyProg.u.uAspect, aspect);
    gl.uniform1f(this.skyProg.u.uTheme, isLight ? 1 : 0);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Opaque 3D Meshes (Planets, Gates, Aircraft)
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    // 2a. Procedural 3D Planets
    gl.useProgram(this.planetProg.prog);
    gl.uniformMatrix4fv(this.planetProg.u.uViewProj, false, vp);
    gl.uniform3f(this.planetProg.u.uCamPos, cam.eye.x, cam.eye.y, cam.eye.z);
    gl.uniform1f(this.planetProg.u.uTheme, isLight ? 1 : 0);
    gl.bindVertexArray(this.sphereMesh.vao);

    for (let i = 0; i < game.planets.length; i++) {
      const p = game.planets[i];
      const spinQ = quat.fromAxisAngle(0, 1, 0, p.spinAngle);
      const model = mat4.fromTRS(p.pos, spinQ, p.radius);
      gl.uniformMatrix4fv(this.planetProg.u.uModel, false, model);
      gl.uniform3f(this.planetProg.u.uColorA, p.colorA[0], p.colorA[1], p.colorA[2]);
      gl.uniform3f(this.planetProg.u.uColorB, p.colorB[0], p.colorB[1], p.colorB[2]);
      gl.uniform3f(this.planetProg.u.uAtmoRgb, p.atmoRgb[0], p.atmoRgb[1], p.atmoRgb[2]);
      gl.uniform1f(this.planetProg.u.uSeed, i * 3.7 + 1.1);
      gl.drawElements(gl.TRIANGLES, this.sphereMesh.count, gl.UNSIGNED_SHORT, 0);
    }

    // 2b. Delicate Anchor Meridian Rings around the 2 Fixed Planets
    for (let i = 0; i < 2; i++) {
      const p = game.planets[i];
      const qFlat = quat.fromAxisAngle(1, 0, 0, Math.PI * 0.5);
      const ringM = mat4.fromTRS(p.pos, qFlat, p.radius * 1.48);
      this._drawLitMesh(this.anchorRing, ringM, vp, cam.eye, p.atmoRgb, 0.55, 0.52, isLight);
    }

    // 2c. 3D Chrono-Gate Torus Rings
    const drawGate3D = (g, isActive) => {
      if (!g) return;
      const spin = quat.fromAxisAngle(0, 0, 1, g.pulse * 0.45);
      const qGate = quat.mul(g.quat, spin);
      const pulseScale = isActive ? 1 + Math.sin(g.pulse) * 0.045 : 0.88;
      const model = mat4.fromTRS(g.pos, qGate, g.radius * pulseScale);
      const tint =
        g.kind === 'chaser'
          ? [0.95, 0.65, 0.42]
          : g.kind === 'saddle'
            ? [0.91, 0.75, 0.46]
            : [0.49, 0.78, 0.71];
      this._drawLitMesh(this.gateTorus, model, vp, cam.eye, tint, isActive ? 0.45 : 0.35, isActive ? 0.96 : 0.32, isLight);
    };
    drawGate3D(game.activeGate, true);
    drawGate3D(game.nextGate, false);

    // 2d. 3D Sculpted Swept-Wing Aircraft (with animated control surfaces!)
    const pl = game.plane;
    const tel = game.telemetry;
    const blinkHide = pl.invulnTimer > 0 && Math.floor(game.totalTime * 14) % 2 === 0;

    if (!hideAircraft && !blinkHide) {
      gl.disable(gl.CULL_FACE); // double-sided wings/flaps
      const planeModel = mat4.fromTRS(pl.pos, pl.quat, 1.0);
      const bodyTint = tel && tel.stalled ? [1.0, 0.76, 0.72] : [1.0, 1.0, 1.0];
      this._drawLitMesh(this.planeMesh, planeModel, vp, cam.eye, bodyTint, 0.0, 1.0, isLight);

      // Animated left & right elevons (pitch + roll deflection!)
      const leftDefl = pl.elevDeflect * 0.42 + pl.aileronDeflect * 0.45;
      const rightDefl = pl.elevDeflect * 0.42 - pl.aileronDeflect * 0.45;
      const mFlapL = mat4.mul(
        planeModel,
        mat4.fromTRS({ x: -0.056, y: -0.001, z: 0.044 }, quat.fromAxisAngle(1, 0, 0, leftDefl), 1.0)
      );
      const mFlapR = mat4.mul(
        planeModel,
        mat4.fromTRS({ x: 0.056, y: -0.001, z: 0.044 }, quat.fromAxisAngle(1, 0, 0, rightDefl), 1.0)
      );
      this._drawLitMesh(this.aileronMesh, mFlapL, vp, cam.eye, [1, 1, 1], 0.12, 1.0, isLight);
      this._drawLitMesh(this.aileronMesh, mFlapR, vp, cam.eye, [1, 1, 1], 0.12, 1.0, isLight);

      // Deployable dorsal/ventral airbrake flaps
      if (pl.airbrakeDeploy > 0.05) {
        const ang = pl.airbrakeDeploy * 0.95;
        const mbTop = mat4.mul(
          planeModel,
          mat4.fromTRS({ x: 0, y: 0.012, z: 0.032 }, quat.fromAxisAngle(1, 0, 0, -ang), 1.0)
        );
        const mbBot = mat4.mul(
          planeModel,
          mat4.fromTRS({ x: 0, y: -0.009, z: 0.032 }, quat.fromAxisAngle(1, 0, 0, ang), 1.0)
        );
        this._drawLitMesh(this.brakeMesh, mbTop, vp, cam.eye, [1, 1, 1], 0.25, 1.0, isLight);
        this._drawLitMesh(this.brakeMesh, mbBot, vp, cam.eye, [1, 1, 1], 0.25, 1.0, isLight);
      }

      // 3D Volumetric Afterburner Exhaust Cone
      const boost = Boolean(tel && tel.boostActive);
      const fScale = (0.45 + pl.throttle * 0.65 + (boost ? 1.15 : 0)) * (0.92 + Math.sin(game.totalTime * 52) * 0.1);
      if (pl.throttle > 0.12 || boost) {
        gl.depthMask(false);
        const flameM = mat4.mul(
          planeModel,
          mat4.fromTRS({ x: 0, y: 0, z: 0.078 }, quat.identity(), { x: boost ? 1.35 : 0.95, y: boost ? 1.35 : 0.95, z: fScale })
        );
        const fTint = boost ? [1.0, 0.94, 0.78] : [0.95, 0.68, 0.36];
        this._drawLitMesh(this.flameMesh, flameM, vp, cam.eye, fTint, 1.0, boost ? 0.85 : 0.58, isLight);
        gl.depthMask(true);
      }
      gl.enable(gl.CULL_FACE);
    }

    // 3. Translucent 3D World Geometry (Gravity Funnel Mesh, Atmosphere Shells, Ribbons, Vectors, Motes)
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);

    // 3a. 3D Sculpted Gravitational Potential Funnel Sheet beneath the orbital plane
    if (game.tuning.showWellMesh) {
      gl.useProgram(this.wellProg.prog);
      gl.uniformMatrix4fv(this.wellProg.u.uViewProj, false, vp);
      for (let i = 0; i < 3; i++) {
        const p = game.planets[i];
        this.planetUniformBuf[i * 4] = p.pos.x;
        this.planetUniformBuf[i * 4 + 1] = p.pos.y;
        this.planetUniformBuf[i * 4 + 2] = p.pos.z;
        this.planetUniformBuf[i * 4 + 3] = p.mass * game.tuning.gravityScale;
      }
      gl.uniform4fv(this.wellProg.u.uPlanets, this.planetUniformBuf);
      gl.uniform1f(this.wellProg.u.uBaseY, -1.55);
      gl.uniform1f(this.wellProg.u.uTheme, isLight ? 1 : 0);
      gl.bindVertexArray(this.wellVao);
      gl.drawElements(gl.TRIANGLES, this.wellIndexCount, gl.UNSIGNED_SHORT, 0);
    }

    // 3b. Planet Rayleigh Atmospheric Graze Shells
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    if (!isLight) gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(this.atmoProg.prog);
    gl.uniformMatrix4fv(this.atmoProg.u.uViewProj, false, vp);
    gl.uniform3f(this.atmoProg.u.uCamPos, cam.eye.x, cam.eye.y, cam.eye.z);
    gl.bindVertexArray(this.sphereMesh.vao);
    for (let i = 0; i < game.planets.length; i++) {
      const p = game.planets[i];
      const model = mat4.fromTRS(p.pos, quat.identity(), p.atmoRadius);
      gl.uniformMatrix4fv(this.atmoProg.u.uModel, false, model);
      gl.uniform3f(this.atmoProg.u.uAtmoRgb, p.atmoRgb[0], p.atmoRgb[1], p.atmoRgb[2]);
      gl.uniform1f(this.atmoProg.u.uAlpha, isLight ? 0.34 : 0.42);
      gl.drawElements(gl.TRIANGLES, this.sphereMesh.count, gl.UNSIGNED_SHORT, 0);
    }
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);

    // 3c. Batched 3D Lines (Figure-8 Track, Vesper Wake, Wingtip Ribbons, Predicted Arc, Force Vectors)
    this.lineCount = 0;

    // 3D Inclined Figure-8 reference track
    if (game.figure8Track && game.figure8Track.length > 2) {
      const tr = game.figure8Track;
      for (let i = 0; i < tr.length - 1; i += 2) {
        this._pushLine(
          tr[i], tr[i + 1],
          isLight ? 0.55 : 0.90, isLight ? 0.34 : 0.68, isLight ? 0.22 : 0.48,
          isLight ? 0.26 : 0.22
        );
      }
    }

    // Vesper moving luminous wake trail
    const vTrail = game.planets[2].trail;
    for (let i = 1; i < vTrail.length; i++) {
      const f = i / vTrail.length;
      this._pushLine(vTrail[i - 1], vTrail[i], 0.96, 0.62, 0.46, f * f * 0.65);
    }

    // 3D Wingtip Condensation Ribbons
    const pushRibbon = (ribbon) => {
      for (let i = 1; i < ribbon.length; i++) {
        const f = i / ribbon.length;
        const cur = ribbon[i];
        const a = cur.a * f * f * 0.85;
        if (a < 0.02) continue;
        if (cur.stalled) {
          this._pushLine(ribbon[i - 1].pos, cur.pos, 0.90, 0.42, 0.36, a);
        } else if (isLight) {
          this._pushLine(ribbon[i - 1].pos, cur.pos, 0.26, 0.22, 0.18, a * 0.72);
        } else {
          this._pushLine(ribbon[i - 1].pos, cur.pos, 0.95, 0.91, 0.84, a);
        }
      }
    };
    pushRibbon(pl.leftTrail);
    pushRibbon(pl.rightTrail);

    // 3D Predicted Flight Path Curve
    if (game.prediction && game.prediction.points.length > 1) {
      const pts = game.prediction.points;
      const danger = game.prediction.danger;
      for (let i = 0; i < pts.length - 1; i++) {
        if (i % 2 === 1) continue; // dashed 3D segments
        const f = 1 - i / pts.length;
        if (danger) this._pushLine(pts[i], pts[i + 1], 0.92, 0.42, 0.36, f * 0.78);
        else this._pushLine(pts[i], pts[i + 1], isLight ? 0.56 : 0.92, isLight ? 0.35 : 0.74, isLight ? 0.14 : 0.44, f * 0.62);
      }
    }

    // 3D Live Force Vectors (LIFT / DRAG / THRUST / 3-PLANET GRAVITY)
    if (game.tuning.showVectors && tel) {
      const scaleVec = 0.22;
      const addArrow = (vec, r, g, b) => {
        if (vec.mag < 0.06) return;
        const len = Math.min(0.75, vec.mag * scaleVec);
        const dir = v3.scale(vec, 1 / vec.mag);
        const tip = v3.add(pl.pos, v3.scale(dir, len));
        this._pushLine(pl.pos, tip, r, g, b, 0.95);
      };
      addArrow(tel.lift, 0.49, 0.77, 0.71);
      addArrow(tel.drag, 0.89, 0.43, 0.38);
      addArrow(tel.thrust, 0.95, 0.78, 0.48);
      addArrow(tel.gravity, isLight ? 0.25 : 0.88, isLight ? 0.28 : 0.85, isLight ? 0.34 : 0.80);
    }

    // Subtle air-flow velocity streaks on fast motes + universal dust points
    this.pointCount = 0;
    const densBoost = Math.min(1.5, 0.5 + game.tuning.airDensity * 0.55);
    const moteCol = isLight ? [0.34, 0.30, 0.25] : [0.86, 0.83, 0.77];

    for (let i = 0; i < game.airMotes.length; i++) {
      const m = game.airMotes[i];
      const distToPlane = Math.hypot(m.x - pl.pos.x, m.y - pl.pos.y, m.z - pl.pos.z);
      const fade = 1 - Math.min(1, distToPlane / 5.2);
      if (fade < 0.04) continue;
      this._pushPoint(m, moteCol[0], moteCol[1], moteCol[2], fade * 0.42 * densBoost, m.size * 2.2);
      const spd = Math.hypot(m.vx, m.vy, m.vz);
      if (spd > 0.12 && distToPlane < 3.4) {
        this._pushLine(
          { x: m.x - m.vx * 0.28, y: m.y - m.vy * 0.28, z: m.z - m.vz * 0.28 },
          m,
          moteCol[0], moteCol[1], moteCol[2],
          fade * 0.34 * densBoost
        );
      }
    }

    // 3D Exhaust / Graze / Crash Spark Particles
    for (let i = 0; i < game.particles.length; i++) {
      const p = game.particles[i];
      this._pushPoint(p.pos, p.color[0], p.color[1], p.color[2], Math.max(0, p.life) * 0.92, p.size * 2.6);
    }

    // Flush 3D lines
    if (this.lineCount > 0) {
      gl.useProgram(this.lineProg.prog);
      gl.uniformMatrix4fv(this.lineProg.u.uViewProj, false, vp);
      gl.bindVertexArray(this.lineVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.lineData.subarray(0, this.lineCount * 7));
      gl.drawArrays(gl.LINES, 0, this.lineCount);
    }

    // Flush 3D points
    if (this.pointCount > 0) {
      if (!isLight) gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.useProgram(this.pointProg.prog);
      gl.uniformMatrix4fv(this.pointProg.u.uViewProj, false, vp);
      gl.uniform1f(this.pointProg.u.uPixelScale, this.height * 0.0055);
      gl.bindVertexArray(this.pointVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pointData.subarray(0, this.pointCount * 8));
      gl.drawArrays(gl.POINTS, 0, this.pointCount);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }

    gl.depthMask(true);
    return vp;
  }
}
