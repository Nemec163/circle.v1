#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export function validateMobileReleasePolicy(repoRoot = process.cwd()) {
  const failures = [];
  const workflowPath = '.github/workflows/dev-vps-deploy.yml';
  const mobileCicdPath = 'docs/mobile-dev-cicd.md';
  const agentsPath = 'AGENTS.md';
  const easJsonPath = 'apps/mobile/eas.json';
  const appConfigPath = 'apps/mobile/app.config.js';

  const workflow = readRequired(repoRoot, workflowPath, failures);
  const mobileCicd = readRequired(repoRoot, mobileCicdPath, failures);
  const agents = readRequired(repoRoot, agentsPath, failures);
  const easJson = readRequired(repoRoot, easJsonPath, failures);
  const appConfig = readRequired(repoRoot, appConfigPath, failures);

  if (workflow) {
    assertIncludes(
      failures,
      workflowPath,
      workflow,
      'force_mobile_ios_build',
      'manual QA TestFlight rebuild input must stay available',
    );
    assertIncludes(
      failures,
      workflowPath,
      workflow,
      'testflight_ios_build_number',
      'existing TestFlight build inspection input must stay available',
    );
    assertIncludes(
      failures,
      workflowPath,
      workflow,
      'assign_testflight_groups',
      'TestFlight group assignment must remain explicit',
    );
    assertNotIncludes(
      failures,
      workflowPath,
      workflow,
      '--no-wait',
      'QA TestFlight release must not finish after only queueing EAS work',
    );
    assertNotIncludes(
      failures,
      workflowPath,
      workflow,
      '--what-to-test',
      'EAS maps this to a submission changelog and can block non-Enterprise accounts',
    );

    const iosJob = extractBlock(
      workflow,
      /^ {2}mobile-ios-qa-build:/m,
      /^ {2}testflight-existing-build:/m,
    );
    if (!iosJob) {
      failures.push(`${workflowPath}: missing mobile-ios-qa-build job.`);
    } else {
      [
        'timeout-minutes: 120',
        'Generate iOS QA signing credentials',
        "IOS_ALLOW_DISTRIBUTION_CERT_ROTATION: 'true'",
        "IOS_DISTRIBUTION_CERT_ROTATION_MAX_REVOKE: '2'",
        'Build and submit iOS QA binary',
        'eas build',
        '--platform ios',
        '--profile "$MOBILE_QA_EAS_PROFILE"',
        '--auto-submit-with-profile "$MOBILE_QA_EAS_PROFILE"',
        '--non-interactive',
        '--wait',
        '--json',
        'Verify TestFlight processing',
        "ASC_ASSIGN_TIMEOUT_SECONDS: '2700'",
        'node scripts/ci/assign-testflight-build.mjs',
        'EAS_QA_IOS_BUILD_NUMBER',
      ].forEach((expected) => {
        assertIncludes(
          failures,
          `${workflowPath}:mobile-ios-qa-build`,
          iosJob,
          expected,
          'native QA lane must prove EAS build, submit, and TestFlight processing',
        );
      });
    }

    const inspectJob = extractBlock(
      workflow,
      /^ {2}testflight-existing-build:/m,
    );
    if (!inspectJob) {
      failures.push(`${workflowPath}: missing testflight-existing-build job.`);
    } else {
      [
        "github.event_name == 'workflow_dispatch'",
        "inputs.testflight_ios_build_number != ''",
        'ASSIGN_TESTFLIGHT_GROUPS',
        'ASC_INSPECT_ONLY=true',
        'EXPO_TESTFLIGHT_GROUPS is required when assign_testflight_groups=true.',
        'node scripts/ci/assign-testflight-build.mjs',
      ].forEach((expected) => {
        assertIncludes(
          failures,
          `${workflowPath}:testflight-existing-build`,
          inspectJob,
          expected,
          'existing build inspection must not create a new IPA',
        );
      });
    }
  }

  if (mobileCicd) {
    [
      '## Agent-Safe Release Contract',
      'Canonical release path',
      'Forbidden release paths',
      'Completion evidence',
      '`processingState=VALID`',
      '`internalBuildState=IN_BETA_TESTING`',
      '`--no-wait`',
      '`--what-to-test`',
      'iOS simulator is not a TestFlight release path',
    ].forEach((expected) => {
      assertIncludes(
        failures,
        mobileCicdPath,
        mobileCicd,
        expected,
        'mobile release runbook must keep agent-safe instructions explicit',
      );
    });
  }

  if (agents) {
    [
      '## 17. Mobile Release Contract For Agents',
      'Canonical iPhone QA release path',
      'Forbidden agent release paths',
      'Required release evidence',
      '`docs/mobile-dev-cicd.md`',
      '`dev-vps-deploy.yml`',
      '`processingState=VALID`',
      '`internalBuildState=IN_BETA_TESTING`',
    ].forEach((expected) => {
      assertIncludes(
        failures,
        agentsPath,
        agents,
        expected,
        'agent contract must prevent release-path drift',
      );
    });
  }

  if (easJson) {
    const config = parseJson(easJson, easJsonPath, failures);
    if (config) {
      assertEqual(
        failures,
        easJsonPath,
        config.cli?.appVersionSource,
        'remote',
        'EAS build numbers must remain remote-managed',
      );
      assertEqual(
        failures,
        easJsonPath,
        config.build?.qa?.distribution,
        'store',
        'QA iPhone release must be a store/TestFlight build',
      );
      assertEqual(
        failures,
        easJsonPath,
        config.build?.qa?.channel,
        'qa',
        'QA build must stay on the qa update channel',
      );
      assertEqual(
        failures,
        easJsonPath,
        config.build?.qa?.environment,
        'preview',
        'QA build must use the preview EAS environment',
      );
      assertEqual(
        failures,
        easJsonPath,
        config.submit?.qa?.ios?.bundleIdentifier,
        'com.nmc.circle.qa',
        'QA submit must target the QA bundle identifier',
      );
    }
  }

  if (appConfig) {
    [
      "policy: 'fingerprint'",
      "case 'qa':",
      'return `${baseBundleIdentifier}.qa`;',
      'APP_VARIANT must be set to development, qa, or production in CI.',
      'EXPO_PUBLIC_API_BASE_URL is required',
      'EXPO_PUBLIC_EAS_PROJECT_ID is required',
    ].forEach((expected) => {
      assertIncludes(
        failures,
        appConfigPath,
        appConfig,
        expected,
        'app config must keep QA/prod/development lanes separated',
      );
    });
  }

  return failures;
}

function readRequired(repoRoot, relativePath, failures) {
  const absolutePath = path.join(repoRoot, relativePath);
  try {
    return fs.readFileSync(absolutePath, 'utf8');
  } catch (error) {
    failures.push(
      `${relativePath}: required file is not readable (${error.message}).`,
    );
    return null;
  }
}

function parseJson(contents, label, failures) {
  try {
    return JSON.parse(contents);
  } catch (error) {
    failures.push(`${label}: invalid JSON (${error.message}).`);
    return null;
  }
}

function extractBlock(contents, startPattern, endPattern = null) {
  const start = contents.search(startPattern);
  if (start === -1) {
    return null;
  }

  if (!endPattern) {
    return contents.slice(start);
  }

  const rest = contents.slice(start + 1);
  const end = rest.search(endPattern);
  return end === -1
    ? contents.slice(start)
    : contents.slice(start, start + 1 + end);
}

function assertIncludes(failures, label, contents, expected, reason) {
  if (!contents.includes(expected)) {
    failures.push(`${label}: missing "${expected}" (${reason}).`);
  }
}

function assertNotIncludes(failures, label, contents, forbidden, reason) {
  if (contents.includes(forbidden)) {
    failures.push(`${label}: forbidden "${forbidden}" found (${reason}).`);
  }
}

function assertEqual(failures, label, actual, expected, reason) {
  if (actual !== expected) {
    failures.push(
      `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(
        actual,
      )} (${reason}).`,
    );
  }
}

const isEntrypoint = process.argv[1]
  ? path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  : false;

if (isEntrypoint) {
  const failures = validateMobileReleasePolicy(process.cwd());
  if (failures.length > 0) {
    console.error('Mobile release policy validation failed:');
    for (const failure of failures) {
      console.error(`- ${failure}`);
    }
    process.exitCode = 1;
  } else {
    console.log('Mobile release policy validation passed.');
  }
}
