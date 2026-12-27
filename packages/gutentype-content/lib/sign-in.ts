/** `GET`: which ways to sign in this server can offer besides Google (ISC-124). */
export const signInDoorsPath = "/_/gutentype/sign-in";

export type SignInDoors = {
  /** The server is set up to send mail. */
  readonly email: boolean;
};
