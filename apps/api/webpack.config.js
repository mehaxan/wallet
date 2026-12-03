const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { join } = require('path');

module.exports = {
  output: {
    path: join(__dirname, '../../dist/apps/api'),
    clean: true,
    ...(process.env.NODE_ENV !== 'production' && {
      devtoolModuleFilenameTemplate: '[absolute-resource-path]',
    }),
  },
  plugins: [
    new NxAppWebpackPlugin({
      target: 'node',
      compiler: 'tsc',
      main: './src/main.ts',
      tsConfig: './tsconfig.app.json',
      assets: [
        './src/assets',
        { input: './src/db/migrations', glob: '**/*', output: 'migrations' },
        { input: '../../node_modules/@fontsource/manrope/files', glob: 'manrope-latin-{400,700}-normal.woff', output: 'fonts' },
        { input: '../../node_modules/@fontsource/noto-sans-bengali/files', glob: 'noto-sans-bengali-bengali-600-normal.woff', output: 'fonts' },
      ],
      optimization: false,
      outputHashing: 'none',
      generatePackageJson: true,
      sourceMap: true,
    }),
  ],
};
