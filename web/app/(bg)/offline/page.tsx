import { permanentRedirect } from "next/navigation";

/** The offline experience is public/offline.html (served by the service worker); this address points there. */
export default function OfflinePage(): never {
  permanentRedirect("/offline.html");
}
