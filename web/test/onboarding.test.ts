import {describe,it,expect} from 'vitest';
import {goals, LEGACY_BUDGET_EUR, validatePreferences, needsOnboarding} from '../lib/onboarding';
const valid={diet:'omnivore',timeframe_days:3,household_adults:2,household_children:1,children_ages:[7],allergies:['milk'],health_consent:true,excluded_ingredients:['тофу'],meals_per_day:3};
describe('web onboarding and Android shared preferences',()=>{
 it('asks for the setup form until the household has saved its settings once',()=>{expect(needsOnboarding(null)).toBe(true);expect(needsOnboarding(undefined)).toBe(true);expect(needsOnboarding({user_id:'own'})).toBe(false);expect(needsOnboarding(valid)).toBe(false)});
 it('keeps allergy and household data in existing shared schema',()=>{expect(validatePreferences(valid,['milk'])).toEqual(expect.objectContaining({allergies:['milk'],children_ages:[7],timeframe_days:3,meals_per_day:3}));});
 it('takes no budget and no shops, even from a client that still sends them',()=>{
   const saved=validatePreferences({...valid,budget_eur:120,preferred_store_ids:['11111111-1111-4111-8111-111111111111'],pantry:['rice']},['milk']);
   for(const gone of ['budget_eur','preferred_store_ids','pantry'])expect(saved).not.toHaveProperty(gone);
   expect(LEGACY_BUDGET_EUR).toBeGreaterThan(0); // the required column of a new row: preferences.budget_eur > 0
 });
 it('offers no goal about the bill',()=>{expect(Object.keys(goals)).toEqual(['balanced','lose_weight','gain_weight']);expect(()=>validatePreferences({...valid,menu_goal:'save_money'},['milk'])).toThrow();});
 it.each([{allergies:['unknown']},{health_consent:false},{household_children:2},{timeframe_days:32},{timeframe_days:0},{timeframe_days:2.5},{meals_per_day:0},{meals_per_day:6},{household_adults:0}])('rejects unsafe/incomplete choices %j',change=>{expect(()=>validatePreferences({...valid,...change},['milk'])).toThrow()});
 it('preserves older client selections and distinguishes clearing favorites',()=>{
   expect(validatePreferences(valid,['milk'])).not.toHaveProperty('preferred_ingredients');
   expect(validatePreferences({...valid,preferred_ingredients:[]},['milk']).preferred_ingredients).toEqual([]);
   expect(validatePreferences({...valid,preferred_ingredients:['mushrooms','mushrooms']},['milk']).preferred_ingredients).toEqual(['mushrooms']);
 });
 it('does not trust user identity or extra persistence fields',()=>{expect(validatePreferences({...valid,user_id:'attacker',free_plans_used:0},['milk'])).not.toHaveProperty('user_id')});
});
