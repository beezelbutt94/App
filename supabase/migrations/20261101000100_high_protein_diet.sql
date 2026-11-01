-- High-protein diet: nothing is excluded; the planner steers every meal towards at least 120 g of protein per adult a day.
alter type public.diet_type add value if not exists 'high_protein';
