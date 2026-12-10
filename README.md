# CS2 Profile Stats

Plugin de [Millennium](https://steambrew.app/) que muestra las estadísticas de Counter-Strike 2 en los perfiles de Steam, dentro del cliente.

En la columna derecha de cualquier perfil agrega un bloque con:

- **Premier**: rating actual con el color de su rango (como en CS2), partidas y porcentaje de victorias. Los datos salen de la API pública de Leetify.
- **FACEIT**: ícono oficial del nivel, ELO, partidas, K/D y porcentaje de victorias. Los datos salen de la Data API oficial de FACEIT.

Cada tarjeta enlaza al perfil del jugador en Leetify (View on Leetify) o en FACEIT.

## Ajustes

En Millennium → Plugins → CS2 Profile Stats:

- **Mostrar Premier** y **Mostrar FACEIT**: cada sección se puede ocultar por separado.
- **API key de FACEIT** (necesaria para FACEIT, gratis): se crea en [developers.faceit.com](https://developers.faceit.com), en App Studio → API keys → Server side.
- **API key de Leetify** (necesaria para Premier, gratis): se crea en [leetify.com/app/developer](https://leetify.com/app/developer). La API pública de Leetify no funciona sin key.
- **Probar API keys**: verifica que las keys guardadas funcionen.

Sin keys, el plugin muestra en cada sección qué falta.

## Compilar desde el código

```bash
bun install
bun run build
```

`starlight` detecta la instalación de Millennium y deja el plugin instalado.

## Datos y privacidad

- El plugin solo consulta la API pública de Leetify y la Data API de FACEIT, con el SteamID del perfil que estás viendo.
- Las API keys se guardan en la configuración local de Millennium y solo se envían a su propio servicio.
- Las respuestas se guardan en memoria durante 10 minutos para no repetir consultas.
- Los íconos de nivel de FACEIT se cargan desde el centro de ayuda oficial de FACEIT. El plugin no incluye copias de imágenes de terceros.

## Limitaciones

- Valve no publica el rating de Premier. La API pública de Leetify solo devuelve datos de jugadores registrados en Leetify; para el resto, el bloque avisa que el jugador no está registrado. Para que aparezca el tuyo, entrá a leetify.com con tu cuenta de Steam.
- El uso de los datos de Leetify sigue sus [pautas para desarrolladores](https://leetify.com/blog/leetify-api-developer-guidelines): crédito "Data Provided by Leetify", enlace "View on Leetify" y caché temporal (10 minutos, el máximo permitido es 8 horas).

## Desarrollo con IA

Este plugin se desarrolló con la ayuda de Claude (Anthropic).

## Créditos

Counter-Strike 2 y Premier son marcas de Valve Corporation. FACEIT, sus íconos de nivel y Leetify son marcas de sus respectivos dueños. Este proyecto no está afiliado a ninguno de ellos.

## Licencia

[MIT](LICENSE)
