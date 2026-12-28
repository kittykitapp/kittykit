# KittyKit analytics

## What the numbers mean

The public **Analytics** page combines measured browser opens and completed link saves from the local MCP and CLI. **Domains** counts a link once when its file opens, including direct file links. Trying a backup, converting, playing and saving add no extra opens. The browser reduces a hostname such as `cdn.photos.example.co.uk` to `example.co.uk` with the public suffix list. IP addresses and hostnames without an ICANN suffix are excluded. The dashboard combines known short links and their full domains under one name. A link to `youtu.be` and one to `youtube.com` add two opens to YouTube. The database keeps the original domain totals.

**Assistant saves** count only after a verified file has been copied to the chosen folder. A local job contributes one atomic update through the [same counter helper](../src/analytics/link-write.ts) as the browser. A failed provider, a canceled job, a local conversion and creating a handoff contribute zero. A handoff opened in a browser follows normal browser rules. Local counts are enabled by default and respect `--no-analytics`, `KITTYKIT_ANALYTICS=off` and `DO_NOT_TRACK=1`. Firebase receives the public domain, winning source, entry method, formats and time buckets. Local jobs do not load GA4 or add page views. The public totals do not distinguish CLI from local MCP. A network failure can leave a successful save uncounted.

**Sources** credits the source that delivered each successfully opened file. Direct covers links that KittyKit opens without a source lookup. Share is the percentage of attributed opens. A source that only attempted a lookup earns no credit. Earlier opens still count towards the global domain total. We have no source or time breakdown for them.

**Global Traffic** starts on the daily view. Page Views counts the first page and changes between screens, including repeat visits. Links Opened counts successful link opens. Neither measures unique people or completed downloads. Hourly shows the last 24 hours, Daily the last 14 days and Weekly the last 12 weeks. Time boundaries are in UTC with weeks starting on Monday. The newest period is still in progress. Dates before collection began have no bar.

A local file opened from the picker or share sheet adds one to its input format. Format counts are available by database query and stay off the dashboard. [Format detection](../src/files/input-format.ts) uses a fixed list, groups JPEG with JPG and puts unknown types under Other. The counters never receive full URLs, filenames, file contents or arbitrary suffixes. Stamp progress stays on this device.

### Private activity report

In Firebase Console, open Realtime Database → Data → `leaderboard/activity`. Select **Export JSON** there. Keep that export outside the repository. After a build, run `npm run report:activity -- /path/to/activity.json`. The report stays on your computer. The public app can increment these counts but cannot read them.

| Action | What it counts |
| --- | --- |
| `links` | A verified web open or a completed local download, by the file format available before an optional export. This is the attributed part of Links Eaten. |
| `downloads` | Browser download starts by output format, including repeated taps, or confirmed saves for `local_mcp` and `cli`. A single MP4 fetched and saved as MP3 locally adds one MP4 open and one MP3 save in the same write. |
| `shares` | The browser resolved a native file share. Cancellations, copy-only fallbacks and sharing KittyKit itself are excluded. This does not confirm receipt. |

Each action is grouped by entry method and then format. Web input includes `manual`, `paste`, `drop`, `prefix` and `query`. `shortcut` covers iOS Shortcut launches. `shared_url`, `shared_text`, `shared_title` and `shared_file` are incoming shares. `picker`, `file_drop` and `file_clipboard` identify local inputs. `mcp` means a generated link opened in a browser, whether prepared remotely or locally. `local_mcp` and `cli` mean the file reached disk. Standalone conversions are separate from link downloads. GA4 tracks sharing the app itself through `share_tap` and `share_result`.

Legacy totals have no channel. Older clients, opt-outs and network errors affect coverage. Counts are anonymous increments that can be inflated by a client. They cannot identify a person, the originating app behind every share sheet, or the recipient. Use GA4 for the browser’s traffic source, installed mode and referral category.

### Shared counters

The website and local assistants submit one event to the [counter Worker](../mcp/src/counters.ts) at `https://kittykit.app/count`. The browser posts to its own origin. Only production holds the counter credential. A preview can read rankings but cannot write to production. Off-site builds have no shared analytics by default. The [web client](../src/analytics/link-write.ts) sends no cookies, referrer, raw links, content or filenames. Opt-out, GPC and DNT suppress browser reports.

The Worker validates each event, chooses database paths and UTC chart periods and increments the relevant fields together. The [Firebase rules](../database.rules.json) accept increments only from a dedicated Firebase Auth UID. Copies of the repository have no credential. A randomly generated event key blocks replay. An independent random burst key changes every minute in each tab or local process. Firebase rejects the entire update if the key has already counted 120 events that minute. There is no per-IP quota on counts. Clients never retry an uncertain response. Files still work when counting is unavailable. The web download metric counts requests, including deliberate repeat taps.

The private `counterGuard` branch contains only random keys, used flags and burst totals. The Worker starts clearing buckets older than five minutes on subsequent writes. Without traffic the last keys can remain longer. The guard never contains a link or a persistent visitor identifier. Allowed sources follow [video routes](../src/sources/video-routes.json). Updating either list requires checking the corresponding rules. Existing installations must refresh to keep reporting after this change.

The paw subscribes to the live total while the page is visible and online. Browsers with Web Locks and BroadcastChannel share a single subscription across visible tabs on the same origin. Only the number and its freshness cross tabs. If the connection drops, the active tab reads a snapshot and spaces out retries. Other browsers subscribe independently.

The dashboard shows up to 50 entries. It requests six extra domain rows to allow for duplicate names. If the query reaches that limit, it also checks any missing members of the six known pairs. The ring groups everything outside the top five in its final segment. The traffic chart requests only the selected time window and refreshes every minute. New opens trigger a refresh of the rankings and link chart in batches about 12 seconds apart. The paw updates independently.

Treat the rankings as estimates. The Worker rejects replayed events, but public clients can still manufacture fresh events or plausible domains. The separate GA4 property measures client activity and has its own spam controls. Monitor peak connections, load and downloaded bytes in [Realtime Database usage](https://firebase.google.com/docs/database/usage/billing). Every update to the live total can reach every subscriber. Media transfers bypass Firebase. On Blaze, set a [billing alert](https://firebase.google.com/docs/projects/billing/avoid-surprise-bills) before a campaign. Alerts warn you about spending and leave the database running.

Run `npm run test:videos` to exercise a simulated database and SDK. To check the deployed rule set locally, start the Firebase Realtime Database emulator on loopback, then run `KITTY_EMULATOR_PORT=9000 node scripts/check-rankings.mjs` with its port and the built app. The test uses a fresh demo namespace. Keep the rules in sync with the format list.

### Private reporting

The hosted video app sends events to Firebase web stream `G-XYGBX42BLY` using [a separate document](../public/measure.html). The standalone HTML never initializes Analytics. No report credentials are in the app. The event dimensions Link platform (`provider`), Local file format (`input_format`) and Download format (`output_format`) are configured in the property.

### Optional public snapshot

With a numeric GA4 property ID in `GA4_PROPERTY_ID` and a short-lived access token with `analytics.readonly` permission in `GA4_READ_TOKEN`, `npm run build:traffic` adds a dated audience summary below the live rankings. Keep both variables in the private build environment. Never prefix them with `VITE_`. The Firebase web measurement ID cannot read reports.

[The reporting script](../scripts/traffic.mjs) uses the [Google Analytics Data API](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport) for the hostname `kittykit.app`. It requests 30 calendar days ending yesterday, using UTC to choose the date strings. GA interprets dates in the property’s time zone. Public fields are the dates, active users, `link_ready` count and up to five country codes with at least ten active users each. An incomplete report fails the build. Publishing a new report requires a new build. The regular build and the standalone file skip the GA4 reporting API.

The paw and leaderboard are independent of the GA4 snapshot. A snapshot includes only measured traffic and can lag. Visitors who turn off analytics can still earn stamps.

| Question | Measurement |
| --- | --- |
| Where did visitors come from? | `page_view` by `traffic_source`. This is a fixed referral or campaign category. Missing referrers appear as direct. Use GA country, device and browser reports for the audience. |
| Does phone setup work? | Compare desktop `setup_qr_view` with setup page views from `traffic_source=phone_qr`. Check `shortcut_download` for iOS taps, plus `shortcut_prompt`, `shortcut_result` and `app_installed` for Android. The QR contains no user or session ID. The counts cannot link a scan to a particular desktop or confirm an iOS Shortcut import. |
| Which videos work? | Compare `link_submit` and `link_ready` by `provider` (the input platform) and `entry_method`. Filter out `sample` when measuring organic usage. |
| Which resolver succeeds? | Break down by `provider` and `resolver`. `source_attempt` counts each started lookup, including losing races. `source_result` measures lookup results. `transfer_result` records the actual transfer attempt. `link_ready` names the verified winner. Canceled lookups do not count as failures. Direct files and page discovery use `publisher`, Drive and Dropbox use `storage`. The winning resolver stays on `save_tap` and export events until the preview closes. Other sites use the label `web` without sending their domain to GA4. |
| How often do people save? | `save_tap` counts download starts. Browsers do not confirm that a file reached disk. Repeated clicks count. Compare users through the funnel for conversion. |
| How often does each visitor open a link? | Filter GA4 to `link_ready` and compare event count, total users and event count per active user. Use event count divided by total users for opens per distinct measured opener. Compare by day for trends. Avoid matching people by IP address. |
| How many people come back? | Use active users and retention in the property. Event totals count actions, and an individual can use several devices. |
| What keeps people engaged? | Break down `dashboard_view` by `section`, and `stamp_earned` by `stamp_id`. Each stamp unlocks once per browser profile. |

## Choice and delivery

The official site and its Pages previews enable analytics on first visit worldwide, without a region lookup. Local builds and copies on other domains skip the default measurement ID and shared counters. Only set `VITE_GA4_ID` if you want to send events to your own property. **Menu → Analytics cookies** and the **Privacy** control share the same saved preference. Global Privacy Control and Do Not Track suppress the tag. Only an explicit acceptance emits `consent_granted`. The site default does not demonstrate consent.

Review the [Google EU user consent policy](https://www.google.com/about/company/user-consent-policy/) and [regional requirements for analytics cookies](https://www.cnil.fr/fr/node/677) before a public rollout. Where prior consent is required, gate the tag before loading it.

Revoking removes the frame, discards unsent events and clears the app’s GA cookies. Previously sent events and Firebase’s installation record are separate. The allowlist in [analytics.ts](../src/analytics/analytics.ts) excludes URLs, post IDs, captions, clipboard contents, hostnames, filenames, raw errors and file data. Google receives device and network metadata and a Firebase installation ID when enabled. Ad storage, personalization and Google signals are disabled. The frame uses sanitized paths and manual page views. The external video providers are separate and necessarily see the requested link or ID.

## Reporting setup

- Confirm the correct web stream in the [Firebase console](https://console.firebase.google.com/project/kittykit-225c0/analytics). Use Realtime for a live check. Disable enhanced measurement if the stream should receive only the requested interactions.
- For additional breakdowns in GA4 Admin, register event-scoped custom dimensions for `traffic_source`, `entry_method`, `resolver`, `route_type`, `action_result`, `reason`, `speed_band`, `audio_mode`, `file_size_band`, `orientation`, `display_mode`, `section` and `stamp_id`. These are property settings. The web app has no permission to configure them.
- `npm run test:videos` runs the video build against a recording-only SDK fixture. `npm run test:web` covers the classic tag integration. Neither sends fixture events to Google. Set `VITE_GA4_ID=` (empty string) to disable analytics at build time, or set a different measurement ID to use a separate Google tag.

## Event reference

File sharing reports `share_mode` (manual or auto), output format and the browser result. A native result records the handoff only. It cannot confirm delivery. The auto-share switch reports on or off. No recipient or caption enters these events.

`screen_name` identifies home, download, about, privacy, analytics or terms. `cover_preview` means a thumbnail appeared. `frame_preview` means an actual video frame was decoded. Both include the elapsed time band from submission. Neither increments Links Eaten. `preview_open` means the result was opened. `directory_open` counts expanded source groups. The + button records `file_tap` and a choice records `file_chosen`. A file received from the share sheet uses `shared_file`. Some setup events are specific to classic builds.

| Interaction | Explicit events |
| --- | --- |
| App and privacy | `page_view`, `app_online`, `app_offline`, `app_error`, `consent_granted`, `directory_open` |
| Entry | `link_focus`, `link_paste`, `link_submit`, `link_ready`, `open_error`, `open_cancel`, `file_tap`, `file_chosen`, `share_received`, `local_open` |
| Routing | `sample_tap`, `source_attempt`, `source_result`, `source_retry`, `backup_started`, `transfer_result`, `audio_retry` |
| Stats and stamps | `dashboard_open`, `dashboard_view`, `stamp_earned` |
| File choice | `source_prompt`, `source_select`, `source_cancel` |
| Preview | `cover_preview`, `frame_preview`, `metadata_ready`, `preview_tap`, `preview_open`, `preview_close`, `preview_unavailable`, `another_link`, `details_open`, `details_close` |
| Export | `format_open`, `format_select`, `export_ready`, `export_error`, `export_cancel`, `save_tap` |
| Playback | `player_play`, `player_pause`, `player_finish`, `player_seek`, `player_mute`, `player_unmute`, `player_progress`, `player_fullscreen`, `player_exit_fullscreen`, `player_error` |
| Documents | `reader_expand`, `reader_collapse`, `reader_page`, `reader_zoom`, `archive_search` |
| App sharing and shortcuts | `share_tap`, `share_result`, `file_share_tap`, `file_share_result`, `auto_share_change`, `shortcut_tap`, `shortcut_prompt`, `shortcut_result`, `shortcut_instructions`, `shortcut_download`, `app_installed` |
| Navigation and kitty | `menu_open`, `menu_link`, `github_star_click` (opens the repo, no confirmation of a star), `footer_open`, `dialog_close`, `cat_pet`, `cat_high_five`, `cat_chase`, `cat_sound_change` (`cat_sound` is `on` or `off`) |
| Link total | `counter_view`, `counter_tap`, `counter_recorded`, `counter_error` |
