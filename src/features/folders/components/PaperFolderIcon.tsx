import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { resolveFolderIconName } from "@/features/folders/folderIcons";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import {
  defaultFolderColorKey,
  folderTone,
  useTheme,
  type FolderColorKey,
} from "@/theme";

type PaperFolderIconProps = {
  colorKey?: FolderColorKey | null;
  iconKey?: string | null;
  /** Overall folder width in dp; height scales proportionally (~0.84x). */
  size?: number;
};

/**
 * Bespoke multi-layer "peeking-paper" folder icon built with pure React Native
 * views (zero SVG dependency):
 *   1. Back flap + rounded top-left tab (darker shade)
 *   2. Warm peeking paper sheet protruding 3-5px behind the pocket
 *   3. Front pocket with soft top sheen & subtle separation
 *   4. Optional custom embossed emblem centered on the front pocket
 */
export const PaperFolderIcon = memo(function PaperFolderIcon({
  colorKey,
  iconKey,
  size = 44,
}: PaperFolderIconProps) {
  const { theme } = useTheme();
  const resolvedColor = colorKey ?? defaultFolderColorKey;
  const tone = folderTone(
    resolvedColor,
    theme.scheme,
    theme.colors.background,
    theme.colors.surfaceContainer
  );
  const emblemName = resolveFolderIconName(iconKey);

  const width = size;
  const height = Math.round(size * 0.84);
  const tabWidth = Math.round(width * 0.42);
  const tabHeight = Math.max(6, Math.round(height * 0.22));
  const radius = Math.max(5, Math.round(size * 0.16));
  const backTop = Math.round(tabHeight * 0.52);
  const paperInsetX = Math.max(3, Math.round(width * 0.1));
  const paperTop = Math.max(3, Math.round(height * 0.14));
  const pocketTop = Math.round(height * 0.28);
  const pocketHeight = height - pocketTop;
  const pocketRadius = Math.max(5, Math.round(size * 0.15));
  const emblemSize = Math.max(11, Math.round(size * 0.34));

  return (
    <View
      style={{ width, height }}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      {/* Layer 1: Rounded top-left tab + darker back flap */}
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: tabWidth,
          height: tabHeight + 4,
          borderTopLeftRadius: Math.max(4, Math.round(radius * 0.72)),
          borderTopRightRadius: Math.max(4, Math.round(radius * 0.72)),
          backgroundColor: tone.backFlap,
        }}
      />
      <View
        style={{
          position: "absolute",
          top: backTop,
          left: 0,
          right: 0,
          bottom: 0,
          borderRadius: radius,
          backgroundColor: tone.backFlap,
        }}
      />

      {/* Layer 2: Peeking warm paper sheet */}
      <View
        style={{
          position: "absolute",
          top: paperTop,
          left: paperInsetX,
          right: paperInsetX,
          height: Math.round(height * 0.52),
          borderRadius: Math.max(3, Math.round(radius * 0.5)),
          backgroundColor: tone.paper,
          shadowColor: "#000000",
          shadowOpacity: 0.08,
          shadowRadius: 2,
          shadowOffset: { width: 0, height: -1 },
        }}
      />

      {/* Layer 3: Front pocket with subtle top sheen */}
      <View
        style={[
          styles.pocket,
          {
            top: pocketTop,
            height: pocketHeight,
            borderRadius: pocketRadius,
            backgroundColor: tone.frontPocket,
            shadowColor: "#000000",
            shadowOpacity: theme.scheme === "dark" ? 0.28 : 0.1,
            shadowRadius: 3,
            shadowOffset: { width: 0, height: -1 },
            elevation: 1,
          },
        ]}
      >
        <View
          style={[
            styles.sheen,
            {
              borderTopLeftRadius: pocketRadius,
              borderTopRightRadius: pocketRadius,
            },
          ]}
        />

        {/* Layer 4: Optional softly embossed custom emblem */}
        {emblemName ? (
          <MaterialCommunityIcons
            name={emblemName}
            size={emblemSize}
            color={tone.emblem}
            style={styles.emblem}
          />
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  pocket: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  sheen: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: "rgba(255, 255, 255, 0.26)",
  },
  emblem: {
    opacity: 0.86,
  },
});
