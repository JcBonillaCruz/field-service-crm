// Versión que se muestra en el inicio de sesión y en el panel admin. Se cambia SOLO aquí, para beta y producción.
// Vercel pone NEXT_PUBLIC_APP_VERSION con la palabra "beta" en la rama beta; el número de esa variable ya no se usa.
const NUMBER = "1.7.1";
const BETA = /beta/i.test(process.env.NEXT_PUBLIC_APP_VERSION || "");
export const APP_VERSION = BETA ? `${NUMBER} beta` : NUMBER;
