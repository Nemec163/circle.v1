#!/usr/bin/env node

import { createSign } from 'node:crypto';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const apiBaseUrl = 'https://api.appstoreconnect.apple.com';

let keyId;
let issuerId;
let privateKey;
let appId;
let buildNumber;
let groupNames;
let timeoutMs;
let pollIntervalMs;
let inspectOnly;
let token;

export async function main(env = process.env) {
  keyId = requireEnv(env, 'EXPO_ASC_KEY_ID');
  issuerId = requireEnv(env, 'EXPO_ASC_ISSUER_ID');
  privateKey = normalizePrivateKey(requireEnv(env, 'EXPO_ASC_API_KEY_P8'));
  appId = requireEnv(env, 'EXPO_ASC_APP_ID');
  buildNumber = requireEnv(env, 'ASC_BUILD_NUMBER');
  groupNames = parseCsv(
    env.ASC_BETA_GROUPS ?? env.EXPO_TESTFLIGHT_GROUPS ?? '',
  );
  timeoutMs = Number(env.ASC_ASSIGN_TIMEOUT_SECONDS ?? 20 * 60) * 1000;
  pollIntervalMs = Number(env.ASC_ASSIGN_POLL_INTERVAL_SECONDS ?? 30) * 1000;
  inspectOnly = parseBoolean(env.ASC_INSPECT_ONLY ?? '');

  token = createJwt();
  const build = await waitForBuild();

  if (inspectOnly) {
    const summary = await inspectTestFlightState(build);
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  }

  const groups = await resolveTargetGroups();

  await assignBuildToGroups(build.id, groups);

  const summary = {
    build: {
      id: build.id,
      number: build.attributes.version,
      processingState: build.attributes.processingState,
    },
    groups: groups.map(describeBetaGroup),
  };

  console.log(JSON.stringify(summary, null, 2));

  return summary;
}

async function inspectTestFlightState(build) {
  const groups = await listBetaGroups();
  let buildBetaDetail = null;
  let buildBetaDetailError = null;
  let assignedGroups = [];
  let assignedGroupsError = null;
  let assignedGroupsUnavailableReason = null;

  try {
    buildBetaDetail = await getBuildBetaDetail(build.id);
  } catch (error) {
    buildBetaDetailError =
      error instanceof Error ? error.message : String(error);
  }

  try {
    assignedGroups = await listBuildBetaGroups(build.id);
  } catch (error) {
    if (isBuildBetaGroupsReadUnsupported(error)) {
      assignedGroupsUnavailableReason =
        'App Store Connect does not expose direct build beta-group reads for this build relationship.';
    } else {
      assignedGroupsError =
        error instanceof Error ? error.message : String(error);
    }
  }

  return {
    build: describeBuild(build),
    ...(buildBetaDetail
      ? { buildBetaDetail: describeBuildBetaDetail(buildBetaDetail) }
      : {}),
    ...(buildBetaDetailError ? { buildBetaDetailError } : {}),
    allBetaGroups: groups.map(describeBetaGroup),
    autoAccessBetaGroups: groups
      .filter((group) => group.attributes.hasAccessToAllBuilds === true)
      .map(describeBetaGroup),
    assignableBetaGroups: groups
      .filter(isAssignableBetaGroup)
      .map(describeBetaGroup),
    assignedBetaGroups: assignedGroups.map(describeBetaGroup),
    ...(assignedGroupsUnavailableReason
      ? { assignedBetaGroupsUnavailableReason: assignedGroupsUnavailableReason }
      : {}),
    ...(assignedGroupsError
      ? { assignedBetaGroupsError: assignedGroupsError }
      : {}),
  };
}

function isBuildBetaGroupsReadUnsupported(error) {
  return (
    error instanceof AscRequestError &&
    error.status === 403 &&
    error.message.includes('/betaGroups') &&
    error.message.includes('GET_RELATED')
  );
}

async function waitForBuild() {
  const startedAt = Date.now();
  let lastState = 'UNKNOWN';

  while (Date.now() - startedAt <= timeoutMs) {
    const candidate = await findBuild();
    if (candidate) {
      lastState = candidate.attributes.processingState ?? 'UNKNOWN';

      if (lastState === 'VALID') {
        return candidate;
      }

      if (lastState === 'FAILED' || lastState === 'INVALID') {
        throw new Error(
          `App Store Connect build ${buildNumber} is ${lastState}.`,
        );
      }

      console.log(
        `Build ${buildNumber} is ${lastState}; waiting ${Math.round(
          pollIntervalMs / 1000,
        )}s.`,
      );
    } else {
      console.log(
        `Build ${buildNumber} is not visible in App Store Connect yet; waiting ${Math.round(
          pollIntervalMs / 1000,
        )}s.`,
      );
    }

    await sleep(pollIntervalMs);
  }

  throw new Error(
    `Timed out waiting for App Store Connect build ${buildNumber} to become VALID. Last state: ${lastState}.`,
  );
}

async function findBuild() {
  const params = new URLSearchParams({
    'filter[app]': appId,
    'filter[version]': buildNumber,
    limit: '10',
    sort: '-uploadedDate',
  });
  const response = await ascRequest(`/v1/builds?${params.toString()}`);
  return response.data?.[0] ?? null;
}

async function resolveTargetGroups() {
  const groups = await listBetaGroups();
  const assignableGroups = groups.filter(isAssignableBetaGroup);

  if (groupNames.length === 0) {
    if (assignableGroups.length === 0) {
      throw new Error(
        `No assignable external TestFlight beta groups found. Set EXPO_TESTFLIGHT_GROUPS to a specific group name if this build should be distributed manually. Available groups: ${formatGroupSummaries(
          groups,
        )}.`,
      );
    }

    console.log(
      `Defaulting to assignable external TestFlight groups: ${formatGroupNames(
        assignableGroups,
      )}.`,
    );
    return assignableGroups;
  }

  const groupsByName = new Map(
    groups.map((group) => [group.attributes.name, group]),
  );
  const selectedGroups = groupNames
    .map((name) => {
      const group = groupsByName.get(name);
      if (!group) {
        throw new Error(
          `TestFlight beta group "${name}" was not found. Available groups: ${formatGroupSummaries(
            groups,
          )}.`,
        );
      }
      return group;
    })
    .filter((group) => {
      if (isAssignableBetaGroup(group)) {
        return true;
      }

      console.log(
        `Skipping "${group.attributes.name}" because App Store Connect marks it as non-assignable for build relationships.`,
      );
      return false;
    });

  if (selectedGroups.length === 0) {
    throw new Error(
      `All selected TestFlight beta groups are non-assignable. Choose an external group or leave EXPO_TESTFLIGHT_GROUPS empty. Available groups: ${formatGroupSummaries(
        groups,
      )}.`,
    );
  }

  return selectedGroups;
}

async function listBetaGroups() {
  const params = new URLSearchParams({
    'filter[app]': appId,
    limit: '200',
  });
  return paginate(`/v1/betaGroups?${params.toString()}`);
}

async function listBuildBetaGroups(buildId) {
  return paginate(`/v1/builds/${buildId}/betaGroups?limit=200`);
}

async function getBuildBetaDetail(buildId) {
  return ascRequest(`/v1/builds/${buildId}/buildBetaDetail`);
}

function isAssignableBetaGroup(group) {
  return (
    group.attributes.isInternalGroup !== true &&
    group.attributes.hasAccessToAllBuilds !== true
  );
}

function describeBuild(build) {
  return {
    id: build.id,
    number: build.attributes.version,
    processingState: build.attributes.processingState,
    uploadedDate: build.attributes.uploadedDate,
    expirationDate: build.attributes.expirationDate,
    expired: build.attributes.expired,
    usesNonExemptEncryption: build.attributes.usesNonExemptEncryption,
  };
}

function describeBuildBetaDetail(response) {
  const detail = response.data;

  return {
    id: detail.id,
    autoNotifyEnabled: detail.attributes.autoNotifyEnabled,
    internalBuildState: detail.attributes.internalBuildState,
    externalBuildState: detail.attributes.externalBuildState,
  };
}

function describeBetaGroup(group) {
  return {
    id: group.id,
    name: group.attributes.name,
    isInternalGroup: group.attributes.isInternalGroup,
    hasAccessToAllBuilds: group.attributes.hasAccessToAllBuilds,
  };
}

async function assignBuildToGroups(buildId, groups) {
  const body = {
    data: groups.map((group) => ({
      type: 'betaGroups',
      id: group.id,
    })),
  };

  try {
    await ascRequest(`/v1/builds/${buildId}/relationships/betaGroups`, {
      method: 'POST',
      body,
      expectedStatus: [204],
    });
    console.log(
      `Assigned build ${buildNumber} to ${formatGroupNames(groups)}.`,
    );
  } catch (error) {
    if (error instanceof AscRequestError && error.status === 409) {
      console.log(
        `Build ${buildNumber} is already assigned to ${formatGroupNames(
          groups,
        )}.`,
      );
      return;
    }

    throw error;
  }
}

async function paginate(path) {
  const items = [];
  let nextPath = path;

  while (nextPath) {
    const response = await ascRequest(nextPath);
    items.push(...(response.data ?? []));
    nextPath = response.links?.next
      ? response.links.next.replace(apiBaseUrl, '')
      : null;
  }

  return items;
}

async function ascRequest(path, options = {}) {
  const method = options.method ?? 'GET';
  const expectedStatus = options.expectedStatus ?? [200];
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(options.body ? { 'content-type': 'application/json' } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (!expectedStatus.includes(response.status)) {
    const text = await response.text();
    throw new AscRequestError(
      response.status,
      `${method} ${path} failed with ${response.status}: ${text}`,
    );
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

function createJwt() {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'ES256', kid: keyId, typ: 'JWT' };
  const payload = {
    iss: issuerId,
    iat: now,
    exp: now + 20 * 60,
    aud: 'appstoreconnect-v1',
  };
  const signingInput = `${base64UrlJson(header)}.${base64UrlJson(payload)}`;
  const signature = createSign('SHA256').update(signingInput).sign(privateKey);

  return `${signingInput}.${base64Url(derToJose(signature))}`;
}

function derToJose(signature) {
  let offset = 0;
  if (signature[offset++] !== 0x30) {
    throw new Error('Invalid ES256 signature: expected ASN.1 sequence.');
  }

  const sequenceLength = readDerLength(signature, offset);
  offset = sequenceLength.offset;

  if (offset + sequenceLength.length !== signature.length) {
    throw new Error('Invalid ES256 signature: sequence length mismatch.');
  }

  const r = readDerInteger(signature, offset);
  offset = r.offset;
  const s = readDerInteger(signature, offset);

  return Buffer.concat([toFixedWidth(r.value, 32), toFixedWidth(s.value, 32)]);
}

function readDerLength(buffer, offset) {
  const first = buffer[offset++];
  if (first < 0x80) {
    return { length: first, offset };
  }

  const byteCount = first & 0x7f;
  let length = 0;
  for (let index = 0; index < byteCount; index += 1) {
    length = (length << 8) | buffer[offset++];
  }

  return { length, offset };
}

function readDerInteger(buffer, offset) {
  if (buffer[offset++] !== 0x02) {
    throw new Error('Invalid ES256 signature: expected ASN.1 integer.');
  }

  const integerLength = readDerLength(buffer, offset);
  offset = integerLength.offset;
  const value = buffer.subarray(offset, offset + integerLength.length);

  return { value, offset: offset + integerLength.length };
}

function toFixedWidth(value, width) {
  const trimmed =
    value.length > width && value[0] === 0 ? value.subarray(1) : value;

  if (trimmed.length > width) {
    throw new Error('Invalid ES256 signature: integer is too wide.');
  }

  if (trimmed.length === width) {
    return trimmed;
  }

  return Buffer.concat([Buffer.alloc(width - trimmed.length), trimmed]);
}

function base64UrlJson(value) {
  return base64Url(Buffer.from(JSON.stringify(value)));
}

function base64Url(value) {
  return Buffer.from(value).toString('base64url');
}

function parseCsv(value) {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatGroupNames(groups) {
  return groups.map((group) => `"${group.attributes.name}"`).join(', ');
}

function formatGroupSummaries(groups) {
  if (groups.length === 0) {
    return 'none';
  }

  return groups
    .map((group) => {
      const description = describeBetaGroup(group);
      return `${description.name} (internal=${description.isInternalGroup}, allBuilds=${description.hasAccessToAllBuilds})`;
    })
    .join('; ');
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function parseBoolean(value) {
  return value === '1' || value.toLowerCase() === 'true';
}

function normalizePrivateKey(value) {
  return value.includes('\\n') ? value.replace(/\\n/g, '\n') : value;
}

function requireEnv(env, name) {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is required.`);
  }
  return value;
}

class AscRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const isEntrypoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
