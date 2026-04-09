import { useMutation } from '@tanstack/react-query';

import {
  registerSessionPushToken,
  type PushRegistrationResult,
} from '../lib/push-notifications';

export function useRegisterPushToken() {
  return useMutation<PushRegistrationResult>({
    mutationFn: () => registerSessionPushToken(),
  });
}
