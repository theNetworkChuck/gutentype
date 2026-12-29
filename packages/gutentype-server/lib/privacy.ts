/**
 * Every column the database holds, with the phrase on `/privacy` (`privacyCopy` in `@gutentype/content`) that names
 * it. ISC-64 diffs a schema dump against these keys and checks every phrase is on the page: a column added without
 * a line on the privacy page fails the check.
 */
export const storedFields: Readonly<Record<string, string>> = {
  // Keybr's account tables.
  "user.id": "your account",
  "user.email": "your account (email",
  "user.name": "a display name",
  "user.anonymized": "whether you chose to stay anonymous",
  "user.created_at": "the date you joined",
  "user_external_id.id": "if you use Google",
  "user_external_id.user_id": "if you use Google",
  "user_external_id.provider": "if you use Google",
  "user_external_id.external_id": "the Google account id",
  "user_external_id.name":
    "name, profile link and picture link Google sends us",
  "user_external_id.url": "profile link",
  "user_external_id.image_url": "picture link",
  "user_external_id.created_at": "if you use Google",
  "order.id": "(orders) exists but is always empty",
  "order.provider": "(orders) exists but is always empty",
  "order.user_id": "(orders) exists but is always empty",
  "order.name": "(orders) exists but is always empty",
  "order.email": "(orders) exists but is always empty",
  "order.created_at": "(orders) exists but is always empty",
  "user_login_request.id": "pending sign-in links",
  "user_login_request.email":
    "Before we try to send a sign-in email, we store your email address",
  "user_login_request.access_token": "your email address, the link code",
  "user_login_request.created_at": "the time we created the link",
  // Gutentype's tables.
  "gutentype_read_progress.user_id":
    "your reading progress per verse (speed and accuracy)",
  "gutentype_read_progress.pack":
    "your reading progress per verse (speed and accuracy)",
  "gutentype_read_progress.book":
    "your reading progress per verse (speed and accuracy)",
  "gutentype_read_progress.chapter":
    "your reading progress per verse (speed and accuracy)",
  "gutentype_read_progress.verse":
    "your reading progress per verse (speed and accuracy)",
  "gutentype_read_progress.speed":
    "your reading progress per verse (speed and accuracy)",
  "gutentype_read_progress.accuracy":
    "your reading progress per verse (speed and accuracy)",
  "gutentype_read_progress.ts":
    "your reading progress per verse (speed and accuracy)",
  "gutentype_day.user_id": "a day record for each day you typed",
  "gutentype_day.date": "the date, the minutes you typed that day",
  "gutentype_day.minutes": "the date, the minutes you typed that day",
  "gutentype_day.goal": "your daily goal in minutes",
  "gutentype_day.met": "whether you met it",
  "gutentype_keystrokes.user_id": "chapter and verse with your account",
  "gutentype_keystrokes.pack": "the translation, book, chapter and verse",
  "gutentype_keystrokes.book": "the translation, book, chapter and verse",
  "gutentype_keystrokes.chapter": "the translation, book, chapter and verse",
  "gutentype_keystrokes.verse": "the translation, book, chapter and verse",
  "gutentype_keystrokes.finished_at": "when you finished",
  "gutentype_keystrokes.touch": "whether you used a touch keyboard",
  "gutentype_keystrokes.speed": "your speed and accuracy",
  "gutentype_keystrokes.accuracy": "your speed and accuracy",
  "gutentype_keystrokes.keys":
    "the expected key, the time since the previous key and whether you got it right. If you make several mistakes on one character, we keep only the first wrong key",
  "gutentype_score.user_id": "Your account holds your current score",
  "gutentype_score.score": "your current score",
  "gutentype_score.best": "your best score",
  "gutentype_score.keyboard_verses": "how many verses you typed on a keyboard",
  "gutentype_score.updated_at": "when we updated your score",
  "gutentype_score.dropped": "whether we removed you from the ranking",
  "gutentype_name.user_id":
    "If you choose a leaderboard name, that name, your best score and your place are public",
  "gutentype_name.name": "the name you type",
  "gutentype_name.name_lower": "a lowercase copy to check that it is unique",
  "gutentype_name_removed.name": "the removed name and the time of removal",
  "gutentype_name_removed.removed_at":
    "the time of removal without your account number",
  "gutentype_counter.name": "We keep a daily total per counter",
  "gutentype_counter.day": "We keep a daily total per counter",
  "gutentype_counter.count": "We keep a daily total per counter",
  "gutentype_sign_in_attempt.email_hash":
    "If the request passes every limit, we try to send the email and add a separate salted SHA-256 hash of your email address (trimmed and lowercased) to the hourly record. If any limit blocks the request, we leave the email hash empty",
  "gutentype_sign_in_attempt.ip_hash":
    "a salted SHA-256 hash of your network for at least one hour",
  "gutentype_sign_in_attempt.created_at":
    "we keep the time of each valid request",
};
