import type { Metadata } from "next";
import { PageFooter, PageHeader } from "../components/PageChrome";
import ContactForm from "./ContactForm";
import { EMAILS, WHATSAPP_DISPLAY, whatsappLink } from "../lib/site-config";

const mail = (email: string) => <a className="contact-mail" href={`mailto:${email}`}>{email}</a>;

export const metadata: Metadata = { title: "Contacto", description: "Contacta a la redacción de Visión Dominicana TV, solicita una corrección, ejerce el derecho a réplica o comparte una denuncia.", alternates: { canonical: "/contacto" } };

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ asunto?: string }> }) {
  const { asunto = "editorial" } = await searchParams;
  return <main><PageHeader /><div className="container simple-page"><h1>Contáctanos</h1><p>Escríbenos al correo de cada área o usa el formulario. Correo general: {mail(EMAILS.contacto)}. También puedes escribirnos por WhatsApp al <a href={whatsappLink("Hola Visión Dominicana TV, ")} target="_blank" rel="noopener noreferrer">{WHATSAPP_DISPLAY}</a>.</p><div className="contact-grid"><article><b>Redacción</b><p>Información, documentos y solicitudes de cobertura.</p>{mail(EMAILS.redaccion)}</article><article><b>Notas de prensa</b><p>Comunicados e invitaciones de instituciones, empresas y organizaciones.</p>{mail(EMAILS.prensa)}</article><article><b>Denuncia ciudadana</b><p>Envía fotos, videos o información. Tu identidad queda en reserva. También puedes usar el <a href="/denuncia">formulario de denuncias</a>.</p>{mail(EMAILS.denuncias)}</article><article><b>Correcciones y réplica</b><p>Indícanos la noticia y el dato que debemos revisar, o envíanos tu posición si una publicación te menciona.</p>{mail(EMAILS.contacto)}</article><article><b>Publicidad</b><p>Campañas, contenido patrocinado y paquetes para empresas e instituciones.</p>{mail(EMAILS.publicidad)}</article><article id="talento"><b>Únete al equipo</b><p>Periodistas, reporteros, presentadores y comunicadores: envíanos tu hoja de vida y muestras de tu trabajo.</p>{mail(EMAILS.talento)}</article></div><ContactForm initialTopic={asunto} /></div><PageFooter /></main>;
}
