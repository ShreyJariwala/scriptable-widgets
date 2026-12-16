/**
 * Core Position plan, emailed each evening. Runs free on Google's servers.
 *
 * SETUP (details in live/README.md)
 *  1. script.google.com > New project. Add two files: paste live/dist/CoreLive.gs as "CoreLive" and this file as "Code".
 *  2. Project Settings > Script properties > add SETTINGS = {"symbol":"SOXL","startDate":"2026-12-17","config":{"capital":100,"baseline":50}}
 *     (optional) EMAIL_TO = an address; the default is your own Google account.
 *  3. Run previewNow() once and approve the permissions it asks for (external requests, email). It logs the plan and sends nothing.
 *  4. Run setup() once. It creates a daily trigger around 5:30pm New York time and sends one test email.
 *
 * It PLANS orders, it does not place them. It sends one email per new US session (weekends and holidays send nothing).
 * The only outside call is the price download from Yahoo (symbol and dates only).
 */

var YAHOO_HEADERS = { 'User-Agent': 'Mozilla/5.0 (compatible; core-plan/1.0)', Accept: 'application/json' };

function settings_() {
  var raw = PropertiesService.getScriptProperties().getProperty('SETTINGS');
  if (!raw) throw new Error('Add a script property named SETTINGS (see the setup steps at the top of Code.gs).');
  return JSON.parse(raw);
}

function fetchJson_(url) {
  var last = '';
  for (var attempt = 1; attempt <= 3; attempt++) {
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: YAHOO_HEADERS });
    var code = res.getResponseCode();
    if (code === 200) return JSON.parse(res.getContentText());
    last = 'HTTP ' + code;
    if (code !== 429 && code < 500) break;
    Utilities.sleep(2000 * attempt);
  }
  throw new Error('could not get prices from Yahoo: ' + last);
}

function plan_() {
  var s = settings_();
  var norm = CoreLive.normalizeSettings(s);
  return CoreLive.run(fetchJson_(CoreLive.yahooUrl(norm.symbol, norm.startDate)), s);
}

function body_(report) {
  return report.text;
}

/** Trigger entry: email the plan once per new session. */
function runDaily() {
  var report = plan_();
  var props = PropertiesService.getScriptProperties();
  var id = report.symbol + '|' + report.startDate + '|' + report.asOf;
  if (props.getProperty('LAST_SENT') === id) return; // no new session since the last email
  var to = props.getProperty('EMAIL_TO') || Session.getEffectiveUser().getEmail();
  MailApp.sendEmail(to, CoreLive.formatShort(report), body_(report));
  props.setProperty('LAST_SENT', id);
}

/** Run by hand: logs today's plan and sends nothing. */
function previewNow() {
  Logger.log(plan_().text);
}

/** Run once: replaces any earlier trigger, schedules the daily run, and sends a first email now. */
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'runDaily') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('runDaily').timeBased().everyDays(1).atHour(17).nearMinute(30).inTimezone('America/New_York').create();
  PropertiesService.getScriptProperties().deleteProperty('LAST_SENT');
  runDaily();
}
