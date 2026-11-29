# Nearby prototype

A single-page browser prototype that lists places of interest around your current position and shows them on a radar. It tests how often a mobile app would need to download place lists and details as you move, and how that should change with your speed.

Places come from Wikipedia: every article with coordinates counts as a place. The app calls the public Wikipedia API directly from the browser, with no API key or server of its own.

- **Language:** the Wikipedia edition follows the browser language, so a `de-CH` phone uses de.wikipedia.org. Anything that isn't a plain language code falls back to English. **Advanced → Statistics** shows which edition is in use. Smaller editions can have far fewer places; in central Basel German Wikipedia has about three times as many as English.
- **Categories:** the small tag under a name is Wikipedia's coordinate type (for example `landmark`, `edu`, `river`). Many articles have none.

## Running it

Open `index.html` in a browser. No build step or server is needed.

The first screen asks for a location source:

- **Use my location** uses the browser's geolocation (`watchPosition`, high accuracy). Until the first fix it shows "Finding your position…". If access is denied, it says how to allow it and suggests the demo walk.
- **Try a demo walk in Basel** simulates movement starting in Basel at 5 km/h heading north. A **Demo walk** card then lets you turn left or right by 30° and set the speed to 5, 18 or 50 km/h.

You can switch source later under **Advanced → Location source**. Starting either source stops the other and resets all state: position, history, downloaded list, counters, open places, and mode back to idle.

The page follows the phone's light or dark mode.

## Deploying

The site is hosted on Vercel at **https://localize-pi.vercel.app**. GPS in mobile browsers only works over HTTPS, so test on a phone through this address rather than a local file.

The GitHub repo is connected to the Vercel project `localize`:

- **Push to `master`** to deploy to production. The live URL updates about a minute after the push.
- **Push to any other branch** to get a preview deployment with its own URL. Preview URLs require a Vercel login.

There is no build step. Vercel serves `index.html`, `style.css` and `app.js` as they are.

## Live / Pause flow

The app has three modes, shown in the status badge in the header:

| Mode | Badge | Main button | Meaning |
|---|---|---|---|
| `idle` | Not loaded | Show places nearby | Nothing downloaded yet. |
| `online` | Live (Live · updating during a download) | Pause updates | The list follows you and is re-downloaded as needed. |
| `closed` | Paused · from HH:MM | Update places | The last downloaded list is kept, with no new downloads. |

One main button under the radar switches between going live and pausing. After a failed download it reads **Try again**. A short line under the button says what it will do.

### Going live

**Show places nearby** (or **Update places** when paused) switches to `online`.

While online, each position update triggers a list download if any of these is true:

1. Nothing has been downloaded yet.
2. You are at least `D` (refetch distance) from the centre of the last download.
3. The visible radius plus margin no longer fits inside the downloaded area.

Each download covers a circle of radius `R + margin + D` around the current position. That leaves room to move `D` metres before a refetch while the list stays complete. Only one list download runs at a time; position updates during a download don't start another.

Wikipedia limits each list download to a 10 km radius and 500 places:

- If `R + margin + D` is over 10 km (only possible with edited settings), the download covers 10 km.
- If 500 places come back, only the area up to the farthest of them is complete, and the statistics say "list capped at 500 places".

In both cases the app refetches only after you've moved `D` metres, never on every position update.

Opening a place while online counts one **description download**: the article's introduction, as plain text, with a link to the full article. Each place's description is downloaded only once and then cached until you restart GPS or the demo walk.

### When a download fails

Downloads time out after 15 seconds.

- **List download fails:** a warning under the radar says "Couldn't download places (…)" and the main button reads **Try again**. The app leaves online mode, keeping the previous list in `closed` mode if there was one, and doesn't retry by itself. Wikipedia sometimes answers "Search is currently too busy"; trying again a little later usually works.
- **Description download fails:** the place's panel says so. Tap the place to close it and tap again to retry.

### Pausing

**Pause updates** switches to `closed` and stops all downloads. The list and radar keep updating from the last downloaded area as you move.

- If you leave the area covered by the last download, a warning says "Outside the downloaded area" and the line under the button says you've left it.
- Opening a place shows its description only if it was downloaded while live. Otherwise the panel says it wasn't downloaded yet.

Tap **Update places** to go live again. The next update downloads a fresh list if needed.

### Radar

- You are the orange arrow in the centre, pointing in your direction of travel, with a soft cone showing that direction. Until a heading is known you are an orange dot.
- The solid rings are at ⅓, ⅔ and all of `R`, labelled with `R` at the bottom; the dashed ring marks `R + margin`. N, E, S and W sit around the edge.
- The badge at the top left shows your speed. The badge at the top right switches between **Heading up** (the radar turns so your direction of travel is up) and **North up**. Before a heading is known, north is up in both cases.
- **Tap a dot** to open a popup below the radar with that place's name, direction, live distance and Wikipedia description. The dot turns bold, the same as when you tap a list entry. The description is downloaded on the first tap if you're live. Tap the same dot again, empty radar space, ✕ or Esc to close it. Tapping another dot switches the popup, and tapping a list entry closes it. The popup also closes by itself when the place leaves the radius. The tap picks the nearest dot within about 24 px of your finger.

### List

- The header says how many places are nearby and within which radius.
- A place appears when it comes within `R` and stays until it is more than `R + margin` away. This keeps places from flickering at the edge.
- The list shows the 40 nearest places, sorted by distance. Each has an arrow badge pointing towards it, turned the same way as the radar.
- Tap a place to open its description in the list; tap again to close it.

## Travel mode and settings

Each travel mode has three values:

| Setting | Field under Advanced | Meaning |
|---|---|---|
| `R` | Radius (m) | Places within this distance are shown. |
| `D` | Refetch (m) | Distance moved from the last download centre before a new download. |
| `p` | Margin (%) | Margin as a percentage of `D`, so `margin = D × p / 100`. Used for the hide threshold and the coverage check. |

Defaults:

| Mode | R | D | p | Margin |
|---|---|---|---|---|
| Walk | 200 m | 250 m | 10 % | 25 m |
| Bike | 500 m | 600 m | 10 % | 60 m |
| Car | 1500 m | 2000 m | 10 % | 200 m |

The three fields under **Advanced** always show and edit the **current** mode's values. Edits apply immediately, which can trigger a download if live, and last until the page is reloaded. They are not saved.

### Auto vs locked

The **Travel mode** card has four buttons: Auto, Walk, Bike and Car.

- **Auto** (default): the mode follows your speed. A small dot marks the mode Auto has picked, and the line below says which one it is, or which one it's switching to.
- **Walk / Bike / Car**: picking one locks that mode and turns automatic switching off. Tap **Auto** to unlock.

**Advanced → Statistics** shows the current mode, speed, heading, the list and description download counters, and the Wikipedia edition.

### How auto selection works

- Speed and heading come from the position history of the last 45 seconds. Speed is calculated once that history spans at least 8 seconds. Heading is updated only when you have moved more than 8 m in that window.
- Target mode by speed: below 7 km/h is **walk**, below 30 km/h is **bike**, and anything faster is **car**.
- The target must hold continuously before the mode switches:
  - **30 seconds** to move to a faster mode (walk → bike → car).
  - **3 minutes** to move to a slower one, so a short stop at traffic lights doesn't drop you back to walk.
