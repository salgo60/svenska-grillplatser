#!/usr/bin/env python3
"""
generate_osm_changes.py - Genererar en osmchange (.osc) fil för OSM-uppdateringar.

Identifierar tre typer av ändringar:
  A. OSM-objekt med ref:grillplatser.nu men saknar wikidata-tagg
     → hämta QID från Wikidata (via P11693-matchning)
  B. OSM-objekt som Wikidata pekar på (P11693) men saknar ref:grillplatser.nu
     → hämta ref från Wikidata referenceURL
  C. OSM-objekt som har ref:grillplatser.nu + matchbar Wikidata men saknar wikidata-tagg
     (täcks av A)

Kräver granskning i JOSM innan upload!
Ladda .osc-filen i JOSM: Arkiv → Öppna, sedan granska och ladda upp.
"""

import json
import urllib.request
import urllib.parse
import urllib.error
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
SPARQL_ENDPOINT = "https://query.wikidata.org/sparql"
CHANGESET_COMMENT = "Lägg till wikidata/ref:grillplatser.nu-taggar för svenska grillplatser (batch via check_osm_cross.py)"
CHANGESET_SOURCE = "Wikidata, grillplatser.nu"

# Hämta OSM-objekt som antingen har ref:grillplatser.nu ELLER matchar OSM-ID från Wikidata
OVERPASS_QUERY_REFS = """
[out:json][timeout:120];
(
  node["ref:grillplatser.nu"];
  way["ref:grillplatser.nu"];
  relation["ref:grillplatser.nu"];
);
out meta;
"""

SPARQL_QUERY = """
SELECT
  ?item
  ?itemLabel
  (SAMPLE(?osmID) AS ?osm)
  (SAMPLE(?referenceURL) AS ?grillplatserURL)
WHERE {
  ?item wdt:P1343 wd:Q120778083 .
  OPTIONAL { ?item wdt:P11693 ?osmID . }
  OPTIONAL {
    ?item p:P1343 ?statement .
    ?statement prov:wasDerivedFrom ?reference .
    ?reference pr:P854 ?referenceURL .
    FILTER(CONTAINS(STR(?referenceURL), "grillplatser.nu"))
  }
  SERVICE wikibase:label {
    bd:serviceParam wikibase:language "sv,en,mul" .
  }
}
GROUP BY ?item ?itemLabel
ORDER BY ?itemLabel
"""


def fetch_overpass(query, retries=3):
    import time
    for attempt in range(retries):
        try:
            req = urllib.request.Request(
                OVERPASS_URL,
                data=query.encode("utf-8"),
                headers={"User-Agent": "svenska-grillplatser-osm-changes/1.0 (github.com/salgo60/svenska-grillplatser)"},
            )
            with urllib.request.urlopen(req, timeout=180) as resp:
                return json.loads(resp.read())
        except Exception as e:
            if attempt < retries - 1:
                wait = 10 * (attempt + 1)
                print(f"  Overpass fel ({e}), försöker igen om {wait}s...", flush=True)
                time.sleep(wait)
            else:
                raise


def fetch_sparql(query):
    params = urllib.parse.urlencode({"query": query, "format": "json"})
    url = f"{SPARQL_ENDPOINT}?{params}"
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "svenska-grillplatser-osm-changes/1.0 (github.com/salgo60/svenska-grillplatser)"},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read())


def fetch_osm_objects_by_ids(node_ids):
    """Hämta OSM-noder med meta via Overpass givet en lista med node-IDs."""
    if not node_ids:
        return []
    ids_str = ",".join(node_ids)
    query = f"[out:json][timeout:120];\nnode(id:{ids_str});\nout meta;\n"
    data = fetch_overpass(query)
    return data["elements"]


def ref_from_url(url):
    """Extrahera ref-slug från grillplatser.nu-URL."""
    # https://grillplatser.nu/Grillplats/Visa/Aborrparken → Aborrparken
    parts = url.rstrip("/").split("/")
    return parts[-1] if parts else ""


def make_osc(changes):
    """
    changes: lista av dict med:
      {osm_type, osm_id, version, lat, lon, existing_tags, add_tags}
    Returnerar osmchange XML-sträng.
    """
    root = ET.Element("osmChange", version="0.6", generator="generate_osm_changes.py")
    modify = ET.SubElement(root, "modify")

    for c in changes:
        attrs = {
            "id": str(c["osm_id"]),
            "version": str(c["version"]),
            "changeset": "-1",  # JOSM ersätter detta
        }
        if c["osm_type"] == "node" and c.get("lat") is not None:
            attrs["lat"] = str(c["lat"])
            attrs["lon"] = str(c["lon"])

        el = ET.SubElement(modify, c["osm_type"], **attrs)

        # Befintliga taggar + nya
        all_tags = dict(c["existing_tags"])
        all_tags.update(c["add_tags"])
        for k, v in all_tags.items():
            ET.SubElement(el, "tag", k=k, v=v)

    ET.indent(root, space="  ")
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + ET.tostring(root, encoding="unicode")


def main():
    # 1. Hämta OSM-objekt med ref:grillplatser.nu (inkl. version + koordinater)
    print("Hämtar OSM-objekt med ref:grillplatser.nu (inkl. meta)...", flush=True)
    osm_data = fetch_overpass(OVERPASS_QUERY_REFS)
    osm_elements = osm_data["elements"]
    print(f"  {len(osm_elements)} objekt hittade", flush=True)

    # Index: ref → element, osm_id → element
    osm_by_ref = {}
    osm_by_id = {}
    for el in osm_elements:
        tags = el.get("tags", {})
        ref = tags.get("ref:grillplatser.nu", "")
        if ref:
            osm_by_ref[ref] = el
        osm_by_id[str(el["id"])] = el

    # 2. Hämta Wikidata
    print("Hämtar Wikidata SPARQL...", flush=True)
    wd_data = fetch_sparql(SPARQL_QUERY)
    wd_bindings = wd_data["results"]["bindings"]
    print(f"  {len(wd_bindings)} Wikidata-poster", flush=True)

    wd_by_qid = {}
    wd_by_osm_id = {}
    for b in wd_bindings:
        qid = b["item"]["value"].split("/")[-1]
        osm_id = b.get("osm", {}).get("value", "")
        label = b.get("itemLabel", {}).get("value", "")
        gp_url = b.get("grillplatserURL", {}).get("value", "")
        ref = ref_from_url(gp_url) if gp_url else ""
        entry = {"qid": qid, "osm_id": osm_id, "label": label, "gp_url": gp_url, "ref": ref}
        wd_by_qid[qid] = entry
        if osm_id:
            wd_by_osm_id[osm_id] = entry

    # 3. Hitta OSM-objekt som Wikidata pekar på MEN som inte redan är i osm_by_ref
    missing_osm_ids = [
        osm_id for osm_id in wd_by_osm_id
        if osm_id not in osm_by_id
    ]
    if missing_osm_ids:
        print(f"Hämtar {len(missing_osm_ids)} OSM-noder som Wikidata pekar på men saknar ref:grillplatser.nu...", flush=True)
        extra = fetch_osm_objects_by_ids(missing_osm_ids)
        for el in extra:
            osm_by_id[str(el["id"])] = el
        print(f"  {len(extra)} objekt hämtade", flush=True)

    # 4. Korsreferens → identifiera ändringar
    changes = []
    report = []

    # A: OSM med ref:grillplatser.nu men saknar wikidata-tagg
    for ref, el in osm_by_ref.items():
        tags = el.get("tags", {})
        if "wikidata" in tags:
            continue
        # Hitta QID via ref-matchning
        wd = next((v for v in wd_by_qid.values() if v["ref"] == ref), None)
        if not wd:
            # Försök via OSM-id
            wd = wd_by_osm_id.get(str(el["id"]))
        if wd:
            changes.append({
                "osm_type": el["type"],
                "osm_id": el["id"],
                "version": el.get("version", 1),
                "lat": el.get("lat"),
                "lon": el.get("lon"),
                "existing_tags": tags,
                "add_tags": {"wikidata": wd["qid"]},
                "reason": f"A: Lägg till wikidata={wd['qid']} ({wd['label']})",
            })
            report.append(f"A  {el['type']}/{el['id']}  ref={ref}  → wikidata={wd['qid']}")
        else:
            report.append(f"?  {el['type']}/{el['id']}  ref={ref}  → Ingen matchande Wikidata-post hittad")

    # B: Wikidata pekar på OSM (P11693) men OSM saknar ref:grillplatser.nu
    for osm_id, wd in wd_by_osm_id.items():
        el = osm_by_id.get(osm_id)
        if not el:
            report.append(f"!  node/{osm_id}  → Hittades ej i Overpass (way/relation?)")
            continue
        tags = el.get("tags", {})
        add = {}
        if "ref:grillplatser.nu" not in tags and wd["ref"]:
            add["ref:grillplatser.nu"] = wd["ref"]
        if "wikidata" not in tags:
            add["wikidata"] = wd["qid"]
        if add:
            # Undvik dubletter med case A
            already = any(c["osm_id"] == el["id"] for c in changes)
            if already:
                # Komplettera befintlig ändring
                for c in changes:
                    if c["osm_id"] == el["id"]:
                        c["add_tags"].update(add)
                        c["reason"] += f" + {list(add.keys())}"
            else:
                changes.append({
                    "osm_type": el["type"],
                    "osm_id": el["id"],
                    "version": el.get("version", 1),
                    "lat": el.get("lat"),
                    "lon": el.get("lon"),
                    "existing_tags": tags,
                    "add_tags": add,
                    "reason": f"B: {list(add.keys())} för {wd['label']} ({wd['qid']})",
                })
                keys = ", ".join(f"{k}={v}" for k, v in add.items())
                report.append(f"B  {el['type']}/{el['id']}  → {keys}")

    # 5. Skriv rapport
    print(f"\n{'='*60}")
    print(f"Ändringar att göra: {len(changes)}")
    print(f"{'='*60}")
    for line in report:
        print(" ", line)

    if not changes:
        print("\nInga ändringar behövs!")
        return

    # 6. Generera .osc
    osc_content = make_osc(changes)
    osc_file = "grillplatser_changes.osc"
    with open(osc_file, "w", encoding="utf-8") as f:
        f.write(osc_content)

    # 7. Generera HTML-rapport
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    with open("osm_changes_report.html", "w", encoding="utf-8") as f:
        f.write(f"""<!DOCTYPE html>
<html lang="sv"><head><meta charset="UTF-8">
<title>OSM-ändringar – Svenska Grillplatser</title>
<style>
body{{font-family:sans-serif;margin:2rem;color:#222}}
h1{{margin-bottom:0.2rem}}
.meta{{color:#555;font-size:0.9rem;margin-bottom:1.5rem}}
table{{border-collapse:collapse;width:100%;font-size:0.85rem}}
th{{background:#343a40;color:#fff;padding:0.45rem 0.6rem;text-align:left}}
td{{padding:0.35rem 0.6rem;border-bottom:1px solid #dee2e6;vertical-align:top}}
.typeA{{background:#fff9e6}} .typeB{{background:#e6f0ff}} .typeX{{background:#fff0f0}}
a{{color:#0056b3}}
code{{background:#f4f4f4;padding:0.1rem 0.3rem;border-radius:3px}}
</style></head><body>
<h1>OSM-ändringar – Svenska Grillplatser</h1>
<p class="meta">Genererad: <strong>{generated_at}</strong> &nbsp;|&nbsp;
<a href="https://github.com/salgo60/svenska-grillplatser/issues/4">Issue #4 på GitHub</a> &nbsp;|&nbsp;
Ladda <a href="grillplatser_changes.osc"><code>grillplatser_changes.osc</code></a> i JOSM för granskning</p>
<p><strong>{len(changes)} objekt</strong> föreslås ändras:</p>
<table><thead><tr>
<th>Typ</th><th>OSM-objekt</th><th>Lägg till tagg(ar)</th><th>Anledning</th>
</tr></thead><tbody>
""")
        for c in changes:
            osm_link = f'<a href="https://www.openstreetmap.org/{c["osm_type"]}/{c["osm_id"]}" target="_blank">{c["osm_type"]}/{c["osm_id"]}</a>'
            tags_str = "<br>".join(f'<code>{k}={v}</code>' for k, v in c["add_tags"].items())
            row_class = "typeA" if c["reason"].startswith("A") else "typeB"
            f.write(f'<tr class="{row_class}"><td>{"A" if c["reason"].startswith("A") else "B"}</td>'
                    f'<td>{osm_link}</td><td>{tags_str}</td><td>{c["reason"]}</td></tr>\n')
        f.write("</tbody></table></body></html>\n")

    print(f"\n✅ {osc_file} ({len(changes)} ändringar)")
    print(f"✅ osm_changes_report.html")
    print(f"\nNästa steg:")
    print(f"  1. Öppna JOSM")
    print(f"  2. Arkiv → Öppna → {osc_file}")
    print(f"  3. Granska varje ändring noggrant")
    print(f"  4. Ladda upp med lämplig changeset-kommentar:")
    print(f'     "{CHANGESET_COMMENT}"')


if __name__ == "__main__":
    main()
