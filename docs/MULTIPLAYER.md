# Multiplayer

Games see ordinary 3DS **local wireless**: players join the same room from *Menu → Multiplayer*, then
use the game's own local multiplayer mode. Everyone runs their own copy of the game. Tested with
New Super Mario Bros. 2 co-op. StreetPass, Download Play and Nintendo's online services are not covered.

Both sides emulate in real time, so the delay between the players matters. NSMB2 needs the other
player's input for every step and freezes for about three frames when it is late. The emulator therefore
waits for that input itself (`web/gaemboy3ds-lockstep.js`), which costs milliseconds instead. Game steps
per second with simulated one-way delays, before and after:

| Delay | Before | After |
|---|---|---|
| 20 ms + up to 30 ms varying | 47 | 60 |
| 40 ms | 59 | 60 |
| 50 ms | 40 | 56-58 |
| 60 ms + up to 20 ms varying | 32 | 40 |

Other games that work this way need their packet layout added to that file.

When one player's emulator gets stuck (compiling shaders, usually), the players exchanging game data
with it pause until it recovers; otherwise the game would report a lost connection.

## Choosing how players connect

`multiplayer.json`, next to the page, decides. It can be changed without rebuilding.

### Without a server (GitHub Pages, default)

```json
{ "mode": "p2p", "signal": "wss://0.peerjs.com/peerjs", "ice": [{ "urls": "stun:..." }] }
```

The browser that creates the room runs it, and the others connect to it directly with WebRTC. If its
page closes, the room ends. Outside services are used only to set up the connection: the public PeerJS
broker introduces the players (it sees room codes and IP addresses, not game data), and STUN servers
tell each browser its public address. Players can see each other's IP address.

There is no relay, so some networks (mobile data, some company or school networks, VPNs) cannot
connect. Adding a TURN server to `ice` solves that, as does server mode. The broker is free and comes
without guarantees; `signal` can point to your own [PeerServer](https://github.com/peers/peerjs-server).

### With a server

`server/server.mjs` serves the site and runs the rooms over WebSocket, relaying everything, so it works
from any network that can open the page and players do not see each other's address. It answers
`/multiplayer.json` itself with `{ "mode": "server", "url": "multiplayer" }`: the same build works in
both places.

```sh
cd server
npm ci
node server.mjs ../azahar-web/dist        # http://localhost:8080
```

or, from the repository root after a build:

```sh
docker build -f server/Dockerfile -t gaemboy3ds .
docker run -p 8080:8080 gaemboy3ds
```

| Variable | Default | |
|---|---|---|
| `PORT`, `HOST` | `8080`, `127.0.0.1` | `HOST=0.0.0.0` to accept connections from other machines |
| `ORIGINS` | same host only | Other sites allowed to use the rooms, comma-separated (`https://example.com`) |
| `MAX_ROOMS` | `500` | |
| `TRUST_PROXY` | off | `1` behind a reverse proxy, to limit connections per `X-Forwarded-For` address |

Browsers only run the emulator over HTTPS (or on localhost), so put a reverse proxy with a certificate
in front. With Caddy, which also forwards WebSockets by itself:

```
play.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

With nginx, the WebSocket needs its headers passed on:

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_read_timeout 120s;
}
```

A page hosted elsewhere, GitHub Pages included, can also use the server's rooms: set
`{ "mode": "server", "url": "wss://play.example.com/multiplayer" }` in its `multiplayer.json` and list
the page's origin in `ORIGINS`.

Rooms live in memory: restarting the server ends them, and several server processes would each have
their own rooms. `GET /health` reports the number of rooms.

## How it works

- `src/network/room_member_web.cpp` (in `azahar.patch`) replaces Azahar's ENet room client: wireless
  packets go to the page, and received ones are read from a ring buffer in shared memory.
- `web/gaemboy3ds-room.js` is the room itself, the same file in the hosting browser and the server.
- `web/gaemboy3ds-net.js` has the connections, `web/gaemboy3ds-multiplayer.js` the menu.
- Tests: `node --test server/`.
