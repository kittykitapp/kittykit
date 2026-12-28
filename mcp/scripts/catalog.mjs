import {fileURLToPath} from 'node:url'
// Compile the web app's public URL parsers, source names and counter contract
// for Node. The provider selection and media checks run in the built web app.
import {build} from 'esbuild'
await build({
  stdin:{contents:`
    export {socialPost} from './src/sources/social'
    export {shareDestination,githubContents,linkedAsset} from './src/sources/shared-sites'
    export {publicDomain} from './src/sources/public-domain'
    export {bucketKeys} from './src/analytics/periods'
    export {sendCounter,leaderboardURL,activityKey,activityFormats,channels} from './src/analytics/link-write'
    export {default as routes} from './src/sources/video-routes.json'
  `,resolveDir:fileURLToPath(new URL('../../',import.meta.url)),loader:'ts'},
  bundle:true, platform:'node', target:'node22', format:'esm', outfile:'dist/local/catalog.js',
  define:{'import.meta.env.MODE':'"videos"'},
})
