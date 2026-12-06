"use client";

import { useRef, useState, type FormEvent } from "react";

export default function FamilyPackForm() {
  const submitting = useRef(false);
  const [state, setState] = useState<"idle" | "pending" | "saved" | "error">("idle");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || state === "saved") return;
    submitting.current = true;
    setState("pending");
    try {
      const response = await fetch("/app/api/family-pack-interest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ consent: new FormData(event.currentTarget).get("consent") === "on" }),
        signal: AbortSignal.timeout(15000),
      });
      const body = await response.json();
      if (response.ok && body.saved === true) {
        setState("saved");
        setMessage("Записахме интереса ти към семейния пакет.");
      } else if (response.ok && body.unchanged === true) {
        setState("saved");
        setMessage("Вече имаш записана заявка. Ако си я оттеглил, тя остава оттеглена.");
      } else {
        setState("error");
        setMessage(response.status === 401
          ? "Влез отново в профила си и опитай."
          : "Заявката не може да се запише в момента. Опитай отново.");
      }
    } catch {
      setState("error");
      setMessage("Връзката прекъсна. Можеш да изпратиш заявката повторно.");
    } finally {
      submitting.current = false;
    }
  }

  return (
    <form onSubmit={submit}>
      <fieldset disabled={state === "pending" || state === "saved"}>
        <legend>Заяви интерес</legend>
        <label><input type="checkbox" name="consent" required /> Искам еднократно известие за този пакет на имейла от профила ми.</label>
        <p><button className="btn" type="submit">{state === "pending" ? "Записваме…" : "Запиши интерес"}</button></p>
      </fieldset>
      <p role="status">{state === "saved" ? message : ""}</p>
      {state === "error" && <p role="alert">{message}</p>}
    </form>
  );
}
