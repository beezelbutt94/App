import type { MetadataRoute } from "next";
export default function manifest():MetadataRoute.Manifest {
 return { name:"КоШиЯм — седмично меню и покупки",short_name:"КоШиЯм",
 description:"Меню и списък за пазаруване, налични и без интернет",
 start_url:"/app",scope:"/",display:"standalone",background_color:"#ffffff",
 theme_color:"#165a38",lang:"bg",icons:[
 {src:"/icon-192.png",sizes:"192x192",type:"image/png",purpose:"any"},
 {src:"/icon-512.png",sizes:"512x512",type:"image/png",purpose:"any"},
 {src:"/icon.svg",sizes:"any",type:"image/svg+xml",purpose:"any"},
 ]};
}
