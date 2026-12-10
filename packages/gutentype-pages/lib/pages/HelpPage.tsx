import { helpCopy } from "@gutentype/content";
import { BandAside, Heading, PageName } from "@gutentype/ink";
import { clsx } from "clsx";
import * as styles from "./pages.module.less";

/** `/help`: how Learn and Read work, in place of Keybr's help. */
export function HelpPage() {
  return (
    <div className="gt-wrap gt-main">
      <article className={clsx("gt-stack", styles.page)} data-gt="page">
        <PageName>{helpCopy.title}</PageName>
        <BandAside>
          <p>How Learn, Read, and the Typing Test work.</p>
        </BandAside>
        {helpCopy.sections.map(({ heading, paragraphs }) => (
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
