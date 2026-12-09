# What was broken (why tests were failing)

The three fails were because of these bugs:

1. **Bug** - normalize_city ignored aliases unless the city was already lowercase so "bangalore" became "Bengaluru", but "Bangalore" stayed "Bangalore".
**Fix** - The lookup now uses the lowercased name: CITY_ALIASES.get(c.lower(), c.title()). Extra spaces inside the name are also collapsed.

2. **Bug** - min_years read the largest number instead of the smallest. "0-2 yrs" gave 2 and "1-3 years" gave 3, so is_fresher threw these posts out. 

**Fix** - It now returns min(int(n) for n in nums). "0-2 yrs" gives 0, "1-3 years" gives 1 and "5+ years" gives 5. 

3. **Bug** - Dedupe was case-sensitive. "Data Analyst"/"Pune" and "DATA ANALYST"/"pune" counted as two different posts.

**Fix** - Company and title are compared ignoring case and extra spaces. City goes through normalize_city first, so "bangalore" and "Bengaluru" count as the same city. Added one small helper, _key(), for the case/spacing step.

# Backend Task 
add search(jobs, city=None, role_contains=None, fresher_only=True) to jobfeed/feed.py and serve it as GET /jobs?city=Pune&q=analyst (any framework). 
**What I changed/added** 
I added search to jobfeed/feed.py and served it from a new file, jobfeed/server.py. 

**Framework used**
The server uses Python's built-in http.server module. I chose it because there's nothing to install and no requirements file to add, and your own tests can import without extra packages. 

**Where and how**
1. search() is at the bottom of jobfeed/feed.py, right after fresher_feed. 
2. The endpoint is in the new file jobfeed/server.py.


# Extra point noted
fresher_feed removes duplicates before it filters for freshers. If the first copy of a duplicated post is a non-fresher listing, it's kept and then filtered out, and the fresher copy is lost. In the data this happens in 12 duplicate groups (for example, J058 says "2+ years" and its duplicate J125 says "Fresher"). 
**Not fixed**

# Frontend 
Mobile first frontend made. 
Frontend was made using claude. Prompted claude to build a build one MOBILE_FIRST page that shows the fresher feed with a city filter and a search box and to use the website reference i gave while describing what I need. 

**To run** 
python -m http.server
Then open http://localhost:8000/web/

# One issue faced 
Plain pytest -q doesn't run in this environment. It stops before running any test with ModuleNotFoundError: No module named 'jobfeed', because the repo has no config that puts the project folder on Python's import path. However, python -m pytest -q works. 

# Where was AI used
Used AI to make mobile first frontend. Also used AI to review the changes once before submitting to ensure everything is working as intended and not broken, point bugs. 