import { GutentypePaths } from "@gutentype/content";
import { BandAside, PageName } from "@gutentype/ink";
import { clsx } from "clsx";
import { Link } from "react-router";
import * as styles from "./pages.module.less";

/** What the browser shows for a Keybr page that is switched off in Gutentype (ISC-50); the server answers 404. */
export function NotFoundPage() {
  return (
    <div className="gt-wrap gt-main">
      <article className={clsx("gt-stack", styles.page)} data-gt="page">
        <PageName>Page not found.</PageName>
        <BandAside>
          <p>That address is not part of Gutentype.</p>
        </BandAside>
        <section className={clsx("gt-card", styles.section)}>
          <p className="gt-lead">The page you are looking for is not here.</p>
          <div className={styles.actions}>
            <Link className="gt-btn gt-btn--main" to={GutentypePaths.learn}>
              Go to typing practice
            </Link>
          </div>
        </section>
      </article>
    </div>
  );
}
