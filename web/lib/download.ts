// Keep this version aligned with the signed APK in public/download.
export const APK_VERSION = "1.3.9";
export const APK_SIZE_MB = 8;
export const APK_URL = `/download/koshiyam.apk?v=${APK_VERSION}`;
// Leave unset until the app has a published Google Play listing.
export const PLAY_URL = process.env.NEXT_PUBLIC_PLAY_STORE_URL?.trim() || "";
