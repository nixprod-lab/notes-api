# notes-api

La API de notas de la serie **Producción reproducible con NixOS**, en Node 22 y con Postgres.

| Ruta | Qué hace |
|---|---|
| `GET /api/health` | `{"status":"ok"}` si la app y Postgres responden; 503 si no |
| `GET /api/notes` | Las últimas 50 notas |
| `POST /api/notes` | Crea una nota: `{"body": "texto"}` (1 a 500 caracteres) |

La contraseña de la base se lee de un archivo (`PGPASSWORD_FILE`), nunca de una variable de entorno. Al recibir `SIGTERM` deja de aceptar conexiones y termina las que tiene en curso: es lo que permite desplegar sin caída.

## Cómo llega a producción

Este repo entrega **solo el paquete**. Dónde y cómo se ejecuta lo decide [nixprod-lab/infra](https://github.com/nixprod-lab/infra): el usuario, el contenedor, la red y los secretos.

```mermaid
flowchart LR
    push[push a main] --> ci[CI: nix flake check]
    ci -->|verde| d[aviso a infra]
    d --> pr["PR en infra:<br/>nix flake update notes-api"]
    pr -->|CI + merge| comin[comin despliega<br/>sin caída]
```

Para el aviso, el repo necesita el secreto `INFRA_DISPATCH_TOKEN`: un token de grano fino que solo tenga acceso a `nixprod-lab/infra`, con permiso **Contents: Read and write**. GitHub exige ese permiso para `repository_dispatch`, así que en infra la rama `main` tiene que estar protegida: merge solo por PR y con el CI en verde. Con eso, el token puede pedir un PR pero no desplegar.

## Desarrollar

```bash
nix develop
node --check server.js
```

Si cambias dependencias en `package-lock.json`, actualiza `npmDepsHash` en `default.nix`. El primer build fallará y te dará el hash correcto.

```bash
nix flake check   # lo mismo que corre el CI
```
