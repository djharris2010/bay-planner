# Projected water temp: error by lead (backtest)

Method error only: measured air stands in for the NWS forecast. Error = projected minus measured daily mean water, F. Cold months Nov-Mar 2023-26 + Nov-Dec 2026.

| Lead (days) | damp 0 MAE / bias / p90 / % off 3F+ | damp 0.1 MAE / bias / p90 / % off 3F+ | damp 0.2 MAE / bias / p90 / % off 3F+ | damp 0.3 MAE / bias / p90 / % off 3F+ | damp 0.4 MAE / bias / p90 / % off 3F+ | damp 0.5 MAE / bias / p90 / % off 3F+ |
|---|---|---|---|---|---|---|
| 1 | 2.69 / -0.87 / 5.6 / 33% (n 5317) | 2.46 / -0.87 / 5.1 / 29% (n 5317) | 2.32 / -0.87 / 4.8 / 28% (n 5317) | 2.28 / -0.87 / 4.6 / 27% (n 5317) | 2.31 / -0.88 / 4.7 / 29% (n 5317) | 2.42 / -0.88 / 5 / 31% (n 5317) |
| 2 | 3.75 / -0.87 / 8 / 48% (n 5308) | 3.38 / -0.88 / 7.3 / 44% (n 5308) | 3.13 / -0.88 / 6.6 / 41% (n 5308) | 3.02 / -0.88 / 6.2 / 41% (n 5308) | 3.03 / -0.88 / 6.2 / 42% (n 5308) | 3.15 / -0.87 / 6.5 / 44% (n 5308) |
| 3 | 4.44 / -0.87 / 9.5 / 57% (n 5303) | 4 / -0.87 / 8.5 / 52% (n 5303) | 3.68 / -0.87 / 7.8 / 50% (n 5303) | 3.48 / -0.87 / 7.2 / 48% (n 5303) | 3.42 / -0.87 / 7 / 48% (n 5303) | 3.48 / -0.87 / 7.1 / 49% (n 5303) |
| 4 | 4.97 / -0.85 / 10.3 / 62% (n 5301) | 4.49 / -0.85 / 9.4 / 58% (n 5301) | 4.11 / -0.86 / 8.5 / 55% (n 5301) | 3.84 / -0.85 / 7.9 / 53% (n 5301) | 3.71 / -0.85 / 7.5 / 52% (n 5301) | 3.7 / -0.85 / 7.6 / 51% (n 5301) |
| 5 | 5.37 / -0.83 / 11.2 / 65% (n 5298) | 4.85 / -0.84 / 10.1 / 61% (n 5298) | 4.41 / -0.84 / 9.3 / 57% (n 5298) | 4.09 / -0.84 / 8.5 / 55% (n 5298) | 3.89 / -0.85 / 8 / 53% (n 5298) | 3.83 / -0.85 / 8 / 53% (n 5298) |
| 6 | 5.71 / -0.79 / 12.1 / 66% (n 5294) | 5.15 / -0.81 / 11.1 / 63% (n 5294) | 4.67 / -0.81 / 10.1 / 60% (n 5294) | 4.3 / -0.82 / 9.3 / 56% (n 5294) | 4.06 / -0.83 / 8.6 / 54% (n 5294) | 3.94 / -0.84 / 8.3 / 53% (n 5294) |

## Per gauge, damp 0.3 (live setting), MAE by lead 1-6

| Gauge | water h | air h | L1 | L2 | L3 | L4 | L5 | L6 |
|---|---|---|---|---|---|---|---|---|
| Port Arthur | 11809 | 11810 | 1.58 | 2.39 | 2.83 | 3.1 | 3.34 | 3.57 |
| Morgans Point | 10965 | 11796 | 1.29 | 1.86 | 2.15 | 2.41 | 2.64 | 2.88 |
| Texas Point | 11806 | 11806 | 1.57 | 2.23 | 2.61 | 2.86 | 3.1 | 3.33 |
| Rollover Pass | 11573 | 11818 | 3.71 | 4.63 | 5.12 | 5.42 | 5.66 | 5.99 |
| Eagle Point | 11715 | 10893 | 2.08 | 2.92 | 3.46 | 3.83 | 4.08 | 4.27 |
| Galveston RR Bridge | 11693 | 11693 | 2.24 | 3.13 | 3.72 | 4.14 | 4.41 | 4.6 |
| San Luis Pass | 11804 | 11804 | 1.73 | 2.22 | 2.52 | 2.79 | 2.97 | 3.1 |
| Seadrift | 11373 | 11683 | 2.55 | 3.36 | 3.89 | 4.33 | 4.55 | 4.77 |
| Matagorda City | 11739 | 11810 | 2.72 | 3.45 | 3.89 | 4.29 | 4.59 | 4.75 |
| Port Lavaca | 11474 | 11807 | 2.68 | 3.42 | 4.06 | 4.54 | 4.79 | 5.01 |
| Port O'Connor | 11769 | 10892 | 2.58 | 3.16 | 3.55 | 3.94 | 4.14 | 4.32 |
| Aransas Wildlife Refuge | 8909 | 11782 | 2.71 | 3.56 | 4.14 | 4.67 | 5 | 5.29 |

Misses of 6 F or more at damp 0.3: 5382

## TWDB coastal stations not retired, in box

- ARA_3 Corpus Christi Bayou Aransas Bay Field Study September 29 - October 2, 1995 (TWDB, temporary) Aransas Bay last 1995-10-02 00:07:00+00:00
- ARA_4 GIWW nr Cove Harbour Aransas Bay Field Study September 29 - October 2, 1995 (TWDB, temporary) null last 1995-10-02 00:48:00+00:00
- ARA_5A Copano Causeway (North) Aransas Bay Field Study September 29 - October 2, 1995 (TWDB, temporary) Aransas Bay last 1995-10-02 17:00:00+00:00
- ARA_5B Copano Causeway (North Center) Aransas Bay Field Study September 29 - October 2, 1995 (TWDB, temporary) Aransas Bay last 1995-10-02 16:00:00+00:00
- ARA_5C Copano Causeway (South Center) Aransas Bay Field Study September 29 - October 2, 1995 (TWDB, temporary) Aransas Bay last 1995-10-02 16:00:00+00:00
- ARA_5D Copano Causeway (South) Aransas Bay Field Study September 29 - October 2, 1995 (TWDB, temporary) Aransas Bay last 1995-10-01 13:00:00+00:00
- ARA_6 GIWW nr Bludworth Island Aransas Bay Field Study September 29 - October 2, 1995 (TWDB, temporary) null last 1995-10-02 11:55:02+00:00
- ARA_7 Cedar Dugout Aransas Bay Field Study September 29 - October 2, 1995 (TWDB, temporary) Mesquite Bay last 1995-10-02 11:05:02+00:00
- ARA_8 St Charles Bay Aransas Bay Field Study September 29 - October 2, 1995 (TWDB, temporary) Aransas Bay last 1995-10-02 14:00:00+00:00
- ARA_D1 Upper Copano Bay Aransas Bay Field Study September 29 - October 2, 1995 (TWDB, temporary) Copano Bay last 1995-10-14 00:12:04+00:00
- ARA_D2 Copano Causeway Aransas Bay Field Study September 29 - October 2, 1995 (TWDB, temporary) Copano Bay last 1995-10-13 22:12:21+00:00
- ARA_D3 Mesquite Bay (Malfunctioned) Aransas Bay Field Study September 29 - October 2, 1995 (TWDB, temporary) Mesquite Bay last 1995-09-22 10:03:46+00:00
- ARA_D4 mid Aransas Bay Aransas Bay Field Study September 29 - October 2, 1995 (TWDB, temporary) Aransas Bay last 1995-10-17 22:14:17+00:00
- BLB Black Bayou, Sabine Lake  (TWDB, temporary) null last 2000-10-05 18:00:00+00:00
- BOLI Houston Ship Channel, @Pelican Is  (TWDB, active) Galveston Bay last 2026-07-14 10:45:00+00:00
- BZ1U Brazos at State Highway 35 in East Columbia (TWDB, temporary) null last 2010-03-11 22:00:08+00:00
- BZ2L Brazos at Dow Pump Station in Brazoria, lower water level (TWDB, temporary) null last 2010-03-11 21:30:08+00:00
- BZ2U Brazos at Dow Pump Station in Brazoria, upper water level (TWDB, temporary) null last 2010-02-18 12:45:08+00:00
- BZ3L Brazos at FM 2004 in Lake Jackson, lower water level (TWDB, temporary) null last 2010-02-26 16:00:08+00:00
- BZ3U Brazos at FM 2004 in Lake Jackson, upper water level (TWDB, temporary) null last 2010-04-07 03:30:08+00:00
- BZ5L Brazos at State Highway 36 in Freeport, downstream of bridge, lower water level ** (TWDB, temporary) Brazos River last 2010-02-04 11:15:08+00:00
- BZ5U Brazos at State Highway 36 in Freeport, downstream of bridge, upper water level ** (TWDB, temporary) Brazos River last 2010-03-05 13:45:08+00:00
- BZ6U Brazos at confluence of GIWW, at USGS station (TWDB, temporary) Brazos River last 2010-04-08 20:15:08+00:00
- CHKN Chicken Foot Reef, southwestern corner of SA Bay (TPWD, historical) San Antonio Bay last 2022-04-25 14:47:00+00:00
- COX USGS 08164828 Cox Bay site COX nr Point Comfort, TX (TWDB, active) Lavaca Bay last 2026-08-20 14:00:00+00:00
- DELT Guadalupe Delta (TWDB, active) San Antonio Bay last 2023-06-18 18:30:00+00:00
- EEMAT East Matagorda Bay east end oppostation Brown Cedar Cut (TWDB, temporary) East Matagorda Bay last 2001-08-16 17:00:00+00:00
- EMATC East Matagorday Bay at Shellfish marker C (TWDB, temporary) East Matagorda Bay last 1999-07-05 22:00:00+00:00
- EMATH East Matagorday Bay in Matagorda Harbor middepth (TWDB, temporary) null last 2001-08-16 19:00:00+00:00
- EMATT East Matagorda Bay at an old tide gage station (TWDB, temporary) East Matagorda Bay last 1993-12-23 10:30:00+00:00
- EMB East Matagorda Bay (TWDB, active) East Matagorda Bay last 2026-10-28 18:30:00+00:00
- FISH Fishers Reef @ Shellfish Marker FF (TWDB, active) Trinity Bay last 2026-10-22 14:30:00+00:00
- fouling_experiment AKA DELT - fouling experimental station to organize data for algorithm tests (TWDB, temporary) San Antonio Bay last 2022-06-01 18:13:00+00:00
- GEA-B San Antonio Bay Station A bottom (near sediment) (TWDB, temporary) San Antonio Bay last 2019-03-28 16:21:00+00:00
- GEA-S San Antonio Bay Station A Surface (near surface of water) (TWDB, temporary) San Antonio Bay last 2018-07-18 15:10:01+00:00
- GEB-B Montagna San Antonio Bay B Bottom (HRI, temporary) San Antonio Bay last 2018-06-07 16:16:00+00:00
- GEB-S Montagna San Antonio Bay B Surface (HRI, temporary) San Antonio Bay last 2017-09-25 14:30:08+00:00
- HANN Hanna's reef @ Shellfish Marker I (TWDB, temporary) Galveston Bay last 2010-08-20 15:38:00+00:00
- ICFR GIWW east of Brazos in Freeport (Roberts Dock) Approx. Loc. From Google Earth (TWDB, temporary) null last 2009-09-18 21:30:08+00:00
- JD Tidal segment in Jackson Ditch, a constructed canal connecting Onion Bayou to ICW. (TWT, active) null last 2025-12-16 14:31:00+00:00
- JDM1 Intersection of Johnson Lake and Keith Lake (TWDB, temporary) null last 2006-12-12 15:26:00+00:00
- JDM2 Channel between Johnson Lake and Salt Lake (TWDB, temporary) Shell Lake last 2007-04-10 18:05:00+00:00
- JDM3 Salt Lake  (TWDB, temporary) Salt lake last 2007-04-10 17:07:00+00:00
- JDM4 Lower Ten Mile Cut (TWDB, temporary) null last 2007-04-16 15:52:00+00:00
- MADN Eastern tributary; collaborative study with TNC, TWT, and TWDB (TWDB, temporary) null last 2023-03-23 17:15:00+00:00
- MADNW Western tributary; collaborative study with TNC, TWT, and TWDB (TWDB, temporary) null last 2023-03-23 17:00:08+00:00
- MADS South of eastern and western tributaries; collaborative study with TNC, TWT, and TWDB (TWDB, temporary) Mad Island Lake last 2023-03-23 17:15:00+00:00
- MADSW Mouth of semi-enclosed northern reach of Mad Island Lake; collaborative study with TNC, TWT, and TWDB (TWDB, temporary) Mad Island Lake last 2023-03-23 16:45:08+00:00
- MATM USGS 08162695 Matagorda Bay Site MATA nr Palacios, TX (TWDB, active) Matagorda Bay last 2026-01-02 23:30:00+00:00
- MCF1 Upper Ten Mile Cut (TWDB, temporary) Sabine Lake Area last 2007-04-11 15:30:00+00:00
- MCF2 Lower Five Mile Cut (TWDB, temporary) null last 2007-04-11 16:39:00+00:00
- MES Mesquite Bay near channel jog   (TWDB, temporary) Mesquite Bay last 1999-10-25 20:00:00+00:00
- NSAB-A NSAB A Station (TWDB, intensive_survey) San Antonio Bay last 2022-01-13 19:00:00+00:00
- NSAB-D San Antonio Bay - AKA Montagna GA B station (TWDB, intensive_survey) San Antonio Bay last 2022-01-13 18:00:00+00:00
- NSAB-F North San Antonio Bay F station (TWDB, intensive_survey) San Antonio Bay last 2022-01-12 21:00:00+00:00
- NSAB-G North San Antonio Bay (TWDB, intensive_survey) San Antonio Bay last 2022-01-13 21:00:00+00:00
- NSAB-J North San Antonio Bay - Hynes Bay near Townsend Bayou.  
	WMM-2020 2.96° E  ± 0.35°  changing by  0.11° W per year (TWDB, intensive_survey) null last 2022-01-13 16:00:00+00:00
- NSAB-K AKA Montagna GA-A   2.92° E  ± 0.35°  changing by  0.11° W per year (TWDB, intensive_survey) San Antonio Bay last 2022-01-12 22:00:00+00:00
- NSAB-L AKA DELT station (TWDB, intensive_survey) San Antonio Bay last 2022-01-13 16:45:00+00:00
- NSAB-N North San Antonio Bay - mouth of Guadalupe River (TWDB, intensive_survey) null last 2022-01-13 17:00:00+00:00
- NSAB-O San Antiono Bay mouth of tributary of Guadalupe River (TWDB, intensive_survey) Mission Lake last 2022-01-13 18:00:00+00:00
- OBB Tidal segment of Onion Bayou immediately south of saltwater barrier. (TWT, active) null last 2025-12-16 14:50:00+00:00
- OBF Tidal segment of Onion Bayou at fork where stream diverges westward converging with Oyster Bayou and eastward converging with Jackson Ditch.  (TWT, active) null last 2025-12-16 15:00:00+00:00
- OBW Tidal segment of Onion Bayou in western branch (1.1 miles from fork). (TWT, active) null last 2025-12-16 15:11:00+00:00
- OLDR Trinity River Delta at I10 Bridge   (TWDB, active) null last 2026-11-10 14:00:00+00:00
- REEF3 Tiltmeter temporary station used by TPWD (TPWD, temporary) Galveston Bay last 2018-07-05 23:51:00+00:00
- REEF4 tiltmeter temporary station from TPWD (TPWD, temporary) Galveston Bay last 2018-06-27 18:51:00+00:00
- SAB1 Upper Sabine Lake at S-N Canal Range Lima Rear Light, replaced USAB after Hurricane Rita (TWDB, active) Sabine Lake last 2026-11-05 14:45:00+00:00
- SAB2 Lower Sabine Lake south of Hwy 82 on Range Marker C (TWDB, active) Sabine Pass last 2026-11-05 13:45:00+00:00
- SB1S San Bernard Wetland, east of oil field Road, SOIL (TWDB, temporary) null last 2013-01-29 19:00:08+00:00
- SB1W San Bernard Wetland, east of oil field Road, WATER (TWDB, temporary) null last 2013-09-11 20:25:00+00:00
- SB2S San Bernard Wetland, east of oil field Road, SOIL (TWDB, temporary) null last 2012-08-28 16:17:00+00:00
- SB2W San Bernard Wetland, east of oil field Road, WATER (TWDB, temporary) null last 2013-09-12 18:01:00+00:00
- SB3S San Bernard Wetland, west of oil field Road, SOIL (TWDB, temporary) null last 2012-08-28 16:08:00+00:00
- SB3W San Bernard Wetland, west of oil field Road, WATER (TWDB, temporary) null last 2013-09-12 17:55:00+00:00
- SB5S San Bernard Wetland, south of oil field Road, SOIL (APPROX FROM GOOGLE MAPS) (TWDB, temporary) null last 2012-08-28 15:18:00+00:00
- SB5W San Bernard Wetland, south of oil field Road, WATER (TWDB, temporary) null last 2014-01-21 20:30:08+00:00
- SB6W San Bernard Wetland, west of oil field Road, WATER (TWDB, temporary) null last 2013-09-12 18:11:00+00:00
- SSAB-A South San Antonio Bay near Espiritu Santu (TWDB, intensive_survey) San Antonio Bay last 2022-01-13 17:00:00+00:00
- SSAB-C South San Antonio Bay (TWDB, intensive_survey) San Antonio Bay last 2022-01-13 19:00:00+00:00
- SURF Old Brazos Estuary Site Surf nr Freeport, TX - for data access please see the USGS webpage: <a href=https://waterdata.usgs.gov/monitoring-location/08079200>08079200</a>
 (TWDB, active) Quintana Channel last 2026-11-24 16:45:00+00:00
- TAMUG-EAST Station in East Galveston placed to support Post Hurricane Harvey research via NSF Rapid Grant (TAMU, temporary) East Bay last 2019-01-24 16:00:08+00:00
- TAMUG-WEST Station in East Galveston placed to support Post Hurricane Harvey research via NSF Rapid Grant (TAMU, temporary) West Bay last 2019-01-24 21:15:08+00:00
- TPAL Tres Palacios Bay (TWDB, active) Tres Palacios Bay last 2026-10-28 16:30:00+00:00
- TRIN Trinity Bay NW Double Bayou Channel  (TWDB, active) Trinity Bay last 2026-10-22 15:15:00+00:00
- WESTB USGS 08077910 West Bay site WBAY nr Galveston, TX (TWDB, active) West Bay last 2026-08-22 21:00:00+00:00