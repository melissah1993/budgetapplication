-- F19: policies survived the savings_goals → goals rename with the old names.

ALTER POLICY savings_goals_select ON public.goals RENAME TO goals_select;
ALTER POLICY savings_goals_insert ON public.goals RENAME TO goals_insert;
ALTER POLICY savings_goals_update ON public.goals RENAME TO goals_update;
ALTER POLICY savings_goals_delete ON public.goals RENAME TO goals_delete;
