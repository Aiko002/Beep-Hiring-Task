# job-feed-starter (practice repo for a hiring task)

A small Python job feed. `jobfeed/feed.py` cleans `data/jobs.json` (325 fictional posts) into a fresher-only feed.
Run the tests: `pip install pytest && pytest -q`. Three tests fail today. See `ISSUE.md`.

**ALL CHNAGES MADE ARE MENTIONED IN Notes.md FILE.**

# Changes
1. Fixed code so tests run
2. Updated backend to have search to jobfeed/feed.py and serve it as GET /jobs?city=Pune&q=analyst (framework used: Python's built-in http.server module).
3. Built a mobile-first frontend that shows the fresher feed with a city filter and a search box.