import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";

import { AppDialog, type DialogTone } from "@/shared/ui/AppDialog";
import { Button } from "@/shared/ui/Button";
import type { IconName } from "@/shared/ui/icons";
import { haptics } from "@/shared/utils/haptics";
import { styles } from "@/styles/shared/ui/AppDialog.styles";
import { motion } from "@/theme";

export type AppAlertButton = {
  text: string;
  style?: "default" | "cancel" | "destructive";
  onPress?: () => void | Promise<void>;
};

export type AppAlertOptions = {
  icon?: IconName;
  tone?: DialogTone;
  contextBadge?: ReactNode;
};

type AppAlertRequest = {
  title: string;
  message?: string;
  buttons?: AppAlertButton[];
  options?: AppAlertOptions;
};

type Listener = (request: AppAlertRequest) => void;

let listener: Listener | null = null;

/** App-themed replacement for React Native's Alert.alert. */
export const appAlert = {
  alert(
    title: string,
    message?: string,
    buttons?: AppAlertButton[],
    options?: AppAlertOptions
  ): void {
    listener?.({ title, message, buttons, options });
  },
};

function inferPresentation(
  title: string,
  buttons: AppAlertButton[],
  options?: AppAlertOptions
): { icon?: IconName; tone: DialogTone } {
  const hasDestructive = buttons.some(
    (button) => button.style === "destructive"
  );
  if (options?.tone || options?.icon) {
    return {
      tone: options.tone ?? (hasDestructive ? "destructive" : "default"),
      icon: options.icon,
    };
  }
  const lower = title.toLowerCase();
  if (hasDestructive) {
    if (lower.includes("vault") || lower.includes("reset")) {
      return { tone: "destructive", icon: "shield-alert-outline" };
    }
    if (lower.includes("delete") || lower.includes("remove")) {
      return { tone: "destructive", icon: "delete-outline" };
    }
    return { tone: "destructive", icon: "alert-circle-outline" };
  }
  if (lower.includes("private") || lower.includes("vault")) {
    return { tone: "accent", icon: "shield-lock-outline" };
  }
  if (lower.includes("error") || lower.includes("couldn’t") || lower.includes("could not") || lower.includes("incomplete")) {
    return { tone: "destructive", icon: "alert-circle-outline" };
  }
  return { tone: "accent", icon: "information-outline" };
}

function getButtonVariant(style?: AppAlertButton["style"]) {
  if (style === "destructive") {
    return "destructive" as const;
  }
  if (style === "cancel") {
    return "subtle" as const;
  }
  return "filled" as const;
}

function isPromiseLike(value: unknown): value is Promise<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

export function AppAlertHost() {
  const [request, setRequest] = useState<AppAlertRequest | null>(null);
  const [visible, setVisible] = useState(false);
  const [busyIndex, setBusyIndex] = useState<number | null>(null);
  const activeRef = useRef(false);
  const visibleRef = useRef(false);
  const busyRef = useRef(false);
  const queueRef = useRef<AppAlertRequest[]>([]);
  const mountedRef = useRef(true);
  const dismissFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearDismissFallback = useCallback(() => {
    if (dismissFallbackRef.current) {
      clearTimeout(dismissFallbackRef.current);
      dismissFallbackRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearDismissFallback();
    };
  }, [clearDismissFallback]);

  const presentNext = useCallback(() => {
    if (!mountedRef.current || activeRef.current) {
      return;
    }
    const next = queueRef.current.shift();
    if (!next) {
      return;
    }
    clearDismissFallback();
    activeRef.current = true;
    visibleRef.current = true;
    busyRef.current = false;
    setBusyIndex(null);
    setRequest(next);
    setVisible(true);
  }, [clearDismissFallback]);

  useEffect(() => {
    listener = (next) => {
      // Queue follow-up alerts whenever another dialog is open or still exiting
      // so Android never races two transitions on the same Modal window.
      if (activeRef.current || visibleRef.current) {
        queueRef.current.push(next);
        return;
      }
      clearDismissFallback();
      activeRef.current = true;
      visibleRef.current = true;
      busyRef.current = false;
      setBusyIndex(null);
      setRequest(next);
      setVisible(true);
    };
    return () => {
      listener = null;
    };
  }, [clearDismissFallback]);

  const handleDismiss = useCallback(() => {
    clearDismissFallback();
    activeRef.current = false;
    visibleRef.current = false;
    busyRef.current = false;
    if (!mountedRef.current) {
      return;
    }
    setBusyIndex(null);
    if (queueRef.current.length === 0) {
      setRequest(null);
    }
    presentNext();
  }, [clearDismissFallback, presentNext]);

  const buttons =
    request?.buttons && request.buttons.length > 0
      ? request.buttons
      : request
        ? [{ text: "OK", style: "default" as const }]
        : [];

  const { icon, tone } = request
    ? inferPresentation(request.title, buttons, request.options)
    : { icon: undefined, tone: "default" as DialogTone };

  const dismiss = useCallback(() => {
    visibleRef.current = false;
    busyRef.current = false;
    setVisible(false);
    // Guarantee the alert host unlocks even if Modal onDismiss is dropped.
    clearDismissFallback();
    dismissFallbackRef.current = setTimeout(() => {
      dismissFallbackRef.current = null;
      handleDismiss();
    }, motion.dialogOut + 250);
  }, [clearDismissFallback, handleDismiss]);

  const handleButtonPress = (button: AppAlertButton, index: number) => {
    if (busyRef.current || !visibleRef.current) {
      return;
    }
    if (button.style === "destructive") {
      haptics.warning();
    } else if (button.style !== "cancel") {
      haptics.light();
    }

    if (!button.onPress) {
      dismiss();
      return;
    }

    let result: void | Promise<void>;
    try {
      result = button.onPress();
    } catch (error) {
      console.warn("[app-alert]", button.text, error);
      dismiss();
      return;
    }

    if (isPromiseLike(result)) {
      busyRef.current = true;
      setBusyIndex(index);
      void Promise.resolve(result)
        .catch((error: unknown) => {
          console.warn("[app-alert]", button.text, error);
        })
        .finally(() => {
          if (mountedRef.current) {
            dismiss();
          }
        });
      return;
    }

    dismiss();
  };

  const cancelIndex = buttons.findIndex((button) => button.style === "cancel");
  const primaryIndex = buttons.findIndex((button) => button.style !== "cancel");
  const cancelButton = cancelIndex >= 0 ? buttons[cancelIndex] : undefined;
  const primaryButton = primaryIndex >= 0 ? buttons[primaryIndex] : undefined;
  const useSideBySide =
    buttons.length === 2 &&
    Boolean(cancelButton) &&
    Boolean(primaryButton) &&
    buttons.every((button) => button.text.length <= 14);
  const isBusy = busyIndex !== null;

  return (
    <AppDialog
      visible={visible}
      onDismiss={handleDismiss}
      onRequestClose={() => {
        if (busyRef.current) {
          return;
        }
        if (cancelButton) {
          handleButtonPress(cancelButton, cancelIndex);
        } else {
          dismiss();
        }
      }}
      title={request?.title}
      description={request?.message}
      icon={icon}
      tone={tone}
      contextBadge={request?.options?.contextBadge}
      actions={
        useSideBySide && cancelButton && primaryButton ? (
          <View style={styles.actionsRow}>
            <View style={styles.actionCell}>
              <Button
                label={cancelButton.text}
                variant={getButtonVariant(cancelButton.style)}
                loading={busyIndex === cancelIndex}
                disabled={!visible || isBusy}
                onPress={() => handleButtonPress(cancelButton, cancelIndex)}
              />
            </View>
            <View style={styles.actionCell}>
              <Button
                label={primaryButton.text}
                variant={getButtonVariant(primaryButton.style)}
                loading={busyIndex === primaryIndex}
                disabled={!visible || isBusy}
                onPress={() => handleButtonPress(primaryButton, primaryIndex)}
              />
            </View>
          </View>
        ) : (
          <>
            {buttons.map((button, index) => (
              <Button
                key={`${button.text}-${index}`}
                label={button.text}
                variant={getButtonVariant(button.style)}
                loading={busyIndex === index}
                disabled={!visible || isBusy}
                onPress={() => handleButtonPress(button, index)}
              />
            ))}
          </>
        )
      }
    />
  );
}
