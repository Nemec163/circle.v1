import { describe, expect, it } from 'vitest';

import {
  buildReportReasonOptions,
  limitReportDetailsInput,
  normalizeReportDetails,
  REPORT_DETAILS_MAX_LENGTH,
} from './report-flow';

describe('report flow helpers', () => {
  it('maps runtime config reasons into stable selectable options', () => {
    expect(
      buildReportReasonOptions([
        ' spam ',
        'self_harm',
        '',
        'SPAM',
        'harassment-or-bullying',
      ]),
    ).toEqual([
      { label: 'Spam', value: 'spam' },
      { label: 'Self harm', value: 'self_harm' },
      {
        label: 'Harassment or bullying',
        value: 'harassment-or-bullying',
      },
    ]);
  });

  it('keeps optional report details inside the API limit', () => {
    const oversizedDetails = 'x'.repeat(REPORT_DETAILS_MAX_LENGTH + 25);

    expect(limitReportDetailsInput(oversizedDetails)).toHaveLength(
      REPORT_DETAILS_MAX_LENGTH,
    );
    expect(normalizeReportDetails(`  ${oversizedDetails}  `)).toHaveLength(
      REPORT_DETAILS_MAX_LENGTH,
    );
    expect(normalizeReportDetails('   ')).toBeUndefined();
  });
});
