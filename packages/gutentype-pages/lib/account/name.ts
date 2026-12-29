import { accountHeader } from "@gutentype/content";
import { namePath, scorePath } from "@gutentype/engine";

/** The person's leaderboard name, null without one, and whether their score has a place yet. */
export type Listing = {
  readonly name: string | null;
  readonly ranked: boolean;
};

/** "refused": this page's account is no longer the one signed in. Null: the server did not answer. */
type Failure = "refused" | null;

/** The leaderboard name (ISC-164, ISC-165). It is only ever what the person types (ISC-166). */
export type NameService = {
  readonly get: (userId: string) => Promise<Listing | Failure>;
  /** `reason` is the server's own plain sentence for a name it does not take. */
  readonly put: (
    userId: string,
    name: string,
  ) => Promise<
    { readonly name: string } | { readonly reason: string } | Failure
  >;
  readonly remove: (userId: string) => Promise<"removed" | Failure>;
};

const answerMs = 15_000;

/** The answer's status and JSON body, for the two statuses that have one worth reading. */
async function ask(
  userId: string,
  path: string,
  method: "GET" | "PUT" | "DELETE",
  body?: unknown,
): Promise<{ status: 200 | 400; body: Record<string, unknown> } | Failure> {
  const abort = new AbortController();
  const timer = setTimeout(() => {
    abort.abort();
  }, answerMs);
  try {
    const response = await fetch(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      signal: abort.signal,
      headers: {
        accept: "application/json",
        [accountHeader]: userId,
        ...(body != null && { "content-type": "application/json" }),
      },
      body: body != null ? JSON.stringify(body) : undefined,
    });
    const { status } = response;
    if (status === 403 || status === 409) return "refused";
    if (status !== 200 && status !== 400) return null;
    const answer: unknown = await response.json();
    return answer != null && typeof answer === "object"
      ? { status, body: answer as Record<string, unknown> }
      : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const nameService: NameService = {
  get: async (userId) => {
    const answer = await ask(userId, scorePath, "GET");
    if (answer == null || answer === "refused") return answer;
    const { name, place } = answer.body;
    if (answer.status !== 200 || (name != null && typeof name !== "string")) {
      return null;
    }
    return { name: name ?? null, ranked: typeof place === "number" };
  },
  put: async (userId, name) => {
    const answer = await ask(userId, namePath, "PUT", { name });
    if (answer == null || answer === "refused") return answer;
    const { status, body } = answer;
    if (status === 200) {
      return typeof body.name === "string" ? { name: body.name } : null;
    }
    return typeof body.reason === "string" && body.reason !== ""
      ? { reason: body.reason }
      : null;
  },
  remove: async (userId) => {
    const answer = await ask(userId, namePath, "DELETE");
    if (answer == null || answer === "refused") return answer;
    return answer.status === 200 ? "removed" : null;
  },
};
