# Vocalis Engine

Backup copies of the Piper engine and voices used by the [Vocalis TTS](https://github.com/Mack-Yilman/vocalis-tts) installer for Obsidian.

The installer tries the official source first and only falls back to these copies if it is unavailable. Both must match the same pinned SHA-256, so a copy can never install anything different from the original. Nothing here is modified.

You do not need to download anything from this repository: use `vocalis-setup.cmd` from Vocalis TTS.

## Releases

| Tag | Contents | Original source |
|---|---|---|
| `engine-2023.11.14-2` | `piper_windows_amd64.zip` and its source code | [rhasspy/piper](https://github.com/rhasspy/piper) (archived) |
| `voices-b4e358ff` | Sharvard (es_ES) and LJSpeech (en_US), medium quality | [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices) |

A published release is never replaced: a new version gets a new tag.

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
