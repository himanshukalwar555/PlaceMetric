export const APP = "http://localhost:3100";
export const STAND_IN = "http://127.0.0.1:3101";
export const DATABASE_PORT = 3102;
/** One for each round of `--repeat-each`, because an address can sign up only once. */
export const ADMINS = Array.from({ length: 10 }, (_, i) => `admin${i}@example.com`);
/** The headline of every resume report that the stand-in model writes. */
export const MODEL_HEADLINE = "Written by the stand-in model";
/** A prompt with this word in it gets a 503 from the stand-in, on both models. */
export const OUTAGE = "Outageville";
export const COACHING = "Good structure. Add one number that shows the result.";
