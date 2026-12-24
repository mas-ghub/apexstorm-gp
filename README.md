# Apexstorm GP

An original arcade racing game for iPad, phone, laptop and desktop: 39 circuits shaped on real Grand Prix tracks (including Monaco with its harbour, tunnel and Casino), endless invented ones, championships, elimination, time trials, changing weather, soft-body crashes, live commentary and rivals who argue on the radio. It installs as an app and plays without a connection.

There is no build step. The files in this repository are the game.

## Put it online

The game needs an `https://` address to install, to play offline and to use tilt steering. With GitHub Pages:

1. Open **Settings > Pages**.
2. Under **Source**, choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
3. After a minute or two it is live at `https://mas-ghub.github.io/apexstorm-gp/`.

GitHub Pages works with public repositories on the Free plan. A private repository needs a paid plan. A Pages site can be opened by anyone with the address, even when the repository is private.

## Install it

- **iPad and iPhone:** open the address in Safari, tap Share, then **Add to Home Screen**.
- **Android, Windows, Mac and Linux (Chrome or Edge):** use **Install** in the address bar, or **Settings > Install** in the game.

## Try it on your own computer

```
python3 -m http.server 8000
```

Then open `http://localhost:8000`. Opening `index.html` straight from the disk does not work.

## Change it

Push to `main`. Players download the new version in the background while they play, and get it the next time they open the game.

If you add a file, add its path to `FILES` in `sw.js` so it is there offline.

| Path | What it does |
| --- | --- |
| `js/main.js` | Races, modes, controls, cameras, menus |
| `js/track.js`, `js/props.js`, `js/kit.js` | Circuits, scenery, buildings, voxel look |
| `js/circuits.js` | 38 circuits shaped on real Grand Prix tracks, and the generator for invented ones |
| `js/survey.js` | Measured heights, start lines and corner names of the real circuits |
| `js/venues.js`, `js/landmarks.js` | The setting of each real circuit, and the landmarks in it |
| `js/monaco.js` | The Monaco street circuit: layout, terrain, landmarks, harbour |
| `js/cars.js`, `js/cockpit.js` | Cars, handling, rivals, contact, the cockpit with its working wheel display and mirrors |
| `js/lens.js` | Rain on the camera lens: every drop lands, hangs, joins up and runs |
| `js/driver.js` | The driver: gloves, helmet, torso and arms, sculpted by `tools/driver/make.py` |
| `js/director.js` | The TV-style cameras of attract mode |
| `js/version.js` | The version number on screen: raise it with every push |
| `js/fx.js`, `js/post.js` | Weather, particles, explosions, quality levels |
| `js/audio.js`, `js/voice.js`, `voices/` | Engines, music, commentary and radio |
| `js/app.js`, `sw.js`, `manifest.webmanifest`, `icons/` | Installing, offline play, updates |
| `tools/` | Sources for `js/three.js`, the icons and the voices |

To rebuild `js/three.js`, run `npm install && npm run three` in `tools/`. The scripts in `tools/voices/` record how the lines were written and made. The voices are invented: Kokoro (Apache 2.0) gives each character a sound and a mood, and [Pocket TTS](https://github.com/kyutai-labs/pocket-tts) by Kyutai (CC BY 4.0) acts the lines. `voices/x.*` holds the strong language, which is only downloaded when that setting is on. They hold paths from the machine they ran on, so adjust those before running them.

## Credits

[three.js](https://threejs.org) (MIT), and the Anybody and Instrument Sans typefaces (SIL Open Font License). The outlines of the real circuits come from [f1-circuits](https://github.com/bacinger/f1-circuits) (MIT). Their licences are in `licenses/`. The teams, drivers and sponsors are invented. This is an unofficial game with no connection to any championship, circuit or team. Their heights, start lines and corner positions were worked out from car positions in the public timing data of [TracingInsights](https://github.com/TracingInsights) (Apache-2.0). Landmarks are the author's own simplified models, moved closer to the road than they really are.
