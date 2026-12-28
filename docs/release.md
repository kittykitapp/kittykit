# Releasing KittyKit

[Architecture](architecture.md) · [Checks](../CONTRIBUTING.md) · [Policy review](source-review.md)

Deploying the website, opening the GitHub repository and submitting a Product Hunt launch are separate decisions. Nothing in CI publishes a package, changes repository visibility or deploys the app.

## Before opening the repository

- [ ] Confirm both makers approve the [KittyKit Attribution License](../LICENSE) and review its compatibility with the distribution. Describe it as a custom license with visible credit. Check rights to the wordmark, art, sounds, demo footage and any third-party material in the repository and its history.
- [ ] Review [component notices](../public/licenses/NOTICES.txt) and distribution obligations for the actual binaries. Check that recipients can get all corresponding sources, including the libraries fetched by the [FFmpeg build](../public/licenses/ffmpeg-source.txt). Confirm any source and notice requirements for MPL and other dependencies.
- [ ] Review provider permissions and removals, the [copyright notes](copyright-and-launch.md) and the [current privacy and cookie choices](analytics.md) with the appropriate advisers. Remove or disable any route that lacks permission.
- [ ] Scan all branches and tags, tracked assets and the staged changes for secrets and personal material. Review ignored output separately. Rotate any exposed credential before publication. Keep signing material, analytics reporting tokens and Cloudflare credentials outside Git.
- [ ] Check [database usage and billing alerts](analytics.md) and hosting quotas. Watch for spikes in simultaneous connections, outgoing data and unexpected counter increments. Monitor request volume, 429s and errors for `/mcp`. Its [burst limit](../mcp/README.md#hosted) runs inside each Worker. It cannot enforce a global quota or protect direct Firebase writes. Keep request body logging off.
- [ ] Agree on a private security contact, enable private vulnerability reporting when available, and check branch protection and collaborator access. Check archived pull requests and CI logs for earlier personal details. Use only reviewed examples in the README, keeping the original launch recordings out of Git.

## Keep the assistant in step

- [ ] Build the site and local tools together with `npm run build`. Run `npm run test:mcp` and `npm run smoke:files -w mcp`. Every catalog platform needs a working delivery fixture. Extend the fixture and counter allowlist when adding providers or formats.
- [ ] Review new interactive features for a safe CLI or tool equivalent. Update the skill, guide and tool descriptions when the inputs or outputs change. Verify a fresh checkout with `npm run setup:local -- stdio`.
- [ ] Test database changes against the emulator with `node scripts/check-rankings.mjs`. Apply new rules before releasing code that depends on them. Verify the public site with `npm run verify:site -- https://kittykit.app`.

## Build a release candidate

Use a clean checkout and the Node version in [.nvmrc](../.nvmrc). Install dependencies, browsers and run [the relevant checks](../CONTRIBUTING.md). Use fixture media for automated tests. Check a real phone for installation, shared captions with punctuation, a local file and sharing the final result.

The production iPhone Shortcut is signed for the stable origin. Follow [the signing instructions](guide.md#sharing) on the authorized Mac if you don’t already have it. The signed workflow belongs under `output/shortcuts/kittykit.app/`. The command below fails if the file is missing.

```sh
KITTYKIT_SHORTCUT_HOST=kittykit.app npm run build
```

The default build does not require reporting credentials. Use [the optional traffic build](analytics.md#optional-public-snapshot) only when a reviewed aggregate snapshot is intended. Check [deployment switches](providers.md#deployment-switches) and confirm the active directory matches the intended providers.

## Check a preview

From the repository root, use a Cloudflare account authorized for the existing Pages project. Set the account in the shell if you have access to several accounts.

```sh
npx wrangler pages deploy dist --project-name kittykit-app --branch release-preview
```

Use the exact preview origin Wrangler prints in place of the example. Don’t test with anyone’s real file.

```sh
npm run verify:site -- https://PREVIEW.kittykit-app.pages.dev
npm run smoke -w mcp -- https://PREVIEW.kittykit-app.pages.dev/mcp
```

The first check compares the deployed pages, app bundle, service worker, share target and signed shortcut with the local build. The second calls both MCP tools with synthetic input. Confirm that only the MCP endpoint, the counter endpoint and the documented address-bar prefixes are routed to the Worker. Check the previous production deployment is available for rollback.

## Promote and verify

Only after release approval, deploy the same checked directory to the production branch. Avoid any intervening build. The classic tools overwrite `dist/`.

```sh
npx wrangler pages deploy dist --project-name kittykit-app --branch main
npm run verify:site -- https://kittykit.app
npm run smoke -w mcp -- https://kittykit.app/mcp
```

Check both a fresh browser and an existing installed app after its service worker updates. If a check fails, restore the last verified production deployment in Cloudflare Pages. Recheck the site and the features that deployment supported. An older release may predate MCP. Database rules and external listings have their own release process.

## Counter access

The app and MCP tools can run without counters. The official site uses a dedicated, non-personal Firebase Authentication identity. Only its UID belongs in the database rules. Keep the private refresh credential in the production Pages secret `KITTYKIT_COUNTER`. Its JSON fields are `uid`, `key` (the Firebase web API key) and `refresh` (the private Firebase refresh token). Never include this secret in a preview, browser bundle, command line argument, deployment log or commit. Do not use an administrator token. The writer needs to refresh its ID token, so keep its account active and exempt from automatic account cleanup. No public sign-in provider is required during operation.

Before rotation, test rules on the local emulator. Temporarily authorize both dedicated UIDs while replacing the secret and deploying the Worker. Check the success of a normal site visit, then remove the previous UID from the rules and revoke the old identity. To stop writes during an incident, disable the writer in the rules. Keep the public read paths intact. Reverting the site alone does not roll back database rules.
