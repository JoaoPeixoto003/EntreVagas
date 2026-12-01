import { useEffect, useMemo, useState } from "react";
import type { Job } from "@entrevagas/shared";
import type { Match } from "../matching/match";
import type { JobEntry } from "../catalog/job-entry";
import { recommendJobs } from "./recommendations";

export function useRecommendations(
  jobs: Job[],
  score: (job: Job) => Match,
  loading: boolean,
) {
  const size = 400;
  const [results, setResults] = useState<{
    jobs: Job[];
    score: typeof score;
    entries: JobEntry[];
  }>();
  const preview = useMemo(
    () => recommendJobs(jobs.slice(0, size), score),
    [jobs, score],
  );
  useEffect(() => {
    if (loading || jobs.length <= size) return;
    let offset = size;
    let timer: ReturnType<typeof setTimeout>;
    function run() {
      const end = Math.min(offset + size, jobs.length);
      for (; offset < end; offset++) score(jobs[offset]);
      if (offset < jobs.length) timer = setTimeout(run, 0);
      else setResults({ jobs, score, entries: recommendJobs(jobs, score) });
    }
    timer = setTimeout(run, 0);
    return () => clearTimeout(timer);
  }, [jobs, loading, score]);
  return results?.jobs === jobs && results.score === score
    ? results.entries
    : preview;
}
