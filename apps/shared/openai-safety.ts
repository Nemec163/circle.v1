import { buildModerationCategoryList } from './auto-moderation.js';

export type OpenAiModerationInput =
  | {
      text: string;
      type: 'text';
    }
  | {
      url: string;
      type: 'image_url';
    };

export type NormalizedModerationResult = {
  categories: ReturnType<typeof buildModerationCategoryList>;
  flagged: boolean;
};

type ModerationApiResponse = {
  results?: Array<{
    categories?: Record<string, boolean>;
    category_scores?: Record<string, number>;
    flagged?: boolean;
  }>;
};

type TranscriptionApiResponse = {
  text?: string;
};

type OpenAiSafetyRequestOptions = {
  signal?: AbortSignal;
};

export async function moderateWithOpenAI(
  apiKey: string,
  input: OpenAiModerationInput[],
  fetchImpl: typeof fetch = fetch,
  options: OpenAiSafetyRequestOptions = {},
) {
  const response = await fetchImpl('https://api.openai.com/v1/moderations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'omni-moderation-latest',
      input: input.map((item) =>
        item.type === 'text'
          ? {
              text: item.text,
              type: 'text',
            }
          : {
              image_url: {
                url: item.url,
              },
              type: 'image_url',
            },
      ),
    }),
    signal: options.signal,
  });

  if (!response.ok) {
    throw new Error(
      `OpenAI moderation request failed with ${response.status}.`,
    );
  }

  const payload = (await response.json()) as ModerationApiResponse;

  return (payload.results ?? []).map((result) => ({
    categories: buildModerationCategoryList({
      categories: result.categories,
      categoryScores: result.category_scores,
    }),
    flagged: Boolean(result.flagged),
  })) satisfies NormalizedModerationResult[];
}

export async function transcribeAudioWithOpenAI(
  apiKey: string,
  params: {
    audioBytes: Buffer;
    fileName: string;
    mimeType: string;
  },
  fetchImpl: typeof fetch = fetch,
  options: OpenAiSafetyRequestOptions = {},
) {
  const file = new File([params.audioBytes], params.fileName, {
    type: params.mimeType,
  });
  const formData = new FormData();

  formData.set('model', 'gpt-4o-mini-transcribe');
  formData.set('file', file);
  formData.set('response_format', 'json');

  const response = await fetchImpl(
    'https://api.openai.com/v1/audio/transcriptions',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: formData,
      signal: options.signal,
    },
  );

  if (!response.ok) {
    throw new Error(
      `OpenAI transcription request failed with ${response.status}.`,
    );
  }

  const payload = (await response.json()) as TranscriptionApiResponse;
  return typeof payload.text === 'string' ? payload.text.trim() : '';
}
