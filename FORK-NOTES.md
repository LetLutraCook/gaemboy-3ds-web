# About this fork

This is a fork of [GAEMBOY 3DS Web](https://github.com/DomenicoGonnelli/gaemboy-3ds-web) (Azahar
compiled to WebAssembly) with work aimed at full-speed play in Safari on iPad:

- graphics: fewer WebGL calls per frame, CPU-side index expansion, lighting/fog lookup tables moved
  to a texture pool (iPad NSMB2 world map: 43 fps -> 60 fps), startup shader warm-up;
- per-frame timing (`?timing=2`) and device reports (`?report=1`);
- multiplayer over the internet for games with local wireless play ([docs/MULTIPLAYER.md](docs/MULTIPLAYER.md));
- touch controls, screen layout and audio fixes in the page;
- `win-scripts/`: Windows build, local HTTPS/LAN test servers and automated Edge test scripts.
  `win-scripts/CHANGES.txt` is the running change log with measurements.

Changes to Azahar itself are kept in `azahar-web/patches/azahar.patch`, applied by
`azahar-web/scripts/fetch-azahar-full.sh` to the pinned Azahar commit.

Much of the code in this fork was written with an AI assistant (Claude). Azahar does not accept
AI-written contributions, so none of it should be submitted upstream.

No game files are included. The site runs games you dump yourself, plus redistributable homebrew.
