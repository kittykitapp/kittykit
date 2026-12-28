# Reporting a security or privacy issue

Contact [Ameya Kulkarni](https://www.linkedin.com/in/ameya-kulkarni-/) or [Nirbhay Pherwani](https://www.linkedin.com/in/nirbhaypherwani/) privately. Send a short summary and ask for a secure way to share details. Please keep sensitive reports out of public issues, pull requests and Product Hunt comments.

Include the affected version or URL path, the browser and OS, the expected behavior and what happened. Use a harmless example you own. Remove private links, query strings, tokens, account details and personal media before sharing evidence.

## Boundaries to preserve

- Local files and generated transcripts stay in the browser unless the user chooses a destination. User-provided markup, filenames, archive entries and subtitle text are untrusted.
- A public lookup can reach several independent services. Keep raw addresses, signed queries, file names and captions out of event fields, error reports and server logs.
- The MCP Worker transforms supplied text. It has no reason to fetch a URL, accept credentials, store content or manage an account. Its browser origin checks do not restrict direct client traffic.
- Local file tools are opt-in. Keep workspace selection outside model-controlled arguments. Limit downloads to public files and recognized posts. Validate every network hop, keep the browser isolated from user sessions, and never execute the result. Keep local conversion offline.
- Firebase web configuration identifies a project. Realtime Database rules control data access. Keep reporting tokens, signing material, service account credentials and deployment secrets out of the repository and client bundles.
- Reproduce issues locally with fixtures. Don’t probe third-party providers or alter live counters.

[Privacy](https://kittykit.app/privacy) · [Architecture](docs/architecture.md) · [Release checks](docs/release.md)
