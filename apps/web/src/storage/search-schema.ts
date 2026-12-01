import {
  categories,
  employmentTypes,
  experiences,
  isoDate,
  portugalDivisions,
  sectors,
  workModels,
} from "@entrevagas/shared";
import { z } from "zod";

export const searchStates = [
  "TO_REVIEW",
  "IN_PROGRESS",
  "DISCARDED",
  "COMPLETED",
  "SAVED",
] as const;
const unknown = "unknown";
const choice = <const T extends readonly string[]>(values: T) =>
  z.enum(["", ...values]);
const options = <const T extends readonly string[]>(values: T) =>
  z
    .array(z.enum([...values, unknown]))
    .max(30)
    .optional();
const source = z.string().regex(/^[a-z0-9_-]{1,32}$/i);

export const filtersSchema = z
  .object({
    query: z.string().max(180),
    category: choice([...categories, unknown]),
    district: z.string().max(80),
    municipality: z.string().max(80),
    international: z.boolean(),
    allowUnknownLocation: z.boolean().optional(),
    allowUnknownModel: z.boolean().optional(),
    allowUnknownExperience: z.boolean().optional(),
    model: choice([...workModels, unknown]),
    experience: choice([...experiences, unknown]),
    employment: choice([...employmentTypes, unknown]),
    contract: z.string().max(80),
    sector: choice([...sectors, unknown]),
    source: z.union([z.literal(""), source]),
    days: choice(["1", "7", "30"]),
    deadline: choice(["7", "30"]),
    salary: z
      .string()
      .regex(/^\d{0,8}$/)
      .refine((value) => Number(value) <= 10_000_000),
    match: choice(["50", "70", "90"]),
    skill: z.string().max(180),
    sort: z.enum(["recent", "match", "salary", "company"]),
    categories: options(categories),
    models: options(workModels),
    experienceLevels: options(experiences),
    employmentTypes: options(employmentTypes),
    sources: z.array(source).max(30).optional(),
    states: z.array(z.enum(searchStates)).max(searchStates.length).optional(),
  })
  .refine((value) => {
    const cities = Object.hasOwn(portugalDivisions, value.district)
      ? portugalDivisions[value.district]
      : undefined;
    return (
      (!value.district || !!cities) &&
      (!value.municipality || !!cities?.includes(value.municipality))
    );
  });

export const savedSearchSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(80),
  filters: filtersSchema,
  createdAt: isoDate,
  updatedAt: isoDate,
  mergedFrom: z.uuid().optional(),
});
export type SavedSearch = z.infer<typeof savedSearchSchema>;
// Native selects use strings. The persisted validator narrows them to supported values.
export type SearchFilters = {
  [K in keyof z.infer<typeof filtersSchema>]: z.infer<
    typeof filtersSchema
  >[K] extends string
    ? string
    : z.infer<typeof filtersSchema>[K];
} & { sort: "recent" | "match" | "salary" | "company" };
