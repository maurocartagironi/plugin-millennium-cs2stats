# CS2 Profile Stats

Plugin de [Millennium](https://steambrew.app/) que muestra las estadísticas de Counter-Strike 2 en los perfiles de Steam, dentro del cliente.

En la columna derecha de cualquier perfil agrega un bloque con:

- **Premier**: rating actual con el color de su rango (como en CS2), partidas, porcentaje de victorias y, más chico, el máximo registrado entre las partidas que tiene Leetify. Los datos salen de la API pública de Leetify.
- **FACEIT**: ícono oficial del nivel, ELO, partidas, K/D, porcentaje de victorias y, más chico, el nivel máximo registrado en Leetify. Los datos salen de la Data API oficial de FACEIT. FACEIT no publica el ELO máximo, así que solo se muestra el nivel.

Cada tarjeta enlaza al perfil del jugador en Leetify (View on Leetify) o en FACEIT.

## Ajustes

En Millennium → Plugins → CS2 Profile Stats:

- **Mostrar Premier** y **Mostrar FACEIT**: cada sección se puede ocultar por separado.
- **API keys de FACEIT y Leetify** (opcionales): el plugin ya trae keys incluidas y funciona sin configurar nada. Si querés usar tu propio límite de consultas, podés cargar las tuyas: FACEIT en [developers.faceit.com](https://developers.faceit.com) (App Studio → API keys) y Leetify en [leetify.com/app/developer](https://leetify.com/app/developer). Si cargás una, tiene prioridad sobre la incluida.
- **Probar API keys**: verifica que las keys funcionen.
- **Imágenes de rango de Premier** (opcional): si querés ver el fondo real del rating de tu propio CS2 en vez del diseño simple del plugin, exportalo de los archivos del juego a una carpeta. El juego usa un único fondo gris que se pinta con el color de cada tramo (de gris a dorado), y el plugin hace lo mismo. Por defecto se busca en `Steam/millennium/cs2-ranks`. El plugin no incluye imágenes de Valve: solo lee las que exportaste de tu instalación.

### Cómo exportar las imágenes de tu CS2

1. Descargá [Source 2 Viewer](https://valveresourceformat.github.io/), una herramienta gratuita y de código abierto para ver archivos de juegos de Source 2.
2. Abrí con ella `pak01_dir.vpk`, que está en `Steam/steamapps/common/Counter-Strike Global Offensive/game/csgo/`.
3. Buscá `panorama/images/icons/ui/premier_rating_bg_large.vsvg_c` y exportalo como SVG. Si querés también la insignia de "sin rating", exportá `premier_rating_bg_large_none.vsvg_c`.
4. Guardalos en la carpeta como `premier_rating_bg_large.svg` y `premier_rating_bg_large_none.svg` y tocá **Aplicar** en los ajustes.

## Compilar desde el código

```bash
bun install
bun run build
```

`starlight` detecta la instalación de Millennium y deja el plugin instalado.

## Datos y privacidad

- El plugin solo consulta la API pública de Leetify y la Data API de FACEIT, con el SteamID del perfil que estás viendo.
- Las API keys propias se guardan en la configuración local de Millennium y solo se envían a su propio servicio.
- Las keys incluidas en el plugin son compartidas por todos los usuarios, así que el límite de consultas también se comparte. Si alguna deja de funcionar, se reemplaza en una actualización del plugin.
- Las respuestas se guardan en memoria durante 30 minutos para no repetir consultas.
- Los íconos de nivel de FACEIT se cargan desde el centro de ayuda oficial de FACEIT. El plugin no incluye copias de imágenes de terceros.

## Limitaciones

- Valve no publica el rating de Premier. La API pública de Leetify solo devuelve datos de jugadores registrados en Leetify; para el resto, el bloque avisa que el jugador no está registrado. Para que aparezca el tuyo, entrá a leetify.com con tu cuenta de Steam.
- El uso de los datos de Leetify sigue sus [pautas para desarrolladores](https://leetify.com/blog/leetify-api-developer-guidelines): crédito "Data Provided by Leetify", enlace "View on Leetify" y caché temporal (30 minutos, el máximo permitido es 8 horas).

## Desarrollo con IA

Este plugin se desarrolló con la ayuda de Claude (Anthropic).

## Créditos

Counter-Strike 2 y Premier son marcas de Valve Corporation. FACEIT, sus íconos de nivel y Leetify son marcas de sus respectivos dueños. Este proyecto no está afiliado a ninguno de ellos.

## Licencia

[MIT](LICENSE)
