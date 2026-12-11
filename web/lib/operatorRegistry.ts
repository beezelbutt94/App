export const operatorRegistry = [
  { id: "support", title: "Поддръжка", read: "Възложени сигнали и минимални данни за контакт", actions: ["ticket.triage", "ticket.reply", "ticket.close"], handoff: "Към отговорника за установения технически или платежен проблем." },
  { id: "privacy", title: "Поверителност", read: "Възложени искания за лични данни и история на обработката", actions: ["privacy.verify", "privacy.prepare_export", "privacy.prepare_erasure"], handoff: "Основателят одобрява извеждане или необратимо изтриване." },
  { id: "family_pack", title: "Семеен пакет", read: "Заявки за пакета и контакт само при съгласие", actions: ["pack.mark_withdrawn", "pack.prepare_notice", "pack.mark_notified"], handoff: "Основателят одобрява изпращане. Исканията за лични данни отиват към Поверителност." },
  { id: "partnerships", title: "Партньорства", read: "Фирмени контакти, оферти и агрегирани отчети", actions: ["partner.edit_prospect", "partner.draft_offer", "partner.draft_placement"], handoff: "Основателят одобрява ангажимент, изпращане и пускане." },
  { id: "analytics", title: "Аналитика", read: "Агрегати за трафик, заявки и кампании", actions: ["analytics.define_measurement", "analytics.prepare_report"], handoff: "Release операторът получава проверките преди внедряване." },
  { id: "retail_data", title: "Магазини и оферти", read: "Източници, тестови оферти и резултати от събиране", actions: ["retail.edit_source_draft", "retail.validate_offer", "retail.resolve_store_request"], handoff: "Предава проверени данни с град, срок и оригинален източник." },
  { id: "catalog", title: "Рецепти и продуктов каталог", read: "Кандидат-рецепти, съставки, произход и версии", actions: ["catalog.edit_recipe_draft", "catalog.map_ingredient"], handoff: "Безопасност на менюто проверява съставките и алергените." },
  { id: "food_safety", title: "Безопасност на менюто", read: "Версии на рецепти, алергенни правила и обезличени тестове", actions: ["food_safety.review_recipe", "food_safety.report_regression"], handoff: "Връща корекции към Каталог или блокира кандидата с доказателство." },
  { id: "moderator", title: "Модерация", read: "Сигнали и съдържание от общността", actions: ["community.hide_post", "community.restore_post"], handoff: "Ескалира нужда от ограничение на акаунт към основателя." },
  { id: "editorial", title: "Редакция", read: "Чернови за блог, медии и публични съобщения", actions: ["editorial.edit_draft", "editorial.submit_review"], handoff: "Публикуваните оферти идват от Магазини и оферти. Публичното пускане е след одобрение." },
  { id: "finance", title: "Финанси и плащания", read: "Плащания, разходи и нужните за тях справки", actions: ["finance.reconcile", "finance.draft_refund", "finance.record_cost"], handoff: "Основателят одобрява плащане, възстановяване и промени в цените." },
  { id: "qa", title: "Качество", read: "Тестови акаунти, preview, тестови APK и CI резултати", actions: ["qa.record_result", "qa.open_regression"], handoff: "Предава резултати за точния commit на Release оператора." },
  { id: "release", title: "Версии и поддръжка", read: "CI, preview, миграционна история и статус на инфраструктурата", actions: ["release.prepare_candidate", "release.prepare_rollback", "release.triage_incident"], handoff: "Основателят одобрява production. QA потвърждава точната версия." },
  { id: "security", title: "Сигурност и достъп", read: "Събития по достъп, журнал и конфигурация без тайни", actions: ["security.review_access", "security.report_incident", "security.prepare_containment"], handoff: "Само основателят дава и отнема роли и одобрява production промени." },
] as const;

export const founderReservedActions = [
  "access.grant_role", "access.revoke_role", "access.block_account",
  "production.approve_release", "production.approve_migration",
  "commercial.approve_commitment", "commercial.approve_spend",
  "privacy.approve_export", "privacy.approve_erasure",
] as const;
