"use no memo";

import {
  FlexWidget,
  ImageWidget,
  OverlapWidget,
  SvgWidget,
  TextWidget,
} from "react-native-android-widget";

import {
  WIDGET_CLIPBOARD_URI,
  WIDGET_SEARCH_URI,
  formatLinkTypeLabel,
  getMagazineBentoLayout,
  getPaperclipDockLayout,
  getSpotlightLayout,
  type WidgetLinkType,
  type WidgetPalette,
  type WidgetQueueItem,
  type WidgetSnapshot,
} from "@/features/widgets/widgetModel";

function paperclipSvg(color: string, size = 18, strokeOpacity = 1): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-opacity="${strokeOpacity}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>`;
}

function plusSvg(color: string, size = 16): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`;
}

function searchSvg(color: string, size = 16): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.2" y2="16.2"/></svg>`;
}

function linkTypeSvg(
  linkType: WidgetLinkType,
  color: string,
  size = 15
): string {
  switch (linkType) {
    case "video":
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polygon points="10 8.5 16 12 10 15.5 10 8.5" fill="${color}" stroke="none"/></svg>`;
    case "post":
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
    case "article":
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>`;
    case "link":
    default:
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
  }
}

function progressRingSvg(
  progressPercent: number,
  color: string,
  trackColor = "rgba(255,255,255,0.28)",
  size = 11
): string {
  const clamped = Math.max(0.04, Math.min(1, progressPercent / 100));
  const r = 4;
  const cx = 6;
  const cy = 6;
  const circumference = 2 * Math.PI * r;
  const dash = (circumference * clamped).toFixed(2);
  const gap = circumference.toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 12 12"><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${trackColor}" stroke-width="1.8"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="${dash} ${gap}" transform="rotate(-90 ${cx} ${cy})"/></svg>`;
}

function bottomProgressBarSvg(
  progress: number,
  fillColor: string,
  trackColor: string,
  widthDp: number,
  heightDp: number
): string {
  const safeW = Math.max(40, Math.round(widthDp));
  const clamped = Math.max(0.04, Math.min(1, progress));
  const fillW = Math.max(3, Math.round(safeW * clamped));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${safeW}" height="${heightDp}" viewBox="0 0 ${safeW} ${heightDp}" preserveAspectRatio="none"><rect x="0" y="0" width="${safeW}" height="${heightDp}" fill="${trackColor}"/><rect x="0" y="0" width="${fillW}" height="${heightDp}" fill="${fillColor}"/></svg>`;
}

function PastePill({
  palette,
  label = "Paste",
  height = 38,
  fontSize = 12,
  flex,
  width,
}: {
  palette: WidgetPalette;
  label?: string;
  height?: number;
  fontSize?: number;
  flex?: number;
  width?: number | "match_parent";
}) {
  const iconSize = fontSize >= 12 ? 15 : 13;
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: WIDGET_CLIPBOARD_URI }}
      accessibilityLabel="Paste a link from clipboard"
      style={{
        flex,
        width: flex ? 0 : (width ?? "match_parent"),
        height,
        borderRadius: Math.round(height / 2),
        backgroundColor: palette.primary,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 12,
        flexGap: 5,
      }}
    >
      <SvgWidget
        svg={plusSvg(palette.onPrimary, iconSize)}
        style={{ width: iconSize, height: iconSize }}
      />
      <TextWidget
        text={label}
        maxLines={1}
        truncate="END"
        style={{
          fontSize,
          fontWeight: "700",
          color: palette.onPrimary,
        }}
      />
    </FlexWidget>
  );
}

function SearchAction({
  palette,
  height = 38,
  fontSize = 12,
  iconOnly = false,
  flex,
}: {
  palette: WidgetPalette;
  height?: number;
  fontSize?: number;
  iconOnly?: boolean;
  flex?: number;
}) {
  const iconSize = iconOnly ? 17 : 15;
  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: WIDGET_SEARCH_URI }}
      accessibilityLabel="Search saved links"
      style={{
        flex: iconOnly ? undefined : flex,
        width: iconOnly ? height : flex ? 0 : undefined,
        height,
        borderRadius: Math.round(height / 2),
        backgroundColor: palette.surfaceMuted,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: iconOnly ? 0 : 12,
        flexGap: 5,
      }}
    >
      <SvgWidget
        svg={searchSvg(palette.text, iconSize)}
        style={{ width: iconSize, height: iconSize }}
      />
      {iconOnly ? null : (
        <TextWidget
          text="Search"
          maxLines={1}
          truncate="END"
          style={{
            fontSize,
            fontWeight: "600",
            color: palette.text,
          }}
        />
      )}
    </FlexWidget>
  );
}

function BentoTile({
  item,
  palette,
  tileRadius,
  tileWidthDp,
  tileHeightDp,
  titleFontSize,
  titleLineHeight,
  titleMaxLines,
  fullRow = false,
}: {
  item: WidgetQueueItem;
  palette: WidgetPalette;
  tileRadius: number;
  tileWidthDp: number;
  tileHeightDp: number;
  titleFontSize: number;
  titleLineHeight: number;
  titleMaxLines: number;
  fullRow?: boolean;
}) {
  const isArticle = item.linkType === "article";
  const showProgress =
    isArticle && item.progress !== null && item.progress > 0.03;
  const metaText = isArticle
    ? item.readTimeMinutes
      ? `${item.domain} · ${item.readTimeMinutes}m`
      : item.domain
    : `${item.domain} · ${formatLinkTypeLabel(item.linkType)}`;
  const hasCover = Boolean(item.thumbnail);

  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: item.openUri }}
      accessibilityLabel={`${item.title}, ${metaText}`}
      style={{
        flex: 1,
        width: fullRow ? "match_parent" : 0,
        height: "match_parent",
        borderRadius: tileRadius,
        backgroundColor: hasCover ? "#18191D" : palette.primaryContainer,
        overflow: "hidden",
      }}
    >
      <OverlapWidget
        style={{
          width: "match_parent",
          height: "match_parent",
          overflow: "hidden",
        }}
      >
        {hasCover ? (
          <ImageWidget
            image={item.thumbnail!}
            imageWidth={Math.max(60, tileWidthDp)}
            imageHeight={Math.max(60, tileHeightDp)}
            resizeMode="cover"
          />
        ) : null}

        {hasCover ? (
          <FlexWidget
            style={{
              width: "match_parent",
              height: "match_parent",
              borderRadius: tileRadius,
              backgroundGradient: {
                from: "rgba(0, 0, 0, 0.08)",
                to: "rgba(0, 0, 0, 0.84)",
                orientation: "TOP_BOTTOM",
              },
            }}
          />
        ) : null}

        <FlexWidget
          style={{
            width: "match_parent",
            height: "match_parent",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <FlexWidget
            style={{
              width: "match_parent",
              paddingHorizontal: 10,
              paddingTop: 9,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            {hasCover ? (
              <FlexWidget />
            ) : (
              <FlexWidget
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 9,
                  backgroundColor: palette.surface,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <SvgWidget
                  svg={linkTypeSvg(item.linkType, palette.onPrimaryContainer, 14)}
                  style={{ width: 14, height: 14 }}
                />
              </FlexWidget>
            )}
          </FlexWidget>

          <FlexWidget
            style={{
              width: "match_parent",
              flexDirection: "column",
            }}
          >
            <FlexWidget
              style={{
                width: "match_parent",
                paddingHorizontal: 10,
                paddingBottom: showProgress ? 7 : 9,
                flexDirection: "column",
                flexGap: 2,
              }}
            >
              <TextWidget
                text={item.title}
                maxLines={hasCover ? titleMaxLines : Math.min(3, titleMaxLines + 1)}
                truncate="END"
                style={{
                  fontSize: titleFontSize,
                  lineHeight: titleLineHeight,
                  fontWeight: "700",
                  color: hasCover
                    ? palette.textOnPhoto
                    : palette.onPrimaryContainer,
                }}
              />
              <TextWidget
                text={metaText}
                maxLines={1}
                truncate="END"
                style={{
                  fontSize: 9.5,
                  fontWeight: "500",
                  color: hasCover
                    ? palette.mutedOnPhoto
                    : palette.onPrimaryContainer,
                }}
              />
            </FlexWidget>

            {showProgress ? (
              <SvgWidget
                svg={bottomProgressBarSvg(
                  item.progress!,
                  palette.primary,
                  hasCover ? "rgba(255,255,255,0.24)" : palette.track,
                  tileWidthDp,
                  2.5
                )}
                style={{ width: "match_parent", height: 2.5 }}
              />
            ) : null}
          </FlexWidget>
        </FlexWidget>
      </OverlapWidget>
    </FlexWidget>
  );
}

/**
 * Widget 1: Magazine Bento (`PaperclipLarge`, default 4×3, resizes 3×2 ↔ 4×5).
 * Pure weighted `FlexWidget` cover grid (2×2 / 1×2 / 2×1) — zero `ListWidget`,
 * zero dead bottom void, zero sliced rows.
 */
export function MagazineBentoWidget({
  snapshot,
  palette,
  width,
  height,
}: {
  snapshot: WidgetSnapshot;
  palette: WidgetPalette;
  width: number;
  height: number;
}) {
  const layout = getMagazineBentoLayout(width, height);
  const items = snapshot.queueItems.slice(0, layout.maxTiles);

  const renderGrid = () => {
    if (items.length === 0) {
      return (
        <FlexWidget
          style={{
            flex: 1,
            width: "match_parent",
            height: 0,
            backgroundColor: palette.surface,
            borderRadius: layout.tileRadius,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 14,
            flexGap: 6,
          }}
        >
          <FlexWidget
            style={{
              width: 34,
              height: 34,
              borderRadius: 12,
              backgroundColor: palette.primaryContainer,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SvgWidget
              svg={paperclipSvg(palette.onPrimaryContainer, 18)}
              style={{ width: 18, height: 18 }}
            />
          </FlexWidget>
          <TextWidget
            text="Save your first link"
            maxLines={1}
            style={{
              fontSize: 13.5,
              fontWeight: "700",
              color: palette.text,
            }}
          />
          <FlexWidget style={{ width: 136, marginTop: 2 }}>
            <PastePill palette={palette} label="Paste link" height={34} fontSize={11.5} />
          </FlexWidget>
        </FlexWidget>
      );
    }

    if (items.length === 1) {
      return (
        <FlexWidget
          style={{
            flex: 1,
            width: "match_parent",
            height: 0,
            flexDirection: "column",
          }}
        >
          <BentoTile
            item={items[0]}
            palette={palette}
            tileRadius={layout.tileRadius}
            tileWidthDp={Math.round(width - layout.padding * 2)}
            tileHeightDp={Math.round(
              height - layout.padding * 2 - layout.headerHeight - 8
            )}
            titleFontSize={15}
            titleLineHeight={19}
            titleMaxLines={3}
            fullRow
          />
        </FlexWidget>
      );
    }

    if (layout.mode === "col2x1") {
      return (
        <FlexWidget
          style={{
            flex: 1,
            width: "match_parent",
            height: 0,
            flexDirection: "column",
            flexGap: layout.gap,
          }}
        >
          {items.slice(0, 2).map((item) => (
            <BentoTile
              key={item.id}
              item={item}
              palette={palette}
              tileRadius={layout.tileRadius}
              tileWidthDp={layout.tileWidthDp}
              tileHeightDp={layout.tileHeightDp}
              titleFontSize={layout.titleFontSize}
              titleLineHeight={layout.titleLineHeight}
              titleMaxLines={layout.titleMaxLines}
              fullRow
            />
          ))}
        </FlexWidget>
      );
    }

    if (layout.mode === "row1x2") {
      return (
        <FlexWidget
          style={{
            flex: 1,
            width: "match_parent",
            height: 0,
            flexDirection: "row",
            flexGap: layout.gap,
          }}
        >
          {items.slice(0, 2).map((item) => (
            <BentoTile
              key={item.id}
              item={item}
              palette={palette}
              tileRadius={layout.tileRadius}
              tileWidthDp={layout.tileWidthDp}
              tileHeightDp={layout.tileHeightDp}
              titleFontSize={layout.titleFontSize}
              titleLineHeight={layout.titleLineHeight}
              titleMaxLines={layout.titleMaxLines}
            />
          ))}
        </FlexWidget>
      );
    }

    // Standard 2×2 weighted grid (gracefully handles 2, 3, or 4 items with zero holes).
    const row1 = items.slice(0, 2);
    const row2 = items.slice(2, 4);
    const fullRowWidthDp = Math.round(width - layout.padding * 2);

    return (
      <FlexWidget
        style={{
          flex: 1,
          width: "match_parent",
          height: 0,
          flexDirection: "column",
          flexGap: layout.gap,
        }}
      >
        <FlexWidget
          style={{
            flex: 1,
            width: "match_parent",
            height: 0,
            flexDirection: "row",
            flexGap: layout.gap,
          }}
        >
          {row1.map((item) => (
            <BentoTile
              key={item.id}
              item={item}
              palette={palette}
              tileRadius={layout.tileRadius}
              tileWidthDp={layout.tileWidthDp}
              tileHeightDp={layout.tileHeightDp}
              titleFontSize={layout.titleFontSize}
              titleLineHeight={layout.titleLineHeight}
              titleMaxLines={layout.titleMaxLines}
            />
          ))}
        </FlexWidget>

        {row2.length > 0 ? (
          <FlexWidget
            style={{
              flex: 1,
              width: "match_parent",
              height: 0,
              flexDirection: "row",
              flexGap: layout.gap,
            }}
          >
            {row2.map((item) => (
              <BentoTile
                key={item.id}
                item={item}
                palette={palette}
                tileRadius={layout.tileRadius}
                tileWidthDp={
                  row2.length === 1 ? fullRowWidthDp : layout.tileWidthDp
                }
                tileHeightDp={layout.tileHeightDp}
                titleFontSize={layout.titleFontSize}
                titleLineHeight={layout.titleLineHeight}
                titleMaxLines={layout.titleMaxLines}
                fullRow={row2.length === 1}
              />
            ))}
          </FlexWidget>
        ) : null}
      </FlexWidget>
    );
  };

  return (
    <FlexWidget
      style={{
        width: "match_parent",
        height: "match_parent",
        backgroundColor: palette.background,
        borderColor: palette.border,
        borderWidth: palette.borderWidth,
        borderRadius: layout.cornerRadius,
        padding: layout.padding,
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      <FlexWidget
        style={{
          width: "match_parent",
          height: layout.headerHeight,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 8,
          flexGap: 6,
        }}
      >
        <FlexWidget
          clickAction="OPEN_APP"
          accessibilityLabel="Open Paperclip home"
          style={{
            flex: 1,
            width: 0,
            flexDirection: "row",
            alignItems: "center",
            flexGap: 7,
          }}
        >
          <FlexWidget
            style={{
              width: 26,
              height: 26,
              borderRadius: 9,
              backgroundColor: palette.primaryContainer,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SvgWidget
              svg={paperclipSvg(palette.onPrimaryContainer, 14)}
              style={{ width: 14, height: 14 }}
            />
          </FlexWidget>
          <TextWidget
            text="Recent"
            maxLines={1}
            truncate="END"
            style={{
              fontSize: 14,
              fontWeight: "700",
              color: palette.text,
            }}
          />
        </FlexWidget>

        <FlexWidget
          style={{
            flexDirection: "row",
            alignItems: "center",
            flexGap: 6,
          }}
        >
          {layout.showUnreadPill && snapshot.unreadCount > 0 ? (
            <FlexWidget
              clickAction="OPEN_APP"
              style={{
                backgroundColor: palette.surfaceMuted,
                borderRadius: 999,
                paddingHorizontal: 8,
                paddingVertical: 4,
              }}
            >
              <TextWidget
                text={`${snapshot.unreadCount} unread`}
                maxLines={1}
                style={{
                  fontSize: 9.5,
                  fontWeight: "600",
                  color: palette.muted,
                }}
              />
            </FlexWidget>
          ) : null}

          <FlexWidget
            clickAction="OPEN_URI"
            clickActionData={{ uri: WIDGET_CLIPBOARD_URI }}
            accessibilityLabel="Paste a link from clipboard"
            style={{
              width: 30,
              height: 30,
              borderRadius: 15,
              backgroundColor: palette.primary,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SvgWidget
              svg={plusSvg(palette.onPrimary, 15)}
              style={{ width: 15, height: 15 }}
            />
          </FlexWidget>
        </FlexWidget>
      </FlexWidget>

      {renderGrid()}
    </FlexWidget>
  );
}

/**
 * Widget 2: Editorial Spotlight (`PaperclipMedium`, default 4×2, resizes 2×2 ↔ 4×3).
 * Single clipped outer rounded surface (zero stacked border/curve artifacts),
 * progress ring inside Continue Reading pill, subtle top-right watermark on wide sizes,
 * and whisper-thin 3dp accent progress hairline along the bottom edge.
 */
export function EditorialSpotlightWidget({
  snapshot,
  palette,
  width,
  height,
}: {
  snapshot: WidgetSnapshot;
  palette: WidgetPalette;
  width: number;
  height: number;
}) {
  const layout = getSpotlightLayout(width, height);
  const safeWidth = Math.max(110, Math.round(width || 320));
  const safeHeight = Math.max(110, Math.round(height || 160));
  const article = snapshot.upNextArticle;

  if (!article) {
    return (
      <FlexWidget
        style={{
          width: "match_parent",
          height: "match_parent",
          backgroundColor: palette.background,
          borderColor: palette.border,
          borderWidth: palette.borderWidth,
          borderRadius: layout.cornerRadius,
          padding: layout.padding,
          flexDirection: "column",
          justifyContent: "space-between",
          overflow: "hidden",
        }}
      >
        <FlexWidget
          style={{
            width: "match_parent",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <FlexWidget
            style={{
              width: 28,
              height: 28,
              borderRadius: 10,
              backgroundColor: palette.primaryContainer,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SvgWidget
              svg={paperclipSvg(palette.onPrimaryContainer, 15)}
              style={{ width: 15, height: 15 }}
            />
          </FlexWidget>
          <TextWidget
            text="UP NEXT"
            maxLines={1}
            style={{
              fontSize: 9.5,
              fontWeight: "700",
              letterSpacing: 0.7,
              color: palette.muted,
            }}
          />
        </FlexWidget>

        <FlexWidget
          style={{
            width: "match_parent",
            flexDirection: "column",
            flexGap: 4,
          }}
        >
          <TextWidget
            text="All caught up"
            maxLines={1}
            style={{
              fontSize: layout.isCompact ? 15 : 18,
              fontWeight: "700",
              color: palette.text,
            }}
          />
          <TextWidget
            text="Save an article to read next"
            maxLines={1}
            truncate="END"
            style={{
              fontSize: 11,
              color: palette.muted,
            }}
          />
          <FlexWidget
            style={{ width: layout.isCompact ? 116 : 132, marginTop: 4 }}
          >
            <PastePill
              palette={palette}
              label={layout.isCompact ? "Paste" : "Paste link"}
              height={32}
              fontSize={11}
            />
          </FlexWidget>
        </FlexWidget>
      </FlexWidget>
    );
  }

  const footerText =
    layout.showFooterReadTime && article.readTimeMinutes
      ? `${article.domain} · ${article.readTimeMinutes} min read`
      : article.domain;

  const hasCover = Boolean(article.coverImage);
  const showProgressBar = article.progressPercent > 0;
  const showProgressRing =
    article.kind === "continue" && article.progressPercent > 0;

  return (
    <FlexWidget
      clickAction="OPEN_URI"
      clickActionData={{ uri: article.readerUri }}
      accessibilityLabel={`Continue reading: ${article.title}, ${footerText}`}
      style={{
        width: "match_parent",
        height: "match_parent",
        backgroundColor: hasCover ? "#141518" : palette.primaryContainer,
        // Single outer rounded clip — omit outer border stroke over full-bleed photos
        // so ColorOS never shows a faint double-curved corner artifact.
        borderColor: palette.border,
        borderWidth: hasCover ? 0 : palette.borderWidth,
        borderRadius: layout.cornerRadius,
        overflow: "hidden",
      }}
    >
      <OverlapWidget
        style={{
          width: "match_parent",
          height: "match_parent",
          overflow: "hidden",
        }}
      >
        {hasCover ? (
          <ImageWidget
            image={article.coverImage!}
            imageWidth={safeWidth}
            imageHeight={safeHeight}
            resizeMode="cover"
          />
        ) : (
          <FlexWidget
            style={{
              width: "match_parent",
              height: "match_parent",
              backgroundColor: palette.primaryContainer,
              alignItems: "flex-end",
              justifyContent: "flex-start",
              paddingTop: 12,
              paddingRight: 12,
            }}
          >
            <SvgWidget
              svg={paperclipSvg(
                palette.onPrimaryContainer,
                layout.isCompact ? 56 : 80,
                0.14
              )}
              style={{
                width: layout.isCompact ? 56 : 80,
                height: layout.isCompact ? 56 : 80,
              }}
            />
          </FlexWidget>
        )}

        {hasCover ? (
          <FlexWidget
            style={{
              width: "match_parent",
              height: "match_parent",
              borderRadius: layout.cornerRadius,
              backgroundGradient: {
                from: palette.scrimTop,
                to: palette.scrimBottom,
                orientation: "TOP_BOTTOM",
              },
            }}
          />
        ) : null}

        <FlexWidget
          style={{
            width: "match_parent",
            height: "match_parent",
            flexDirection: "column",
            justifyContent: "space-between",
          }}
        >
          <FlexWidget
            style={{
              width: "match_parent",
              paddingHorizontal: layout.padding,
              paddingTop: layout.padding,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <FlexWidget
              style={{
                backgroundColor: hasCover
                  ? palette.pillOnPhoto
                  : palette.primary,
                borderRadius: 999,
                paddingHorizontal: 9,
                paddingVertical: 4,
                flexDirection: "row",
                alignItems: "center",
                flexGap: 5,
              }}
            >
              {showProgressRing ? (
                <SvgWidget
                  svg={progressRingSvg(
                    article.progressPercent,
                    hasCover ? palette.primary : palette.onPrimary,
                    hasCover
                      ? "rgba(255,255,255,0.28)"
                      : "rgba(255,255,255,0.34)",
                    11
                  )}
                  style={{ width: 11, height: 11 }}
                />
              ) : null}
              <TextWidget
                text={article.badgeLabel}
                maxLines={1}
                truncate="END"
                style={{
                  fontSize: layout.badgeFontSize,
                  fontWeight: "700",
                  letterSpacing: 0.5,
                  color: hasCover ? palette.pillOnPhotoText : palette.onPrimary,
                }}
              />
            </FlexWidget>

            {layout.showWatermark && hasCover ? (
              <SvgWidget
                svg={paperclipSvg("#FFFFFF", 16, 0.42)}
                style={{ width: 16, height: 16 }}
              />
            ) : null}
          </FlexWidget>

          <FlexWidget
            style={{
              width: "match_parent",
              flexDirection: "column",
            }}
          >
            <FlexWidget
              style={{
                width: "match_parent",
                paddingHorizontal: layout.padding,
                paddingBottom: showProgressBar
                  ? Math.max(10, layout.padding - 3)
                  : layout.padding,
                flexDirection: "column",
                flexGap: 3,
              }}
            >
              <TextWidget
                text={article.title}
                maxLines={layout.headlineMaxLines}
                truncate="END"
                style={{
                  fontSize: layout.headlineFontSize,
                  lineHeight: layout.headlineLineHeight,
                  fontWeight: "700",
                  color: hasCover
                    ? palette.textOnPhoto
                    : palette.onPrimaryContainer,
                }}
              />
              <TextWidget
                text={footerText}
                maxLines={1}
                truncate="END"
                style={{
                  fontSize: 10.5,
                  fontWeight: "500",
                  color: hasCover
                    ? palette.mutedOnPhoto
                    : palette.onPrimaryContainer,
                }}
              />
            </FlexWidget>

            {showProgressBar ? (
              <SvgWidget
                svg={bottomProgressBarSvg(
                  article.progressPercent / 100,
                  palette.primary,
                  hasCover ? "rgba(255,255,255,0.22)" : palette.track,
                  safeWidth,
                  3
                )}
                style={{ width: "match_parent", height: 3 }}
              />
            ) : null}
          </FlexWidget>
        </FlexWidget>
      </OverlapWidget>
    </FlexWidget>
  );
}

/**
 * Widget 3: Paperclip Dock (`PaperclipSmall`, default 2×2, resizes 2×1 ↔ 4×2).
 * Expressive M3E tonal widget with giant unread display numeral, `UNREAD` micro-label,
 * and mirrored bottom dock (`+ Paste` pill + circular `Search` button).
 */
export function PaperclipDockWidget({
  snapshot,
  palette,
  width,
  height,
}: {
  snapshot: WidgetSnapshot;
  palette: WidgetPalette;
  width: number;
  height: number;
}) {
  const layout = getPaperclipDockLayout(width, height);
  const countText = String(snapshot.unreadCount);
  const savedLabel =
    snapshot.totalCount === 1 ? "1 saved" : `${snapshot.totalCount} saved`;

  if (layout.mode === "wideBar") {
    return (
      <FlexWidget
        style={{
          width: "match_parent",
          height: "match_parent",
          backgroundColor: palette.dockBackground,
          borderColor: palette.border,
          borderWidth: palette.borderWidth,
          borderRadius: layout.cornerRadius,
          paddingHorizontal: 12,
          paddingVertical: 8,
          flexDirection: "row",
          alignItems: "center",
          flexGap: 8,
          overflow: "hidden",
        }}
      >
        <FlexWidget
          clickAction="OPEN_APP"
          accessibilityLabel={`Open Paperclip. ${countText} unread`}
          style={{
            flexDirection: "row",
            alignItems: "center",
            flexGap: 7,
          }}
        >
          <FlexWidget
            style={{
              width: 30,
              height: 30,
              borderRadius: 10,
              backgroundColor: palette.primaryContainer,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SvgWidget
              svg={paperclipSvg(palette.onPrimaryContainer, 15)}
              style={{ width: 15, height: 15 }}
            />
          </FlexWidget>
          <TextWidget
            text={countText}
            maxLines={1}
            style={{
              fontSize: 20,
              fontWeight: "700",
              color: palette.text,
            }}
          />
        </FlexWidget>

        <SearchAction
          palette={palette}
          height={layout.actionHeight}
          fontSize={12}
          flex={1}
        />
        <PastePill
          palette={palette}
          label="Paste"
          height={layout.actionHeight}
          fontSize={12}
          flex={1}
        />
      </FlexWidget>
    );
  }

  if (layout.mode === "compactPill") {
    return (
      <FlexWidget
        style={{
          width: "match_parent",
          height: "match_parent",
          backgroundColor: palette.dockBackground,
          borderColor: palette.border,
          borderWidth: palette.borderWidth,
          borderRadius: layout.cornerRadius,
          paddingHorizontal: 10,
          paddingVertical: 8,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          flexGap: 8,
          overflow: "hidden",
        }}
      >
        <FlexWidget
          clickAction="OPEN_APP"
          accessibilityLabel={`Open Paperclip. ${countText} unread`}
          style={{
            flex: 1,
            width: 0,
            flexDirection: "row",
            alignItems: "center",
            flexGap: 6,
          }}
        >
          <FlexWidget
            style={{
              width: 28,
              height: 28,
              borderRadius: 10,
              backgroundColor: palette.primaryContainer,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SvgWidget
              svg={paperclipSvg(palette.onPrimaryContainer, 14)}
              style={{ width: 14, height: 14 }}
            />
          </FlexWidget>
          <TextWidget
            text={countText}
            maxLines={1}
            style={{
              fontSize: 19,
              fontWeight: "700",
              color: palette.text,
              adjustsFontSizeToFit: true,
            }}
          />
        </FlexWidget>

        <PastePill
          palette={palette}
          label="Paste"
          height={layout.actionHeight}
          fontSize={11.5}
          width={80}
        />
      </FlexWidget>
    );
  }

  // Default 2×2 square expressive Paperclip Dock.
  return (
    <FlexWidget
      style={{
        width: "match_parent",
        height: "match_parent",
        backgroundColor: palette.dockBackground,
        borderColor: palette.border,
        borderWidth: palette.borderWidth,
        borderRadius: layout.cornerRadius,
        padding: layout.padding,
        flexDirection: "column",
        justifyContent: "space-between",
        overflow: "hidden",
      }}
    >
      <FlexWidget
        clickAction="OPEN_APP"
        accessibilityLabel={`Open Paperclip. ${countText} unread, ${savedLabel}`}
        style={{
          width: "match_parent",
          flexDirection: "row",
          alignItems: "flex-start",
          justifyContent: "space-between",
          flexGap: 6,
        }}
      >
        <FlexWidget
          style={{
            flex: 1,
            width: 0,
            flexDirection: "column",
          }}
        >
          <TextWidget
            text={countText}
            maxLines={1}
            style={{
              fontSize: layout.statFontSize,
              lineHeight: layout.statFontSize + 2,
              fontWeight: "700",
              color: palette.text,
              adjustsFontSizeToFit: true,
            }}
          />
          <TextWidget
            text="UNREAD"
            maxLines={1}
            style={{
              fontSize: 9.5,
              fontWeight: "700",
              letterSpacing: 0.9,
              color: palette.primary,
            }}
          />
          <TextWidget
            text={savedLabel}
            maxLines={1}
            style={{
              fontSize: 10,
              fontWeight: "500",
              color: palette.muted,
              marginTop: 2,
            }}
          />
        </FlexWidget>

        <FlexWidget
          style={{
            width: 32,
            height: 32,
            borderRadius: 11,
            backgroundColor: palette.primaryContainer,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <SvgWidget
            svg={paperclipSvg(palette.onPrimaryContainer, 16)}
            style={{ width: 16, height: 16 }}
          />
        </FlexWidget>
      </FlexWidget>

      <FlexWidget
        style={{
          width: "match_parent",
          flexDirection: "row",
          alignItems: "center",
          flexGap: 8,
        }}
      >
        <PastePill
          palette={palette}
          label="Paste"
          height={layout.actionHeight}
          fontSize={12}
          flex={1}
        />
        <SearchAction
          palette={palette}
          height={layout.actionHeight}
          iconOnly
        />
      </FlexWidget>
    </FlexWidget>
  );
}
