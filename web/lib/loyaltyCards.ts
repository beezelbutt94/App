export const cardChains={kaufland:"Kaufland",lidl:"Lidl",billa:"BILLA",metro:"METRO",tmarket:"T MARKET",fantastico:"Фантастико",cba:"CBA",other:"Друг магазин"};
export function parseLoyaltyCard(raw:unknown){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Невалидна карта.");const p=raw as Record<string,unknown>;
 const {chain_code,label,barcode_value,barcode_format}=p;
 if(typeof chain_code!=="string"||!Object.hasOwn(cardChains,chain_code)||typeof label!=="string"||label.trim().length<1||label.length>80||typeof barcode_value!=="string"||barcode_value.length<1||barcode_value.length>512||/[\u0000-\u001f\u007f]/.test(barcode_value)||typeof barcode_format!=="string"||!["QR_CODE","CODE_128","EAN_13","EAN_8"].includes(barcode_format))throw Error("Провери името, номера и формата на картата.");
 if(barcode_format==="CODE_128"&&!/^[\x20-\x7e]+$/.test(barcode_value))throw Error("Този баркод изисква латински букви, цифри и стандартни символи.");
 if(barcode_format.startsWith("EAN_")){
  const n=barcode_format==="EAN_13"?13:8;
  if(!new RegExp(`^\\d{${n}}$`).test(barcode_value))throw Error("Невалиден EAN номер.");
  const digits=barcode_value.split("").map(Number);const sum=digits.slice(0,-1).reverse().reduce((s,d,i)=>s+d*(i%2===0?3:1),0);
  if((10-sum%10)%10!==digits[n-1])throw Error("Контролната цифра на баркода е невалидна.");
 }
 return {chain_code,label:label.trim(),barcode_value,barcode_format};
}
