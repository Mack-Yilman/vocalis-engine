# Vocalis Engine

Backup copies of the Piper engine and voices used by the [Vocalis TTS](https://github.com/Mack-Yilman/vocalis-tts) installer for Obsidian.

The installer tries the official source first and only falls back to these copies if it is unavailable. Both must match the same pinned SHA-256, so a copy can never install anything different from the original. Nothing here is modified.

You do not need to download anything from this repository: use `vocalis-setup.cmd` from Vocalis TTS.

## Releases

| Tag | Contents | Original source |
|---|---|---|
| `engine-2023.11.14-2` | `piper_windows_amd64.zip` and its source code | [rhasspy/piper](https://github.com/rhasspy/piper) (archived) |
| `voices-b4e358ff` | Sharvard (es_ES) and LJSpeech (en_US), medium quality | [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices) |
| `ambience-2026.12` | Optional background sounds for Vocalis TTS 1.6.0+: 16 ambiences and 12 music tracks, 20 scenes | Blanket, Freesound, Scott Buckley, Kevin MacLeod (see its `CREDITS.md`) |
| `ambience-2026.12-2` | The same, plus 41 short sound effects and a chapter stinger for Vocalis TTS 1.7.0+ (cinematic mode) | The above, plus Freesound authors (see its `CREDITS.md`) |

A published release is never replaced: a new version gets a new tag.

### Background sounds (`ambience-*`)

Unlike the engine and voices, this pack is **processed** (it is the only release here that is not an identical copy): each
sound is loudness-normalized to −20 LUFS, long ambiences are cut into seamless 50 s loops, and everything is encoded as
Opus. Every file keeps the license of its original work (CC0, CC BY 3.0/4.0 or public domain); `CREDITS.md` inside the
pack lists author, source and changes for each one, as CC BY requires.

It is built reproducibly with `node ambience/armar.mjs` (needs `ffmpeg`) from [`ambience/fuentes.json`](ambience/fuentes.json),
which pins every source URL (Blanket at a fixed commit). The output goes to `_dist/` and is not committed.

Sound effects (`sfx/`, since `ambience-2026.12-2`) are trimmed to at most 8 s with silence removed and a short fade-out,
mixed to mono and normalized to −18 LUFS. Their candidates are checked with `node ambience/candidatos.mjs`, which reads
license, author and duration from each Freesound page (only CC0 and CC BY are accepted) and builds a local page to listen
and approve them; `--aplicar` writes the approved ones into `fuentes.json`. `node ambience/publicar.mjs` then pins the
zip's version, SHA-256 and size in the Vocalis TTS installer.

## Licenses and attribution

These are third-party works, each under its own license. See [`LICENSES/`](LICENSES/) and [`ATTRIBUTION.md`](ATTRIBUTION.md).

| Component | License |
|---|---|
| Piper | MIT |
| piper-phonemize | MIT |
| eSpeak-NG (`espeak-ng.dll`, `espeak-ng-data`) | GPL-3.0 |
| ONNX Runtime 1.14.1 | MIT |
| Sharvard voice | Dataset: CC BY 3.0 |
| LJSpeech voice | Dataset: public domain |

**Corresponding source:** the `engine-2023.11.14-2` release includes the source of Piper, piper-phonemize and eSpeak-NG, including the exact eSpeak-NG commit (`0f65aa30`) that was on `master` when the engine was built. That commit was inferred from the fork's history, because the build used `master` rather than a pinned commit.

---

Maintained by Mack Chirinos.
