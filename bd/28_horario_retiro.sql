/*==============================================================*/
/* Hora de retiro dentro del horario de la tienda               */
/* Cada sucursal guarda su hora de apertura y de cierre. Al     */
/* crear un pedido, la hora estimada de retiro se corrige para  */
/* que nunca caiga con la tienda cerrada: si no alcanza a estar */
/* listo antes del cierre, la preparación sigue al día          */
/* siguiente desde la apertura. Hora local de Ecuador.          */
/*==============================================================*/
alter table tienda add column if not exists tie_apertura time;
alter table tienda add column if not exists tie_cierre   time;

/* Se toman del texto del horario ("Lunes a domingo, 10:00 a 21:00") */
update tienda
   set tie_apertura = (regexp_match(tie_horario, '(\d{1,2}:\d{2})\s*a\s*(\d{1,2}:\d{2})'))[1]::time,
       tie_cierre   = (regexp_match(tie_horario, '(\d{1,2}:\d{2})\s*a\s*(\d{1,2}:\d{2})'))[2]::time
 where tie_horario ~ '\d{1,2}:\d{2}\s*a\s*\d{1,2}:\d{2}';

create or replace function ajustar_hora_retiro()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_apertura time;
  v_cierre   time;
  v_ahora    timestamp;   -- hora local de la compra
  v_dia      date;
  v_minutos  numeric;     -- tiempo de preparación pedido
  v_hechos   numeric;     -- minutos que alcanzan a trabajarse hoy
  v_listo    timestamp;
begin
  if new.ped_hora_estimada is null then return new; end if;
  select tie_apertura, tie_cierre into v_apertura, v_cierre from tienda where tie_codigo = new.tie_codigo;
  if v_apertura is null or v_cierre is null or v_cierre <= v_apertura then return new; end if;

  v_ahora   := coalesce(new.ped_fecha, now()) at time zone 'America/Guayaquil';
  v_dia     := v_ahora::date;
  v_minutos := greatest(0, extract(epoch from (new.ped_hora_estimada - coalesce(new.ped_fecha, now()))) / 60);

  if v_ahora::time < v_apertura then
    -- Compra antes de abrir: se prepara desde la apertura de hoy
    v_listo := v_dia + v_apertura + make_interval(mins => v_minutos::int);
  elsif v_ahora::time >= v_cierre then
    -- Compra con la tienda cerrada: se prepara mañana desde la apertura
    v_listo := v_dia + 1 + v_apertura + make_interval(mins => v_minutos::int);
  else
    v_listo := v_ahora + make_interval(mins => v_minutos::int);
    if v_listo > v_dia + v_cierre then
      -- No alcanza hoy: lo que falta se termina mañana desde la apertura
      v_hechos := extract(epoch from ((v_dia + v_cierre) - v_ahora)) / 60;
      v_listo  := v_dia + 1 + v_apertura + make_interval(mins => ceil(v_minutos - v_hechos)::int);
    end if;
  end if;

  new.ped_hora_estimada := v_listo at time zone 'America/Guayaquil';
  return new;
end;
$$;

drop trigger if exists tr_ajustar_hora_retiro on pedido;
create trigger tr_ajustar_hora_retiro
  before insert on pedido
  for each row execute function ajustar_hora_retiro();

/* Comprobación rápida */
select tie_codigo, tie_nombre, tie_apertura, tie_cierre from tienda order by tie_codigo;
