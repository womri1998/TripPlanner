export const estimateTransitMinutes = (fromIndex: number, toIndex: number, mode: string): number => {
  const base = Math.abs(toIndex - fromIndex) * 10 + 10;
  if (mode === "walking") return base + 8;
  if (mode === "car") return base - 2;
  return base;
};
