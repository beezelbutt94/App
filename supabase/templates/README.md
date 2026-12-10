# KoShiYam signup confirmation

This is an uninstalled proposal for the Supabase Auth **Confirm signup** template. Only the generated confirmation link belongs in the message. No personal profile fields, tracking pixels or external assets are used.

Suggested subject — **КоШиЯм · Потвърди имейла си / Confirm your email**

1. In QA, save the previous subject and body privately. Verify the sending domain and sender name, authorized SMTP settings and domain authentication. Use the existing approved provider. Disable link tracking for this message.
2. Confirm that the Auth site URL and allowed redirects are isolated to QA. Use the exact callback for the tested web origin. Set the signup template body to the HTML in this folder and apply the suggested subject.
3. Sign up with a QA mailbox. Check the message on mobile, sender authentication, the actual verification hostname and the return to the QA callback. Test a fresh, previously used and expired link. Keep verification links, message headers containing personal data and tokens out of logs and screenshots.
4. For any future production rollout, check the production callback and branded sender separately, preserve the previous template and restore it if confirmation fails. No other authentication templates need to change.

See the [Supabase Auth email template reference](https://supabase.com/docs/guides/auth/auth-email-templates).
