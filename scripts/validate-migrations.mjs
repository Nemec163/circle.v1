import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const rootDir = process.cwd();
const candidateDirectories = ['apps/api/drizzle', 'apps/api/migrations'];
const migrationNamePattern = /^\d{4}_[a-z0-9_-]+(?:\.(sql|ts))$/;

const existingDirectories = [];

for (const directory of candidateDirectories) {
  try {
    await access(path.join(rootDir, directory));
    existingDirectories.push(directory);
  } catch {
    // Directory does not exist yet; keep probing the rest.
  }
}

if (existingDirectories.length === 0) {
  console.log('validate:migrations: skipped (no migration directories yet)');
  process.exit(0);
}

let invalidFileCount = 0;

for (const directory of existingDirectories) {
  const fileNames = await readdir(path.join(rootDir, directory));
  const migrationFileNames = fileNames.filter((fileName) =>
    migrationNamePattern.test(fileName),
  );
  const invalidFiles = fileNames.filter(
    (fileName) =>
      !fileName.startsWith('.') &&
      fileName !== 'meta' &&
      !migrationNamePattern.test(fileName),
  );

  if (invalidFiles.length > 0) {
    invalidFileCount += invalidFiles.length;
    console.error(
      `validate:migrations: ${directory} contains invalid migration filenames: ${invalidFiles.join(', ')}`,
    );
  } else {
    console.log(
      `validate:migrations: ${directory} OK (${fileNames.length} file(s))`,
    );
  }

  invalidFileCount += await validateDrizzleJournal(
    directory,
    migrationFileNames,
  );
}

if (invalidFileCount > 0) {
  process.exit(1);
}

async function validateDrizzleJournal(directory, migrationFileNames) {
  const journalPath = path.join(rootDir, directory, 'meta', '_journal.json');

  try {
    await access(journalPath);
  } catch {
    return 0;
  }

  let journal;

  try {
    journal = JSON.parse(await readFile(journalPath, 'utf8'));
  } catch (error) {
    console.error(
      `validate:migrations: ${directory} has invalid drizzle journal JSON: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
    return 1;
  }

  const entries = Array.isArray(journal.entries) ? journal.entries : [];
  const journalTags = new Set(
    entries
      .map((entry) => entry?.tag)
      .filter((tag) => typeof tag === 'string' && tag.length > 0),
  );
  const migrationTags = migrationFileNames.map((fileName) =>
    fileName.replace(/\.(sql|ts)$/, ''),
  );
  const missingJournalTags = migrationTags.filter(
    (tag) => !journalTags.has(tag),
  );
  const danglingJournalTags = [...journalTags].filter(
    (tag) => !migrationTags.includes(tag),
  );
  let invalidCount = 0;

  if (missingJournalTags.length > 0) {
    invalidCount += missingJournalTags.length;
    console.error(
      `validate:migrations: ${directory} has migrations missing from drizzle journal: ${missingJournalTags.join(', ')}`,
    );
  }

  if (danglingJournalTags.length > 0) {
    invalidCount += danglingJournalTags.length;
    console.error(
      `validate:migrations: ${directory} drizzle journal references missing migration files: ${danglingJournalTags.join(', ')}`,
    );
  }

  return invalidCount;
}
