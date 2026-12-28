# Product roadmap

Status: active

This document lists planned product work. Implemented functionality is described
in the [README](../README.md) and release notes.

## Now

### Multiple selection and batch actions

Episode selection already uses the shared scoped ID model; library integration
and the actions below remain planned.

- Add shared multiple selection to library grids and detailed lists for video,
  music and photos, with mouse, keyboard and touch support.
- Apply existing actions to selected items according to media type and Plex
  permissions, such as adding to lists or marking video watched/unwatched.
- Reuse selection when adding photos to user-created albums.

## Next

### Music and photo workflows

- Extend photo zoom with pinch/actual size and add slideshow settings.

### Controller and TV navigation

- Refine text entry and viewing from a distance; verify controller/remote
  behavior on representative console and TV browsers.

## Later

### Playback statistics

- Read Plex's native historical aggregates through a database export or direct
  read-only access to its SQLite file. Evaluate export cost on larger libraries
  and reuse the report model, replacing full-runtime history estimates where possible.

### Smart lists

- Add creation and editing of smart playlist/collection rules, with Plex
  evaluating list membership.

### Experience improvements

- Consider gapless music playback, lyrics and music recommendations as separate extensions.
- Refine artist/album pages, the persistent music player and queue, and the photo
  gallery for desktop and mobile.
- Extend Plex Home editing with profile pictures and custom rating/label restrictions;
  preserve existing restrictions when changing library access.
- Add removal of a written Plex review while preserving ratings and watch history.
  Plex's [current delete operation](https://support.plex.tv/articles/user-reviews/)
  removes both rating and review; confirm a text-only operation first.
- Revisit Home separately for desktop and mobile.
- Consider an alternative title-details layout that is less dependent on a
  large backdrop while preserving the current cinematic view.

### Multiple Plex servers

Treat combined libraries as a separate source architecture covering tokens,
deduplication, routing, availability, and playback rather than merging result
arrays in the UI.
