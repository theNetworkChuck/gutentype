/*
 * Imported first by the server lane's tests, before Keybr's server modules evaluate. Gutentype runs sqlite in
 * production, so its server tests run on an in-memory sqlite database unless GUTENTYPE_TEST_DATABASE names
 * another client. The canonical URL is the Gutentype domain, so a test email's link reads like a real one.
 */
process.env.DATABASE_CLIENT = process.env.GUTENTYPE_TEST_DATABASE ?? "sqlite";
process.env.DATABASE_FILENAME = ":memory:";
process.env.APP_URL = "https://gutentype.app/";
// The tests replace the mailer; these only say that mail is set up (ISC-124). A test without mail empties them.
process.env.MAIL_ACCOUNT = "test-account";
process.env.MAIL_KEY = "test-key-not-real";
process.env.MAIL_FROM_ADDRESS = "signin@example.com";
process.env.MAIL_FROM_NAME = "Gutentype";

export {};
