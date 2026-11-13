import Link from "next/link";
import QRCode from "qrcode";
import {APK_SHA256,APK_SIZE_MB,APK_URL,APK_VERSION,PLAY_URL} from "@/lib/download";
import {APK_MIN_ANDROID,APK_PUBLIC_URL} from "@/lib/downloadPage";
import {KoIcon} from "./KoIcon";
import {legalHref} from "./SiteShell";

const COPY={
 bg:{eyebrow:"ПРИЛОЖЕНИЕ ЗА ANDROID",title:"Изтегли КоШиЯм на телефона си",lead:"Менюто за седмицата, списъкът за пазаруване и рецептите винаги в джоба ти — и офлайн.",
  button:"Изтегли за Android",play:"Отвори в Google Play",version:"Версия",size:"Размер",android:"Нужен е Android",orLater:"или по-нов",
  qr:"Сканирай с телефона",qrText:"Отвори камерата на телефона с Android и насочи към кода — изтеглянето започва директно.",
  stepsTitle:"Инсталиране за една минута",steps:["Натисни „Изтегли за Android“ на телефона си.","Отвори изтегления файл koshiyam.apk. Ако телефонът попита, разреши на браузъра да инсталира приложения — после можеш да изключиш това разрешение.","Отвори КоШиЯм, влез със същия профил като в сайта и създай първото си меню."],
  playSteps:["Натисни „Отвори в Google Play“.","Избери „Инсталиране“.","Отвори КоШиЯм и влез със същия профил като в сайта."],
  safeTitle:"Сигурно изтегляне",safeText:"Инсталирай приложението само от koshiyam.app или Google Play. Подписан е с нашия ключ; ако искаш да провериш файла, контролната му сума SHA-256 е:",
  noAndroid:"Нямаш Android?",noAndroidText:"Използвай КоШиЯм в браузъра — на iPhone, таблет или компютър. Менютата и списъците са общи за всички устройства.",web:"Отвори уеб приложението",
  refund:"Абонаменти и възстановяване",privacy:"Поверителност"},
 en:{eyebrow:"ANDROID APP",title:"Get KoShiYam on your phone",lead:"Your weekly menu, shopping list and recipes always in your pocket, even offline.",
  button:"Download for Android",play:"Open in Google Play",version:"Version",size:"Size",android:"Requires Android",orLater:"or later",
  qr:"Scan with your phone",qrText:"Open the camera on your Android phone and point it at the code: the download starts straight away.",
  stepsTitle:"Install in a minute",steps:["Tap \"Download for Android\" on your phone.","Open the downloaded koshiyam.apk. If your phone asks, allow your browser to install apps; you can turn that permission off afterwards.","Open KoShiYam, sign in with the same account as on the website and create your first menu."],
  playSteps:["Tap \"Open in Google Play\".","Choose Install.","Open KoShiYam and sign in with the same account as on the website."],
  safeTitle:"Safe download",safeText:"Only install the app from koshiyam.app or Google Play. It is signed with our key; to verify the file, its SHA-256 checksum is:",
  noAndroid:"No Android?",noAndroidText:"Use KoShiYam in your browser on an iPhone, tablet or computer. Menus and lists are shared across all your devices.",web:"Open the web app",
  refund:"Subscriptions and refunds",privacy:"Privacy"},
} as const;

export async function DownloadPage({lang}:{lang:"bg"|"en"}){
 const t=COPY[lang];
 const target=PLAY_URL||APK_PUBLIC_URL;
 const svg=await QRCode.toString(target,{type:"svg",margin:1,width:220,errorCorrectionLevel:"M",color:{dark:"#123b30",light:"#ffffff"}});
 const qr="data:image/svg+xml;utf8,"+encodeURIComponent(svg);
 return <div className="ks-download">
  <section className="ks-blog-hero"><div className="ks-content-width ks-download-hero">
   <div>
    <span className="ks-eyebrow"><KoIcon name="mobile" size={18}/>{t.eyebrow}</span>
    <h1>{t.title}</h1><p>{t.lead}</p>
    <div className="ks-download-actions">
     <a className="ks-download-button" href={PLAY_URL||APK_URL} {...(PLAY_URL?{target:"_blank",rel:"noopener noreferrer"}:{download:true})}>
      <KoIcon name="mobile" size={22}/><span>{PLAY_URL?t.play:t.button}</span></a>
    </div>
    <ul className="ks-download-facts">
     <li><strong>{t.version}</strong> {APK_VERSION}</li>
     {!PLAY_URL&&<li><strong>{t.size}</strong> {APK_SIZE_MB} MB</li>}
     <li><strong>{t.android}</strong> {APK_MIN_ANDROID} {t.orLater}</li>
    </ul>
   </div>
   <figure className="ks-download-qr"><img src={qr} width={220} height={220} alt={t.qr}/><figcaption><strong>{t.qr}</strong><span>{t.qrText}</span></figcaption></figure>
  </div></section>
  <div className="ks-content-width ks-download-body">
   <section className="ks-download-card"><h2>{t.stepsTitle}</h2>
    <ol className="ks-download-steps">{(PLAY_URL?t.playSteps:t.steps).map((s,i)=><li key={i}><span>{i+1}</span><p>{s}</p></li>)}</ol>
   </section>
   <div className="ks-download-side">
    {!PLAY_URL&&<section className="ks-download-card"><h2><KoIcon name="shield" size={20}/>{t.safeTitle}</h2><p>{t.safeText}</p><code className="ks-download-hash">{APK_SHA256}</code></section>}
    <section className="ks-download-card"><h2><KoIcon name="globe" size={20}/>{t.noAndroid}</h2><p>{t.noAndroidText}</p>
     <Link className="ks-signup" href="/app">{t.web}<KoIcon name="arrow" size={16}/></Link></section>
    <p className="ks-download-legal"><Link href={legalHref(lang,"refund")}>{t.refund}</Link> · <Link href={legalHref(lang,"privacy")}>{t.privacy}</Link></p>
   </div>
  </div>
 </div>;
}
