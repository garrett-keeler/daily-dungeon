#!/usr/bin/env bash
set -euo pipefail

seed="${1:-}"
if [[ ! "$seed" =~ ^[0-9]+$ ]]; then
    echo "usage: $0 <numeric seed>" >&2
    exit 1
fi

RANDOM=$seed
WIDTH=40
HEIGHT=20

declare -a grid
for (( y=0; y<HEIGHT; y++ )); do
    for (( x=0; x<WIDTH; x++ )); do
        grid[y*WIDTH+x]="#"
    done    
done

print_grid() {
    for (( y=0; y<HEIGHT; y++ )); do 
        row=""
        for (( x=0; x<WIDTH; x++ )); do
            row+="${grid[y*WIDTH+x]}"
        done
        echo "$row"
    done
}

echo "Daily Dungeon | Seed: $seed | Floor 1"
print_grid
