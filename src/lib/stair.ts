export const STAIR_GAP = 80;

export const STAIR_PARTS = {
  flightWidth: 1100,
  flightLength: 2700,
  landingDepth: 1200,
};

export type StairInput = {
  width: number;
  depth: number;
  height: number;
  flightWidth?: number;
  flightLength?: number;
  landingDepth?: number;
};

export type StairLayout = {
  flightWidth: number;
  flightLength: number;
  landingDepth: number;
  gap: number;
  overallWidth: number;
  overallDepth: number;
  stepsPerFlight: number;
  totalSteps: number;
  riser: number;
};

export function stairSteps(riseMm: number): { total: number; perFlight: number; riser: number } {
  const rise = Math.max(1, riseMm);
  let total = Math.max(2, Math.round(rise / 150));
  if (total % 2 === 1) {
    const down = Math.max(2, total - 1);
    const up = total + 1;
    const downRiser = rise / down;
    const upRiser = rise / up;
    total = downRiser <= 170 && Math.abs(downRiser - 150) <= Math.abs(upRiser - 150) ? down : up;
  }
  while (rise / total > 170) total += 2;
  return { total, perFlight: total / 2, riser: rise / total };
}

function gapFor(width: number): number {
  if (width - STAIR_GAP >= 600) return STAIR_GAP;
  return Math.max(20, Math.round(width * 0.04));
}

/** Fit a U-stair into the footprint. Old stairs without part fields stay the same size. */
export function stairLayout(input: StairInput): StairLayout {
  const width = Math.max(1, input.width);
  const depth = Math.max(1, input.depth);
  const gap = gapFor(width);
  const storedWidth = input.flightWidth;
  const storedLength = input.flightLength;
  const storedLanding = input.landingDepth;
  const consistent = storedWidth != null && storedLength != null && storedLanding != null
    && Math.abs(storedWidth * 2 + gap - width) <= 40
    && Math.abs(storedLength + storedLanding - depth) <= 40;
  let flightWidth: number;
  let flightLength: number;
  let landingDepth: number;
  if (consistent && storedWidth != null && storedLength != null && storedLanding != null) {
    flightWidth = storedWidth;
    flightLength = storedLength;
    landingDepth = storedLanding;
  } else {
    flightWidth = (width - gap) / 2;
    const ratio = storedLanding != null && storedLength != null && storedLanding + storedLength > 1
      ? storedLanding / (storedLanding + storedLength)
      : STAIR_PARTS.landingDepth / (STAIR_PARTS.landingDepth + STAIR_PARTS.flightLength);
    landingDepth = Math.min(depth * 0.5, Math.max(depth * 0.18, depth * ratio));
    flightLength = depth - landingDepth;
  }
  const steps = stairSteps(input.height);
  return {
    flightWidth,
    flightLength,
    landingDepth,
    gap,
    overallWidth: width,
    overallDepth: depth,
    stepsPerFlight: steps.perFlight,
    totalSteps: steps.total,
    riser: steps.riser,
  };
}

export function buildStairBox(parts: {
  flightWidth: number;
  flightLength: number;
  landingDepth: number;
  height: number;
}): StairInput & { flightWidth: number; flightLength: number; landingDepth: number } {
  const flightWidth = clampPart(parts.flightWidth, 450, 2200);
  const flightLength = clampPart(parts.flightLength, 900, 5500);
  const landingDepth = clampPart(parts.landingDepth, 600, 2400);
  const height = clampPart(parts.height, 800, 4500);
  const width = clampPart(flightWidth * 2 + STAIR_GAP, 700, 5200);
  const depth = clampPart(flightLength + landingDepth, 1400, 9000);
  const laid = stairLayout({
    width,
    depth,
    height,
    flightWidth: width === flightWidth * 2 + STAIR_GAP ? flightWidth : undefined,
    flightLength: depth === flightLength + landingDepth ? flightLength : undefined,
    landingDepth: depth === flightLength + landingDepth ? landingDepth : undefined,
  });
  return {
    width,
    depth,
    height,
    flightWidth: Math.round(laid.flightWidth),
    flightLength: Math.round(laid.flightLength),
    landingDepth: Math.round(laid.landingDepth),
  };
}

function clampPart(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}
