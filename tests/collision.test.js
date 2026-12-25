import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkGrazeRing,
  checkSegmentGraze,
  circleIntersectsCircle,
  circleIntersectsSegment,
  distanceSquared,
  distanceToSegmentSquared,
} from '../src/engine/collision.js';

describe('collision geometry', () => {
  it('distanceSquared computes exact squared Euclidean distance', () => {
    assert.equal(distanceSquared(0, 0, 3, 4), 25);
    assert.equal(distanceSquared(5, 5, 5, 5), 0);
  });

  it('circleIntersectsCircle handles overlap, exact tangent, separation, and zero radius', () => {
    assert.equal(circleIntersectsCircle(0, 0, 10, 15, 0, 10), true);
    assert.equal(circleIntersectsCircle(0, 0, 10, 20, 0, 10), true); // tangent
    assert.equal(circleIntersectsCircle(0, 0, 10, 20.1, 0, 10), false);
    assert.equal(circleIntersectsCircle(5, 5, 0, 5, 5, 0), true);
    assert.equal(circleIntersectsCircle(5, 5, 0, 6, 5, 0), false);
  });

  it('checkGrazeRing distinguishes hit, graze, and miss mutually exclusively', () => {
    // Hit radius 13, graze radius 38, hazard radius 10 => hit <= 23, graze <= 48
    const hit = checkGrazeRing(100, 100, 13, 38, 120, 100, 10);
    assert.deepEqual(hit, { hit: true, grazed: false });

    const grazed = checkGrazeRing(100, 100, 13, 38, 135, 100, 10);
    assert.deepEqual(grazed, { hit: false, grazed: true });

    const miss = checkGrazeRing(100, 100, 13, 38, 150, 100, 10);
    assert.deepEqual(miss, { hit: false, grazed: false });
  });

  it('distanceToSegmentSquared and circleIntersectsSegment handle perpendicular, endpoints, diagonal, and zero-length segments', () => {
    // Perpendicular projection onto horizontal segment (0, 10) -> (100, 10)
    assert.equal(distanceToSegmentSquared(50, 20, 0, 10, 100, 10), 100);
    assert.equal(circleIntersectsSegment(50, 20, 10, 0, 10, 100, 10), true);
    assert.equal(circleIntersectsSegment(50, 20, 9.9, 0, 10, 100, 10), false);

    // Endpoint A clamp
    assert.equal(distanceToSegmentSquared(-3, 14, 0, 10, 100, 10), 25);
    // Endpoint B clamp
    assert.equal(distanceToSegmentSquared(104, 13, 0, 10, 100, 10), 25);

    // Degenerate zero-length segment
    assert.equal(distanceToSegmentSquared(3, 4, 0, 0, 0, 0), 25);
    assert.equal(circleIntersectsSegment(3, 4, 5, 0, 0, 0, 0), true);
    assert.equal(circleIntersectsSegment(3, 4, 4.9, 0, 0, 0, 0), false);

    // Diagonal segment (0,0)->(10,10), point (0,10): closest point is (5,5), distSq = 50
    assert.equal(distanceToSegmentSquared(0, 10, 0, 0, 10, 10), 50);
  });

  it('checkSegmentGraze handles hit, graze, and miss against laser beam', () => {
    // hitRadius 13, grazeRadius 38, beamHalfWidth 10 => hit <= 23, graze <= 48
    assert.deepEqual(
      checkSegmentGraze(100, 120, 13, 38, 0, 100, 390, 100, 10),
      { hit: true, grazed: false }
    );
    assert.deepEqual(
      checkSegmentGraze(100, 135, 13, 38, 0, 100, 390, 100, 10),
      { hit: false, grazed: true }
    );
    assert.deepEqual(
      checkSegmentGraze(100, 155, 13, 38, 0, 100, 390, 100, 10),
      { hit: false, grazed: false }
    );
  });
});
