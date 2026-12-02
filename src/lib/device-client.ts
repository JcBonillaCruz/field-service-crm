// Paso 6.23: marca este navegador como equipo de confianza (después de confirmar el código del correo o entrar con Google)
export async function trustThisDevice() {
  try { await fetch("/api/auth/trust", { method: "POST" }); } catch { /* si falla, la próxima vez pide código otra vez */ }
}
