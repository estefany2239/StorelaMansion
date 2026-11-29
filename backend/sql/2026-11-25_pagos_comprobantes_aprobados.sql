-- NO ejecutar en producción sin revisar el SELECT del bloque A.
-- Este archivo es una propuesta de reparación; no se ejecuta automáticamente.

-- BLOQUE A — Solo lectura: comprobantes aprobados de Pago anticipado cuyo
-- abono acumulado es menor que el total que el backend guarda en pedido.total.
SELECT p.id_pedido,
       p.total::numeric AS total,
       pagos.abonado,
       (p.total::numeric - pagos.abonado) AS saldo,
       c.id_comprobante,
       c.estado AS estado_comprobante,
       p.estado_pago AS estado_pago_pedido
  FROM pedido p
  JOIN comprobante_pago c ON c.id_pedido = p.id_pedido
 CROSS JOIN LATERAL (
       SELECT COALESCE(SUM(pg.monto), 0)::numeric AS abonado
         FROM pago pg
        WHERE pg.id_pedido = p.id_pedido
  ) pagos
 WHERE c.estado = 'Aprobado'
   AND p.metodo_pago LIKE 'Pago anticipado%'
   AND pagos.abonado < p.total;

-- BLOQUE B — Corrección propuesta. Revisar primero todos los candidatos de A.
BEGIN;

WITH candidatos AS MATERIALIZED (
  SELECT p.id_pedido,
         p.total::numeric - pagos.abonado AS saldo,
         p.metodo_pago,
         c.id_comprobante,
         c.revisado_por,
         'comprobante:' || c.id_comprobante::text AS clave
    FROM pedido p
    JOIN comprobante_pago c ON c.id_pedido = p.id_pedido
   CROSS JOIN LATERAL (
         SELECT COALESCE(SUM(pg.monto), 0)::numeric AS abonado
           FROM pago pg
          WHERE pg.id_pedido = p.id_pedido
    ) pagos
   WHERE c.estado = 'Aprobado'
     AND p.metodo_pago LIKE 'Pago anticipado%'
     AND pagos.abonado < p.total
     AND NOT EXISTS (
           SELECT 1 FROM pago existente
            WHERE existente.clave_idempotencia =
                  'comprobante:' || c.id_comprobante::text
         )
   FOR UPDATE OF p
)
INSERT INTO pago
  (id_pedido, metodo, monto, registrado_por, observacion,
   id_comprobante, clave_idempotencia)
SELECT id_pedido, metodo_pago, saldo, revisado_por,
       'Pago total confirmado por comprobante', id_comprobante, clave
  FROM candidatos
 WHERE saldo > 0
ON CONFLICT (clave_idempotencia) WHERE clave_idempotencia IS NOT NULL
DO NOTHING;

-- pedido.estado_pago conserva 'Pago confirmado': estadosPedido.js usa ese
-- valor para permitir avanzar. pedido_abonos recalcula Pagado/Pendiente desde pago.
UPDATE pedido p
   SET estado_pago = 'Pago confirmado'
 WHERE EXISTS (
       SELECT 1 FROM comprobante_pago c
        WHERE c.id_pedido = p.id_pedido
          AND c.estado = 'Aprobado'
          AND p.metodo_pago LIKE 'Pago anticipado%'
   );

UPDATE venta v
   SET estado_pago = CASE
         WHEN p.total - COALESCE(pagos.abonado, 0) <= 0 THEN 'Pagada'
         ELSE 'Pendiente'
       END,
       fecha_pago = CASE
         WHEN p.total - COALESCE(pagos.abonado, 0) <= 0
           THEN COALESCE(v.fecha_pago, CURRENT_DATE)
         ELSE NULL
       END
  FROM pedido p
 CROSS JOIN LATERAL (
       SELECT SUM(pg.monto) AS abonado
         FROM pago pg
        WHERE pg.id_pedido = p.id_pedido
  ) pagos
 WHERE v.id_pedido = p.id_pedido
   AND EXISTS (
       SELECT 1 FROM comprobante_pago c
        WHERE c.id_pedido = p.id_pedido
          AND c.estado = 'Aprobado'
          AND p.metodo_pago LIKE 'Pago anticipado%'
   );

COMMIT;
