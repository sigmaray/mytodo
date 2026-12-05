/**
 * Checks an HTTP response and converts its JSON body to the expected type.
 *
 * @param {Response} response
 * @returns {Promise<T>}
 */
export const readJson = async <T>(response: Response): Promise<T> => {
  if (!response.ok) {
    throw new Error(`Request failed with ${response.status}`);
  }

  return response.json() as Promise<T>;
};

/**
 * Sends a JSON POST request and validates the response using the client’s common rules.
 *
 * @param {string} url
 * @param {unknown} [body]
 * @returns {Promise<T>}
 */
export const postJson = async <T>(url: string, body: unknown = {}): Promise<T> =>
  readJson<T>(
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
