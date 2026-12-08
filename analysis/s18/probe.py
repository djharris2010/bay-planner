"""Stage 1: find out where and how the public TPWD net data is served. Writes heads/metadata to out/probe/."""
import sys, os, requests, json
cache, out = sys.argv[1], sys.argv[2]
os.makedirs(f"{out}/probe", exist_ok=True)
H = {"User-Agent": "bay-planner-research/1.0"}
urls = {
 "erddap_773137_das": "https://erddap.bco-dmo.org/erddap/tabledap/bcodmo_dataset_773137.das",
 "erddap_828794_das": "https://erddap.bco-dmo.org/erddap/tabledap/bcodmo_dataset_828794.das",
 "erddap_search": "https://erddap.bco-dmo.org/erddap/search/index.csv?searchFor=TPWD&page=1&itemsPerPage=100",
 "erddap_773137_head": "https://erddap.bco-dmo.org/erddap/tabledap/bcodmo_dataset_773137.csv?&orderByLimit(%225%22)",
 "erddap_828794_head": "https://erddap.bco-dmo.org/erddap/tabledap/bcodmo_dataset_828794.csv?&orderByLimit(%225%22)",
 "bcodmo_828794_page": "https://www.bco-dmo.org/dataset/828794",
 "bcodmo_773137_page": "https://www.bco-dmo.org/dataset/773137",
 "bcodmo_828794_data": "https://www.bco-dmo.org/dataset/828794/data",
 "datadocs_828794": "https://datadocs.bco-dmo.org/dataset/828794",
 "gbif_matagorda": "https://api.gbif.org/v1/dataset/b84099fa-99ac-4e11-a8da-d09add544131",
 "gbif_matagorda_occ": "https://api.gbif.org/v1/occurrence/search?datasetKey=b84099fa-99ac-4e11-a8da-d09add544131&limit=3",
 "obis_sanantonio": "https://api.obis.org/v3/dataset/2ecb5b5d-bb72-4a69-955c-6477ec86522f",
 "obis_sanantonio_occ": "https://api.obis.org/v3/occurrence?datasetid=2ecb5b5d-bb72-4a69-955c-6477ec86522f&size=3&extensions=MeasurementOrFact",
 "gbif_search_tpwd": "https://api.gbif.org/v1/dataset/search?q=Texas%20Parks%20gill%20net&limit=20",
}
for k, u in urls.items():
    try:
        r = requests.get(u, headers=H, timeout=60)
        body = r.text
        print(k, r.status_code, len(body), r.headers.get("content-type"))
        with open(f"{out}/probe/{k}.txt", "w") as f:
            f.write(f"{r.status_code} {u}\n\n" + body[:60000])
    except Exception as e:
        print(k, "ERR", e)
