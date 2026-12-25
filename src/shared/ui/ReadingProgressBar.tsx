import { View, type StyleProp, type ViewStyle } from "react-native";

import { styles } from "@/styles/shared/ui/ReadingProgressBar.styles";
import { useTheme } from "@/theme";

type ReadingProgressBarProps = {
  /** Normalized progress in [0, 1]. Hidden when null, undefined, or <= 0. */
  progress: number | null | undefined;
  style?: StyleProp<ViewStyle>;
};

const DARK_TRACK_COLOR = "rgba(255, 255, 255, 0.12)";
const LIGHT_TRACK_COLOR = "rgba(0, 0, 0, 0.08)";

/**
 * Inset reading progress indicator rendered inside card inner padding.
 */
export function ReadingProgressBar({
  progress,
  style,
}: ReadingProgressBarProps) {
  const { theme } = useTheme();

  if (progress == null || !Number.isFinite(progress) || progress <= 0) {
    return null;
  }

  const clampedPercent = Math.min(100, Math.max(0, progress * 100));
  const trackColor =
    theme.scheme === "dark" ? DARK_TRACK_COLOR : LIGHT_TRACK_COLOR;

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{
        min: 0,
        max: 100,
        now: Math.round(clampedPercent),
      }}
      style={[styles.track, { backgroundColor: trackColor }, style]}
    >
      <View
        style={[
          styles.fill,
          {
            width: `${clampedPercent}%`,
            backgroundColor: theme.colors.primary,
          },
        ]}
      />
    </View>
  );
}
