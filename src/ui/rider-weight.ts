const kgPerPound = 0.45359237;

export function kilograms(weight: number, imperial: boolean): number {
  return imperial ? weight * kgPerPound : weight;
}

export function displayWeight(massKg: number | undefined, imperial: boolean): string {
  if (massKg === undefined || !Number.isFinite(massKg)) return '';
  const weight = imperial ? massKg / kgPerPound : massKg;
  return String(Number(weight.toFixed(2)) || weight);
}
