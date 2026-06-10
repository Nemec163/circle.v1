'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { banSession, moderateUpload } from '../api';
import { getAdminSession } from '../auth';

export async function moderateAction(formData: FormData) {
  const session = await getAdminSession();

  if (!session) {
    redirect('/sign-in');
  }

  const uploadId = String(formData.get('uploadId') ?? '');
  const action = String(formData.get('action') ?? '');

  if (
    uploadId.length === 0 ||
    (action !== 'approve' && action !== 'hide' && action !== 'reject')
  ) {
    return;
  }

  await moderateUpload({
    action,
    actorId: session.email,
    uploadId,
  });
  revalidatePath('/moderation');
  revalidatePath(`/uploads/${uploadId}`);
}

export async function banAction(formData: FormData) {
  const session = await getAdminSession();

  if (!session) {
    redirect('/sign-in');
  }

  const sessionId = String(formData.get('sessionId') ?? '');
  const uploadId = String(formData.get('uploadId') ?? '');

  if (sessionId.length === 0) {
    return;
  }

  await banSession({
    actorId: session.email,
    sessionId,
  });
  revalidatePath('/moderation');

  if (uploadId.length > 0) {
    revalidatePath(`/uploads/${uploadId}`);
  }
}
