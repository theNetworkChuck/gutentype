import { privacyCopy } from "@gutentype/content";
import { BandAside, Heading, PageName } from "@gutentype/ink";
import { clsx } from "clsx";
import * as styles from "./pages.module.less";

/** `/privacy`: what is stored, where, and for how long (ISC-41, ISC-57). */
export function PrivacyPage() {
  return (
    <div className="gt-wrap gt-main">
      <article className={clsx("gt-stack", styles.page)} data-gt="page">
        <PageName>{privacyCopy.title}</PageName>
        <BandAside>
          <p>What is stored, where, and for how long.</p>
        </BandAside>
        {privacyCopy.sections.map(({ heading, paragraphs }) => (
          <section
            key={heading}
            className={clsx("gt-card gt-card--plain", styles.section)}
          >
            <Heading small={true}>{heading}</Heading>
            {paragraphs.map((text) => (
              <p key={text} className={styles.copy}>
                {text}
              </p>
            ))}
          </section>
        ))}
      </article>
    </div>
  );
}
