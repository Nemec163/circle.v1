import type { PropsWithChildren } from 'react';
import { useEffect } from 'react';

import {
  focusManager,
  onlineManager,
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from '@tanstack/react-query';
import * as Network from 'expo-network';
import { usePathname, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { mobileApiClient } from '../lib/circle-api-client';
import { resolveNotificationHref } from '../lib/notification-deep-link';
import {
  supportsNotificationHandler,
  supportsNotificationResponseBridge,
} from '../lib/notification-runtime';
import {
  ensurePushNotificationsRegistered,
  extractNotificationDeepLink,
  extractNotificationId,
} from '../lib/push-notifications';
import { shouldRetryRequest } from '../lib/request-retry';
import { recordingDraftStorage } from '../lib/recording-draft-storage';
import { sessionStorage } from '../lib/session-storage';
import { uploadRecoveryStorage } from '../lib/upload-recovery-storage';
import { useMobileShellStore } from '../store/mobile-shell-store';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => shouldRetryRequest(failureCount, error),
      refetchOnReconnect: true,
      refetchOnWindowFocus: true,
    },
  },
});

if (supportsNotificationHandler(Platform.OS, Notifications)) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: false,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

function ShellBootstrap({ children }: PropsWithChildren) {
  const setHydrated = useMobileShellStore((state) => state.setHydrated);
  const setCurrentSession = useMobileShellStore(
    (state) => state.setCurrentSession,
  );
  const setLastUploadId = useMobileShellStore((state) => state.setLastUploadId);
  const setRecordingDraft = useMobileShellStore(
    (state) => state.setRecordingDraft,
  );
  const setOnboardingCompleted = useMobileShellStore(
    (state) => state.setOnboardingCompleted,
  );
  const setSessionToken = useMobileShellStore((state) => state.setSessionToken);
  const setUploadRecovery = useMobileShellStore(
    (state) => state.setUploadRecovery,
  );

  useEffect(() => {
    let mounted = true;

    const hydrate = async () => {
      let token: string | null = null;
      let session: ReturnType<
        typeof useMobileShellStore.getState
      >['currentSession'] = null;
      let uploads: Awaited<
        ReturnType<typeof uploadRecoveryStorage.getUploads>
      > = [];
      let recordingDraft: ReturnType<
        typeof useMobileShellStore.getState
      >['recordingDraft'] = null;
      let onboardingCompleted = false;

      try {
        token = await sessionStorage.getToken();
        session = await sessionStorage.getSession();
        uploads = await uploadRecoveryStorage.getUploads(token);
        recordingDraft = await recordingDraftStorage.getDraft();
        onboardingCompleted = await sessionStorage.getOnboardingCompleted();
      } catch (error) {
        console.warn('[shell-bootstrap]', {
          message:
            error instanceof Error
              ? error.message
              : 'Failed to restore local mobile state.',
        });
      }

      if (!mounted) {
        return;
      }

      setSessionToken(token);
      setCurrentSession(session);
      setUploadRecovery(uploads);
      setLastUploadId(uploads[0]?.uploadId ?? null);
      setRecordingDraft(recordingDraft);
      setOnboardingCompleted(onboardingCompleted);
      setHydrated(true);
    };

    void hydrate();

    return () => {
      mounted = false;
    };
  }, [
    setHydrated,
    setCurrentSession,
    setLastUploadId,
    setOnboardingCompleted,
    setRecordingDraft,
    setSessionToken,
    setUploadRecovery,
  ]);

  return children;
}

function RequiredEntryGate() {
  const hydrated = useMobileShellStore((state) => state.hydrated);
  const onboardingCompleted = useMobileShellStore(
    (state) => state.onboardingCompleted,
  );
  const sessionToken = useMobileShellStore((state) => state.sessionToken);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!hydrated) {
      return;
    }

    if (!onboardingCompleted && pathname !== '/onboarding') {
      router.replace('/onboarding');
      return;
    }

    if (
      onboardingCompleted &&
      !sessionToken &&
      pathname !== '/auth' &&
      pathname !== '/onboarding'
    ) {
      router.replace('/auth');
    }
  }, [hydrated, onboardingCompleted, pathname, router, sessionToken]);

  return null;
}

function QueryRuntimeBridge() {
  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }

    focusManager.setFocused(AppState.currentState === 'active');

    const subscription = AppState.addEventListener('change', (nextState) => {
      focusManager.setFocused(nextState === 'active');
    });

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') {
      return;
    }

    return onlineManager.setEventListener((setOnline) => {
      void Network.getNetworkStateAsync().then((networkState) => {
        setOnline(
          networkState.isConnected !== false &&
            networkState.isInternetReachable !== false,
        );
      });

      const subscription = Network.addNetworkStateListener((networkState) => {
        setOnline(
          networkState.isConnected !== false &&
            networkState.isInternetReachable !== false,
        );
      });

      return () => {
        subscription.remove();
      };
    });
  }, []);

  return null;
}

function PushRegistrationBridge() {
  const hydrated = useMobileShellStore((state) => state.hydrated);
  const sessionToken = useMobileShellStore((state) => state.sessionToken);

  useEffect(() => {
    if (!hydrated || !sessionToken) {
      return;
    }

    void ensurePushNotificationsRegistered({ promptIfNeeded: false });
  }, [hydrated, sessionToken]);

  return null;
}

function NotificationBridge() {
  const queryClient = useQueryClient();
  const router = useRouter();

  useEffect(() => {
    if (!supportsNotificationResponseBridge(Platform.OS, Notifications)) {
      return;
    }

    let mounted = true;

    const openFromNotificationData = async (
      data: unknown,
      clearLastResponse = false,
    ) => {
      const href = resolveNotificationHref(extractNotificationDeepLink(data));
      const notificationId = extractNotificationId(data);

      if (notificationId) {
        await mobileApiClient
          .markNotificationRead(notificationId)
          .catch(() => null);
        await queryClient.invalidateQueries({ queryKey: ['notifications'] });
      }

      if (href) {
        router.push(href);
      }

      if (clearLastResponse) {
        await Notifications.clearLastNotificationResponseAsync();
      }
    };

    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!mounted || !response) {
        return;
      }

      void openFromNotificationData(
        response.notification.request.content.data,
        true,
      );
    });

    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        void openFromNotificationData(
          response.notification.request.content.data,
        );
      },
    );

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, [queryClient, router]);

  return null;
}

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ShellBootstrap>
          <RequiredEntryGate />
          <QueryRuntimeBridge />
          <PushRegistrationBridge />
          <NotificationBridge />
          {children}
        </ShellBootstrap>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
