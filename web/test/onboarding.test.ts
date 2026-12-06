import {describe,it,expect} from 'vitest';
import {validatePreferences, needsOnboarding} from '../lib/onboarding';
const valid={diet:'omnivore',budget_eur:60,timeframe_days:3,household_adults:2,household_children:1,children_ages:[7],allergies:['milk'],preferred_store_ids:['11111111-1111-4111-8111-111111111111'],health_consent:true,excluded_ingredients:['тофу'],meals_per_day:3};
describe('web onboarding and Android shared preferences',()=>{
 it('requires choices before first generation',()=>{expect(needsOnboarding(null)).toBe(true);expect(needsOnboarding({preferred_store_ids:[]})).toBe(true);expect(needsOnboarding(valid)).toBe(false)});
 it('keeps allergy and household data in existing shared schema',()=>{expect(validatePreferences(valid,['milk'])).toEqual(expect.objectContaining({allergies:['milk'],children_ages:[7],budget_eur:60}));});
 it.each([{allergies:['unknown']},{health_consent:false},{budget_eur:0},{budget_eur:Infinity},{household_children:2},{preferred_store_ids:[]},{preferred_store_ids:Array(4).fill('11111111-1111-4111-8111-111111111111')},{timeframe_days:32},{meals_per_day:0}])('rejects unsafe/incomplete choices %j',change=>{expect(()=>validatePreferences({...valid,...change},['milk'])).toThrow()});
 it('preserves older client selections and distinguishes clearing favorites',()=>{
   expect(validatePreferences(valid,['milk'])).not.toHaveProperty('preferred_ingredients');
   expect(validatePreferences({...valid,preferred_ingredients:[]},['milk']).preferred_ingredients).toEqual([]);
   expect(validatePreferences({...valid,preferred_ingredients:['mushrooms','mushrooms']},['milk']).preferred_ingredients).toEqual(['mushrooms']);
 });
 it('does not trust user identity or extra persistence fields',()=>{expect(validatePreferences({...valid,user_id:'attacker',free_plans_used:0},['milk'])).not.toHaveProperty('user_id')});
});
