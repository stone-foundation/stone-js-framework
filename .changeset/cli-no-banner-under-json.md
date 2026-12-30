---
"@stone-js/cli": patch
---

fix(cli): a command run with `--json` prints no banner

Every command starts by printing the Stone.js logo on stdout, which put it in front of the document of any command that is meant to be read by a program. `PrintBannerHook` now skips it when the command was given `--json`. Without the flag nothing changes.
