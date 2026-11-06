/** Only the known public registration URL may open account creation. */
export function accountModeFromQuery(query: Pick<URLSearchParams, "get">): "login" | "register" {
  return query.get("mode") === "register" ? "register" : "login";
}
