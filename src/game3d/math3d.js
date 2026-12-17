/**
 * Zero-dependency 3D Vector, Unit Quaternion, and 4x4 Column-Major Matrix math
 * for 6-DOF gimbal-lock-free flight dynamics and WebGL2 rendering.
 */

export const v3 = {
  create(x = 0, y = 0, z = 0) {
    return { x, y, z };
  },
  clone(a) {
    return { x: a.x, y: a.y, z: a.z };
  },
  add(a, b) {
    return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
  },
  sub(a, b) {
    return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
  },
  scale(a, s) {
    return { x: a.x * s, y: a.y * s, z: a.z * s };
  },
  dot(a, b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
  },
  cross(a, b) {
    return {
      x: a.y * b.z - a.z * b.y,
      y: a.z * b.x - a.x * b.z,
      z: a.x * b.y - a.y * b.x,
    };
  },
  lenSq(a) {
    return a.x * a.x + a.y * a.y + a.z * a.z;
  },
  len(a) {
    return Math.hypot(a.x, a.y, a.z);
  },
  dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  },
  norm(a) {
    const l = Math.hypot(a.x, a.y, a.z);
    return l > 1e-12 ? { x: a.x / l, y: a.y / l, z: a.z / l } : { x: 0, y: 0, z: -1 };
  },
  lerp(a, b, t) {
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
    };
  },
};

export const quat = {
  identity() {
    return { x: 0, y: 0, z: 0, w: 1 };
  },
  normalize(q) {
    const l = Math.hypot(q.x, q.y, q.z, q.w);
    return l > 1e-12
      ? { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l }
      : { x: 0, y: 0, z: 0, w: 1 };
  },
  mul(a, b) {
    return {
      x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
      y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
      z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
      w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    };
  },
  fromAxisAngle(ax, ay, az, rad) {
    const l = Math.hypot(ax, ay, az);
    if (l < 1e-12) return { x: 0, y: 0, z: 0, w: 1 };
    const half = rad * 0.5;
    const s = Math.sin(half) / l;
    return { x: ax * s, y: ay * s, z: az * s, w: Math.cos(half) };
  },
  /**
   * Integrate unit quaternion q by body-frame angular velocity omega = (wx, wy, wz) over dt:
   *   dq/dt = 0.5 * q * (wx, wy, wz, 0)
   */
  integrateBodyOmega(q, omega, dt) {
    const mag = Math.hypot(omega.x, omega.y, omega.z);
    if (mag < 1e-10) return quat.normalize(q);
    const dq = quat.fromAxisAngle(omega.x / mag, omega.y / mag, omega.z / mag, mag * dt);
    return quat.normalize(quat.mul(q, dq));
  },
  /**
   * Rotate vector v by unit quaternion q.
   */
  rotateVec(q, v) {
    const tx = 2 * (q.y * v.z - q.z * v.y);
    const ty = 2 * (q.z * v.x - q.x * v.z);
    const tz = 2 * (q.x * v.y - q.y * v.x);
    return {
      x: v.x + q.w * tx + (q.y * tz - q.z * ty),
      y: v.y + q.w * ty + (q.z * tx - q.x * tz),
      z: v.z + q.w * tz + (q.x * ty - q.y * tx),
    };
  },
  /**
   * Extract right (+X), up (+Y), and forward (-Z) world-space basis vectors from q.
   */
  basis(q) {
    const { x, y, z, w } = q;
    const xx = x * x, yy = y * y, zz = z * z;
    const xy = x * y, xz = x * z, yz = y * z;
    const wx = w * x, wy = w * y, wz = w * z;

    const right = {
      x: 1 - 2 * (yy + zz),
      y: 2 * (xy + wz),
      z: 2 * (xz - wy),
    };
    const up = {
      x: 2 * (xy - wz),
      y: 1 - 2 * (xx + zz),
      z: 2 * (yz + wx),
    };
    // Forward is body -Z
    const forward = {
      x: -(2 * (xz + wy)),
      y: -(2 * (yz - wx)),
      z: -(1 - 2 * (xx + yy)),
    };
    return { right, up, forward };
  },
  /**
   * Construct orientation quaternion facing `forwardDir` with approximate dorsal `upHint`.
   */
  lookRotation(forwardDir, upHint = { x: 0, y: 1, z: 0 }) {
    const f = v3.norm(forwardDir);
    const zAxis = v3.scale(f, -1); // body +Z points backward
    let xAxis = v3.cross(upHint, zAxis);
    if (v3.lenSq(xAxis) < 1e-8) {
      xAxis = v3.cross({ x: 0, y: 0, z: 1 }, zAxis);
    }
    xAxis = v3.norm(xAxis);
    const yAxis = v3.cross(zAxis, xAxis);

    const m00 = xAxis.x, m01 = yAxis.x, m02 = zAxis.x;
    const m10 = xAxis.y, m11 = yAxis.y, m12 = zAxis.y;
    const m20 = xAxis.z, m21 = yAxis.z, m22 = zAxis.z;
    const tr = m00 + m11 + m22;
    let q;
    if (tr > 0) {
      const s = Math.sqrt(tr + 1.0) * 2;
      q = { w: 0.25 * s, x: (m21 - m12) / s, y: (m02 - m20) / s, z: (m10 - m01) / s };
    } else if (m00 > m11 && m00 > m22) {
      const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
      q = { w: (m21 - m12) / s, x: 0.25 * s, y: (m01 + m10) / s, z: (m02 + m20) / s };
    } else if (m11 > m22) {
      const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
      q = { w: (m02 - m20) / s, x: (m01 + m10) / s, y: 0.25 * s, z: (m12 + m21) / s };
    } else {
      const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
      q = { w: (m10 - m01) / s, x: (m02 + m20) / s, y: (m12 + m21) / s, z: 0.25 * s };
    }
    return quat.normalize(q);
  },
  slerp(a, b, t) {
    let bx = b.x, by = b.y, bz = b.z, bw = b.w;
    let dot = a.x * bx + a.y * by + a.z * bz + a.w * bw;
    if (dot < 0) {
      dot = -dot;
      bx = -bx; by = -by; bz = -bz; bw = -bw;
    }
    if (dot > 0.9995) {
      return quat.normalize({
        x: a.x + (bx - a.x) * t,
        y: a.y + (by - a.y) * t,
        z: a.z + (bz - a.z) * t,
        w: a.w + (bw - a.w) * t,
      });
    }
    const theta0 = Math.acos(Math.max(-1, Math.min(1, dot)));
    const sin0 = Math.sin(theta0);
    const s0 = Math.sin((1 - t) * theta0) / sin0;
    const s1 = Math.sin(t * theta0) / sin0;
    return {
      x: a.x * s0 + bx * s1,
      y: a.y * s0 + by * s1,
      z: a.z * s0 + bz * s1,
      w: a.w * s0 + bw * s1,
    };
  },
};

export const mat4 = {
  identity() {
    const m = new Float32Array(16);
    m[0] = m[5] = m[10] = m[15] = 1;
    return m;
  },
  perspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad * 0.5);
    const nf = 1 / (near - far);
    const m = new Float32Array(16);
    m[0] = f / aspect;
    m[5] = f;
    m[10] = (far + near) * nf;
    m[11] = -1;
    m[14] = 2 * far * near * nf;
    return m;
  },
  lookAt(eye, target, up) {
    const z = v3.norm(v3.sub(eye, target));
    const x = v3.norm(v3.cross(up, z));
    const y = v3.cross(z, x);
    const m = new Float32Array(16);
    m[0] = x.x; m[4] = x.y; m[8] = x.z; m[12] = -v3.dot(x, eye);
    m[1] = y.x; m[5] = y.y; m[9] = y.z; m[13] = -v3.dot(y, eye);
    m[2] = z.x; m[6] = z.y; m[10] = z.z; m[14] = -v3.dot(z, eye);
    m[15] = 1;
    return m;
  },
  fromTRS(pos, q, scale = { x: 1, y: 1, z: 1 }) {
    const { x, y, z, w } = q;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    const sx = typeof scale === 'number' ? scale : scale.x;
    const sy = typeof scale === 'number' ? scale : scale.y;
    const sz = typeof scale === 'number' ? scale : scale.z;

    const m = new Float32Array(16);
    m[0] = (1 - (yy + zz)) * sx;
    m[1] = (xy + wz) * sx;
    m[2] = (xz - wy) * sx;
    m[3] = 0;
    m[4] = (xy - wz) * sy;
    m[5] = (1 - (xx + zz)) * sy;
    m[6] = (yz + wx) * sy;
    m[7] = 0;
    m[8] = (xz + wy) * sz;
    m[9] = (yz - wx) * sz;
    m[10] = (1 - (xx + yy)) * sz;
    m[11] = 0;
    m[12] = pos.x;
    m[13] = pos.y;
    m[14] = pos.z;
    m[15] = 1;
    return m;
  },
  mul(a, b) {
    const out = new Float32Array(16);
    for (let col = 0; col < 4; col++) {
      const b0 = b[col * 4], b1 = b[col * 4 + 1], b2 = b[col * 4 + 2], b3 = b[col * 4 + 3];
      out[col * 4]     = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  },
  /**
   * Project world 3D point into normalized screen coordinates (sx, sy in pixels) and depth z.
   */
  project(vp, p, width, height) {
    const cx = vp[0] * p.x + vp[4] * p.y + vp[8] * p.z + vp[12];
    const cy = vp[1] * p.x + vp[5] * p.y + vp[9] * p.z + vp[13];
    const cz = vp[2] * p.x + vp[6] * p.y + vp[10] * p.z + vp[14];
    const cw = vp[3] * p.x + vp[7] * p.y + vp[11] * p.z + vp[15];
    const visible = cw > 0.01;
    const invW = Math.abs(cw) > 1e-6 ? 1 / cw : 1;
    const ndcX = cx * invW;
    const ndcY = cy * invW;
    return {
      x: (ndcX * 0.5 + 0.5) * width,
      y: (0.5 - ndcY * 0.5) * height,
      ndcX,
      ndcY,
      ndcZ: cz * invW,
      w: cw,
      visible: visible && Math.abs(ndcX) <= 1.05 && Math.abs(ndcY) <= 1.05,
      inFront: visible,
    };
  },
};
