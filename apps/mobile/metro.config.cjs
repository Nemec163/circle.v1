/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require('node:fs');
const path = require('node:path');

const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.resolver.resolveRequest = (context, moduleName, platform) => {
  // Workspace packages use NodeNext-style ".js" specifiers in TypeScript source.
  // Metro needs the physical TypeScript file path when consuming the sources directly.
  if (moduleName.startsWith('.') && moduleName.endsWith('.js')) {
    const originDir = path.dirname(context.originModulePath);
    const tsPath = path.resolve(originDir, moduleName.replace(/\.js$/, '.ts'));
    const tsxPath = path.resolve(
      originDir,
      moduleName.replace(/\.js$/, '.tsx'),
    );

    if (fs.existsSync(tsPath)) {
      return {
        filePath: fs.realpathSync.native(tsPath),
        type: 'sourceFile',
      };
    }

    if (fs.existsSync(tsxPath)) {
      return {
        filePath: fs.realpathSync.native(tsxPath),
        type: 'sourceFile',
      };
    }
  }

  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
