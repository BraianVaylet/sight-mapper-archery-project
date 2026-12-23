export * from './constants.js';
export * from './convert/constants.js';
export { parseDecimal, parseImperial } from './convert/parse.js';
export { fromCanonical, roundDistanceM, tidy, toCanonical } from './convert/quantity.js';
export type { Quantity, UnitOf } from './convert/quantity.js';
export { decimalsForQuantum, formatDecimal, roundToQuantum } from './convert/quantum.js';
export type { DecimalSeparator } from './convert/quantum.js';
export {
  formatReading,
  hasPhysicalScale,
  mmToReading,
  readingToMm,
  roundReading,
  scaleBoundsMm,
  unitSizeFromLength,
  unitSizeMm,
  windageAxisScale,
} from './convert/scale.js';
export type { ScaleUnit, SightScale, WindageScale } from './convert/scale.js';
export * from './errors.js';
export { calculateGrid, gridDistances, queryDistance } from './model/grid.js';
export type { DistanceRow, GridRequest, ScaleBoundsMm } from './model/grid.js';
export { createMarkModel } from './model/mark-model.js';
export { fitParabola } from './model/parabola.js';
export type { Parabola } from './model/parabola.js';
export { createPchip } from './model/pchip.js';
export { preprocess } from './model/preprocess.js';
export type { CalcResult, CalcSuccess, MarkKind, MarkModel, MarkPoint } from './model/types.js';
export { buildRuler, placeMarks, positionOf } from './ruler/ruler.js';
export type {
  PlacedMark,
  RulerMarkInput,
  RulerRequest,
  RulerScale,
  RulerTick,
  TickLevel,
} from './ruler/ruler.js';
export { countsForDoctor, diagnose } from './doctor/doctor.js';
export type {
  DoctorLevel,
  DoctorMark,
  DoctorOptions,
  DoctorReport,
  DoctorStatus,
} from './doctor/doctor.js';
