/** Stub for 4e (ISC-162): place by best score, including accounts without a public name. */
export async function rankFor(_userId: number): Promise<{
  readonly place: number | null;
  readonly ranked: number;
}> {
  return { place: null, ranked: 0 };
}
