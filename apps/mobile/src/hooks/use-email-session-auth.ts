import { useMutation, useQueryClient } from '@tanstack/react-query';

import { applySessionTransition } from '../lib/apply-session-transition';
import { loginEmailSession, registerEmailSession } from '../lib/session-claim';
import { useMobileShellStore } from '../store/mobile-shell-store';

export type EmailSessionAuthMode = 'login' | 'register';

export type EmailSessionAuthVariables = {
  displayName?: string;
  email: string;
  mode: EmailSessionAuthMode;
  password: string;
};

export function useEmailSessionAuth() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (variables: EmailSessionAuthVariables) => {
      const previousToken = useMobileShellStore.getState().sessionToken;
      const response =
        variables.mode === 'register'
          ? await registerEmailSession({
              displayName: variables.displayName,
              email: variables.email,
              password: variables.password,
            })
          : await loginEmailSession({
              email: variables.email,
              password: variables.password,
            });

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
