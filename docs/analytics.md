# KittyKit analytics

## Enable and verify

1. In the GA4 web stream, disable enhanced measurement to avoid additional automatic interactions. Set `VITE_GA4_ID` or `VITE_FIREBASE_MEASUREMENT_ID` to the public `G-…` measurement ID in `.env.local`. Keep service credentials out of web builds.
2. Rebuild the app. In a clean browser, check that no Google tag loads until **Privacy → Allow analytics**. Declining analytics leaves the aggregate counter available.
3. Check Realtime in the intended property with a test file. Check the three views from opening the app, previewing and returning home. Turn off analytics, reload and verify the tag stays unloaded. The local test in `scripts/check-analytics.mjs` stubs the Google tag. It verifies emitted commands without reporting to a real property.
4. Register the event parameters needed for reporting as event-scoped custom dimensions. Start with `entry_method`, `provider`, `engine`, `file_kind`, `output_format` and `reason`. A download click signals intent. Only the browser knows whether the save completed.

## Events

| Interaction | Explicit events |
| --- | --- |
| App and privacy | `page_view`, `app_online`, `app_offline`, `app_error`, `consent_granted` |
| Entry | `link_focus`, `link_paste`, `link_submit`, `link_ready`, `open_error`, `open_cancel`, `file_tap`, `file_chosen`, `share_received` |
| File choice | `source_prompt`, `source_select`, `source_cancel` |
| Preview | `metadata_ready`, `preview_tap`, `preview_open`, `preview_close`, `preview_unavailable`, `another_link`, `details_open`, `details_close` |
| Export | `format_open`, `format_select`, `export_ready`, `export_error`, `export_cancel`, `save_tap` |
| Playback | `player_play`, `player_pause`, `player_finish`, `player_seek`, `player_mute`, `player_unmute`, `player_progress`, `player_fullscreen`, `player_exit_fullscreen`, `player_error` |
| Documents | `reader_expand`, `reader_collapse`, `reader_page`, `reader_zoom`, `archive_search` |
| App sharing and shortcuts | `share_tap`, `share_result`, `shortcut_tap`, `shortcut_prompt`, `shortcut_result`, `shortcut_instructions`, `shortcut_setup`, `shortcut_copy`, `app_installed` |
| Navigation and kitty | `footer_open`, `dialog_close`, `cat_pet`, `cat_high_five`, `cat_chase` |
| Link total | `counter_view`, `counter_tap`, `counter_recorded`, `counter_error` |

## What leaves the browser

KittyKit limits its event payloads in [analytics.ts](../src/analytics.ts). Every event has a screen, display mode and network state. Entry methods distinguish typing, paste, file selection, shared files, URL, caption, title, Shortcut and query. Providers use fixed categories. Other fields cover the retrieval method, file type, approximate size, format, quality band, orientation, action outcome, error category, interface section, direction, count band, time band and playback milestones of 25%, 50% and 75%.

The tag runs in a separate document after opt-in. The app supplies only the site origin and a fixed home or download path. KittyKit excludes input text, original links, query strings, fragments, captions, filenames, clipboard contents, file bytes, archive searches and raw errors from event payloads. Google receives network and browser metadata and can use analytics cookies. Opting out removes the tag, clears queued events and removes the app's GA cookies. It does not revoke previously delivered events.

The same-origin counter receives an empty POST for a post with a listed download, an opened linked asset or a large original handed to the browser, regardless of analytics consent. It stores only an aggregate. Counter events after opt-in can include a snapshot as `link_total`. Never sum snapshots. The counter measures opened links, including repeated opens, and cannot identify unique visitors. Separate local installations have independent totals.
