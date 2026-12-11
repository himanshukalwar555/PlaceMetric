import "server-only";
import { ApiError } from "../http";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const ALLOWED = ["application/pdf", "text/plain", "text/markdown"];

export async function extractResumeText(file: File): Promise<string> {
  if (file.size === 0) throw new ApiError(400, "empty_file", "That file is empty. Choose a PDF or text export of your resume.");
  if (file.size > MAX_RESUME_BYTES) throw new ApiError(413, "file_too_large", "Resumes must be under 5 MB.");
  const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf && !ALLOWED.includes(file.type) && !/\.(txt|md)$/i.test(file.name)) {
    throw new ApiError(415, "unsupported_type", "Upload a PDF or .txt file. For Word documents, export to PDF first.");
  }
  const buf = new Uint8Array(await file.arrayBuffer());
  let text: string;
  if (isPdf) {
    if (!(buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46)) {
      throw new ApiError(415, "invalid_pdf", "This file isn't a valid PDF.");
    }
    try {
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(buf);
      ({ text } = await extractText(pdf, { mergePages: true }));
    } catch {
      throw new ApiError(422, "pdf_unreadable", "We couldn't read text from this PDF. If it's a scanned image, export a text-based PDF instead.");
    }
  } else {
    text = new TextDecoder().decode(buf);
  }
  return normalizeResumeText(text);
}

export function normalizeResumeText(raw: string) {
  const text = raw.replace(/\u0000/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (text.split(/\s+/).length < 40) {
    throw new ApiError(422, "too_little_text", "We found fewer than 40 words. Check the file is your full resume and not a scanned image.");
  }
  return text.slice(0, 40_000);
}
