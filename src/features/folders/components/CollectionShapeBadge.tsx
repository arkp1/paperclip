import { StyleSheet, View } from "react-native";

export type CollectionTileShape = "squircle" | "cookie9" | "gem" | "ghostish";

type CollectionShapeSurfaceProps = {
  shape: CollectionTileShape;
  width: number;
  height: number;
  fill: string;
  cutoutColor?: string;
};

const COOKIE9_LOBES = 9;

/**
 * Renders all 4 full-tile Material 3 Expressive silhouettes inside the same
 * centered 1:1 undistorted square coordinate space (`s = min(width, height)`)
 * using pure React Native views (`react-native-svg` is not installed):
 * - `squircle`: `x: 4.5..95.5, y: 4.5..95.5` (`0.91s`)
 * - `cookie9`: `R_out = 0.455s, R_in ≈ 0.416s` (centered)
 * - `gem`: upright rounded hexagon (`x: 7..93, y: 2.4..97.6`, `cornerR = 0.135s`)
 * - `ghostish`: `x: 8..92, y: 6..94` (`0.84s × 0.88s`) + concave bottom arch
 */
export function CollectionShapeSurface({
  shape,
  width,
  height,
  fill,
  cutoutColor = "#FFFFFF",
}: CollectionShapeSurfaceProps) {
  const s = Math.min(width, height);
  const offsetX = (width - s) / 2;
  const offsetY = (height - s) / 2;

  if (shape === "cookie9") {
    // 9-sided cookie: orbitR = 0.265s, lobeR = 0.19s
    // Outer radius = 0.455s, valley radius ≈ 0.416s
    const cx = s / 2;
    const cy = s / 2;
    const orbitR = s * 0.265;
    const lobeR = s * 0.19;
    const lobeD = lobeR * 2;
    const coreR = s * 0.415;

    const lobes: { left: number; top: number }[] = [];
    for (let i = 0; i < COOKIE9_LOBES; i += 1) {
      const angle = (i / COOKIE9_LOBES) * Math.PI * 2 - Math.PI / 2;
      lobes.push({
        left: cx + orbitR * Math.cos(angle) - lobeR,
        top: cy + orbitR * Math.sin(angle) - lobeR,
      });
    }

    return (
      <View
        pointerEvents="none"
        style={[styles.fill, { width, height }]}
        accessible={false}
      >
        <View
          style={{
            position: "absolute",
            left: offsetX,
            top: offsetY,
            width: s,
            height: s,
          }}
        >
          <View
            style={[
              styles.absolute,
              {
                left: cx - coreR,
                top: cy - coreR,
                width: coreR * 2,
                height: coreR * 2,
                borderRadius: coreR,
                backgroundColor: fill,
              },
            ]}
          />
          {lobes.map((lobe, index) => (
            <View
              key={index}
              style={[
                styles.absolute,
                {
                  left: lobe.left,
                  top: lobe.top,
                  width: lobeD,
                  height: lobeD,
                  borderRadius: lobeR,
                  backgroundColor: fill,
                },
              ]}
            />
          ))}
        </View>
      </View>
    );
  }

  if (shape === "gem") {
    // Upright plump 6-sided rounded hexagon (vertices at -90° + k * 60°):
    // apothem = 0.43s (x: 7..93), cornerR = 0.135s -> apex y: 2.4..97.6
    const cx = s / 2;
    const cy = s / 2;
    const apothem = s * 0.43;
    const cornerR = s * 0.135;
    const cornerD = cornerR * 2;
    const cos30 = Math.cos((30 * Math.PI) / 180);
    const rCenter = (apothem - cornerR) / cos30;
    const edgeLen = rCenter; // 2 * rCenter * sin(30°) = rCenter
    const coreR = rCenter * 0.94;

    const vertices: { left: number; top: number }[] = [];
    const edges: {
      left: number;
      top: number;
      width: number;
      height: number;
      rotateDeg: number;
    }[] = [];

    for (let k = 0; k < 6; k += 1) {
      const vRad = ((-90 + k * 60) * Math.PI) / 180;
      vertices.push({
        left: cx + rCenter * Math.cos(vRad) - cornerR,
        top: cy + rCenter * Math.sin(vRad) - cornerR,
      });

      const normalDeg = -60 + k * 60;
      const nRad = (normalDeg * Math.PI) / 180;
      const edgeW = edgeLen + 2;
      const edgeH = apothem;
      const midX = cx + (apothem / 2) * Math.cos(nRad);
      const midY = cy + (apothem / 2) * Math.sin(nRad);
      edges.push({
        left: midX - edgeW / 2,
        top: midY - edgeH / 2,
        width: edgeW,
        height: edgeH,
        rotateDeg: normalDeg - 90,
      });
    }

    return (
      <View
        pointerEvents="none"
        style={[styles.fill, { width, height }]}
        accessible={false}
      >
        <View
          style={{
            position: "absolute",
            left: offsetX,
            top: offsetY,
            width: s,
            height: s,
          }}
        >
          {/* Solid interior core */}
          <View
            style={[
              styles.absolute,
              {
                left: cx - coreR,
                top: cy - coreR,
                width: coreR * 2,
                height: coreR * 2,
                borderRadius: coreR,
                backgroundColor: fill,
              },
            ]}
          />
          {/* 6 flat tangent edge strips */}
          {edges.map((edge, index) => (
            <View
              key={`edge-${index}`}
              style={[
                styles.absolute,
                {
                  left: edge.left,
                  top: edge.top,
                  width: edge.width,
                  height: edge.height,
                  backgroundColor: fill,
                  transform: [{ rotate: `${edge.rotateDeg}deg` }],
                },
              ]}
            />
          ))}
          {/* 6 soft rounded vertex circles */}
          {vertices.map((vertex, index) => (
            <View
              key={`v-${index}`}
              style={[
                styles.absolute,
                {
                  left: vertex.left,
                  top: vertex.top,
                  width: cornerD,
                  height: cornerD,
                  borderRadius: cornerR,
                  backgroundColor: fill,
                },
              ]}
            />
          ))}
        </View>
      </View>
    );
  }

  if (shape === "ghostish") {
    // Optical bounds: x: 8..92 (0.84s), y: 6..94 (0.88s)
    const bodyW = Math.round(s * 0.84);
    const bodyH = Math.round(s * 0.88);
    const domeR = Math.round(bodyW / 2);
    const footR = Math.round(bodyW * 0.19);
    const archW = Math.round(bodyW * 0.62);
    const archH = archW;
    const archLift = Math.round(bodyH * 0.085);

    return (
      <View
        pointerEvents="none"
        style={[styles.fillCenter, { width, height }]}
        accessible={false}
      >
        <View
          style={{
            width: bodyW,
            height: bodyH,
            backgroundColor: fill,
            borderTopLeftRadius: domeR,
            borderTopRightRadius: domeR,
            borderBottomLeftRadius: footR,
            borderBottomRightRadius: footR,
            overflow: "hidden",
          }}
        >
          <View
            style={[
              styles.absolute,
              {
                left: (bodyW - archW) / 2,
                bottom: -(archH - archLift),
                width: archW,
                height: archH,
                borderRadius: archW / 2,
                backgroundColor: cutoutColor,
              },
            ]}
          />
        </View>
      </View>
    );
  }

  // Squircle (All bookmarks): x: 4.5..95.5, y: 4.5..95.5 (0.91s) inside 1:1 frame
  const sqSize = Math.round(s * 0.91);
  const squircleRadius = Math.round(sqSize * 0.28);
  return (
    <View
      pointerEvents="none"
      style={[styles.fillCenter, { width, height }]}
      accessible={false}
    >
      <View
        style={{
          width: sqSize,
          height: sqSize,
          backgroundColor: fill,
          borderRadius: squircleRadius,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  fillCenter: {
    position: "absolute",
    top: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  absolute: {
    position: "absolute",
  },
});
