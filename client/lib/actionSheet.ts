import { ActionSheetIOS, Alert, Platform } from "react-native";

export interface ActionSheetOption {
  label: string;
  onPress: () => void;
  destructive?: boolean;
}

/**
 * The platform's own choice sheet: iOS's action sheet slides up from the
 * bottom, where the thumb is; Android falls back to an alert with buttons.
 */
export function showActionSheet(opts: {
  title?: string;
  message?: string;
  options: ActionSheetOption[];
  cancelLabel: string;
}): void {
  const { title, message, options, cancelLabel } = opts;
  if (Platform.OS === "ios") {
    const destructiveIndex = options.findIndex((o) => o.destructive);
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title,
        message,
        options: [...options.map((o) => o.label), cancelLabel],
        cancelButtonIndex: options.length,
        destructiveButtonIndex: destructiveIndex >= 0 ? destructiveIndex : undefined,
      },
      (index) => {
        if (index < options.length) options[index].onPress();
      },
    );
    return;
  }
  Alert.alert(title ?? "", message, [
    ...options.map((o) => ({
      text: o.label,
      style: o.destructive ? ("destructive" as const) : ("default" as const),
      onPress: o.onPress,
    })),
    { text: cancelLabel, style: "cancel" as const },
  ]);
}
