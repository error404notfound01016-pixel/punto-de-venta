# Supabase

## 1. Crear el proyecto

1. Entrá a [supabase.com/dashboard](https://supabase.com/dashboard)
2. New project → elegí nombre, contraseña de la DB y región

## 2. Crear tablas y funciones

En **SQL Editor**, ejecutá en orden los archivos de `migrations/` (`001` … `013`) y, si querés datos de ejemplo, `seed.sql`.

## 3. Conectar la app

1. Project Settings → API
2. Copiá **Project URL** y **anon public**
3. En la raíz del repo:

```bash
cp .env.example .env.local
```

4. Completá:

```env
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

5. Reiniciá el front:

```bash
npm run dev
```

## 4. Recuperación de contraseña (Resend)

La función Edge `reset-staff-pin` genera una **contraseña nueva** (alfanumérica) y la envía al email del admin.

1. Creá cuenta en [resend.com](https://resend.com) (free: 100 emails/día, 3.000/mes).
2. Verificá un dominio o usá `onboarding@resend.dev` solo para pruebas.
3. Deploy de la función:

```bash
npx supabase functions deploy reset-staff-pin --no-verify-jwt
```

`--no-verify-jwt` es necesario: la recuperación de contraseña se usa **antes** de iniciar sesión.

4. Secrets (nunca en el frontend):

```bash
supabase secrets set RESEND_API_KEY=re_xxx
supabase secrets set RESEND_FROM="Ventas <onboarding@resend.dev>"
```

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` los inyecta Supabase automáticamente en la función.

5. Ejecutá también `migrations/013_pin_reset_email.sql` si todavía no está.

## Qué guarda dónde

| Dato | Dónde |
|------|--------|
| Negocios | Supabase `businesses` |
| Productos | Supabase `products` |
| Ventas e ítems | Supabase `sales` + `sale_items` |
| Configuración del POS | Supabase `pos_settings` |
| Ticket abierto | `localStorage` de esa caja |
| Email recuperación admin | `businesses.email` / `staff.email` |

El cobro usa la función `checkout_sale` para descontar stock y grabar el ticket en una sola transacción.
