import type { Bento35Turn } from "@/components/blocks/bento-35";
import type { MessageKey } from "@/lib/i18n/message-keys";

type Translate = (key: MessageKey) => string;

/** Shared demo turns for landing Bento 35 (phone + audience tile). */
export function marketingBento35Turns(t: Translate): Bento35Turn[] {
  return [
    {
      id: "fbr",
      prompt: t("landing.bento35.turn1.prompt"),
      reply: t("landing.bento35.turn1.reply"),
      chart: {
        xLabels: ["M", "T", "W", "T", "F", "S", "S"],
        values: [1, 1, 2, 2, 3, 3, 3],
        yMin: 0,
        yMax: 4,
        yTickCount: 3,
      },
      lines: [
        {
          title: t("landing.bento35.turn1.line1.title"),
          meta: t("landing.bento35.turn1.line1.meta"),
        },
        {
          title: t("landing.bento35.turn1.line2.title"),
          meta: t("landing.bento35.turn1.line2.meta"),
        },
      ],
      metrics: [
        {
          value: t("landing.bento35.turn1.metric1.value"),
          label: t("landing.bento35.turn1.metric1.label"),
        },
        {
          value: t("landing.bento35.turn1.metric2.value"),
          label: t("landing.bento35.turn1.metric2.label"),
        },
        {
          value: t("landing.bento35.turn1.metric3.value"),
          label: t("landing.bento35.turn1.metric3.label"),
        },
      ],
    },
    {
      id: "sales",
      prompt: t("landing.bento35.turn2.prompt"),
      reply: t("landing.bento35.turn2.reply"),
      chart: {
        xLabels: ["M", "T", "W", "T", "F", "S", "S"],
        values: [180_000, 220_000, 280_000, 410_000, 520_000, 380_000, 480_000],
        yMin: 0,
        yMax: 600_000,
        yTickCount: 3,
      },
      lines: [
        {
          title: t("landing.bento35.turn2.line1.title"),
          meta: t("landing.bento35.turn2.line1.meta"),
        },
        {
          title: t("landing.bento35.turn2.line2.title"),
          meta: t("landing.bento35.turn2.line2.meta"),
        },
      ],
      metrics: [
        {
          value: t("landing.bento35.turn2.metric1.value"),
          label: t("landing.bento35.turn2.metric1.label"),
        },
        {
          value: t("landing.bento35.turn2.metric2.value"),
          label: t("landing.bento35.turn2.metric2.label"),
        },
        {
          value: t("landing.bento35.turn2.metric3.value"),
          label: t("landing.bento35.turn2.metric3.label"),
        },
      ],
    },
  ];
}
