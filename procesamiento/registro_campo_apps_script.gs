/**
 * Registro de reportes de campo en una hoja de Google (para campo.html)
 *
 * Cómo instalarlo (una sola vez, 5 minutos):
 *  1. Crea una hoja de cálculo nueva en Google Drive llamada "Reportes de campo · encharcamientos".
 *  2. Menú Extensiones → Apps Script. Borra lo que aparece y pega este archivo completo. Guarda.
 *  3. Botón Implementar → Nueva implementación → tipo "Aplicación web".
 *     Ejecutar como: "Yo". Quién tiene acceso: "Cualquier usuario". Implementar y autorizar.
 *  4. Copia la URL que termina en /exec y pégala en js/campo_config.js como endpoint.
 * Cada reporte enviado desde campo.html agrega una fila a la hoja.
 */
const COLUMNAS = ['recibido', 'fecha', 'tipo', 'zona', 'zona_nombre', 'alcaldia', 'lat', 'lon', 'gps', 'limpias', 'azolvadas',
                  'sin_tapa', 'accion', 'tirante_cm', 'afectacion', 'comentario', 'cuadrilla'];

function doPost(e) {
  const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  if (hoja.getLastRow() === 0) hoja.appendRow(COLUMNAS);
  const r = JSON.parse(e.postData.contents);
  r.recibido = new Date();
  hoja.appendRow(COLUMNAS.map(c => (r[c] === undefined ? '' : r[c])));
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}
