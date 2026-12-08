// Paso C.0i: al crear una cotización/factura, la ventana del documento y la del historial del cliente
// van juntas y centradas en la pantalla, con 12 px entre las dos (el historial mide 400 px).
export const PAIR_FORM_W = "min(1240px, calc(100vw - 3rem - 412px))";
export const PAIR_LEFT = `calc((100vw - ${PAIR_FORM_W} - 412px) / 2)`;
