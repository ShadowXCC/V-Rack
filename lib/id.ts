import { randomBytes } from "node:crypto";

const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZabcdefghijkmnpqrstvwxyz";

/**
 * Short, URL-safe, sortable-enough identifiers.
 *
 * Rows are addressed by id in the UI and in export files, so ids want to be
 * short enough to read in a URL. Ambiguous characters (I, L, O, l, o, u) are
 * left out so an id can be read aloud or retyped without confusion.
 */
export function newId(size = 12): string {
  const bytes = randomBytes(size);
  let out = "";
  for (let i = 0; i < size; i++) {
    out += ALPHABET[bytes[i]! % ALPHABET.length];
  }
  return out;
}

/** Turns a title into a URL slug, falling back to a random id when empty. */
export function slugify(input: string): string {
  const slug = input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || newId(8).toLowerCase();
}
