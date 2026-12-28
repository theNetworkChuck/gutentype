import { daysAgreement, daysStore } from "@gutentype/challenge";
import { BandAside, PageName } from "@gutentype/ink";
import { syncReadProgress } from "@gutentype/read";
import { usePageData } from "@keybr/pages-shared";
import { clsx } from "clsx";
import { useEffect } from "react";
import * as styles from "./account.module.less";
import { SignedIn } from "./SignedIn.tsx";
import {
  type AccountService,
  clearAfterSignOut,
  deleteAccountRequest,
  getEmailDoor,
  postSignInBody,
} from "./signin.ts";
import { SignInForm } from "./SignInForm.tsx";

/** The form opens both doors only after its sentence, which names days and minutes, is accepted (ISC-131). */
export const accountService: AccountService = {
  emailDoor: getEmailDoor,
  registerEmail: async (body) => {
    await postSignInBody(body);
    daysAgreement.onForm({ email: body.email });
  },
  goTo: (url) => {
    if (url.startsWith("/auth/oauth-init/")) daysAgreement.onForm("google");
    window.location.assign(url);
  },
  deleteAccount: deleteAccountRequest,
  confirm: (message) => window.confirm(message),
  syncReadProgress,
  days: daysStore,
  forgetDays: daysAgreement.forget,
  signedOut: () => clearAfterSignOut(),
};

/** `/account`, in place of Keybr's account page and its checkout (ISC-45). */
export function AccountView({
  service = accountService,
  thisYear = new Date().getFullYear(),
}: {
  readonly service?: AccountService;
  readonly thisYear?: number;
}) {
  const { user } = usePageData();
  const guest = user == null;
  useEffect(() => {
    if (guest) void service.signedOut();
  }, [guest, service]);
  return (
    <div className="gt-wrap gt-main">
      <article className={clsx("gt-stack", styles.page)} data-gt="page">
        <PageName>Account</PageName>
        <BandAside>
          <p>
            {user != null
              ? "Manage your account and synced progress."
              : "Carry your progress to your other devices."}
          </p>
        </BandAside>
        {user != null ? (
          <SignedIn user={user} service={service} />
        ) : (
          <>
            <p className="gt-lead">
              You do not need an account to type. Signing in only carries your
              progress to your other devices.
            </p>
            <SignInForm service={service} thisYear={thisYear} />
          </>
        )}
      </article>
    </div>
  );
}

export function GutentypeAccountPage() {
  return <AccountView />;
}
