import { jobContent } from "@entrevagas/shared";
import { z } from "zod";
import {
  classifyCategory,
  classifyExperience,
  cleanText,
  extractSkills,
} from "../../normalization/classification";
import { remoteGeography } from "../../normalization/geography";
import type { IncomingJob, JobSourceAdapter } from "../contracts";
import { readBounded, SourceError } from "../http";

export const remoteOkMetadata = {
  id: "remoteok",
  name: "Remote OK",
  url: "https://www.remoteok.com/faq",
  coverage: "Vagas remotas com elegibilidade explícita para Portugal.",
};

const endpoint = "https://remoteok.com/api";
const hour = 3_600_000;
const maxBody = 2 * 1024 * 1024;
const feedNotice = z.object({
  legal: z
    .string()
    .regex(/link back/i)
    .regex(/nofollow/i)
    .regex(/Remote OK/i),
});
const item = z.object({
  id: z
    .union([z.string(), z.number().safe().int().positive()])
    .transform(String)
    .pipe(z.string().regex(/^[1-9]\d{0,14}$/)),
  position: z.string().min(1).max(500),
  company: z.string().min(1).max(400),
  location: z.string().max(500).nullish(),
  date: z.iso.datetime({ offset: true }),
  url: z.url().max(2048),
});

function normalize(
  row: z.infer<typeof item>,
  now: number,
  until: number,
): IncomingJob | null {
  const geo = remoteGeography(row.location ?? null);
  if (geo.scope !== "INTERNATIONAL_REMOTE_PT_ELIGIBLE") return null;
  const published = Date.parse(row.date);
  if (published > now + 60_000 || published + 30 * 24 * hour <= now)
    return null;
  const url = new URL(row.url);
  if (
    url.protocol !== "https:" ||
    !["remoteok.com", "www.remoteok.com"].includes(url.host) ||
    url.username ||
    url.password ||
    !new RegExp(`^/remote-jobs/[a-z0-9-]+-${row.id}/?$`, "i").test(url.pathname)
  )
    return null;
  url.hash = "";
  url.search = "";
  const title = cleanText(row.position, 180);
  const content = jobContent.safeParse({
    title,
    companyName: cleanText(row.company, 140),
    country: null,
    district: null,
    city: null,
    locationLabel: null,
    geographicEligibility: "CONFIRMED",
    geography: geo,
    category: classifyCategory(title, []),
    sector: null,
    workModel: "Remoto",
    employmentType: null,
    experienceLevel: classifyExperience(title),
    skills: extractSkills(title),
    salaryMin: null,
    salaryMax: null,
    salaryCurrency: null,
    salaryPeriod: null,
    descriptionExcerpt: null,
    publishedAt: new Date(published).toISOString(),
    expiresAt: new Date(
      Math.min(until, published + 30 * 24 * hour),
    ).toISOString(),
    sourceUrl: url.href,
    applicationUrl: url.href,
  });
  return content.success
    ? {
        content: content.data,
        reference: {
          sourceId: remoteOkMetadata.id,
          sourceName: remoteOkMetadata.name,
          externalId: row.id,
          url: url.href,
        },
      }
    : null;
}

function cacheAge(response: Response, now: number) {
  const age = response.headers.get("age");
  if (age !== null && !/^\d+$/.test(age))
    throw new SourceError("Idade da resposta Remote OK inválida");
  const dated = Date.parse(response.headers.get("date") ?? "");
  return Math.max(
    Number(age ?? 0) * 1000,
    Number.isFinite(dated) ? now - dated : 0,
  );
}

// A single, bounded diagnostic pass. The local TTL is not a Remote OK licence term.
export async function inspectRemoteOk(fetcher = fetch, clock = Date.now) {
  let response: Response;
  try {
    response = await fetcher(endpoint, {
      headers: { Accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(8_000),
    });
  } catch {
    throw new SourceError("Ligação ao Remote OK indisponível");
  }
  if (!response.ok) {
    await response.body?.cancel();
    const header = response.headers.get("retry-after");
    const retryAt =
      header && /^\d+$/.test(header)
        ? clock() + Number(header) * 1000
        : Date.parse(header ?? "");
    throw new SourceError(
      `Remote OK respondeu com HTTP ${response.status}`,
      response.status,
      retryAt,
    );
  }
  const now = clock();
  const age = cacheAge(response, now);
  const until = now + hour - age;
  if (until <= now) {
    await response.body?.cancel();
    throw new SourceError(
      "A resposta do Remote OK excede a janela do ensaio local",
    );
  }
  const feed = z
    .array(z.unknown())
    .min(1)
    .max(201)
    .parse(await readBounded(response, maxBody));
  feedNotice.parse(feed[0]);
  const jobs: IncomingJob[] = [];
  let rejected = 0;
  let eligible = 0;
  const ids = new Set<string>();
  for (const raw of feed.slice(1)) {
    const row = item.safeParse(raw);
    if (!row.success) {
      rejected++;
      continue;
    }
    const job = normalize(row.data, now, until);
    if (!job || ids.has(job.reference.externalId)) continue;
    ids.add(job.reference.externalId);
    eligible++;
    // One batch of at most 40 writes in the shared repository.
    if (jobs.length < 20) jobs.push(job);
  }
  return {
    page: { jobs, fetched: feed.length - 1, rejected, nextCursor: null },
    eligible,
    originCache: {
      ageSeconds: Math.floor(age / 1000),
      cacheControl: response.headers.get("cache-control"),
    },
  };
}

export const remoteOk: JobSourceAdapter = {
  metadata: remoteOkMetadata,
  compliance: "PENDING_PERMISSION",
  minimumIntervalMs: 6 * hour,
  feeds: ["default"],
  async fetchPage() {
    return (await inspectRemoteOk()).page;
  },
};
