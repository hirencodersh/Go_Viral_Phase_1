const countFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});

export const formatCount = (value: number): string =>
  countFormatter.format(Number.isFinite(value) ? Math.max(0, value) : 0);
