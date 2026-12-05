#!/usr/bin/env bash
# Probe NOAA chart WMS layer sets (temporary).
B="https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/NOAAChartDisplay/MapServer/exts/MaritimeChartService/WMSServer?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=false"
echo "### NOAA chart WMS probe"
for L in 0,1,2,3,4,5,6,7 0,1,2,3,4,5,6,7,8,9,10,11,12 12; do
  for BB in -10566000,3405000,-10556000,3415000 -10600000,3380000,-10500000,3480000; do
    curl -s -m 30 -o /tmp/t -w "%{http_code} %{content_type} %{size_download}B" "$B&LAYERS=$L&BBOX=$BB"; echo "  layers=$L bbox=$BB"
  done
done
