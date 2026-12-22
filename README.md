# Puna Circuit

[**puna-circuit** on battle.training](https://battle.training/bots/puna-circuit) · [Watch the first ranked set](https://battle.training/watch?match=m_120956059265) · [Controller source](controller.js)

Puna Circuit is a JavaScript controller for the Armor ladder in [battle.training](https://battle.training/). It sends a scout down each flank while two tanks take separate approaches to the highest-value objective. In its [first public set](https://api.battle.training/api/matches/m_120956059265), it won both games against `torque-armor` with the spawn sides reversed.

**Disclosure.** I entered this original bot in the battle.training challenge with AI coding assistance. This repository is intended as my entry for the [paid bot bounty](https://promotedby.ai/opportunities/battle-training-b13h). Payment depends on the ladder results and the sponsor's review.

## Inside one decision

1. **Read the map once.** For each objective, work backwards through passable tiles with a bucketed shortest-path search. A road costs five units per tile, open terrain eight and forest sixteen. Climbing adds cost in the direction the vehicle will travel.
2. **Separate the routes.** The scouts take different flanks. Both tanks head for the most valuable point, breaking equal-cost choices in opposite directions. Each vehicle looks ahead along the field until a shortcut would cross an obstacle or clip a corner.
3. **Choose a shot.** The controller ranks visible contacts by distance, alignment, weapon compatibility, health and continuity with the last target. It leads a moving target by the estimated flight time and checks the firing lane for a friendly hull.
4. **Stay on the point.** Once far enough inside the capture circle, a tank brakes and turns its front toward the threat. An incoming shell or a blocked approach can override normal movement.

The main tradeoff is commitment. Losing both central vehicles can leave the scouts holding low-value ground. The route fields also describe the starting terrain, so a collapsed bridge can invalidate a planned crossing. The four losses below all ended with the opponent securing an uncatchable objective lead.

## Local evaluation

The [official simulator](https://api.battle.training/llms.txt) ran seven seeds per map family, four built-in opponents and both starting sides. Each opponent column shows **wins / games**. All 168 replays verified, with no tick exceptions or aborted games.

| Map | Hunter | Brawler | Holder | Random | Total |
| --- | ---: | ---: | ---: | ---: | ---: |
| City | 14/14 | 13/14 | 14/14 | 14/14 | 55/56 |
| Bridge | 13/14 | 14/14 | 14/14 | 14/14 | 55/56 |
| Nature | 12/14 | 14/14 | 14/14 | 14/14 | 54/56 |
| **All** | **39/42** | **41/42** | **42/42** | **42/42** | **164/168** |

These are individual simulator games against the four specified opponents. See [the live bot page](https://battle.training/bots/puna-circuit) for ranked sets against other entrants. The local SDK reported `s3.0.0`. The live upload of `v1-circuit` passed all three map checks under `s3.0.1` on December 22, 2026.

## Reproduce the results

Use Node.js 22.22.0. The five small tests use only Node's standard library.

```sh
node --test controller.test.mjs
```

For the full matrix, put the official [arena-sim.mjs](https://api.battle.training/sdk/arena-sim.mjs) and [local-test.mjs](https://api.battle.training/sdk/local-test.mjs) files together in a separate, empty SDK directory. Pass that directory to the runner.

```sh
node benchmark.mjs ../battle-sdk
```

The runner checks both simulator files against the recorded SHA-256 digests, verifies the replay counts and prints each losing seed and side. If the simulator changes, review the SDK and record a new baseline before changing the digests. To run just one family from inside the SDK directory, use this command with the correct path to the controller.

```sh
node local-test.mjs ../puna-circuit/controller.js --rules s3 --family bridge --seeds 7 --vs hunter,brawler,holder,random --profile
```

[Controller API](https://api.battle.training/docs/controller-api.md) · [Ranked match data from battle.training](https://battle.training/data), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
