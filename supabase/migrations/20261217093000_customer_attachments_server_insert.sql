-- Adjuntos por cliente: la fila solo la registra el servidor.
-- Un usuario con permiso de alta podía insertar una fila directo por la API, sin pasar por la validación de la
-- firma del archivo y apuntando a un archivo que no existe. Se quita la inserción del rol authenticated: la
-- Server Action registra la fila con la clave de servicio, después de validar el archivo, y guarda quién lo subió.
-- Leer y retirar documentos siguen igual. El disparador customer_attachments_enforce se mantiene.
drop policy if exists customer_attachments_insert on public.customer_attachments;
revoke insert on table public.customer_attachments from authenticated;
