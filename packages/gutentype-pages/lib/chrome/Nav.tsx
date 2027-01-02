import { GutentypePaths } from "@gutentype/content";
import { SkinSwitch } from "@gutentype/ink";
import { type PageInfo, Pages, usePageData } from "@keybr/pages-shared";
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useIntl } from "react-intl";
import { Link, NavLink, useLocation } from "react-router";
import { useActivePack } from "../pack.ts";

/**
 * The top bar on every page, in place of Keybr's NavMenu: the wordmark, the pages that stay, the translation being
 * typed, the Night and Kraft switch, and the account link. Multiplayer and high scores are switched off and never
 * linked (ISC-50). Under 980 pixels, and wherever else they do not fit, the links, the switch and the account fold into
 * one Menu (ISC-88).
 */
export function GutentypeNav({
  currentPath: _currentPath,
}: {
  readonly currentPath: string;
}) {
  const { key } = useLocation();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(key);
  if (at !== key) {
    // Going anywhere closes the menu, and coming back does not open it again.
    setAt(key);
    setOpen(false);
  }
  const mastRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const pack = useActivePack();
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useFold(mastRef, close);
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    // Back on this site from another, the browser may show the page as it was left, with the menu open.
    const onPageShow = () => {
      setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [open]);
  return (
    <header ref={mastRef} className="gt-mast" data-gt="nav">
      <div className="gt-mast__in">
        <button
          ref={buttonRef}
          type="button"
          className="gt-menu-btn"
          aria-expanded={open}
          aria-controls="gt-drawer"
          onClick={() => {
            setOpen(!open);
          }}
        >
          <i aria-hidden="true" />
          Menu
        </button>
        <Link
          className="gt-wordmark"
          to={GutentypePaths.home}
          aria-label="Gutentype by NetworkChuck"
          onClick={close}
        >
          <span className="gt-brand">
            <span className="gt-brand__big">Gutentype</span>
            <span className="gt-brand__small">by NetworkChuck</span>
          </span>
        </Link>
        <nav className="gt-nav" aria-label="Pages">
          <PageLinks />
        </nav>
        <div className="gt-mast__right">
          <Link
            className="gt-chipbtn"
            to={GutentypePaths.translations}
            title="The translation you are typing"
          >
            {pack.info.short}
          </Link>
          <SkinSwitch />
          <AccountLink className="gt-btn" />
        </div>
      </div>
      {open && (
        <div id="gt-drawer" className="gt-drawer">
          <nav aria-label="Menu">
            <PageLinks onClick={close} />
            <AccountLink onClick={close} />
          </nav>
          <div className="gt-row">
            <span className="gt-label">Translation</span>
            <Link
              className="gt-chipbtn"
              to={GutentypePaths.translations}
              title="The translation you are typing"
              onClick={close}
            >
              {pack.info.short}
            </Link>
          </div>
          <div className="gt-row">
            <span className="gt-label">Skin</span>
            <SkinSwitch />
          </div>
        </div>
      )}
    </header>
  );
}

/**
 * Folds the bar into the Menu wherever its links do not fit. How long they are depends on the language, on the fonts and
 * on the account's name, so no window's width says it for all. `onOpenBar` is called when the bar shows its links.
 */
function useFold(
  mastRef: RefObject<HTMLElement | null>,
  onOpenBar: () => void,
): void {
  const { locale } = useIntl();
  const { publicUser } = usePageData();
  const pack = useActivePack();
  useLayoutEffect(() => {
    const mast = mastRef.current!;
    const nav = mast.querySelector(".gt-nav")!;
    const button = mast.querySelector(".gt-menu-btn")!;
    const fold = () => {
      mast.removeAttribute("data-fold"); // Only an open bar can be measured.
      mast.toggleAttribute("data-fold", nav.scrollWidth > nav.clientWidth);
      // The styles fold it on a narrow screen too, without the attribute. Only a folded bar shows the button.
      if (getComputedStyle(button).display === "none") {
        onOpenBar();
      }
    };
    fold();
    const observer = new ResizeObserver(fold);
    observer.observe(mast);
    document.fonts?.addEventListener("loadingdone", fold);
    return () => {
      observer.disconnect();
      document.fonts?.removeEventListener("loadingdone", fold);
    };
  }, [mastRef, onOpenBar, locale, publicUser.name, pack]);
}

function PageLinks({ onClick }: { readonly onClick?: () => void }): ReactNode {
  return (
    <>
      <NavLink to={GutentypePaths.read} onClick={onClick}>
        Read
      </NavLink>
      <NavLink to={GutentypePaths.learn} onClick={onClick}>
        Learn
      </NavLink>
      <NavLink to={GutentypePaths.year} onClick={onClick}>
        Bible in a Year
      </NavLink>
      <NavLink to={GutentypePaths.leaderboard} onClick={onClick}>
        Leaderboard
      </NavLink>
      <KeybrLink page={Pages.typingTest} onClick={onClick} />
      <KeybrLink page={Pages.layouts} onClick={onClick} />
      <KeybrLink page={Pages.profile} onClick={onClick} />
      <KeybrLink page={Pages.help} onClick={onClick} />
    </>
  );
}

function KeybrLink({
  page,
  onClick,
}: {
  readonly page: PageInfo;
  readonly onClick?: () => void;
}): ReactNode {
  const { formatMessage } = useIntl();
  return (
    <NavLink to={page.path} onClick={onClick}>
      {formatMessage(page.link.label)}
    </NavLink>
  );
}

function AccountLink({
  className,
  onClick,
}: {
  readonly className?: string;
  readonly onClick?: () => void;
}): ReactNode {
  const { publicUser } = usePageData();
  const name = publicUser.id != null ? publicUser.name : "Sign in";
  return (
    <NavLink
      className={className}
      to={GutentypePaths.account}
      title={name}
      onClick={onClick}
    >
      {name}
    </NavLink>
  );
}
