import { donateCopy } from "@gutentype/content";
import { BandAside, PageName } from "@gutentype/ink";
import { clsx } from "clsx";
import * as styles from "./pages.module.less";

/**
 * `/donate`: only what is true today. The line about where money beyond the server goes waits until the receiving
 * entity and the deductibility line are confirmed (ISC-31, ISC-54, ISC-62); there is no button until a processor
 * is picked (ISC-60).
 */
export function DonatePage() {
  const [lead, ...rest] = donateCopy.paragraphs;
  return (
    <div className="gt-wrap gt-main">
      <article className={clsx("gt-stack", styles.page)} data-gt="page">
        <PageName>{donateCopy.title}</PageName>
        <BandAside>
          <p>{lead}</p>
        </BandAside>
        <section className={clsx("gt-card", styles.section)}>
          <p className="gt-lead">{lead}</p>
          {rest.map((text) => (
            <p key={text} className="gt-notice">
              {text}
            </p>
          ))}
        </section>
      </article>
    </div>
  );
}
