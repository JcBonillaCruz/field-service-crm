// Versión que se muestra en el inicio de sesión.
// La estable (main) dice "1.1". En la rama beta, Vercel pone NEXT_PUBLIC_APP_VERSION = "1.2 beta" (o la que toque).
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "1.1";
