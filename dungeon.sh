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

carve_room() {
    local rx=$1 ry=$2 rw=$3 rh=$4
    for (( y=ry; y<ry+rh; y++ )); do
    for (( x=rx; x<rx+rw; x++ )); do
        grid[y*WIDTH+x]="."
    done
done
}

carve_h() {
  local x1=$1 x2=$2 y=$3
  if (( x1 > x2 )); then local t=$x1; x1=$x2; x2=$t; fi
  for (( x=x1; x<=x2; x++ )); do
    grid[y*WIDTH+x]="."
  done
}

carve_v() {
  local y1=$1 y2=$2 x=$3
  if (( y1 > y2 )); then local t=$y1; y1=$y2; y2=$t; fi
  for (( y=y1; y<=y2; y++ )); do
    grid[y*WIDTH+x]="."
  done
}

carve_v() {
  local y1=$1 y2=$2 x=$3
  if (( y1 > y2 )); then local t=$y1; y1=$y2; y2=$t; fi
  for (( y=y1; y<=y2; y++ )); do
    grid[y*WIDTH+x]="."
  done
}

place_random() {
  local symbol=$1 x y
  while true; do
    x=$(( RANDOM % WIDTH ))
    y=$(( RANDOM % HEIGHT ))
    if [[ "${grid[y*WIDTH+x]}" == "." ]]; then
      grid[y*WIDTH+x]="$symbol"
      return
    fi
  done
}

ROOM_COUNT=6

ROOM_COUNT=6
declare -a center_x center_y

for (( i=0; i<ROOM_COUNT; i++ )); do
  rw=$(( 4 + RANDOM % 5 ))
  rh=$(( 3 + RANDOM % 4 ))
  rx=$(( 1 + RANDOM % (WIDTH - rw - 2) ))
  ry=$(( 1 + RANDOM % (HEIGHT - rh - 2) ))
  carve_room "$rx" "$ry" "$rw" "$rh"
  center_x[i]=$(( rx + rw / 2 ))
  center_y[i]=$(( ry + rh / 2 ))
done

for (( i=1; i<ROOM_COUNT; i++ )); do
  if (( RANDOM % 2 == 0 )); then
    carve_h "${center_x[i-1]}" "${center_x[i]}" "${center_y[i-1]}"
    carve_v "${center_y[i-1]}" "${center_y[i]}" "${center_x[i]}"
  else
    carve_v "${center_y[i-1]}" "${center_y[i]}" "${center_x[i-1]}"
    carve_h "${center_x[i-1]}" "${center_x[i]}" "${center_y[i]}"
  fi
done

grid[center_y[0]*WIDTH+center_x[0]]="S"
grid[center_y[ROOM_COUNT-1]*WIDTH+center_x[ROOM_COUNT-1]]="E"

monster_count=$(( 3 + RANDOM % 3 ))
for (( i=0; i<monster_count; i++ )); do
  place_random "M"
done

loot_count=$(( 2 + RANDOM % 2 ))
for (( i=0; i<loot_count; i++ )); do
  place_random "L"
done

echo "Daily Dungeon | Seed: $seed | Floor 1"
print_grid