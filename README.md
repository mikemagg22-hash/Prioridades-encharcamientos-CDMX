# Prioridades ante encharcamientos · CDMX

[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.25740098.svg)](https://doi.org/10.5281/zenodo.25740098) [![ORCID](https://img.shields.io/badge/ORCID-0009--0001--2959--7440-A6CE39?logo=orcid&logoColor=white)](https://orcid.org/0009-0001-2959-7440)

Herramienta de apoyo para priorizar la limpieza de coladeras, el desazolve y la vigilancia en temporada de lluvias en la Ciudad de México. Es un proyecto aparte, derivado de [«¿Dónde se encharca la CDMX?»](https://mikemagg22-hash.github.io/Proyecto-final-inundacion-cdmx/) (proyecto final de Web Mapping, MIIGAiK · IPN ESIA Ticomán).

**Autor:** Miguel Ángel González García ([ORCID 0009-0001-2959-7440](https://orcid.org/0009-0001-2959-7440)) · Ingeniería Topográfica y Fotogramétrica, IPN ESIA Unidad Ticomán.

## Cómo citar

> González García, M. Á. (2026). *Prioridades ante encharcamientos · CDMX* (versión 2.1) [software y datos]. Zenodo. https://doi.org/10.5281/zenodo.25740098

GitHub también ofrece la cita lista en el botón «Cite this repository» (archivo `CITATION.cff`).

## Uso de inteligencia artificial

En el desarrollo del código, el procesamiento de datos y la redacción de la documentación se usó el asistente de inteligencia artificial Claude (Anthropic) como apoyo. El planteamiento, las decisiones metodológicas, la revisión de resultados y la responsabilidad del contenido son del autor.

## Licencia

Código: licencia MIT. Resultados, mapas, textos y documentos: CC BY 4.0. Ambas permiten usar y adaptar el trabajo **siempre que se dé crédito al autor**. Detalle en `LICENSE` y `LICENSE-contenido.md`.

## Qué hace

| Pestaña | Para qué sirve |
| --- | --- |
| **Resumen** | Cuánta área de susceptibilidad Alta o Muy alta hay en la ciudad o en cada alcaldía, y qué queda dentro: personas, viviendas, escuelas, hospitales, mercados, estaciones de transporte y pasos a desnivel. |
| **Zonas críticas** | 116 grupos de celdas Alta y Muy alta que se tocan, de hasta ~1 km² (lo que una cuadrilla recorre en una jornada), con nombre por colonias, personas, estaciones, desniveles, reportes y una prioridad de 0 a 100. |
| **Avenidas a vigilar** | 365 vialidades primarias (RNC 2025) con los km que cruzan celdas Alta o Muy alta, tramos deprimidos, pasos a desnivel y las zonas críticas que atraviesan. Buscador y descarga en CSV. |
| **Celdas** | Las celdas de 200 m a revisar primero, con colonia de referencia, AGEB, coordenadas y exposición. Se ordena por índice, por impacto (índice × personas) o por reportes previos, y se descarga en CSV. |
| **Lluvia de hoy** | Cruza el pronóstico de lluvia de Open-Meteo por alcaldía (hoy, mañana, pasado mañana) con el índice y marca las celdas a vigilar; muestra la lluvia hora por hora y la hora pico en cada alcaldía. Incluye un simulador para demostrarlo en época de secas. |
| **Fichas y descargas** | Ficha imprimible de una página por alcaldía (`ficha.html?a=Iztacalco`) y datos para SIG: GeoPackage, Shapefile, CSV y GeoJSON en EPSG:6369. |

## Modelo v2 (dic 2026)

`procesamiento/00_modelo_v2.py` reentrena el modelo con tres cambios:

1. **Hundimiento continuo** (cm/año, Atlas de Riesgos, suavizado) en lugar de dentro/fuera.
2. **Probabilidad calibrada**: regresión isotónica sobre las predicciones fuera de muestra de la validación espacial; cada celda trae la probabilidad de al menos un reporte en una temporada de lluvias (Brier 0.044 frente a 0.047 de asignar a todas la prevalencia).
3. **Sesgo de reporte**: un índice sólo por terreno (población, densidad de calles y distancia a vialidad fijadas en su mediana; Warton et al., 2013). Frente a los reportes acierta menos (AUC 0.63), lo esperable porque los reportes mismos están sesgados; por eso no reemplaza al índice principal, sino que marca 568 celdas **posiblemente subreportadas**.

Métricas con validación espacial: v1 AUC 0.743 · PR-AUC 0.132; v2 AUC 0.745 · PR-AUC 0.132. Orden de las celdas casi igual (Spearman 0.96).

## Modelo físico: cuánta lluvia aguanta cada zona (dic 2026)

`procesamiento/06_modelo_fisico.py` calcula, para cada celda de 200 m, la lluvia en una hora que deja 10 y 30 cm de agua en su parte baja, y el agua que dejaría una tormenta de 40 mm en una hora:

1. Escurrimiento con el Número de Curva del SCS: `Q = (P − 0.2S)² / (P + 0.8S)`, `S = 25400/CN − 254`.
2. Drenaje combinado (aguas negras y lluvia en el mismo tubo): capacidad de una atarjea de 30 cm por Manning (6.2 mm/h sirviendo 2.5 ha), menos el gasto de aguas negras. El diámetro sale de la red secundaria publicada por SACMEX: por longitud, 76.8 % es de 30 cm, 14.0 % de 38 cm y 7.7 % de 45 cm. La primera versión suponía 45 cm (18.4 mm/h); el cambio baja la lluvia umbral mediana de 57.7 a 39.8 mm en una hora, pero casi no cambia el orden de las zonas (AUC 0.614 en ambos casos).
3. Lo que no entra al drenaje llena las partes bajas del terreno (paraboloide con la profundidad de depresión del MDE más 15 cm de guarnición).
4. Lluvia umbral despejando P de la ecuación del Número de Curva (fórmula cerrada).

Validación con los reportes 2016–2018 en bloques de 3 km que no se usaron para calibrar: AUC 0.61, parecido al índice sólo por terreno del modelo v2 (0.63). El orden entre zonas sí sale de los datos; el **nivel** de los umbrales (los mm) depende de la capacidad supuesta del drenaje y no se puede calibrar sin saber cuánto llovió en cada reporte. Con los registros horarios de los pluviógrafos de SEGIAGUA y la hora de cada reporte se calibra directamente. Los umbrales suponen coladeras y tubos limpios: con azolve basta menos lluvia.

En el sitio: «Lluvia que la encharca» en las ventanas de celdas y zonas, la gráfica «¿Cuánta lluvia aguanta cada zona?», la lista «¿Qué zonas se encharcarían?» en Lluvia de hoy (con la hora más lluviosa del pronóstico) y la ficha de campo. El aviso diario también avisa cuántas zonas llegarían a 10 cm.

## Aviso diario automático

`.github/workflows/alerta_diaria.yml` corre `procesamiento/alerta_diaria.py` todos los días a las 6:07 y 14:07 (CDMX): consulta el pronóstico de Open-Meteo, elige zonas a vigilar y publica `data/alerta_hoy.json` (aviso en el sitio) y `data/alertas.xml` (RSS). Para recibirlo por Telegram: crea un bot con @BotFather, agrégalo a un grupo y guarda `TELEGRAM_TOKEN` y `TELEGRAM_CHAT_ID` en Settings → Secrets and variables → Actions.

## Ficha de campo por zona y comparación con el Atlas

`zona.html?z=N`: hoja tamaño carta por zona crítica con mapa a escala, datos, vialidades, estaciones, lista de revisión de coladeras y código QR al reporte de campo de esa zona.

`comparar.html`: cortina deslizable entre el peligro por inundación del Atlas de Riesgos (por AGEB) y las prioridades de esta herramienta. El Atlas marca el 62 % del área urbana con peligro alto o muy alto; esta herramienta enfoca el 10 %, y el 79 % de ese 10 % coincide con el Atlas (`procesamiento/05_comparacion_atlas.py`).

## Reporte de campo

`campo.html`: formulario para el celular (ubicación GPS, zona, estado de coladeras o tirante del encharcamiento). Se envía por WhatsApp, se guarda en el teléfono o, si se configura, a una hoja de Google con `procesamiento/registro_campo_apps_script.gs` (instrucciones dentro del archivo) y la URL en `js/campo_config.js`.

## Demostración con datos simulados

`demo.html` muestra, con **datos inventados** y marcados como tales, qué haría la herramienta con los datos oficiales que se pedirían a SEGIAGUA (reportes del Operativo Tlaloque 2019–2026, inventario de coladeras, pluviómetros, cárcamos) y a la SGIRPC (puntos críticos). Los datos se generan con `procesamiento/03_datos_simulados.py` (semilla fija) y están en `data/demo/`. Ningún registro de esa carpeta es real.

## Cómo se calcula

`procesamiento/01_prioridades.py` (Python, geopandas):

1. Toma las celdas con su índice de susceptibilidad y la confianza del modelo.
2. Reparte por área los indicadores por AGEB del Atlas de Riesgos (población, viviendas, escuelas, hospitales, mercados, población con discapacidad, vulnerabilidad social).
3. Ubica las estaciones de Metro, Metrobús, Tren Ligero, Trolebús, Cablebús y Suburbano (GTFS de la CDMX) y los pasos a desnivel dentro de cada celda.
4. Asigna la colonia del reporte histórico más cercano (máximo 800 m).
5. Calcula el impacto = índice × log(1 + población), en escala de 0 a 100.
6. Exporta las capas del sitio y las descargas.

`procesamiento/02_zonas_y_avenidas.py`:

1. Une las celdas Alta y Muy alta que se tocan (también en diagonal); los grupos grandes se parten con k-medias en zonas de ~25 celdas (1 km²). Quedan como zona crítica los grupos de 3 celdas o más.
2. Prioridad de zona = suma del impacto de sus celdas, en escala 0–100.
3. Corta las vialidades primarias de la Red Nacional de Caminos 2025 (INEGI) con las celdas Alta y Muy alta y suma km por vialidad.

Para volver a calcular, desde la carpeta del proyecto: `python procesamiento/00_modelo_v2.py`, `06_modelo_fisico.py`, `01_prioridades.py`, `02_zonas_y_avenidas.py`, `03_datos_simulados.py`, `04_graficos.py`, `05_comparacion_atlas.py`, `07_validacion_sacmex.py`, `08_coladeras_sin_tapa.py` y `09_ageb_zonas.py`, en ese orden.

## Validación con datos abiertos de SACMEX (dic 2026)

`procesamiento/07_validacion_sacmex.py` descarga del servidor de mapas público de SACMEX (`sacmex-open`) los reportes de encharcamiento 2024–2026, la red secundaria de drenaje y las zonas de encharcamiento que publica SACMEX, y guarda el resultado en `data/validacion_sacmex.json`.

- **Reportes 2024–2026, que no se usaron para hacer el modelo**: 348 puntos publicados, casi todos de Iztapalapa y de junio; 296 caen en celdas de Iztapalapa de la malla. AUC del índice: 0.753 (2024), 0.739 (2025), 0.696 (2026); 0.706 los tres años juntos. El 25 % del área de Iztapalapa con índice más alto concentró el 59.8 % de esos reportes. En celdas sin ningún reporte previo (2016–2018 ni 2022–2023) el AUC fue 0.645.
- **Red secundaria de drenaje** (299,534 tramos, 59.9 % con diámetro): de aquí sale la atarjea de 30 cm del modelo físico. El diámetro de cada celda no ayuda a predecir dónde se reporta (AUC 0.463): los tubos más grandes están donde ya había problemas.
- **Capas de zonas de SACMEX** frente a los reportes 2022–2023 (Datos Abiertos CDMX): zonas potenciales de encharcamiento AUC 0.516; zonas inundadas detectadas en junio de 2025 y 2026, 0.481 y 0.486; encharcamientos Sentinel de junio de 2025, 0.500. El índice de esta herramienta, con los mismos reportes, 0.712. Las capas de satélite casi no coinciden con los reportes ciudadanos; falta saber cómo se hicieron antes de usarlas para validar.

AUC: área bajo la curva ROC; 0.5 equivale al azar y 1 a un acierto perfecto.

### AGEB de cada zona

`procesamiento/09_ageb_zonas.py` cruza cada zona crítica con las AGEB del Atlas de Riesgos y guarda las claves CVEGEO que tocan la zona en al menos 2,500 m², con las personas estimadas dentro de la zona y la parte de cada AGEB que queda dentro. Las zonas abarcan de 1 a 26 AGEB (mediana 6; 792 AGEB distintas en total). Aparecen en la ficha de campo de cada zona, en la ficha por alcaldía, en la ventana de cada zona y en `data/descargas/ageb_por_zona.csv`.

### Coladeras sin tapa

`procesamiento/08_coladeras_sin_tapa.py` descarga del mismo servidor los incidentes «Coladera sin tapa» atendidos por SACMEX (2,407, de 2022 a 2024) y los reportes ciudadanos de coladeras (507), y los guarda en `data/coladeras_sin_tapa.geojson`. En el sitio aparecen como capa «Coladeras sin tapa (SACMEX)», en la ventana de cada zona y en la ficha de campo (conteo y puntos en el mapa). 485 caen dentro de las zonas críticas; las zonas con más son la 7 (34), la 6 (31) y la 11 (26).

No entran al índice: las celdas con una coladera sin tapa reportada tuvieron reporte de encharcamiento 2022–2023 casi el doble de veces (17.1 % frente a 9.1 %), pero agregarlas casi no mejora la predicción (AUC 0.711 a 0.713 en validación por bloques), probablemente porque ambos reportes vienen de las mismas colonias. Su valor es de seguridad: con la calle inundada una coladera abierta no se ve.

## Advertencias

- El índice ordena celdas de menor a mayor susceptibilidad; **no es una probabilidad**.
- La exposición por AGEB es una estimación por área, no un conteo exacto.
- El modo «Lluvia de hoy» es una ayuda para planear cuadrillas, **no una alerta oficial**. Los avisos los emite la SGIRPC y el pronóstico oficial es del SMN. Los umbrales (5, 20 y 40 mm en 24 h) son una propuesta para calibrar con los registros del Operativo Tlaloque.
- El modelo no incluye el estado de coladeras ni la basura; con esos datos la lista mejoraría. La red de drenaje sólo entra en el modelo físico, como diámetro típico de 30 cm.

## Fuentes

- Índice de susceptibilidad: proyecto «¿Dónde se encharca la CDMX?» (Random Forest, 16 variables, validación espacial por bloques).
- Indicadores por AGEB, encharcamientos 2016–2018 y alcaldías: Atlas de Riesgos de la Ciudad de México.
- Estaciones: GTFS de transporte de la CDMX (copia en el repositorio público galigaribaldi/apimetro).
- Pasos a desnivel: OpenStreetMap (cobertura parcial).
- Vialidades primarias: Red Nacional de Caminos 2025, INEGI (extracto de la CDMX en `fuentes/vias_rnc_cdmx.csv`).
- Pronóstico: Open-Meteo (consulta en vivo desde el navegador).
- Reportes de encharcamiento 2022–2023: Datos Abiertos CDMX (SACMEX), copia en `fuentes/reportes_sacmex_2022_2023.csv`.
- Reportes 2024–2026, red secundaria de drenaje, zonas de encharcamiento y coladeras sin tapa: servidor de mapas público de SACMEX/SEGIAGUA (`https://charcos.sacmex.cdmx.gob.mx/geoserver/sacmex-open/wfs`).

Elaboró: Miguel Ángel González García · Ingeniería Topográfica y Fotogramétrica, IPN ESIA Ticomán · 2026.
