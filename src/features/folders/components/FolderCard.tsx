import { Image } from "expo-image";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import { resolvePreviewImageUri } from "@/core/files/previewFileStore";
import { PaperFolderIcon } from "@/features/folders/components/PaperFolderIcon";
import type { Folder } from "@/features/folders/types";
import { AppText } from "@/shared/ui/AppText";
import { IconButton } from "@/shared/ui/IconButton";
import { ScalePressable } from "@/shared/ui/ScalePressable";
import type { MenuAnchor } from "@/shared/ui/MenuAnchor";
import { styles } from "@/styles/features/folders/FolderCard.styles";
import {
  folderTone,
  pickFolderColorKey,
  useTheme,
} from "@/theme";

type FolderCardProps = {
  folder: Folder;
  onPress: (folder: Folder) => void;
  onMore?: (folder: Folder, anchor: MenuAnchor) => void;
};

function FolderCardComponent({ folder, onPress, onMore }: FolderCardProps) {
  const { theme, isDark, amoled, folderTonal } = useTheme();
  const colorKey = folder.colorKey ?? pickFolderColorKey(folder.id);
  const tone = folderTone(colorKey, theme.scheme, theme.colors.background);
  const cardBg = folderTonal ? tone.card : theme.colors.surface;
  const countLabel = `${folder.bookmarkCount ?? 0} saved`;
  const thumbnails = (folder.previewThumbnails ?? [])
    .map((path) => resolvePreviewImageUri(path))
    .filter((uri): uri is string => Boolean(uri))
    .slice(0, 3);

  return (
    <ScalePressable
      accessibilityRole="button"
      accessibilityLabel={`${folder.name}. ${countLabel}.`}
      accessibilityHint="Opens this folder"
      onPress={() => onPress(folder)}
      scaleTo={0.975}
      style={[
        styles.card,
        {
          backgroundColor: cardBg,
          borderColor: tone.border,
          shadowColor: isDark ? "#000000" : tone.shadow,
          shadowOpacity: isDark ? (amoled ? 0 : 0.24) : 0.14,
          shadowRadius: isDark ? 6 : 9,
          shadowOffset: { width: 0, height: 3 },
          elevation: isDark ? (amoled ? 0 : 1) : 2,
        },
      ]}
    >
      <PaperFolderIcon
        colorKey={colorKey}
        iconKey={folder.iconKey}
        size={44}
      />

      <View style={styles.copy}>
        <AppText
          variant="titleSmall"
          numberOfLines={1}
          style={{ fontWeight: "600" }}
        >
          {folder.name}
        </AppText>
        <View style={styles.metaRow}>
          <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
            {countLabel}
          </AppText>
        </View>
      </View>

      {thumbnails.length > 0 ? (
        <View
          style={thumbStyles.stack}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          {thumbnails.map((uri, index) => (
            <View
              key={`${folder.id}-thumb-${index}`}
              style={[
                thumbStyles.ring,
                {
                  borderColor: cardBg,
                  marginLeft: index === 0 ? 0 : -8,
                  zIndex: thumbnails.length - index,
                },
              ]}
            >
              <Image
                source={{ uri }}
                style={thumbStyles.image}
                contentFit="cover"
                cachePolicy="memory-disk"
                recyclingKey={`${folder.id}-thumb-${index}`}
              />
            </View>
          ))}
        </View>
      ) : null}

      {onMore ? (
        <IconButton
          icon="dots-vertical"
          label={`More actions for ${folder.name}`}
          onPress={(event) =>
            onMore(folder, {
              x: event.nativeEvent.pageX,
              y: event.nativeEvent.pageY,
            })
          }
          size={20}
          color={theme.colors.onSurfaceVariant}
        />
      ) : null}
    </ScalePressable>
  );
}

const thumbStyles = StyleSheet.create({
  stack: {
    flexDirection: "row",
    alignItems: "center",
    marginRight: -4,
  },
  ring: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 1.5,
    overflow: "hidden",
  },
  image: {
    width: "100%",
    height: "100%",
  },
});

/**
 * Folder data changes are infrequent, so memoizing the card keeps list rows
 * from re-rendering when dialogs or other screen state change.
 */
export const FolderCard = memo(FolderCardComponent);
