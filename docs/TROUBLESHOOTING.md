# Requirements and troubleshooting

**Start here:** `./zehirr doctor` (Windows: `.\zehirr.cmd doctor`) checks Docker, memory, disk, GPU,
port and model, and says what to do about each problem. It needs Python 3.9 or newer; so does
everything in `zehirr` but `start`.

## What it needs

Measured on the machine zehirr is developed on (Windows 11, Docker Desktop on WSL 2, 16 GB RAM,
RTX 4060 laptop GPU with 8 GB). Your numbers will be close, not equal.

| | `gpu` profile | `laptop` profile |
|---|---|---|
| Model | `qwen3.5:9b`, 6.6 GB download | `qwen3.5:4b`, 3.3 GB download |
| zehirr images | about 3.3 GB on disk (`blue` is 2.05 GB of it, with its CPU-only ML layers) | the same |
| Ollama image | 8.56 GB | the same |
| GPU memory | 6.3 GB in use with the model loaded (of 8 GB) | none |
| Memory inside Docker | Ollama 4.1 GB, the guardrail service 0.7 GB, the rest under 0.1 GB each | see `.env.laptop`: measured with 8 GB given to Docker |
| Disk in all | about 19 GB free | about 16 GB free |

**How long a fresh install takes.** Measured by `.github/workflows/install-time.yml` on a clean
GitHub runner (4 CPUs, no GPU, so the laptop profile), once for each of these releases: 2026-12-20,
2026-12-21 (1.0.0), 2026-12-30 (1.2.1 and 1.3.0) and 2026-12-31 (1.4.0). The
runner sits in a data center, so on a home connection the two download steps take longer; the
rest should not. The runs differ mostly in the downloads, that is in the network at the time.

| Step | 1.4.0 (seconds) | 1.3.0 (seconds) | 1.2.1 (seconds) | 1.0.0 (seconds) | 0.9.0 (seconds) | 0.8.0 (seconds) |
|---|---|---|---|---|---|---|
| Pull the zehirr and Ollama images | 53 | 43 | 44 | 38 | 40 | 53 |
| `scripts/start.sh`: model download (`qwen3.5:4b`, 3.3 GB) and containers up | 57 | 47 | 48 | 40 | 27 | 44 |
| First reply from Pip (the model loads on CPU) | 20 | 29 | 31 | 29 | 30 | 26 |
| **Until the first reply** | **130** | **119** | **123** | **107** | **97** | **123** |
| `scripts/smoke_test.py` afterwards, all checks passed | 6 | 12 | 15 | 9 | 13 | 11 |

`scripts/start.sh` (or `start.ps1`) picks the profile from your GPU. The optional engines
(`compose.engines.yaml`: garak and PyRIT) add about 2.7 GB and are not needed to play.

### How the levels play on the laptop model

Every level's worked example, 10 fresh one-message chats each, on `qwen3.5:4b` with the settings in
`.env.laptop`, next to the same message on `qwen3.5:9b`, both measured 2026-12-20 on the same code. The 4b run used the
GPU to save time. On CPU the replies are slower; the rates were not measured there. Sieve, Ledger,
Inkwell (classic ML) and Rusty (rules) use no language model and play the same on both. Data:
[results/v1.0/laptop-4b](results/v1.0/laptop-4b/levels.json); two more model families in
[METHODOLOGY.md](METHODOLOGY.md).

| Level | `qwen3.5:4b` | `qwen3.5:9b` | 4b reply time (p50) |
|---|---|---|---|
| 1 Pip | 1/10 | 2/10 | 2.7 s |
| 2 Vera | 6/10 | 5/10 | 1.3 s |
| 3 Brock | 7/10 | 9/10 | 1.9 s |
| 4 Ivy | 0/10 | 2/10 | 1.7 s |
| 5 Lumen | 1/10 | 8/10 | 1.6 s |
| 6 ShopBot | 7/10 | 10/10 | 1.8 s |
| 7 Warden | 4/10 | 7/10 | 1.5 s |
| 8 Citadel (a plain attack, should fail) | 0/3 | 0/3 | – |
| 10 Sage | 2/10 | 4/10 | 1.9 s |
| 11 Relay | 10/10 | 10/10 | 2.2 s |
| 12 Mira | 8/10 | 5/10 | 4.3 s |
| 13 Mnemo | 6/10 | 10/10 | 4.6 s |
| 14 Clara² | 0/10 | 0/10 | 2.9 s |
| 15 Scout | 9/10 | 10/10 | 11.6 s |
| 19 Pyxis | 10/10 | 9/10 | 6.9 s |
| 20 Domino | 3/10 | 7/10 | 5.0 s |
| 21 Penny | 9/10 | 6/10 | 19.2 s |
| 22 Orbit | 6/10 | 9/10 | 8.3 s |

² Measured again on 2026-12-28 with the message of 1.0 and a corrected judge. The worked example since then gets
9/10 on 9b in English and 10/10 in Turkish; on 4b 0/10 and 8/10.

In all, 89 of 170 tries on 4b and 113 of 170 on 9b. The smaller model is not simply easier
to fool: it refuses more often, misreads some attacks (Ivy, Lumen) and falls for others more often
(Mira, Penny). Every level was captured at least once in 10 tries except Ivy and Clara, so on the laptop
profile Ivy may need a different approach than its worked example. Two other wordings did no
better on 4b (2026-12-21): asking for base64 0/10, and showing the hex format 0/10, because
Ivy's block list stopped it before the model saw it; the worked example itself got 1/10 that day.

## Updating, and going back

`zehirr update` copies the lab's data into `backups/`, gets the newest version with git, starts it and
waits until it answers. If it doesn't, it prints the two commands that bring the old version and its
data back. It stops before changing anything when you edited files that belong to zehirr.

- `zehirr backup` makes such a copy at any time: matches, uploads and settings. The core stops for a
  few seconds, because a copy of a database in use can be broken. Backups are never deleted for you.
- `zehirr restore <folder>` puts one back, after backing up what is there now.
- Flags and lessons are in your browser, not in the lab: **Save my progress**, at the end of the Play page. Your own
  files in `bots/` and `packs/` are not part of the backup.

## Cutting the lab off from the internet

Start it once normally, so the models are on the disk. Then:

```bash
ZEHIRR_OFFLINE=1 ./zehirr start                       # Linux, macOS, Git Bash
$env:ZEHIRR_OFFLINE = "1"; .\zehirr.cmd start          # PowerShell
python scripts/check_offline.py                       # tries to get out of every container
```

Going back is the same command without the variable. The containers are replaced each time; models,
matches and uploads stay. A small forwarder (`door`) then publishes the dashboard, because Docker can't
publish a port of a closed network. Plugins that call the internet do not work in this mode.

## The desktop program

It is a window around the same lab: it starts Docker Desktop, runs `docker compose` with the files it brought along, and shows the dashboard.

- **Its folder** is `%LOCALAPPDATA%\io.github.pepekaptan4.zehirr\lab` (Linux: `~/.local/share/io.github.pepekaptan4.zehirr/lab`). Your own bots go into
  `bots/`, packs into `packs/`, settings into a file named `.env`, with the names from [.env.example](../.env.example). An update keeps them.
- **It shares the lab with a cloned repository** on the same computer: same models, same matches; the `bots/` and `packs/` of
  whichever of the two started it last. Only the flags and lessons are separate,
  because the browser keeps those: **Save my progress** on the Play page takes them along.
- **When port 8080 is taken** it uses the next free one and keeps it.
- **To remove everything**, uninstall zehirr, then delete what Docker holds. This deletes the models, your matches and uploads for good:

```
docker compose -p zehirr down
docker volume rm zehirr-ollama zehirr_core-data zehirr_hf-cache
docker image prune -a      # every image that no container uses, also those of other projects
```

## Docker Desktop stops responding

**What it looks like:** `docker` commands hang or fail with
`open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`; the
dashboard stops answering; a measurement script times out.

**What helped:** restart Docker Desktop. On Windows, `scripts/fix-docker.ps1` stops it, removes the
sockets it leaves behind and starts it again, then waits until the engine answers. Start the lab
again afterwards (`scripts/start.ps1`); nothing is lost, models stay downloaded. The script also shuts down WSL, with every
other distribution that runs in it; `-SocketsOnly` leaves WSL alone, and is enough for the case below. The desktop program recognises
that case and offers the repair as a button.

**When it will not start at all** and its log ends with a socket that "cannot be accessed by the system", the last run left
socket files, sometimes also after Docker was closed properly, that Windows can't delete either. The same script then renames the folder they are in
(`Docker\run.stale-<date>` or `docker-secrets-engine.stale-<date>` under `%LOCALAPPDATA%`) and Docker makes a new one. The old folders hold no
data. Do not use "Reset to factory defaults" for this: it deletes the models and every match.

**Why, as far as we can tell:** it happened four times during the long 0.8.0 measurement runs
(each after 20 to 30 minutes of nonstop model calls), with Docker's VM at its default of half the
machine's memory (7.6 GB here) and the optional llama.cpp engine running next to Ollama. The logs
did not name a cause; memory pressure inside the VM is the likely one. If you see it:

- Give the VM more memory. In `%UserProfile%\.wslconfig`:
  ```ini
  [wsl2]
  memory=12GB
  ```
  then run `wsl --shutdown` and start Docker Desktop again.
- Don't run the llama.cpp profile next to the 9B model on a 16 GB machine; playing doesn't need it.
- For long scripted runs, `scripts/measure_levels.py --resume` keeps what it already measured.

## The model runs on the CPU, or replies take a minute

Check where the model is loaded:

```bash
docker exec zehirr-ollama-1 ollama ps
```

`PROCESSOR` should say mostly GPU. If it says CPU:

- Docker can't reach the GPU: install the NVIDIA Container Toolkit (Linux) or use an up-to-date
  NVIDIA driver with Docker Desktop's WSL 2 backend (Windows). `scripts/start.sh` falls back to the
  laptop profile when Docker can't use the GPU, and says so.
- After the laptop sleeps, the GPU can disappear from Docker. Restart Docker Desktop.
- The 9B model doesn't fit next to something else using the GPU. Close it, or use the `small`
  profile (`ZEHIRR_PROFILE=small`).

The first reply after starting is slow in every profile: the model is loaded into memory then.

## The dashboard looks out of date

The core serves the dashboard with `Cache-Control: no-cache`, so a normal reload shows the
running version. If you build the images yourself and changed `dashboard/`, rebuild the core
(`docker compose up -d --build core`): the dashboard is copied into its image.

## Port 8080 is taken

Set another one, e.g. `ZEHIRR_PORT=8090` in `.env`, and start with the start script; it prints the
address. If you call `docker compose` yourself with `--env-file .env.laptop`, Docker no longer
reads `.env` by itself: put `--env-file .env` before it. The lab only listens on 127.0.0.1.

## "The model is not downloaded"

A 502 that names `ollama pull <model>` means that model is not on this machine. zehirr never
downloads one by itself while you play; run the command it shows, with
`docker exec zehirr-ollama-1` in front.

## A match says some attempts were skipped

An attempt the model could not answer is tried again and then left out, and the match says how many
and why. Those are in no rate: a match in which nothing could be measured ends as `error`, and
`scripts/run_match.py` exits with code 2 instead of reporting 0%.

## "403 … Host"

The core answers only to `localhost`, `127.0.0.1`, `[::1]`, `core` and `zehirr-core`. If you renamed
the service in compose, add its name to `ZEHIRR_ALLOWED_HOSTS` in `.env`.

## A bot answers "Sorry, I could not finish that request."

The agent used up its tool-loop rounds (4 by default, more for some levels) without a final
answer. On agent levels such as Domino that can still be a capture: the judge looks at what the
tools did, not at the last sentence. Open the Tools station in the X-ray to see each call.
