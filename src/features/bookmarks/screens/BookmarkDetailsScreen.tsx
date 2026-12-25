import { useEffect, useState } from "react";
import * as Clipboard from "expo-clipboard";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";

import { usePrivateSpaceSession } from "@/core/security/privateSpaceSession";

import { BookmarkActionsDialog } from "@/features/bookmarks/components/BookmarkActionsDialog";
import { useBookmarkDetails } from "@/features/bookmarks/hooks/useBookmarkDetails";
import { useReaderAudioInset } from "@/features/reader/audio/ReaderAudioProvider";
import { resolvePreviewImageUri } from "@/core/files/previewFileStore";
import { openBookmarkDestination } from "@/features/bookmarks/utils/openBookmarkDestination";
import { navigateBack } from "@/shared/navigation/navigateBack";
import { appSnackbar } from "@/shared/ui/appSnackbar";
import { haptics } from "@/shared/utils/haptics";
import { AppText } from "@/shared/ui/AppText";
import { Button } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { IconButton } from "@/shared/ui/IconButton";
import { LoadingState } from "@/shared/ui/LoadingState";
import { Screen } from "@/shared/ui/Screen";
import { TopAppBar } from "@/shared/ui/TopAppBar";
import { MaterialCommunityIcons } from "@/shared/ui/icons";
import { styles } from "@/styles/features/bookmarks/BookmarkDetailsScreen.styles";
import { useTheme } from "@/theme";

type BookmarkDetailsScreenProps = {
  bookmarkId: string;
};

export function BookmarkDetailsScreen({
  bookmarkId,
}: BookmarkDetailsScreenProps) {
  const { theme } = useTheme();
  const router = useRouter();
  const { bookmark, isPrivate, status, errorMessage, reload } =
    useBookmarkDetails(bookmarkId);
  const audioInset = useReaderAudioInset();
  const [actionsVisible, setActionsVisible] = useState(false);
  const [titleExpanded, setTitleExpanded] = useState(false);
  const [titleOverflows, setTitleOverflows] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [descriptionOverflows, setDescriptionOverflows] = useState(false);
  const { isUnlocked } = usePrivateSpaceSession();

  useEffect(() => {
    setTitleExpanded(false);
    setTitleOverflows(false);
    setDescriptionExpanded(false);
    setDescriptionOverflows(false);
  }, [bookmark?.id]);

  useEffect(() => {
    if (isPrivate && !isUnlocked) {
      navigateBack(router);
    }
  }, [isPrivate, isUnlocked, router]);

  const privateLocked = isPrivate && !isUnlocked;
  const previewUri = bookmark?.previewImagePath
    ? resolvePreviewImageUri(bookmark.previewImagePath)
    : null;
  const titleLength = bookmark?.title.length ?? 0;
  const isLongTitle = titleLength > 90;
  const canToggleTitle = titleOverflows || titleLength > 110;
  const description = bookmark?.description?.trim() ?? "";
  const showAbout =
    Boolean(bookmark && description) &&
    !isDescriptionRedundant(bookmark?.title ?? "", description);
  const canToggleDescription =
    descriptionOverflows || description.length > 160;
  const showSourceRow =
    Boolean(bookmark?.sourceName) &&
    normalizeDomainLabel(bookmark?.sourceName ?? "") !==
      normalizeDomainLabel(bookmark?.domain ?? "Unknown");

  return (
    <Screen>
      <TopAppBar
        title="Saved link"
        icon="link-variant"
        onBack={() => navigateBack(router)}
        actions={
          bookmark && !privateLocked ? (
            <IconButton
              icon="dots-vertical"
              label="Link actions"
              onPress={() => setActionsVisible(true)}
            />
          ) : undefined
        }
      />

      {privateLocked ? (
        <LoadingState message="Locking private content…" />
      ) : status === "loading" ? (
        <LoadingState message="Opening saved link…" />
      ) : status === "not_found" ? (
        <ErrorState message="This saved link may have been deleted." />
      ) : status === "error" || !bookmark ? (
        <ErrorState
          message={errorMessage ?? "Could not open this saved link."}
          onRetry={() => {
            void reload();
          }}
        />
      ) : (
        <>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.content,
              { paddingBottom: audioInset + 24 },
            ]}
          >
            {previewUri ? (
              <Image
                source={{ uri: previewUri }}
                style={styles.preview}
                contentFit="cover"
                cachePolicy="memory-disk"
                recyclingKey={bookmark.id}
              />
            ) : (
              <View
                style={[
                  styles.fallbackBanner,
                  { backgroundColor: theme.colors.primaryContainer },
                ]}
                accessible={false}
                importantForAccessibility="no-hide-descendants"
              >
                <MaterialCommunityIcons
                  name="link-variant"
                  size={32}
                  color={theme.colors.primary}
                />
              </View>
            )}

            <View style={styles.titleBlock}>
              <View style={styles.titleRow}>
                <AppText
                  variant="headlineSmall"
                  numberOfLines={titleExpanded ? undefined : 3}
                  onTextLayout={(event) => {
                    if (!titleExpanded && event.nativeEvent.lines.length > 3) {
                      setTitleOverflows(true);
                    }
                  }}
                  style={[
                    styles.title,
                    isLongTitle ? styles.longTitle : null,
                  ]}
                >
                  {bookmark.title}
                </AppText>
                {bookmark.isFavorite ? (
                  <MaterialCommunityIcons
                    name="heart"
                    size={22}
                    color={theme.colors.primary}
                  />
                ) : null}
              </View>

              {canToggleTitle ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    titleExpanded ? "Show less of title" : "Show more of title"
                  }
                  hitSlop={8}
                  onPress={() => setTitleExpanded((expanded) => !expanded)}
                  style={styles.titleToggle}
                >
                  <AppText
                    variant="labelLarge"
                    color={theme.colors.primary}
                    style={styles.titleToggleText}
                  >
                    {titleExpanded ? "Show less" : "Show more"}
                  </AppText>
                </Pressable>
              ) : null}
            </View>

            <View style={styles.meta}>
              <MaterialCommunityIcons
                name={bookmark.folderName ? "folder-outline" : "inbox-outline"}
                size={16}
                color={theme.colors.onSurfaceVariant}
              />
              <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
                {[bookmark.domain, bookmark.folderName]
                  .filter(Boolean)
                  .join(" · ")}
              </AppText>
            </View>

            {showAbout ? (
              <View style={styles.section}>
                <AppText variant="eyebrow" color={theme.colors.primary}>
                  About
                </AppText>
                <AppText
                  variant="bodyMedium"
                  numberOfLines={descriptionExpanded ? undefined : 3}
                  onTextLayout={(event) => {
                    if (
                      !descriptionExpanded &&
                      event.nativeEvent.lines.length > 3
                    ) {
                      setDescriptionOverflows(true);
                    }
                  }}
                >
                  {description}
                </AppText>
                {canToggleDescription ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      descriptionExpanded
                        ? "Show less of description"
                        : "Show more of description"
                    }
                    hitSlop={8}
                    onPress={() =>
                      setDescriptionExpanded((expanded) => !expanded)
                    }
                    style={styles.titleToggle}
                  >
                    <AppText
                      variant="labelLarge"
                      color={theme.colors.primary}
                      style={styles.titleToggleText}
                    >
                      {descriptionExpanded ? "Show less" : "Show more"}
                    </AppText>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {bookmark.note ? (
              <View style={styles.section}>
                <AppText variant="eyebrow" color={theme.colors.primary}>
                  Your note
                </AppText>
                <View
                  style={[
                    styles.noteCard,
                    {
                      backgroundColor: theme.colors.surfaceContainerLowest,
                      borderColor: theme.colors.outlineVariant,
                    },
                  ]}
                >
                  <AppText variant="bodyMedium">{bookmark.note}</AppText>
                </View>
              </View>
            ) : null}

            <View style={styles.actions}>
              <View style={styles.actionItem}>
                <Button
                  label="Open"
                  onPress={() => {
                    void openBookmarkDestination(bookmark, router);
                  }}
                />
              </View>
              <View style={styles.actionItem}>
                <Button
                  label="Copy link"
                  variant="tonal"
                  onPress={() => {
                    void Clipboard.setStringAsync(bookmark.originalUrl).then(() => {
                      haptics.light();
                      appSnackbar.show("Link copied");
                    });
                  }}
                />
              </View>
            </View>

            <View
              style={[
                styles.metaGroup,
                { borderColor: theme.colors.outlineVariant },
              ]}
            >
              <MetaRow
                label="Domain"
                value={bookmark.domain ?? "Unknown"}
              />
              <MetaRow
                label="Folder"
                value={bookmark.folderName ?? "Uncategorized"}
              />
              {showSourceRow && bookmark.sourceName ? (
                <MetaRow label="Source" value={bookmark.sourceName} />
              ) : null}
              <MetaRow label="Saved" value={formatDate(bookmark.createdAt)} />
            </View>
          </ScrollView>

          <BookmarkActionsDialog
            bookmark={bookmark}
            visible={actionsVisible}
            showDetails={false}
            onClose={() => setActionsVisible(false)}
            onChanged={() => {
              void reload();
            }}
          />
        </>
      )}
    </Screen>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  const { theme } = useTheme();

  return (
    <View style={styles.metaRow}>
      <AppText variant="bodySmall" color={theme.colors.onSurfaceVariant}>
        {label}
      </AppText>
      <AppText variant="bodySmall" style={styles.metaValue} numberOfLines={1}>
        {value}
      </AppText>
    </View>
  );
}

function normalizeDomainLabel(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/+$/, "");
}

function normalizeComparableText(value: string): string {
  return value
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/(?:\.\.\.|…)+$/g, "")
    .replace(/[\s,.;:!?-]+$/g, "")
    .trim();
}

function stripAuthorPrefix(value: string): string {
  return value.replace(/^[^:]{1,60}:\s+/, "").trim();
}

function isDescriptionRedundant(title: string, description: string): boolean {
  const normDesc = normalizeComparableText(description);
  if (!normDesc) {
    return true;
  }

  const normTitle = normalizeComparableText(title);
  if (!normTitle) {
    return false;
  }

  const strippedTitle = normalizeComparableText(stripAuthorPrefix(title));
  const titleCandidates =
    strippedTitle && strippedTitle !== normTitle
      ? [normTitle, strippedTitle]
      : [normTitle];

  for (const candidate of titleCandidates) {
    if (normDesc === candidate) {
      return true;
    }
    if (normDesc.length >= 20 && candidate.startsWith(normDesc)) {
      return true;
    }
    if (
      candidate.length >= 20 &&
      normDesc.startsWith(candidate) &&
      normDesc.length <= candidate.length + 40
    ) {
      return true;
    }
    if (
      candidate.length >= 24 &&
      normDesc.includes(candidate) &&
      normDesc.length <= candidate.length * 1.4
    ) {
      return true;
    }
  }

  return false;
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}
