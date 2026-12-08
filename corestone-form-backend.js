// Corestone Form Backend — receives ALL form submissions from corestonedevelopers.com
// (quote form, build quiz, lead-magnet gate) and emails each to
// marketing@corestonedevelopers.com.
// Deploy as a web app: Execute as Me, Who has access: Anyone.
// Pages post JSON with Content-Type text/plain.
//
// Spam filter (Dec 7, 2026): quote submissions carrying pitch language
// (family office, partner, funding, capital) or the known spam phone
// (631) 315-0295 are QUARANTINED, never emailed to the team. They are saved
// as files in a Drive folder ("Corestone Spam Review") for human review, and
// a notification email goes to marketing@ ONLY (never moshe@ or feishy@),
// so the team knows something landed. Nothing is deleted, so a real lead
// caught by mistake just waits for review. The sender still gets {ok:true},
// the same response as a clean submit.
var TOKEN = '08ee3b92e3a5ce90feabef7e339008119a7776c22e424f3d';
var TO = 'marketing@corestonedevelopers.com, moshe@corestonedevelopers.com, feishy@corestonedevelopers.com';
var SPAM_WORDS = ['family office', 'partner', 'funding', 'capital'];
var SPAM_PHONE_DIGITS = '6313150295';
var QUARANTINE_FOLDER = 'Corestone Spam Review';
var QUARANTINE_NOTIFY = 'marketing@corestonedevelopers.com'; // quarantine notifications go here only, never to moshe@ or feishy@
var CRM_SHEET_ID = '1PrHhYgCTqVVZFxwtts7rO4ZnIFC7Jyv4W-3V8wLcRVc';
var CRM_REVIEW_TAB = 'FOR REVIEW';

function sourceLabel(d) {
  if (d.utm_source) {
    var s = d.utm_source;
    if (d.utm_medium) s += ' / ' + d.utm_medium;
    if (d.utm_campaign) s += ' (' + d.utm_campaign + ')';
    return s;
  }
  if (d.referrer) {
    var host = '';
    try { host = d.referrer.split('/')[2] || d.referrer; } catch (e) { host = d.referrer; }
    if (/google\.|bing\.com|duckduckgo\.com|yahoo\.com|baidu\.com|ecosia\.org/.test(host)) return 'Organic search (' + host + ')';
    return 'Referral: ' + host;
  }
  return 'Direct';
}

function utmDetail(d) {
  var parts = [];
  if (d.utm_source) parts.push('source=' + d.utm_source);
  if (d.utm_medium) parts.push('medium=' + d.utm_medium);
  if (d.utm_campaign) parts.push('campaign=' + d.utm_campaign);
  if (d.utm_term) parts.push('term=' + d.utm_term);
  if (d.utm_content) parts.push('content=' + d.utm_content);
  return parts.join(', ');
}

function digitsOnly(s) {
  return String(s || '').replace(/[^0-9]/g, '');
}

function isSpamQuote(d) {
  // known spam phone, digits only; tolerates a +1 prefix
  var ph = digitsOnly(d.phone);
  if (ph && (ph === SPAM_PHONE_DIGITS || ph === '1' + SPAM_PHONE_DIGITS)) return 'phone ' + d.phone;
  // pitch language anywhere in the submission text
  var hay = [d.name, d.company, d.email, d.message, d.project_type, d.build_location].join(' ').toLowerCase();
  for (var i = 0; i < SPAM_WORDS.length; i++) {
    if (hay.indexOf(SPAM_WORDS[i]) !== -1) return 'pitch language: ' + SPAM_WORDS[i];
  }
  // the "I am not soliciting services" checkbox is a required gate on the
  // form; a quote posted without it did not come through the form
  if (d.not_soliciting !== true) return 'no not-soliciting confirmation';
  return '';
}

function appendReviewRow(d, reason) {
  // Fail-soft on purpose: a sheet failure must never break the quarantine
  // (Drive save + marketing@ notification) or the clean path. Returns
  // 'ok' or 'failed: <error>' so the caller can record the outcome.
  try {
    var ss = SpreadsheetApp.openById(CRM_SHEET_ID);
    var sheet = ss.getSheetByName(CRM_REVIEW_TAB);
    if (!sheet) return 'failed: FOR REVIEW tab not found';
    var dateAdded = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
    var notes = (d.message || '');
    var extras = [];
    if (d.project_type) extras.push('Project type: ' + d.project_type);
    if (d.build_location) extras.push('Build location: ' + d.build_location);
    if (extras.length) notes += (notes ? '\n' : '') + extras.join(' | ');
    sheet.appendRow([
      d.name || '',
      d.company || '',
      d.email || '',
      '',
      'Website form',
      'For review',
      'Site quote form',
      dateAdded,
      '',
      notes,
      reason,
      false,
      false
    ]);
    return 'ok';
  } catch (e) {
    return 'failed: ' + (e && e.stack ? e.stack : e);
  }
}

function testSheetAuth() {
  // Temporary diagnostic: opens the CRM sheet with NO try/catch, so a
  // missing spreadsheets scope surfaces as an uncaught authorization
  // error (and the editor shows the "Authorization required" dialog).
  // Run once from the editor to grant the scope, then remove this function.
  var ss = SpreadsheetApp.openById(CRM_SHEET_ID);
  var sheet = ss.getSheetByName(CRM_REVIEW_TAB);
  Logger.log('testSheetAuth: sheet=' + (sheet ? sheet.getName() : 'NOT FOUND'));
}

function quarantine(d, reason) {
  var folders = DriveApp.getFoldersByName(QUARANTINE_FOLDER);
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(QUARANTINE_FOLDER);
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
  var name = stamp + ' - ' + (d.name || 'unknown') + ' (' + (d.email || 'no email') + ').txt';
  var body = 'Quarantined quote submission (spam filter: ' + reason + ').\n'
    + 'A notification was emailed to marketing@ only. Not emailed to moshe@ or feishy@. Review here; nothing was deleted.\n\n'
    + 'Name: ' + (d.name || '') + '\n'
    + 'Phone: ' + (d.phone || '') + '\n'
    + 'Email: ' + (d.email || '') + '\n'
    + 'Company: ' + (d.company || '') + '\n'
    + 'Project type: ' + (d.project_type || '') + '\n'
    + 'Build location: ' + (d.build_location || '') + '\n'
    + 'Source: ' + sourceLabel(d) + '\n'
    + (d.landing_page ? 'Landing page: ' + d.landing_page + '\n' : '')
    + (d.utm_source ? 'UTM: ' + utmDetail(d) + '\n' : '')
    + '\nAbout the project:\n' + (d.message || '') + '\n\nRaw JSON:\n' + JSON.stringify(d) + '\n';
  var file = folder.createFile(name, body, MimeType.PLAIN_TEXT);
  MailApp.sendEmail({ to: QUARANTINE_NOTIFY,
    subject: '[Corestone Quarantine] ' + (d.name || 'unknown') + (d.email ? ' (' + d.email + ')' : ''),
    body: body + '\nFull file saved in Drive folder "' + QUARANTINE_FOLDER + '".\n' });
  // Diagnostic (temporary): record the sheet-append outcome in the Drive
  // file only. The notification email above is unchanged.
  var sheetStatus = 'not attempted';
  try { sheetStatus = appendReviewRow(d, reason); } catch (e) { sheetStatus = 'failed: ' + e; }
  try { file.setContent(body + 'Sheet append: ' + sheetStatus + '\n'); } catch (e) { /* ignore */ }
}

function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    if (d.token !== TOKEN) {
      return out({ ok: false, error: 'bad token' });
    }
    var type = d.type || 'lead';
    if (type === 'quote') {
      var spamReason = isSpamQuote(d);
      if (spamReason) {
        quarantine(d, spamReason);
        return out({ ok: true });
      }
      var subject = '[Corestone Quote] ' + d.name + (d.email ? ' (' + d.email + ')' : '');
      var body = 'New quote request from corestonedevelopers.com.\n\n'
        + 'Name: ' + d.name + '\n'
        + 'Phone: ' + (d.phone || 'not given') + '\n'
        + 'Email: ' + d.email + '\n'
        + 'Company: ' + (d.company || 'not given') + '\n'
        + 'Project type: ' + (d.project_type || 'not given') + '\n'
        + 'Build location: ' + (d.build_location || 'not given') + '\n'
        + 'Source: ' + sourceLabel(d) + '\n'
        + (d.landing_page ? 'Landing page: ' + d.landing_page + '\n' : '')
        + (d.utm_source ? 'UTM: ' + utmDetail(d) + '\n' : '')
        + '\n'
        + 'About the project:\n' + (d.message || 'not given') + '\n';
      MailApp.sendEmail({ to: TO, subject: subject, body: body });
      return out({ ok: true });
    }
    if (type === 'quiz') {
      var a = d.answers || {};
      var subject = '[Corestone Quiz] ' + d.name + ' — ' + (d.tier || 'build profile');
      var body = 'New build quiz result from corestonedevelopers.com.\n\n'
        + 'Name: ' + d.name + '\n'
        + 'Email: ' + d.email + '\n'
        + 'Tier: ' + (d.tier || 'not given') + '\n\n'
        + 'Answers:\n' + JSON.stringify(a, null, 2) + '\n';
      MailApp.sendEmail({ to: TO, subject: subject, body: body });
      return out({ ok: true });
    }
    // default: lead magnet gate
    var subject = '[Corestone Lead] ' + d.name + ' — ' + (d.guide || 'guide');
    var body = 'New lead magnet download from corestonedevelopers.com.\n\n'
      + 'Name: ' + d.name + '\n'
      + 'Email: ' + d.email + '\n'
      + 'Guide: ' + (d.guide || 'not given') + '\n';
    MailApp.sendEmail({ to: TO, subject: subject, body: body });
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  }
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
