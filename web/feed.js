// The same rules as jobfeed/feed.py, so this page and GET /jobs list the same jobs.

export const CITY_ALIASES = { bangalore: "Bengaluru", gurgaon: "Gurugram", delhi: "New Delhi", "navi mumbai": "Mumbai" };

const squash = (text) => String(text ?? "").split(/\s+/).filter(Boolean).join(" ");
const key = (text) => squash(text).toLowerCase();

// Python's str.title(): capitalise every letter that follows a non-letter.
export const titleCase = (text) =>
  text.toLowerCase().replace(/(^|[^a-z])([a-z])/g, (_, before, letter) => before + letter.toUpperCase());

export function normalizeCity(city) {
  const c = squash(city);
  return CITY_ALIASES[c.toLowerCase()] ?? titleCase(c);
}

// Smallest number of years a post accepts. "Fresher"/"Internship" = 0.
export function minYears(experience) {
  const e = String(experience ?? "").toLowerCase();
  if (e.includes("fresher") || e.includes("intern")) return 0;
  const nums = e.match(/\d+/g);
  return nums ? Math.min(...nums.map(Number)) : null;
}

// A post is for freshers if it accepts 0 or 1 years.
export function isFresher(job) {
  const y = minYears(job.experience);
  return y !== null && y <= 1;
}

// Remove the same post listed twice (same company + title + city).
export function dedupe(jobs) {
  const seen = new Set();
  return jobs.filter((j) => {
    const k = [key(j.company), key(j.title), normalizeCity(j.city).toLowerCase()].join("\u0000");
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Jobs matching every filter given, newest first, without duplicates (the newest copy is kept).
export function search(jobs, { city = null, roleContains = null, fresherOnly = true } = {}) {
  const wantCity = city && city.trim() ? normalizeCity(city).toLowerCase() : "";
  const wantRole = key(roleContains ?? "");
  const newestFirst = [...jobs].sort((a, b) => {
    const da = a.posted_on || "", db = b.posted_on || "";
    return da < db ? 1 : da > db ? -1 : 0;
  });
  const hits = newestFirst.filter(
    (j) =>
      (!fresherOnly || isFresher(j)) &&
      (!wantCity || normalizeCity(j.city).toLowerCase() === wantCity) &&
      key(j.title).includes(wantRole)
  );
  return dedupe(hits).map((j) => ({ ...j, city: normalizeCity(j.city) }));
}

// Job links without tracking parameters (utm_*).
export function cleanUrl(url) {
  try {
    const u = new URL(url);
    [...u.searchParams.keys()].filter((k) => k.startsWith("utm_")).forEach((k) => u.searchParams.delete(k));
    return u.toString();
  } catch {
    return url;
  }
}
