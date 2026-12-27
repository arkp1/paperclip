import { memo, useId } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedProps,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, ClipPath, Defs, Path } from "react-native-svg";

export type CollectionTileShape = "squircle" | "cookie9" | "gem" | "ghostish";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * Generates an exact smooth 9-sided wavy cookie path centered at (50, 50)
 * inside a `0..100` viewBox using quadratic Bezier arcs alternating outer
 * peaks (`R_out = 45.5`) and soft valleys (`R_in = 40.5`).
 */
function buildCookie9Path(): string {
  const cx = 50;
  const cy = 50;
  const lobes = 9;
  const rOut = 45.5;
  const rIn = 40.5;
  const pts: { x: number; y: number }[] = [];
  const total = lobes * 2;
  for (let i = 0; i < total; i += 1) {
    const angle = (i / total) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? rOut : rIn;
    pts.push({
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    });
  }

  // Smooth closed quadratic curve through midpoints between alternating peaks & valleys
  const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  });

  const start = mid(pts[total - 1], pts[0]);
  const segments: string[] = [`M ${start.x.toFixed(2)} ${start.y.toFixed(2)}`];
  for (let i = 0; i < total; i += 1) {
    const ctrl = pts[i];
    const next = pts[(i + 1) % total];
    const m = mid(ctrl, next);
    segments.push(
      `Q ${ctrl.x.toFixed(2)} ${ctrl.y.toFixed(2)} ${m.x.toFixed(2)} ${m.y.toFixed(2)}`
    );
  }
  segments.push("Z");
  return segments.join(" ");
}

/**
 * Generates an upright plump 6-sided rounded hexagon (`apothem = 43`,
 * `cornerR = 13.5`) centered at `(50, 50)` inside a `0..100` viewBox.
 */
function buildGemPath(): string {
  const cx = 50;
  const cy = 50;
  const apothem = 43;
  const cornerR = 13.5;
  const cos30 = Math.cos(Math.PI / 6);
  const rCenter = (apothem - cornerR) / cos30;

  const commands: string[] = [];
  for (let k = 0; k < 6; k += 1) {
    const vAngle = ((-90 + k * 60) * Math.PI) / 180;
    const prevNormal = ((-120 + k * 60) * Math.PI) / 180;
    const nextNormal = ((-60 + k * 60) * Math.PI) / 180;

    const arcCenterX = cx + rCenter * Math.cos(vAngle);
    const arcCenterY = cy + rCenter * Math.sin(vAngle);

    const startX = arcCenterX + cornerR * Math.cos(prevNormal);
    const startY = arcCenterY + cornerR * Math.sin(prevNormal);
    const endX = arcCenterX + cornerR * Math.cos(nextNormal);
    const endY = arcCenterY + cornerR * Math.sin(nextNormal);

    commands.push(
      k === 0
        ? `M ${startX.toFixed(2)} ${startY.toFixed(2)}`
        : `L ${startX.toFixed(2)} ${startY.toFixed(2)}`
    );
    commands.push(
      `A ${cornerR} ${cornerR} 0 0 1 ${endX.toFixed(2)} ${endY.toFixed(2)}`
    );
  }
  commands.push("Z");
  return commands.join(" ");
}

/**
 * Rounded squircle spanning `x: 4.5..95.5, y: 4.5..95.5` (`91×91`, `r = 25.5`).
 */
function buildSquirclePath(): string {
  const min = 4.5;
  const max = 95.5;
  const r = 25.5;
  return [
    `M ${min + r} ${min}`,
    `L ${max - r} ${min}`,
    `A ${r} ${r} 0 0 1 ${max} ${min + r}`,
    `L ${max} ${max - r}`,
    `A ${r} ${r} 0 0 1 ${max - r} ${max}`,
    `L ${min + r} ${max}`,
    `A ${r} ${r} 0 0 1 ${min} ${max - r}`,
    `L ${min} ${min + r}`,
    `A ${r} ${r} 0 0 1 ${min + r} ${min}`,
    "Z",
  ].join(" ");
}

/**
 * Ghostish dome silhouette (`x: 8..92, y: 6..94`) with rounded bottom feet and
 * a true transparent concave arch along the bottom edge.
 */
function buildGhostishPath(): string {
  // Optical bounds: x: 8..92 (w=84), y: 6..94 (h=88)
  // Top dome: semicircular arc centered at (50, 48), r=42 -> apex at y=6
  // Bottom feet: left/right rounded corners (r=16) meeting a smooth upward concave arch
  return [
    "M 8 48",
    "A 42 42 0 0 1 92 48",
    "L 92 78",
    "A 16 16 0 0 1 76 94",
    "C 66 94 60 85 50 85",
    "C 40 85 34 94 24 94",
    "A 16 16 0 0 1 8 78",
    "Z",
  ].join(" ");
}

export const COLLECTION_SHAPE_PATHS: Record<CollectionTileShape, string> = {
  squircle: buildSquirclePath(),
  cookie9: buildCookie9Path(),
  gem: buildGemPath(),
  ghostish: buildGhostishPath(),
};

type CollectionShapeSurfaceProps = {
  shape: CollectionTileShape;
  width: number;
  height: number;
  fill: string;
  /** Optional SVG-clipped touch-origin ripple animation values (0..100 viewBox). */
  inkColor?: string;
  inkX?: SharedValue<number>;
  inkY?: SharedValue<number>;
  inkRadius?: SharedValue<number>;
  inkOpacity?: SharedValue<number>;
};

/**
 * Renders all 4 full-tile Material 3 Expressive silhouettes as true `<Svg>`
 * vector paths inside a centered `0..100` `viewBox` with an exact matching
 * `<Defs><ClipPath>` so touch-origin radial ink clips flush to every curve,
 * lobe, vertex, and concave arch.
 */
export const CollectionShapeSurface = memo(function CollectionShapeSurface({
  shape,
  width,
  height,
  fill,
  inkColor,
  inkX,
  inkY,
  inkRadius,
  inkOpacity,
}: CollectionShapeSurfaceProps) {
  const reactId = useId();
  // Strip colons/special chars so Android react-native-svg url(#id) lookup always resolves.
  const clipId = `m3e-${shape}-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const shapePath = COLLECTION_SHAPE_PATHS[shape];
  const hasInk = Boolean(inkColor && inkX && inkY && inkRadius && inkOpacity);

  return (
    <View
      pointerEvents="none"
      style={[styles.fill, { width, height }]}
      accessible={false}
    >
      <Svg
        width={width}
        height={height}
        viewBox="0 0 100 100"
        preserveAspectRatio="xMidYMid meet"
      >
        <Defs>
          <ClipPath id={clipId}>
            <Path d={shapePath} />
          </ClipPath>
        </Defs>
        <Path d={shapePath} fill={fill} />
        {hasInk ? (
          <ClippedInkCircle
            clipId={clipId}
            fill={inkColor!}
            inkX={inkX!}
            inkY={inkY!}
            inkRadius={inkRadius!}
            inkOpacity={inkOpacity!}
          />
        ) : null}
      </Svg>
    </View>
  );
});

function ClippedInkCircle({
  clipId,
  fill,
  inkX,
  inkY,
  inkRadius,
  inkOpacity,
}: {
  clipId: string;
  fill: string;
  inkX: SharedValue<number>;
  inkY: SharedValue<number>;
  inkRadius: SharedValue<number>;
  inkOpacity: SharedValue<number>;
}) {
  const animatedProps = useAnimatedProps(() => ({
    cx: inkX.value,
    cy: inkY.value,
    r: inkRadius.value,
    fillOpacity: inkOpacity.value,
  }));

  return (
    <AnimatedCircle
      clipPath={`url(#${clipId})`}
      fill={fill}
      cx={50}
      cy={50}
      r={0}
      fillOpacity={0}
      animatedProps={animatedProps}
    />
  );
}

const styles = StyleSheet.create({
  fill: {
    position: "absolute",
    top: 0,
    left: 0,
  },
});
