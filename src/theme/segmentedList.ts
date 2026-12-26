export type SegmentedItemRadius = {
  borderTopLeftRadius: number;
  borderTopRightRadius: number;
  borderBottomLeftRadius: number;
  borderBottomRightRadius: number;
};

export const GROUP_OUTER_RADIUS = 22;
export const GROUP_INNER_RADIUS = 6;

/**
 * Returns Material 3 Expressive corner radii for an item inside a vertically
 * stacked segmented group:
 * - Single item: outerRadius on all 4 corners
 * - First item: outerRadius on top, innerRadius on bottom
 * - Middle item: innerRadius on all 4 corners
 * - Last item: innerRadius on top, outerRadius on bottom
 */
export function getSegmentedItemRadius(
  index: number,
  count: number,
  outerRadius: number = GROUP_OUTER_RADIUS,
  innerRadius: number = GROUP_INNER_RADIUS
): SegmentedItemRadius {
  if (count <= 1) {
    return {
      borderTopLeftRadius: outerRadius,
      borderTopRightRadius: outerRadius,
      borderBottomLeftRadius: outerRadius,
      borderBottomRightRadius: outerRadius,
    };
  }

  const isFirst = index <= 0;
  const isLast = index >= count - 1;
  const top = isFirst ? outerRadius : innerRadius;
  const bottom = isLast ? outerRadius : innerRadius;

  return {
    borderTopLeftRadius: top,
    borderTopRightRadius: top,
    borderBottomLeftRadius: bottom,
    borderBottomRightRadius: bottom,
  };
}
