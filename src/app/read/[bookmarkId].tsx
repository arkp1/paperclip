import { useLocalSearchParams } from "expo-router";

import { ReaderScreen } from "@/features/reader/screens/ReaderScreen";

/**
 * Thin route wrapper for the distraction-free article reader.
 */
export default function ReaderRoute() {
  const { bookmarkId, title, domain } = useLocalSearchParams<{
    bookmarkId: string;
    title?: string;
    domain?: string;
  }>();

  if (!bookmarkId || Array.isArray(bookmarkId)) {
    return null;
  }

  return (
    <ReaderScreen
      bookmarkId={bookmarkId}
      previewTitle={typeof title === "string" ? title : undefined}
      previewDomain={typeof domain === "string" ? domain : undefined}
    />
  );
}
