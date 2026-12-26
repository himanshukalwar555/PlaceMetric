/** Legal forms at the end of a company name: "Acme Pvt. Ltd." and "Acme" are one company. */
const LEGAL_FORM = /(?: (?:private|pvt|public|limited|ltd|llp|llc|inc|incorporated|corp|corporation|gmbh|plc))+$/;

/** Keeps + and #, because C, C++ and C# are different jobs. */
const words = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}+#]+/gu, " ").trim();

/**
 * The same for one opening that several sources list: company, title and city, without case, punctuation and legal forms.
 * `city` is null outside the cities we cover; the source's own location then keeps two places apart.
 */
export function dedupeKey(job: { company: string; title: string; city: string | null; location: string }) {
  return [words(job.company).replace(LEGAL_FORM, ""), words(job.title), words(job.city ?? job.location)].join("|");
}
