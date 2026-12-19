"use client";

import { ArrowUp, FileText, Sparkles } from "lucide-react";
import { useI18n } from "@/components/language-provider";
import { marketingBento35Turns } from "@/components/marketing/bento-35-marketing-turns";

export function MarketingAssistantMobilePreview() {
  const { t } = useI18n();
  const turn = marketingBento35Turns(t)[0];
  return (
    <div className="marketing-assistant-mobile-demo">
      <header><Sparkles size={17} aria-hidden /><strong>{t("landing.phones.assistant")}</strong></header>
      <div className="marketing-assistant-demo-question">{turn.prompt}</div>
      <div className="marketing-assistant-demo-answer">
        <Sparkles size={17} aria-hidden /><p>{turn.reply}</p>
        <ul>{turn.lines?.map(line => <li key={line.title}><FileText size={15} aria-hidden /><div><strong dir="ltr">{line.title}</strong><small>{line.meta}</small></div></li>)}</ul>
      </div>
      <dl className="marketing-assistant-demo-metrics">{turn.metrics?.slice(0, 2).map(metric => <div key={metric.label}><dt>{metric.label}</dt><dd dir="ltr">{metric.value}</dd></div>)}</dl>
      <p className="marketing-assistant-demo-note">{t("landing.refresh.sample")}</p>
      <div className="marketing-assistant-demo-composer" aria-hidden><span>{t("landing.refresh.ask")}</span><ArrowUp size={16} /></div>
    </div>
  );
}
