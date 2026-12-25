/** POST a JSON body. Returns null if the server is unreachable or does not answer with JSON. */
export async function postJson<T>(url: string, body: unknown): Promise<T | null> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export const CONNECTION_ERROR_MESSAGE = "The application server did not answer. Check that it is running and try again.";
