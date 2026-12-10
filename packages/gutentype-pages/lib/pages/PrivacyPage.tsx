import { privacyCopy } from "@gutentype/content";
import { PageName } from "@gutentype/ink";
import * as styles from "./pages.module.less";

/** `/privacy`: what is stored, where, and for how long (ISC-41, ISC-57). */
export function PrivacyPage() {
  return (
    <article className={styles.page} data-gt="page">
      <PageName>{privacyCopy.title}</PageName>
      {privacyCopy.sections.map(({ heading, paragraphs }) => (
        <section key={heading}>
          <h2 className={styles.heading}>{heading}</h2>
          {paragraphs.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </section>
      ))}
    </article>
  );
}
