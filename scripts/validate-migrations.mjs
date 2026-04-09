import { access, readdir } from 'node:fs/promises';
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
}

if (invalidFileCount > 0) {
  process.exit(1);
}
