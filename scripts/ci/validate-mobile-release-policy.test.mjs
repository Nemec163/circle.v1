import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { validateMobileReleasePolicy } from './validate-mobile-release-policy.mjs';

const tempRoots = [];

describe('mobile release policy validator', () => {
  afterEach(() => {
    for (const root of tempRoots.splice(0)) {
      fs.rmSync(root, { force: true, recursive: true });
    }
  });

  it('accepts the canonical TestFlight CI/CD contract', () => {
    const root = createFixture();

    expect(validateMobileReleasePolicy(root)).toEqual([]);
  });

  it('rejects async or changelog-gated TestFlight release commands', () => {
    const root = createFixture({
      workflow: validWorkflow
        .replace('--wait', '--no-wait')
        .replace('--json', '--what-to-test "QA build"'),
    });

    expect(validateMobileReleasePolicy(root)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('forbidden "--no-wait"'),
        expect.stringContaining('forbidden "--what-to-test"'),
        expect.stringContaining('missing "--wait"'),
        expect.stringContaining('missing "--json"'),
      ]),
    );
  });

  it('requires agent-facing release instructions', () => {
    const root = createFixture({
      agents: '# Circle v1 Agent Implementation Guide\n',
    });

    expect(validateMobileReleasePolicy(root)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Mobile Release Contract For Agents'),
        expect.stringContaining('Required release evidence'),
      ]),
    );
  });
});

function createFixture(overrides = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'circle-release-policy-'));
  tempRoots.push(root);

  writeFixtureFile(
    root,
    '.github/workflows/dev-vps-deploy.yml',
    overrides.workflow ?? validWorkflow,
  );
  writeFixtureFile(
    root,
    'docs/mobile-dev-cicd.md',
    overrides.mobileCicd ?? validMobileCicd,
  );
  writeFixtureFile(root, 'AGENTS.md', overrides.agents ?? validAgents);
  writeFixtureFile(root, 'apps/mobile/eas.json', JSON.stringify(validEasJson));
  writeFixtureFile(root, 'apps/mobile/app.config.js', validAppConfig);

  return root;
}

function writeFixtureFile(root, relativePath, contents) {
  const absolutePath = path.join(root, relativePath);
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true });
  fs.writeFileSync(absolutePath, contents);
}

const validWorkflow = `
name: dev-vps-deploy
on:
  workflow_dispatch:
    inputs:
      force_mobile_ios_build:
        type: boolean
      testflight_ios_build_number:
        type: string
      assign_testflight_groups:
        type: boolean
jobs:
  mobile-ios-qa-build:
    timeout-minutes: 120
    steps:
      - name: Generate iOS QA signing credentials
        env:
          IOS_ALLOW_DISTRIBUTION_CERT_ROTATION: 'true'
          IOS_DISTRIBUTION_CERT_ROTATION_MAX_REVOKE: '2'
        run: node scripts/ci/create-eas-ios-local-credentials.mjs
      - name: Build and submit iOS QA binary
        run: |
          eas build \\
            --platform ios \\
            --profile "$MOBILE_QA_EAS_PROFILE" \\
            --auto-submit-with-profile "$MOBILE_QA_EAS_PROFILE" \\
            --non-interactive \\
            --wait \\
            --json
          echo "EAS_QA_IOS_BUILD_NUMBER=14" >> "$GITHUB_ENV"
      - name: Verify TestFlight processing
        env:
          ASC_ASSIGN_TIMEOUT_SECONDS: '2700'
        run: node scripts/ci/assign-testflight-build.mjs
  testflight-existing-build:
    if: github.event_name == 'workflow_dispatch' && inputs.testflight_ios_build_number != ''
    steps:
      - name: Inspect existing TestFlight build
        env:
          ASSIGN_TESTFLIGHT_GROUPS: false
        run: |
          export ASC_INSPECT_ONLY=true
          echo "EXPO_TESTFLIGHT_GROUPS is required when assign_testflight_groups=true."
          node scripts/ci/assign-testflight-build.mjs
`;

const validMobileCicd = `
# Mobile Dev iPhone CI/CD

## Agent-Safe Release Contract

Canonical release path:
- push to dev and wait for dev-vps-deploy.

Forbidden release paths:
- iOS simulator is not a TestFlight release path.
- Never use \`--no-wait\`.
- Never use \`--what-to-test\`.

Completion evidence:
- \`processingState=VALID\`
- \`internalBuildState=IN_BETA_TESTING\`
`;

const validAgents = `
# Circle v1 Agent Implementation Guide

## 17. Mobile Release Contract For Agents

Canonical iPhone QA release path:
- Follow \`docs/mobile-dev-cicd.md\` and \`dev-vps-deploy.yml\`.

Forbidden agent release paths:
- Do not use simulator or dev-client delivery as TestFlight release.

Required release evidence:
- \`processingState=VALID\`
- \`internalBuildState=IN_BETA_TESTING\`
`;

const validEasJson = {
  cli: {
    appVersionSource: 'remote',
  },
  build: {
    qa: {
      channel: 'qa',
      distribution: 'store',
      environment: 'preview',
    },
  },
  submit: {
    qa: {
      ios: {
        bundleIdentifier: 'com.nmc.circle.qa',
      },
    },
  },
};

const validAppConfig = `
export default {
  runtimeVersion: {
    policy: 'fingerprint',
  },
};

function resolveAppVariant(value) {
  if (!value && process.env.CI === 'true') {
    throw new Error('APP_VARIANT must be set to development, qa, or production in CI.');
  }
}

function assertRequiredReleaseConfig() {
  throw new Error('EXPO_PUBLIC_API_BASE_URL is required');
  throw new Error('EXPO_PUBLIC_EAS_PROJECT_ID is required');
}

function resolveBundleIdentifier(baseBundleIdentifier, variant) {
  switch (variant) {
    case 'qa':
      return \`\${baseBundleIdentifier}.qa\`;
    default:
      return baseBundleIdentifier;
  }
}
`;
