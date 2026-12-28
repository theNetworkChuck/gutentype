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
  "user_login_request.id":
    "pending sign-in links, with the address each was sent to",
  "user_login_request.email":
    "pending sign-in links, with the address each was sent to",
  "user_login_request.access_token":
    "pending sign-in links, with the address each was sent to",
  "user_login_request.created_at":
    "pending sign-in links, with the address each was sent to",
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
  "gutentype_counter.name": "We keep a daily total per counter",
  "gutentype_counter.day": "We keep a daily total per counter",
  "gutentype_counter.count": "We keep a daily total per counter",
  "gutentype_sign_in_attempt.email_hash":
    "a separate salted SHA-256 hash of your email address (trimmed and lowercased). If either hourly limit blocks the request, we leave the email hash empty",
  "gutentype_sign_in_attempt.ip_hash":
    "a salted SHA-256 hash of your network for one hour",
  "gutentype_sign_in_attempt.created_at":
    "we keep the time of each valid request",
};
