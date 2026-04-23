import { useMutation, useQueryClient } from '@tanstack/react-query';

import { applySessionTransition } from '../lib/apply-session-transition';
import {
  claimSessionWithProvider,
  type SessionClaimProvider,
} from '../lib/session-claim';
import { useMobileShellStore } from '../store/mobile-shell-store';

export function useClaimSession() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (provider: SessionClaimProvider) => {
      const previousToken = useMobileShellStore.getState().sessionToken;
      const response = await claimSessionWithProvider(provider);
      return {
        previousToken,
        response,
      };
    },
    onSuccess: async ({ previousToken, response }) => {
      await applySessionTransition(queryClient, response, previousToken);
    },
  });
}
