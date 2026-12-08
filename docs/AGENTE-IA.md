# Agente de redacción IA

Cada hora en punto, el agente:

1. Lee las fuentes: Listín Diario, Diario Libre, N Digital, De Último Minuto,
   Presidencia de la República, Policía Nacional y DNCD. Usa el RSS de cada
   sitio. Si un sitio no tiene RSS, lee su portada.
2. Junta las notas que hablan del mismo hecho y escoge el más importante que
   el periódico todavía no tiene. Da prioridad a política, gobierno, sucesos,
   justicia y a los hechos que salen en varios medios o en fuentes oficiales.
3. Lee el texto completo de hasta 3 fuentes de ese hecho y se lo pasa a Claude,
   que redacta una nota nueva al estilo VD: titular, resumen de 80 a 170
   caracteres, cuerpo en párrafos cortos, sección y provincia.
4. Revisa que la nota no repita frases de las fuentes. Si repite más del 4 %,
   la manda a reescribir.
5. Busca la imagen (ver abajo) y guarda la nota como **Borrador**, con el
   crédito de la foto y las fuentes citadas al final.
   **Nunca publica sola.**

## Imágenes

Cuando la noticia tiene figuras públicas, el agente arma una **portada con
el diseño VD, sin logo** (1280 × 720): fondo rojo oscuro con la foto del
hecho difuminada, una o dos personas recortadas (la segunda en blanco y
negro), la foto oficial del hecho en un círculo con borde blanco y el
crédito abajo a la izquierda. El diseño está en `app/lib/portada.ts`.

Si Cloudflare no puede quitar el fondo de una foto, la persona se funde con
el fondo por los bordes. Si la noticia no tiene personas, se usa la foto
oficial o la del lugar, sola.

**Hacer portada a mano:** en el editor de cada noticia hay un recuadro
«Hacer portada». El editor sube las fotos que él escoja (persona 1, persona
2 y la foto del círculo), escribe el crédito y el sistema arma la portada con
el mismo diseño. La portada queda puesta como foto principal.

Las fotos se buscan en este orden:

1. **Foto del hecho** (la del círculo de la portada, o la foto sola si no hay
   personas):
   - primero la **foto oficial** de la noticia: Presidencia, Policía, DNCD,
     Senado, Cámara, JCE, COE, Procuraduría y ministerios;
   - si no hay, **Google Imágenes**, con las palabras clave del titular más
     «República Dominicana». Primero busca fotos de las últimas 24 horas y, si
     no sale nada útil, sin límite de fecha. Prefiere las fotos de los medios
     de donde salió la noticia. La foto tiene que medir al menos 600 px de ancho.
2. **Foto de cada figura pública de la noticia**, aunque esté acusada o
   detenida:
   - **Google Imágenes** con su nombre completo entre comillas (y su nombre
     artístico, si tiene). Escoge retratos: al menos 500 px de alto, mejor
     verticales o cuadrados, y que el título o la página nombre a la persona;
   - si Google no da nada útil, o falta la clave de Google: su **Instagram**
     (API de Meta, cuenta verificada por nombre y con al menos 5,000
     seguidores), su **canal de YouTube** (al menos 10,000 suscriptores) o
     **Wikimedia Commons** (solo licencias libres).
3. **El lugar o la institución** (Wikimedia Commons) si faltan imágenes.
4. **Sin foto** si nada corresponde.

De Google nunca se toman fotos de bancos de imágenes o con marca de agua
(Shutterstock, Getty, iStock, Alamy, Dreamstime, 123RF, Depositphotos, Adobe
Stock), ni de Pinterest, Facebook, X/Twitter o TikTok, ni logos o escudos. El
agente descarga la foto para comprobar que es una imagen válida; si falla,
prueba la siguiente (máximo 6 intentos por foto).

Nunca se buscan fotos de particulares, víctimas ni menores. El crédito sale
debajo de la foto con el nombre del medio de donde viene cada una, sin
repetir, por ejemplo: "Fotos: Hoy; El Nacional; Diario Libre; El Día". Los
nombres de los medios dominicanos están en `MEDIA_NAMES`
(`app/lib/google-images.ts`).

**Revisa siempre la foto antes de publicar.** Las fotos de Google pertenecen
a sus medios: el agente da el crédito, pero el editor decide si la usa o
pone una propia.

En casos judiciales, el agente redacta con presunción de inocencia
("presuntamente", "según el Ministerio Público").

### Conectar Google Imágenes (Serper)

La API oficial de Google para buscar imágenes no acepta clientes nuevos y se
apaga el 1 de enero de 2027. Por eso el agente usa **Serper.dev**, que
devuelve los mismos resultados de Google Imágenes:

1. Entra en <https://serper.dev> y crea una cuenta (trae búsquedas gratis
   para empezar; después se compran créditos).
2. En el panel de Serper, copia tu **API Key**.
3. En Cloudflare: **Workers & Pages → vd-noticias → Settings → Variables and
   Secrets → Add**. Tipo **Secret**, nombre `SERPER_API_KEY`, y pega la clave.

Cada nota usa entre 1 y 4 búsquedas (la foto del hecho y una por persona).
Sin esta clave, el agente sigue con la foto oficial, Instagram, YouTube y
Wikimedia Commons.

### Conectar Instagram (respaldo para fotos de personas)

La API de Meta lee las publicaciones públicas de cuentas profesionales
(artistas, creadores, empresas). Se conecta desde la cuenta de Instagram de
VD, que tiene que ser profesional y estar enlazada a la página de Facebook:

1. En <https://developers.facebook.com>, crea una app de tipo "Empresa" y
   agrégale el producto "Instagram Graph API".
2. Genera un token de larga duración con los permisos `instagram_basic`,
   `pages_show_list` y `pages_read_engagement`.
3. Copia el ID de la cuenta de Instagram de VD.
4. En Cloudflare, agrega el secreto `INSTAGRAM_ACCESS_TOKEN` (el token) y la
   variable `INSTAGRAM_BUSINESS_ID` (el ID).

### Conectar YouTube (respaldo, gratis)

1. En <https://console.cloud.google.com>, activa "YouTube Data API v3" y crea
   una clave de API.
2. En Cloudflare, agrega el secreto `YOUTUBE_API_KEY`.

El panel **Agente IA** muestra si Google (Serper), Instagram y YouTube están
conectados. Instagram y YouTube son el respaldo de Google para las fotos de
personas; sin ninguno, el agente usa Wikimedia Commons.

Para agregar otra institución, añade una línea en `OFFICIAL_IMAGE_SOURCES`
(`app/lib/news-images.ts`).

## Último minuto

Además de la nota de cada hora, el agente revisa las fuentes **cada 10
minutos**. Si sale una noticia importante nueva, la redacta en ese momento y
la marca como «Último minuto». Cuenta como importante si ya la publican 2
medios o más, o si viene de Presidencia, Policía o DNCD, siempre que tenga
menos de 75 minutos.

Una noticia que solo publica un medio espera a la nota de la hora. Para no
llenar la redacción, el agente escribe como máximo 3 notas por hora en este
modo. El límite se cambia con la variable `NEWS_AGENT_MAX_PER_HOUR`.

Los borradores salen en **Sala de redacción → Noticias** con la etiqueta
«Agente IA». El editor revisa el texto, le pone una foto propia y publica.

## Activarlo

1. Crea una clave en <https://console.anthropic.com> (API Keys) y carga
   saldo en Billing.
2. En Cloudflare: **Workers & Pages → vd-noticias → Settings → Variables and
   Secrets → Add**. Tipo **Secret**, nombre `ANTHROPIC_API_KEY`, y pega la
   clave.
3. Une la rama a `main`. Cloudflare publica el cambio y activa el horario de
   cada hora (`triggers` en `wrangler.jsonc`).
4. En **Sala de redacción → Agente IA**, pulsa «Escribir una nota ahora» para
   probarlo sin esperar a la hora en punto.

## Ajustes opcionales (variables en Cloudflare)

- `NEWS_AGENT_ENABLED` = `false`: apaga el agente sin borrar nada.
- `NEWS_AGENT_MODEL`: modelo de Claude que se usa. Por defecto es
  `claude-sonnet-5-5`. Con `claude-haiku-5-5` cuesta menos, pero redacta peor.

## Cambiar las fuentes o el estilo

Todo está en `app/lib/news-agent.ts`:

- `NEWS_SOURCES`: la lista de medios. Agrega o quita una línea.
- `STYLE_GUIDE`: las reglas de redacción que sigue Claude.
- `PRIORITY_WORDS`: los temas que suben de prioridad.

En **Agente IA**, la tabla «Fuentes» muestra cuáles responden. Algunos sitios
del gobierno bloquean las visitas automáticas; si una fuente sale «No
responde», el agente sigue trabajando con las demás.
