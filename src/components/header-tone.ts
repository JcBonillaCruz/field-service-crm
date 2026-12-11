"use client";
import { createContext, useContext } from "react";

// Paso M.0 · La barra de arriba es azul marino (#0b1f3a). Lo que vive dentro de ella (buscador, compañía, idioma,
// campana, engranaje) lee este aviso para pintar sus íconos y letras claros. Fuera de la barra todo sigue igual.
export const OnNavyCtx = createContext(false);
export const useOnNavy = () => useContext(OnNavyCtx);
