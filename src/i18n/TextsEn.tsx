"use client";

import { useMemo } from "react";
import { NextIntlClientProvider, type AbstractIntlMessages } from "next-intl";
import texts from "@/messages/en.json";
import { forModule } from "@/i18n/module-words";
import type { TextsProps } from "@/i18n/ClientTexts";

export default function TextsEn({ mod, children }: TextsProps) {
  const messages = useMemo(() => forModule(texts as Parameters<typeof forModule>[0], "en", mod) as AbstractIntlMessages, [mod]);
  return <NextIntlClientProvider locale="en" timeZone="America/Chicago" messages={messages}>{children}</NextIntlClientProvider>;
}
