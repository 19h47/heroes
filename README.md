# HEROES — Adventure Character Generator

Character generator for _AD&D_ 1st edition, a DOS program by critterhaven software (1993–1998) written in QuickBASIC 4.5. Every key press makes a new, complete character: ability scores, race, class, levels, equipment, spells, personality traits and name. The character can then be printed or saved to a file.

This repository keeps the original program and a faithful web port of it, checked sheet by sheet against the real program running in DOSBox.

## Why this port

I used HEROES for real, on the family Windows 98 PC, at the end of the 1990s. I was finishing middle school and playing a lot of Dungeons & Dragons, and I made a great many characters with it. I have always kept a copy, but as the years went by it became harder and harder to run, and I am on a Mac now.

So I took it apart. With the help of an AI coding assistant, the two compiled QuickBASIC programs were unpacked, disassembled and decompiled, and every table, rule and random draw was carried over to JavaScript. The port does not imitate HEROES: it replays it. Given the same settings and the same random state, it makes the same characters as the original, which `.re/` checks against sessions of the real program captured in DOSBox. It now runs in any browser, at [19h47.github.io/heroes](https://19h47.github.io/heroes/).

## The repository

| Folder       | Contents                                                                                      |
| ------------ | --------------------------------------------------------------------------------------------- |
| `original/`  | The original program, as it was; it runs in DOSBox (`HEROES.EXE`)                            |
| `heroes-js/` | The port: open `index.html`, or run `node heroes-js/cli.js` in a terminal; `node heroes-js/test/smoke.js` runs the tests |
| `.re/`       | The reverse engineering: decompiled code (`*.bas`), disassembly and tools that compare the port with the original |

How the original program works, the format of each of its files and how names are generated are described in [`original/README.md`](original/README.md).

The Python tools of `.re/` are installed with `python3 -m venv .re/venv && .re/venv/bin/pip install -r .re/requirements.txt`.

## Checking the port

The port is checked against sessions of the real program, which `.re/capture.sh` records in DOSBox Staging. The captures are not versioned: make them again, then compare.

```sh
.re/capture.sh HEROES4.DAT 60 .re/dos/set4             # 60 sheets of data set 4, one P per sheet
node .re/match.js .re/dos/set4                         # each sheet against the port
SCRDUMP=1 .re/capture.sh HEROES.DAT 40 .re/dos/scr     # 40 sheets of the shipped settings, every screen dumped
node .re/screenwalk.js .re/dos/scr <n>                 # the whole session, screen by screen
SEQ='c n f esc' SCRDUMP=1 .re/capture.sh HEROES.DAT 0 .re/dos/cp
node .re/cpmatch.js .re/dos/cp N F '\x1b'              # the control panel, key by key
```

`match.js` reads the data set of the session. `screenwalk.js` needs _n_, the draws made at start-up, which `match.js` prints as "#1 starts _n_ draws after start-up". `cpmatch.js` takes the keys typed in the panel, letters in capitals since the capture turns Caps Lock on. The last sheet of a capture can be cut short, since DOSBox is stopped while it is still writing. What no capture reaches is not checked; the one known difference with the original, the keys read while the traits are loaded, is described in [`original/README.md`](original/README.md).

## In a terminal

`node heroes-js/cli.js` runs HEROES in a terminal of 80×25 or more, as it ran under DOS; Esc and the confirm letter exit back to the shell. The printer is the file `HEROES.PRN` and the `.HRO` and HTML files are written to the current directory, in CP437 like the original's; the settings are kept in `~/.heroes.json`. Alt+1, Alt+2 and Alt+3 need the terminal to send Alt as Esc (on a Mac, Option set to act as Meta or Esc+).

## GitHub Pages

`.github/workflows/pages.yml` runs the tests and publishes `heroes-js/` on every push to `main` that changes it. To turn it on, set _Settings → Pages → Source_ to _GitHub Actions_.

## Credits

- **HEROES** — © 1993 critterhaven software, by töff (gzweb@qnis.net, formerly http://www.geocities.com/Area51/Vault/1642). The original files, and the game data, tables and traits reproduced in the port and in `.re/`, remain the work of their author.
- **IBM VGA 9×16 font** — from [The Ultimate Oldschool PC Font Pack](https://int10h.org/oldschool-pc-fonts/) by VileR, licensed under [CC BY-SA 4.0](heroes-js/fonts/LICENSE.TXT).

This is an unofficial, non-commercial tribute, made to keep a program that has disappeared from the internet alive and playable. If you are the author of HEROES or hold its rights and would like this repository changed or taken down, please open an issue.
