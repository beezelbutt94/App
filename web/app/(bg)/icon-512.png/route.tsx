import {ImageResponse} from "next/og";
export const runtime="edge";
export async function GET(){
 return new ImageResponse(
  <div style={{height:"100%",width:"100%",background:"#165a38",display:"flex",alignItems:"center",justifyContent:"center",borderRadius:87,color:"white"}}>
   <div style={{display:"flex",flexDirection:"column",alignItems:"center",gap:15}}>
    <span style={{fontSize:184,fontWeight:700}}>К</span>
    <span style={{fontSize:56,fontWeight:700}}>КоШиЯм</span>
   </div>
  </div>, {width:512,height:512});
}
