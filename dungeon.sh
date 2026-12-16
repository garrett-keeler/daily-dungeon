#!/usr/bin/env bash
set -euo pipefail

seed="${1:-}"
if [[ ! "$seed" =~ ^[0-9]+$ ]]; then
    echo "usage: $0 <numeric seed>" >&2
    exit 1
fi

RANDOM=$seed
echo "Seed: $seed"
echo "$RANDOM $RANDOM $RANDOM"