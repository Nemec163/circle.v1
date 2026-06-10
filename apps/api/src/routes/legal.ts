import type { FastifyInstance } from 'fastify';

type LegalSection = {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
};

type LegalPage = {
  description: string;
  sections: LegalSection[];
  title: string;
  updatedAt: string;
};

const supportEmail = 'support@circle.app';

const pages = {
  '/community-guidelines': {
    title: 'Circle Community Guidelines',
    description:
      'Rules for keeping Circle safe, simple, and reviewable during beta.',
    updatedAt: '2026-06-10',
    sections: [
      {
        heading: 'Core Rules',
        bullets: [
          'Share only video you have the right to post.',
          'Do not harass, threaten, exploit, impersonate, or dox other people.',
          'Do not upload sexual, exploitative, hateful, violent, or illegal content.',
          'Do not spam, scam, manipulate moderation, or bypass safety controls.',
        ],
      },
      {
        heading: 'Privacy And Safety',
        bullets: [
          'Do not publish private personal information about another person.',
          'Do not upload content involving exploitation or sexualized minor content.',
          'Do not encourage self-harm, real-world violence, or dangerous illegal activity.',
        ],
      },
      {
        heading: 'Reporting And Appeals',
        paragraphs: [
          'Use the in-app report flow when a circle needs review. Reports are private and become part of the moderation queue.',
          `Private beta appeals and safety questions are handled through ${supportEmail}.`,
        ],
      },
      {
        heading: 'Moderation',
        paragraphs: [
          'Circle may publish, hide, reject, or remove uploads to protect users and comply with platform rules.',
          'Uploads can remain visible to the uploader while public visibility is still under review.',
        ],
      },
      {
        heading: 'Enforcement',
        paragraphs: [
          'Moderators may reject an upload, hide it from the public feed, preserve evidence for safety review, or ban abusive sessions.',
        ],
      },
    ],
  },
  '/privacy': {
    title: 'Circle Privacy Policy',
    description:
      'How Circle processes data needed to operate short-video upload, playback, moderation, and support.',
    updatedAt: '2026-06-10',
    sections: [
      {
        heading: 'Data We Process',
        bullets: [
          'Account, anonymous session, and token-hash records.',
          'Device and app information needed to run the service.',
          'Uploaded videos, thumbnails, playback metadata, and moderation state.',
          'Push notification tokens, reports, support messages, audit logs, telemetry, and crash reports.',
        ],
      },
      {
        heading: 'Why We Process It',
        bullets: [
          'Operate feed, recording, upload, notification, and account flows.',
          'Prevent abuse and review potentially harmful content.',
          'Debug crashes, service failures, and delivery issues.',
          'Respond to support, privacy, and safety requests.',
        ],
      },
      {
        heading: 'Service Providers',
        paragraphs: [
          'Circle may rely on providers for video upload, processing, playback, app distribution, push delivery, database, queue, hosting, monitoring, and moderation tooling.',
          'Providers should receive only the data needed to perform those services.',
        ],
      },
      {
        heading: 'Retention And Controls',
        paragraphs: [
          'Circle keeps data only as long as needed for product operation, moderation, abuse prevention, legal obligations, and support.',
          'Rejected, failed, hidden, or stale uploads may be cleaned up according to retention rules. Audit and abuse-prevention records may be kept longer where needed for safety or compliance.',
          `Contact ${supportEmail} for support or privacy requests during beta.`,
        ],
      },
      {
        heading: 'Children',
        paragraphs: [
          'Circle is not intended for children under the applicable minimum age for the release market.',
          'Content involving exploitation or sexualized minor content is prohibited and escalated immediately.',
        ],
      },
      {
        heading: 'International And Legal Requests',
        paragraphs: [
          'If users in the EU, UK, or similar jurisdictions are in scope, Circle will handle privacy rights and lawful-basis documentation as part of beta operations.',
        ],
      },
    ],
  },
  '/support': {
    title: 'Circle Support',
    description: 'How to contact Circle during private beta.',
    updatedAt: '2026-06-10',
    sections: [
      {
        heading: 'Contact',
        paragraphs: [
          `For support, privacy, moderation, or safety questions, email ${supportEmail}.`,
          'Include the device, approximate time, upload status, and a short description of what happened when reporting an issue.',
        ],
      },
      {
        heading: 'Urgent Safety Issues',
        paragraphs: [
          'Use the in-app report flow for a specific circle when possible. Reports preserve the upload context for moderators.',
        ],
      },
    ],
  },
  '/terms': {
    title: 'Circle Terms Of Service',
    description:
      'The terms for using Circle during private beta and store review.',
    updatedAt: '2026-06-10',
    sections: [
      {
        heading: 'Acceptance And Eligibility',
        paragraphs: [
          'By using Circle, users agree to these terms and the Circle Community Guidelines.',
          'Users must meet the minimum age and legal requirements for their release market.',
        ],
      },
      {
        heading: 'User Content',
        paragraphs: [
          'Users keep ownership of the content they create, subject to the rights Circle needs to host, process, moderate, and display that content.',
          'Users may not upload content they do not have the right to share.',
        ],
      },
      {
        heading: 'Prohibited Behavior',
        bullets: [
          'Upload illegal or harmful content.',
          'Harass, threaten, impersonate, or exploit others.',
          'Publish private personal information.',
          'Spam, scam, or abuse the service.',
          'Try to bypass moderation or safety controls.',
        ],
      },
      {
        heading: 'Moderation And Enforcement',
        bullets: [
          'Circle may approve, hide, reject, remove, or preserve uploads for safety and compliance.',
          'Circle may suspend or ban abusive sessions.',
          'Circle may preserve audit records for moderation, abuse prevention, support, and legal compliance.',
        ],
      },
      {
        heading: 'Termination',
        paragraphs: [
          'Circle may suspend or terminate access for terms violations, abuse of the service, or legal or safety reasons.',
        ],
      },
      {
        heading: 'Beta Availability',
        paragraphs: [
          'Circle is provided on an evolving beta basis. Features may change, pause, or be removed during private beta operations or incident response.',
          'Circle is provided as is and as available to the extent permitted by law.',
          `Contact ${supportEmail} with terms or support questions.`,
        ],
      },
    ],
  },
} satisfies Record<string, LegalPage>;

export async function registerLegalRoutes(app: FastifyInstance) {
  for (const [path, page] of Object.entries(pages)) {
    app.get(path, async (_request, reply) =>
      reply
        .header('Cache-Control', 'public, max-age=300')
        .type('text/html; charset=utf-8')
        .send(renderLegalPage(page)),
    );
  }
}

function renderLegalPage(page: LegalPage) {
  const sections = page.sections
    .map((section) => {
      const paragraphs =
        section.paragraphs
          ?.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
          .join('') ?? '';
      const bullets =
        section.bullets && section.bullets.length > 0
          ? `<ul>${section.bullets
              .map((bullet) => `<li>${escapeHtml(bullet)}</li>`)
              .join('')}</ul>`
          : '';

      return `<section><h2>${escapeHtml(section.heading)}</h2>${paragraphs}${bullets}</section>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(page.title)}</title>
  <meta name="description" content="${escapeHtml(page.description)}">
</head>
<body>
  <main>
    <p>Circle</p>
    <h1>${escapeHtml(page.title)}</h1>
    <p>${escapeHtml(page.description)}</p>
    <p>Last updated: <time datetime="${escapeHtml(page.updatedAt)}">${escapeHtml(page.updatedAt)}</time></p>
    ${sections}
  </main>
</body>
</html>`;
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
