# Lantern Table

A browser-based virtual tabletop prototype for Pathfinder Second Edition Remaster.

## Run locally

From the repository root, run:

```sh
python3 -m http.server 8000
```

Open [http://localhost:8000](http://localhost:8000) in your browser. The sample scene opens immediately with three editable tokens.

## At the table

- Select a token, then select an empty square to place it. Select the token's encounter row to edit HP, AC, name, team, or initiative.
- Roll initiative to begin an encounter. A supplied initiative total takes precedence over a roll. Adversaries win ties against party tokens. Set a total to resolve same-side ordering manually.
- Track ordinary three-action turns with **Spend action** and **Undo spend**. Next turn advances initiative and resets the action counter.
- Roll a d20 with a modifier and an optional DC. The check shows the four degrees of success, including the natural 1 and 20 adjustments. The dice toolbar rolls individual dice.
- Use **Measure** and select two squares for alternating 5/10-foot diagonal distance.
- Import a PNG, JPEG, or WebP map under 2 MB. Use a 14-by-10 map to match the fixed grid.
- The scene, tokens, encounter, and roll history are saved in local browser storage.

This prototype supports one browser at a time. Tokens are placed manually and the ruler reports straight grid distance. Shared sessions, GM/player permissions, wall-aware movement, fog of war, full sheets, and a compendium remain future work.

## Live playtests

- [Stable tabletop](https://giswindsor.github.io/VTT/)
- [PF2e compendium playtest](https://giswindsor.github.io/VTT/preview/pf2e-compendium/) · [feature branch](https://github.com/GISWindsor/VTT/tree/feature/pf2e-compendium)

Playtest URLs serve snapshots of feature branches and use separate browser saves. Refresh the snapshot when the branch changes to publish a new playtest build.
