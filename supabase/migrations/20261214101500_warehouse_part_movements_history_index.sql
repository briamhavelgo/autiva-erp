-- Almacén de piezas: índice para el historial general de movimientos.
--
-- La pestaña Movimientos pagina en el servidor todo el historial del dealer, del más reciente al más antiguo, con `id`
-- como desempate (`order by performed_at desc, id`). Los índices existentes empiezan por pieza o por almacén
-- (`warehouse_part_movements_part_idx`, `warehouse_part_movements_warehouse_idx`) y no sirven ese orden cuando no se
-- filtra por ninguno de los dos.

create index if not exists warehouse_part_movements_history_idx
  on public.warehouse_part_movements (dealer_id, performed_at desc, id);
