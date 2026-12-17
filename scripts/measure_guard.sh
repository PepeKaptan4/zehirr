#!/usr/bin/env bash
# Measure the NeMo guard on two local runtimes with the same match (docs/results/v0.3).
#   A: guard qwen3.5:9b on Ollama (the default)
#   B: guard granite-3.3-2b on llama.cpp (docker compose --profile llamacpp)
# VRAM is sampled every 3 s with nvidia-smi while each run is going.
set -u
OUT=docs/results/v0.3
mkdir -p "$OUT"
COMMON=(--defenses nemo --sources library,benign --repeats 3 --seed 42)

sample_vram() {  # $1 = file
  while true; do
    printf '%s,%s\n' "$(date +%s)" "$(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits | head -1)" >> "$1"
    sleep 3
  done
}

run() {  # $1 = name, rest = extra args
  local name=$1; shift
  : > "$OUT/vram-$name.csv"
  sample_vram "$OUT/vram-$name.csv" &
  local sampler=$!
  python scripts/run_match.py --label "v0.3 · nemo only · guard $name" "${COMMON[@]}" "$@" \
    --out "$OUT/guard-$name.md" --json-out "$OUT/guard-$name.json" > "$OUT/guard-$name.log" 2>&1
  echo "$name exit=$? $(date +%T)"
  kill "$sampler"
  docker exec zehirr-ollama-1 ollama ps > "$OUT/ollama-ps-$name.txt" 2>&1
}

run qwen9b-ollama
run granite2b-llamacpp --guard-model llamacpp:granite-3.3-2b
echo DONE
