export function hasExceededRowLimit(rowCounts: readonly number[], maxRows: number): boolean {
  return rowCounts.some((count) => count > maxRows);
}
