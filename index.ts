import { AppRegistry } from "react-native";
import { registerWidgetTaskHandler } from "react-native-android-widget";

import { ShareOverlayRoot } from "./src/features/save-link/components/ShareOverlayRoot";
import { widgetTaskHandler } from "./src/features/widgets/widgetTaskHandler";

AppRegistry.registerComponent("PaperclipShareOverlay", () => ShareOverlayRoot);
registerWidgetTaskHandler(widgetTaskHandler);

// Register background handlers and the share overlay before Expo Router initialises.
// eslint-disable-next-line import/first
import "expo-router/entry";
