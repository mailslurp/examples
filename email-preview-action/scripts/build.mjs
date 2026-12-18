// Bundle the action and its dependencies into dist/index.cjs, which action.yml runs. Commit the
// result: GitHub runs the action from the repository without installing packages.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  minify: true,
  legalComments: 'eof',
  outfile: 'dist/index.cjs',
  logLevel: 'info',
  plugins: [{
    // mailslurp-client loads a fetch polyfill for old Node versions. Node 22 and later have fetch,
    // so leave the polyfill (and node-fetch with it) out of the bundle.
    name: 'native-fetch',
    setup(builder) {
      builder.onResolve({ filter: /^cross-fetch\/polyfill$/ }, () => ({ path: 'cross-fetch-polyfill', namespace: 'native-fetch' }));
      builder.onLoad({ filter: /.*/, namespace: 'native-fetch' }, () => ({ contents: '', loader: 'js' }));
    },
  }],
});
