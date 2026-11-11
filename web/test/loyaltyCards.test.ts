import {describe,it,expect} from 'vitest';
import {parseLoyaltyCard} from '../lib/loyaltyCards';
const card={chain_code:'kaufland',label:'Моята карта',barcode_format:'EAN_13',barcode_value:'5901234123457'};
describe('loyalty card validation',()=>{
 it('preserves the exact original barcode value',()=>{expect(parseLoyaltyCard(card).barcode_value).toBe('5901234123457');expect(parseLoyaltyCard({...card,barcode_format:'CODE_128',barcode_value:'000123'}).barcode_value).toBe('000123')});
 it.each([{barcode_value:'5901234123458'},{barcode_value:'590123412345'},{barcode_format:'evil'},{chain_code:'constructor'},{barcode_format:'CODE_128',barcode_value:'\nsecret'},{barcode_format:'CODE_128',barcode_value:'кирилица'},{barcode_value:''}])('rejects invalid or non-representable cards %j',change=>{expect(()=>parseLoyaltyCard({...card,...change})).toThrow()});
 it('accepts QR values without fetching their destination',()=>{expect(parseLoyaltyCard({...card,barcode_format:'QR_CODE',barcode_value:'https://example.com/value'}).barcode_value).toBe('https://example.com/value')});
 it('strips caller supplied ownership fields',()=>{expect(parseLoyaltyCard({...card,owner_id:'other'})).not.toHaveProperty('owner_id')});
});
