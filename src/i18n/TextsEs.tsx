"use client";

import { useMemo } from "react";
import { NextIntlClientProvider, type AbstractIntlMessages } from "next-intl";
import texts from "@/messages/es.json";
import { forModule } from "@/i18n/module-words";
import type { TextsProps } from "@/i18n/ClientTexts";

export default function TextsEs({ mod, children }: TextsProps) {
  const messages = useMemo(() => forModule(texts as Parameters<typeof forModule>[0], "es", mod) as AbstractIntlMessages, [mod]);
  return <NextIntlClientProvider locale="es" timeZone="America/Chicago" messages={messages}>{children}</NextIntlClientProvider>;
}
