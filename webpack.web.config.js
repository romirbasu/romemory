// Builds the dashboard website (src/web/main.tsx) into dist-web/, which the local server
// (scripts/serve-plugin.mjs) serves at http://localhost:8080/dashboard/.
// Separate from webpack.config.js, which builds the RemNote plugin itself.
const { resolve } = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const CopyPlugin = require('copy-webpack-plugin');
const { ProvidePlugin } = require('webpack');

const isProd = process.env.NODE_ENV === 'production';

module.exports = {
  mode: isProd ? 'production' : 'development',
  entry: { app: './src/web/main.tsx' },
  output: { path: resolve(__dirname, 'dist-web'), filename: '[name].js', publicPath: '/dashboard/', clean: true },
  resolve: { extensions: ['.js', '.jsx', '.ts', '.tsx'] },
  devtool: isProd ? false : 'source-map',
  performance: { hints: false },
  module: {
    rules: [
      { test: /\.(ts|tsx|jsx|js)$/, exclude: /node_modules/, loader: 'esbuild-loader', options: { loader: 'tsx', target: 'es2020' } },
      { test: /\.css$/i, resourceQuery: /raw/, type: 'asset/source' },
    ],
  },
  plugins: [
    new ProvidePlugin({ React: 'react' }),
    new HtmlWebpackPlugin({
      templateContent: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Romemory</title>
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64' role='img' aria-label='Romemory'%3E %3Crect width='64' height='64' rx='15' fill='%231f1b16'/%3E %3Cpath d='M12 13 V51 H53' fill='none' stroke='%23fcfaf5' stroke-opacity='.26' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'/%3E %3Cg fill='none' stroke='%23fcfaf5' stroke-linecap='round' stroke-linejoin='round'%3E %3Cpath d='M25 41.5 V17 M38 32.5 V17' stroke-width='2' stroke-opacity='.55'/%3E %3Cpath d='M15.5 17 C17.5 31 20 38.5 25 41.5 M25 17 C27.5 26 31 31 38 32.5 M38 17 C41.5 22 45.5 24.2 51 24.6' stroke-width='3.6'/%3E %3C/g%3E %3Ccircle cx='51' cy='24.6' r='4.3' fill='%23d49b1a'/%3E %3C/svg%3E" />
</head>
<body><div id="root"></div></body>
</html>`,
    }),
    new CopyPlugin({ patterns: [{ from: 'assets/fonts', to: 'fonts' }] }),
  ],
};
