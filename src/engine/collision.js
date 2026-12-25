/**
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {number}
 */
export function distanceSquared(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

/**
 * @param {number} ax
 * @param {number} ay
 * @param {number} ar
 * @param {number} bx
 * @param {number} by
 * @param {number} br
 * @returns {boolean}
 */
export function circleIntersectsCircle(ax, ay, ar, bx, by, br) {
  const sumR = ar + br;
  return distanceSquared(ax, ay, bx, by) <= sumR * sumR;
}

/**
 * Checks whether circle (hx, hy, hr) hits player hitRadius or enters grazeRadius.
 * hit and grazed are mutually exclusive.
 * @param {number} px
 * @param {number} py
 * @param {number} hitRadius
 * @param {number} grazeRadius
 * @param {number} hx
 * @param {number} hy
 * @param {number} hr
 * @returns {{ hit: boolean, grazed: boolean }}
 */
export function checkGrazeRing(px, py, hitRadius, grazeRadius, hx, hy, hr) {
  const distSq = distanceSquared(px, py, hx, hy);
  const hitSum = hitRadius + hr;
  if (distSq <= hitSum * hitSum) {
    return { hit: true, grazed: false };
  }
  const grazeSum = grazeRadius + hr;
  return {
    hit: false,
    grazed: distSq <= grazeSum * grazeSum,
  };
}

/**
 * Squared distance from point (px, py) to line segment (x1, y1)-(x2, y2).
 * Handles degenerate zero-length segments cleanly.
 * @param {number} px
 * @param {number} py
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @returns {number}
 */
export function distanceToSegmentSquared(px, py, x1, y1, x2, y2) {
  const segDx = x2 - x1;
  const segDy = y2 - y1;
  const lenSq = segDx * segDx + segDy * segDy;
  if (lenSq === 0) {
    return distanceSquared(px, py, x1, y1);
  }
  const rawT = ((px - x1) * segDx + (py - y1) * segDy) / lenSq;
  const t = Math.max(0, Math.min(1, rawT));
  const projX = x1 + t * segDx;
  const projY = y1 + t * segDy;
  return distanceSquared(px, py, projX, projY);
}

/**
 * @param {number} px
 * @param {number} py
 * @param {number} radius
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @returns {boolean}
 */
export function circleIntersectsSegment(px, py, radius, x1, y1, x2, y2) {
  return distanceToSegmentSquared(px, py, x1, y1, x2, y2) <= radius * radius;
}

/**
 * Checks hit vs graze against a line segment beam with half-width.
 * @param {number} px
 * @param {number} py
 * @param {number} hitRadius
 * @param {number} grazeRadius
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @param {number} beamHalfWidth
 * @returns {{ hit: boolean, grazed: boolean }}
 */
export function checkSegmentGraze(
  px,
  py,
  hitRadius,
  grazeRadius,
  x1,
  y1,
  x2,
  y2,
  beamHalfWidth
) {
  const distSq = distanceToSegmentSquared(px, py, x1, y1, x2, y2);
  const hitSum = hitRadius + beamHalfWidth;
  if (distSq <= hitSum * hitSum) {
    return { hit: true, grazed: false };
  }
  const grazeSum = grazeRadius + beamHalfWidth;
  return {
    hit: false,
    grazed: distSq <= grazeSum * grazeSum,
  };
}
