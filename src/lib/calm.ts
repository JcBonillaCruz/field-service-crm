// Velocidad 5 (26 dic 2026) · Primero la pantalla, después lo secundario.
// Al abrir la app salían unas 25 consultas en el mismo instante (avisos, leads, cobros, ubicación…) y competían con la pantalla
// que la persona estaba esperando. Lo que no se ve de inmediato espera un momento y sale por turnos.
// Solo aplica al ABRIR; lo que llega en vivo no espera.
export const TURN = { bell: 1200, payments: 1600, leads: 2000, reschedule: 2400, presence: 2800, location: 3200 } as const;
export function calm(ms: number, run: () => void): () => void {
  const t = setTimeout(run, ms);
  return () => clearTimeout(t);
}
