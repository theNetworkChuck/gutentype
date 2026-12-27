/** `GET`: which ways to sign in this server can offer besides Google (ISC-124). */
export const signInDoorsPath = "/_/gutentype/sign-in";

export type SignInDoors = {
  /** The server is set up to send mail. */
  readonly email: boolean;
};

/** Whose sign-in emails for today are used up: this address's, this network's or the whole site's (ISC-132). */
export const mailLimits = ["address", "network", "site"] as const;

export type MailLimit = (typeof mailLimits)[number];

const askedFor: Record<MailLimit, string> = {
  address: "to this address",
  network: "from this network",
  site: "on this site",
};

/**
 * What a person past a limit is told: why, when it opens again, and that Google works now where it is set up. The
 * server answers with it and the page knows it again, to add what midnight UTC is on the person's own clock.
 */
export function mailLimitText(
  limit: MailLimit,
  google: boolean,
  localTime: string | null = null,
): string {
  const midnight =
    "midnight UTC" +
    (localTime != null ? `, which is ${localTime} for you` : "");
  return (
    `Too many sign-in emails were asked for ${askedFor[limit]} today. ` +
    `You can ask for one again after ${midnight}.` +
    (google ? " Continue with Google works now." : "")
  );
}
