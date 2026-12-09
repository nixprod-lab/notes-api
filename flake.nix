{
  description = "notes-api: API de notas en Node (nixprod-lab)";

  # La infra lo importa con inputs.nixpkgs.follows: en producción se usa
  # SU nixpkgs, no este. Así el binario tiene la misma ruta del /nix/store
  # que bloquea Tetragon. Este solo sirve para desarrollar y para el CI.
  inputs.nixpkgs.url = "https://channels.nixos.org/nixos-26.11/nixexprs.tar.xz";

  outputs =
    { self, nixpkgs }:
    let
      system = "x86_64-linux";
      pkgs = nixpkgs.legacyPackages.${system};
    in
    {
      # Lo único que este repo entrega: el paquete. CÓMO se ejecuta (usuario,
      # contenedor, red, secretos) lo decide el repo de infra.
      packages.${system}.default = pkgs.callPackage ./default.nix { };

      checks.${system} = {
        build = self.packages.${system}.default;
        sintaxis = pkgs.runCommand "sintaxis" { } ''
          ${pkgs.nodejs_22}/bin/node --check ${./server.js}
          touch $out
        '';
      };

      devShells.${system}.default = pkgs.mkShell { packages = [ pkgs.nodejs_22 ]; };

      formatter.${system} = pkgs.nixfmt;
    };
}
