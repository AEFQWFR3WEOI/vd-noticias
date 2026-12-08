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

El agente busca la imagen en este orden y usa la primera que encuentre:

1. **Foto oficial de la misma noticia**: Presidencia, Policía, DNCD, Senado,
   Cámara de Diputados, JCE, COE, Procuraduría y ministerios (Interior y
   Policía, Salud, Educación, Obras Públicas, Defensa, Turismo, Hacienda,
   Relaciones Exteriores). Se usa sola y con el crédito de la institución.
2. **Fotos de uso libre de Wikimedia Commons** de las figuras públicas de la
   noticia. Si una persona no está, se busca el lugar o la institución
   (Palacio Nacional, Congreso, la provincia). Solo se usan licencias que
   permiten el uso en un medio: CC0, dominio público, CC BY y CC BY-SA.
3. **Collage** de 2 o 3 de esas fotos, sin logo, en 1200 × 675.
4. **Sin foto** si nada corresponde. El editor la agrega al revisar.

Nunca se toman fotos de otros periódicos ni de Google Imágenes. Nunca se
buscan fotos de víctimas, detenidos, menores ni particulares. El crédito sale
debajo de la foto en la noticia. Todas las imágenes quedan guardadas en
**Fotos y videos**.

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
