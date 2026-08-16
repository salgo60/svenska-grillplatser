#!/usr/bin/env python3
"""
check_osm_cross.py - Korsreferens mellan OSM (ref:grillplatser.nu) och Wikidata (P11693).

Strategi (2 bulk-anrop, inga rate-limit-problem):
  1. Overpass: hämtar ALLA OSM-objekt med ref:grillplatser.nu + deras wikidata-tagg
  2. Wikidata SPARQL: hämtar ALLA grillplatser med OSM-ID (P11693) + referenceURL

Genererar osm_cross.html med tre kontroller per rad:
  A. OSM har ref:grillplatser.nu  (alltid sant om objektet är med)
  B. OSM har wikidata-tagg → pekar på rätt QID?
  C. Wikidata P11693 → pekar på detta OSM-id?
"""

import json
import urllib.request
import urllib.parse
from datetime import datetime, timezone
import html

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
SPARQL_ENDPOINT = "https://query.wikidata.org/sparql"
ISSUE_URL = "https://github.com/salgo60/svenska-grillplatser/issues/3"

OVERPASS_QUERY = """
[out:json][timeout:120];
(
  node["ref:grillplatser.nu"];
  way["ref:grillplatser.nu"];
  relation["ref:grillplatser.nu"];
);
out tags;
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
                headers={"User-Agent": "svenska-grillplatser-osm-cross/1.0 (github.com/salgo60/svenska-grillplatser)"},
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
        headers={"User-Agent": "svenska-grillplatser-osm-cross/1.0 (github.com/salgo60/svenska-grillplatser)"},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read())


def osm_url(osm_type, osm_id):
    return f"https://www.openstreetmap.org/{osm_type}/{osm_id}"


def wikidata_url(qid):
    return f"https://www.wikidata.org/wiki/{qid}"


def grillplatser_url_from_ref(ref):
    return f"https://grillplatser.nu/Grillplats/Visa/{ref}"


def generate_html(rows, generated_at, stats):
    lines = []
    lines.append("<!DOCTYPE html>")
    lines.append('<html lang="sv">')
    lines.append("<head>")
    lines.append('<meta charset="UTF-8">')
    lines.append('<meta name="viewport" content="width=device-width, initial-scale=1">')
    lines.append("<title>OSM ↔ Wikidata korsreferens – Svenska Grillplatser</title>")
    lines.append("""<style>
body { font-family: sans-serif; margin: 2rem; color: #222; }
h1 { margin-bottom: 0.2rem; }
.meta { color: #555; font-size: 0.9rem; margin-bottom: 1.5rem; }
.summary { margin-bottom: 1.2rem; }
.badge { display: inline-block; padding: 0.2rem 0.6rem; border-radius: 4px; font-weight: bold; margin-right: 0.4rem; font-size:0.85rem; }
.badge-ok    { background:#d4edda; color:#155724; }
.badge-warn  { background:#fff3cd; color:#856404; }
.badge-bad   { background:#f8d7da; color:#721c24; }
table { border-collapse: collapse; width: 100%; font-size: 0.85rem; }
th { background:#343a40; color:#fff; padding:0.45rem 0.6rem; text-align:left; white-space:nowrap; }
td { padding:0.35rem 0.6rem; vertical-align:top; border-bottom:1px solid #dee2e6; }
tr.ok   { background:#f0fff4; }
tr.warn { background:#fffde7; }
tr.bad  { background:#fff0f0; }
.ok-cell  { color:#155724; font-weight:bold; }
.warn-cell { color:#856404; font-weight:bold; }
.bad-cell { color:#721c24; font-weight:bold; }
a { color:#0056b3; }
.osm-type { font-size:0.75rem; color:#666; }
</style>""")
    lines.append("</head><body>")
    lines.append("<h1>OSM ↔ Wikidata korsreferens – Svenska Grillplatser</h1>")
    lines.append(f'<p class="meta">Genererad: <strong>{html.escape(generated_at)}</strong> &nbsp;|&nbsp; '
                 f'<a href="{html.escape(ISSUE_URL)}">Issue #2 på GitHub</a></p>')

    lines.append('<div class="summary">')
    lines.append(f'<strong>OSM-objekt med <code>ref:grillplatser.nu</code>:</strong> {stats["osm_total"]}<br>')
    lines.append(f'<strong>Wikidata-poster med P11693 (OSM-ID):</strong> {stats["wd_with_osm"]}<br><br>')
    lines.append(f'<span class="badge badge-ok">✅ OSM→Wikidata OK: {stats["osm_wd_ok"]}</span>')
    lines.append(f'<span class="badge badge-bad">❌ OSM saknar wikidata-tagg: {stats["osm_no_wd"]}</span>')
    lines.append(f'<span class="badge badge-warn">⚠️ OSM wikidata-tagg fel QID: {stats["osm_wd_wrong"]}</span>')
    lines.append(f'<span class="badge badge-ok">✅ Wikidata→OSM OK: {stats["wd_osm_ok"]}</span>')
    lines.append(f'<span class="badge badge-bad">❌ Wikidata saknar P11693: {stats["wd_no_osm"]}</span>')
    lines.append('</div>')

    lines.append("<table><thead><tr>")
    lines.append("<th>#</th>")
    lines.append("<th>OSM-objekt (ref)</th>")
    lines.append("<th>grillplatser.nu</th>")
    lines.append("<th>OSM→Wikidata<br><small>(wikidata-tagg)</small></th>")
    lines.append("<th>Wikidata-post</th>")
    lines.append("<th>Wikidata→OSM<br><small>(P11693)</small></th>")
    lines.append("</tr></thead><tbody>")

    for i, r in enumerate(rows, 1):
        # Bestäm radfärg utifrån värsta fel
        if r["osm_wd_status"] == "bad" or r["wd_osm_status"] == "bad":
            row_class = "bad"
        elif r["osm_wd_status"] == "warn" or r["wd_osm_status"] == "warn":
            row_class = "warn"
        else:
            row_class = "ok"

        # OSM-länk
        osm_link = (f'<a href="{html.escape(osm_url(r["osm_type"], r["osm_id"]))}" target="_blank">'
                    f'{html.escape(r["ref"])}</a>'
                    f'<br><span class="osm-type">{html.escape(r["osm_type"])}/{r["osm_id"]}</span>')

        # grillplatser.nu-länk
        gp_href = grillplatser_url_from_ref(r["ref"])
        gp_link = f'<a href="{html.escape(gp_href)}" target="_blank">{html.escape(r["ref"])}</a>'

        # OSM→Wikidata-cell
        if r["osm_wd_status"] == "ok":
            wd_tag_cell = (f'<span class="ok-cell">✅ {html.escape(r["osm_wikidata_tag"])}</span>'
                           f'<br><a href="{html.escape(wikidata_url(r["osm_wikidata_tag"]))}" target="_blank">Wikidata</a>')
        elif r["osm_wd_status"] == "warn":
            wd_tag_cell = (f'<span class="warn-cell">⚠️ {html.escape(r["osm_wikidata_tag"])}</span>'
                           f'<br><small>Pekar på annat QID</small>')
        else:
            wd_tag_cell = '<span class="bad-cell">❌ Saknas</span>'

        # Wikidata-post
        if r["qid"]:
            label = r["wd_label"] or r["qid"]
            wd_cell = f'<a href="{html.escape(wikidata_url(r["qid"]))}" target="_blank">{html.escape(label)}</a>'
        else:
            wd_cell = "<em>Ej matchad</em>"

        # Wikidata→OSM-cell
        if r["wd_osm_status"] == "ok":
            wd_osm_cell = f'<span class="ok-cell">✅ P11693={r["osm_id"]}</span>'
        elif r["wd_osm_status"] == "warn":
            wd_osm_cell = (f'<span class="warn-cell">⚠️ P11693={html.escape(str(r["wd_osm_id"]))}</span>'
                           f'<br><small>Pekar på annat OSM-id</small>')
        else:
            wd_osm_cell = '<span class="bad-cell">❌ Saknar P11693</span>'

        lines.append(
            f'<tr class="{row_class}">'
            f"<td>{i}</td>"
            f"<td>{osm_link}</td>"
            f"<td>{gp_link}</td>"
            f"<td>{wd_tag_cell}</td>"
            f"<td>{wd_cell}</td>"
            f"<td>{wd_osm_cell}</td>"
            f"</tr>"
        )

    lines.append("</tbody></table></body></html>")
    return "\n".join(lines)


def main():
    # 1. Bulk-hämta från Overpass
    print("Hämtar OSM-data från Overpass...", flush=True)
    osm_data = fetch_overpass(OVERPASS_QUERY)
    osm_elements = osm_data["elements"]
    print(f"  {len(osm_elements)} OSM-objekt med ref:grillplatser.nu", flush=True)

    # Bygg OSM-uppslagsverk: ref → {id, type, wikidata-tagg}
    osm_by_ref = {}
    osm_by_id = {}
    for el in osm_elements:
        tags = el.get("tags", {})
        ref = tags.get("ref:grillplatser.nu", "")
        wikidata_tag = tags.get("wikidata", "")
        entry = {
            "osm_id": str(el["id"]),
            "osm_type": el["type"],
            "ref": ref,
            "osm_wikidata_tag": wikidata_tag,
            "tags": tags,
        }
        if ref:
            osm_by_ref[ref] = entry
        osm_by_id[str(el["id"])] = entry

    # 2. Bulk-hämta från Wikidata SPARQL
    print("Hämtar Wikidata SPARQL...", flush=True)
    wd_data = fetch_sparql(SPARQL_QUERY)
    wd_bindings = wd_data["results"]["bindings"]
    print(f"  {len(wd_bindings)} Wikidata-poster", flush=True)

    # Bygg Wikidata-uppslagsverk: QID → {osm_id, label, grillplatser_url}
    wd_by_qid = {}
    wd_by_osm_id = {}
    for b in wd_bindings:
        qid = b["item"]["value"].split("/")[-1]
        osm_id = b.get("osm", {}).get("value", "")
        label = b.get("itemLabel", {}).get("value", "")
        gp_url = b.get("grillplatserURL", {}).get("value", "")
        entry = {"qid": qid, "osm_id": osm_id, "label": label, "gp_url": gp_url}
        wd_by_qid[qid] = entry
        if osm_id:
            wd_by_osm_id[osm_id] = entry

    # 3. Korsreferens
    rows = []
    for ref, osm in sorted(osm_by_ref.items()):
        osm_id = osm["osm_id"]
        osm_wd_tag = osm["osm_wikidata_tag"]

        # Hitta Wikidata-post via wikidata-tagg eller OSM-id
        wd = wd_by_qid.get(osm_wd_tag) or wd_by_osm_id.get(osm_id)
        qid = wd["qid"] if wd else None

        # A: OSM→Wikidata (wikidata-tagg)
        if not osm_wd_tag:
            osm_wd_status = "bad"
        elif qid and osm_wd_tag == qid:
            osm_wd_status = "ok"
        else:
            osm_wd_status = "warn"

        # B: Wikidata→OSM (P11693)
        wd_osm_id = wd["osm_id"] if wd else None
        if not wd:
            wd_osm_status = "bad"
        elif wd_osm_id == osm_id:
            wd_osm_status = "ok"
        elif wd_osm_id:
            wd_osm_status = "warn"
        else:
            wd_osm_status = "bad"

        rows.append({
            "osm_id": osm_id,
            "osm_type": osm["osm_type"],
            "ref": ref,
            "osm_wikidata_tag": osm_wd_tag,
            "osm_wd_status": osm_wd_status,
            "qid": qid,
            "wd_label": wd["label"] if wd else "",
            "wd_osm_id": wd_osm_id,
            "wd_osm_status": wd_osm_status,
        })

    # Statistik
    wd_with_osm = sum(1 for v in wd_by_qid.values() if v["osm_id"])
    stats = {
        "osm_total": len(osm_elements),
        "wd_with_osm": wd_with_osm,
        "osm_wd_ok":    sum(1 for r in rows if r["osm_wd_status"] == "ok"),
        "osm_no_wd":    sum(1 for r in rows if r["osm_wd_status"] == "bad"),
        "osm_wd_wrong": sum(1 for r in rows if r["osm_wd_status"] == "warn"),
        "wd_osm_ok":    sum(1 for r in rows if r["wd_osm_status"] == "ok"),
        "wd_no_osm":    sum(1 for r in rows if r["wd_osm_status"] == "bad"),
    }

    print(f"\nResultat:")
    print(f"  OSM→Wikidata OK:        {stats['osm_wd_ok']}")
    print(f"  OSM saknar wikidata-tagg: {stats['osm_no_wd']}")
    print(f"  OSM wikidata-tagg fel:  {stats['osm_wd_wrong']}")
    print(f"  Wikidata→OSM OK:        {stats['wd_osm_ok']}")
    print(f"  Wikidata saknar P11693: {stats['wd_no_osm']}")

    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    html_content = generate_html(rows, generated_at, stats)

    with open("osm_cross.html", "w", encoding="utf-8") as f:
        f.write(html_content)
    print(f"\n✅ Rapport sparad till osm_cross.html")


if __name__ == "__main__":
    main()
