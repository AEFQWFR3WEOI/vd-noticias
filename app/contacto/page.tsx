import type { Metadata } from "next";
import { PageFooter, PageHeader } from "../components/PageChrome";
import ContactForm from "./ContactForm";
import { WHATSAPP_DISPLAY, whatsappLink } from "../lib/site-config";

export const metadata: Metadata = { title: "Contacto", description: "Contacta a la redacción de VD Noticias, solicita una corrección, ejerce el derecho a réplica o comparte una denuncia.", alternates: { canonical: "/contacto" } };

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ asunto?: string }> }) {
  const { asunto = "editorial" } = await searchParams;
  return <main><PageHeader /><div className="container simple-page"><h1>Contáctanos</h1><p>Escríbenos para enviar información a la Redacción, pedir una corrección, responder a una publicación o hablar de publicidad. También puedes escribirnos por WhatsApp al <a href={whatsappLink("Hola VD Noticias, ")} target="_blank" rel="noopener noreferrer">{WHATSAPP_DISPLAY}</a>.</p><div className="contact-grid"><article><b>Redacción</b><p>Notas de prensa, invitaciones y solicitudes de cobertura.</p></article><article><b>Correcciones</b><p>Indícanos la noticia y el dato que debemos revisar.</p></article><article><b>Derecho a réplica</b><p>Si una publicación te menciona, envíanos tu posición.</p></article><article><b>Denuncia ciudadana</b><p>Envía fotos, videos o información desde el <a href="/denuncia">formulario de denuncias</a>. Tu identidad queda en reserva.</p></article></div><ContactForm initialTopic={asunto} /></div><PageFooter /></main>;
}
