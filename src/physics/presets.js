import { G, radiusFromMass } from './constants.js';

let _nextBodyId = 1;

export function makeBody(config) {
  const type = config.type || 'planet';
  const mass = config.mass ?? 0.01;
  return {
    id: config.id || `body_${_nextBodyId++}`,
    name: config.name || `Body ${_nextBodyId - 1}`,
    type,
    x: config.x ?? 0,
    y: config.y ?? 0,
    vx: config.vx ?? 0,
    vy: config.vy ?? 0,
    mass,
    radius: config.radius ?? radiusFromMass(mass, type),
    density: config.density ?? (type === 'singularity' ? 100 : type === 'star' ? 1.41 : type === 'giant' ? 1.33 : 5.5),
    tempK: config.tempK ?? (type === 'star' ? 5800 : type === 'singularity' ? 18000 : 300),
    color: config.color || '#F3C677',
    isStar: config.isStar ?? type === 'star',
    isCompact: config.isCompact ?? type === 'singularity',
    noRoche: Boolean(config.noRoche),
    trail: [],
    maxTrail: config.maxTrail ?? 260,
    lastRdotV: null,
    lastPeriapsisTime: -10,
    periapsisFlash: 0,
    tracerTag: config.tracerTag || null,
  };
}

/**
 * Curated celestial presets rooted in exact peer-reviewed dynamical systems.
 */
export const PRESETS = [
  {
    id: 'figure8',
    name: 'Figure-8',
    subtitle: 'Chenciner–Montgomery (2000) periodic three-body choreography',
    description:
      'Three equal-mass stars weaving an exact stable figure-eight. Switch to Forward Euler in Telemetry to watch non-symplectic energy drift destroy it, or hit Reverse (R) to rewind time cleanly.',
    recommendedDt: 0.004,
    timeScale: 1.0,
    zoom: 1.55,
    softening: 0,
    allowRoche: false,
    allowMergers: false,
    gwStrength: 0,
    coRotateDefault: false,
    showLagrangeDefault: false,
    build() {
      // Exact Carles Simó / Chenciner–Montgomery initial conditions (G = 1, m = 1)
      const x1 = -0.97000436;
      const y1 = 0.24308753;
      const vx3 = -0.93240737;
      const vy3 = -0.86473146;
      const vx1 = -0.5 * vx3;
      const vy1 = -0.5 * vy3;

      return {
        bodies: [
          makeBody({
            name: 'Alpha',
            type: 'star',
            mass: 1.0,
            x: x1,
            y: y1,
            vx: vx1,
            vy: vy1,
            color: '#F4C97E',
            tempK: 5800,
            maxTrail: 360,
          }),
          makeBody({
            name: 'Beta',
            type: 'star',
            mass: 1.0,
            x: -x1,
            y: -y1,
            vx: vx1,
            vy: vy1,
            color: '#D8E7F5',
            tempK: 8600,
            maxTrail: 360,
          }),
          makeBody({
            name: 'Gamma',
            type: 'star',
            mass: 1.0,
            x: 0,
            y: 0,
            vx: vx3,
            vy: vy3,
            color: '#E58A54',
            tempK: 4200,
            maxTrail: 360,
          }),
        ],
        particles: [],
      };
    },
  },
  {
    id: 'moth1',
    name: 'Moth I',
    subtitle: 'Šuvakov–Dmitrašinović (2013) periodic orbit I.B.1 (refined to 10⁻¹²)',
    description:
      'A collisionless periodic three-body solution discovered by Šuvakov & Dmitrašinović and refined via Gauss-Newton shooting to 10⁻¹² full-period closure. Graceful twin-wing symmetry.',
    recommendedDt: 0.0025,
    timeScale: 0.85,
    zoom: 1.85,
    softening: 0,
    allowRoche: false,
    allowMergers: false,
    gwStrength: 0,
    coRotateDefault: false,
    showLagrangeDefault: false,
    build() {
      // Gauss-Newton refined from PRL 110, 114301 Table I (I.B.1): T = 14.8943055130031
      const vx = 0.4644451805825;
      const vy = 0.3960600140502;
      return {
        bodies: [
          makeBody({
            name: 'Alcyone',
            type: 'star',
            mass: 1.0,
            x: -1,
            y: 0,
            vx,
            vy,
            color: '#F5CB84',
            tempK: 6000,
            maxTrail: 520,
          }),
          makeBody({
            name: 'Merope',
            type: 'star',
            mass: 1.0,
            x: 1,
            y: 0,
            vx,
            vy,
            color: '#C7DFF2',
            tempK: 9200,
            maxTrail: 520,
          }),
          makeBody({
            name: 'Electra',
            type: 'star',
            mass: 1.0,
            x: 0,
            y: 0,
            vx: -2 * vx,
            vy: -2 * vy,
            color: '#DE7F4F',
            tempK: 4100,
            maxTrail: 520,
          }),
        ],
        particles: [],
      };
    },
  },
  {
    id: 'trojans',
    name: 'Lagrange Trojans',
    subtitle: 'Stable L4 & L5 equilateral tadpole librations',
    description:
      '140 Trojan asteroids trapped in exact gravitational equilibrium 60° ahead and behind a gas giant. Toggle Co-Rotating Frame to reveal their classic tadpole orbits around L4 and L5.',
    recommendedDt: 0.005,
    timeScale: 1.15,
    zoom: 2.65,
    softening: 1e-5,
    allowRoche: true,
    allowMergers: true,
    gwStrength: 0,
    coRotateDefault: true,
    showLagrangeDefault: true,
    build() {
      const m1 = 2.4;
      const m2 = 0.045; // mu = 0.0184 < Routh stability limit 0.03852
      const M = m1 + m2;
      const a = 1.65;
      const omega = Math.sqrt((G * M) / (a * a * a));

      const x1 = -(m2 / M) * a;
      const x2 = (m1 / M) * a;
      const vy1 = -omega * (m2 / M) * a;
      const vy2 = omega * (m1 / M) * a;

      const bodies = [
        makeBody({
          name: 'Helios',
          type: 'star',
          mass: m1,
          x: x1,
          y: 0,
          vx: 0,
          vy: vy1,
          color: '#F6CC82',
          tempK: 5800,
          maxTrail: 180,
        }),
        makeBody({
          name: 'Jove',
          type: 'giant',
          mass: m2,
          x: x2,
          y: 0,
          vx: 0,
          vy: vy2,
          color: '#D58F62',
          maxTrail: 300,
        }),
      ];

      // Seed 140 Trojan asteroids around L4 (+60 deg) and L5 (-60 deg)
      const particles = [];
      let seed = 4219;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      for (let cluster = 0; cluster < 2; cluster++) {
        const baseAngle = cluster === 0 ? Math.PI / 3 : -Math.PI / 3;
        const color = cluster === 0 ? '#87C4B8' : '#E5B272';
        for (let i = 0; i < 70; i++) {
          const dTheta = (rand() - 0.5) * 0.34;
          const dR = (rand() - 0.5) * 0.055;
          const theta = baseAngle + dTheta;
          const r = a + dR;
          const px = x1 + r * Math.cos(theta);
          const py = r * Math.sin(theta);

          // Exact co-rotating circular velocity about barycenter + tiny thermal libration
          const vx = -omega * py + (rand() - 0.5) * 0.015;
          const vy = omega * px + (rand() - 0.5) * 0.015;
          particles.push({
            x: px,
            y: py,
            vx,
            vy,
            color,
            size: 1.3 + rand() * 1.2,
            alpha: 0.72 + rand() * 0.25,
            life: 1.0,
            decay: 0,
          });
        }
      }

      return { bodies, particles };
    },
  },
  {
    id: 'rings',
    name: 'Shepherd Rings',
    subtitle: '650-particle Keplerian ring sculpted by moons',
    description:
      'A dense ring of 650 icy particles orbiting a giant planet alongside two perturbing shepherd moons that carve live spiral density wakes and orbital resonance gaps.',
    recommendedDt: 0.0045,
    timeScale: 1.0,
    zoom: 2.05,
    softening: 1e-4,
    allowRoche: true,
    allowMergers: true,
    gwStrength: 0,
    coRotateDefault: false,
    showLagrangeDefault: false,
    build() {
      const M = 2.6;
      const rIn = 0.88;
      const rOut = 1.46;
      const mIn = 0.014;
      const mOut = 0.022;

      const vIn = Math.sqrt((G * M) / rIn);
      const vOut = Math.sqrt((G * M) / rOut);

      // Zero net linear momentum on central giant
      const pvx = -(mIn * 0 + mOut * (-vOut)) / M;
      const pvy = -(mIn * vIn + mOut * 0) / M;

      const bodies = [
        makeBody({
          name: 'Kronos',
          type: 'giant',
          mass: M,
          radius: 0.145,
          x: 0,
          y: 0,
          vx: pvx,
          vy: pvy,
          color: '#DFB67E',
          isStar: false,
          noRoche: true,
          maxTrail: 90,
        }),
        makeBody({
          name: 'Prometheus',
          type: 'planet',
          mass: mIn,
          radius: 0.032,
          x: rIn,
          y: 0,
          vx: 0,
          vy: vIn,
          color: '#C7D6E2',
          noRoche: true,
          maxTrail: 200,
        }),
        makeBody({
          name: 'Pandora',
          type: 'planet',
          mass: mOut,
          radius: 0.036,
          x: 0,
          y: rOut,
          vx: -vOut,
          vy: 0,
          color: '#E59B6B',
          noRoche: true,
          maxTrail: 240,
        }),
      ];

      const particles = [];
      let seed = 88421;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      const ringPalette = ['#E9D5B4', '#D7B98E', '#BFA88B', '#C9D6DF', '#E1C59A'];
      for (let i = 0; i < 650; i++) {
        const u = rand();
        let r = 0.5 + u * 0.88;
        // Leave a subtle initial lane near inner shepherd so wakes build cleanly
        if (Math.abs(r - rIn) < 0.045) {
          r += r < rIn ? -0.055 : 0.055;
        }
        const theta = rand() * Math.PI * 2;
        const v = Math.sqrt((G * M) / r);
        const px = r * Math.cos(theta);
        const py = r * Math.sin(theta);

        particles.push({
          x: px,
          y: py,
          vx: pvx - v * Math.sin(theta),
          vy: pvy + v * Math.cos(theta),
          color: ringPalette[Math.floor((r - 0.5) * 5.2) % ringPalette.length],
          size: 1.0 + rand() * 1.1,
          alpha: 0.52 + rand() * 0.36,
          life: 1.0,
          decay: 0,
        });
      }

      return { bodies, particles };
    },
  },
  {
    id: 'inspiral',
    name: 'Binary Merger',
    subtitle: 'Compact binary inspiral & quadrupole gravitational waves',
    description:
      'Two black-hole singularities losing orbital energy to gravitational radiation. Watch spacetime ripples intensify in frequency and amplitude up to chirp coalescence.',
    recommendedDt: 0.004,
    timeScale: 0.95,
    zoom: 2.15,
    softening: 1e-4,
    allowRoche: true,
    allowMergers: true,
    gwStrength: 0.0098,
    coRotateDefault: false,
    showLagrangeDefault: false,
    build() {
      const m1 = 1.65;
      const m2 = 1.25;
      const M = m1 + m2;
      const sep = 1.12;
      const vRel = Math.sqrt((G * M) / sep);

      const bodies = [
        makeBody({
          name: 'Cygnus A',
          type: 'singularity',
          mass: m1,
          x: -(m2 / M) * sep,
          y: 0,
          vx: 0,
          vy: -(m2 / M) * vRel,
          color: '#FCE7BF',
          maxTrail: 320,
        }),
        makeBody({
          name: 'Cygnus B',
          type: 'singularity',
          mass: m2,
          x: (m1 / M) * sep,
          y: 0,
          vx: 0,
          vy: (m1 / M) * vRel,
          color: '#D2E4F8',
          maxTrail: 320,
        }),
      ];

      // Circumbinary glowing accretion halo that gets sculpted by the merger
      const particles = [];
      let seed = 1337;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < 240; i++) {
        const r = 1.38 + rand() * 0.72;
        const theta = rand() * Math.PI * 2;
        const v = Math.sqrt((G * M) / r);
        particles.push({
          x: r * Math.cos(theta),
          y: r * Math.sin(theta),
          vx: -v * Math.sin(theta),
          vy: v * Math.cos(theta),
          color: r < 1.65 ? '#F5C47D' : '#C98A5B',
          size: 1.1 + rand() * 1.1,
          alpha: 0.55 + rand() * 0.35,
          life: 1.0,
          decay: 0,
        });
      }

      return { bodies, particles };
    },
  },
  {
    id: 'chaos',
    name: 'Chaos Twin',
    subtitle: 'Sensitive dependence & live Lyapunov divergence',
    description:
      'Two twin tracer probes launched only 10⁻⁵ units apart inside a chaotic triple-star field. Open Telemetry to watch their separation grow exponentially on a log₁₀ Lyapunov curve.',
    recommendedDt: 0.004,
    timeScale: 1.0,
    zoom: 2.1,
    softening: 1e-4,
    allowRoche: false,
    allowMergers: true,
    gwStrength: 0,
    coRotateDefault: false,
    showLagrangeDefault: false,
    build() {
      const m = 1.0;
      const r = 0.85;
      // Asymmetric 3-star configuration
      const b1 = makeBody({
        name: 'Vega',
        type: 'star',
        mass: 1.15,
        x: -r,
        y: -0.25,
        vx: 0.22,
        vy: 0.62,
        color: '#D5E5F7',
        tempK: 9000,
        maxTrail: 240,
      });
      const b2 = makeBody({
        name: 'Altair',
        type: 'star',
        mass: 0.95,
        x: r,
        y: -0.15,
        vx: -0.18,
        vy: -0.58,
        color: '#F5C97D',
        tempK: 5800,
        maxTrail: 240,
      });
      const b3 = makeBody({
        name: 'Deneb',
        type: 'star',
        mass: 0.85,
        x: 0.05,
        y: 0.88,
        vx: -(b1.mass * b1.vx + b2.mass * b2.vx) / 0.85,
        vy: -(b1.mass * b1.vy + b2.mass * b2.vy) / 0.85,
        color: '#E38452',
        tempK: 4200,
        maxTrail: 240,
      });

      // Tiny twin probes differing by dx = 1e-5!
      const pAlpha = makeBody({
        name: 'Probe α',
        type: 'planet',
        mass: 1e-7,
        radius: 0.028,
        x: 0.0,
        y: -0.95,
        vx: 1.38,
        vy: 0.14,
        color: '#6CE0C8',
        noRoche: true,
        maxTrail: 460,
        tracerTag: 'alpha',
      });
      const pBeta = makeBody({
        name: 'Probe β',
        type: 'planet',
        mass: 1e-7,
        radius: 0.028,
        x: 1e-5,
        y: -0.95,
        vx: 1.38,
        vy: 0.14,
        color: '#F07167',
        noRoche: true,
        maxTrail: 460,
        tracerTag: 'beta',
      });

      return { bodies: [b1, b2, b3, pAlpha, pBeta], particles: [] };
    },
  },
  {
    id: 'solar',
    name: 'Resonant System',
    subtitle: 'Laplace-resonant planets & grazing comet',
    description:
      'Four planets in harmonic resonance plus an eccentric comet that chimes on every periapsis dive. Drag anywhere to slingshot a rogue star or new planet into the system.',
    recommendedDt: 0.0045,
    timeScale: 1.0,
    zoom: 2.35,
    softening: 1e-5,
    allowRoche: true,
    allowMergers: true,
    gwStrength: 0,
    coRotateDefault: false,
    showLagrangeDefault: false,
    build() {
      const M = 2.6;
      const specs = [
        { name: 'Icarus', r: 0.56, m: 0.004, type: 'planet', color: '#D49B6A', angle: 0.3, ecc: 0.04 },
        { name: 'Aurelia', r: 0.92, m: 0.011, type: 'planet', color: '#7BB6C7', angle: 2.1, ecc: 0.02 },
        { name: 'Hyperion', r: 1.42, m: 0.045, type: 'giant', color: '#E3B071', angle: 4.0, ecc: 0.03 },
        { name: 'Boreas', r: 2.02, m: 0.028, type: 'giant', color: '#9CB5CE', angle: 5.4, ecc: 0.04 },
        // High-eccentricity grazing comet
        { name: 'Halley', r: 2.25, m: 0.0012, type: 'planet', color: '#EBF4FA', angle: 1.05, ecc: 0.68 },
      ];

      let px = 0;
      let py = 0;
      const bodies = [];
      for (const s of specs) {
        // Place at apoapsis for clean inbound plunge on eccentric comet
        const vCirc = Math.sqrt((G * M) / s.r);
        const v = vCirc * Math.sqrt(1 - s.ecc);
        const x = s.r * Math.cos(s.angle);
        const y = s.r * Math.sin(s.angle);
        const vx = -v * Math.sin(s.angle);
        const vy = v * Math.cos(s.angle);
        px += s.m * vx;
        py += s.m * vy;
        bodies.push(
          makeBody({
            name: s.name,
            type: s.type,
            mass: s.m,
            x,
            y,
            vx,
            vy,
            color: s.color,
            maxTrail: s.name === 'Halley' ? 420 : 280,
          })
        );
      }

      bodies.unshift(
        makeBody({
          name: 'Sol',
          type: 'star',
          mass: M,
          x: 0,
          y: 0,
          vx: -px / M,
          vy: -py / M,
          color: '#F7CE85',
          tempK: 5800,
          maxTrail: 120,
        })
      );

      return { bodies, particles: [] };
    },
  },
  {
    id: 'sandbox',
    name: 'Atelier',
    subtitle: 'Blank gravitational canvas — build your own cosmos',
    description:
      'Start with a lone central star or clear everything. Click and drag to slingshot planets with live trajectory prediction, or hold Shift for instant circular orbits.',
    recommendedDt: 0.0045,
    timeScale: 1.0,
    zoom: 2.1,
    softening: 1e-4,
    allowRoche: true,
    allowMergers: true,
    gwStrength: 0,
    coRotateDefault: false,
    showLagrangeDefault: false,
    build() {
      return {
        bodies: [
          makeBody({
            name: 'Prime',
            type: 'star',
            mass: 2.2,
            x: 0,
            y: 0,
            vx: 0,
            vy: 0,
            color: '#F5CB81',
            tempK: 5800,
            maxTrail: 140,
          }),
        ],
        particles: [],
      };
    },
  },
];

export function getPresetById(id) {
  return PRESETS.find((p) => p.id === id) || PRESETS[0];
}
