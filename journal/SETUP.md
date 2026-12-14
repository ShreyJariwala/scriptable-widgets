# Journal setup (Google Sheet backend, MockTrade front end)

What this does: when a trade opens or closes in MockTrade, the app asks "why?" (type, or tap the keyboard
microphone and speak), then writes the trade and your note into the **Our Journal** tab. The sheet does the
maths (R multiple, expectancy, drawdown, playbook, weekly review). The phone keeps a queue, so a trade made
without signal is sent later and nothing is lost.

Today every order in MockTrade is simulated, so every journal you connect is a **practice journal** (`MODE = test`).
A live journal refuses mock trades on purpose. Real trades come with the real-broker step, after the signed-manifest
gate in `design/ARCHITECTURE.md`.

## 1. Make a practice copy of the sheet (owner, one time)

1. In Google Sheets: File > Make a copy of the journal workbook. Name it so it is clear it is practice.
2. Do not share it with anyone who should not see the notes. Check Share on the copy.

## 2. Add the API to the copy (owner, one time)

1. In the copy: Extensions > Apps Script. Replace the default code with the contents of `journal/Code.gs`. Save.
2. Project Settings > Script properties > Add:
   - `TOKEN` = a long random string (at least 32 characters). Keep it out of chat, files and this repo.
   - `MODE` = `test`
3. Deploy > New deployment > type **Web app**. Execute as: **Me**. Who has access: **Anyone**.
   Authorize when asked. Copy the web app address (ends in `/exec`).
   "Anyone" only means the address needs no Google login; every request still needs the token, and a
   request with a wrong token is refused before anything is read or written.
4. After any later edit of `Code.gs`: Deploy > Manage deployments > edit > New version. The address stays the same.

## 3. Connect the phone (once per channel)

1. Open MockTrade in the Scriptable app (not the widget). Menu > **Trading journal…** > **Set up…**
2. Paste the address and the token. The token field is masked. Both go to the iOS Keychain on this phone.
   Use a practice token only for now. Whether the Keychain syncs between devices (probe U6) is unanswered, and there is
   no process isolation, so a hostile sandbox build could read the stable token. A practice journal limits the damage.
3. "Save and test" should say Connected, mode: test.
   Sandbox and production each keep their own address and token, so the sandbox can point at the practice copy
   while another phone uses its own.

## 4. Use it

- Make a trade in the app. When it opens or closes you get a short prompt, then a send. Skip any prompt with Later.
- Menu > Trading journal… shows how many trades need a note, how many are waiting to send, and anything the sheet
  refused (with the reason). "Scorecard" reads the headline numbers from **Our Summary**.
- The widget's Journal button shows the same status line. The widget never sends anything; only the app does.

## What it will not do (v1)

- It journals a trade that opens from flat and one that closes back to flat. Adding to a position, a partial close,
  or a reversal is counted as "skipped" and not written. Journal those by hand in the sheet.
- A resting limit order takes the date it was placed, because the mock engine records no fill time.
- Stop and target are not asked for on the widget. They are asked in the app after the entry; skip them and the
  sheet shows no R multiple for that trade until you fill column J in the sheet.
- It never calls a broker. `Code.gs` and `Journal.js` have no trading code.

## Proven and not proven

- Proven (`node journal/test-journal.js`, 16 checks): the sheet API and the app module agree on every field;
  wrong token, wrong mode, bad dropdown values, unknown fields and formula-looking notes are refused or stored
  as text; retries do not duplicate rows; offline queueing keeps everything. Also checked once by hand (not a saved
  test) through the browser preview: widget taps for buy, confirm, sell, confirm queue one trade with both notes pending.
- Not proven: Apps Script's redirect on a real POST from Scriptable (Inference: Scriptable follows it, which is how
  Apps Script web apps are meant to be called), the Alert text fields and dictation on a real iPhone, and Apps Script
  quotas under heavy use. Run one trade on the phone against the practice copy and check the row before relying on it.
