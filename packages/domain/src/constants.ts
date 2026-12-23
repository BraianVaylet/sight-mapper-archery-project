export const CALC_MIN_MARKS_INTERPOLATE = 2;
export const CALC_MIN_MARKS_EXTRAPOLATE = 3;
export const CALC_MIN_MARKS_DOCTOR = 5;
/** Beyond this fraction of the measured range an extrapolation is flagged low confidence. */
export const EXTRAPOLATION_WARN_RATIO = 0.25;
/**
 * Measurement tolerance of the Doctor: a leave-one-out residual under this many mm (or under one
 * quantum, whichever is larger) is not an error. Calibrated on two real sets (SIGHT-MATH §8.3).
 */
export const DOCTOR_MIN_ABS_MM = 4;
/**
 * The base tolerance an archer may set instead of `DOCTOR_MIN_ABS_MM` (RN-CAL-06, ADR-013): from
 * 1 mm (below it the threshold sits inside the repeatability of a measured mark) to 10 mm (one
 * unit of a cm scale), in steps of 0.5.
 */
export const DOCTOR_TOLERANCE_MIN_MM = 1;
export const DOCTOR_TOLERANCE_MAX_MM = 10;
export const DOCTOR_TOLERANCE_STEP_MM = 0.5;
/** Endpoints are predicted by extrapolation, so they get more tolerance. */
export const DOCTOR_ENDPOINT_FACTOR = 2.5;
/**
 * The eye sits above the arrow, so up to some distance `d0` the sight goes up with distance, not
 * down (SIGHT-MATH §7). Two correct marks `a < b` can read the wrong way while `a·b < d0²`. `d0`
 * was 17 m at most over 3000 simulated bows of 150 to 350 fps: 20 leaves room for measuring noise.
 */
export const DOCTOR_PARALLAX_M = 20;
/** Marks nearer than this stay out of the leave-one-out: no parabola follows the turn there. */
export const DOCTOR_NEAR_M = 15;
/**
 * Two equal readings are an error only from this gap on: closer together, with a fast bow the step
 * of the sight can explain them. 9 m, so that ten yards (9.144 m) count. The cost: a reading copied
 * from a mark 5 m away goes unnoticed here (SIGHT-MATH §7).
 */
export const DOCTOR_TIE_MIN_GAP_M = 9;
export const MAX_DISTANCE_M = 300;

/** A grid row within 1 mm of a measured mark is that mark (SIGHT-MATH §9). */
export const MEASURED_SNAP_M = 0.001;
/** Upper bound on grid rows, so a bad step cannot allocate unbounded memory. */
export const MAX_GRID_ROWS = 10_000;

/** Below this spacing a tick level is not drawn: an unreadable ruler is worse (SIGHT-MATH §10). */
export const RULER_MIN_TICK_GAP_PX = 4;
/** Upper bound on ticks per ruler, so a huge span cannot allocate unbounded memory. */
export const MAX_RULER_TICKS = 10_000;
