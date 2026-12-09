# Empaqueta notes-api como derivación de Nix.
# Las dependencias npm quedan fijadas por package-lock.json + npmDepsHash:
# si alguien altera una dependencia, el hash no coincide y el build falla.
{
  lib,
  buildNpmPackage,
  nodejs_22,
}:

buildNpmPackage {
  pname = "notes-api";
  version = "0.1.0";

  src = lib.fileset.toSource {
    root = ./.;
    fileset = lib.fileset.unions [
      ./package.json
      ./package-lock.json
      ./server.js
    ];
  };

  nodejs = nodejs_22;
  npmDepsHash = "sha256-ouvojTAXVGahcbNjDs1MRRinAhNP6xSRh7w4dQxDOLc=";

  # No hay paso de build (JS plano); solo instalar dependencias de producción.
  dontNpmBuild = true;
  npmInstallFlags = [ "--omit=dev" ];

  meta = {
    description = "API mínima de notas para nixos-produccion";
    mainProgram = "notes-api";
  };
}
