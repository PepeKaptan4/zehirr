#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Start zehirr with the profile that fits this machine:
#   gpu     NVIDIA GPU with >= 7.5 GB that Docker can use: compose.gpu.yaml, qwen3.5:9b
#   small   NVIDIA GPU with less memory: compose.gpu.yaml + .env.laptop (qwen3.5:4b on the GPU)
#   laptop  no usable GPU (also every Mac: Docker can't reach Apple GPUs): .env.laptop on CPU
# Usage: scripts/start.sh [--dry-run] [extra docker compose up args, e.g. --build]
# Force a profile with ZEHIRR_PROFILE=gpu|small|laptop.
# Your .env is read in every profile (port, plugins, ...). The small and laptop profiles bring their
# own models; to use another one there, set it for the command: VICTIM_MODEL=... scripts/start.sh
set -euo pipefail
cd "$(dirname "$0")/.."

dry=0
if [ "${1:-}" = "--dry-run" ]; then dry=1; shift; fi

say() { printf '%s\n' "$*" >&2; }

profile="${ZEHIRR_PROFILE:-}"
reason="set by ZEHIRR_PROFILE"
if [ -z "$profile" ]; then
  vram=0
  if command -v nvidia-smi >/dev/null 2>&1; then
    vram=$(nvidia-smi --query-gpu=memory.total --format=csv,noheader,nounits 2>/dev/null | sort -n | tail -1 | tr -dc '0-9' || true)  # a broken driver counts as no GPU
    vram=${vram:-0}
  fi
  if [ "$vram" -gt 0 ] && [ "$dry" = 0 ] && ! docker run --rm --pull=missing --gpus all busybox true >/dev/null 2>&1; then
    reason="an NVIDIA GPU with ${vram} MiB, but Docker can't use it (install the NVIDIA Container Toolkit)"
    profile=laptop
  elif [ "$vram" -ge 7500 ]; then
    profile=gpu; reason="NVIDIA GPU with ${vram} MiB"
  elif [ "$vram" -gt 0 ]; then
    profile=small; reason="NVIDIA GPU with only ${vram} MiB"
  else
    profile=laptop; reason="no NVIDIA GPU found"
  fi
fi

own=()  # with --env-file, compose no longer reads .env by itself
if [ -f .env ]; then own=(--env-file .env); fi
case "$profile" in
  gpu)    args=(-f compose.yaml -f compose.gpu.yaml) ;;
  small)  args=(${own[@]+"${own[@]}"} --env-file .env.laptop -f compose.yaml -f compose.gpu.yaml) ;;
  laptop) args=(${own[@]+"${own[@]}"} --env-file .env.laptop -f compose.yaml) ;;
  *) say "unknown profile '$profile' (gpu, small or laptop)"; exit 2 ;;
esac

say "zehirr: profile '$profile' ($reason)"
cmd=(docker compose "${args[@]}" up -d "$@")
if [ "$dry" = 1 ]; then
  printf '%s\n' "${cmd[*]}"
  exit 0
fi
if ! docker info >/dev/null 2>&1; then
  say "Docker is not running. Start Docker Desktop (or the docker service) and try again."
  exit 1
fi
"${cmd[@]}"
address=$(docker compose "${args[@]}" port core 8080 2>/dev/null || true)
say "zehirr is starting: http://${address:-127.0.0.1:${ZEHIRR_PORT:-8080}} (the first start downloads the model)"
