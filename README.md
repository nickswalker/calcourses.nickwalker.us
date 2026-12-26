# North American Calibration Course Map

![Table of calibration courses beside a map of North America with the courses plotted, below search and filter controls](map_image.png)

[Map](https://calcourses.nickwalker.us/) of courses of known length, taken from the [USATF Course Database](https://certifiedroadraces.com/search/) with additional metadata from [Mark Neal's map](https://www.rrtc.net/Calibrations_map/calibration_map.html), plus [Athletics Canada certified courses](https://www.acroad.ca/Directors/CourseMeasurement/CertifiedCourses/). Used by road-running [course measurers](https://www.usatf.org/resources/course-certification) to calibrate odometer-equipped bicycles before and after measurements.

## Updating the data

The pipeline is rerunnable; each step is idempotent and skips work already done:

1. `bin/pull_usatf_data.sh` — refreshes `data/usatf_calibration_courses.tsv` (US courses) from the upstream Google Sheet.
2. `venv/bin/python3 bin/download_pdfs.py` — downloads certificate PDFs into `data/pdfs/` (USATF and acroad.ca links), writing `data/failed_downloads.txt` with certs whose PDFs couldn't be fetched.
3.  `python3 bin/scrape_acroad.py` — scrapes the Athletics Canada listing into `data/acroad_calibration_courses.tsv` (calibration courses only, English and French names), geocoding each city via Nominatim into an approximate point. Unmatched short courses and geocoding failures are logged to `data/acroad_review.txt`.
4. `python3 bin/prepare_data.py` — merges both TSVs into `data/calibration_courses.geojson`, then patches precise locations, endpoint lines, and corrections from `data/additional_data.geojson` (keyed by certificate ID). Measurer spelling variants are merged using `data/measurer_names.json`.
5. `python3 bin/lint_tsv.py` — writes `data/calibration_qa_report.txt`, including similar measurer names that need a decision. Add each pair to `aliases` (same person) or `distinct` (different people) in `data/measurer_names.json`.


## Contributing

If you find an issue with a course:

* Details like course length, city and state, were pulled directly from the USATF database, so ensure the database entry is correct. Contact [your regional certifier](https://www.rrtc.net/Certifiers/Certifiers.html) to make corrections to database errors.
* If the database entry is correct, open an issue or [comment in the measurers' forum](https://measure.infopop.cc/topic/yet-another-map-of-calibration-courses?reply=730081515202239286#730081515202239286) describing the problem and the fix.

If you have a more precise location for a course, especially the GPS coordinates of the end points, please send them via the forum.

### Detailed Course Locations

This repo's `[data/additional_data.geojson]` has GPS coordinates for the endpoints of a small number of courses. If you