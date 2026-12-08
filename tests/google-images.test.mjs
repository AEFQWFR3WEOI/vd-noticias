// Pruebas del filtrado de resultados de Google Imágenes y del crédito.
// Se corre con: node --test tests/google-images.test.mjs  (Node 22.18 o más nuevo)
import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCredit, googleEventPhotos, isBlocked, mediaName, personQuery, pickEventPhotos, pickPortraits, storyQuery,
} from "../app/lib/google-images.ts";

const result = (overrides) => ({ title: "Foto", imageUrl: "https://cdn.example.com/foto.jpg", imageWidth: 1200, imageHeight: 800, source: "Ejemplo", domain: "example.com", link: "https://example.com/nota", ...overrides });

test("descarta bancos de imágenes, redes y sitios sin imagen directa", () => {
  for (const [imageUrl, domain] of [
    ["https://image.shutterstock.com/a.jpg", "shutterstock.com"],
    ["https://media.gettyimages.com/a.jpg", "gettyimages.com"],
    ["https://media.istockphoto.com/a.jpg", "istockphoto.com"],
    ["https://c8.alamy.com/a.jpg", "alamy.com"],
    ["https://thumbs.dreamstime.com/a.jpg", "dreamstime.com"],
    ["https://previews.123rf.com/a.jpg", "123rf.com"],
    ["https://st.depositphotos.com/a.jpg", "depositphotos.com"],
    ["https://as1.ftcdn.net/a.jpg", "stock.adobe.com"],
    ["https://i.pinimg.com/a.jpg", "pinterest.com"],
    ["https://lookaside.fbsbx.com/lookaside/crawler/media/?media_id=1", "facebook.com"],
    ["https://pbs.twimg.com/media/a.jpg", "x.com"],
    ["https://p16.tiktokcdn.com/a.jpg", "tiktok.com"],
  ]) assert.equal(isBlocked(result({ imageUrl, domain, link: `https://${domain}/x` })), true, imageUrl);
  assert.equal(isBlocked(result({ imageUrl: "https://listindiario.com/a.jpg", domain: "listindiario.com" })), false);
  assert.equal(isBlocked(result({ imageUrl: "https://cdn.box.com/a.jpg", domain: "box.com" })), false);
});

test("la foto del hecho: mínimo 600 px, sin logos y primero los medios de la nota", () => {
  const photos = pickEventPhotos([
    result({ imageUrl: "https://otro.com/a.jpg", domain: "otro.com", source: "Otro" }),
    result({ imageUrl: "https://hoy.com.do/chica.jpg", imageWidth: 500, domain: "hoy.com.do" }),
    result({ imageUrl: "https://hoy.com.do/logo-hoy.png", domain: "hoy.com.do" }),
    result({ imageUrl: "https://hoy.com.do/escudo.jpg", domain: "hoy.com.do" }),
    result({ imageUrl: "http://hoy.com.do/sin-https.jpg", domain: "hoy.com.do" }),
    result({ imageUrl: "https://media.gettyimages.com/a.jpg", domain: "gettyimages.com" }),
    result({ imageUrl: "https://www.diariolibre.com/b.jpg", domain: "diariolibre.com", source: "Diario Libre" }),
  ], ["www.diariolibre.com", "listindiario.com"]);
  assert.deepEqual(photos.map((photo) => photo.url), ["https://www.diariolibre.com/b.jpg", "https://otro.com/a.jpg"]);
  assert.equal(photos[0].credit, "Diario Libre");
});

test("retratos: alto ≥ 500 px, que nombre a la persona y verticales primero", () => {
  const person = { name: "Luis Abinader Corona" };
  const photos = pickPortraits([
    result({ title: "Acto en el Palacio", imageUrl: "https://a.com/1.jpg", imageWidth: 800, imageHeight: 1000, link: "https://a.com/acto" }),
    result({ title: "Abinader en rueda de prensa", imageUrl: "https://b.com/2.jpg", imageWidth: 1600, imageHeight: 900 }),
    result({ title: "Abinader", imageUrl: "https://c.com/3.jpg", imageWidth: 400, imageHeight: 400 }),
    result({ title: "Presidente", imageUrl: "https://d.com/4.jpg", imageWidth: 700, imageHeight: 900, link: "https://d.com/luis-abinader-habla" }),
  ], person);
  assert.deepEqual(photos.map((photo) => photo.url), ["https://d.com/4.jpg", "https://b.com/2.jpg"]);

  const artist = { name: "Naara Liriano", artisticName: "Lil Naay" };
  assert.equal(pickPortraits([result({ title: "Lil Naay en concierto", imageHeight: 900, imageWidth: 700 })], artist).length, 1);
  assert.equal(personQuery(artist), '"Naara Liriano" OR "Lil Naay"');
  assert.equal(personQuery(person), '"Luis Abinader Corona"');
});

test("nombre del medio y crédito", () => {
  assert.equal(mediaName({ domain: "listindiario.com" }), "Listín Diario");
  assert.equal(mediaName({ domain: "www.diariolibre.com" }), "Diario Libre");
  assert.equal(mediaName({ link: "https://hoy.com.do/nota" }), "Hoy");
  assert.equal(mediaName({ domain: "elnacional.com.do" }), "El Nacional");
  assert.equal(mediaName({ domain: "eldia.com.do" }), "El Día");
  assert.equal(mediaName({ domain: "n.com.do" }), "N Digital");
  assert.equal(mediaName({ domain: "presidencia.gob.do" }), "Presidencia de la República");
  assert.equal(mediaName({ domain: "medio-nuevo.com", source: "Medio Nuevo" }), "Medio Nuevo");
  assert.equal(mediaName({ domain: "medio-nuevo.com" }), "medio-nuevo.com");

  assert.equal(buildCredit(["Hoy"]), "Foto: Hoy");
  assert.equal(buildCredit(["Hoy", "El Nacional", "hoy", "Foto: Diario Libre", "El Día"]), "Fotos: Hoy; El Nacional; Diario Libre; El Día");
  assert.equal(buildCredit([]), "");
});

test("consulta del hecho: palabras clave sin signos + República Dominicana", () => {
  assert.equal(storyQuery("¡Abinader anuncia, en el Palacio, nuevo plan de seguridad!"), "Abinader anuncia Palacio nuevo plan seguridad República Dominicana");
});

test("busca primero en las últimas 24 horas y, si no hay nada útil, sin filtro", async () => {
  const bodies = [];
  const fakeFetch = async (url, init) => {
    assert.equal(url, "https://google.serper.dev/images");
    assert.equal(init.headers["X-API-KEY"], "clave");
    const body = JSON.parse(init.body);
    bodies.push(body);
    const images = body.tbs ? [result({ imageUrl: "https://i.pinimg.com/a.jpg", domain: "pinterest.com" })] : [result({ domain: "hoy.com.do", source: "Hoy" })];
    return new Response(JSON.stringify({ images }), { headers: { "content-type": "application/json" } });
  };
  const photos = await googleEventPhotos("clave", "Choque en la autopista Duarte", [], fakeFetch);
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[0], { q: "Choque autopista Duarte República Dominicana", gl: "do", hl: "es", num: 20, tbs: "qdr:d" });
  assert.equal(bodies[1].tbs, undefined);
  assert.equal(photos[0].credit, "Hoy");
});
