// Values the download page needs besides the generated APK facts. Kept out of lib/download.ts on purpose:
// .github/scripts/apk-publication.py rewrites that file for every signed APK and keeps only its own constants.
import { APK_URL } from "./download";

/** minSdk 26 in android/app/build.gradle.kts = Android 8.0. */
export const APK_MIN_ANDROID = "8.0";
/** Absolute link for the QR code, so a phone can scan it from a computer screen. */
export const APK_PUBLIC_URL = `https://koshiyam.app${APK_URL}`;
