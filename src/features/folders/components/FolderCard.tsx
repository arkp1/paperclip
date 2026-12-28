import { memo } from "react";
import { View } from "react-native";

import { PaperFolderIcon } from "@/features/folders/components/PaperFolderIcon";
import type { Folder } from "@/features/folders/types";
import { AppText } from "@/shared/ui/AppText";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import { ExpressivePressable } from "@/shared/ui/ExpressivePressable";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { styles } from "@/styles/features/folders/FolderCard.styles";
import { folderTone, pickFolderColorKey, useTheme } from "@/theme";

type FolderCardProps = {
  folder: Folder;
  onPress: (folder: Folder) => void;
  onMore?: (folder: Folder, anchor: MenuAnchor) => void;
};

function FolderCardComponent({ folder, onPress, onMore }: FolderCardProps) {
  const { theme, isDark, folderTonal } = useTheme();
  const colorKey = folder.colorKey ?? pickFolderColorKey(folder.id);
  const tone = folderTone(
    colorKey,
    theme.scheme,
    theme.colors.background,
    theme.colors.surfaceContainer
  );
  const cardBg = folderTonal ? tone.card : theme.colors.surfaceContainer;
  const countLabel = `${folder.bookmarkCount ?? 0} saved`;

  return (
    <ExpressivePressable
      accessibilityRole="button"
      accessibilityLabel={`${folder.name}. ${countLabel}.`}
      accessibilityHint="Opens this folder"
      onPress={() => onPress(folder)}
      onLongPress={
        onMore
          ? (event) =>
              onMore(folder, {
                x: event.nativeEvent.pageX,
                y: event.nativeEvent.pageY,
              })
          : undefined
      }
      delayLongPress={350}
      style={[
        styles.card,
        {
          backgroundColor: cardBg,
          shadowColor: "#1A1625",
          shadowOpacity: isDark ? 0 : 0.06,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 3 },
          elevation: isDark ? 0 : 1,
        },
      ]}
    >
      <View style={styles.topRow}>
        <PaperFolderIcon
          colorKey={colorKey}
          iconKey={folder.iconKey}
          size={44}
        />

        {onMore ? (
          <ExpressivePressable
            accessibilityRole="button"
            accessibilityLabel={`More actions for ${folder.name}`}
            hitSlop={8}
            rippleVariant="borderless"
            rippleRadius={20}
            onPress={(event) =>
              onMore(folder, {
                x: event.nativeEvent.pageX,
                y: event.nativeEvent.pageY,
              })
            }
            style={styles.moreButton}
          >
            <MaterialCommunityIcons
              name="dots-vertical"
              size={19}
              color={theme.colors.onSurfaceVariant}
            />
          </ExpressivePressable>
        ) : null}
      </View>

      <View style={styles.copy}>
        <AppText variant="titleSmall" numberOfLines={1} style={styles.name}>
          {folder.name}
        </AppText>
        <AppText
          variant="bodySmall"
          color={theme.colors.onSurfaceVariant}
          numberOfLines={1}
          style={styles.count}
        >
          {countLabel}
        </AppText>
      </View>
    </ExpressivePressable>
  );
}

export const FolderCard = memo(FolderCardComponent);
