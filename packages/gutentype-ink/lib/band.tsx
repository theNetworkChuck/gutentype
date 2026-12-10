import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";
import { createPortal } from "react-dom";

/*
 * The dark band under the top bar. The layout draws it with the page's name; a page says the rest by rendering
 * `<BandAside>` anywhere inside itself. Outside the layout (a test, a page on its own) both fall back to plain markup.
 */

type Band = {
  readonly slot: HTMLElement | null;
  readonly setSlot: (slot: HTMLElement | null) => void;
};

const BandContext = createContext<Band | null>(null);

export function BandProvider({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const band = useMemo(() => ({ slot, setSlot }), [slot]);
  return <BandContext value={band}>{children}</BandContext>;
}

/** Where the layout's band shows what the page has to say. */
export function BandSlot(): ReactNode {
  const band = useContext(BandContext);
  return <div ref={band?.setSlot} className="gt-band__aside" />;
}

/** A sentence, a button or a count on the right of the band. */
export function BandAside({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  const band = useContext(BandContext);
  if (band == null) {
    return children;
  }
  return band.slot != null ? createPortal(children, band.slot) : null;
}

/** The page's name as a heading, where no band shows it already. */
export function PageName({
  children,
}: {
  readonly children: ReactNode;
}): ReactNode {
  return useContext(BandContext) == null ? <h1>{children}</h1> : null;
}
