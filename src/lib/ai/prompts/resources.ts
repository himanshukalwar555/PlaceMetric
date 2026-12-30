import type { Resource } from "../../knowledge/schema";
import { refOf } from "../schemas";
import { data } from "./data";

export type Offered = Pick<Resource, "title" | "kind" | "level" | "skills">;

/** One line for each resource that the model may cite. Groq's free plan allows few tokens a minute, so without the summaries. */
export const offer = (resources: Offered[]) =>
  resources.length
    ? data("resources", resources.map((r, i) => `${refOf(i)}: ${r.title} (${r.kind}, ${r.level}; teaches ${r.skills.join(", ")})`).join("\n"))
    : "There are no resources to offer, so leave every list of resources empty.";
