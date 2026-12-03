export class SourceError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly retryAt?: number,
  ) {
    super(message);
  }
}

export async function readBounded(
  response: Response,
  limit: number,
  parse: (text: string) => unknown = JSON.parse,
) {
  const reader = response.body?.getReader();
  if (!reader) throw new SourceError("Resposta sem conteúdo");
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
  let total = 0;
  let output = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new SourceError("Resposta acima do limite de tamanho");
      }
      output += decoder.decode(value, { stream: true });
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
  return parse(output + decoder.decode());
}

export async function getSourceJson(
  url: URL,
  host: string,
  options: RequestInit = {},
  maxAttempts = 2,
  parse?: (text: string) => unknown,
): Promise<unknown> {
  if (
    url.protocol !== "https:" ||
    url.host !== host ||
    url.username ||
    url.password
  ) {
    throw new SourceError("Origem externa não autorizada");
  }
  const headers = new Headers(options.headers);
  if (!headers.has("Accept")) headers.set("Accept", "application/json");
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, {
        ...options,
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
        headers,
      });
    } catch {
      if (attempt < maxAttempts) continue;
      throw new SourceError("Ligação à fonte indisponível");
    }

    if (response.ok) return readBounded(response, 512_000, parse);
    await response.body?.cancel();
    const retryAfter = response.headers.get("retry-after");
    const retryAt = retryAfter
      ? /^\d+$/.test(retryAfter)
        ? Date.now() + Number(retryAfter) * 1000
        : Date.parse(retryAfter)
      : undefined;
    if (response.status >= 500 && attempt < maxAttempts && !retryAfter)
      continue;
    throw new SourceError(
      `Fonte respondeu com HTTP ${response.status}`,
      response.status,
      retryAt,
    );
  }
  throw new SourceError("Fonte indisponível");
}
