import { z } from "zod";
import {
  categories,
  employmentTypes,
  experiences,
  sectors,
  workModels,
} from "./index";

const choices = <const T extends readonly string[]>(values: T) =>
  z
    .array(z.enum([...values, "unknown"]))
    .min(1)
    .max(30)
    .optional();
const label = z.string().trim().min(1).max(80).optional();

export const catalogFilters = z.strictObject({
  domestic: z.literal(true).optional(),
  category: choices(categories),
  district: label,
  city: label,
  model: choices(workModels),
  experience: choices(experiences),
  employment: choices(employmentTypes),
  contract: label,
  sector: choices(sectors),
  source: z
    .array(z.string().regex(/^[a-z0-9_-]{1,32}$/))
    .min(1)
    .max(30)
    .optional(),
  days: z.union([z.literal(1), z.literal(7), z.literal(30)]).optional(),
  deadline: z.union([z.literal(7), z.literal(30)]).optional(),
  salary: z.number().int().min(1).max(10_000_000).optional(),
});

export type CatalogFilters = z.infer<typeof catalogFilters>;
