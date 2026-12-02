/** Talks to the local slack-llm-corrector server. */

export interface Correction {
  text: string;
  changed: boolean;
  model: string;
  duration_ms: number;
}

export const requestCorrection = async (
  serverUrl: string,
  text: string,
  signal: AbortSignal,
): Promise<Correction> => {
  let response: Response;
  try {
    response = await fetch(`${serverUrl.replace(/\/+$/, '')}/correct`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    });
  } catch (error) {
    if (signal.aborted) {
      throw signal.reason;
    }
    throw new Error(`server ${serverUrl} is not reachable`, { cause: error });
  }
  const body = (await response.json().catch(() => null)) as
    | (Correction & { error?: string })
    | null;
  if (!response.ok || !body || typeof body.text !== 'string') {
    throw new Error(body?.error ?? `server answered HTTP ${response.status}`);
  }
  return body;
};
