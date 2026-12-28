import type { Lang } from "@/lib/seo-portal";

// Paso M.5b · Textos del enlace del cliente (van aquí, no en messages: el cliente ve SU idioma, no el de la agencia)
const es = {
  hi: (n: string) => `Hola${n ? `, ${n}` : ""}`, home: "Inicio", approve: "Aprobar", messages: "Mensajes", quizT: "Cuéntanos de tu negocio",
  need: (n: number) => (n === 1 ? "Necesitamos 1 cosa de ti" : `Necesitamos ${n} cosas de ti`), needNone: "No necesitamos nada de ti", needNoneS: "Todo va bien. Si algo hace falta, aquí te avisamos.",
  apr: (x: string) => `Aprobar: ${x}`, since: (d: string) => `La estamos esperando desde ${d}`, acc: (x: string) => `Darnos acceso: ${x}`, accS: "Te enseñamos cómo. No nos mandes contraseñas",
  pho: (n: number) => (n === 1 ? "Mandar 1 foto" : `Mandar ${n} fotos`), phoS: "Desde tu celular", phoGot: (a: number, b: number) => `Ya mandaste ${a} de ${b}`, qz: "Contestar unas preguntas", qzS: (a: number, b: number) => (a ? `Llevas ${a} de ${b}` : `Son ${b}, las puedes contestar con tu voz`),
  month: (m: string, a: number, b: number) => `${m} va en ${a} de ${b}`, ring: "Avance del mes", did: "Lo que ya hicimos", didNone: "Aquí vas a ver lo que vamos terminando este mes.",
  accHow: "Cómo se hace", accDone: "Ya lo hice", accMail: "Correo que debes agregar", copy: "Copiar", copied: "Copiado",
  toApprove: "Esperan tu respuesta", nothing: "No hay nada que aprobar", nothingS: "Cuando algo esté listo para que lo revises, lo vas a ver aquí.", before: "Lo que ya contestaste",
  st: { waiting: "Falta tu aprobación", approved: "Aprobado", changes: "Pediste un cambio", canceled: "" } as Record<string, string>,
  open: "Abrir la página completa", changeQ: "¿Quieres cambiar algo?", changePh: "Escríbelo aquí", addPhoto: "Agregar una foto", ok: "Aprobar y publicar", askChange: "Pedir este cambio", back: "Atrás", okDone: "Aprobado, gracias", okDoneS: "Ya le avisamos a tu agencia.", chDone: "Cambio pedido", chDoneS: "Te avisamos cuando esté listo.", eChange: "Escribe qué quieres cambiar.",
  write: "Escribe", send: "Enviar", photo: "Mandar foto", noMsg: "Escríbenos cuando quieras. Aquí queda todo guardado.", now: "Hoy", yest: "Ayer",
  k: { ask: "Para que lo apruebes", approved: "Aprobaste", changes: "Pediste un cambio en", quiz_done: "Contestaste el cuestionario", access: "Dijiste que ya diste acceso" } as Record<string, string>, see: "Ver",
  qOf: (a: number, b: number) => `Pregunta ${a} de ${b}`, ansPh: "Escríbelo como se lo dirías a un cliente", voice: "Contestar con mi voz", stop: (s: string) => `Terminar (${s})`, next: "Siguiente", finish: "Terminar y mandar", later: "Guardar y seguir después", saved: "Guardado", qDone: "Listo, gracias", qDoneS: "Tus respuestas ya le llegaron a tu agencia. Puedes cambiarlas cuando quieras.", edit: "Cambiar mis respuestas", eOne: "Contesta por lo menos una pregunta.", goHome: "Ir al inicio",
  eMic: "No pudimos usar el micrófono. Revisa el permiso de tu navegador o escríbelo.", eType: "Ese archivo no se puede mandar. Usa una foto o un PDF.", eBig: "Ese archivo pesa mucho. El máximo es 12 MB.", eNet: "No se pudo mandar. Revisa tu conexión e intenta de nuevo.", eSlow: "Mandaste muchos seguidos. Espera un rato e intenta de nuevo.", eAns: "Esto ya se había contestado.", eMax: "Hasta 10 archivos a la vez.", eOff: "Este enlace ya no está activo. Pide uno nuevo a tu agencia.",
  up: "Subiendo…", remove: "Quitar", close: "Cerrar", voiceNote: "Nota de voz", menu: "Menú", preview: "Así lo ve tu cliente. Aquí no se manda nada.", sentWith: "Hecho con", other: "English", new_: "nuevo",
};
const en: typeof es = {
  hi: (n) => `Hi${n ? `, ${n}` : ""}`, home: "Home", approve: "Approve", messages: "Messages", quizT: "Tell us about your business",
  need: (n) => (n === 1 ? "We need 1 thing from you" : `We need ${n} things from you`), needNone: "We don't need anything from you", needNoneS: "Everything is on track. If something comes up, you'll see it here.",
  apr: (x) => `Approve: ${x}`, since: (d) => `Waiting since ${d}`, acc: (x) => `Give us access: ${x}`, accS: "We show you how. Please don't send passwords",
  pho: (n) => (n === 1 ? "Send 1 photo" : `Send ${n} photos`), phoS: "From your phone", phoGot: (a, b) => `You sent ${a} of ${b}`, qz: "Answer a few questions", qzS: (a, b) => (a ? `${a} of ${b} done` : `${b} questions, you can answer with your voice`),
  month: (m, a, b) => `${m}: ${a} of ${b} done`, ring: "This month's progress", did: "What we've done", didNone: "You'll see what we finish this month right here.",
  accHow: "How to do it", accDone: "I did it", accMail: "Email you need to add", copy: "Copy", copied: "Copied",
  toApprove: "Waiting for your answer", nothing: "Nothing to approve", nothingS: "When something is ready for you to review, you'll see it here.", before: "Already answered",
  st: { waiting: "Needs your approval", approved: "Approved", changes: "Change requested", canceled: "" },
  open: "Open the full page", changeQ: "Want to change something?", changePh: "Write it here", addPhoto: "Add a photo", ok: "Approve and publish", askChange: "Ask for this change", back: "Back", okDone: "Approved, thank you", okDoneS: "We let your agency know.", chDone: "Change requested", chDoneS: "We'll let you know when it's ready.", eChange: "Write what you'd like to change.",
  write: "Write", send: "Send", photo: "Send a photo", noMsg: "Write to us any time. Everything stays saved here.", now: "Today", yest: "Yesterday",
  k: { ask: "For your approval", approved: "You approved", changes: "You asked for a change in", quiz_done: "You answered the questions", access: "You said you gave access" }, see: "View",
  qOf: (a, b) => `Question ${a} of ${b}`, ansPh: "Write it the way you'd tell a customer", voice: "Answer with my voice", stop: (s) => `Finish (${s})`, next: "Next", finish: "Finish and send", later: "Save and continue later", saved: "Saved", qDone: "All done, thank you", qDoneS: "Your agency has your answers. You can change them any time.", edit: "Change my answers", eOne: "Answer at least one question.", goHome: "Go to home",
  eMic: "We couldn't use the microphone. Check your browser's permission, or type it instead.", eType: "That file can't be sent. Use a photo or a PDF.", eBig: "That file is too big. The limit is 12 MB.", eNet: "It couldn't be sent. Check your connection and try again.", eSlow: "You sent a lot in a row. Wait a while and try again.", eAns: "This was already answered.", eMax: "Up to 10 files at a time.", eOff: "This link is no longer active. Ask your agency for a new one.",
  up: "Uploading…", remove: "Remove", close: "Close", voiceNote: "Voice note", menu: "Menu", preview: "This is what your client sees. Nothing is sent from here.", sentWith: "Made with", other: "Español", new_: "new",
};
export type Tx = typeof es;
export const portalText = (l: Lang): Tx => (l === "es" ? es : en);
