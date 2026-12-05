[![make.fun](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![rank](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/kidkid/makefun-undervisited-radar/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![reward](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/kidkid/makefun-undervisited-radar/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)

# Undervisited Radar

A small offline forecaster for the make.fun bounty
[Undervisited Radar: Rank the Next Roblox Breakout](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4).

`main.ts` (Node 22, zero dependencies) reads each snapshot JSON from
`$MAKEFUN_INPUT_DIR` (default `/input`), and writes a ranked list of at most
10 game ids to `$MAKEFUN_OUTPUT_DIR` (default `/output`). Only games with
under 25,000 total visits are ever listed.

How it ranks: winsorize each game's 14 daily visits and drop isolated
one-day spikes, fit a log-linear growth trend, project 30 days forward with
decaying growth, scale the projection by the favorites rate (staying power)
and by how much history the game has, and keep only games projected past
130,000 visits. When the whole platform is drifting down (a
nothing-breaks-out week), it outputs an empty list instead of guessing.

Run it with:

```sh
MAKEFUN_INPUT_DIR=./in MAKEFUN_OUTPUT_DIR=./out node main.ts
```

On the 13 public dev examples it scores 92/100 (12 of 13 cases pass).
