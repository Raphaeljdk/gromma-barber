-- Enable only implemented Gromma AI workflows for existing barbershops.
-- Preserve all other settings (including consent, templates and ERP data).
UPDATE "BarberShop"
SET "enabledFeatures" =
  (CASE WHEN jsonb_typeof("enabledFeatures") = 'object'
    THEN "enabledFeatures" ELSE '{}'::jsonb END)
  || jsonb_build_object('grommaAiSettings',
    (CASE WHEN jsonb_typeof("enabledFeatures"->'grommaAiSettings') = 'object'
      THEN "enabledFeatures"->'grommaAiSettings' ELSE '{}'::jsonb END)
    || jsonb_build_object('automations',
      (CASE WHEN jsonb_typeof("enabledFeatures"->'grommaAiSettings'->'automations') = 'object'
        THEN "enabledFeatures"->'grommaAiSettings'->'automations' ELSE '{}'::jsonb END)
      || '{"answerQuestions":true,"bookAppointments":true,"reschedule":true,"confirmAppointments":true,"birthdayGreetings":true,"winback":true,"serviceRepurchase":true,"delinquency":true,"subscriptionSales":true}'::jsonb));
