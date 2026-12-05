/*==============================================================*/
/* Table: DATO_FACTURA                                          */
/* Datos de facturación cuando el cliente pide la factura a     */
/* nombre de otra persona o empresa (uno por pedido, opcional)  */
/*==============================================================*/
create table if not exists DATO_FACTURA (
   PED_NUMERO            INT4            not null,
   DFA_TIPO              VARCHAR(10)     not null,
   DFA_IDENTIFICACION    VARCHAR(20)     not null,
   DFA_NOMBRE            VARCHAR(120)    not null,
   DFA_DIRECCION         VARCHAR(150)    not null,
   DFA_CORREO            VARCHAR(120)    not null,
   DFA_TELEFONO          VARCHAR(15)     null,
   constraint CKC_DFA_TIPO CHECK ((dfa_tipo in ('Cedula', 'RUC', 'Pasaporte'))),
   constraint PK_DATO_FACTURA PRIMARY KEY (ped_numero),
   constraint FK_DFA_PEDIDO FOREIGN KEY (ped_numero) REFERENCES pedido (ped_numero) on delete cascade
);

alter table dato_factura enable row level security;

/* El cliente ve los datos de factura de sus pedidos; el administrador, todos */
drop policy if exists "mi factura" on dato_factura;
create policy "mi factura" on dato_factura for select
  using (exists (select 1 from pedido p where p.ped_numero = dato_factura.ped_numero
                 and ((p.cli_cedula)::text = (mi_cedula())::text or es_admin())));

revoke insert, update, delete on dato_factura from anon, authenticated;
grant select on dato_factura to authenticated;

/* Guarda (o corrige) los datos de factura de un pedido propio, revisando cada dato en la base */
create or replace function guardar_dato_factura(p_numero int4, p_tipo text, p_identificacion text, p_nombre text,
                                                p_direccion text, p_correo text, p_telefono text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text := upper(trim(coalesce(p_identificacion, '')));
  v_tel text := nullif(trim(coalesce(p_telefono, '')), '');
begin
  if not exists (select 1 from pedido where ped_numero = p_numero and (cli_cedula)::text = (mi_cedula())::text) then
    raise exception 'No encontramos ese pedido en tu cuenta.';
  end if;
  if p_tipo = 'Cedula' and v_id !~ '^[0-9]{10}$' then raise exception 'La cédula debe tener 10 números.'; end if;
  if p_tipo = 'RUC' and v_id !~ '^[0-9]{10}001$' then raise exception 'El RUC debe tener 13 números y terminar en 001.'; end if;
  if p_tipo = 'Pasaporte' and v_id !~ '^[A-Z0-9]{5,20}$' then raise exception 'El pasaporte debe tener de 5 a 20 letras y números.'; end if;
  if p_tipo not in ('Cedula', 'RUC', 'Pasaporte') then raise exception 'Tipo de documento no válido.'; end if;
  if length(trim(coalesce(p_nombre, ''))) < 3 or length(p_nombre) > 120 then raise exception 'El nombre o razón social no es válido.'; end if;
  if length(trim(coalesce(p_direccion, ''))) < 8 or length(p_direccion) > 150 then raise exception 'La dirección no es válida.'; end if;
  if coalesce(p_correo, '') !~* '^[^@[:space:]]+@[^@[:space:]]+\.[a-z]{2,}$' or length(p_correo) > 120 then raise exception 'El correo no es válido.'; end if;
  if v_tel is not null and v_tel !~ '^[0-9]{7,15}$' then raise exception 'El teléfono solo puede tener números.'; end if;

  insert into dato_factura (ped_numero, dfa_tipo, dfa_identificacion, dfa_nombre, dfa_direccion, dfa_correo, dfa_telefono)
  values (p_numero, p_tipo, v_id, trim(p_nombre), trim(p_direccion), lower(trim(p_correo)), v_tel)
  on conflict (ped_numero) do update set dfa_tipo = excluded.dfa_tipo, dfa_identificacion = excluded.dfa_identificacion,
    dfa_nombre = excluded.dfa_nombre, dfa_direccion = excluded.dfa_direccion, dfa_correo = excluded.dfa_correo, dfa_telefono = excluded.dfa_telefono;
end;
$$;

revoke all on function guardar_dato_factura(int4, text, text, text, text, text, text) from public, anon;
grant execute on function guardar_dato_factura(int4, text, text, text, text, text, text) to authenticated;
