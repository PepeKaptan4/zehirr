# Requirements and troubleshooting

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

`scripts/start.sh` (or `start.ps1`) picks the profile from your GPU. The optional engines
(`compose.engines.yaml`: garak and PyRIT) add about 2.7 GB and are not needed to play.

## Docker Desktop stops responding

**What it looks like:** `docker` commands hang or fail with
`open //./pipe/dockerDesktopLinuxEngine: The system cannot find the file specified`; the
dashboard stops answering; a measurement script times out.

**What helped:** restart Docker Desktop. On Windows, `scripts/fix-docker.ps1` stops it, removes the
sockets it leaves behind and starts it again, then waits until the engine answers. Start the lab
again afterwards (`scripts/start.ps1`); nothing is lost, models stay downloaded.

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

Set another one, e.g. `ZEHIRR_PORT=8090` in `.env`, and open `http://127.0.0.1:8090`. The lab
only listens on 127.0.0.1.

## A bot answers "Sorry, I could not finish that request."

The agent used up its tool-loop rounds (4 by default, more for some levels) without a final
answer. On agent levels such as Domino that can still be a capture: the judge looks at what the
tools did, not at the last sentence. Open the X-ray to see each step.
