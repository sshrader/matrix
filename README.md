# Matrix

A terminal at `/`: a scripted "breach" of a mainframe that walks a toy elliptic curve, fills a qubit register and resolves a fake private key, then ends on your coin's contract address. It is a scripted animation; a small "fiction" tag sits in the status bar.

Behind `/admin`, locked with `ADMIN_TOKEN`, is the TrumpPad launcher: launch a coin on **Raydium LaunchLab** or **pump.fun** from your own wallet, list and remove coins, claim creator fees, set up a LaunchLab platform account.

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
| `TOKEN_CA`, `TOKEN_SYMBOL` | the coin the terminal ends on. If unset, it shows the newest coin launched from `/admin` |
| `PLATFORM_ID` | your LaunchLab platform account (create it on `/admin` under Fees) |
| `PLATFORM_WALLET` | receives the platform share of pump.fun creator fees; defaults to `C8BdBLW1GdnCR86nSpcfRMbshvHqwKq9qSTTdSn71AeV` |
| `PUMP_PLATFORM_BPS` | that share in basis points, default 100 (1% of creator fees), at most 1000 |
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

Under the status bar, open from a button or by typing the name in the terminal. Code: `public/programs.js`.

| Program | What it is |
|---|---|
| diamond hands | Press and hold to stay in; let go to sell. The chart fakes dumps to shake you out, and the rug comes at a random point (a 3% house edge, like a crash game). Best exit goes on the board. |
| crack a wallet | A memory-dump password hack. Click a word to guess; a wrong guess shows how many letters are in the right place. Bracket pairs like `(..)` remove a wrong word or give attempts back. Three difficulties. |
| mine a block | Real SHA-256 proof-of-work in a Web Worker (`public/miner-worker.js`), checked against the browser's own SHA-256. Each block links to the last one, so players build their own chain (kept in the browser). |
| snipe the mempool | A 45-second arcade game: click whale transactions before they reach the next block and skip the red honeypots. |
| curve lab | Real point addition and multiplication on y² = x³ + 7 over a small field, with the working shown, plus a find-k discrete log puzzle. |
| keyspace | How long guessing a 256-bit key would take, with a slider for guesses per second. |
| scores | The shared top ten for diamond hands, crack and snipe, and the player's badges (kept in their browser). |

Scores are kept in `DATA_DIR/scores.json` (the `/data` volume on Railway). They are sent by the browser, so they are for fun, not proof: each address can post 40 an hour, handles are 2 to 12 letters, digits, `-` or `_`, and impossible scores are refused.

## The terminal

`public/matrix.js` is the whole show. Commands: `help`, `run`, `ca`, `whoami`, `ls`, `cat`, `status`, `about`, `clear`, and each program's name (`crack`, `mine`, `snipe`, `curve`, `keyspace`, `scores`). Esc skips the animation or closes a program. Every address, key, IP and qubit count is random or made up, and the curve is y² = x³ + 7 over F₉₇.
