// Keep this version aligned with the signed APK in public/download.
export const APK_VERSION = "1.3.9";
export const APK_SIZE_MB = 8;
export const APK_SHA256 = "f6ec0359a56802d9e09db8d72a763ba417e976480f67f0121ac9247b540177e0";
export const APK_URL = `/download/koshiyam.apk?v=${APK_SHA256}`;
// Leave unset until the app has a published Google Play listing.
export const PLAY_URL = process.env.NEXT_PUBLIC_PLAY_STORE_URL?.trim() || "";

// From public/download/koshiyam.json (minSdk 26 = Android 8.0).
export const APK_MIN_ANDROID = "8.0";
export const APK_PUBLIC_URL = `https://koshiyam.app${APK_URL}`;
