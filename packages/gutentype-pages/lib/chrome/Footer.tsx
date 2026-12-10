import { footerLinks, translationLabel } from "@gutentype/content";
import { Link } from "react-router";
import { useActivePack } from "../pack.ts";

/** The footer on every page: the active translation's label (ISC-66), then Source, Privacy, Translations, Donate (ISC-32). */
export function GutentypeFooter() {
  const pack = useActivePack();
  return (
    <footer className="gt-foot" data-gt="footer">
      <div className="gt-wrap">
        <span className="gt-label" data-gt="translation">
          {translationLabel(pack)}
        </span>
        <ul>
          {footerLinks().map(({ label, href }) => (
            <li key={label}>
              {href.startsWith("/") ? (
                <Link to={href}>{label}</Link>
              ) : (
                <a href={href} rel="noopener">
                  {label}
                </a>
              )}
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
