#!/usr/bin/env python3
import csv
from pathlib import Path
import re
import json
import os
import sys
from datetime import datetime, timezone

sys.path.insert(0, str(Path(__file__).resolve().parent))
from measurer_names import canonical_measurers, load_names


def extract_url_from_anchor(html_string):
    pattern = r"<a\s+(?:[^>]*?\s+)?href=['\"]([^'\"]*)['\"]"
    match = re.search(pattern, html_string)

    if match:
        return match.group(1)
    return None


def parse_certification_year(course_id):
    """Derive the certification year from a course/cert ID.

    Canadian IDs look like ON-2025-017-LJJL or CAN-2025-157 (4-digit year).
    US IDs look like AK13003FW / BAH13001GAN (2-digit year after the leading
    letters, e.g. 13 -> 2013).
    """
    if not course_id:
        return None
    m = re.search(r'-(\d{4})-', course_id) or re.match(r'[A-Za-z]+-(\d{4})', course_id)
    if m:
        return int(m.group(1))
    m = re.match(r'[A-Za-z]+(\d{2})\d{3}', course_id)
    if m:
        return 2000 + int(m.group(1))
    return None


def remove_calibration_references(text):
    # (?:^|\s+) allows matching at start of string or after whitespace
    # Covers: "Calibration Course", "Calibration", "Cal. Course", "Cal.", "CRSE.", etc.
    calibration_pattern = r'(?:^|\s+)-?\s*(?:calibration\s+(?:courses?|crses?\.?)|calibration|cal\.?\s*courses?|cal\s+crses?\.?|cal\.|crses?\.?)'

    result = re.sub(calibration_pattern, '', text, flags=re.IGNORECASE)

    # Handle (Calibration course) in parentheses
    result = re.sub(r'\s*\(calibration\s+courses?\)', '', result, flags=re.IGNORECASE)

    # French calibration terms (Quebec course names). Accent-insensitive:
    # etalon(s), etalonnage, base/parcours etalon, calibrage. Also consumes a
    # leading "parcours" and French connective article ("d'", "de la", "du",
    # ...) on either side so e.g. "Parcours d'etalonnage de X" -> "X".
    connective = r"(?:d['’]|de\s+l['’]|de\s+la\s+|de\s+|du\s+|des\s+)"
    french_pattern = (
        r'(?:^|\s+)-?\s*'
        r'(?:parcours\s+)?'
        + connective + r'?'
        + r'(?:base\s+)?'
        + r'(?:[ée]talonnage|[ée]talons?|calibrage)'
        + r'(?:\s+' + connective + r')?'
    )
    result = re.sub(french_pattern, '', result, flags=re.IGNORECASE)

    return result


def remove_measurements(text):
    # \.? at end consumes a trailing period left by "ft." after the unit is normalized
    measurement_pattern = r'\s*(?:\s*-\s*)?(?:\d+(?:\.\d+)?|\d+\s*/\s*\d+)(?:\s*(?:m|ft|mi|km)\b)\.?'

    result = re.sub(measurement_pattern, '', text, flags=re.IGNORECASE)

    # Remove parenthesized measurements like "- (304.8) Meters"
    result = re.sub(r'\s*-?\s*\(\d+(?:\.\d+)?\)\s*(?:meters?|m|ft|feet|foot|miles?|mi|km)\b', '', result, flags=re.IGNORECASE)

    return result


def format_measurements(text):
    # Strip thousands separators so "1,000 ft" is treated as "1000 ft"
    text = re.sub(r'(\d),(\d{3})(?=\D|$)', r'\1\2', text)

    # Pre-process text representations of fractions
    # Handle "Quarter Mile", "Half Mile", "A Quarter Mile", "One Half Mile" etc.
    # Look ahead for mile/miler/mi to avoid replacing "Half" in "Half Moon Bay"
    text = re.sub(r'\b(?:one\s+|a\s+)?quarter[\s-]*(?=mil(?:e|er)s?|mi\b)', '1/4 ', text, flags=re.IGNORECASE)
    text = re.sub(r'\b(?:one\s+|a\s+)?half[\s-]*(?=mil(?:e|er)s?|mi\b)', '1/2 ', text, flags=re.IGNORECASE)

    # Number pattern: Digits with optional decimal portion OR fractions
    number_pattern = r'(\d+(?:\.\d+)?|\d+\s*/\s*\d+)'

    # Pattern 1: Numbers followed by optional space/dash then metric units
    pattern_metric = number_pattern + r'[ \s-]?(meters?|mtr|m)\b'

    # Pattern 2: Numbers followed by various feet indicators
    pattern_feet = number_pattern + r'[ \s-]?(?:(?:feet|foot|ft\.?)\b|\')'

    # Pattern 3: Numbers followed by mile indicators
    pattern_mile = number_pattern + r'[ \s-]?(?:miles?|milers?|mi)\b'


    def clean_number(num_str):
        # Remove spaces in fractions
        return re.sub(r'\s+', '', num_str)


    def replace_metric(match):
        return f"{clean_number(match.group(1))}m"

    def replace_feet(match):
        return f"{clean_number(match.group(1))}ft"

    def replace_mile(match):
        return f"{clean_number(match.group(1))}mi"
    # Apply transformations
    result = re.sub(pattern_metric, replace_metric, text, flags=re.IGNORECASE)

    result = re.sub(pattern_feet, replace_feet, result, flags=re.IGNORECASE)

    result = re.sub(pattern_mile, replace_mile, result, flags=re.IGNORECASE)
    return result


def standardize_road_types(text):
    # Dictionary of full road types to their abbreviations
    road_types = {
        'avenue': 'Ave',
        'boulevard': 'Blvd',
        'circle': 'Cir',
        'court': 'Ct',
        'drive': 'Dr',
        'expressway': 'Expy',
        'freeway': 'Fwy',
        'highway': 'Hwy',
        'lane': 'Ln',
        'parkway': 'Pkwy',
        'place': 'Pl',
        'road': 'Rd',
        'square': 'Sq',
        'street': 'St',
        'terrace': 'Ter',
        # 'trail': 'Trl',
        'turnpike': 'Tpke',
        'way': 'Way'
    }

    # Create regex pattern for all road types
    # Format is: word boundary + road type + word boundary
    # Using alternation for all road types, longest first to avoid partial matches
    # Sort by length (descending) to match longest terms first
    sorted_types = sorted(road_types.keys(), key=len, reverse=True)
    pattern = r'\b(' + '|'.join(sorted_types) + r')\b'

    # Case-insensitive replacement function
    def replace_road_type(match):
        road_type = match.group(1).lower()
        return road_types[road_type]

    # Apply the transformation
    result = re.sub(pattern, replace_road_type, text, flags=re.IGNORECASE)

    return remove_unnecessary_periods(result)


def remove_unnecessary_periods(text):
    # Pattern for compass directions with periods
    # Matches N., S., E., W., NE., NW., SE., SW.
    compass_pattern = r'\b([NSEW]|NE|NW|SE|SW)\.(?!\w)'

    # Pattern for road type abbreviations with periods
    # These match common abbreviated road types with periods
    abbrev_pattern = r'\b(Ave|Blvd|Cir|Ct|Dr|Expy|Fwy|Hwy|Ln|Pkwy|Pl|Rd|Sq|St|Ter|Trl|Tpke|Way)\.(?!\w)'

    # Remove periods from compass directions
    result = re.sub(compass_pattern, r'\1', text)

    # Remove periods from abbreviations (case-insensitive to handle ST., RD., etc.)
    result = re.sub(abbrev_pattern, r'\1', result, flags=re.IGNORECASE)

    return result


def tsv_to_geojson(input_file, default_country="US"):
    geojson = {
        "type": "FeatureCollection",
        "features": []
    }
    measurer_aliases, _ = load_names()

    with open(input_file, 'r', encoding='utf-8') as tsv_file:
        reader = csv.DictReader(tsv_file, delimiter='\t')

        for row in reader:
            if not row.get('Latitude') or not row.get('Longitude'):
                continue

            try:
                name = row['Name'].replace(' (EXPIRED)','')
                name_abbreviated = name
                name_abbreviated = remove_calibration_references(name_abbreviated)
                name_abbreviated = name_abbreviated.replace(" yards", "yd")
                name_abbreviated = format_measurements(name_abbreviated)
                name_abbreviated = remove_measurements(name_abbreviated)
                # Remove empty parentheses or - () that might be left over
                name_abbreviated = re.sub(r'\s*(?:-\s*)?\(\s*\)', '', name_abbreviated)
                name_abbreviated = standardize_road_types(name_abbreviated)
                # Clean up any extra spaces
                name_abbreviated = re.sub(r'\s+', ' ', name_abbreviated).strip()
                # Remove leading/trailing stray punctuation (e.g. a comma left
                # after stripping a leading "Etalons de 300 m," prefix)
                name_abbreviated = re.sub(r'^[;,\s]+', '', name_abbreviated)
                name_abbreviated = re.sub(r'[;,\s]+$', '', name_abbreviated)
                name_abbreviated = name_abbreviated.rstrip('.')
                feature = {
                    "type": "Feature",
                    "geometry": {
                        "type": "Point",
                        "coordinates": [
                            float(row['Longitude']),  # Note longitude comes first in GeoJSON
                            float(row['Latitude'])
                        ]
                    },
                    "properties": {
                        "certificateId": row['CourseID'],
                        "sourceGeometry": {
                            "type": "Point",
                            "coordinates": [
                                float(row['Longitude']),
                                float(row['Latitude'])
                            ]
                        },
                        "sourceApproximate": row['Color'] == 'PURPLE',
                        "name": name,
                        "nameAbbreviated": name_abbreviated,
                        "city": row['City'],
                        "state": row['State'],
                        "courseLength": float(row['Dist'].replace(",", "")),
                        "units": row['Units'].lower(),
                        "measurer": canonical_measurers(row['Measurer'], measurer_aliases),
                        "certificateLink": extract_url_from_anchor(row['Certificate URL']),
                        "approximate": row['Color'] == 'PURPLE',
                        "country": row.get('Country', '').strip() or default_country,
                        "year": parse_certification_year(row['CourseID'])
                    }
                }

                geojson["features"].append(feature)

            except (ValueError, KeyError) as e:
                print(f"Skipping row due to error: {e}")
                continue

    # Sort features by certificateId
    geojson["features"].sort(key=lambda x: x["properties"]["certificateId"])
    return geojson


PUBLISHED_ADDITIONAL_PROPERTIES = {
    "approximate",
    "certificateLink",
    "city",
    "country",
    "courseLength",
    "state",
    "units",
}


def published_additional_properties(properties):
    """Return override fields needed by the public course dataset."""
    return {
        key: value
        for key, value in properties.items()
        if key in PUBLISHED_ADDITIONAL_PROPERTIES
    }


def patch_geojson_with_additional_data(original_geojson, additional_data_file):
    """
    Patch the original GeoJSON with data from an additional GeoJSON file.
    Don't patch over the geometry if types don't match.
    Extract LineString geometries to a separate collection.
    """
    # Load the additional data
    with open(additional_data_file, 'r', encoding='utf-8') as f:
        additional_data = json.load(f)

    # Create a new GeoJSON for LineString features
    line_geojson = {
        "type": "FeatureCollection",
        "features": []
    }

    # Create a dictionary mapping certificateId to the additional feature for quick lookup
    additional_features_dict = {}
    for feature in additional_data.get('features', []):
        cert_id = feature.get('properties', {}).get('certificateId')
        if cert_id:
            additional_features_dict[cert_id] = feature

    # Keep track of which additional features we've processed
    processed_additional_ids = set()

    # Update the original features with the additional data
    for feature in original_geojson.get('features', []):
        cert_id = feature.get('properties', {}).get('certificateId')

        if cert_id and cert_id in additional_features_dict:
            additional_feature = additional_features_dict[cert_id]

            # Extract the additional feature's geometry type
            additional_geom_type = additional_feature.get('geometry', {}).get('type')
            original_geom_type = feature.get('geometry', {}).get('type')

            new_coordinates = additional_feature['geometry'].get('coordinates', None)
            if new_coordinates and len(new_coordinates) == 2 and new_coordinates[0] == new_coordinates[1]:
                # If the coordinates are the same, remove them. They're placeholders just to keep the geojson valid
                del additional_feature['geometry']['coordinates']

            # If the additional feature has a LineString geometry, add it to the line collection
            if additional_geom_type == 'LineString':
                # Create a new feature for the line collection
                line_feature = {
                    "type": "Feature",
                    "geometry": additional_feature['geometry'],
                    "properties": {"certificateId": cert_id}
                }

                # Compute the point by averaging the coordinates
                coords = additional_feature['geometry'].get('coordinates', None)
                if coords:
                    avg_longitude = sum(coord[0] for coord in coords) / len(coords)
                    avg_latitude = sum(coord[1] for coord in coords) / len(coords)
                    feature["geometry"]["coordinates"] = [avg_longitude, avg_latitude]


                # Update with any additional properties
                if 'properties' in additional_feature:
                    for prop_key, prop_value in published_additional_properties(
                            additional_feature['properties']).items():
                        line_feature['properties'][prop_key] = prop_value

                line_geojson['features'].append(line_feature)
                print(f"Added LineString geometry for certificateId: {cert_id} to line collection")

            # Update geometry only if types match
            elif 'geometry' in additional_feature and additional_geom_type == original_geom_type:
                feature['geometry'] = {**feature['geometry'], **additional_feature['geometry']}
                print(f"Updated geometry for certificateId: {cert_id} (type: {original_geom_type})")

            # Always update properties
            if 'properties' in additional_feature:
                for prop_key, prop_value in published_additional_properties(
                        additional_feature['properties']).items():
                    feature['properties'][prop_key] = prop_value
                print(f"Updated properties for certificateId: {cert_id}")

            processed_additional_ids.add(cert_id)

    # Add any new features from additional data that weren't in the original
    for cert_id, feature in additional_features_dict.items():
        if cert_id in processed_additional_ids:
            continue

        geom_type = feature.get('geometry', {}).get('type')
        published_feature = {
            "type": "Feature",
            "geometry": feature.get("geometry"),
            "properties": {
                "certificateId": cert_id,
                **published_additional_properties(feature.get("properties", {})),
            },
        }

        # Add LineString features to the line collection
        if geom_type == 'LineString':
            line_geojson['features'].append(published_feature)
            print(f"Added new LineString feature with certificateId: {cert_id} to line collection")
        # Add other types to the original collection
        elif ('geometry' in feature and
              feature['geometry'].get('type') and
              'coordinates' in feature['geometry']):
            original_geojson['features'].append(published_feature)
            print(f"Added new feature with certificateId: {cert_id} to original collection")
        else:
            print(f"Skipped adding new feature with certificateId: {cert_id} - incomplete geometry")

    return original_geojson, line_geojson


def main():
    input_file = "data/usatf_calibration_courses.tsv"
    canada_input_file = "data/acroad_calibration_courses.tsv"
    additional_data_file = "data/additional_data.geojson"
    output_file = "data/calibration_courses.geojson"
    line_output_file = "data/calibration_course_lines.geojson"

    if not Path(input_file).exists():
        print(f"Error: Input file '{input_file}' not found.")
        return

    geojson_data = tsv_to_geojson(input_file, default_country="US")
    us_count = len(geojson_data["features"])
    print(f"Loaded {us_count} US features from '{input_file}'.")

    # Merge in Athletics Canada calibration courses (separate file so the US
    # Google Sheet pull can overwrite usatf_calibration_courses.tsv independently).
    if Path(canada_input_file).exists():
        ca_geojson = tsv_to_geojson(canada_input_file, default_country="CA")
        geojson_data["features"].extend(ca_geojson["features"])
        geojson_data["features"].sort(key=lambda x: x["properties"]["certificateId"])
        print(f"Loaded {len(ca_geojson['features'])} Canadian features from "
              f"'{canada_input_file}'.")
    else:
        print(f"Note: Canadian data file '{canada_input_file}' not found. "
              f"Continuing without it.")

    if len(geojson_data["features"]) == 0:
        print(f"Error: No valid features found in '{input_file}'.")
        exit(1)

    # Patch with additional data if available
    if Path(additional_data_file).exists():
        print(f"Patching with additional data from '{additional_data_file}'...")
        geojson_data, line_geojson_data = patch_geojson_with_additional_data(geojson_data, additional_data_file)

        # Write the line data to a separate file
        with open(line_output_file, 'w', encoding='utf-8') as f:
            json.dump(line_geojson_data, f, indent=2)
        print(f"LineString geometries written to {line_output_file}")
        print(f"Wrote {len(line_geojson_data['features'])} LineString features.")

        print(f"Patching complete.")
    else:
        print(f"Note: Additional data file '{additional_data_file}' not found. Continuing without patching.")

    with open(output_file, 'w', encoding='utf-8') as f:
        json.dump(geojson_data, f, indent=2)

    print(f"Conversion complete. Point GeoJSON written to {output_file}")
    print(f"Converted {len(geojson_data['features'])} point features.")

    # So we can display last update time on the webpage
    timestamp = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')

    data = {
        'last_updated': timestamp
    }

    with open(os.path.join('data', 'last_updated.json'), 'w') as f:
        json.dump(data, f, indent=2)


if __name__ == "__main__":
    main()
