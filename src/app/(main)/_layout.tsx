import { usePathname, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { BackHandler, View } from "react-native";

import { MainPager } from "@/features/navigation/MainPager";
import { SaveLinkSheet } from "@/features/save-link/components/SaveLinkSheet";
import { requestCreateFolder } from "@/features/folders/createFolderEvents";
import { FloatingSaveButton } from "@/shared/ui/FloatingSaveButton";
import { FloatingSearchButton } from "@/shared/ui/FloatingSearchButton";
import { useTheme } from "@/theme";

export default function MainLayout() {
  const { theme } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const [saveVisible, setSaveVisible] = useState(false);
  const fabMode =
    pathname === "/settings"
      ? "hidden"
      : pathname === "/folders"
        ? "create"
        : "save";

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (pathname === "/folders" || pathname === "/settings") {
          router.navigate("/");
          return true;
        }
        if (pathname === "/") {
          BackHandler.exitApp();
          return true;
        }
        if (!router.canGoBack()) {
          router.replace("/");
          return true;
        }
        return false;
      }
    );
    return () => subscription.remove();
  }, [pathname, router]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <MainPager />

      {pathname === "/" ? (
        <FloatingSearchButton onPress={() => router.push("/search")} />
      ) : null}

      <FloatingSaveButton
        mode={fabMode}
        onPress={() => {
          if (fabMode === "create") {
            requestCreateFolder();
          } else {
            setSaveVisible(true);
          }
        }}
      />
      <SaveLinkSheet
        visible={saveVisible}
        onClose={() => setSaveVisible(false)}
        onSaved={() => {
          setSaveVisible(false);
        }}
      />
    </View>
  );
}
