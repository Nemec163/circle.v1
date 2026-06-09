import type { Config } from '@circle/contracts';

export const REPORT_DETAILS_MAX_LENGTH = 500;

export type ReportReasonOption = {
  label: string;
  value: string;
};

export function buildReportReasonOptions(
  reportReasons: Config['moderation']['reportReasons'] | null | undefined,
): ReportReasonOption[] {
  const seenReasons = new Set<string>();

  return (reportReasons ?? []).flatMap((reason) => {
    const value = reason.trim();

    if (!value) {
      return [];
    }

    const dedupeKey = value.toLocaleLowerCase();

    if (seenReasons.has(dedupeKey)) {
      return [];
    }

    seenReasons.add(dedupeKey);

    return [
      {
        label: formatReportReasonLabel(value),
        value,
      },
    ];
  });
}

export function limitReportDetailsInput(value: string): string {
  return value.length > REPORT_DETAILS_MAX_LENGTH
    ? value.slice(0, REPORT_DETAILS_MAX_LENGTH)
    : value;
}

export function normalizeReportDetails(value: string): string | undefined {
  const details = limitReportDetailsInput(value.trim());

  return details.length > 0 ? details : undefined;
}

function formatReportReasonLabel(value: string): string {
  const normalized = value.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

  return normalized.charAt(0).toLocaleUpperCase() + normalized.slice(1);
}
