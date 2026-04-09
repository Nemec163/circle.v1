import { useMutation, useQueryClient } from '@tanstack/react-query';

import { mobileApiClient } from '../lib/circle-api-client';
import { useMobileShellStore } from '../store/mobile-shell-store';

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  const sessionToken = useMobileShellStore((state) => state.sessionToken);

  return useMutation({
    mutationFn: (notificationId: string) =>
      mobileApiClient.markNotificationRead(notificationId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['notifications', sessionToken],
      });
    },
  });
}
