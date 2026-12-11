# Multiplayer

Games see ordinary 3DS **local wireless**. Players on the same network need no setup: they choose the
game's own local multiplayer mode and find each other, as on the console. Players elsewhere use a room
code from *Menu → Multiplayer*. Everyone runs their own copy of the game. Tested with New Super Mario
Bros. 2 co-op and Mario Kart 7 with three players. StreetPass, Nintendo's online services and sending a
game to a console without it (Download Play) are not covered.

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

Between browsers (WebRTC), lost packets mattered more than the delay: WebRTC resends one only after 100 to
400 ms and holds back everything behind it. The game's packets now use a second channel
(`web/gaemboy3ds-repeat.js`) where each message repeats the latest ones that are not confirmed yet, stored
as differences, so the next message makes up for a lost one. NSMB2 co-op through a simulated network, worse
of the two players, 10 s each:

| One-way delay, packets lost | Before: steps/s, longest pause | After |
|---|---|---|
| 20-30 ms, 1 % | 57.0, 303 ms | 59.7, 20 ms |
| 10-20 ms, 5 % in bursts of 4 | 12.5, 744 ms, then disconnected | 59.7, 19 ms |
| 20-50 ms, 3 % in pairs | not measured (disconnected) | 59.7, 45 ms |
| 40-45 ms, 2 % | not measured | 59.7, 36 ms |
| 50-55 ms, 2 % | not measured | 52.0, 54 ms |

Both players need this version; with an older page the connection works as before. Server mode (WebSocket)
does not have this. Above roughly 45 ms one way, the game itself has to wait.

### Players on a phone's hotspot

Simulated, not measured on a phone: `win-scripts/hotspot.mjs` models a phone's 5 GHz hotspot, where every
packet crosses the air twice (device, phone, device) and the phone stops forwarding now and then. "Typical"
loses 0.2 % of packets per crossing and pauses 20-60 ms every few seconds; "busy" loses 1 % and pauses
30-120 ms every 1.5 s. Two and three players ran in real browsers (NSMB2, Mario Kart 7); 2 to 8 players were
replayed with Mario Kart 7 race traffic through the real room and connection code (`hotspot-replay.mjs`).
Worst over three runs of 60 s: delay of a game packet at the 99th percentile, and the longest pause the
network added. No packet was lost for good where the hotspot kept up.

| Players | Typical: p99, longest pause | Busy: p99, longest pause |
|---|---|---|
| 2 | 16 ms, 58 ms | 94 ms, 151 ms |
| 3 | 27 ms, 57 ms | 108 ms, 254 ms |
| 4 | 28 ms, 57 ms | 131 ms, 260 ms |
| 5 | 30 ms, 61 ms | 146 ms, 216 ms |
| 6 | 35 ms, 60 ms | 210 ms, 240 ms |
| 7 | 39 ms, 87 ms | too much traffic: 14 % dropped by the phone |
| 8 | 47 ms, 70 ms | too much traffic: 21 % dropped by the phone |

The player who runs the room passes on everything the others send, so traffic grows with the square of the
players and crosses the air four times between two others. In real browsers, Mario Kart 7 with three players
kept 59.8 fps on both profiles; NSMB2 co-op ran at full speed on both.

When one player's emulator gets stuck (compiling shaders, usually), the players exchanging game data
with it pause until it recovers; otherwise the game would report a lost connection.

## Automatic local play

The emulator tells the page when the game switches local wireless on. The page then joins the one room of
its network, and leaves it 15 seconds after wireless goes off. Nothing is sent before a game asks for it.
*Menu → Multiplayer → Automatic local play* turns this off, and a room with a code takes its place while
you are in one.

It needs the internet to find the other players; the game data then normally stays on the local network.

- Without a server, each page asks a STUN server for its network's public address and derives a broker id
  from a hash of it. The first page to take that id runs the room and the others connect to it. It keeps
  running the room for them when its own player stops; when the page closes, another one takes over. Only
  local addresses, or the network's own public one, are tried for these connections.
- With a server, players are grouped by address (`/multiplayer?nearby=1`). Behind a reverse proxy this
  needs `TRUST_PROXY=1`; without it the server refuses, because everybody would seem to be on one network.

Everyone on the network who plays locally at that moment sees the names and games of the others, strangers
on a shared Wi-Fi included, just as consoles in the same room would. Devices do not find each other if one
is on mobile data or a VPN, if one gets only IPv6, or if the Wi-Fi separates its devices (guest networks).

The name under *Multiplayer* becomes the console's user name when a game starts. Mario Kart 7 shows
"Player" for everyone instead.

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
| `TRUST_PROXY` | off | `1` behind a reverse proxy that sets `X-Forwarded-For`: needed by automatic local play, and limits connections per address |
| `ADDRESS_HEADER` | off | With several proxies in a row: the header the first one puts the player's address in, e.g. `x-real-ip` |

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

`server/deploy/` has a Docker Compose setup with [Anubis](https://anubis.techaro.lol) (a bot check) in front,
for a server whose own reverse proxy handles HTTPS.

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
- Mario Kart 7 gathers its players through the Download Play service (`src/core/hle/service/dlp/`), which
  expects a thread that waits for answers. In the browser the emulation thread delivers them itself, so the
  search runs in steps, and frames from the service's own threads are queued for the emulation thread.
- Tests: `node --test server/`.
