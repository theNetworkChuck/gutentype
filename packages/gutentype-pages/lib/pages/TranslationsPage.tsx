import {
  activePack,
  gutentypeProps,
  Pack,
  translationLabel,
  translationsCopy,
} from "@gutentype/content";
import { BandAside, Heading, PageName, Sym } from "@gutentype/ink";
import { useSettings } from "@keybr/settings";
import { clsx } from "clsx";
import * as styles from "./pages.module.less";

/** `/translations`: every installed pack with its license and source (ISC-28); picking one switches Learn and Read (ISC-27). */
export function TranslationsPage() {
  const { settings, updateSettings } = useSettings();
  const active = activePack(settings);
  const copy = translationsCopy();
  return (
    <div className="gt-wrap gt-main">
      <article className={clsx("gt-stack", styles.page)} data-gt="page">
        <PageName>{copy.title}</PageName>
        <BandAside>
          <p>{copy.intro}</p>
        </BandAside>
        <p className="gt-lead">{copy.intro}</p>
        <ul className={clsx("gt-stack", styles.packs)} aria-label="Packs">
          {copy.packs.map(({ id, license, sourceUrl }) => {
            const pack = Pack.ALL.get(id);
            const inUse = pack === active;
            return (
              <li
                key={id}
                className={clsx(
                  "gt-card",
                  !inUse && "gt-card--plain",
                  styles.pack,
                )}
                data-in-use={inUse}
              >
                <Heading small={true}>{translationLabel(pack)}</Heading>
                <p className={styles.copy}>{license}</p>
                <p className={clsx("gt-hint", styles.source)}>
                  Source: <a href={sourceUrl}>{sourceUrl}</a>
                </p>
                <div className={styles.actions}>
                  {inUse ? (
                    <span className={clsx("gt-tag", styles.inUse)}>
                      <Sym name="tick" /> In use
                    </span>
                  ) : (
                    <button
                      className="gt-btn gt-btn--main"
                      type="button"
                      onClick={() => {
                        updateSettings(settings.set(gutentypeProps.pack, pack));
                      }}
                    >
                      Use the {pack.info.label}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </article>
    </div>
  );
}
