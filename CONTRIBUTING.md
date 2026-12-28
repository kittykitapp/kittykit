# Working on KittyKit

Start with a small, reproducible example. A three-second clip you made or a one-page PDF usually tells us more than a full screen recording of a private conversation.

## First run

Use the Node version in [.nvmrc](.nvmrc) or Node 22.14+. Run commands from the repository root. The web app and the MCP workspace share one lockfile.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite and try **+** with a local file. For the installed app, generated pages, workers and service worker cache, use `npm run build` and then `npm start`. Use the [MCP guide](mcp/README.md) for local HTTP or stdio.

Read [the code map](docs/architecture.md) before moving files. Keep browser code in `src/`, MCP code in `mcp/src/` and test helpers in the relevant project. Keep generated builds, signed shortcuts and local credentials out of commits.

## Check a change

```sh
npx playwright install chromium firefox webkit
npm run check:docs
npm run test:mcp
npm run test:videos
```

On a Linux CI machine, add `--with-deps` to the Playwright install command. The normal suite uses fixture publishers, generated media and intercepted requests. Run build suites one at a time because they reuse output directories.

Local runs cover all three browsers. In GitHub Actions, WebKit runs the sound and progressive video checks on macOS to exercise Apple's media stack. Chromium and Firefox run those checks on Linux. The main Linux job also runs WebKit for the rest of the browser suite.

| When you change | Also run |
| --- | --- |
| Transfer, memory or storage handling | `npm run test:large` with room for several 300 MiB files |
| Classic tools or local counter | `npm run test:web` |
| Experimental router or provider handoff | `npm run test:router` or `npm run test:handoff` |
| Built HTML, metadata or privacy | `npm run build && node scripts/check-search.mjs` |
| A source or a dependency | `npm run credits`, review the diff, then `npm run check:docs` |
| The Worker bundle | Run the [local Pages smoke test](mcp/README.md#develop-and-test) |

Browser fixtures model parts of iOS and Android. Check a real share sheet before claiming a native handoff works. See [the file guide](docs/guide.md#browser-tests) for what the larger suites cover.

## Adding a source

1. Check the operator’s published terms and what a request reveals. Use an interface that permits your use. Keep private posts, access tokens, login workarounds and third-party cookies out of the app.
2. Update [routing](src/sources/video-routes.json) and [references](src/sources/references.json) together. Document the operator, supported URL shapes and failure modes. Clearly identify backups that use the same service.
3. Use synthetic responses for normal tests. Include an invalid response, cancellation, a failed source followed by a working one, and a check that private fields stay out of analytics. A thumbnail alone is not proof of a usable file.
4. For an authorized live check, follow [the provider guide](docs/providers.md#repeating-the-live-checks). Never include real users’ links in fixtures or screenshots.

## Proposing a change

Explain what someone was trying to do, what changed and how you checked it. Include the browser or device for interface changes. Call out any new network destination, file storage, permission, analytics field or dependency. Keep generated output out of the patch. See [Security](SECURITY.md) for anything sensitive.

Read the [KittyKit Attribution License](LICENSE) before contributing. Only submit work you can share under these terms. List separately licensed components in [Acknowledgements](ACKNOWLEDGEMENTS.md).

Git records your email on every commit. To keep your address private, copy your GitHub-provided address from [email settings](https://github.com/settings/emails) and set it for this checkout with `git config --local user.email "YOUR_GITHUB_NOREPLY_ADDRESS"` before committing. Never commit personal recordings, access tokens or test links from a real user.
