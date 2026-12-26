# MF-7

A meme coin with a story. MF-7 is a fictional ledger machine that has been in orbit, running one job, since 1979. Visitors join the botnet, and the coin's real on-chain activity drives the breach:

| On-chain (real) | In the story |
|---|---|
| Bonding curve % | Cipher decryption % |
| A buy | A packet: compute injected, fired from the operators' ship |
| A sell | A trace: node disconnected, and a trace swarm launched from MF-7 |
| Curve at 20 / 40 / 60 / 80% | Firewalls 1 to 4 fall |
| Graduation | The core is breached |
| $250K / $1M / $5M / $25M market cap | Vaults 1 to 4 open |

Each level opens a log (`lore.js`). The server only sends a log's text once its level is reached, so nobody can read ahead in the page source. The highest level reached is saved in `DATA_DIR/breach-<network>.json`, so logs stay open if the price falls back. `BREACH_LEVEL` (0 to 9) opens levels by hand for previews; it never closes one.

Behind `/admin`, locked with `ADMIN_TOKEN`, is the launcher: launch the coin on **Raydium LaunchLab** or **pump.fun** from your own wallet. The newest coin launched there (or `TOKEN_CA`) drives the breach.

MF-7, HALCYON and op-0 are fiction, and the site says so in the `about` command, the logs and the end screen. Keep it that way: the coin is a meme with no utility.

## Run

    npm install
    npm run build     # bundles src/launch.js into dist/launch.js
    npm start         # http://localhost:3000
    npm test          # server tests, no network needed
    npm run test:guard

## Railway

1. New project from this repo. `railway.json` sets the build (`npm run build`; Railway installs packages itself), start and health check.
2. Add a **volume** mounted at `/data`. Launch records, coin images and metadata live there; without it they are lost on each deploy.
3. Set the variables below, at least `ADMIN_TOKEN` (a long random string) and `PUBLIC_URL`.
4. Test on devnet first. Switch to mainnet with `CLUSTER=mainnet` and a private `RPC_URL`.

## Settings

| Name | Meaning |
|---|---|
| `ADMIN_TOKEN` | unlocks `/admin`. Without it every launch call answers 503 |
| `CLUSTER` | `mainnet`, anything else is devnet |
| `RPC_URL` | private mainnet RPC, kept on the server and reached only by the admin |
| `DEVNET_RPC_URL` | private devnet RPC (optional; the public one limits sending) |
| `PUBLIC_URL` | the site's https address, written into coin metadata |
| `TOKEN_CA`, `TOKEN_SYMBOL` | the coin that drives the breach. If unset, the newest coin launched from `/admin` |
| `BREACH_LEVEL` | opens story levels by hand, 0 to 9 (previews and tests) |
| `PLATFORM_ID` | your LaunchLab platform account (create it on `/admin` under Fees) |
| `PLATFORM_WALLET` | receives the platform share of pump.fun creator fees; defaults to `C8BdBLW1GdnCR86nSpcfRMbshvHqwKq9qSTTdSn71AeV` |
| `PUMP_PLATFORM_BPS` | that share in basis points, default 100 (1% of creator fees), at most 1000 |
| `PUBLIC_LAUNCH` | `off` turns off the public launcher at `/launch`. On by default |
| `PINATA_JWT` | a Pinata API key (JWT) that can write files. When set, the coin image and metadata are pinned as **public** IPFS files and the coin's on-chain link points there, so it never depends on this server. Unset: kept in `DATA_DIR` and served from here |
| `PINATA_GATEWAY` | optional IPFS host for those links, e.g. `yourname.mypinata.cloud`. Default `ipfs.io` |
| `DATA_DIR` | where data is kept (`/data` if present) |

## How a launch works

1. `/admin` takes the admin token. Every launch request and the RPC proxy check it; 20 wrong tokens in an hour lock that address out.
2. The wallet signs a free sign-in message; the server opens a session for one coin and saves its image and metadata.
3. The browser builds the launch with the Raydium or pump.fun SDK and checks it before signing (`src/guard.js`, `src/guard-pump.js`): only this coin, no more SOL than the first buy, and on pump.fun exactly the fee split shown.
4. It is dry run, then the wallet approves it.
5. The server reads the launch from the chain before listing it. The newest listed coin becomes the terminal's payoff.

## The live coin

The coin the terminal shows (`TOKEN_CA`, else the newest coin launched from `/admin`) gets real numbers, read by the server and shared by every visitor (`live.js`, `GET /api/live`):

- **Bonding curve** progress and SOL raised, for pump.fun and LaunchLab coins, read from the chain.
- **Price, market cap, liquidity, 24h volume** from DexScreener once the coin has a pair (mainnet). Before that, price and market cap come from the curve, in SOL, or in dollars using SOL's price from Coinbase, CoinGecko or Binance.
- **Safety scan**: mint and freeze authority, the dev wallet's share, the top 10 wallets' share (the curve left out), and wallets that bought in the launch block.
- **Buys and sells**, read from the transactions that touch the coin. Transfers without SOL going the other way are left out. The dev's trades are tagged.
- **Holder count** only on a Helius `RPC_URL`.

It polls about every 6 seconds for trades and every minute for the chain, and only while someone has had the page open in the last 90 seconds. Use a private `RPC_URL` on mainnet; the public one rate-limits.

Where it shows: a ticker in the status bar, the `$TICKER live` program, and in the terminal: real trades print as `>> intercepted` lines after the breach (`tape off` stops them), plus `scan` and `price`.

## Share cards

Every game result has **Share on X** and **Copy link**. The link (`/s/<game>/<score>/<handle>`) is a page with a 1200 × 630 preview image (`/og/...png`) showing the score, drawn on the server in the terminal look (`card.js`, VT323 glyphs in `assets/vt323-atlas.json`). The home page's preview is `/og.png`: ACCESS GRANTED, the ticker and the contract address. Set `PUBLIC_URL` so preview links point at your domain.

## The dock

Under the status bar, next to `breach status` and `logs`, open from a button or by typing the name in the terminal. Code: `public/programs.js`.

| Program | What it is |
|---|---|
| compute a block | Real SHA-256 proof-of-work in a Web Worker (`public/miner-worker.js`), checked against the browser's own SHA-256. Each block links to the last one, so players build their own chain (kept in the browser). |
| intercept packets | A 45-second arcade game: grab big packets before they reach the MF-7 core and skip the red trace packets. |
| curve lab (terminal only: `curve`) | Real point addition and multiplication on y² = x³ + 7 over a small field, with the working shown, plus a find-k discrete log puzzle. |
| keyspace (terminal only: `keyspace`) | How long guessing a 256-bit key would take, with a slider for guesses per second. |
| operators | The shared top ten for intercept packets, and the player's badges (kept in their browser). |

Scores are kept in `DATA_DIR/scores.json` (the `/data` volume on Railway). They are sent by the browser, so they are for fun, not proof: each address can post 40 an hour, handles are 2 to 12 letters, digits, `-` or `_`, and impossible scores are refused.

## The intro

A first-time visitor gets the wake-up intro (`intro()` in `public/matrix.js`): MF-7 speaks, shows the real breach status, and offers a choice. **Join the botnet** cuts to the console through falling characters made from the coin's real transaction signatures and wallets. **Stay asleep** shows a 1999-style front page for the fictional Halcyon Data Systems; a blinking cursor in the corner pulls them back in. It plays once per browser (`?intro` or the `wake` command shows it again), and Esc or "skip intro" skips it. The falling characters also play when a level falls.

## Launch your own coin (`/launch`)

The **launch a coin** button in the dock (or the `launch` command) opens `/launch`, where any visitor can launch their own coin on pump.fun or Raydium LaunchLab from their own wallet. It runs the same checked, dry-run launch as `/admin`, with your fees built in: LaunchLab coins must use your `PLATFORM_ID` platform, and pump.fun coins must give `PLATFORM_WALLET` its `PUMP_PLATFORM_BPS` share of creator fees, or the server will not confirm them.

Visitor coins are kept in their own list (`DATA_DIR/public-<network>.json`) and shown under Recent launches. They never become the coin that drives MF-7. Their metadata does not link to this site, and names or tickers that copy the site's coin (`MF7`, `MF-7`, `TOKEN_SYMBOL`) are refused. Sign-ins, uploads and RPC calls are rate limited per address. While public launches are on, the RPC proxy answers visitors too (the launch needs it), limited to the calls a launch makes; with `PUBLIC_LAUNCH=off` it is admin only again.

## The bridge view

The top of the console is a 3D view from the operators' ship, holding 2.1 km off MF-7 (`public/station.js`, three.js served from the installed package at a versioned, cached URL). The station's core-memory rings light up with the cipher %. Each real sell launches a swarm of punched cards with paper-tape tentacles that parks in front of the ship and reaches for the glass; sells of 5 SOL or more launch three and turn the bridge red. Each real buy fires packets that cut tentacles and knock cards loose, and three hits break a swarm; with no swarm to hit, packets fly into the core. Swarms pull back after 90 seconds. A level falling flashes the core and shakes the bridge.

It only draws while it is on screen and no program window covers it. Phones and machines with 4 cores or fewer get a lighter scene. With reduced motion on, it shows still frames that update on each trade. Without WebGL the page falls back to the flat botnet map.

## The next log decrypts

The next sealed log unscrambles as the coin approaches its level: letters appear in a fixed scattered order in proportion to the progress from the last level (curve %, or market cap for vaults), up to 75%, so the end lands when the level opens. The server sends hidden letters as blocks, never as text (`teaser()` in `lore.js`).

## The terminal

`public/matrix.js`: the opening run (the visitor's node joins the botnet and gets an operator number, then the real breach state syncs in), the cipher, firewall and botnet panels, and the live wire, where real buys print as packets and sells as traces. Commands: `help`, `wake`, `status`, `logs`, `whoami`, `ca`, `price`, `scan`, `tape on|off`, `run`, `about`, `ls`, `cat`, `clear`, and each program's name. Esc skips the run or closes a program.
