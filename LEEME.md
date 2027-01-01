# Marea Evolution · náutica 1.0 (en pruebas)

Versión de trabajo. **No está publicada**: solo funciona en este ordenador. La versión publicable sigue intacta en `app-pub`.

## Probarla
Doble clic en `probar.bat`. No cierres la ventana negra mientras la uses.
- App: http://localhost:8010/
- Panel: http://localhost:8010/panel/ · la clave está en `datos-locales\clave-panel.txt` (se crea sola).

Tus marcas de la app publicada no aparecen aquí, porque cada dirección guarda las suyas. Para traerlas: en la publicada, Marcas › copia de seguridad; aquí, Marcas › recuperar copia.

## Qué hay en cada carpeta
- `web/` la app. `motor.js` son los cálculos; `app.js`, las pantallas; `config.json`, actividades, límites, normas y umbrales (se cambia desde el panel).
- `panel/` el panel de administración.
- `servidor.py` servidor local: avisos oficiales, recuentos anónimos y panel. Solo atiende a este ordenador.
- `herramientas/` guiones que preparan datos: `lugares.py` (playas y calidad del agua), `agua.py` (satélite), `calibra_abrigo.py` (ajuste de la ola con MeteoGalicia).
- `pruebas/` http://localhost:8010/pruebas/ y `prueba_servidor.py`.
- `datos-locales/` lo que recoge el servidor. No se sube a ningún sitio.

## Qué datos salen del móvil
- Sin permiso, ninguno de la persona. Las consultas de tiempo usan puntos fijos de una malla, nunca el sitio de la marca.
- «Enviar uso anónimo» (apagado): recuentos de actividad, pantalla, capa y zona.
- «Aportar el resultado» (apagado): mes, zona, condiciones y resultado.
- «Compartirlo sin decir dónde» (se marca en cada salida): día, franja, zona, visibilidad, medusas y basura. Solo se ve si lo apruebas en el panel.

## Lo que no está comprobado
- Los límites de cada actividad y nivel son nuestros. Debe revisarlos alguien que practique cada deporte.
- «Riesgo de agua removida» es una regla nuestra sin contrastar.
- La ola en un punto resguardado se ajustó con cinco días de diciembre de 2026 (71 puntos de MeteoGalicia). Error medio: 0,11 sobre 1.
- La corriente viene de un modelo de varios kilómetros: dentro de las rías orienta poco.

## Antes de publicarla
1. Servidor con https para avisos y panel, con copias de seguridad y doble verificación.
2. Plan de pago de Open-Meteo si se cobra o lleva anuncios. FishBase y parte de los avistamientos tampoco permiten uso comercial; lo de MeteoSIX hay que confirmarlo.
3. Política de privacidad y evaluación de impacto.
4. Revisar las normas marcadas como pendientes en el panel.
5. Avisos con la app cerrada: necesitan el servidor definitivo.
