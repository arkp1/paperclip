import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

import { shapes } from "@/theme";

type SegmentedListGroupProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Stacks rows with the Material 3 Expressive 2px segmented gap so individual
 * rows styled via `getSegmentedItemRadius(index, count)` form one cohesive group.
 */
export function SegmentedListGroup({
  children,
  style,
}: SegmentedListGroupProps) {
  return <View style={[{ gap: shapes.groupGap }, style]}>{children}</View>;
}
