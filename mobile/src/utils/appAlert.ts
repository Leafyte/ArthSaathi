import { create } from 'zustand';

export interface AppAlertButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

export interface AppAlertRequest {
  title: string;
  message?: string;
  buttons: AppAlertButton[];
}

interface AppAlertState {
  current: AppAlertRequest | null;
  queue: AppAlertRequest[];
  show: (req: AppAlertRequest) => void;
  dismiss: () => void;
}

export const useAppAlertStore = create<AppAlertState>((set, get) => ({
  current: null,
  queue: [],
  show: (req) => {
    const { current, queue } = get();
    if (!current) {
      set({ current: req });
    } else {
      set({ queue: [...queue, req] });
    }
  },
  dismiss: () => {
    const { queue } = get();
    if (queue.length > 0) {
      const [next, ...rest] = queue;
      set({ current: next, queue: rest });
    } else {
      set({ current: null });
    }
  },
}));

/**
 * Cross-platform alert & confirmation dialog that works identically on Web, Android, and iOS.
 * Drop-in replacement for React Native's Alert.alert (which is a no-op on react-native-web).
 */
export function appAlert(
  title: string,
  message?: string,
  buttons?: AppAlertButton[],
): void {
  const normalizedButtons: AppAlertButton[] =
    buttons && buttons.length > 0 ? buttons : [{ text: 'OK', style: 'default' }];

  useAppAlertStore.getState().show({
    title,
    message,
    buttons: normalizedButtons,
  });
}
