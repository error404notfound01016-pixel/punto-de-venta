#!/usr/bin/env bash
# Crea el plan Pro mensual en Mercado Pago y muestra el preapproval_plan_id.
# Uso:
#   export MP_ACCESS_TOKEN=TEST-...
#   export MP_BACK_URL=https://punto-de-venta-three-cyan.vercel.app/?billing=return
#   ./supabase/scripts/create-mp-preapproval-plan.sh

set -euo pipefail

if [[ -z "${MP_ACCESS_TOKEN:-}" ]]; then
  echo "Falta MP_ACCESS_TOKEN" >&2
  exit 1
fi

BACK_URL="${MP_BACK_URL:-https://punto-de-venta-three-cyan.vercel.app/?billing=return}"
AMOUNT="${MP_TRANSACTION_AMOUNT:-9990}"

curl -sS -X POST 'https://api.mercadopago.com/preapproval_plan' \
  -H "Authorization: Bearer ${MP_ACCESS_TOKEN}" \
  -H 'Content-Type: application/json' \
  -d "{
    \"reason\": \"NivaPOS Pro\",
    \"auto_recurring\": {
      \"frequency\": 1,
      \"frequency_type\": \"months\",
      \"transaction_amount\": ${AMOUNT},
      \"currency_id\": \"ARS\"
    },
    \"back_url\": \"${BACK_URL}\"
  }" | tee /tmp/mp-preapproval-plan.json

echo
echo "Copiá el campo id como MP_PREAPPROVAL_PLAN_ID (opcional si usás solo monto en create-mp-subscription)."
