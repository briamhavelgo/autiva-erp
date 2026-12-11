-- La función del trigger que asigna el número de stock quedó ejecutable por anon y authenticated
-- (EXECUTE se concede a PUBLIC por defecto). Los triggers no deben poder llamarse directamente;
-- para dispararse no necesitan el privilegio, que solo se revisa al crear el trigger.
revoke all on function public.vehicles_assign_stock_no() from public, anon, authenticated;
