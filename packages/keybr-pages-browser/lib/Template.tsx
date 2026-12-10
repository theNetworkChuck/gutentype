import { GutentypeLayout } from "@gutentype/pages";
import { PortalContainer, Toaster } from "@keybr/widget";
import { type ReactNode } from "react";

// Gutentype: one layout for everyone (no ad slots, no premium variant), and no theme menu: the look is the top bar's
// Night and Kraft switch, so Keybr's theme designer never reaches the bundle (ISC-95).
export function Template({
  path,
  children,
}: {
  readonly path: string;
  readonly children: ReactNode;
}) {
  return (
    <>
      <GutentypeLayout path={path}>
        {children}
        <PortalContainer />
        <Toaster />
      </GutentypeLayout>
      <EnvName />
    </>
  );
}

function EnvName() {
  return process.env.NODE_ENV === "production" ? null : (
    <div
      style={{
        position: "fixed",
        zIndex: "1",
        insetInlineEnd: "0px",
        insetBlockEnd: "0px",
        padding: "5px",
        margin: "5px",
        border: "1px solid red",
        color: "red",
      }}
    >
      {`process.env.NODE_ENV=${process.env.NODE_ENV}`}
    </div>
  );
}
