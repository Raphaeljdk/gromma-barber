/** New self-service accounts have no commercial contract until verified activation. */
export function isPendingGrommaContract(features: unknown): boolean {
  return !!features && typeof features === "object" && !Array.isArray(features) &&
    (features as Record<string, unknown>).selfSignupPendingContract === true;
}
