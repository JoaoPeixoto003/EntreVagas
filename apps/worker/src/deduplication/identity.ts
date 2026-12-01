import type { JobReference } from "@entrevagas/shared";

export function canonicalKey(value: string) {
  const url = new URL(value);
  url.hash = "";
  for (const name of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$)/i.test(name)) url.searchParams.delete(name);
  }
  url.searchParams.sort();
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  return url.href;
}

export function stableId(reference: JobReference) {
  // Escaping punctuation keeps distinct external IDs distinct and the public URL safe.
  return [reference.sourceId, reference.externalId]
    .map((part) =>
      [...part]
        .map((char) =>
          /^[a-z0-9]$/.test(char)
            ? char
            : `-${char.codePointAt(0)?.toString(16)}-`,
        )
        .join(""),
    )
    .join("--");
}

export function comparableJobKey(job: {
  title: string;
  companyName: string;
  city: string | null;
  publishedAt: string | null;
}) {
  if (!job.city || !job.publishedAt) return null;
  const normalize = (text: string) =>
    text
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  return JSON.stringify(
    [job.title, job.companyName, job.city]
      .map(normalize)
      .concat(job.publishedAt.slice(0, 10)),
  );
}
