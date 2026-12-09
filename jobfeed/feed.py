"""Tiny job feed for freshers. Read data/jobs.json, clean it, and filter it."""
import json, re

CITY_ALIASES = {"bangalore": "Bengaluru", "gurgaon": "Gurugram", "delhi": "New Delhi", "navi mumbai": "Mumbai"}

def load(path="data/jobs.json"):
    with open(path) as f:
        return json.load(f)

def normalize_city(city):
    c = " ".join(city.split())
    return CITY_ALIASES.get(c.lower(), c.title())

def min_years(experience):
    """Smallest number of years a post accepts. 'Fresher'/'Internship' = 0."""
    e = experience.lower()
    if "fresher" in e or "intern" in e:
        return 0
    nums = re.findall(r"\d+", e)
    return min(int(n) for n in nums) if nums else None

def is_fresher(job):
    """A post is for freshers if it accepts 0 or 1 years."""
    y = min_years(job["experience"])
    return y is not None and y <= 1

def _key(text):
    return " ".join(text.split()).lower()

def dedupe(jobs):
    """Remove the same post listed twice (same company + title + city)."""
    seen, out = set(), []
    for j in jobs:
        k = (_key(j["company"]), _key(j["title"]), normalize_city(j["city"]).lower())
        if k not in seen:
            seen.add(k)
            out.append(j)
    return out

def fresher_feed(jobs):
    return [dict(j, city=normalize_city(j["city"])) for j in dedupe(jobs) if is_fresher(j)]

def search(jobs, city=None, role_contains=None, fresher_only=True):
    """Jobs matching every filter given, newest first, without duplicates.

    city: matched after cleanup, so "bangalore" finds Bengaluru posts.
    role_contains: case-insensitive text to look for in the title.
    fresher_only: keep only posts that accept 0 or 1 years.
    Filters run before duplicates are dropped, and the newest copy is kept.
    """
    want_city = normalize_city(city).lower() if city and city.strip() else ""
    want_role = _key(role_contains or "")
    newest_first = sorted(jobs, key=lambda j: j.get("posted_on") or "", reverse=True)
    hits = [
        j for j in newest_first
        if (not fresher_only or is_fresher(j))
        and (not want_city or normalize_city(j["city"]).lower() == want_city)
        and want_role in _key(j["title"])
    ]
    return [dict(j, city=normalize_city(j["city"])) for j in dedupe(hits)]
