/**
 * Write a database failure to the server log.
 *
 * Driver errors contain the SQL statement and its parameters, so their text
 * must not be sent to the browser.
 */
export function logDatabaseError(operation: string, error: unknown): void {
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
  const message = cause instanceof Error ? cause.message : String(cause);
  console.error(JSON.stringify({ event: "db_error", operation, message }));
}
