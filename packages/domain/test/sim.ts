/**
 * A simulated bow, to test against sights nobody measured. It is an independent model of the
 * physics (gravity, drag, the eye above the arrow), not the one the product calculates with, and
 * it is only for tests: the domain never imports it.
 *
 * Every random choice comes from a seeded generator, so a failure repeats.
 */
const GRAVITY = 9.81;
const FPS_TO_MS = 0.3048;

/** Mulberry32: a small seeded generator of numbers in [0, 1). */
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (random: () => number, min: number, max: number) => min + (max - min) * random();

/** Standard normal (Box-Muller). */
const gaussian = (random: () => number) =>
  Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());

export type SimulatedBow = {
  /** Arrow speed, m/s. */
  readonly speed: number;
  /** Drag per metre. */
  readonly drag: number;
  /** Peep above the arrow, m. */
  readonly peepHeight: number;
  /** Peep to pin, m. */
  readonly sightRadius: number;
  /** Where the zero of the scale falls, mm. */
  readonly offsetMm: number;
};

export const simulateBow = (
  random: () => number,
  { minFps, maxFps }: { minFps: number; maxFps: number },
): SimulatedBow => ({
  speed: between(random, minFps, maxFps) * FPS_TO_MS,
  drag: between(random, 0.0009, 0.0018),
  peepHeight: between(random, 0.09, 0.13),
  sightRadius: between(random, 0.78, 0.95),
  offsetMm: between(random, 5, 15),
});

/** Drop of an arrow with drag, relative to one without: `(e^2u − 1 − 2u) / 2u²`. */
const dragFactor = (u: number) => (Math.exp(2 * u) - 1 - 2 * u) / (2 * u * u);

/** Where the sight truly goes for a distance, in mm on a scale whose numbers grow downward. */
export function positionMm(bow: SimulatedBow, distanceM: number): number {
  const drop = (GRAVITY / (2 * bow.speed ** 2)) * distanceM ** 2 * dragFactor(bow.drag * distanceM);
  return bow.offsetMm + (bow.sightRadius * 1000 * (bow.peepHeight + drop)) / distanceM;
}

/** What an archer would write down: half a mm of noise on the metal, rounded to the sight's step. */
export function measure(
  bow: SimulatedBow,
  distanceM: number,
  { stepMm, random }: { stepMm: number; random: () => number },
): number {
  const noisy = positionMm(bow, distanceM) + gaussian(random) * 0.5 * bow.sightRadius;
  return Math.round(noisy / stepMm) * stepMm;
}
