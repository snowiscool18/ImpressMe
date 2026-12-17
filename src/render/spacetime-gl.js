/**
 * WebGL2 Analytical Spacetime Metric, Iso-Potential Contours,
 * Gravitational Wave Strain & Schwarzschild Starfield Lensing Renderer.
 *
 * Includes a graceful Canvas2D fallback if WebGL2 context creation fails.
 */

const MAX_BODIES = 24;
const MAX_RIPPLES = 6;

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform vec2 uCamPos;
uniform float uZoom;        // half-height in world units
uniform float uRotAngle;    // co-rotating frame angle (radians)
uniform vec2 uBarycenter;
uniform float uCoRotOmega;  // angular speed for Roche effective potential (0 when inertial)
uniform float uTime;
uniform float uTheme;       // 0.0 = Dark Observatory, 1.0 = Archival Light
uniform float uShowField;   // 0.0..1.0 field/contour visibility

uniform int uBodyCount;
uniform vec4 uBodies[${MAX_BODIES}]; // xy = pos, z = mass, w = type (0 planet, 1 star, 2 singularity)

// Quadrupole gravitational wave source: xy = center, z = phase, w = strain amplitude
uniform vec4 uGwSource;
// Merger ringdown ripples: xy = center, z = radius, w = amplitude
uniform vec4 uRipples[${MAX_RIPPLES}];

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

// Multi-layer crisp procedural starfield with temperature tinting
vec3 sampleStarfield(vec2 p) {
  vec3 acc = vec3(0.0);
  // Layer 1: sparse brighter field stars
  vec2 g1 = p * 10.5;
  vec2 id1 = floor(g1);
  vec2 f1 = fract(g1) - 0.5;
  float h1 = hash21(id1);
  if (h1 > 0.87) {
    vec2 jitter = vec2(hash21(id1 + 19.3), hash21(id1 + 71.7)) - 0.5;
    float d = length(f1 - jitter * 0.62);
    float bright = smoothstep(0.075, 0.008, d) * pow((h1 - 0.87) / 0.13, 1.4);
    float tint = hash21(id1 + 4.1);
    vec3 col = mix(vec3(0.97, 0.86, 0.72), vec3(0.80, 0.89, 0.98), tint);
    acc += col * bright * 0.78;
  }

  // Layer 2: finer distant dust stars
  vec2 g2 = p * 23.0 + 17.4;
  vec2 id2 = floor(g2);
  vec2 f2 = fract(g2) - 0.5;
  float h2 = hash21(id2);
  if (h2 > 0.84) {
    vec2 jitter = vec2(hash21(id2 + 3.1), hash21(id2 + 11.9)) - 0.5;
    float d = length(f2 - jitter * 0.65);
    float bright = smoothstep(0.068, 0.006, d) * ((h2 - 0.84) / 0.16);
    acc += vec3(0.84, 0.83, 0.80) * bright * 0.34;
  }

  return acc;
}

void main() {
  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 ndc = vUv * 2.0 - 1.0;
  vec2 screenWorld = vec2(ndc.x * aspect, ndc.y) * uZoom;

  // Inverse rotate screen coordinates into inertial world coordinates
  float ca = cos(uRotAngle);
  float sa = sin(uRotAngle);
  vec2 rotated = vec2(
    screenWorld.x * ca - screenWorld.y * sa,
    screenWorld.x * sa + screenWorld.y * ca
  );
  vec2 w = rotated + uCamPos;

  // Evaluate exact Newtonian potential, gradient, and Schwarzschild lensing deflection
  float phi = 0.0;
  vec2 gradPhi = vec2(0.0);
  vec2 lensDefl = vec2(0.0);
  float einsteinGlow = 0.0;

  for (int i = 0; i < ${MAX_BODIES}; i++) {
    if (i >= uBodyCount) break;
    vec4 b = uBodies[i];
    vec2 d = w - b.xy;
    float r2 = dot(d, d);
    float soft = (b.w > 1.5) ? 0.005 : 0.012;
    float invR = inversesqrt(r2 + soft);
    float m = b.z;

    phi += m * invR;
    gradPhi += -m * d * (invR * invR * invR);

    // Gravitational lensing deflection (pronounced for singularities, subtle for stars)
    if (b.w > 0.5) {
      float lensStrength = (b.w > 1.5) ? 0.032 : 0.0045;
      float rs2 = (b.w > 1.5) ? 0.0032 : 0.008;
      lensDefl += -lensStrength * m * d / (r2 + rs2);

      if (b.w > 1.5) {
        float r = sqrt(r2);
        float re = 0.092 * sqrt(max(0.25, m));
        float ring = exp(-pow((r - re) / 0.018, 2.0));
        einsteinGlow += ring * 0.55;
      }
    }
  }

  // Co-rotating Roche / Jacobi centrifugal potential term reveals exact L1-L5 saddle & hill lobes
  float rocheTerm = 0.0;
  vec2 rocheGrad = vec2(0.0);
  if (abs(uCoRotOmega) > 1e-4) {
    vec2 rel = w - uBarycenter;
    float w2 = uCoRotOmega * uCoRotOmega;
    rocheTerm = 0.5 * w2 * dot(rel, rel);
    rocheGrad = w2 * rel;
  }

  // Quadrupole gravitational wave strain (binary inspiral)
  float gwWave = 0.0;
  if (uGwSource.w > 0.002) {
    vec2 gd = w - uGwSource.xy;
    float gr = length(gd);
    float theta = atan(gd.y, gd.x);
    float k = 6.2;
    float env = smoothstep(0.18, 0.55, gr) * exp(-gr * 0.18);
    gwWave = sin(2.0 * theta - gr * k + 2.0 * uGwSource.z) * env * uGwSource.w * 0.16;
  }

  // Expanding merger ringdown ripples
  float ringWave = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 rp = uRipples[i];
    if (rp.w <= 0.001) continue;
    float dist = length(w - rp.xy);
    float delta = dist - rp.z;
    float packet = exp(-delta * delta * 38.0) * cos(delta * 26.0);
    ringWave += packet * rp.w * 0.22;
  }

  float effectivePhi = phi + rocheTerm;
  // Compress dynamic range logarithmically so contours read cleanly across 3+ orders of magnitude
  float contourField = log(1.0 + effectivePhi * 1.18) * 4.4 + gwWave * 3.8 + ringWave * 4.2;

  // Screen-space analytical anti-aliased iso-potential contour lines
  float fw = max(fwidth(contourField), 1e-4);
  float minorDist = abs(fract(contourField - 0.5) - 0.5) / fw;
  float minorLine = 1.0 - smoothstep(0.55, 1.45, minorDist);

  float majorField = contourField * 0.25;
  float majorFw = max(fwidth(majorField), 1e-4);
  float majorDist = abs(fract(majorField - 0.5) - 0.5) / majorFw;
  float majorLine = 1.0 - smoothstep(0.6, 1.55, majorDist);

  // Subtle topographic hill-shading of the spacetime relief
  vec2 totalGrad = gradPhi + rocheGrad * 0.35;
  vec3 normal = normalize(vec3(-totalGrad * 0.09, 1.0));
  vec3 lightDir = normalize(vec3(-0.55, 0.65, 0.82));
  float shade = dot(normal, lightDir);
  float wellDepth = clamp(log(1.0 + phi * 0.55) * 0.38, 0.0, 1.0);

  // Subtle vignette & fine paper/film micro-grain
  float vig = 1.0 - smoothstep(0.55, 1.55, length(ndc * vec2(0.85, 0.95)));
  float grain = (hash21(gl_FragCoord.xy) - 0.5) * 0.022;

  // --- DARK OBSERVATORY PALETTE (Warm Obsidian, Slate, Antique Bronze) ---
  vec3 darkBase = vec3(0.043, 0.047, 0.058);       // #0B0C0F warm obsidian
  vec3 darkWell = vec3(0.115, 0.095, 0.076);       // warm bronze-umber gravity trough
  vec3 darkCol = mix(darkBase, darkWell, wellDepth * 0.72 * uShowField);
  darkCol += (shade - 0.75) * 0.065 * uShowField;

  // Gravitational wave strain subtle bronze/ivory sheen
  darkCol += vec3(0.92, 0.74, 0.48) * max(0.0, gwWave + ringWave) * 0.28 * uShowField;
  darkCol -= vec3(0.04, 0.05, 0.06) * max(0.0, -(gwWave + ringWave)) * 0.35 * uShowField;

  // Lensed procedural starfield behind spacetime contours
  vec3 stars = sampleStarfield(w * 0.65 + lensDefl * 1.45);
  darkCol += stars * (0.85 - 0.25 * wellDepth);
  darkCol += vec3(0.98, 0.87, 0.68) * einsteinGlow * 0.32;

  // Crisp bronze-stone contour lines
  vec3 darkMinorCol = mix(vec3(0.28, 0.27, 0.25), vec3(0.62, 0.46, 0.30), wellDepth);
  vec3 darkMajorCol = mix(vec3(0.42, 0.39, 0.35), vec3(0.82, 0.62, 0.38), wellDepth);
  darkCol = mix(darkCol, darkMinorCol, minorLine * 0.26 * uShowField);
  darkCol = mix(darkCol, darkMajorCol, majorLine * 0.42 * uShowField);
  darkCol *= 0.86 + 0.14 * vig;
  darkCol += grain;

  // --- ARCHIVAL LIGHT PALETTE (Warm Parchment, Copperplate Ink, Terracotta) ---
  vec3 lightBase = vec3(0.955, 0.941, 0.912);      // #F4F0E8 archival rag paper
  vec3 lightWell = vec3(0.892, 0.858, 0.806);      // recessed warm parchment shade
  vec3 lightCol = mix(lightBase, lightWell, wellDepth * 0.78 * uShowField);
  lightCol += (shade - 0.75) * 0.06 * uShowField;

  // GW strain subtle terracotta/slate wash
  lightCol -= vec3(0.16, 0.10, 0.06) * max(0.0, gwWave + ringWave) * 0.32 * uShowField;
  lightCol += vec3(0.03, 0.03, 0.02) * max(0.0, -(gwWave + ringWave)) * 0.25 * uShowField;

  // Engraved copperplate ink contours
  vec3 lightMinorCol = mix(vec3(0.62, 0.59, 0.54), vec3(0.54, 0.36, 0.25), wellDepth);
  vec3 lightMajorCol = mix(vec3(0.36, 0.34, 0.31), vec3(0.58, 0.29, 0.18), wellDepth);
  lightCol = mix(lightCol, lightMinorCol, minorLine * 0.30 * uShowField);
  lightCol = mix(lightCol, lightMajorCol, majorLine * 0.46 * uShowField);
  lightCol -= vec3(0.025, 0.022, 0.018) * (1.0 - vig);
  lightCol += grain * 0.75;

  vec3 col = mix(darkCol, lightCol, uTheme);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export class SpacetimeRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = null;
    this.ctx2d = null;
    this.program = null;
    this.uniforms = {};
    this.bodyArray = new Float32Array(MAX_BODIES * 4);
    this.rippleArray = new Float32Array(MAX_RIPPLES * 4);
    this.isWebGL = false;

    this._init();
  }

  _init() {
    try {
      const gl = this.canvas.getContext('webgl2', {
        antialias: false,
        alpha: false,
        depth: false,
        stencil: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      if (!gl) {
        this._initFallback();
        return;
      }

      const vs = this._compile(gl, gl.VERTEX_SHADER, VERT_SRC);
      const fs = this._compile(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) || 'WebGL2 link failed');
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      this.gl = gl;
      this.program = prog;
      this.isWebGL = true;

      const names = [
        'uResolution',
        'uCamPos',
        'uZoom',
        'uRotAngle',
        'uBarycenter',
        'uCoRotOmega',
        'uTime',
        'uTheme',
        'uShowField',
        'uBodyCount',
        'uBodies',
        'uGwSource',
        'uRipples',
      ];
      for (const n of names) {
        this.uniforms[n] = gl.getUniformLocation(prog, n);
      }
    } catch (_err) {
      this._initFallback();
    }
  }

  _compile(gl, type, src) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader error: ${log}`);
    }
    return shader;
  }

  _initFallback() {
    this.isWebGL = false;
    this.ctx2d = this.canvas.getContext('2d');
  }

  resize(width, height, dpr) {
    // Cap spacetime shader DPR at 1.5 for rock-solid 60fps even on 4K displays or SwiftShader
    const glScale = Math.min(dpr, 1.5);
    const w = Math.max(1, Math.floor(width * glScale));
    const h = Math.max(1, Math.floor(height * glScale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    if (this.gl) {
      this.gl.viewport(0, 0, w, h);
    }
  }

  render(state) {
    if (!this.isWebGL) {
      this._renderFallback(state);
      return;
    }

    const gl = this.gl;
    const u = this.uniforms;
    const {
      bodies,
      camera,
      barycenter,
      coRotate,
      coRotOmega,
      time,
      isLight,
      showField,
      gwSource,
      ripples,
    } = state;

    gl.useProgram(this.program);

    gl.uniform2f(u.uResolution, this.canvas.width, this.canvas.height);
    gl.uniform2f(u.uCamPos, camera.x, camera.y);
    gl.uniform1f(u.uZoom, camera.zoom);
    gl.uniform1f(u.uRotAngle, camera.rotAngle);
    gl.uniform2f(u.uBarycenter, barycenter.x, barycenter.y);
    gl.uniform1f(u.uCoRotOmega, coRotate ? coRotOmega : 0);
    gl.uniform1f(u.uTime, time);
    gl.uniform1f(u.uTheme, isLight ? 1.0 : 0.0);
    gl.uniform1f(u.uShowField, showField ? 1.0 : 0.0);

    // Sort by mass descending so the most gravitating bodies always get GPU contour slots
    const sorted = bodies.slice().sort((a, b) => b.mass - a.mass);
    const count = Math.min(sorted.length, MAX_BODIES);
    for (let i = 0; i < count; i++) {
      const b = sorted[i];
      const base = i * 4;
      this.bodyArray[base] = b.x;
      this.bodyArray[base + 1] = b.y;
      this.bodyArray[base + 2] = b.mass;
      this.bodyArray[base + 3] = b.isCompact ? 2.0 : b.isStar ? 1.0 : 0.0;
    }

    gl.uniform1i(u.uBodyCount, count);
    gl.uniform4fv(u.uBodies, this.bodyArray);

    if (gwSource) {
      gl.uniform4f(u.uGwSource, gwSource.cx, gwSource.cy, gwSource.phase, gwSource.strainAmp);
    } else {
      gl.uniform4f(u.uGwSource, 0, 0, 0, 0);
    }

    this.rippleArray.fill(0);
    if (ripples) {
      const rc = Math.min(ripples.length, MAX_RIPPLES);
      for (let i = 0; i < rc; i++) {
        const rp = ripples[i];
        const base = i * 4;
        this.rippleArray[base] = rp.x;
        this.rippleArray[base + 1] = rp.y;
        this.rippleArray[base + 2] = rp.radius;
        this.rippleArray[base + 3] = rp.amplitude;
      }
    }
    gl.uniform4fv(u.uRipples, this.rippleArray);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  _renderFallback(state) {
    const ctx = this.ctx2d;
    if (!ctx) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.fillStyle = state.isLight ? '#F4F0E8' : '#0B0C0F';
    ctx.fillRect(0, 0, w, h);

    if (!state.showField) return;

    // Minimalist concentric potential rings fallback when WebGL2 is unavailable
    const { bodies, camera, isLight } = state;
    const scale = h / (2 * camera.zoom);
    const ca = Math.cos(-camera.rotAngle);
    const sa = Math.sin(-camera.rotAngle);

    ctx.save();
    ctx.strokeStyle = isLight ? 'rgba(92, 62, 42, 0.14)' : 'rgba(180, 140, 92, 0.14)';
    ctx.lineWidth = 1;
    for (const b of bodies) {
      if (b.mass < 0.02) continue;
      const dx = b.x - camera.x;
      const dy = b.y - camera.y;
      const sx = w * 0.5 + (dx * ca - dy * sa) * scale;
      const sy = h * 0.5 - (dx * sa + dy * ca) * scale;
      for (let k = 1; k <= 5; k++) {
        ctx.beginPath();
        ctx.arc(sx, sy, k * Math.sqrt(b.mass) * 0.22 * scale, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
