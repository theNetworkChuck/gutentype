import { BandProvider } from "@gutentype/ink";
import { type ReactNode } from "react";
import { GutentypeBand } from "./Band.tsx";
import { GutentypeFooter } from "./Footer.tsx";
import { GutentypeNav } from "./Nav.tsx";

/** The page every route is drawn in: top bar, band, the page itself, footer. */
export function GutentypeLayout({
  path,
  children,
}: {
  readonly path: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <BandProvider>
      <div className="gt-layout" data-gt="layout">
        <GutentypeNav currentPath={path} />
        <GutentypeBand path={path} />
        <main className="gt-layout__main" data-gt="main">
          {children}
        </main>
        <GutentypeFooter />
      </div>
    </BandProvider>
  );
}
