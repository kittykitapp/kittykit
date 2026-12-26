# KittyKit analytics

## What the numbers mean

The hosted video app sends events to Firebase project `kittykit-225c0`, web stream `G-XYGBX42BLY`. It uses the modular Firebase Web SDK in [a separate document](../public/analytics.html). The default web configuration contains no report credentials. No reporting API or database is exposed to visitors. The standalone HTML does not initialize Analytics.

**Stats** and the paw counter are local to one browser profile. One successfully opened link earns one count, even if the user subsequently tries a different source for audio. The chart shows the last 7 or 30 local calendar days. The app retains the total, stamp progress and daily counts by platform and download format. Clearing site data removes them. Google Analytics can be off while these features work. The regular build keeps public reporting off.

### Optional public snapshot

With a numeric GA4 property ID in `GA4_PROPERTY_ID` and a short-lived access token with `analytics.readonly` permission in `GA4_READ_TOKEN`, `npm run build:traffic` creates a static site with a **Global** tab in Stats. Keep both variables in the private build environment. Never prefix them with `VITE_`. The Firebase web measurement ID cannot read reports.

[The reporting script](../scripts/traffic.mjs) uses the [Google Analytics Data API](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport) for the hostname `kittykit.app`. It requests 30 calendar days ending yesterday, using UTC to choose the date strings. GA interprets dates in the property’s time zone. Public fields are the dates, active users, `link_ready` count and up to five country codes with at least ten active users each. An incomplete report fails the build. Publishing a new report requires a new build. The regular build and the standalone file make no reporting requests.

The local paw counter stays independent. A snapshot includes only measured traffic and can lag. Visitors who block analytics still get their own Stats.

| Question | Measurement |
| --- | --- |
| Where did visitors come from? | `page_view` by `traffic_source`. This is a fixed referral or campaign category. Missing referrers appear as direct. Use GA country, device and browser reports for the audience. |
| Which videos work? | Compare `link_submit` and `link_ready` by `provider` (the input platform) and `entry_method`. Filter out `sample` when measuring organic usage. |
| Which resolver succeeds? | `source_result` measures lookup results. `transfer_result` records the actual transfer attempt. `link_ready` names the verified winner. Canceled lookups do not count as failures. |
| How often do people save? | `save_tap` counts download starts. Browsers do not confirm that a file reached disk. Repeated clicks count. Compare users through the funnel for conversion. |
| How many people come back? | Use active users and retention in the property. Event totals count actions, and an individual can use several devices. |
| What keeps people engaged? | Break down `dashboard_view` by `section` and `period`, and `stamp_earned` by `stamp_id`. Each stamp unlocks once per browser profile. |

## Choice and delivery

Hosted video builds enable analytics on first visit worldwide, without a region lookup. **Cookies** opens the privacy details. **Turn off** or **Keep on** saves a preference, and the **Privacy** control can change it later. Global Privacy Control and Do Not Track suppress the tag. Only an explicit acceptance emits `consent_granted`. The site default does not demonstrate consent.

Review the [Google EU user consent policy](https://www.google.com/about/company/user-consent-policy/) and [regional requirements for analytics cookies](https://www.cnil.fr/fr/node/677) before a public rollout. Where prior consent is required, gate the tag before loading it.

The notice and **Privacy** share one preference. Revoking removes the frame, discards unsent events and clears the app’s GA cookies. Previously sent events and Firebase’s installation record are separate. The allowlist in [analytics.ts](../src/analytics.ts) excludes URLs, post IDs, captions, clipboard contents, hostnames, filenames, raw errors and file data. Google receives device and network metadata and a Firebase installation ID when enabled. Ad storage, personalization and Google signals are disabled. The frame uses sanitized paths and manual page views. The external video providers are separate and necessarily see the requested link or ID.

## Reporting setup

- Confirm the correct web stream in the [Firebase console](https://console.firebase.google.com/project/kittykit-225c0/analytics). Use Realtime for a live check. Disable enhanced measurement if the stream should receive only the requested interactions.
- In GA4 Admin, register event-scoped custom dimensions for `traffic_source`, `entry_method`, `provider`, `resolver`, `route_type`, `action_result`, `reason`, `speed_band`, `output_format`, `audio_mode`, `file_size_band`, `orientation`, `display_mode`, `section`, `period` and `stamp_id`. These are property settings. The web app has no permission to configure them.
- `npm run test:videos` runs the video build against a recording-only SDK fixture. `npm run test:web` covers the classic tag integration. Neither sends fixture events to Google. Set `VITE_GA4_ID=` (empty string) to disable analytics at build time, or set a different measurement ID to use a separate Google tag.

## Event reference

`screen_name` identifies home, download, about, privacy or terms. `frame_preview` means a real still was decoded. `preview_open` means the result was opened. `directory_open` counts expanded source groups. The + button records `file_tap` and a choice records `file_chosen`. A file received from the share sheet uses `shared_file`. Some setup events are specific to classic builds.

| Interaction | Explicit events |
| --- | --- |
| App and privacy | `page_view`, `app_online`, `app_offline`, `app_error`, `consent_granted`, `directory_open` |
| Entry | `link_focus`, `link_paste`, `link_submit`, `link_ready`, `open_error`, `open_cancel`, `file_tap`, `file_chosen`, `share_received` |
| Routing | `sample_tap`, `source_result`, `source_retry`, `backup_started`, `transfer_result`, `audio_retry` |
| Stats and stamps | `dashboard_open`, `dashboard_view`, `stamp_earned` |
| File choice | `source_prompt`, `source_select`, `source_cancel` |
| Preview | `frame_preview`, `metadata_ready`, `preview_tap`, `preview_open`, `preview_close`, `preview_unavailable`, `another_link`, `details_open`, `details_close` |
| Export | `format_open`, `format_select`, `export_ready`, `export_error`, `export_cancel`, `save_tap` |
| Playback | `player_play`, `player_pause`, `player_finish`, `player_seek`, `player_mute`, `player_unmute`, `player_progress`, `player_fullscreen`, `player_exit_fullscreen`, `player_error` |
| Documents | `reader_expand`, `reader_collapse`, `reader_page`, `reader_zoom`, `archive_search` |
| App sharing and shortcuts | `share_tap`, `share_result`, `shortcut_tap`, `shortcut_prompt`, `shortcut_result`, `shortcut_instructions`, `shortcut_setup`, `shortcut_copy`, `shortcut_download`, `app_installed` |
| Navigation and kitty | `footer_open`, `dialog_close`, `cat_pet`, `cat_high_five`, `cat_chase` |
| Link total | `counter_view`, `counter_tap`, `counter_recorded`, `counter_error` |
