#!/usr/bin/env bash
# Probe NOAA chart display endpoints (temporary).
W=https://gis.charttools.noaa.gov/arcgis/rest/services/MarineChart_Services/NOAACharts/MapServer/WMTS
echo "### NOAA chart probe"
curl -s -m 30 "$W/1.0.0/WMTSCapabilities.xml" -o /tmp/cap.xml -w "caps %{http_code} %{size_download}B\n"
grep -o '<ows:Identifier>[^<]*</ows:Identifier>' /tmp/cap.xml | head -8
grep -o 'template="[^"]*"' /tmp/cap.xml | head -4
grep -o '<Format>[^<]*</Format>' /tmp/cap.xml | head -3
for U in "$W/tile/1.0.0/MarineChart_Services_NOAACharts/default/GoogleMapsCompatible/12/1700/968.png" \
         "https://gis.charttools.noaa.gov/arcgis/rest/services/MarineChart_Services/NOAACharts/MapServer/tile/12/1700/968" \
         "https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/NOAAChartDisplay/MapServer/exts/MaritimeChartService/WMSServer?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=0,1,2,3,4,5,6,7&STYLES=&CRS=EPSG:3857&BBOX=-10566000,3405000,-10556000,3415000&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=false" \
         "https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/NOAAChartDisplay/MapServer/exts/MaritimeChartService/MapServer/export?bbox=-10566000,3405000,-10556000,3415000&bboxSR=3857&imageSR=3857&size=256,256&format=png&f=image"; do
  curl -s -m 30 -o /tmp/t -w "%{http_code} %{content_type} %{size_download}B  " -H "Referer: https://djharris2010.github.io/bay-planner/" "$U"; echo "${U:0:150}"
  file /tmp/t | cut -c1-120
done
curl -s -m 30 "https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/NOAAChartDisplay/MapServer/exts/MaritimeChartService/WMSServer?SERVICE=WMS&REQUEST=GetCapabilities" | grep -o '<Name>[^<]*</Name>' | head -15
