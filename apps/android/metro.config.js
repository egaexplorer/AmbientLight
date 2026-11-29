const path = require('node:path');
const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');

module.exports = mergeConfig(getDefaultConfig(__dirname), {
  // React Native and the app must share the template's React, including JSX entry points.
  resolver: {
    resolveRequest(context, name, platform) {
      if (name === 'react' || name.startsWith('react/')) {
        return {type: 'sourceFile', filePath: require.resolve(name)};
      }
      return context.resolveRequest(context, name, platform);
    },
  },
  watchFolders: [path.resolve(__dirname, '../..')],
});
