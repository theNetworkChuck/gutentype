import { test } from "node:test";
import { FakeIntlProvider } from "@keybr/intl";
import { KeyboardProvider } from "@keybr/keyboard";
import { FakeSettingsContext } from "@keybr/settings";
import * as lineStyles from "@keybr/textinput-ui/lib/TextLines.module.less";
import { ViewSwitch } from "@keybr/widget";
import { render, waitFor } from "@testing-library/react";
import { equal, isFalse, isTrue } from "rich-assert";
import { TestScreen } from "./TestScreen.tsx";

/*
 * The lines are cut to the window the test was started in. A window that is made narrower after that breaks them
 * between words; held in one piece they would run out of the screen, with the letters past its edge never seen.
 */
test("the lines of a running test can break when the window gets narrower", async () => {
  const r = render(
    <FakeIntlProvider>
      <FakeSettingsContext>
        <KeyboardProvider>
          <ViewSwitch views={{ test: TestScreen }} />
        </KeyboardProvider>
      </FakeSettingsContext>
    </FakeIntlProvider>,
  );
  const lines = await waitFor(() => {
    const found = [...r.container.querySelectorAll<HTMLElement>("div[dir]")];
    equal(found.length, 5);
    return found;
  });
  for (const { classList } of lines) {
    isTrue(classList.contains(lineStyles.wrap));
    isFalse(classList.contains(lineStyles.nowrap));
  }
  r.unmount();
});
