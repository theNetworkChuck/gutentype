import { Dir } from "@keybr/intl";
import { names } from "@keybr/lesson-ui";
import * as styles from "@keybr/page-practice/lib/practice/Controls.module.less";
import { views } from "@keybr/page-practice/lib/views.tsx";
import { useSettings } from "@keybr/settings";
import { useTheme } from "@keybr/themes";
import { Button, Icon, IconButton, useView } from "@keybr/widget";
import {
  mdiArrowCollapseAll,
  mdiArrowExpandAll,
  mdiAspectRatio,
  mdiCog,
  mdiHelpCircleOutline,
  mdiRedo,
  mdiUndo,
} from "@mdi/js";
import { memo, type ReactNode } from "react";
import { useIntl } from "react-intl";

/*
 * Swapped in for Keybr's page-practice/lib/practice/Controls.tsx: the same row, plus the full-screen button that used to
 * sit in the theme menu.
 */
export const Controls = memo(function Controls({
  onChangeView,
  onResetLesson,
  onSkipLesson,
  onHelp,
}: {
  readonly onChangeView: () => void;
  readonly onResetLesson: () => void;
  readonly onSkipLesson: () => void;
  readonly onHelp: () => void;
}): ReactNode {
  const { formatMessage } = useIntl();
  const { settings } = useSettings();
  const { setView } = useView(views);
  return (
    <div id={names.controls} className={styles.controls}>
      <IconButton
        icon={<Icon shape={mdiHelpCircleOutline} />}
        title={formatMessage({
          id: "practice.widget.showTour.description",
          defaultMessage: "Show a guided tour with help slides.",
        })}
        onClick={onHelp}
      />
      <Dir swap="icon">
        <IconButton
          icon={<Icon shape={mdiUndo} />}
          title={formatMessage({
            id: "practice.widget.resetLesson.description",
            defaultMessage: "Reset the current lesson (Ctrl + Left Arrow).",
          })}
          onClick={onResetLesson}
        />
        <IconButton
          icon={<Icon shape={mdiRedo} />}
          title={formatMessage({
            id: "practice.widget.skipLesson.description",
            defaultMessage: "Skip the current lesson (Ctrl + Right Arrow).",
          })}
          onClick={onSkipLesson}
        />
      </Dir>
      <IconButton
        icon={<Icon shape={mdiAspectRatio} />}
        title={formatMessage({
          id: "practice.widget.switchView.description",
          defaultMessage: "Switch the current interface layout.",
        })}
        onClick={onChangeView}
      />
      <FullscreenButton />
      {settings.isNew ? (
        <Button
          icon={<Icon shape={mdiCog} />}
          label={formatMessage({
            id: "t_Settings",
            defaultMessage: "Settings",
          })}
          title={formatMessage({
            id: "practice.widget.settings.description",
            defaultMessage:
              "Change lesson settings, configure language, keyboard layout, etc.",
          })}
          onClick={() => {
            setView("settings");
          }}
        />
      ) : (
        <IconButton
          icon={<Icon shape={mdiCog} />}
          title={formatMessage({
            id: "practice.widget.settings.description",
            defaultMessage:
              "Change lesson settings, configure language, keyboard layout, etc.",
          })}
          onClick={() => {
            setView("settings");
          }}
        />
      )}
    </div>
  );
});
Controls.displayName = "GutentypeInkControls";

function FullscreenButton(): ReactNode {
  const { formatMessage } = useIntl();
  const { fullscreenState, toggleFullscreen } = useTheme();
  if (fullscreenState == null) {
    return null; // This browser has no full-screen mode.
  }
  return (
    <IconButton
      icon={
        <Icon
          shape={fullscreenState ? mdiArrowCollapseAll : mdiArrowExpandAll}
        />
      }
      title={
        fullscreenState
          ? formatMessage({
              id: "t_theme_Exit_fullscreen_",
              defaultMessage: "Exit full-screen mode.",
            })
          : formatMessage({
              id: "t_theme_Enter_fullscreen_",
              defaultMessage: "Enter full-screen mode.",
            })
      }
      onClick={() => {
        toggleFullscreen();
      }}
    />
  );
}
