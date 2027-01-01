# Wits & Wagers, local party version

One laptop runs the game. Everyone else joins from a phone browser on the same Wi-Fi.

## Run it

1. Install [Node.js](https://nodejs.org) 18 or newer on the laptop.
2. In this folder, run `npm install` (needs internet, once only).
3. Run `npm start`.
4. Open the host link printed in the terminal and put that window on the TV.
5. Players scan the QR code on the screen.

If the laptop asks whether Node.js may accept incoming connections, allow it.

## Host from a phone

The laptop still has to run the game, but it can sit by the TV. Join on your phone, then click the ☆
next to your name on the host screen. Host controls appear on your phone and you can still play.

## Shapes mode

Pick "Shapes" next to "Start game". After a 3-2-1 countdown, colored shapes flash up on the big screen
for 3 seconds. Then everyone guesses how many there were of the one pictured (a dotted outline means any color), or
how many shapes were a certain color. There are 10 rounds, growing from about 12 shapes
to about 30. Betting and scoring work the same.

## Dots mode

Like Shapes mode, but they're all the same dot and the question is always "How many dots?". There are 10
rounds, growing from about 16 dots to about 70.

## Hidden bets

Tick "Hide bets on the big screen for the last 10 seconds" in the lobby to stop last-second copying. Off by
default. The bets appear again when betting closes.

## Rules used

- 7 questions, 30 seconds to guess, 30 seconds to bet. Guessing ends early once everyone has guessed.
- Each player gets a color, used for their name and bets. Bets show live on the TV and can be changed until time runs out or the host closes them.
- Closest guess without going over wins. Everyone who wrote it gets 3 chips.
- Payouts are 2:1 in the middle, rising to 5:1 at the edges. "All guesses are too high" pays 6:1.
- With an even number of different guesses, the 2:1 slot stays empty.
- Each player has 2 betting chips worth 1 each, which always come back. Earned chips can be
  added to a bet: they multiply a win, and are lost if the bet loses.

## Change things

- Questions: edit `questions.json` (`source` is optional, for settling arguments), or use "Ask your own question" on the host screen. Type the answer
  up front, or choose "Ask, answer later" and enter it after betting closes.
- Betting time: use −5 / +5 on the host screen, any time bets are not open. While
  they are open, "+10 seconds" extends that round only.
- Other settings are environment variables: `ROUNDS`, `GUESS_SECONDS`, `BET_SECONDS` (starting value), `PORT`, `HOST_IP`.
  On macOS or Linux: `GUESS_SECONDS=45 npm start`.

## Phones can't connect?

- Check they are on the same Wi-Fi and not on mobile data.
- Allow Node.js through the laptop's firewall.
- If the QR code scans but the page won't load, press "Try another address" under it (shown when the
  laptop has more than one). Refresh the host screen after changing Wi-Fi.
- If no address works (a VPN can cause this), set `HOST_IP` to the laptop's Wi-Fi address.
- On Android, if the camera app doesn't read QR codes, use Google Lens or the "Scan QR code" tile in
  quick settings. If the Wi-Fi has no internet, choose to stay connected when Android asks, or it may
  switch to mobile data.
- Guest networks often block devices from seeing each other. Use another network or a hotspot.

Scores live in memory, so stopping the server ends the game. Refreshing a phone does not.
If someone switches phones, they join with the same name and the host taps "Let them in".

# One More Round

A second game in this repo: 33 quick phone games, back to back. It uses the same install.

1. Run `npm run party`.
2. Open http://localhost:4000/tv on the TV, click "Turn on sound", then "Full screen".
3. Everyone scans the QR code. The host presses Start on the TV page.

It plays 7 rounds of about 30 seconds, then starts the next match by itself. Last place picks each game,
later rounds are worth double and triple, and the champion makes a law for the next match.
Games nobody has seen tonight come up first. To choose the openers, use `ORDER=brawl,chairs npm run party`
(names are in `party/games.js`, `party/moregames.js`, `party/brain.js`, `party/arcade.js`, `party/arena.js` and `party/micro.js`).
Latecomers can join at any time. Two people can play, but The Faker and Most Likely To need three.

At midnight on New Year's Eve, by the laptop's clock, the game stops between rounds and runs the countdown.
Try it with `MIDNIGHT_IN=60 npm run party`.

- Move the mouse on the TV page for Pause, Skip game and End match. Click a name to remove someone.
- Add in-jokes about your friends in `party/content.js`, then restart.
- Some games are benched. Bring one back by deleting its name from the list at the bottom of `party/games.js`.
- Settings (environment variables): `ROUNDS`, `PORT`, `HOST_IP`.
- Players, crowns and which games came up are kept for 12 hours in `party/.tonight.json`, so you can restart mid-party.
  Delete it to start fresh. Scores in the current match are lost.
