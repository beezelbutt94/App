// This ID only prevents a stale tab from acting on a different account.
// Always obtain the identity from the authenticated session before this check.
export const accountChanged = "Провери активния си профил и презареди страницата. Заявката не е изпълнена.";

export function displayedUserConflict(request: Request, verifiedUser: string): Response | null {
  if (verifiedUser && request.headers.get("x-koshiyam-user") === verifiedUser) return null;
  return Response.json({ code: "account_changed", error: accountChanged }, {
    status: 409, headers: { "Cache-Control": "no-store" },
  });
}
