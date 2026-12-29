import type { WidgetTaskHandlerProps } from "react-native-android-widget";

import {
  getCachedWidgetBundle,
  loadWidgetBundle,
  resolveEffectivePalettes,
} from "@/features/widgets/widgetData";
import { renderPaperclipWidgetTree } from "@/features/widgets/widgetUpdater";

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  const { widgetInfo, widgetAction } = props;

  if (widgetAction === "WIDGET_DELETED" || widgetAction === "WIDGET_CLICK") {
    return;
  }

  const bundle =
    widgetAction === "WIDGET_RESIZED"
      ? (getCachedWidgetBundle() ?? (await loadWidgetBundle()))
      : await loadWidgetBundle();
  const palettes = resolveEffectivePalettes(bundle.themePrefs);

  props.renderWidget({
    light: renderPaperclipWidgetTree(
      widgetInfo.widgetName,
      bundle.snapshot,
      palettes.light,
      widgetInfo.width,
      widgetInfo.height
    ),
    dark: renderPaperclipWidgetTree(
      widgetInfo.widgetName,
      bundle.snapshot,
      palettes.dark,
      widgetInfo.width,
      widgetInfo.height
    ),
  });
}
