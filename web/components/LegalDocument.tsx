import { operatorContacts as contacts, validBusinessPhone, type Lang, type LegalSlug } from "@/lib/legal";

type Props = { lang: Lang; doc: LegalSlug; html: string; index: boolean };

export function LegalDocument({ lang, doc, html, index }: Props) {
  const bg = lang === "bg";
  const status = doc === "disclaimer" ? "notice" : index ? "approved" : "draft";
  return (
    <article className="legal" data-legal-id={lang + "-" + doc} data-legal-status={status}>
      {status === "draft" && (
        <p className="alert" role="status">
          {bg
            ? "Проект за преглед. Документът още не е одобрен. Документът ще влезе в сила при първото публикуване на одобрената версия, по българско време."
            : "Draft for review. This document has not been approved. The effective date will be the day the approved version is first published, in Bulgarian local time."}
        </p>
      )}
      {status !== "notice" && validBusinessPhone(contacts.phone) && (
        <p>{bg ? "Телефон на дружеството" : "Business phone"} · <a href={"tel:" + contacts.phone}>{contacts.phone}</a></p>
      )}
      {status === "approved" && (
        <div>
          <p>{bg ? "В сила от " : "Effective from "}<time dateTime={contacts.effectiveDate!}>{contacts.effectiveDate}</time></p>
          <p>{bg ? "Поддръжка" : "Support"} · <a href={"mailto:" + contacts.support}>{contacts.support}</a></p>
          <p>{bg ? "Лични данни" : "Privacy"} · <a href={"mailto:" + contacts.privacy}>{contacts.privacy}</a></p>
          {contacts.dpo !== "not-appointed" && (
            <p>{bg ? "Длъжностно лице по защита на данните" : "Data protection officer"} · <a href={"mailto:" + contacts.dpo}>{contacts.dpo}</a></p>
          )}
        </div>
      )}
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  );
}
