# Shared campaign playtest

Requires Node.js 24. Start it from a directory where the server can write its campaign database.

```sh
node campaign/server.mjs
```

Open http://127.0.0.1:8080 and use the GM access code printed at first startup. Keep that code private. The GM can issue a distinct access code for each player. Send the player the code and the campaign URL privately.

For remote play, run the server on a Node-capable host behind HTTPS and point it at a persistent volume using `CAMPAIGN_DATABASE`. Set `HOST=0.0.0.0` only when the hosting environment requires it. The server reads `PORT` when supplied. GitHub Pages can link to the campaign host once deployed.

The GM can create scenes with uploaded maps, switch which scene players see, place GM-only or shared pins, and maintain private notes and NPC sheets. Players can create and edit their own character sheets. The GM can edit all sheets. Players see the active scene and shared pins within a few seconds. Backup the campaign database to preserve records and membership.

This is a single-campaign playtest with reference sheets and manual fields. The hosted workspace and the original combat prototype are separate, so token movement, initiative, compendium automation, and fog are not synchronized by this server.
