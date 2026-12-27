## Ficha del proyecto

- Tests del mod de Herdr, en serie: `node --test --test-concurrency=1 'herdr/tests/*.test.js'`.
- Datos de demostración del mod de Herdr: `node herdr/tools/demo.mjs <dir> <base|extremo|vacio|granja|vida>`.
- `herdr-app check` solo valida `init` y el primer render.
- En un mod de Herdr las opciones se leen con `props()` de `herdr`.
- `claude plugin validate . --strict` falla por avisos previos en `tests/` y `hooks/register.tsx`.
- `herdr/tests/budget.test.js` mide pocos tamaños; en cambios de colocación conviene barrer anchos y altos comparando con HEAD.
- En los tests del mod, `farmWindow` deja `farmRoom` a `null`; para probar la escena con la lista al lado hay que asignar `app.farmRoom`.
