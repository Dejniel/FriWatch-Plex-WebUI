# Testing

Choose verification for the affected behavior:

- Logic, cache lifecycle, and request contracts: focused automated tests without
  Plex; use the full suite when shared behavior changes.
- Runtime changes: production build and relevant integration checks with Plex.
- Configuration or hardware behavior: an environment representing those conditions.
- Documentation changes: check links, commands, and configuration examples.

Commands are listed in [Development](../README.md#development). Record which
checks passed and which scenarios remain unverified when an environment or
account capability is unavailable.

CI runs `npm audit --audit-level=high` in both `frontend` and `backend`, including
development dependencies, before tests and builds. High or critical advisories,
or a failed audit request, stop the workflow and block Docker publication for
releases and manual runs.

Backend tests use temporary SQLite databases to check initialization, existing
settings, profile isolation, parameterized writes, and persistence after reopening.

## Standalone Plex + FriWatch

`compose.test.yaml` builds FriWatch from the checkout and starts a separate Plex with
its own configuration, volumes, and network. Ports bind to localhost and both
containers use `restart: "no"`. Run from the repository root:

The stable `nevu-test` Compose project name preserves existing test Plex volumes.

```bash
export PLEX_TEST_MEDIA_PATH=/tmp/friwatch-test-media
mkdir -p "$PLEX_TEST_MEDIA_PATH"
docker compose -f compose.test.yaml up --build -d
```

Open FriWatch at `http://localhost:3101` and sign in. For an unclaimed server,
copy its setup code from `docker compose -f compose.test.yaml logs friwatch`,
check the target account and link it. Alternatively, complete setup in Plex Web
at `http://localhost:32401/web`; signing in there alone does not claim the server.
Optionally set `PLEX_TEST_CLAIM` from [plex.tv/claim](https://www.plex.tv/claim)
before the first start. Add sample media to the directory and create libraries
under `/data`. Include movies, episodes, versions, audio tracks, or subtitles
needed by the scenario.

Test linking only on disposable Plex installations. Check incorrect setup codes,
restricted accounts, a changed server/account, rejected claims and a lost write
response. Pending results must offer read-only status checks, not repeat linking;
the claimed flag alone must not report verified ownership. Confirm continuation
uses ordinary Home/PIN selection. Setup must not add secrets to API responses
or query/mutation cache; keep the installer code out of browser storage. Mock cloud claiming
in automated tests; record separately whether a real account was linked.
After a verified claim (including late verification), explicitly unclaim the same
test server: setup must offer a fresh code. Replace its identity during submission
or the ownership read; neither case may verify the replacement server.

Check TV `Seasons` across shows and `Folders` in movie, TV and music libraries.
Use nested folders with mixed files; verify breadcrumbs, Up, browser history,
reload and media actions. Switching type should select its grid/list presentation
and preserve preferences. Check mobile fit, empty/error recovery and cached range
jumps in grids, track lists and galleries.

With controlled slow/stalled Plex responses, check page and poster cancellation
after scrolling away, including work still queued. Timeouts must release capacity
and offer page Retry rather than leave endless placeholders. Stall the first page
during refresh and scroll elsewhere: replacement demand must follow the viewport
without mixing revisions. A failed refresh must still permit new range reads.
Check that shared random catalogs survive one caller leaving and stop after the
last caller leaves; artwork deadlines must not truncate media or subtitle streams.
Fail a page/poster once with 503 or a dropped connection: it should recover with
one retry. Verify backoff releases capacity, shares the original deadline and
stops on navigation; permanent HTTP/validation failures must not retry. Two failed
attempts must still expose manual page Retry. Include a truncated image body.
Check media shelves in full-width and narrow containers on desktop/mobile. All
related titles must remain reachable by buttons, keyboard and swipe. Resizing or
metadata refresh keeps the current item visible; changing titles starts at the
first page. Already-supplied shelf data must not trigger another metadata read.

Arrow-key navigation is enabled by default in **Settings → Playback**. Check cards,
detailed rows, galleries and shelves, including rapid held arrows, unloaded positions, page
boundaries, resizing and contained scrolling. Keep only the usual virtual window
mounted. After navigating to an album and back, the same item should regain focus;
closing details should restore the originating card. Dialogs must keep focus inside.
Tab must still reach secondary actions. Space on the card's main link opens actions;
Space on a normal button activates it. Menus/selects/sliders use the same commands
as a pad, including selects in dialog forms; rating arrows must change the score.
Text fields retain editing keys. While a target is loading, change
source, focus another control or scroll by wheel/touch: late data must not steal
focus. Disable the option and verify ordinary arrow-key scrolling.

For controllers, check Automatic/On/Off in the same settings. Connect a standard
mapped pad: D-pad/left stick moves, A/Cross selects, B/Circle closes the innermost
menu/dialog before page Back, X/Square opens item actions, and Menu/Options toggles
video playback. Enter/A on the video must reveal/focus controls without toggling
playback. Check arrow navigation to settings, Enter/A selection, Esc/B between
settings pages and then closing the popup, and Menu/Shift+F10 or X/Square for settings.
Space and Menu/Options must pause from menus and sliders without selecting their
options; subtitle text fields must still accept spaces. Seek with left/right on
the focused timeline and leave it with up/down. Seek continuously beyond five
seconds with arrows or a pad: focus and controls must remain on the timeline.
Click/drag the timeline after focusing another button, then immediately seek with
arrows. Hold a mouse/touch drag still beyond five seconds; controls stay visible
until release/cancellation, including release outside the player and window blur.
After input stops, controls must hide normally. Hold and release Space/Enter across
a popup opening: no second action should occur on keyup or repeat. Controls must
wake on input and release focus before hiding. Disable keyboard navigation and
check the original player/photo arrow shortcuts.
Switch from mouse to keyboard on a chosen playback-settings control: focus must
stay there or inside its nested select. In a playback-error dialog, Space must
activate the focused recovery button while playback shortcuts are disabled.
Select an option and immediately press Back/Esc before its menu animation ends;
the next command must reach the remaining active overlay.
Test stick drift, held directions, single action presses, two controllers, disconnect,
window/tab switching and disabling support. Held input must not replay on return.
Mocked Gamepad API tests verify routing/lifecycle; real pads and console/TV browsers
are needed to verify device mapping, permissions and on-screen text entry.

Compare phone, tablet, desktop and ultrawide layouts. Check that Home exposes its
first media row on desktop, title headers fit long metadata and expanded descriptions,
and settings navigation stays beside its form. Track lists and album headers should
share a bounded column; catalogs should gain columns as width increases. Check
horizontal overflow, action menus and scrolling after resize.
Also check browser zoom at 125%, 150% and 200%, increased default text size, and
minimum/maximum card sizes. Verify readable captions, separated virtual rows,
dialog scrolling and shared card sizing between Home and libraries.
Include root text sizes of 32 and 36 px without resizing the window; virtual rows
must retain room for captions and playlist positions, including after navigation.
Check unknown top-level/settings addresses and unavailable libraries for a recovery
view, including direct entry, Back and Home. `/settings` should open Account.
For local title IDs, distinguish 404/empty results, 401/403 and failed connections;
retry failed reads and keep cached details only for transient failures. Global Plex
title links should open local copies across libraries or show Discover metadata and
Watchlist without local file actions. Include invalid IDs and profile changes during reads.
Include browse links with literal percent signs, nested URL escapes and malformed
filter objects. Invalid filters must not become an unfiltered read; valid empty
results, retry and cached lists after transient failures should remain usable.
With slow authentication and profile settings, verify that the startup spinner
keeps animating without restarting between stages. Check profile changes during
loading, cached settings after failure, and Retry.
Reject server details with 401/403/503, return a missing server identifier, or stall
the response. Startup must end with a recovery message, without mounting Home or
starting its queries. Retry must recover; profile changes must abort stale reads.
A failed background server refresh must retain the current screen and its edits.
Stall only `/media/providers` with valid server details: browsing must become
available with administration disabled and a retryable warning. Retrying must
restore capabilities without unmounting the current screen.

For server activity, start a scan or maintenance task in standalone Plex. Check
live progress, one continuous icon animation, reduced motion, and separate task
and playback counts. The top-bar preview must contain only current activity;
completion, notices and errors belong to the full page's session history. Check
playback/conversion details, missed events after reconnect/focus, and failed reads
without losing cached entries. Confirm cancellation only for cancellable tasks;
check changed permissions, rejected writes, profile switches during a request,
and a failed refresh after acknowledgement without repeating the write.
For Settings → Dashboard, compare hours, plays and user totals with
Plex Dashboard for 7/30 days, month, year and all available time. Include multiple
devices, simultaneous users and gaps between date buckets. Check local-midnight boundaries and daylight-saving transitions,
seconds-to-hours conversion, one aggregation resolution, and older retained data.
Verify user/period filters across tabs, ranking-to-history navigation, title links,
library filtering and title searches beyond the first native page. Changed totals,
repeated pages and failed reads must offer recovery; an inaccessible report must
not appear as zero usage. Check restricted/direct URLs, profile changes during
reads, cached tab returns, midnight rollover and mobile/enlarged-text layouts.
Check real PMS responses with unnamed accounts and a server without Plex Pass:
referenced unknown accounts remain selectable; empty unused accounts are omitted.
Include users outside Home and confirm the directory arrives before full history.
Verify native response account names, removed accounts, duplicate names and local
versus cloud IDs. Import measured statistics, switch periods/users, refresh and
restart FriWatch: the saved copy must remain, with one aggregation resolution.
Include partial viewing with zero counted plays, corrupt ZIP/SQLite data, changed
server identity, denied access, duplicate starts, and shutdown during import.
Failures must retain the previous copy and remove temporary full database files.
Native statistics keep precedence and hide the import controls. Without a saved
copy, history estimates remain labelled. New history after import uses both its
ID and timestamp, including equal timestamps, and supplements totals, ranking and
chart with labelled estimates. Let polling discover new history without an import;
check user filters, ranking order, striped chart segments and missing runtimes
alongside measured partial time. Import again: the measured copy and new watermark
must replace previous estimates without retaining or adding the old tail twice.
Verify full paging, repeated plays, unavailable runtimes and cancellation; failed
reads must not publish incomplete totals. A failed newer-history read must retain
the measured report with a warning. Hold newer history and import-status reads:
measured rows must appear immediately, with a history-only retry on failure.
Switch tabs during estimation and verify cancellation without stopping the new
view. Native API recovery must hide obsolete estimate errors and import controls.
Check exports containing unrelated SQLite files, rejected response-stream cleanup,
shutdown during authorization, and failed imports while the clock is unchanged.
Delay an older status read past import acknowledgement; it must not stop polling.
If the start response is lost, recheck status instead of repeating the submission.
Play a local sample to verify its live session
and subsequent history entry through the app and proxy.
On mobile, verify section-picker navigation, title-first history entries, explicit
user-history actions and a chart showing the whole interval without horizontal
scrolling. Keep desktop navigation and table presentation available after resizing.

For music/photo libraries, check artist → album → tracks, disc order, playback
during navigation, queue add/remove/reorder and repeated songs. Include native
audio and a format requiring Plex conversion. Verify HLS and DASH audio decisions,
relative session segments, seeking and cancellation while switching tracks/profiles.
Check repeat off/queue/one, manual skips, shuffle/unshuffle without restarting the
current track, and removing the current entry. Reload after seeking in original and
converted audio: the same queue occurrence and position should return paused.
An expired/deleted Plex queue should disappear; Stop should clear the saved selection.
Rate/clear tracks, artists/albums and photos/photo albums; verify the active profile
and rating-dependent filters. Check permitted original-file downloads and version
selection, including WMA/ALAC and photos. Compare downloaded bytes with originals,
and verify actions in the expanded music player and fullscreen photo viewer.
Check nested and mixed photo/video albums, their filters and sorting, and the
chronological `All photos` view, including photos from nested albums. Verify
arrows/swipes across albums, zoom/pan, slideshow, empty-filter recovery and return
to the same gallery position. Queue/profile lifecycle and request contracts also
have mocked tests; browser playback with synthetic audio does not verify PMS
conversion or device codec support.

Check the shared file inventory on the title and in its dialog: every video,
audio and subtitle track must remain under its version and part. Include duplicate
names, stream-specific bitrates, flags, missing metadata and long titles on mobile
and with enlarged text.

For file deletion tests, mount a separate directory of disposable samples writable
by Plex; the normal `/data` sample mount remains read-only. Check deleting one
version while retaining another, all parts of a multipart version, and whole
video/track/photo items. Verify disk contents, library updates and closing deleted
details. Test denied permission, changed file inventories, lost responses and
profile changes; retry after an acknowledged deletion must only check status.

Ports are configurable through `PLEX_TEST_PORT` and `FRIWATCH_TEST_PORT`.
For a remote host, forward the localhost ports through an SSH tunnel.
Use `PLEX_TEST_IMAGE` to select a Plex version and record it with test results.
Authentication and online metadata features still use Plex services.

For playback checks, generate synthetic samples with local FFmpeg:

```bash
bash tools/generate-playback-samples.sh "$PLEX_TEST_MEDIA_PATH/PlaybackSamples"
```

Add `/data/PlaybackSamples` as a movie library. Samples cover MP4 (including a
ten-minute file with metadata at the end), MKV with two
audio tracks and SRT, AC3, styled ASS, VP9 (libvpx), and HEVC Main 10 (libx265).
Check Original, lower bitrate, track changes while paused, subtitles, seeking,
resume, trailers, and Watch Together.
Rapidly pause/resume after seeking: the player must settle on the last requested
state without a continuing loop of native play/pause events.

Test versions with different durations: switching through Video, Audio or Subtitles
must retain relative progress and pause, while changes within one file keep exact
seconds. Verify long settings lists with wheel, touch and keyboard on short/narrow
viewports and enlarged text; the last option and navigation button must remain
reachable.

Every Plex source must negotiate HLS/DASH
through `/decision`; preparation/start must use the same session and parameters.
Original quality must still fetch segments, with no video request to
`/library/parts/.../file`. Verify start before the complete media is downloaded
and bounded buffering on a long sample, including MP4 with metadata at the end.

Verify setup errors remain distinct from absent media. A failed queue should show
a retryable warning while the video continues; reporting failures should leave it
playing. Switching items/profiles must cancel setup and retain the old source's
token/session for its final progress report.
After a decoder/format failure, allow one different negotiated H264/AAC alternative.
Network retries must keep the source/session, and subtitle failures must warn
without restarting video. Check retained pause/position, stale events after an
item/profile change and terminal HTTP 401/403/404 errors.
For copied video, check seeking outside the buffer: decoded frames/audio
must resume near the requested position, including files with long GOPs.
Check continuous video buffering across segment boundaries and playback while
subtitle extraction is still pending; subtitle downloads must not stall video.
Match a standalone sample and search/download real provider subtitles. Verify
attachment when the provider ID differs from the library stream ID, selection,
visible cues, disabling and retention after a full page reload and quality/session change. A failed
selection must remain retryable; navigation/profile changes cancel stale work.
Include a long **converted** sample with early/late cues: show text before the
response ends, then seek forward and back to a known cue. An open cue ending
with one newline must render without waiting for the next cue or EOF.
Check multiline captions with controls visible/hidden, paused and fullscreen,
including portrait/landscape sizes. Controls must leave captions readable without
restarting video or rereading subtitles; resizing must retain readable text size.
Inspect stream parameters and Plex's active session to distinguish copying from
conversion; a decision alone does not prove playback. Text subtitle output loads
after video readiness. Browser/device codec support,
native Safari HLS, HDR, and hardware transcoding require suitable environments.

On title pages, resize through desktop/mobile layouts and change text size.
Check action overflow, keyboard focus, and original-file selection from the menu.
Save and clear a rating, including a failed request.
Check 0–10 scores and provider labels on cards, details and reviews, with separate
Rotten Tomatoes critic/audience scores and no computed friend average. A missing
score must stay absent. Change title/profile during a pending rating save.
Check spoiler expansion, creating/editing a review, failed saves, and profile
changes during a save. Check the review editor from the star menu and both section
headers; your review should appear once, first in Recent, immediately after saving.
Live review writes use the account’s Plex privacy settings.

For server/library preferences, check grouping, search, advanced options, empty
enum choices, boolean descriptions, decimal values, default restoration and
mobile labels. Save one field and verify that untouched preferences are omitted.
Refresh while editing, retry a failed save, and change profile/server during both
the write and subsequent read. Verify restricted/non-manager access and hidden
fields using mocked endpoints. Use only standalone Plex for automated settings
writes; connection and transcoder settings require representative environments.

Plex Home, reviews and sharing change the cloud account even from a standalone
server. Use mocked writes for automation. Check draft preservation on background
refresh, partial Home edits, inline errors/retry, and profile changes during both
the write and subsequent revalidation. Verify that Home membership changes also
refresh library access, while PINs stay outside storage and the mutation cache.
For Sharing, use different local library keys and Plex.tv section IDs, duplicate
titles and reordered sections. Verify email/Home access, retained restrictions,
fresh mappings after library changes, and no write after a missing or invalid
cloud directory. Revoking access must not depend on that directory.

For list browsing, create a collection and video/audio playlists in test Plex using
the samples. Check their library views, search, empty states, and back links.
Check the top bar at narrow desktop widths, long library names, overflow-menu
keyboard focus, and profile-specific pins/order/icon mode. Mobile should retain
full names and keep its drawer open while arranging libraries.
Verify playlist order with Next, playback completion, and returning to the list;
include repeated titles, episodes, and another profile when available. For large
lists, check the last item and retry a failed page or playback queue.
Jump away and back to cached ranges: cards should appear without an intervening
empty frame or another page read. Check poster crossfades (500 ms), reduced motion,
window/contained scrolling, resizing and lists with an initially unknown total.
Check adding from cards and title details to existing and new lists, preserving
their contents, and action availability for users without management permission.
Edit playlist name/description, move entries to arbitrary positions and First/Last,
remove individual occurrences, and confirm deletion. Check mobile/keyboard input,
profile changes during saves, empty results, and retained scroll after edits.
For smart playlists, check metadata/deletion and disabled manual item editing.
For music playlists, add tracks and complete albums/artists from their menus,
verify audio/video separation, and start playback at a selected track or shuffled.
Edit saved contents while the native playback queue continues independently.
Check music playlist rows, album/artist links and the same editing dialogs on mobile.
Change titles and list contents in Plex while browsing FriWatch; check background
updates, retained scroll/filters, hidden-tab return, connection recovery and Retry
after a failed refresh. Include a scrolled multi-page list and profile switches.
Jump to a distant range after replacement page requests have started; obsolete
requests must not block publication, and another consumer must retain its shared
page. Delete an episode in test Plex and check season/show counts and On Deck.
Check that edited genre/actor tags refresh filter options, while description-only
edits preserve unaffected discovery directories.

Check **Edit metadata** from video, music and photo menus as a server manager:
type-specific fields, tag add/remove, field locks, native image choices, file/URL
uploads and artwork removal. Save an image with its lock disabled and verify it
stays unlocked. A background refresh must retain the draft; failed saves must keep
edits and retry without repeating acknowledged uploads. Change profile/server
during a save and check that stale completion cannot update the new session.

Check **Match/Fix Match/Unmatch** for movies, shows, artists and albums. Verify all
source file paths and copying, folder locations when Plex provides them, and
matching when source locations are absent or fail to load. Search by
title and [native external ID](https://support.plex.tv/articles/201018497-fix-match-match/),
choose a PMS-provided agent, and distinguish album editions by artist. Exact IDs
must ignore the prefilled year; albums require a MusicBrainz release ID. Match
artists and albums separately, using compatible library agents. Check
empty results, retry after a failed request, and that scrolling the source card
away preserves the dialog. Closing or switching profiles must cancel stale work.

Stop with `docker compose -f compose.test.yaml down`. Adding `-v` resets the
test stack's volumes; sample media remains in the host directory.

## Full search results

Check quick suggestions and Enter/View all results, then search across video,
music and photos. Verify type, library, exact-year and year-range filters in the
URL, removable chips, empty results, and back/forward scroll restoration. Include
a match beyond the first 100 native results and filtered pages with no matches;
the page must continue loading before declaring the result empty. Check retry
after transport failure or changed source totals, cancellation during typing and
profile switching, keyboard navigation, phone widths and enlarged text. Confirm
that rows/cards use the existing playback, action-menu and photo-viewer flows.
