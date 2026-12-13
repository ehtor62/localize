# Nearby prototype

A single-page browser prototype that lists places of interest around your current position and shows them on a radar. It tests how often a mobile app would need to download place lists and details as you move, and how that should change with your speed.

Places come from Wikipedia: every article with coordinates counts as a place. The app calls the public Wikipedia API directly from the browser, with no API key or server of its own.

- **Language:** by default the Wikipedia edition follows the browser language, so a `de-CH` phone uses de.wikipedia.org; anything that isn't a plain language code falls back to English. **Settings → Wikipedia language** can fix it to one of 25 large Wikipedias instead; the choice is remembered on the device. Switching downloads the places again in the new language, right away if live; if paused, the app goes back to "Show places nearby". The app's own texts stay in English. **Settings → Statistics** shows which edition is in use. Smaller editions can have far fewer places; in central Basel German Wikipedia has about three times as many as English.
- **Categories:** the small tag under a name is the place's category, looked up in Wikidata. You can hide categories in Settings; see [Categories](#categories).

## Running it

Open `index.html` in a browser. No build step or server is needed.

The first screen has one button, **Use my location**, which starts the browser's geolocation (`watchPosition`, high accuracy). Until the first fix it shows "Finding your position…". If location access is denied, it says how to allow it; tap the button again afterwards. GPS only works over HTTPS, so on a phone use the deployed address below.

The page follows the phone's light or dark mode. **Settings → Appearance** can instead fix it to **Light** or **Dark**; the choice is remembered on the device and applied before the page first appears.

## Deploying

The site is hosted on Vercel at **https://localize-pi.vercel.app**. GPS in mobile browsers only works over HTTPS, so test on a phone through this address rather than a local file.

The GitHub repo is connected to the Vercel project `localize`:

- **Push to `master`** to deploy to production. The live URL updates about a minute after the push.
- **Push to any other branch** to get a preview deployment with its own URL. Preview URLs require a Vercel login.

There is no build step. Vercel serves `index.html`, `style.css`, `map.js`, `classify.js` and `app.js` as they are.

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
2. You are at least `D` (refetch distance, see [Travel mode and settings](#travel-mode-and-settings)) from the centre of the last download.
3. The visible radius plus margin no longer fits inside the downloaded area.

Each download covers a circle of radius `R + margin + D` around the current position. That leaves room to move `D` metres before a refetch while the list stays complete. Only one list download runs at a time; position updates during a download don't start another.

Wikipedia limits each list download to a 10 km radius and 500 places:

- The radius can be at most 5 km, and `D` is shortened for large radii, so the download area never exceeds 10 km.
- If 500 places come back, only the area up to the farthest of them is complete, and the statistics say "list capped at 500 places".

In that case the app refetches only after you've moved `D` metres, never on every position update.

Opening a place while online counts one **description download**: the article's introduction, as plain text, with a link to the full article. Each place's description is downloaded only once and then cached until the page is reloaded.

### When a download fails

Downloads time out after 15 seconds.

- **List download fails:** a warning under the radar says "Couldn't download places (…)" and the main button reads **Try again**. The app leaves online mode, keeping the previous list in `closed` mode if there was one, and doesn't retry by itself. Wikipedia sometimes answers "Search is currently too busy"; trying again a little later usually works.
- **Description download fails:** the place's panel says so. Tap the place to close it and tap again to retry.

### Pausing

**Pause updates** switches to `closed` and stops all downloads. The list and radar keep updating from the last downloaded area as you move.

- If you leave the area covered by the last download, a warning says "Outside the downloaded area" and the line under the button says you've left it.
- Opening a place shows its description only if it was downloaded while live. Otherwise the panel says it wasn't downloaded yet.

Tap **Update places** to go live again. The next update downloads a fresh list if needed.

### Two views: Overview and Ahead

A toggle at the top of the main card switches between two views of the same places. The choice is remembered on the device.

- **Overview** is the radar: where places are around you, in every direction.
- **Ahead** is the travel view: what's coming up, by name, as you move.

### Ahead (travel view)

- **The lane:** a dashed centre line is your path, and the orange arrow at the bottom is you. Places within ±90° of your direction of travel and within the radius appear as cards, on the left or right of the line depending on their side.
- **Height = how far ahead:** a card's height is its distance along your direction of travel. Places right next to you sit at the bottom line, and the top is your radius (200 m walking, 500 m bike, 1.5 km car); the scale is marked on the centre line. As you move, cards glide down. Because the height is the distance *ahead*, a place 90 m away but mostly to the side sits lower than one 80 m straight ahead.
- **Colours:** each card has a light tint and a stripe in its category's colour on its outer edge: the left edge for places on your left, the right edge for places on your right. The category symbol stands in front of the distance. The same colours mark the "Just passed" entries and the category buttons in Settings, which serve as the legend. Places whose category isn't known yet are grey. Magenta is kept for the selected place. The details panel that opens when you tap a place has the same category stripe on its left edge.
- **Each card** shows the name, the straight-line distance and the side ("ahead", "left" or "right"). There is no arrow, to leave room for the name: instead, a thicker section of the edge stripe sits where an arrow would point. Near the top means diagonally ahead, the middle straight to the side, the bottom slightly behind.
- **Crowded areas:** cards that would overlap are pushed up in order, nearest first. Cards that no longer fit are counted as "+N more ahead" at the top of that side.
- **Just passed:** when a place falls more than 100° behind your direction (the extra 10° stops it flickering at the side), it moves to a faded "Just passed" row under the lane for 30 seconds, or until it leaves the radius. At most 4 are shown.
- **Tap a card or a "Just passed" entry** to open the same popup as a radar dot, with the Wikipedia description.
- **Direction:** while you move (3 km/h or more), "ahead" is your direction of travel. Standing still, it is where the phone points, from its compass, so the lane follows as you turn. Turning on the spot doesn't move places to "Just passed"; only moving past them does. Without a compass reading (a laptop, or access declined on an iPhone), the last direction of travel is used, or north before you've moved, and a note under the lane says so.
- **Compass permission:** iPhones ask once for access to motion and orientation, when you tap **Use my location**. Other phones don't ask.
- **Map:** the Ahead view has no map and downloads no map tiles.

### Radar

- You are the orange arrow in the centre, pointing in your direction of travel, with a soft cone showing that direction. Until a heading is known you are an orange dot.
- The solid rings are at ⅓, ⅔ and all of `R`; the dashed ring marks `R + margin`. The outer solid ring is labelled with `R`. The label sits at the bottom and slides along the ring to a free spot when a dot gets close, so it never hides a place. N, E, S and W sit around the edge.
- The badge at the top left shows your speed. The badge at the top right switches between **Heading up** (the radar turns so your direction of travel is up) and **North up**. Before a heading is known, north is up in both cases.
- **Tap a dot** to open a popup below the radar with that place's name, direction, live distance and Wikipedia description. The dot turns bold and magenta, the same as when you tap a list entry; the matching list entry and the popup are outlined in the same colour. The description is downloaded on the first tap if you're live. Tap the same dot again, empty radar space, ✕ or Esc to close it. Tapping another dot switches the popup, and tapping a list entry closes it. The popup also closes by itself when the place leaves the radius. The tap picks the nearest dot within about 24 px of your finger.

### Map in the radar

The radar shows a muted street map (streets, paths, railways, buildings, water, parks and woods) inside the compass band, centred on you and turned the same way as the dots. It has no labels, so nothing ends up upside down in heading-up mode. Light and dark colours follow the page theme.

- **Source:** vector tiles from [OpenFreeMap](https://openfreemap.org), built from OpenStreetMap data in the OpenMapTiles schema. No account or key is needed and there are no request limits. `map.js` decodes the tiles itself and draws only the layers above; no map library is used. The required credit is shown under the radar.
- **Detail:** walking uses the most detailed tiles (zoom 14); bike and car use less detailed ones (zoom 13 and 11), with thinner lines.
- **Downloads:** map tiles are only requested while **Live**, for the area the radar shows, at most 4 at a time. Nothing is downloaded ahead; OpenFreeMap only allows area downloads that the user starts. A street-level tile covers about 1.6 × 1.6 km and is about 250 KB over the network in a dense city centre, so a walk usually needs one or two. **Settings → Statistics** counts map downloads and their size.
- **Paused:** the map keeps showing what was already loaded, and is blank where nothing was loaded. Tiles stay in memory (up to 40) until you restart location or reload the page.
- **Errors:** a failed tile is retried after 30 seconds while live; the statistics show the last error.

### List

- The header says how many places are nearby and within which radius.
- A place appears when it comes within `R` and stays until it is more than `R + margin` away. This keeps places from flickering at the edge.
- The list shows the 40 nearest places, sorted by distance. Each has an arrow badge pointing towards it, turned the same way as the radar.
- Tap a place to open its description in the list; tap again to close it.

## Keep screen on

**Settings → Keep screen on** stops the phone from dimming and locking while the app is open in front. It is off by default, remembered on the device, and uses more battery.

- It uses the browser's Screen Wake Lock, which needs HTTPS and a recent browser (on iPhones iOS 16.4 or later). Where it isn't available, the switch is greyed out.
- Switching to another app or locking the phone ends it; it resumes when you return. It does not keep GPS running in the background.
- The phone can refuse, for example in battery-saving mode. Settings then says so, and the next tap in the app tries again.

## Categories

City centres have far more places than anyone wants to see, so **Settings** (the gear icon) has a **Show these places** section with twelve categories. Tap one to hide or show it, or use **All** / **None**. All are shown by default, and the choice is remembered on the device.

Museums & culture · Theatres & cinemas · Churches & religion · Sights & monuments · Parks, nature & water · Streets & squares · Stations & transport · Schools & institutions · Hotels, food & business · Towns & districts · Other buildings · Everything else

- **Effect:** hidden places disappear from the radar, the Ahead view and the list. The list header says how many are hidden. The 40-place limit applies after filtering, so hiding categories makes room for places farther away.
- **Numbers** on the buttons count the places of that category within the current radius, hidden or not.
- **Source:** [Wikidata](https://www.wikidata.org), without an account or key. After each list download, `classify.js` asks for the types of the new places ("stone bridge"), then which category each type belongs to. A place that fits several gets the first in the order above. Places Wikidata has no fitting type for land in "Everything else".
- **Downloads:** normally one or two requests per list download, only while **Live**. Places and types already seen are remembered on the device and not asked for again, so reopening the app in the same area needs no lookup. **Settings → Statistics** counts the lookups.
- **While loading or after a failure,** places without a category yet are all shown. A failed lookup is retried after 30 seconds while live, or after the time Wikidata asks for when it limits requests (usually 2 minutes).
- **Changing the grouping:** edit `LIST` at the top of `classify.js`.

## Travel mode and settings

Each travel mode has a radius, which you can change in **Settings** (the gear icon at the top right). Two more distances are calculated from it:

| Value | How it's set | Meaning |
|---|---|---|
| `R` (radius) | Settings | Places within this distance are shown. |
| `margin` | `R / 8`, at least 15 m | How far beyond `R` a place stays listed. Also used for the coverage check. |
| `D` (refetch distance) | `1.2 × R`, at least the mode's minimum | Distance moved from the last download centre before a new download. |

Defaults:

| Mode | R | Margin | D | Minimum for D |
|---|---|---|---|---|
| Walk | 200 m | 25 m | 250 m | 250 m |
| Bike | 500 m | 63 m | 600 m | 600 m |
| Car | 1500 m | 188 m | 2000 m | 2000 m |

The minimum for `D` keeps a small radius from causing more downloads. The field in Settings always shows and edits the **current** mode's radius, from 50 to 5000 m. Changes apply immediately, which can trigger a download if live, and are remembered on the device for each mode. Settings shows the default next to the field.

### Auto vs locked

The **Travel mode** card has four buttons: Auto, Walk, Bike and Car.

- **Auto** (default): the mode follows your speed. A small dot marks the mode Auto has picked, and the line below says which one it is, or which one it's switching to.
- **Walk / Bike / Car**: picking one locks that mode and turns automatic switching off. Tap **Auto** to unlock.

**Settings → Statistics** shows the current mode, speed, heading, the list and description download counters, and the Wikipedia edition.

### How auto selection works

- Speed and the direction of travel come from the position history of the last 45 seconds. Standing still, the radar's **Heading up** and the Ahead view use the phone's compass instead (see [Ahead](#ahead-travel-view)). Speed is calculated once that history spans at least 8 seconds. Heading is updated only when you have moved more than 8 m in that window.
- The 45-second speed is an average. The **current** speed, shown on the radar and the Ahead view, comes from the phone's GPS. If the phone doesn't supply one, it is calculated over about the last 8 seconds.
- Mode by speed: below 7 km/h is **walk**, below 30 km/h is **bike**, and anything faster is **car**.
- **Switching up** (walk → bike → car) happens as soon as the current speed reaches the top speed of the current mode, going straight to car if it's fast enough. Two position readings in a row must agree, normally a second or two, so that a single GPS glitch doesn't switch the mode.
- **Switching down** happens when the average speed has been in a slower mode's range for **3 minutes**, so a short stop at traffic lights doesn't drop you back to walk.
