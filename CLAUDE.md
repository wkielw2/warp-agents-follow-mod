## Ficha del proyecto

- Tests del mod de Herdr: `node --test 'herdr/tests/*.test.js'`.
- Datos de demostración del mod de Herdr: `node herdr/tools/demo.mjs <dir> <base|extremo|vacio>`.
- `herdr-app check` solo valida `init` y el primer render.
- En un mod de Herdr las opciones se leen con `props()` de `herdr`.
- `claude plugin validate . --strict` falla por avisos previos en `tests/` y `hooks/register.tsx`.
