# KittyKit analytics

## What the numbers mean

The public **Analytics** page shows measured opens across browsers. **Domains** counts a link once when its file opens, including direct file links. Trying a backup, converting, playing and saving add no extra opens. The browser reduces a hostname such as `cdn.photos.example.co.uk` to `example.co.uk` with the public suffix list. IP addresses and hostnames without an ICANN suffix are excluded. Distinct short domains can rank separately.

The app still counts a file opened from the picker or share sheet once under its input format. The dashboard only requests domain totals. Aggregate format counts remain readable through the database query. [Format detection](../src/input-format.ts) uses a fixed list, groups JPEG with JPG and puts unknown types under Other. The browser never sends file contents, names or arbitrary suffixes to the counter. The hosted paw counter and the Analytics chart use one shared Firebase result. Only stamp progress, including the personal count for Nine Lives, stays on this device. The app no longer maintains daily personal charts.

### Shared counters

KittyKit and the Pages preview share the US Realtime Database in Firebase project `kittykit-225c0`. [The counter client](../src/leaderboard.ts) updates `leaderboard/total` and `leaderboard/domains/<key>` in one atomic PATCH for each measured open. Local files increment only `leaderboard/files/<format>`. Requests omit credentials and referrer. Dots in a domain become underscores. A visitor who turns off analytics or sends GPC or DNT can read the public rankings without adding to them. Local development and standalone builds skip the database. Offline opens and failed writes are not replayed. Counts start when the integration ships.

[Database rules](../database.rules.json) restrict writes to numeric increments of one per valid key. They deny deletion, arbitrary values and reads of the database root. The global total covers all tracked domains. The header subscribes to the number alone using Firebase server-sent events while the tab is visible. The dashboard reads the top 50 domains and refreshes the list after total changes, grouping rapid updates. The ring includes every domain outside the top five in its final segment. If the stream fails the client reads the last confirmed total over HTTPS and retries the connection every 15 seconds. These are approximate popularity rankings. Public clients can repeat increments or submit plausible domain keys. Check abuse and Spark usage before a large rollout.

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
| Which videos work? | Compare `link_submit` and `link_ready` by `provider` (the input platform) and `entry_method`. Filter out `sample` when measuring organic usage. |
| Which resolver succeeds? | Break down by `provider` and `resolver`. `source_attempt` counts each started lookup, including losing races. `source_result` measures lookup results. `transfer_result` records the actual transfer attempt. `link_ready` names the verified winner. Canceled lookups do not count as failures. Direct files and page discovery use `publisher`, Drive and Dropbox use `storage`. The winning resolver stays on `save_tap` and export events until the preview closes. Other sites use the label `web` without sending their domain to GA4. |
| How often do people save? | `save_tap` counts download starts. Browsers do not confirm that a file reached disk. Repeated clicks count. Compare users through the funnel for conversion. |
| How often does each visitor open a link? | Filter GA4 to `link_ready` and compare event count, total users and event count per active user. Use event count divided by total users for opens per distinct measured opener. Compare by day for trends. Avoid matching people by IP address. |
| How many people come back? | Use active users and retention in the property. Event totals count actions, and an individual can use several devices. |
| What keeps people engaged? | Break down `dashboard_view` by `section`, and `stamp_earned` by `stamp_id`. Each stamp unlocks once per browser profile. |

## Choice and delivery

Hosted video builds enable analytics on first visit worldwide, without a region lookup. **Cookies** opens the privacy details. **Turn off** or **Keep on** saves a preference, and the **Privacy** control can change it later. Global Privacy Control and Do Not Track suppress the tag. Only an explicit acceptance emits `consent_granted`. The site default does not demonstrate consent.

Review the [Google EU user consent policy](https://www.google.com/about/company/user-consent-policy/) and [regional requirements for analytics cookies](https://www.cnil.fr/fr/node/677) before a public rollout. Where prior consent is required, gate the tag before loading it.

The notice and **Privacy** share one preference. Revoking removes the frame, discards unsent events and clears the app’s GA cookies. Previously sent events and Firebase’s installation record are separate. The allowlist in [analytics.ts](../src/analytics.ts) excludes URLs, post IDs, captions, clipboard contents, hostnames, filenames, raw errors and file data. Google receives device and network metadata and a Firebase installation ID when enabled. Ad storage, personalization and Google signals are disabled. The frame uses sanitized paths and manual page views. The external video providers are separate and necessarily see the requested link or ID.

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
| Navigation and kitty | `footer_open`, `dialog_close`, `cat_pet`, `cat_high_five`, `cat_chase` |
| Link total | `counter_view`, `counter_tap`, `counter_recorded`, `counter_error` |
