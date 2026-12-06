import { operatorContacts as contacts, type Lang, type LegalSlug } from "@/lib/legal";

type Props = { lang: Lang; doc: LegalSlug; html: string; index: boolean };

export function LegalDocument({ lang, doc, html, index }: Props) {
  const bg = lang === "bg";
  const status = doc === "disclaimer" ? "notice" : index ? "approved" : "draft";
  return (
    <article className="legal" data-legal-id={lang + "-" + doc} data-legal-status={status}>
      {status === "draft" && (
        <p className="alert" role="status">
          {bg
            ? "Проект за преглед. Документът още не е одобрен. Датата на влизане в сила и данните за връзка ще бъдат публикувани след потвърждение."
            : "Draft for review. This document has not been approved. We will publish the effective date and contact details once confirmed."}
        </p>
      )}
      {status === "approved" && (
        <div>
          <p>{bg ? "В сила от " : "Effective from "}<time dateTime={contacts.effectiveDate!}>{contacts.effectiveDate}</time></p>
          <p>{bg ? "Поддръжка" : "Support"} · <a href={"mailto:" + contacts.support}>{contacts.support}</a> · {contacts.phone}</p>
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
