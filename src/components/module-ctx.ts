"use client";
import { createContext, useContext } from "react";

// Paso 7.1: módulo de la empresa actual ("hvac", "cleaning", "restoration", "construction", "general")
// En su propio archivo para que el menú de apps (AppsMenu) lo use sin importar AppShell.
export const ModuleCtx = createContext<string>("general");
export const useCompanyModule = () => useContext(ModuleCtx);
// Paso C.0m: ¿la empresa usa Suscripciones? (solo marketing / SEO / diseño web)
export const SubsCtx = createContext<boolean>(false);
export const useSubscriptionsOn = () => useContext(SubsCtx);
// Paso C.9: ¿la empresa es fábrica de gabinetes? (giro "Cabinet making") → menú Taller
export const CabinetCtx = createContext<boolean>(false);
export const useCabinetShop = () => useContext(CabinetCtx);
