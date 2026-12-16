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
  <title>Course Autopilot</title>
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%231f1b16'/%3E%3Cpath d='M8 22.5 13.5 9h5L24 22.5' fill='none' stroke='%23fcfaf5' stroke-width='2.4'/%3E%3Cpath d='M11 17.5h10' stroke='%23d49b1a' stroke-width='2.4'/%3E%3C/svg%3E" />
</head>
<body><div id="root"></div></body>
</html>`,
    }),
    new CopyPlugin({ patterns: [{ from: 'assets/fonts', to: 'fonts' }] }),
  ],
};
